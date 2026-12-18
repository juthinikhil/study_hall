import type { LayoutServerLoad } from './$types';
import { DEFAULT_THEME, isThemeId } from '#lib/data/themes';
import { getUserFromCookies } from '#lib/server/auth';
import { getSettingsMap, hasAdminAccount } from '#lib/server/db';

export const load: LayoutServerLoad = async ({ cookies }) => {
	const user = getUserFromCookies(cookies);
	const settings = getSettingsMap();
	return {
		user,
		hasAdmin: hasAdminAccount(),
		hallName: settings.hall_name || 'Study Hall Booking',
		hallAddress: settings.hall_address || 'Main Road · 33\'-9" × 50\'-6" (135 Seats)',
		hallTagline: settings.hall_tagline || 'Quiet Focus · 135 Study Desks · Barcode Entry',
		theme: isThemeId(settings.color_profile) ? settings.color_profile : DEFAULT_THEME,
		banner: {
			enabled: settings.banner_enabled === 'true',
			text: settings.banner_text || ''
		},
		bookingsPaused: settings.bookings_paused === 'true'
	};
};
