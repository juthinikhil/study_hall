import type { PageServerLoad } from './$types';
import { getUserFromCookies } from '#lib/server/auth';
import { db } from '#lib/server/db';

export const load: PageServerLoad = async ({ cookies }) => {
	const user = getUserFromCookies(cookies);
	let myBookings: any[] = [];
	if (user) {
		myBookings = db
			.prepare(
				'SELECT * FROM bookings WHERE user_id = ? OR member_phone = ? ORDER BY id DESC LIMIT 30'
			)
			.all(user.id, user.phone);
	}
	return {
		user,
		myBookings
	};
};
