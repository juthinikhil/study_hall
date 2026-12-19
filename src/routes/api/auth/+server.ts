import crypto from 'node:crypto';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SEATS, resolveShifts, shiftsOverlap, type ShiftId } from '#lib/data/floorplan';
import { DEFAULT_THEME, THEME_PROFILES, isThemeId } from '#lib/data/themes';
import {
	clearSession,
	createSession,
	getUserFromCookies,
	hashPassword,
	verifyPassword
} from '#lib/server/auth';
import { db, getSettingsMap, hasAdminAccount, logAudit, setSetting } from '#lib/server/db';
import {
	connectWhatsApp,
	dispatchBookingNotifications,
	sendSignupWelcome
} from '#lib/server/messaging';
import { createAndSendAdminOtp, verifyAndConsumeAdminOtp } from '#lib/server/otp';
import { checkRateLimit } from '#lib/server/ratelimit';
import { validateName, validatePassword, validatePhone } from '#lib/validation';

const AUTH_WINDOW_MS = 15 * 60_000;

function clientIp(getClientAddress: () => string): string {
	try {
		return getClientAddress() || 'unknown';
	} catch {
		return 'unknown';
	}
}

function rateLimited(key: string, maxRequests: number) {
	const res = checkRateLimit(key, maxRequests, AUTH_WINDOW_MS);
	if (res.ok) return null;
	return json(
		{ error: `Too many attempts. Please wait ${res.retryAfterSec}s and try again.` },
		{ status: 429, headers: { 'Retry-After': String(res.retryAfterSec) } }
	);
}

async function claimSeatInvite(
	tokenRaw: string,
	user: { id: number; name: string; phone: string }
): Promise<{
	booking?: any;
	notifications?: { whatsappStatus: string; smsStatus: string; waMeFallbackUrl: string };
	inviteError?: string;
}> {
	const token = tokenRaw.trim().toUpperCase();
	if (!token) return {};

	let bookingCode = '';
	let invite:
		| {
				token: string;
				seat_id: string;
				shift: ShiftId;
				plan_type: string;
				start_date: string;
				end_date: string;
				amount_inr: number;
				notes: string;
				status: string;
		  }
		| undefined;
	let seatDef: (typeof SEATS)[number] | undefined;

	try {
		db.exec('BEGIN IMMEDIATE');
		invite = db.prepare('SELECT * FROM seat_invites WHERE token = ?').get(token) as
			| typeof invite
			| undefined;
		if (!invite || invite.status !== 'pending') {
			db.exec('ROLLBACK');
			return { inviteError: 'This seat invite link is no longer active.' };
		}

		seatDef = SEATS.find((s) => s.id === invite!.seat_id);
		if (!seatDef) {
			db.exec('ROLLBACK');
			return { inviteError: 'Invited seat does not exist.' };
		}

		const overlapping = db
			.prepare(
				`SELECT shift FROM bookings
         WHERE seat_id = ? AND status != 'cancelled' AND start_date <= ? AND end_date >= ?`
			)
			.all(invite.seat_id, invite.end_date, invite.start_date) as Array<{ shift: ShiftId }>;

		if (overlapping.some((b) => shiftsOverlap(invite!.shift, b.shift))) {
			db.exec('ROLLBACK');
			return { inviteError: `Desk ${invite.seat_id} was just booked by someone else.` };
		}

		for (let attempt = 0; attempt < 10; attempt++) {
			const candidate = `SSH-${invite.start_date.slice(2, 4)}${invite.start_date.slice(5, 7)}-${crypto.randomInt(
				1000,
				9999
			)}`;
			const taken = db.prepare('SELECT 1 FROM bookings WHERE booking_code = ?').get(candidate);
			if (!taken) {
				bookingCode = candidate;
				break;
			}
		}
		if (!bookingCode) {
			db.exec('ROLLBACK');
			return { inviteError: 'Could not allocate unique booking code. Please retry.' };
		}

		db.prepare(
			`INSERT INTO bookings (booking_code, user_id, member_name, member_phone, seat_id, shift, plan_type, start_date, end_date, amount_inr, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`
		).run(
			bookingCode,
			user.id,
			user.name,
			user.phone,
			invite.seat_id,
			invite.shift,
			invite.plan_type,
			invite.start_date,
			invite.end_date,
			invite.amount_inr,
			invite.notes || `Claimed via invite ${invite.token}`
		);

		db.prepare("UPDATE seat_invites SET status = 'claimed', booking_code = ? WHERE token = ?").run(
			bookingCode,
			invite.token
		);
		db.exec('COMMIT');
	} catch (err) {
		try {
			db.exec('ROLLBACK');
		} catch {
			// ignore
		}
		console.error('[auth] claimSeatInvite error:', err);
		return { inviteError: 'Could not claim invited seat.' };
	}

	const notif = await dispatchBookingNotifications({
		booking_code: bookingCode,
		member_name: user.name,
		member_phone: user.phone,
		seat_id: invite.seat_id,
		zone_label: seatDef.zoneLabel,
		shift: invite.shift,
		plan_type: invite.plan_type,
		start_date: invite.start_date,
		end_date: invite.end_date,
		amount_inr: invite.amount_inr,
		status: 'confirmed'
	});

	db.prepare('UPDATE bookings SET whatsapp_status = ?, sms_status = ? WHERE booking_code = ?').run(
		notif.whatsappStatus,
		notif.smsStatus,
		bookingCode
	);

	return {
		booking: db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(bookingCode),
		notifications: notif
	};
}

export const GET: RequestHandler = async ({ cookies }) => {
	const settings = getSettingsMap();
	return json({
		user: getUserFromCookies(cookies),
		hasAdmin: hasAdminAccount(),
		hallName: settings.hall_name || 'Study Hall Booking',
		hallAddress: settings.hall_address || 'Main Road · 33\'-9" × 50\'-6" (135 Seats)',
		hallTagline: settings.hall_tagline || 'Quiet Focus · 135 Study Desks · Barcode Entry',
		theme: isThemeId(settings.color_profile) ? settings.color_profile : DEFAULT_THEME,
		banner: {
			enabled: settings.banner_enabled === 'true',
			text: settings.banner_text || ''
		},
		bookingsPaused: settings.bookings_paused === 'true',
		shifts: resolveShifts(settings.rates_json),
		themeProfiles: THEME_PROFILES
	});
};

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid request body' }, { status: 400 });

	const action = String(body.action || '');
	const settings = getSettingsMap();
	const country = settings.default_country_code || '91';
	const ip = clientIp(getClientAddress);

	if (action === 'logout') {
		clearSession(cookies);
		return json({ ok: true });
	}

	if (action === 'login') {
		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) {
			return json({ error: phoneCheck.error }, { status: 400 });
		}
		const limited = rateLimited(`auth:login:${ip}:${phoneCheck.normalized}`, 10);
		if (limited) return limited;
		const password = String(body.password || '');
		if (!password) {
			return json({ error: 'Password is required.' }, { status: 400 });
		}

		const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phoneCheck.normalized) as
			| {
					id: number;
					name: string;
					phone: string;
					email: string;
					password_hash: string;
					role: 'member' | 'admin';
					whatsapp_verified: number;
			  }
			| undefined;

		if (!user || !verifyPassword(password, user.password_hash)) {
			return json({ error: 'Invalid phone number or password.' }, { status: 401 });
		}
		const token = createSession(user.id, cookies);
		const inviteToken = String(body.inviteToken || '').trim();
		let claimed: Awaited<ReturnType<typeof claimSeatInvite>> = {};
		if (inviteToken && user.role !== 'admin') {
			claimed = await claimSeatInvite(inviteToken, {
				id: user.id,
				name: user.name,
				phone: user.phone
			});
		}
		return json({
			token,
			user: {
				id: user.id,
				name: user.name,
				phone: user.phone,
				email: user.email,
				role: user.role,
				whatsapp_verified: user.whatsapp_verified
			},
			...claimed
		});
	}

	if (action === 'signup') {
		const limited = rateLimited(`auth:signup:${ip}`, 8);
		if (limited) return limited;

		const nameCheck = validateName(String(body.name || ''));
		if (!nameCheck.ok) return json({ error: nameCheck.error }, { status: 400 });

		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const password = String(body.password || '');
		const pwCheck = validatePassword(password);
		if (!pwCheck.ok) return json({ error: pwCheck.error }, { status: 400 });

		const email = String(body.email || '').trim();
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			return json({ error: 'Enter a valid email address or leave email blank.' }, { status: 400 });
		}

		const exists = db.prepare('SELECT id FROM users WHERE phone = ?').get(phoneCheck.normalized);
		if (exists) {
			return json(
				{ error: 'An account with this phone number already exists. Please sign in.' },
				{ status: 409 }
			);
		}

		let userId: number;
		try {
			const info = db
				.prepare(
					'INSERT INTO users (name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, ?)'
				)
				.run(nameCheck.cleaned, phoneCheck.normalized, email, hashPassword(password), 'member');
			userId = Number(info.lastInsertRowid);
		} catch (err: any) {
			if (String(err?.message || '').includes('UNIQUE')) {
				return json(
					{ error: 'An account with this phone number already exists. Please sign in.' },
					{ status: 409 }
				);
			}
			throw err;
		}
		const token = createSession(userId, cookies);

		const inviteToken = String(body.inviteToken || '').trim();
		let claimed: Awaited<ReturnType<typeof claimSeatInvite>> = {};
		let welcome = { whatsappStatus: 'skipped', smsStatus: 'skipped' };

		if (inviteToken) {
			claimed = await claimSeatInvite(inviteToken, {
				id: userId,
				name: nameCheck.cleaned,
				phone: phoneCheck.normalized
			});
		} else if (settings.auto_send_on_signup === 'true') {
			welcome = await sendSignupWelcome(nameCheck.cleaned, phoneCheck.normalized);
		}

		return json(
			{
				token,
				user: {
					id: userId,
					name: nameCheck.cleaned,
					phone: phoneCheck.normalized,
					email,
					role: 'member',
					whatsapp_verified: 0
				},
				welcome,
				...claimed
			},
			{ status: 201 }
		);
	}

	if (action === 'setup_admin') {
		if (hasAdminAccount()) {
			return json(
				{ error: 'One-time Admin registration is already completed. Please sign in.' },
				{ status: 403 }
			);
		}

		const nameCheck = validateName(String(body.name || 'Study Hall Admin'));
		if (!nameCheck.ok) return json({ error: nameCheck.error }, { status: 400 });

		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const password = String(body.password || '');
		const pwCheck = validatePassword(password);
		if (!pwCheck.ok) return json({ error: pwCheck.error }, { status: 400 });

		const startWaPairing = Boolean(body.startWaPairing);

		let adminId: number;
		try {
			db.exec('BEGIN IMMEDIATE');
			if (hasAdminAccount()) {
				db.exec('ROLLBACK');
				return json({ error: 'Admin account is already registered.' }, { status: 403 });
			}
			const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(phoneCheck.normalized) as
				| { id: number }
				| undefined;

			if (existing) {
				db.prepare("UPDATE users SET name = ?, password_hash = ?, role = 'admin' WHERE id = ?").run(
					nameCheck.cleaned,
					hashPassword(password),
					existing.id
				);
				adminId = existing.id;
			} else {
				const info = db
					.prepare('INSERT INTO users (name, phone, password_hash, role) VALUES (?, ?, ?, ?)')
					.run(nameCheck.cleaned, phoneCheck.normalized, hashPassword(password), 'admin');
				adminId = Number(info.lastInsertRowid);
			}
			db.exec('COMMIT');
		} catch (err) {
			try {
				db.exec('ROLLBACK');
			} catch {
				// ignore
			}
			return json({ error: 'One-time Admin registration already locked.' }, { status: 403 });
		}

		setSetting('admin_phone', phoneCheck.normalized);
		if (typeof body.hallName === 'string' && body.hallName.trim().length >= 2) {
			setSetting('hall_name', body.hallName.trim().slice(0, 80));
		}
		if (typeof body.hallTagline === 'string' && body.hallTagline.trim()) {
			setSetting('hall_tagline', body.hallTagline.trim().slice(0, 120));
		}
		if (typeof body.hallAddress === 'string' && body.hallAddress.trim()) {
			setSetting('hall_address', body.hallAddress.trim().slice(0, 160));
		}
		if (isThemeId(body.colorProfile)) {
			setSetting('color_profile', body.colorProfile);
		}
		const token = createSession(adminId, cookies);
		logAudit({
			adminId,
			adminName: nameCheck.cleaned,
			action: 'setup_admin',
			targetType: 'user',
			targetId: String(adminId),
			detail: `One-time admin registration (${phoneCheck.normalized})`
		});

		let waStatus = null;
		if (startWaPairing) {
			waStatus = await connectWhatsApp({ phoneForPairing: phoneCheck.normalized, resetSession: true });
		}

		return json(
			{
				token,
				user: {
					id: adminId,
					name: nameCheck.cleaned,
					phone: phoneCheck.normalized,
					email: '',
					role: 'admin',
					whatsapp_verified: 0
				},
				waStatus
			},
			{ status: 201 }
		);
	}

	if (action === 'resignup_admin') {
		const limited = rateLimited(`auth:admin_resignup:${ip}`, 6);
		if (limited) return limited;

		const current = getUserFromCookies(cookies);
		const currentPassword = String(body.currentPassword || '');
		const currentPhoneRaw = String(body.currentPhone || '');

		// Must either be logged in as current admin OR provide valid current admin phone + password
		let existingAdmin:
			| { id: number; phone: string; password_hash: string }
			| undefined;

		if (current && current.role === 'admin') {
			existingAdmin = db
				.prepare("SELECT id, phone, password_hash FROM users WHERE id = ? AND role = 'admin'")
				.get(current.id) as { id: number; phone: string; password_hash: string } | undefined;
		} else {
			const curPhoneCheck = validatePhone(currentPhoneRaw, country);
			if (!curPhoneCheck.ok) {
				return json({ error: 'Current Admin phone is required to re-register.' }, { status: 400 });
			}
			existingAdmin = db
				.prepare("SELECT id, phone, password_hash FROM users WHERE phone = ? AND role = 'admin'")
				.get(curPhoneCheck.normalized) as
				| { id: number; phone: string; password_hash: string }
				| undefined;
			if (!existingAdmin || !verifyPassword(currentPassword, existingAdmin.password_hash)) {
				return json({ error: 'Invalid current Admin phone or password.' }, { status: 401 });
			}
		}

		if (!existingAdmin) {
			return json({ error: 'No existing admin account found.' }, { status: 404 });
		}

		const nameCheck = validateName(String(body.name || 'Study Hall Admin'));
		if (!nameCheck.ok) return json({ error: nameCheck.error }, { status: 400 });

		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const password = String(body.password || '');
		const pwCheck = validatePassword(password);
		if (!pwCheck.ok) return json({ error: pwCheck.error }, { status: 400 });

		// Ensure new phone isn't already taken by a separate member user
		const conflict = db
			.prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
			.get(phoneCheck.normalized, existingAdmin.id);
		if (conflict) {
			return json(
				{ error: 'That phone number belongs to an existing member account.' },
				{ status: 409 }
			);
		}

		db.prepare('UPDATE users SET name = ?, phone = ?, password_hash = ? WHERE id = ?').run(
			nameCheck.cleaned,
			phoneCheck.normalized,
			hashPassword(password),
			existingAdmin.id
		);
		db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existingAdmin.id);
		setSetting('admin_phone', phoneCheck.normalized);
		const token = createSession(existingAdmin.id, cookies);
		logAudit({
			adminId: existingAdmin.id,
			adminName: nameCheck.cleaned,
			action: 'resignup_admin',
			targetType: 'user',
			targetId: String(existingAdmin.id),
			detail: `Admin re-registered: phone ${existingAdmin.phone} -> ${phoneCheck.normalized}`
		});

		let waStatus = null;
		if (body.startWaPairing) {
			waStatus = await connectWhatsApp({ phoneForPairing: phoneCheck.normalized, resetSession: true });
		}

		return json({
			token,
			user: {
				id: existingAdmin.id,
				name: nameCheck.cleaned,
				phone: phoneCheck.normalized,
				email: '',
				role: 'admin',
				whatsapp_verified: 0
			},
			waStatus
		});
	}

	if (action === 'request_admin_otp') {
		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const limited = rateLimited(`auth:admin_otp:${ip}:${phoneCheck.normalized}`, 4);
		if (limited) return limited;

		const adminRow = db
			.prepare("SELECT id FROM users WHERE phone = ? AND role = 'admin'")
			.get(phoneCheck.normalized);
		if (!adminRow) {
			return json(
				{ error: 'No admin account is registered with this phone number.' },
				{ status: 404 }
			);
		}

		const res = await createAndSendAdminOtp(phoneCheck.normalized);
		if (!res.ok) return json({ error: res.error }, { status: 429 });
		const maskedPhone = `${phoneCheck.normalized.slice(0, 2)}******${phoneCheck.normalized.slice(-4)}`;
		return json({
			ok: true,
			maskedPhone,
			whatsappStatus: res.whatsappStatus,
			smsStatus: res.smsStatus
		});
	}

	if (action === 'reset_admin_password') {
		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const limited = rateLimited(`auth:admin_reset:${ip}:${phoneCheck.normalized}`, 8);
		if (limited) return limited;

		const otp = String(body.otp || '').trim();
		if (!/^\d{6}$/.test(otp)) {
			return json({ error: 'Enter the 6-digit reset code sent to your WhatsApp / SMS.' }, { status: 400 });
		}

		const newPassword = String(body.newPassword || '');
		const pwCheck = validatePassword(newPassword);
		if (!pwCheck.ok) return json({ error: pwCheck.error }, { status: 400 });

		const adminRow = db
			.prepare("SELECT id, name, phone, email, whatsapp_verified FROM users WHERE phone = ? AND role = 'admin'")
			.get(phoneCheck.normalized) as
			| { id: number; name: string; phone: string; email: string; whatsapp_verified: number }
			| undefined;
		if (!adminRow) {
			return json(
				{ error: 'No admin account is registered with this phone number.' },
				{ status: 404 }
			);
		}

		const verify = verifyAndConsumeAdminOtp(phoneCheck.normalized, otp);
		if (!verify.ok) return json({ error: verify.error }, { status: 401 });

		db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
			hashPassword(newPassword),
			adminRow.id
		);
		db.prepare('DELETE FROM sessions WHERE user_id = ?').run(adminRow.id);
		const token = createSession(adminRow.id, cookies);
		logAudit({
			adminId: adminRow.id,
			adminName: adminRow.name,
			action: 'reset_admin_password',
			targetType: 'user',
			targetId: String(adminRow.id),
			detail: `Admin password reset via OTP (${phoneCheck.normalized})`
		});

		return json({
			ok: true,
			token,
			user: {
				id: adminRow.id,
				name: adminRow.name,
				phone: adminRow.phone,
				email: adminRow.email,
				role: 'admin',
				whatsapp_verified: adminRow.whatsapp_verified
			}
		});
	}

	return json({ error: 'Unknown action' }, { status: 400 });
};
