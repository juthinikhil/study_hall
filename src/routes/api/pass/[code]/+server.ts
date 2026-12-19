import type { RequestHandler } from './$types';
import { SEATS, type ShiftId } from '#lib/data/floorplan';
import { getUserFromCookies } from '#lib/server/auth';
import { generateBarcodePngBuffer, generatePassPng } from '#lib/server/barcode';
import { db } from '#lib/server/db';

export const GET: RequestHandler = async ({ params, url, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user) {
		return new Response('Authentication required', { status: 401 });
	}

	const code = (params.code || '').trim().toUpperCase();
	const format = url.searchParams.get('format') || 'pass';

	const row = db
		.prepare('SELECT * FROM bookings WHERE booking_code = ?')
		.get(code) as
		| {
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
		  }
		| undefined;

	if (!row) {
		return new Response('Pass not found', { status: 404 });
	}

	if (user.role !== 'admin' && row.user_id !== user.id && row.member_phone !== user.phone) {
		return new Response('You do not have access to this pass.', { status: 403 });
	}

	const png =
		format === 'barcode'
			? await generateBarcodePngBuffer(row.booking_code)
			: await generatePassPng({
					...row,
					zone_label: SEATS.find((s) => s.id === row.seat_id)?.zoneLabel
				});

	return new Response(new Uint8Array(png), {
		headers: {
			'Content-Type': 'image/png',
			'Content-Disposition': `inline; filename="${row.booking_code}-pass.png"`,
			'Cache-Control': 'no-store'
		}
	});
};
