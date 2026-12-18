import crypto from 'node:crypto';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	SEATS,
	addDaysIso,
	calculatePrice,
	resolveShifts,
	shiftsOverlap,
	type PlanType,
	type ShiftId
} from '#lib/data/floorplan';
import { createSession, getUserFromCookies, hashPassword } from '#lib/server/auth';
import { db, getSettingsMap } from '#lib/server/db';
import { dispatchBookingNotifications } from '#lib/server/messaging';
import {
	validateName,
	validatePassword,
	validatePhone,
	validateStartDate
} from '#lib/validation';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const code = url.searchParams.get('code');
	if (code) {
		const row = db
			.prepare('SELECT * FROM bookings WHERE booking_code = ?')
			.get(code.trim().toUpperCase());
		if (!row) return json({ error: 'Booking pass not found' }, { status: 404 });
		return json({ booking: row });
	}

	const user = getUserFromCookies(cookies);
	if (!user) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	if (user.role === 'admin') {
		const q = (url.searchParams.get('q') || '').trim();
		const rows = q
			? db
					.prepare(
						`SELECT * FROM bookings
             WHERE booking_code LIKE ? OR member_name LIKE ? OR member_phone LIKE ? OR seat_id LIKE ?
             ORDER BY id DESC LIMIT 200`
					)
					.all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
			: db.prepare('SELECT * FROM bookings ORDER BY id DESC LIMIT 200').all();
		return json({ bookings: rows });
	}

	const rows = db
		.prepare(
			'SELECT * FROM bookings WHERE user_id = ? OR member_phone = ? ORDER BY id DESC LIMIT 50'
		)
		.all(user.id, user.phone);
	return json({ bookings: rows });
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON body' }, { status: 400 });

	const settings = getSettingsMap();
	const country = settings.default_country_code || '91';

	if (settings.bookings_paused === 'true') {
		return json(
			{ error: 'Online bookings are temporarily paused by the hall admin. Please contact reception or try again later.' },
			{ status: 423 }
		);
	}

	const seatId = String(body.seatId || '').trim().toUpperCase();
	const shift = String(body.shift || 'fullday') as ShiftId;
	const planType = String(body.planType || 'monthly') as PlanType;
	const startDate = String(body.startDate || new Date().toISOString().slice(0, 10));
	const password = String(body.password || '');
	const createAccount = Boolean(body.createAccount);

	const seatDef = SEATS.find((s) => s.id === seatId);
	if (!seatDef) return json({ error: 'Invalid study hall seat ID' }, { status: 400 });
	if (!['morning', 'evening', 'fullday', '24x7'].includes(shift)) {
		return json({ error: 'Invalid shift' }, { status: 400 });
	}
	if (!['daily', 'weekly', 'monthly'].includes(planType)) {
		return json({ error: 'Invalid plan type' }, { status: 400 });
	}

	const dateCheck = validateStartDate(startDate);
	if (!dateCheck.ok) return json({ error: dateCheck.error }, { status: 400 });

	const nameCheck = validateName(String(body.memberName || ''));
	if (!nameCheck.ok) return json({ error: nameCheck.error }, { status: 400 });

	const phoneCheck = validatePhone(String(body.memberPhone || ''), country);
	if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

	let currentUser = getUserFromCookies(cookies);

	if (!currentUser && createAccount) {
		const pwCheck = validatePassword(password);
		if (!pwCheck.ok) {
			return json({ error: `Account creation: ${pwCheck.error}` }, { status: 400 });
		}
		const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(phoneCheck.normalized) as
			| { id: number }
			| undefined;
		if (existing) {
			return json(
				{
					error:
						'An account already exists with this phone number. Uncheck "Create Account" or sign in first.'
				},
				{ status: 409 }
			);
		}
		const info = db
			.prepare('INSERT INTO users (name, phone, password_hash, role) VALUES (?, ?, ?, ?)')
			.run(nameCheck.cleaned, phoneCheck.normalized, hashPassword(password), 'member');
		const newId = Number(info.lastInsertRowid);
		createSession(newId, cookies);
		currentUser = {
			id: newId,
			name: nameCheck.cleaned,
			phone: phoneCheck.normalized,
			email: '',
			role: 'member',
			whatsapp_verified: 0
		};
	}

	const days = planType === 'daily' ? 1 : planType === 'weekly' ? 7 : 30;
	const endDate = addDaysIso(startDate, days);
	const amountInr = calculatePrice(shift, planType, resolveShifts(settings.rates_json));

	const bookingCode = `SSH-${startDate.slice(2, 4)}${startDate.slice(5, 7)}-${crypto.randomInt(
		1000,
		9999
	)}`;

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
					error: `Seat ${seatId} is already reserved for an overlapping shift between ${startDate} and ${endDate}. Please pick another green seat.`
				},
				{ status: 409 }
			);
		}

		db.prepare(
			`INSERT INTO bookings (booking_code, user_id, member_name, member_phone, seat_id, shift, plan_type, start_date, end_date, amount_inr, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')`
		).run(
			bookingCode,
			currentUser?.id ?? null,
			nameCheck.cleaned,
			phoneCheck.normalized,
			seatId,
			shift,
			planType,
			startDate,
			endDate,
			amountInr
		);
		db.exec('COMMIT');
	} catch (err) {
		try {
			db.exec('ROLLBACK');
		} catch {
			// ignore
		}
		console.error('[bookings] DB insert failed:', err);
		return json({ error: 'Could not complete reservation. Try again.' }, { status: 500 });
	}

	const notif = await dispatchBookingNotifications({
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
		notif.whatsappStatus,
		notif.smsStatus,
		bookingCode
	);

	const created = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(bookingCode);

	return json(
		{
			booking: created,
			notifications: notif
		},
		{ status: 201 }
	);
};
