import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { SEATS, resolveShifts, type ShiftId } from '#lib/data/floorplan';
import { getUserFromCookies } from '#lib/server/auth';
import { generateBarcodeSvg } from '#lib/server/barcode';
import { db, getSettingsMap } from '#lib/server/db';

export const load: PageServerLoad = async ({ params, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user) {
		throw redirect(302, '/');
	}

	const code = params.code.trim().toUpperCase();
	const booking = db.prepare('SELECT * FROM bookings WHERE booking_code = ?').get(code) as
		| {
				id: number;
				booking_code: string;
				user_id: number | null;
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

	if (user.role !== 'admin' && booking.user_id !== user.id && booking.member_phone !== user.phone) {
		throw error(403, 'You do not have access to this pass.');
	}

	const settings = getSettingsMap();
	const seat = SEATS.find((s) => s.id === booking.seat_id);
	const shift = resolveShifts(settings.rates_json).find((s) => s.id === booking.shift);
	const barcodeSvg = generateBarcodeSvg(booking.booking_code);

	return {
		booking,
		hallName: settings.hall_name || 'Study Hall Booking',
		zoneLabel: seat?.zoneLabel ?? 'Main Study Hall',
		shiftLabel: shift ? `${shift.label} (${shift.timing})` : booking.shift,
		barcodeSvg,
		isAdmin: user.role === 'admin'
	};
};
