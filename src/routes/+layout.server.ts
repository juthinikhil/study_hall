import type { LayoutServerLoad } from './$types';
import { getUserFromCookies } from '#lib/server/auth';
import { getSettingsMap, hasAdminAccount } from '#lib/server/db';

export const load: LayoutServerLoad = async ({ cookies }) => {
	const user = getUserFromCookies(cookies);
	const settings = getSettingsMap();
	return {
		user,
		hasAdmin: hasAdminAccount(),
		hallName: settings.hall_name || 'Swaroop Study Hall',
		hallAddress: settings.hall_address || 'Main Road · 33\'-9" × 50\'-6" (135 Seats)'
	};
};
