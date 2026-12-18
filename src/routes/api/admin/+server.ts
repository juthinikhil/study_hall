import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SEATS, type ShiftId } from '#lib/data/floorplan';
import { getUserFromCookies } from '#lib/server/auth';
import { db, getSettingsMap, hasAdminAccount, setSetting } from '#lib/server/db';
import {
	connectWhatsApp,
	disconnectWhatsApp,
	dispatchBookingNotifications,
	getWhatsAppStatus,
	sendSmsAlert
} from '#lib/server/messaging';
import { validatePhone } from '#lib/validation';

function requireAdmin(cookies: Parameters<RequestHandler>[0]['cookies']) {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') return null;
	return user;
}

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
			totalRevenueInr: revenueRow.total
		}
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
			'auto_send_on_signup'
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
				setSetting(key, val);
			}
		}
		return json({ ok: true, settings: getSettingsMap() });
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
			`Swaroop Study Hall test alert OK! Pass ${testBooking.booking_code} wired successfully.`,
			testBooking.booking_code
		);
		return json({ ok: true, result: res, testCode: testBooking.booking_code });
	}

	if (action === 'checkin') {
		const code = String(body.bookingCode || '').trim().toUpperCase();
		const row = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code) as
			| { id: number; status: string; seat_id: string; member_name: string }
			| undefined;
		if (!row) return json({ error: `Pass ${code} not found` }, { status: 404 });
		if (row.status === 'cancelled') {
			return json({ error: `Pass ${code} was cancelled` }, { status: 400 });
		}
		db.prepare(
			"UPDATE bookings SET status = 'checked_in', checked_in_at = datetime('now') WHERE booking_code = ?"
		).run(code);
		return json({
			ok: true,
			booking: db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code)
		});
	}

	if (action === 'cancel_booking') {
		const code = String(body.bookingCode || '').trim().toUpperCase();
		db.prepare("UPDATE bookings SET status = 'cancelled' WHERE booking_code = ?").run(code);
		return json({ ok: true });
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
