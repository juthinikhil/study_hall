import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { SEATS, shiftsOverlap, type ShiftId } from '#lib/data/floorplan';
import { THEME_PROFILES } from '#lib/data/themes';
import { getUserFromCookies } from '#lib/server/auth';
import { db, hasAdminAccount } from '#lib/server/db';

export const load: PageServerLoad = async ({ cookies, url }) => {
	const today = new Date().toISOString().slice(0, 10);
	const shift: ShiftId = 'fullday';
	const user = getUserFromCookies(cookies);
	const hasAdmin = hasAdminAccount();
	const inviteParam = url.searchParams.get('invite')?.trim().toUpperCase() || '';

	// Signed-in admin visiting root goes straight to their private control center
	if (hasAdmin && user?.role === 'admin' && !inviteParam) {
		throw redirect(302, '/admin');
	}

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

	let myBookings: any[] = [];
	if (user && user.role !== 'admin') {
		myBookings = db
			.prepare(
				'SELECT * FROM bookings WHERE user_id = ? OR member_phone = ? ORDER BY id DESC LIMIT 20'
			)
			.all(user.id, user.phone);
	}

	let invite: any = null;
	if (inviteParam) {
		const row = db.prepare('SELECT * FROM seat_invites WHERE token = ?').get(inviteParam) as
			| Record<string, any>
			| undefined;
		if (row && row.status === 'pending') {
			const seat = SEATS.find((s) => s.id === row.seat_id);
			invite = {
				...row,
				zone_label: seat?.zoneLabel ?? 'Main Study Hall'
			};
		}
	}

	return {
		today,
		hasAdmin,
		user,
		totalSeats: SEATS.length,
		availableCount,
		themeProfiles: THEME_PROFILES,
		myBookings,
		invite
	};
};
