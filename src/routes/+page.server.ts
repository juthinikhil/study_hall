import type { PageServerLoad } from './$types';
import { SEATS, shiftsOverlap, type ShiftId } from '#lib/data/floorplan';
import { db } from '#lib/server/db';

export const load: PageServerLoad = async () => {
	const today = new Date().toISOString().slice(0, 10);
	const shift: ShiftId = 'fullday';

	const activeBookings = db
		.prepare(
			`SELECT seat_id, shift FROM bookings
       WHERE status != 'cancelled' AND start_date <= ? AND end_date >= ?`
		)
		.all(today, today) as Array<{ seat_id: string; shift: ShiftId }>;

	const bySeat = new Map<string, ShiftId[]>();
	for (const b of activeBookings) {
		const list = bySeat.get(b.seat_id) ?? [];
		list.push(b.shift);
		bySeat.set(b.seat_id, list);
	}

	let availableCount = 0;
	for (const seat of SEATS) {
		const bookedShifts = bySeat.get(seat.id) ?? [];
		if (!bookedShifts.some((s) => shiftsOverlap(shift, s))) {
			availableCount++;
		}
	}

	return {
		today,
		totalSeats: SEATS.length,
		availableCount
	};
};
