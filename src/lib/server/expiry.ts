import { SEATS, addDaysIso } from '#lib/data/floorplan';
import { db, getSettingsMap } from '#lib/server/db';
import { sendExpiryAlert } from '#lib/server/messaging';

export interface ExpiringBookingRow {
	id: number;
	booking_code: string;
	member_name: string;
	member_phone: string;
	seat_id: string;
	shift: string;
	plan_type: string;
	start_date: string;
	end_date: string;
	amount_inr: number;
	status: string;
	checked_in_at: string | null;
	expiry_alert_sent_at: string | null;
	days_left: number;
}

export function getExpiryDaysAhead(): number {
	const settings = getSettingsMap();
	const parsed = Number.parseInt(settings.expiry_alert_days || '1', 10);
	if (!Number.isFinite(parsed)) return 1;
	return Math.max(0, Math.min(7, parsed));
}

export function getExpiringBookings(daysAhead: number): ExpiringBookingRow[] {
	const today = new Date().toISOString().slice(0, 10);
	const horizon = addDaysIso(today, daysAhead + 1);
	const rows = db
		.prepare(
			`SELECT id, booking_code, member_name, member_phone, seat_id, shift, plan_type,
			        start_date, end_date, amount_inr, status, checked_in_at, expiry_alert_sent_at
			 FROM bookings
			 WHERE status IN ('confirmed', 'checked_in') AND end_date >= ? AND end_date <= ?
			 ORDER BY end_date ASC, id ASC`
		)
		.all(today, horizon) as Array<Omit<ExpiringBookingRow, 'days_left'>>;
	const todayMs = Date.parse(`${today}T00:00:00Z`);
	return rows.map((row) => ({
		...row,
		days_left: Math.round((Date.parse(`${row.end_date}T00:00:00Z`) - todayMs) / 86400_000)
	}));
}

export async function runExpirySweep(
	forceManual = false
): Promise<{ sentCount: number; skippedCount: number }> {
	const settings = getSettingsMap();
	if (!forceManual && settings.expiry_alerts_auto !== 'true') {
		return { sentCount: 0, skippedCount: 0 };
	}

	const rows = getExpiringBookings(getExpiryDaysAhead());
	let sentCount = 0;
	let skippedCount = 0;

	for (const row of rows) {
		if (row.expiry_alert_sent_at) {
			skippedCount++;
			continue;
		}
		await sendExpiryAlert(
			{
				booking_code: row.booking_code,
				member_name: row.member_name,
				member_phone: row.member_phone,
				seat_id: row.seat_id,
				zone_label: SEATS.find((s) => s.id === row.seat_id)?.zoneLabel,
				shift: row.shift as 'morning' | 'evening' | 'fullday' | '24x7',
				plan_type: row.plan_type,
				start_date: row.start_date,
				end_date: row.end_date,
				amount_inr: row.amount_inr,
				status: row.status
			},
			row.days_left
		);
		db.prepare("UPDATE bookings SET expiry_alert_sent_at = datetime('now') WHERE id = ?").run(
			row.id
		);
		sentCount++;
	}

	return { sentCount, skippedCount };
}
