import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SEATS, type PlanType, type ShiftId } from '#lib/data/floorplan';
import { getUserFromCookies } from '#lib/server/auth';
import { db } from '#lib/server/db';
import { validateStartDate } from '#lib/validation';

const ZONES = ['all', 'wing-a', 'pod-b', 'wing-c', 'pod-d'];

interface WaitlistRow {
	id: number;
	user_id: number | null;
	member_name: string;
	member_phone: string;
	zone: string;
	seat_id: string;
	shift: ShiftId;
	plan_type: string;
	start_date: string;
	status: string;
	notified_at: string | null;
	created_at: string;
}

export const GET: RequestHandler = async ({ cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	if (user.role === 'admin') {
		const entries = db.prepare('SELECT * FROM waitlist ORDER BY id DESC LIMIT 100').all();
		return json({ entries });
	}

	const entries = db
		.prepare(
			'SELECT * FROM waitlist WHERE user_id = ? OR member_phone = ? ORDER BY id DESC LIMIT 100'
		)
		.all(user.id, user.phone);
	return json({ entries });
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON body' }, { status: 400 });

	if (body.action === 'cancel') {
		const id = Number(body.id);
		if (!Number.isInteger(id) || id <= 0) {
			return json({ error: 'Invalid waitlist entry id.' }, { status: 400 });
		}

		const entry = db.prepare('SELECT * FROM waitlist WHERE id = ?').get(id) as
			| WaitlistRow
			| undefined;
		if (!entry) return json({ error: 'Waitlist entry not found.' }, { status: 404 });
		if (user.role !== 'admin' && entry.user_id !== user.id && entry.member_phone !== user.phone) {
			return json({ error: 'You do not have access to this waitlist entry.' }, { status: 403 });
		}
		if (entry.status !== 'waiting') {
			return json({ error: 'This waitlist entry is no longer active.' }, { status: 400 });
		}

		db.prepare("UPDATE waitlist SET status = 'cancelled' WHERE id = ?").run(id);
		const updated = db.prepare('SELECT * FROM waitlist WHERE id = ?').get(id);
		return json({ ok: true, entry: updated });
	}

	const zone = String(body.zone || 'all');
	if (!ZONES.includes(zone)) {
		return json({ error: 'Invalid zone' }, { status: 400 });
	}

	const seatId = String(body.seatId || '').trim().toUpperCase();
	if (seatId && !SEATS.some((s) => s.id === seatId)) {
		return json({ error: 'Invalid study hall seat ID' }, { status: 400 });
	}

	const shift = String(body.shift || 'fullday') as ShiftId;
	if (!['morning', 'evening', 'fullday', '24x7'].includes(shift)) {
		return json({ error: 'Invalid shift' }, { status: 400 });
	}

	const planType = String(body.planType || 'monthly') as PlanType;
	if (!['daily', 'weekly', 'monthly'].includes(planType)) {
		return json({ error: 'Invalid plan type' }, { status: 400 });
	}

	const startDate = String(body.startDate || new Date().toISOString().slice(0, 10));
	const dateCheck = validateStartDate(startDate);
	if (!dateCheck.ok) return json({ error: dateCheck.error }, { status: 400 });

	const duplicate = db
		.prepare(
			`SELECT id FROM waitlist
       WHERE member_phone = ? AND shift = ? AND start_date = ? AND seat_id = ? AND zone = ? AND status = 'waiting'`
		)
		.get(user.phone, shift, startDate, seatId, zone);
	if (duplicate) {
		return json(
			{ error: 'You already have an active waitlist entry for this selection.' },
			{ status: 409 }
		);
	}

	const info = db
		.prepare(
			`INSERT INTO waitlist (user_id, member_name, member_phone, zone, seat_id, shift, plan_type, start_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(user.id, user.name, user.phone, zone, seatId, shift, planType, startDate);

	const entry = db
		.prepare('SELECT * FROM waitlist WHERE id = ?')
		.get(Number(info.lastInsertRowid));
	return json({ entry }, { status: 201 });
};
