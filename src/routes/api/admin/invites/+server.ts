import crypto from 'node:crypto';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	SEATS,
	addDaysIso,
	calculatePrice,
	shiftsOverlap,
	type PlanType,
	type ShiftId
} from '#lib/data/floorplan';
import { getUserFromCookies, hashPassword } from '#lib/server/auth';
import { db, getSettingsMap, logAudit } from '#lib/server/db';
import { dispatchBookingNotifications, sendSmsAlert } from '#lib/server/messaging';
import { validateName, validatePhone, validateStartDate } from '#lib/validation';

function requireAdmin(cookies: Parameters<RequestHandler>[0]['cookies']) {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') return null;
	return user;
}

export const GET: RequestHandler = async ({ url, cookies }) => {
	const token = url.searchParams.get('token')?.trim().toUpperCase();
	if (token) {
		const invite = db
			.prepare(
				'SELECT token, seat_id, shift, plan_type, start_date, end_date, amount_inr, invitee_name, status, booking_code FROM seat_invites WHERE token = ?'
			)
			.get(token) as
			| {
					token: string;
					seat_id: string;
					shift: ShiftId;
					plan_type: string;
					start_date: string;
					end_date: string;
					amount_inr: number;
					invitee_name: string;
					status: string;
					booking_code: string;
			  }
			| undefined;
		if (!invite) {
			return json({ error: 'Invite link not found.' }, { status: 404 });
		}
		const seat = SEATS.find((s) => s.id === invite.seat_id);
		return json({
			invite: {
				...invite,
				zone_label: seat?.zoneLabel ?? 'Main Study Hall'
			}
		});
	}

	const admin = requireAdmin(cookies);
	if (!admin) {
		return json({ error: 'Admin authorization required.' }, { status: 403 });
	}

	const invites = db.prepare('SELECT * FROM seat_invites ORDER BY id DESC LIMIT 100').all();
	return json({ invites });
};

export const POST: RequestHandler = async ({ request, cookies, url }) => {
	const admin = requireAdmin(cookies);
	if (!admin) {
		return json({ error: 'Admin authorization required.' }, { status: 403 });
	}

	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON body.' }, { status: 400 });

	const action = String(body.action || '');
	const settings = getSettingsMap();
	const country = settings.default_country_code || '91';

	if (action === 'create_invite') {
		const seatId = String(body.seatId || '').trim().toUpperCase();
		const shift = String(body.shift || 'fullday') as ShiftId;
		const planType = String(body.planType || 'monthly') as PlanType;
		const startDate = String(body.startDate || new Date().toISOString().slice(0, 10));
		const notes = String(body.notes || '').trim().slice(0, 200);
		const sendNow = Boolean(body.sendNow);

		const seatDef = SEATS.find((s) => s.id === seatId);
		if (!seatDef) return json({ error: 'Select a valid study desk.' }, { status: 400 });
		if (!['morning', 'evening', 'fullday', '24x7'].includes(shift)) {
			return json({ error: 'Invalid shift.' }, { status: 400 });
		}
		if (!['daily', 'weekly', 'monthly'].includes(planType)) {
			return json({ error: 'Invalid plan type.' }, { status: 400 });
		}
		const dateCheck = validateStartDate(startDate);
		if (!dateCheck.ok) return json({ error: dateCheck.error }, { status: 400 });

		let inviteeName = '';
		if (String(body.inviteeName || '').trim()) {
			const nCheck = validateName(String(body.inviteeName));
			if (!nCheck.ok) return json({ error: nCheck.error }, { status: 400 });
			inviteeName = nCheck.cleaned;
		}

		let inviteePhone = '';
		if (String(body.inviteePhone || '').trim()) {
			const pCheck = validatePhone(String(body.inviteePhone), country);
			if (!pCheck.ok) return json({ error: pCheck.error }, { status: 400 });
			inviteePhone = pCheck.normalized;
		}

		const days = planType === 'daily' ? 1 : planType === 'weekly' ? 7 : 30;
		const endDate = addDaysIso(startDate, days);
		const customAmount = Number(body.amountInr);
		const amountInr =
			Number.isFinite(customAmount) && customAmount >= 0
				? Math.round(customAmount)
				: calculatePrice(shift, planType);

		const overlapping = db
			.prepare(
				`SELECT shift FROM bookings
         WHERE seat_id = ? AND status != 'cancelled' AND start_date <= ? AND end_date >= ?`
			)
			.all(seatId, endDate, startDate) as Array<{ shift: ShiftId }>;

		if (overlapping.some((b) => shiftsOverlap(shift, b.shift))) {
			return json(
				{
					error: `Desk ${seatId} already has an overlapping booking between ${startDate} and ${endDate}.`
				},
				{ status: 409 }
			);
		}

		const pendingInvites = db
			.prepare(
				`SELECT shift FROM seat_invites
         WHERE status = 'pending' AND seat_id = ? AND start_date <= ? AND end_date >= ?`
			)
			.all(seatId, endDate, startDate) as Array<{ shift: ShiftId }>;

		if (pendingInvites.some((i) => shiftsOverlap(shift, i.shift))) {
			return json(
				{
					error: `Desk ${seatId} already has a pending invite between ${startDate} and ${endDate}.`
				},
				{ status: 409 }
			);
		}

		const token = `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
		db.prepare(
			`INSERT INTO seat_invites (token, seat_id, shift, plan_type, start_date, end_date, amount_inr, invitee_name, invitee_phone, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
		).run(token, seatId, shift, planType, startDate, endDate, amountInr, inviteeName, inviteePhone, notes);
		logAudit({
			adminId: admin.id,
			adminName: admin.name,
			action: 'create_invite',
			targetType: 'invite',
			targetId: token,
			detail: `${seatId} · ${shift} · ${startDate} → ${endDate}`
		});

		const inviteUrl = `${url.origin}/?invite=${token}`;
		const hallName = settings.hall_name || 'Study Hall Booking';
		const msgText = [
			`Hello${inviteeName ? ` ${inviteeName}` : ''}!`,
			`Your seat *${seatId}* (${seatDef.zoneLabel}) at *${hallName}* is ready to claim.`,
			`Shift: ${shift.toUpperCase()} · ${planType.toUpperCase()} (₹${amountInr})`,
			`Dates: ${startDate} to ${endDate}`,
			``,
			`Tap below to sign up and receive your Barcode Entry Pass:`,
			inviteUrl
		].join('\n');

		const waMeUrl = inviteePhone
			? `https://wa.me/${inviteePhone}?text=${encodeURIComponent(msgText)}`
			: `https://wa.me/?text=${encodeURIComponent(msgText)}`;

		let smsStatus = 'skipped';
		if (sendNow && inviteePhone) {
			const sms = await sendSmsAlert(
				inviteePhone,
				`${hallName}: Seat ${seatId} reserved for you! Sign up to claim your pass: ${inviteUrl}`,
				token
			);
			smsStatus = sms.status;
		}

		const created = db.prepare('SELECT * FROM seat_invites WHERE token = ?').get(token);
		return json({ invite: created, inviteUrl, waMeUrl, smsStatus }, { status: 201 });
	}

	if (action === 'revoke_invite') {
		const token = String(body.token || '').trim().toUpperCase();
		db.prepare("UPDATE seat_invites SET status = 'revoked' WHERE token = ? AND status = 'pending'").run(
			token
		);
		logAudit({
			adminId: admin.id,
			adminName: admin.name,
			action: 'revoke_invite',
			targetType: 'invite',
			targetId: token
		});
		return json({ ok: true });
	}

	if (action === 'onboard_existing') {
		const nameCheck = validateName(String(body.memberName || ''));
		if (!nameCheck.ok) return json({ error: nameCheck.error }, { status: 400 });

		const phoneCheck = validatePhone(String(body.memberPhone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const seatId = String(body.seatId || '').trim().toUpperCase();
		const seatDef = SEATS.find((s) => s.id === seatId);
		if (!seatDef) return json({ error: 'Select a valid study desk.' }, { status: 400 });

		const shift = String(body.shift || 'fullday') as ShiftId;
		const planType = String(body.planType || 'monthly') as PlanType;
		if (!['morning', 'evening', 'fullday', '24x7'].includes(shift)) {
			return json({ error: 'Invalid shift.' }, { status: 400 });
		}
		if (!['daily', 'weekly', 'monthly'].includes(planType)) {
			return json({ error: 'Invalid plan type.' }, { status: 400 });
		}

		// Allow backdated start_date & custom end_date for ongoing/old members!
		const startDate = String(body.startDate || new Date().toISOString().slice(0, 10)).trim();
		const days = planType === 'daily' ? 1 : planType === 'weekly' ? 7 : 30;
		const endDate = String(body.endDate || addDaysIso(startDate, days)).trim();
		if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
			return json({ error: 'Use valid YYYY-MM-DD dates.' }, { status: 400 });
		}
		if (endDate < startDate) {
			return json({ error: 'End date cannot be before start date.' }, { status: 400 });
		}

		const rawAmt = Number(body.amountInr);
		const amountInr =
			Number.isFinite(rawAmt) && rawAmt >= 0
				? Math.round(rawAmt)
				: calculatePrice(shift, planType);
		const notes = String(body.notes || 'Ongoing member').trim().slice(0, 200);
		const sendPassNow = Boolean(body.sendPassNow);

		const paymentStatus = String(body.paymentStatus || 'paid');
		if (!['paid', 'pending', 'partial'].includes(paymentStatus)) {
			return json({ error: 'Invalid payment status.' }, { status: 400 });
		}
		const paymentMode = String(body.paymentMode || 'cash');
		if (!['cash', 'upi', 'online', 'other'].includes(paymentMode)) {
			return json({ error: 'Invalid payment mode.' }, { status: 400 });
		}
		const receiptNo = String(body.receiptNo || '').trim().slice(0, 60);

		let userId: number | null = null;
		const existingUser = db
			.prepare('SELECT id FROM users WHERE phone = ?')
			.get(phoneCheck.normalized) as { id: number } | undefined;

		if (existingUser) {
			userId = existingUser.id;
		} else {
			const randomPw = crypto.randomBytes(12).toString('hex') + 'A1';
			const info = db
				.prepare('INSERT INTO users (name, phone, password_hash, role, notes) VALUES (?, ?, ?, ?, ?)')
				.run(nameCheck.cleaned, phoneCheck.normalized, hashPassword(randomPw), 'member', notes);
			userId = Number(info.lastInsertRowid);
		}

		let bookingCode = '';
		try {
			db.exec('BEGIN IMMEDIATE');
			const overlapping = db
				.prepare(
					`SELECT shift FROM bookings
           WHERE seat_id = ? AND status != 'cancelled' AND start_date <= ? AND end_date >= ?`
				)
				.all(seatId, endDate, startDate) as Array<{ shift: ShiftId }>;

			if (overlapping.some((b) => shiftsOverlap(shift, b.shift))) {
				db.exec('ROLLBACK');
				return json(
					{
						error: `Desk ${seatId} already has an overlapping booking between ${startDate} and ${endDate}.`
					},
					{ status: 409 }
				);
			}

			for (let attempt = 0; attempt < 10; attempt++) {
				const candidate = `SSH-${startDate.slice(2, 4)}${startDate.slice(5, 7)}-${crypto.randomInt(
					1000,
					9999
				)}`;
				const taken = db
					.prepare('SELECT 1 FROM bookings WHERE booking_code = ?')
					.get(candidate);
				if (!taken) {
					bookingCode = candidate;
					break;
				}
			}
			if (!bookingCode) {
				db.exec('ROLLBACK');
				return json({ error: 'Could not allocate unique booking code. Please retry.' }, { status: 500 });
			}

			db.prepare(
				`INSERT INTO bookings (booking_code, user_id, member_name, member_phone, seat_id, shift, plan_type, start_date, end_date, amount_inr, status, notes, payment_status, payment_mode, receipt_no)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)`
			).run(
				bookingCode,
				userId,
				nameCheck.cleaned,
				phoneCheck.normalized,
				seatId,
				shift,
				planType,
				startDate,
				endDate,
				amountInr,
				notes,
				paymentStatus,
				paymentMode,
				receiptNo
			);
			db.exec('COMMIT');
		} catch (err) {
			try {
				db.exec('ROLLBACK');
			} catch {
				// ignore
			}
			console.error('[invites] onboard_existing error:', err);
			return json({ error: 'Could not save ongoing member booking.' }, { status: 500 });
		}

		logAudit({
			adminId: admin.id,
			adminName: admin.name,
			action: 'onboard_existing',
			targetType: 'booking',
			targetId: bookingCode,
			detail: `${seatId} · ${shift} · ${paymentStatus} · ${nameCheck.cleaned}`
		});

		let notifications: {
			whatsappStatus: string;
			smsStatus: string;
			waMeFallbackUrl: string;
		} | null = null;

		if (sendPassNow) {
			const res = await dispatchBookingNotifications({
				booking_code: bookingCode,
				member_name: nameCheck.cleaned,
				member_phone: phoneCheck.normalized,
				seat_id: seatId,
				zone_label: seatDef.zoneLabel,
				shift,
				plan_type: planType,
				start_date: startDate,
				end_date: endDate,
				amount_inr: amountInr,
				status: 'confirmed'
			});
			db.prepare('UPDATE bookings SET whatsapp_status = ?, sms_status = ? WHERE booking_code = ?').run(
				res.whatsappStatus,
				res.smsStatus,
				bookingCode
			);
			notifications = res;
		}

		const created = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(bookingCode);
		return json({ booking: created, notifications }, { status: 201 });
	}

	return json({ error: 'Unknown invites action.' }, { status: 400 });
};
