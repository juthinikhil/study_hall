import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { SEATS, SHIFTS, type ShiftId } from '#lib/data/floorplan';
import { getUserFromCookies } from '#lib/server/auth';
import { generateBarcodeSvg } from '#lib/server/barcode';
import { db } from '#lib/server/db';

export const load: PageServerLoad = async ({ params, cookies }) => {
	const code = params.code.trim().toUpperCase();
	const user = getUserFromCookies(cookies);
	const booking = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code) as
		| {
				id: number;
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
				checked_in_at: string | null;
				whatsapp_status: string;
				sms_status: string;
		  }
		| undefined;

	if (!booking) {
		throw error(404, 'Booking pass not found');
	}

	const seat = SEATS.find((s) => s.id === booking.seat_id);
	const shift = SHIFTS.find((s) => s.id === booking.shift);
	const barcodeSvg = generateBarcodeSvg(booking.booking_code);

	return {
		booking,
		zoneLabel: seat?.zoneLabel ?? 'Main Study Hall',
		shiftLabel: shift ? `${shift.label} (${shift.timing})` : booking.shift,
		barcodeSvg,
		isAdmin: user?.role === 'admin'
	};
};
