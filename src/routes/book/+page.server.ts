import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { SEATS, resolveShifts, shiftsOverlap, type ShiftId } from '#lib/data/floorplan';
import { getUserFromCookies } from '#lib/server/auth';
import { db, getSettingsMap, hasAdminAccount } from '#lib/server/db';

export const load: PageServerLoad = async ({ url, cookies }) => {
	if (!hasAdminAccount() || !getUserFromCookies(cookies)) {
		throw redirect(302, '/');
	}
	const today = new Date().toISOString().slice(0, 10);
	const shiftParam = url.searchParams.get('shift') || 'fullday';
	const planParam = url.searchParams.get('plan') || 'monthly';
	const shift: ShiftId = ['morning', 'evening', 'fullday', '24x7'].includes(shiftParam)
		? (shiftParam as ShiftId)
		: 'fullday';
	const plan = ['daily', 'weekly', 'monthly'].includes(planParam) ? planParam : 'monthly';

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
	const seats = SEATS.map((seat) => {
		const bookedShifts = bySeat.get(seat.id) ?? [];
		const conflict = bookedShifts.some((s) => shiftsOverlap(shift, s));
		const state: 'available' | 'occupied' | 'partial' = conflict
			? 'occupied'
			: bookedShifts.length > 0
				? 'partial'
				: 'available';
		if (state !== 'occupied') availableCount++;
		return { ...seat, state, bookedShifts };
	});

	const settings = getSettingsMap();
	return {
		initialDate: today,
		initialShift: shift,
		initialPlan: plan as 'daily' | 'weekly' | 'monthly',
		totalSeats: SEATS.length,
		availableCount,
		initialSeats: seats,
		shifts: resolveShifts(settings.rates_json),
		bookingsPaused: settings.bookings_paused === 'true'
	};
};
