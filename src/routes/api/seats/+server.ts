import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { SEATS, shiftsOverlap, type ShiftId } from '#lib/data/floorplan';
import { db } from '#lib/server/db';
import { getUserFromCookies } from '#lib/server/auth';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const rawDate = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
	const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);
	const rawShift = url.searchParams.get('shift') || 'fullday';
	const requestedShift: ShiftId = ['morning', 'evening', 'fullday', '24x7'].includes(rawShift)
		? (rawShift as ShiftId)
		: 'fullday';
	const user = getUserFromCookies(cookies);
	const isAdmin = user?.role === 'admin';

	const activeBookings = db
		.prepare(
			`SELECT id, booking_code, seat_id, shift, plan_type, start_date, end_date, status, member_name
       FROM bookings
       WHERE status != 'cancelled' AND start_date <= ? AND end_date >= ?`
		)
		.all(date, date) as Array<{
		id: number;
		booking_code: string;
		seat_id: string;
		shift: ShiftId;
		plan_type: string;
		start_date: string;
		end_date: string;
		status: string;
		member_name: string;
	}>;

	const bySeat = new Map<string, typeof activeBookings>();
	for (const b of activeBookings) {
		const list = bySeat.get(b.seat_id) ?? [];
		list.push(b);
		bySeat.set(b.seat_id, list);
	}

	let availableCount = 0;
	let occupiedCount = 0;

	const seats = SEATS.map((seat) => {
		const seatBookings = bySeat.get(seat.id) ?? [];
		const conflict = seatBookings.some((b) => shiftsOverlap(requestedShift, b.shift));
		const hasAnyBooking = seatBookings.length > 0;

		let state: 'available' | 'occupied' | 'partial' = 'available';
		if (conflict) {
			state = 'occupied';
			occupiedCount++;
		} else if (hasAnyBooking) {
			state = 'partial';
			availableCount++;
		} else {
			availableCount++;
		}

		return {
			...seat,
			state,
			bookedShifts: seatBookings.map((b) => b.shift),
			...(isAdmin && seatBookings.length > 0
				? {
						activeBookings: seatBookings.map((b) => ({
							booking_code: b.booking_code,
							member_name: b.member_name,
							shift: b.shift,
							status: b.status,
							end_date: b.end_date
						}))
					}
				: {})
		};
	});

	return json({
		date,
		shift: requestedShift,
		total: SEATS.length,
		availableCount,
		occupiedCount,
		seats
	});
};
