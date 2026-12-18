import type { PageServerLoad } from './$types';
import { getUserFromCookies } from '#lib/server/auth';
import { hasAdminAccount } from '#lib/server/db';

export const load: PageServerLoad = async ({ cookies }) => {
	const user = getUserFromCookies(cookies);
	return {
		user,
		hasAdmin: hasAdminAccount(),
		isAdmin: user?.role === 'admin'
	};
};
