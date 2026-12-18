export type ThemeId = 'warm-parchment' | 'midnight-desk' | 'indigo-chalk' | 'sage-linen';

export interface ThemeProfile {
	id: ThemeId;
	label: string;
	description: string;
	isDark: boolean;
	/** [background, ink, accent] preview swatches */
	swatches: [string, string, string];
}

export const DEFAULT_THEME: ThemeId = 'warm-parchment';

export const THEME_PROFILES: ThemeProfile[] = [
	{
		id: 'warm-parchment',
		label: 'Warm Parchment',
		description: 'Cream paper, deep forest ink, terracotta accent — the classic reading-room feel.',
		isDark: false,
		swatches: ['#F7F6F2', '#0F1F1C', '#C86D3B']
	},
	{
		id: 'midnight-desk',
		label: 'Midnight Desk',
		description: 'Late-night navy desk lamp glow with warm amber highlights for 24×7 owls.',
		isDark: true,
		swatches: ['#0D1321', '#E9EDF5', '#E8B04B']
	},
	{
		id: 'indigo-chalk',
		label: 'Indigo Chalk',
		description: 'Deep indigo chalkboard with soft chalk-white text and violet chalk dust.',
		isDark: true,
		swatches: ['#232147', '#EDEBFF', '#8B85FF']
	},
	{
		id: 'sage-linen',
		label: 'Sage Linen',
		description: 'Pale sage linen, calm green ink and muted botanical accent for quiet focus.',
		isDark: false,
		swatches: ['#F2F5F0', '#1F2A24', '#5F7F62']
	}
];

export function isThemeId(val: unknown): val is ThemeId {
	return typeof val === 'string' && THEME_PROFILES.some((t) => t.id === val);
}
