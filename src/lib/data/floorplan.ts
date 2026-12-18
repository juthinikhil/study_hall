export type SeatOrientation = 'left' | 'right' | 'up' | 'down';

export interface SeatDef {
	id: string;
	num: number;
	zone: string;
	zoneLabel: string;
	/** Coordinates on the 880 x 1020 Study-Hall-only architectural canvas */
	x: number;
	y: number;
	w: number;
	h: number;
	orientation: SeatOrientation;
	hasPower: boolean;
	isWindow: boolean;
}

export interface PillarDef {
	x: number;
	y: number;
	w: number;
	h: number;
}

export type ShiftId = 'morning' | 'evening' | 'fullday' | '24x7';
export type PlanType = 'daily' | 'weekly' | 'monthly';

export interface ShiftOption {
	id: ShiftId;
	label: string;
	timing: string;
	dailyInr: number;
	weeklyInr: number;
	monthlyInr: number;
	badge: string;
}

export const SHIFTS: ShiftOption[] = [
	{
		id: 'morning',
		label: 'Morning Shift',
		timing: '06:00 AM – 02:00 PM',
		dailyInr: 60,
		weeklyInr: 300,
		monthlyInr: 800,
		badge: '8 Hrs · Early Focus'
	},
	{
		id: 'evening',
		label: 'Afternoon & Evening',
		timing: '02:00 PM – 10:00 PM',
		dailyInr: 60,
		weeklyInr: 300,
		monthlyInr: 800,
		badge: '8 Hrs · Calm Afternoon'
	},
	{
		id: 'fullday',
		label: 'Full Day Pass',
		timing: '06:00 AM – 10:00 PM',
		dailyInr: 100,
		weeklyInr: 520,
		monthlyInr: 1400,
		badge: '16 Hrs · Most Popular'
	},
	{
		id: '24x7',
		label: '24×7 Owl Pass',
		timing: '24 Hours Unlimited Access',
		dailyInr: 140,
		weeklyInr: 720,
		monthlyInr: 1800,
		badge: '24 Hrs · Dedicated Desk'
	}
];

export const PLANS: { id: PlanType; label: string; days: number }[] = [
	{ id: 'daily', label: 'Day Pass (1 Day)', days: 1 },
	{ id: 'weekly', label: 'Weekly Pass (7 Days)', days: 7 },
	{ id: 'monthly', label: 'Monthly Pass (30 Days)', days: 30 }
];

export function calculatePrice(
	shiftId: ShiftId,
	planType: PlanType,
	shiftsList: ShiftOption[] = SHIFTS
): number {
	const shift = shiftsList.find((s) => s.id === shiftId) ?? SHIFTS[2];
	if (planType === 'daily') return shift.dailyInr;
	if (planType === 'weekly') return shift.weeklyInr;
	return shift.monthlyInr;
}

const RATE_KEYS = ['dailyInr', 'weeklyInr', 'monthlyInr'] as const;

/**
 * Applies admin rate overrides (settings.rates_json) on top of the default SHIFTS.
 * Shape: { "morning": { "dailyInr": 60, "weeklyInr": 300, "monthlyInr": 800 }, ... }
 * Invalid/missing entries silently fall back to defaults so a bad setting can never break booking.
 */
export function resolveShifts(ratesJson?: string | null): ShiftOption[] {
	if (!ratesJson || !ratesJson.trim()) return SHIFTS.map((s) => ({ ...s }));
	let parsed: unknown;
	try {
		parsed = JSON.parse(ratesJson);
	} catch {
		return SHIFTS.map((s) => ({ ...s }));
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return SHIFTS.map((s) => ({ ...s }));
	}
	const rates = parsed as Record<string, Record<string, unknown>>;
	return SHIFTS.map((s) => {
		const override = rates[s.id];
		const next: ShiftOption = { ...s };
		if (override && typeof override === 'object') {
			for (const key of RATE_KEYS) {
				const v = override[key];
				if (typeof v === 'number' && Number.isInteger(v) && v > 0) {
					next[key] = v;
				}
			}
		}
		return next;
	});
}

export function shiftsOverlap(a: ShiftId, b: ShiftId): boolean {
	if (a === b) return true;
	if (a === 'fullday' || a === '24x7' || b === 'fullday' || b === '24x7') return true;
	return false;
}

export function addDaysIso(startIso: string, days: number): string {
	const d = new Date(`${startIso}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + Math.max(0, days - 1));
	return d.toISOString().slice(0, 10);
}

export function normalizePhone(raw: string, defaultCountry = '91'): string {
	const digits = raw.replace(/\D/g, '');
	if (!digits) return '';
	if (digits.length === 10) return `${defaultCountry}${digits}`;
	if (digits.startsWith('0') && digits.length === 11) return `${defaultCountry}${digits.slice(1)}`;
	return digits;
}

export function formatDisplayPhone(normalized: string): string {
	const d = normalized.replace(/\D/g, '');
	if (d.length === 12 && d.startsWith('91')) {
		return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
	}
	return `+${d}`;
}

/**
 * Red structural pillars inside Study Hall Booking (33'-9" x 50'-6" · PAX-135)
 * Strictly Study Hall interior — zero reception, waiting, lift, or toilet areas.
 */
export const PILLARS: PillarDef[] = [
	// Top wall pillars
	{ x: 52, y: 44, w: 30, h: 20 },
	{ x: 468, y: 44, w: 30, h: 20 },
	{ x: 806, y: 44, w: 22, h: 20 },
	// Middle divider pillars
	{ x: 52, y: 432, w: 22, h: 26 },
	{ x: 468, y: 364, w: 32, h: 18 },
	{ x: 806, y: 432, w: 22, h: 26 },
	// Lower side pillars & center-island pillar
	{ x: 52, y: 668, w: 22, h: 24 },
	{ x: 468, y: 608, w: 32, h: 20 },
	{ x: 806, y: 668, w: 22, h: 24 },
	// South boundary pillars
	{ x: 52, y: 954, w: 22, h: 24 },
	{ x: 468, y: 954, w: 24, h: 22 },
	{ x: 806, y: 954, w: 22, h: 22 }
];

/**
 * Exact 135 Study Hall Desks (PAX-135):
 * - North Wing: 9 (left wall) + 12 (Pod 1) + 12 (Pod 2) + 12 (Pod 3) + 9 (right wall) = 54 desks
 * - South Wing: 13 (left wall: 6+7) + 18 (Pod 1: 9x2) + 19 (Pod 2: 10+3+6) + 20 (Pod 3: 10x2) + 11 (right wall: 4+7) = 81 desks
 * - Total = 135 Study Desks (zero reception or waiting chairs)
 */
function buildStudyHallSeats(): SeatDef[] {
	const seats: SeatDef[] = [];
	let counter = 1;
	const pushSeat = (
		zone: string,
		zoneLabel: string,
		x: number,
		y: number,
		w: number,
		h: number,
		orientation: SeatOrientation,
		isWindow = false
	) => {
		const num = counter++;
		seats.push({
			id: `S-${String(num).padStart(3, '0')}`,
			num,
			zone,
			zoneLabel,
			x,
			y,
			w,
			h,
			orientation,
			hasPower: true,
			isWindow
		});
	};

	const deskW = 46;
	const deskH = 34;

	// --- NORTH WING (54 Study Desks) ---
	// 1. North Left Window Wall (9 desks: S-001..S-009)
	for (let r = 0; r < 9; r++) {
		pushSeat('wing-a', 'Wing A · Left Window', 76, 72 + r * 38, deskW, deskH, 'left', true);
	}

	// 2. North Pod 1 (6 rows x 2 = 12 desks: S-010..S-021)
	for (let r = 0; r < 6; r++) {
		pushSeat('pod-b', 'Pod B · Quiet North', 178, 72 + r * 43, deskW, deskH, 'left', false);
		pushSeat('pod-b', 'Pod B · Quiet North', 228, 72 + r * 43, deskW, deskH, 'right', false);
	}

	// 3. North Pod 2 (6 rows x 2 = 12 desks: S-022..S-033)
	for (let r = 0; r < 6; r++) {
		pushSeat('pod-b', 'Pod B · Quiet North', 364, 72 + r * 43, deskW, deskH, 'left', false);
		pushSeat('pod-b', 'Pod B · Quiet North', 414, 72 + r * 43, deskW, deskH, 'right', false);
	}

	// 4. North Pod 3 (6 rows x 2 = 12 desks: S-034..S-045)
	for (let r = 0; r < 6; r++) {
		pushSeat('pod-b', 'Pod B · Quiet North', 550, 72 + r * 43, deskW, deskH, 'left', false);
		pushSeat('pod-b', 'Pod B · Quiet North', 600, 72 + r * 43, deskW, deskH, 'right', false);
	}

	// 5. North Right Window Wall (9 desks: S-046..S-054)
	for (let r = 0; r < 9; r++) {
		pushSeat('wing-c', 'Wing C · Right Window', 754, 72 + r * 38, deskW, deskH, 'right', true);
	}

	// --- SOUTH WING (81 Study Desks) ---
	// 6. South Left Window Wall (6 above pillar + 7 below pillar = 13 desks: S-055..S-067)
	for (let r = 0; r < 6; r++) {
		pushSeat('wing-a', 'Wing A · Left Window', 76, 468 + r * 32, deskW, 29, 'left', true);
	}
	for (let r = 0; r < 7; r++) {
		pushSeat('wing-a', 'Wing A · Left Window', 76, 700 + r * 35, deskW, 31, 'left', true);
	}

	// 7. South Pod 1 (10 rows x 2 = 20 desks: S-068..S-087, including 2 seats below 84/85)
	for (let r = 0; r < 10; r++) {
		pushSeat('pod-d', 'Pod D · Focus South', 178, 468 + r * 45, deskW, 36, 'left', false);
		pushSeat('pod-d', 'Pod D · Focus South', 228, 468 + r * 45, deskW, 36, 'right', false);
	}

	// 8. South Pod 2 (10 left + 3 above pillar right + 6 below pillar right = 19 desks: S-088..S-106)
	for (let r = 0; r < 10; r++) {
		pushSeat('pod-d', 'Pod D · Focus South', 364, 468 + r * 45, deskW, 36, 'left', false);
	}
	for (let r = 0; r < 3; r++) {
		pushSeat('pod-d', 'Pod D · Focus South', 414, 468 + r * 45, deskW, 36, 'right', false);
	}
	for (let r = 0; r < 6; r++) {
		pushSeat('pod-d', 'Pod D · Focus South', 414, 646 + r * 45, deskW, 36, 'right', false);
	}

	// 9. South Pod 3 (9 rows x 2 = 18 desks: S-107..S-124, 2 bottom seats removed)
	for (let r = 0; r < 9; r++) {
		pushSeat('pod-d', 'Pod D · Focus South', 550, 468 + r * 45, deskW, 36, 'left', false);
		pushSeat('pod-d', 'Pod D · Focus South', 600, 468 + r * 45, deskW, 36, 'right', false);
	}

	// 10. South Right Window Wall (4 above pillar + 7 below pillar = 11 desks: S-125..S-135)
	for (let r = 0; r < 4; r++) {
		pushSeat('wing-c', 'Wing C · Right Window', 754, 468 + r * 45, deskW, 37, 'right', true);
	}
	for (let r = 0; r < 7; r++) {
		pushSeat('wing-c', 'Wing C · Right Window', 754, 700 + r * 35, deskW, 31, 'right', true);
	}

	return seats;
}

export const SEATS: SeatDef[] = buildStudyHallSeats();

export const ZONES = [
	{ id: 'all', label: 'All 135 Study Desks' },
	{ id: 'wing-a', label: 'Wing A · Left Window (22)' },
	{ id: 'pod-b', label: 'Pod B · Quiet North (36)' },
	{ id: 'wing-c', label: 'Wing C · Right Window (20)' },
	{ id: 'pod-d', label: 'Pod D · Focus South (57)' }
];
