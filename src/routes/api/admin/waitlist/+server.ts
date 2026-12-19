import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SEATS, shiftsOverlap, type ShiftId } from '#lib/data/floorplan';
import { getUserFromCookies } from '#lib/server/auth';
import { db, logAudit } from '#lib/server/db';
import { sendWaitlistAlert } from '#lib/server/messaging';

type WaitlistRow = {
	id: number;
	member_name: string;
	member_phone: string;
	zone: string;
	seat_id: string;
	shift: ShiftId;
	plan_type: string;
	start_date: string;
	status: string;
};

export const GET: RequestHandler = async ({ cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const entries = db.prepare('SELECT * FROM waitlist ORDER BY id DESC LIMIT 150').all();
	return json({ entries });
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON' }, { status: 400 });

	const action = String(body.action || '');
	const entryId = Number(body.id);
	if (!Number.isInteger(entryId) || entryId <= 0) {
		return json({ error: 'Invalid waitlist entry id.' }, { status: 400 });
	}

	if (action === 'notify') {
		const entry = db
			.prepare("SELECT * FROM waitlist WHERE id = ? AND status = 'waiting'")
			.get(entryId) as WaitlistRow | undefined;
		if (!entry) {
			return json({ error: 'Waiting entry not found.' }, { status: 404 });
		}

		const candidates = entry.seat_id
			? SEATS.filter((s) => s.id === entry.seat_id)
			: entry.zone && entry.zone !== 'all'
				? SEATS.filter((s) => s.zone === entry.zone)
				: SEATS;

		const active = db
			.prepare(
				`SELECT seat_id, shift FROM bookings
         WHERE status != 'cancelled' AND start_date <= ? AND end_date >= ?`
			)
			.all(entry.start_date, entry.start_date) as Array<{ seat_id: string; shift: ShiftId }>;

		const openSeat = candidates.find(
			(seat) =>
				!active.some((b) => b.seat_id === seat.id && shiftsOverlap(entry.shift, b.shift))
		);
		if (!openSeat) {
			return json(
				{ error: 'No open desk is available for this waitlist entry yet.' },
				{ status: 409 }
			);
		}

		const notifications = await sendWaitlistAlert({
			member_name: entry.member_name,
			member_phone: entry.member_phone,
			seat_id: openSeat.id,
			zone_label: openSeat.zoneLabel,
			shift: entry.shift,
			start_date: entry.start_date
		});
		db.prepare(
			"UPDATE waitlist SET status = 'notified', notified_at = datetime('now') WHERE id = ?"
		).run(entry.id);
		logAudit({
			adminId: user.id,
			adminName: user.name,
			action: 'waitlist_notify',
			targetType: 'waitlist',
			targetId: String(entry.id),
			detail: `${openSeat.id} · ${entry.member_name}`
		});
		return json({ ok: true, seatId: openSeat.id, notifications });
	}

	if (action === 'remove') {
		const info = db
			.prepare("UPDATE waitlist SET status = 'removed' WHERE id = ?")
			.run(entryId);
		if (info.changes === 0) {
			return json({ error: 'Waitlist entry not found.' }, { status: 404 });
		}
		logAudit({
			adminId: user.id,
			adminName: user.name,
			action: 'waitlist_remove',
			targetType: 'waitlist',
			targetId: String(entryId)
		});
		return json({ ok: true });
	}

	return json({ error: 'Unknown waitlist action' }, { status: 400 });
};
