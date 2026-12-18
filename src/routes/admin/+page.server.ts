import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserFromCookies } from '#lib/server/auth';
import { hasAdminAccount } from '#lib/server/db';

export const load: PageServerLoad = async ({ cookies }) => {
	const hasAdmin = hasAdminAccount();
	if (!hasAdmin) {
		throw redirect(302, '/');
	}
	const user = getUserFromCookies(cookies);
	return {
		user,
		hasAdmin,
		isAdmin: user?.role === 'admin'
	};
};
