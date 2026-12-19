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
import { getUserFromCookies } from '#lib/server/auth';
import { db, getSettingsMap, logAudit } from '#lib/server/db';
import { dispatchBookingNotifications } from '#lib/server/messaging';
import { validateName, validatePhone, validateStartDate } from '#lib/validation';

const PAYMENT_STATUSES = ['paid', 'pending', 'partial'];
const PAYMENT_MODES = ['cash', 'upi', 'online', 'other'];

interface BookingRow {
	id: number;
	booking_code: string;
	user_id: number | null;
	member_name: string;
	member_phone: string;
	seat_id: string;
	shift: ShiftId;
	plan_type: string;
	start_date: string;
	end_date: string;
	amount_inr: number;
	status: string;
	payment_status: string;
	payment_mode: string;
	receipt_no: string;
}

export const GET: RequestHandler = async ({ url, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	const code = url.searchParams.get('code');
	if (code) {
		const row = db
			.prepare('SELECT * FROM bookings WHERE booking_code = ?')
			.get(code.trim().toUpperCase()) as BookingRow | undefined;
		if (!row) return json({ error: 'Booking pass not found' }, { status: 404 });
		if (user.role !== 'admin' && row.user_id !== user.id && row.member_phone !== user.phone) {
			return json({ error: 'You do not have access to this booking.' }, { status: 403 });
		}
		return json({ booking: row });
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

	const user = getUserFromCookies(cookies);
	if (!user) {
		return json({ error: 'Please sign in to book a desk.' }, { status: 401 });
	}

	const settings = getSettingsMap();
	const country = settings.default_country_code || '91';

	if (settings.bookings_paused === 'true') {
		return json(
			{ error: 'Online bookings are temporarily paused by the hall admin. Please contact reception or try again later.' },
			{ status: 423 }
		);
	}

	if (body.action === 'renew') {
		const bookingCode = String(body.bookingCode || '').trim().toUpperCase();
		if (!bookingCode) return json({ error: 'Booking code is required.' }, { status: 400 });

		const planType = String(body.planType || 'monthly') as PlanType;
		if (!['daily', 'weekly', 'monthly'].includes(planType)) {
			return json({ error: 'Invalid plan type' }, { status: 400 });
		}

		const existing = db
			.prepare('SELECT * FROM bookings WHERE booking_code = ?')
			.get(bookingCode) as BookingRow | undefined;
		if (!existing) return json({ error: 'Booking not found.' }, { status: 404 });
		if (existing.status === 'cancelled') {
			return json({ error: 'Cancelled bookings cannot be renewed.' }, { status: 400 });
		}
		if (
			user.role !== 'admin' &&
			existing.user_id !== user.id &&
			existing.member_phone !== user.phone
		) {
			return json({ error: 'You do not have access to this booking.' }, { status: 403 });
		}

		const days = planType === 'daily' ? 1 : planType === 'weekly' ? 7 : 30;
		const renewStart = addDaysIso(existing.end_date, 2);
		const renewEnd = addDaysIso(renewStart, days);
		const amountInr = calculatePrice(existing.shift, planType, resolveShifts(settings.rates_json));

		let paymentStatus = 'pending';
		let paymentMode = existing.payment_mode;
		let receiptNo = existing.receipt_no;
		if (user.role === 'admin') {
			const rawStatus = String(body.paymentStatus || existing.payment_status);
			paymentStatus = PAYMENT_STATUSES.includes(rawStatus) ? rawStatus : existing.payment_status;
			const rawMode = String(body.paymentMode || existing.payment_mode);
			paymentMode = PAYMENT_MODES.includes(rawMode) ? rawMode : existing.payment_mode;
			if (body.receiptNo !== undefined) {
				receiptNo = String(body.receiptNo || '').trim().slice(0, 60);
			}
		}

		try {
			db.exec('BEGIN IMMEDIATE');
			const overlapping = db
				.prepare(
					`SELECT shift FROM bookings
           WHERE seat_id = ? AND id != ? AND status != 'cancelled' AND start_date <= ? AND end_date >= ?`
				)
				.all(existing.seat_id, existing.id, renewEnd, renewStart) as Array<{ shift: ShiftId }>;

			if (overlapping.some((b) => shiftsOverlap(existing.shift, b.shift))) {
				db.exec('ROLLBACK');
				return json(
					{
						error: `Seat ${existing.seat_id} is already reserved for an overlapping shift between ${renewStart} and ${renewEnd}. Renewal is not possible for these dates.`
					},
					{ status: 409 }
				);
			}

			db.prepare(
				`UPDATE bookings
         SET end_date = ?, plan_type = ?, amount_inr = amount_inr + ?, payment_status = ?, payment_mode = ?, receipt_no = ?, expiry_alert_sent_at = NULL
         WHERE id = ?`
			).run(renewEnd, planType, amountInr, paymentStatus, paymentMode, receiptNo, existing.id);
			db.exec('COMMIT');
		} catch (err) {
			try {
				db.exec('ROLLBACK');
			} catch {
				// ignore
			}
			console.error('[bookings] renewal failed:', err);
			return json({ error: 'Could not complete renewal. Try again.' }, { status: 500 });
		}

		const updated = db
			.prepare('SELECT * FROM bookings WHERE booking_code = ?')
			.get(bookingCode) as unknown as BookingRow;

		const notif = await dispatchBookingNotifications({
			booking_code: bookingCode,
			member_name: updated.member_name,
			member_phone: updated.member_phone,
			seat_id: updated.seat_id,
			zone_label: SEATS.find((s) => s.id === updated.seat_id)?.zoneLabel,
			shift: updated.shift,
			plan_type: planType,
			start_date: updated.start_date,
			end_date: renewEnd,
			amount_inr: updated.amount_inr,
			status: updated.status
		});

		db.prepare('UPDATE bookings SET whatsapp_status = ?, sms_status = ? WHERE booking_code = ?').run(
			notif.whatsappStatus,
			notif.smsStatus,
			bookingCode
		);

		if (user.role === 'admin') {
			logAudit({
				adminId: user.id,
				adminName: user.name,
				action: 'renew_booking',
				targetType: 'booking',
				targetId: bookingCode,
				detail: `Renewed ${planType} until ${renewEnd} (+₹${amountInr}, payment ${paymentStatus})`
			});
		}

		return json({ ok: true, booking: updated, notifications: notif });
	}

	const seatId = String(body.seatId || '').trim().toUpperCase();
	const shift = String(body.shift || 'fullday') as ShiftId;
	const planType = String(body.planType || 'monthly') as PlanType;
	const startDate = String(body.startDate || new Date().toISOString().slice(0, 10));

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

	let paymentStatus = 'pending';
	let paymentMode = 'upi';
	let receiptNo = '';
	if (user.role === 'admin') {
		const rawStatus = String(body.paymentStatus || 'paid');
		paymentStatus = PAYMENT_STATUSES.includes(rawStatus) ? rawStatus : 'paid';
		const rawMode = String(body.paymentMode || 'cash');
		paymentMode = PAYMENT_MODES.includes(rawMode) ? rawMode : 'cash';
		receiptNo = String(body.receiptNo || '').trim().slice(0, 60);
	} else {
		const rawMode = String(body.paymentMode || 'upi');
		paymentMode = PAYMENT_MODES.includes(rawMode) ? rawMode : 'upi';
	}

	const days = planType === 'daily' ? 1 : planType === 'weekly' ? 7 : 30;
	const endDate = addDaysIso(startDate, days);
	const amountInr = calculatePrice(shift, planType, resolveShifts(settings.rates_json));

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
					error: `Seat ${seatId} is already reserved for an overlapping shift between ${startDate} and ${endDate}. Please pick another green seat.`
				},
				{ status: 409 }
			);
		}

		for (let attempt = 0; attempt < 10; attempt++) {
			const candidate = `SSH-${startDate.slice(2, 4)}${startDate.slice(5, 7)}-${crypto.randomInt(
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
			return json({ error: 'Could not allocate unique booking code. Please retry.' }, { status: 500 });
		}

		db.prepare(
			`INSERT INTO bookings (booking_code, user_id, member_name, member_phone, seat_id, shift, plan_type, start_date, end_date, amount_inr, status, payment_status, payment_mode, receipt_no)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`
		).run(
			bookingCode,
			user.id,
			nameCheck.cleaned,
			phoneCheck.normalized,
			seatId,
			shift,
			planType,
			startDate,
			endDate,
			amountInr,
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
