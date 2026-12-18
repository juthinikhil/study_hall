import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	clearSession,
	createSession,
	getUserFromCookies,
	hashPassword,
	verifyPassword
} from '#lib/server/auth';
import { db, getSettingsMap, hasAdminAccount, setSetting } from '#lib/server/db';
import { connectWhatsApp, sendSignupWelcome } from '#lib/server/messaging';
import { createAndSendAdminOtp, verifyAndConsumeAdminOtp } from '#lib/server/otp';
import { validateName, validatePassword, validatePhone } from '#lib/validation';

export const GET: RequestHandler = async ({ cookies }) => {
	return json({
		user: getUserFromCookies(cookies),
		hasAdmin: hasAdminAccount()
	});
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid request body' }, { status: 400 });

	const action = String(body.action || '');
	const settings = getSettingsMap();
	const country = settings.default_country_code || '91';

	if (action === 'logout') {
		clearSession(cookies);
		return json({ ok: true });
	}

	if (action === 'login') {
		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) {
			return json({ error: phoneCheck.error }, { status: 400 });
		}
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
		createSession(user.id, cookies);
		return json({
			user: {
				id: user.id,
				name: user.name,
				phone: user.phone,
				email: user.email,
				role: user.role,
				whatsapp_verified: user.whatsapp_verified
			}
		});
	}

	if (action === 'signup') {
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

		const info = db
			.prepare(
				'INSERT INTO users (name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, ?)'
			)
			.run(nameCheck.cleaned, phoneCheck.normalized, email, hashPassword(password), 'member');
		const userId = Number(info.lastInsertRowid);
		createSession(userId, cookies);

		let welcome = { whatsappStatus: 'skipped', smsStatus: 'skipped' };
		if (settings.auto_send_on_signup === 'true') {
			welcome = await sendSignupWelcome(nameCheck.cleaned, phoneCheck.normalized);
		}

		return json(
			{
				user: {
					id: userId,
					name: nameCheck.cleaned,
					phone: phoneCheck.normalized,
					email,
					role: 'member',
					whatsapp_verified: 0
				},
				welcome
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
		createSession(adminId, cookies);

		let waStatus = null;
		if (startWaPairing) {
			waStatus = await connectWhatsApp({ phoneForPairing: phoneCheck.normalized, resetSession: true });
		}

		return json(
			{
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
		setSetting('admin_phone', phoneCheck.normalized);
		createSession(existingAdmin.id, cookies);

		let waStatus = null;
		if (body.startWaPairing) {
			waStatus = await connectWhatsApp({ phoneForPairing: phoneCheck.normalized, resetSession: true });
		}

		return json({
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
		return json({
			ok: true,
			whatsappStatus: res.whatsappStatus,
			smsStatus: res.smsStatus
		});
	}

	if (action === 'reset_admin_password') {
		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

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
		createSession(adminRow.id, cookies);

		return json({
			ok: true,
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
