import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SEATS, SHIFTS, resolveShifts, type ShiftId } from '#lib/data/floorplan';
import { THEME_PROFILES, isThemeId } from '#lib/data/themes';
import { getUserFromCookies } from '#lib/server/auth';
import { db, getSettingsMap, hasAdminAccount, setSetting } from '#lib/server/db';
import { getExpiringBookings, getExpiryDaysAhead, runExpirySweep } from '#lib/server/expiry';
import {
	connectWhatsApp,
	disconnectWhatsApp,
	dispatchBookingNotifications,
	getWhatsAppStatus,
	sendCancellationAlert,
	sendCheckinAlert,
	sendSmsAlert
} from '#lib/server/messaging';
import { validatePhone } from '#lib/validation';

function requireAdmin(cookies: Parameters<RequestHandler>[0]['cookies']) {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') return null;
	return user;
}

type BookingRow = {
	id: number;
	booking_code: string;
	member_name: string;
	member_phone: string;
	seat_id: string;
	shift: ShiftId;
	plan_type: string;
	start_date: string;
	end_date: string;
	amount_inr: number;
	status: string;
	checked_in_at: string | null;
};

export const GET: RequestHandler = async ({ cookies }) => {
	const admin = requireAdmin(cookies);
	if (!admin) {
		return json({ error: 'Admin authorization required', hasAdmin: hasAdminAccount() }, { status: 403 });
	}

	const settings = getSettingsMap();
	const waStatus = getWhatsAppStatus();
	const bookings = db
		.prepare('SELECT * FROM bookings ORDER BY id DESC LIMIT 150')
		.all();
	const logs = db
		.prepare('SELECT * FROM message_logs ORDER BY id DESC LIMIT 60')
		.all();

	const today = new Date().toISOString().slice(0, 10);
	const activeToday = db
		.prepare(
			"SELECT COUNT(DISTINCT seat_id) AS cnt FROM bookings WHERE status != 'cancelled' AND start_date <= ? AND end_date >= ?"
		)
		.get(today, today) as { cnt: number };

	const revenueRow = db
		.prepare("SELECT COALESCE(SUM(amount_inr), 0) AS total FROM bookings WHERE status != 'cancelled'")
		.get() as { total: number };

	const membersRow = db
		.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'member'")
		.get() as { cnt: number };

	const expiringBookings = getExpiringBookings(getExpiryDaysAhead());

	return json({
		admin,
		settings,
		waStatus,
		bookings,
		logs,
		stats: {
			totalSeats: SEATS.length,
			occupiedToday: activeToday.cnt,
			availableToday: SEATS.length - activeToday.cnt,
			totalRevenueInr: revenueRow.total,
			expiringSoonCount: expiringBookings.length,
			totalMembersCount: membersRow.cnt
		},
		shifts: resolveShifts(settings.rates_json),
		themeProfiles: THEME_PROFILES,
		expiringBookings
	});
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	const admin = requireAdmin(cookies);
	if (!admin) {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON' }, { status: 400 });

	const action = String(body.action || '');
	const settings = getSettingsMap();
	const country = settings.default_country_code || '91';

	if (action === 'save_settings') {
		const allowedKeys = [
			'hall_name',
			'hall_address',
			'admin_phone',
			'default_country_code',
			'whatsapp_provider',
			'whatsapp_cloud_token',
			'whatsapp_cloud_phone_id',
			'twilio_sid',
			'twilio_token',
			'twilio_whatsapp_from',
			'twilio_sms_from',
			'sms_provider',
			'fast2sms_api_key',
			'msg91_auth_key',
			'msg91_template_id',
			'sms_webhook_url',
			'sms_webhook_secret',
			'send_admin_copy',
			'auto_send_on_signup',
			'hall_tagline',
			'color_profile',
			'rates_json',
			'banner_enabled',
			'banner_text',
			'bookings_paused',
			'expiry_alerts_auto',
			'expiry_alert_days'
		];
		const incoming = (body.settings || {}) as Record<string, unknown>;
		for (const key of allowedKeys) {
			if (key in incoming) {
				let val = String(incoming[key] ?? '').trim();
				if (key === 'admin_phone' && val) {
					const phoneCheck = validatePhone(val, country);
					if (!phoneCheck.ok) {
						return json({ error: `Admin Phone: ${phoneCheck.error}` }, { status: 400 });
					}
					val = phoneCheck.normalized;
				}
				if (key === 'color_profile' && !isThemeId(val)) {
					return json({ error: 'Unknown color profile.' }, { status: 400 });
				}
				if (key === 'hall_tagline' && val.length > 120) {
					return json({ error: 'Tagline must be 120 characters or fewer.' }, { status: 400 });
				}
				if (key === 'banner_text' && val.length > 300) {
					return json({ error: 'Banner text must be 300 characters or fewer.' }, { status: 400 });
				}
				if (key === 'banner_enabled' || key === 'bookings_paused' || key === 'expiry_alerts_auto') {
					val = val === 'true' ? 'true' : 'false';
				}
				if (key === 'expiry_alert_days') {
					const days = Number.parseInt(val, 10);
					if (!Number.isFinite(days) || days < 0 || days > 7) {
						return json({ error: 'Expiry alert days must be between 0 and 7.' }, { status: 400 });
					}
					val = String(days);
				}
				if (key === 'rates_json' && val) {
					let parsed: unknown;
					try {
						parsed = JSON.parse(val);
					} catch {
						return json({ error: 'Rates must be valid JSON.' }, { status: 400 });
					}
					if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
						return json({ error: 'Rates must be a JSON object keyed by shift ID.' }, { status: 400 });
					}
					for (const [shiftId, rates] of Object.entries(parsed as Record<string, unknown>)) {
						if (!SHIFTS.some((s) => s.id === shiftId)) {
							return json({ error: `Unknown shift "${shiftId}" in rates.` }, { status: 400 });
						}
						if (!rates || typeof rates !== 'object' || Array.isArray(rates)) {
							return json({ error: `Rates for "${shiftId}" must be an object.` }, { status: 400 });
						}
						for (const [rateKey, rateVal] of Object.entries(rates as Record<string, unknown>)) {
							if (!['dailyInr', 'weeklyInr', 'monthlyInr'].includes(rateKey)) {
								return json({ error: `Unknown rate "${rateKey}" for shift "${shiftId}".` }, { status: 400 });
							}
							if (
								typeof rateVal !== 'number' ||
								!Number.isInteger(rateVal) ||
								rateVal <= 0 ||
								rateVal > 100000
							) {
								return json(
									{ error: `Rate "${rateKey}" for "${shiftId}" must be a positive whole rupee amount (max ₹1,00,000).` },
									{ status: 400 }
								);
							}
						}
					}
				}
				setSetting(key, val);
			}
		}
		const updated = getSettingsMap();
		return json({ ok: true, settings: updated, shifts: resolveShifts(updated.rates_json) });
	}

	if (action === 'send_expiry_alerts') {
		const result = await runExpirySweep(true);
		return json({ ok: true, sentCount: result.sentCount, skippedCount: result.skippedCount });
	}

	if (action === 'wa_pair_phone') {
		const phoneCheck = validatePhone(String(body.phone || settings.admin_phone || ''), country);
		if (!phoneCheck.ok) {
			return json({ error: phoneCheck.error }, { status: 400 });
		}
		const phone = phoneCheck.normalized;
		setSetting('admin_phone', phone);
		setSetting('whatsapp_provider', 'baileys');
		const waStatus = await connectWhatsApp({ phoneForPairing: phone, resetSession: true });
		return json({ waStatus, adminPhone: phone });
	}

	if (action === 'wa_qr') {
		setSetting('whatsapp_provider', 'baileys');
		const waStatus = await connectWhatsApp({ resetSession: true });
		return json({ waStatus });
	}

	if (action === 'wa_status') {
		return json({ waStatus: getWhatsAppStatus() });
	}

	if (action === 'wa_disconnect') {
		const waStatus = await disconnectWhatsApp(true);
		return json({ waStatus });
	}

	if (action === 'test_alert') {
		const phoneCheck = validatePhone(
			String(body.phone || settings.admin_phone || admin.phone),
			country
		);
		if (!phoneCheck.ok) {
			return json({ error: `Test Phone: ${phoneCheck.error}` }, { status: 400 });
		}
		const targetPhone = phoneCheck.normalized;
		const today = new Date().toISOString().slice(0, 10);
		const testBooking = {
			booking_code: `SSH-TEST-${Math.floor(1000 + Math.random() * 9000)}`,
			member_name: `${admin.name} (Test Pass)`,
			member_phone: targetPhone,
			seat_id: 'S-001',
			zone_label: 'Wing A · Left Window',
			shift: 'fullday' as ShiftId,
			plan_type: 'daily',
			start_date: today,
			end_date: today,
			amount_inr: 100,
			status: 'confirmed'
		};
		const res = await dispatchBookingNotifications(testBooking);
		await sendSmsAlert(
			targetPhone,
			`Study Hall Booking test alert OK! Pass ${testBooking.booking_code} wired successfully.`,
			testBooking.booking_code
		);
		return json({ ok: true, result: res, testCode: testBooking.booking_code });
	}

	if (action === 'checkin') {
		const code = String(body.bookingCode || '').trim().toUpperCase();
		const row = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code) as
			| BookingRow
			| undefined;
		if (!row) return json({ error: `Pass ${code} not found` }, { status: 404 });
		if (row.status === 'cancelled') {
			return json({ error: `Pass ${code} was cancelled` }, { status: 400 });
		}
		if (row.status === 'checked_in') {
			return json(
				{ error: `Pass ${code} already checked in at ${row.checked_in_at}` },
				{ status: 409 }
			);
		}
		db.prepare(
			"UPDATE bookings SET status = 'checked_in', checked_in_at = datetime('now') WHERE booking_code = ?"
		).run(code);
		const updated = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code) as
			| BookingRow
			| undefined;
		const notifications = await sendCheckinAlert(
			{ ...row, zone_label: SEATS.find((s) => s.id === row.seat_id)?.zoneLabel },
			updated?.checked_in_at ?? ''
		);
		return json({ ok: true, booking: updated, notifications });
	}

	if (action === 'cancel_booking') {
		const code = String(body.bookingCode || '').trim().toUpperCase();
		const row = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code) as
			| BookingRow
			| undefined;
		if (!row) return json({ error: `Pass ${code} not found` }, { status: 404 });
		if (row.status === 'cancelled') {
			return json({ error: `Pass ${code} is already cancelled` }, { status: 400 });
		}
		db.prepare("UPDATE bookings SET status = 'cancelled' WHERE booking_code = ?").run(code);
		const reason = String(body.reason || '').trim();
		const notifications = await sendCancellationAlert(
			{ ...row, zone_label: SEATS.find((s) => s.id === row.seat_id)?.zoneLabel },
			admin.name,
			reason || undefined
		);
		return json({ ok: true, notifications });
	}

	if (action === 'resend_pass') {
		const code = String(body.bookingCode || '').trim().toUpperCase();
		const row = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code) as
			| {
					booking_code: string;
					member_name: string;
					member_phone: string;
					seat_id: string;
					shift: ShiftId;
					plan_type: string;
					start_date: string;
					end_date: string;
					amount_inr: number;
					status: string;
			  }
			| undefined;
		if (!row) return json({ error: 'Booking not found' }, { status: 404 });
		const res = await dispatchBookingNotifications({
			...row,
			zone_label: SEATS.find((s) => s.id === row.seat_id)?.zoneLabel
		});
		db.prepare('UPDATE bookings SET whatsapp_status = ?, sms_status = ? WHERE booking_code = ?').run(
			res.whatsappStatus,
			res.smsStatus,
			code
		);
		return json({ ok: true, notifications: res });
	}

	if (action === 'clear_demo') {
		db.prepare("DELETE FROM bookings WHERE notes = 'Sample active seat'").run();
		return json({ ok: true });
	}

	return json({ error: 'Unknown admin action' }, { status: 400 });
};
