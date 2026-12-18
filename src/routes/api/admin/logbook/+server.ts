import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getUserFromCookies } from '#lib/server/auth';
import { db } from '#lib/server/db';

interface LogbookEntry {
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
	created_at: string;
	notes: string | null;
	user_id: number | null;
	registered_name: string | null;
	email: string | null;
	member_notes: string | null;
}

function csvCell(value: unknown): string {
	const s = value === null || value === undefined ? '' : String(value);
	return `"${s.replace(/"/g, '""')}"`;
}

export const GET: RequestHandler = async ({ url, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const q = (url.searchParams.get('q') || '').trim();
	const status = (url.searchParams.get('status') || '').trim();
	const format = (url.searchParams.get('format') || '').trim();

	const conditions: string[] = [];
	const params: Array<string> = [];
	if (q) {
		conditions.push(
			'(b.booking_code LIKE ? OR b.member_name LIKE ? OR b.member_phone LIKE ? OR b.seat_id LIKE ?)'
		);
		const like = `%${q}%`;
		params.push(like, like, like, like);
	}
	if (['confirmed', 'checked_in', 'cancelled'].includes(status)) {
		conditions.push('b.status = ?');
		params.push(status);
	}
	const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

	const entries = db
		.prepare(
			`SELECT b.id, b.booking_code, b.member_name, b.member_phone, b.seat_id, b.shift, b.plan_type,
			        b.start_date, b.end_date, b.amount_inr, b.status, b.checked_in_at, b.created_at, b.notes,
			        u.id AS user_id, u.name AS registered_name, u.email, u.notes AS member_notes
			 FROM bookings b
			 LEFT JOIN users u ON u.id = COALESCE(b.user_id, (SELECT id FROM users WHERE phone = b.member_phone LIMIT 1))
			 ${where}
			 ORDER BY b.id DESC
			 LIMIT 1000`
		)
		.all(...params) as unknown as LogbookEntry[];

	if (format === 'csv') {
		const header = [
			'Booking Code',
			'Member',
			'Phone',
			'Email',
			'Seat',
			'Shift',
			'Plan',
			'Start Date',
			'End Date',
			'Amount INR',
			'Status',
			'Checked In At',
			'Booked At',
			'Booking Notes',
			'Member Notes'
		];
		const rows = entries.map((e) =>
			[
				e.booking_code,
				e.registered_name || e.member_name,
				e.member_phone,
				e.email ?? '',
				e.seat_id,
				e.shift,
				e.plan_type,
				e.start_date,
				e.end_date,
				e.amount_inr,
				e.status,
				e.checked_in_at ?? '',
				e.created_at,
				e.notes ?? '',
				e.member_notes ?? ''
			]
				.map(csvCell)
				.join(',')
		);
		const csv = [header.map(csvCell).join(','), ...rows].join('\r\n');
		const today = new Date().toISOString().slice(0, 10);
		return new Response(csv, {
			headers: {
				'Content-Type': 'text/csv; charset=utf-8',
				'Content-Disposition': `attachment; filename="study-hall-logbook-${today}.csv"`
			}
		});
	}

	return json({ entries });
};
