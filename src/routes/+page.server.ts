import type { PageServerLoad } from './$types';
import { SEATS, SHIFTS, resolveShifts, shiftsOverlap, type ShiftId } from '#lib/data/floorplan';
import { db, getSettingsMap } from '#lib/server/db';

export const load: PageServerLoad = async () => {
	const now = new Date();
	const today = now.toISOString().slice(0, 10);
	const serverHour = now.getHours();
	const serverMinute = now.getMinutes();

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

	const perShift: Record<ShiftId, number> = {
		morning: 0,
		evening: 0,
		fullday: 0,
		'24x7': 0
	};

	for (const s of SHIFTS) {
		let open = 0;
		for (const seat of SEATS) {
			const bookedShifts = bySeat.get(seat.id) ?? [];
			if (!bookedShifts.some((b) => shiftsOverlap(s.id, b))) {
				open++;
			}
		}
		perShift[s.id] = open;
	}

	// Default live preview matches the time-of-day shift
	const defaultShift: ShiftId =
		serverHour >= 22 || serverHour < 6
			? '24x7'
			: serverHour < 14
				? 'morning'
				: 'evening';

	const initialSeats = SEATS.map((seat) => {
		const bookedShifts = bySeat.get(seat.id) ?? [];
		const conflict = bookedShifts.some((b) => shiftsOverlap(defaultShift, b));
		const state: 'available' | 'occupied' | 'partial' = conflict
			? 'occupied'
			: bookedShifts.length > 0
				? 'partial'
				: 'available';
		return { ...seat, state, bookedShifts };
	});

	return {
		today,
		serverHour,
		serverMinute,
		defaultShift,
		totalSeats: SEATS.length,
		availableCount: perShift.fullday,
		perShift,
		initialSeats,
		shifts: resolveShifts(getSettingsMap().rates_json)
	};
};
