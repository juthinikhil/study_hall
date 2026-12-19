<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { fly, scale, slide } from 'svelte/transition';
	import QRCode from 'qrcode';
	import CameraScanner from '../src/lib/components/CameraScanner.svelte';
	import FloorPlan, { type SeatLive } from '../src/lib/components/FloorPlan.svelte';
	import {
		PLANS,
		SEATS,
		SHIFTS,
		ZONES,
		addDaysIso,
		calculatePrice,
		formatDisplayPhone,
		resolveShifts,
		shiftsOverlap,
		type PlanType,
		type ShiftId,
		type ShiftOption
	} from '../src/lib/data/floorplan';
	import { DEFAULT_THEME, THEME_PROFILES, isThemeId, type ThemeId } from '../src/lib/data/themes';
	import { extractBookingCode } from '../src/lib/scanner/parse';
	import {
		validateName,
		validatePassword,
		validatePhone,
		validateStartDate
	} from '../src/lib/validation';
	import {
		AlertCircle,
		ArrowRight,
		BellRing,
		BookOpen,
		BookOpenCheck,
		Building2,
		Check,
		CheckCircle2,
		Clock,
		Copy,
		Download,
		Edit3,
		ExternalLink,
		Globe,
		IndianRupee,
		KeyRound,
		LayoutGrid,
		Link2,
		Lock,
		LogOut,
		Megaphone,
		Menu,
		MessageSquare,
		Palette,
		PauseCircle,
		QrCode,
		RotateCcw,
		Save,
		ScanBarcode,
		Search,
		Send,
		ShieldCheck,
		Smartphone,
		Sparkles,
		Sun,
		Ticket,
		UserCheck,
		UserPlus,
		Users,
		X,
		Zap
	} from '@lucide/svelte';

	type RouteTab = 'home' | 'book' | 'user' | 'admin';
	type AdminTab = 'invites' | 'bookings' | 'members' | 'logbook' | 'rates' | 'website' | 'alerts' | 'logs';

	interface SeatInviteRecord {
		token: string;
		seat_id: string;
		zone_label: string;
		shift: ShiftId;
		plan_type: PlanType;
		start_date: string;
		end_date: string;
		amount_inr: number;
		invitee_name: string;
		invitee_phone: string;
		status: 'pending' | 'claimed' | 'revoked';
		booking_code?: string;
	}

	interface BookingRecord {
		booking_code: string;
		member_name: string;
		member_phone: string;
		seat_id: string;
		zone_label: string;
		shift: ShiftId;
		plan_type: PlanType;
		start_date: string;
		end_date: string;
		amount_inr: number;
		status: 'confirmed' | 'checked_in' | 'cancelled';
		checked_in_at?: string;
		expiry_alert_sent_at?: string;
		created_at: string;
	}

	interface UserRecord {
		name: string;
		phone: string;
		email: string;
		notes?: string;
		password: string;
		role: 'member' | 'admin';
		created_at?: string;
	}

	interface OutboxLog {
		time: string;
		channel: 'whatsapp' | 'sms';
		recipient: string;
		summary: string;
		status: 'ready' | 'sent';
	}

	interface SiteSettings {
		hallName: string;
		hallTagline: string;
		hallAddress: string;
		colorProfile: ThemeId;
		bannerEnabled: boolean;
		bannerText: string;
		bookingsPaused: boolean;
		ratesJson: string;
		expiryAlertDays: number;
	}

	const LS_BOOKINGS = 'shb_bookings_v2';
	const LS_USERS = 'shb_users_v2';
	const LS_SESSION = 'shb_session_v2';
	const LS_ADMIN_PHONE = 'shb_admin_phone_v2';
	const LS_LOGS = 'shb_logs_v2';
	const LS_SETTINGS = 'shb_settings_v2';

	const DEFAULT_SITE: SiteSettings = {
		hallName: 'Study Hall Booking',
		hallTagline: '135 Study Desks · 33\'-9" × 50\'-6" · Barcode Entry',
		hallAddress: 'Main Road, Floor 1 · 33\'-9" × 50\'-6" (135 Seats)',
		colorProfile: DEFAULT_THEME,
		bannerEnabled: false,
		bannerText: '',
		bookingsPaused: false,
		ratesJson: '',
		expiryAlertDays: 1
	};

	function todayIso(): string {
		return new Date().toISOString().slice(0, 10);
	}

	function seedBookings(): BookingRecord[] {
		const today = todayIso();
		const samples: Array<{ seat: string; name: string; phone: string; shift: ShiftId; plan: PlanType }> = [
			{ seat: 'S-002', name: 'Aarav Sharma', phone: '919800000001', shift: 'fullday', plan: 'monthly' },
			{ seat: 'S-005', name: 'Priya Reddy', phone: '919800000002', shift: 'morning', plan: 'monthly' },
			{ seat: 'S-012', name: 'Karthik Rao', phone: '919800000003', shift: '24x7', plan: 'monthly' },
			{ seat: 'S-018', name: 'Sneha Verma', phone: '919800000004', shift: 'fullday', plan: 'weekly' },
			{ seat: 'S-025', name: 'Rohan Nair', phone: '919800000005', shift: 'evening', plan: 'monthly' },
			{ seat: 'S-037', name: 'Ananya Iyer', phone: '919800000006', shift: 'fullday', plan: 'monthly' },
			{ seat: 'S-048', name: 'Vikram Patel', phone: '919800000007', shift: 'morning', plan: 'monthly' },
			{ seat: 'S-058', name: 'Divya Menon', phone: '919800000008', shift: '24x7', plan: 'monthly' },
			{ seat: 'S-071', name: 'Siddharth Joshi', phone: '919800000009', shift: 'fullday', plan: 'monthly' },
			{ seat: 'S-088', name: 'Meera Kulkarni', phone: '919800000010', shift: 'fullday', plan: 'daily' },
			{ seat: 'S-106', name: 'Aditya Deshmukh', phone: '919800000011', shift: 'morning', plan: 'weekly' },
			{ seat: 'S-114', name: 'Neha Choudhary', phone: '919800000012', shift: '24x7', plan: 'monthly' },
			{ seat: 'S-126', name: 'Harsha Vardhan', phone: '919800000013', shift: 'evening', plan: 'daily' },
			{ seat: 'S-130', name: 'Pooja Bhat', phone: '919800000014', shift: 'fullday', plan: 'monthly' }
		];
		return samples.map((s, idx) => {
			const days = s.plan === 'daily' ? 1 : s.plan === 'weekly' ? 7 : 30;
			const seatDef = SEATS.find((x) => x.id === s.seat);
			return {
				booking_code: `SSH-${today.slice(2, 4)}${today.slice(5, 7)}-${1010 + idx}`,
				member_name: s.name,
				member_phone: s.phone,
				seat_id: s.seat,
				zone_label: seatDef?.zoneLabel ?? 'Main Hall',
				shift: s.shift,
				plan_type: s.plan,
				start_date: today,
				end_date: addDaysIso(today, days),
				amount_inr: calculatePrice(s.shift, s.plan),
				status: 'confirmed',
				created_at: new Date().toISOString()
			};
		});
	}

	function loadJson<T>(key: string, fallback: T): T {
		try {
			const raw = localStorage.getItem(key);
			return raw ? (JSON.parse(raw) as T) : fallback;
		} catch {
			return fallback;
		}
	}

	let route = $state<RouteTab>('home');
	let mobileMenuOpen = $state(false);
	let nowHour = $state(new Date().getHours());
	let nowMinute = $state(new Date().getMinutes());
	let ambienceOverride = $state<'auto' | 'night' | 'theme'>('auto');

	let bookings = $state<BookingRecord[]>([]);
	let users = $state<UserRecord[]>([]);
	let currentUser = $state<UserRecord | null>(null);
	let adminPhone = $state('');
	let logs = $state<OutboxLog[]>([]);
	let site = $state<SiteSettings>({ ...DEFAULT_SITE });

	// Shared Booking Filters
	let selectedDate = $state(todayIso());
	let selectedShift = $state<ShiftId>('fullday');
	let selectedPlan = $state<PlanType>('monthly');
	let selectedSeat = $state<SeatLive | null>(null);

	// Checkout Form
	let memberName = $state('');
	let memberPhone = $state('');
	let createAccount = $state(false);
	let accountPassword = $state('');
	let bookingError = $state('');
	let confirmedBooking = $state<BookingRecord | null>(null);
	let confirmedQrUrl = $state('');
	let copiedCode = $state(false);

	// User Portal Form
	let userMode = $state<'signup' | 'login'>('signup');
	let uName = $state('');
	let uPhone = $state('');
	let uEmail = $state('');
	let uPassword = $state('');
	let uConfirm = $state('');
	let userError = $state('');
	let userSuccess = $state('');

	// Admin Auth + Forgot Password OTP
	let adminAuthTab = $state<'login' | 'forgot' | 'resignup'>('login');
	let aName = $state('Study Hall Booking Admin');
	let aPhone = $state('');
	let aPassword = $state('');
	let aConfirm = $state('');
	let aLoginPhone = $state('');
	let aLoginPassword = $state('');
	let aCurPhone = $state('');
	let aCurPassword = $state('');
	let otpPhone = $state('');
	let otpStep = $state<'request' | 'verify'>('request');
	let otpCode = $state('');
	let generatedOtpDemo = $state('');
	let otpNewPw = $state('');
	let otpConfirmPw = $state('');
	let adminError = $state('');
	let adminToast = $state('');

	// Admin Console Tabs & Sub-panel state
	let adminTab = $state<AdminTab>('invites');
	let invites = $state<SeatInviteRecord[]>([]);
	let inviteSubTab = $state<'invite' | 'ongoing'>('invite');
	let copiedUrlKey = $state('');
	let invZoneFilter = $state('all');
	let invSeatId = $state('S-001');
	let invShift = $state<ShiftId>('fullday');
	let invPlan = $state<PlanType>('monthly');
	let invStartDate = $state(todayIso());
	let invName = $state('');
	let invPhone = $state('');
	let lastSpaInvite = $state<{ url: string; waUrl: string; token: string; seatId: string } | null>(null);
	let activeInviteToken = $state('');
	let oldName = $state('');
	let oldPhone = $state('');
	let oldSeatId = $state('S-001');
	let oldShift = $state<ShiftId>('fullday');
	let oldPlan = $state<PlanType>('monthly');
	let oldStartDate = $state(todayIso());
	let oldEndDate = $state(addDaysIso(todayIso(), 30));
	let oldAmount = $state(String(calculatePrice('fullday', 'monthly')));
	let oldNotes = $state('Ongoing member');
	let scanCode = $state('');
	let searchBooking = $state('');
	let confirmingCancelCode = $state<string | null>(null);

	// Members Panel state
	let memberQuery = $state('');
	let showAddMember = $state(false);
	let mName = $state('');
	let mPhone = $state('');
	let mEmail = $state('');
	let mNotes = $state('');
	let mPw = $state('');
	let editingPhone = $state<string | null>(null);
	let editMName = $state('');
	let editMEmail = $state('');
	let editMNotes = $state('');

	// Logbook state
	let logbookQ = $state('');
	let logbookStatus = $state('all');

	// Rate editor draft
	type RateDraft = Record<ShiftId, { dailyInr: number; weeklyInr: number; monthlyInr: number }>;
	function buildRateDraft(list: ShiftOption[]): RateDraft {
		const map = {} as RateDraft;
		for (const s of SHIFTS) {
			const x = list.find((item) => item.id === s.id) ?? s;
			map[s.id] = { dailyInr: x.dailyInr, weeklyInr: x.weeklyInr, monthlyInr: x.monthlyInr };
		}
		return map;
	}
	let rateDraft = $state<RateDraft>(buildRateDraft(SHIFTS));

	let clockTimer: ReturnType<typeof setInterval> | null = null;

	function syncHashToRoute() {
		const h = (window.location.hash || '#home').replace(/^#/, '');
		if (h.startsWith('book')) route = 'book';
		else if (h.startsWith('user')) route = 'user';
		else if (h.startsWith('admin')) route = 'admin';
		else route = 'home';
	}

	function go(target: RouteTab) {
		route = target;
		mobileMenuOpen = false;
		window.location.hash = `#${target}`;
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	onMount(() => {
		const existingBookings = loadJson<BookingRecord[] | null>(LS_BOOKINGS, null);
		if (existingBookings === null) {
			bookings = seedBookings();
			localStorage.setItem(LS_BOOKINGS, JSON.stringify(bookings));
		} else {
			bookings = existingBookings;
		}
		users = loadJson<UserRecord[]>(LS_USERS, []);
		const sessPhone = localStorage.getItem(LS_SESSION);
		if (sessPhone) {
			currentUser = users.find((u) => u.phone === sessPhone) ?? null;
			if (currentUser) {
				memberName = currentUser.name;
				memberPhone = currentUser.phone;
			}
		}
		adminPhone = localStorage.getItem(LS_ADMIN_PHONE) || '';
		logs = loadJson<OutboxLog[]>(LS_LOGS, []);
		invites = loadJson<SeatInviteRecord[]>('studyhall_spa_invites', []);
		const urlInvite = new URLSearchParams(window.location.search).get('invite')?.trim().toUpperCase() || '';
		if (urlInvite) {
			const matchInv = invites.find((i) => i.token === urlInvite && i.status === 'pending');
			if (matchInv) {
				activeInviteToken = matchInv.token;
				if (!uName && matchInv.invitee_name) uName = matchInv.invitee_name;
				if (!uPhone && matchInv.invitee_phone) uPhone = matchInv.invitee_phone;
			}
		}
		const savedSite = loadJson<Partial<SiteSettings>>(LS_SETTINGS, {});
		site = { ...DEFAULT_SITE, ...savedSite };
		if (!isThemeId(site.colorProfile)) site.colorProfile = DEFAULT_THEME;
		rateDraft = buildRateDraft(resolveShifts(site.ratesJson));

		const h = new Date().getHours();
		selectedShift = h >= 22 || h < 6 ? '24x7' : h < 14 ? 'morning' : 'evening';

		clockTimer = setInterval(() => {
			const d = new Date();
			nowHour = d.getHours();
			nowMinute = d.getMinutes();
		}, 30_000);

		syncHashToRoute();
		window.addEventListener('hashchange', syncHashToRoute);
		return () => {
			window.removeEventListener('hashchange', syncHashToRoute);
			if (clockTimer) clearInterval(clockTimer);
		};
	});

	onDestroy(() => {
		if (clockTimer) clearInterval(clockTimer);
	});

	function persistBookings(next: BookingRecord[]) {
		bookings = next;
		localStorage.setItem(LS_BOOKINGS, JSON.stringify(next));
	}

	function persistUsers(next: UserRecord[]) {
		users = next;
		localStorage.setItem(LS_USERS, JSON.stringify(next));
	}

	function persistSite(next: SiteSettings) {
		site = next;
		localStorage.setItem(LS_SETTINGS, JSON.stringify(next));
	}

	function persistInvites(next: SeatInviteRecord[]) {
		invites = next;
		localStorage.setItem('studyhall_spa_invites', JSON.stringify(next));
	}

	async function copyUrlSpa(key: string, text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copiedUrlKey = key;
			setTimeout(() => {
				if (copiedUrlKey === key) copiedUrlKey = '';
			}, 2000);
		} catch {
			// ignore clipboard failures
		}
	}

	function createInviteSpa(e: SubmitEvent) {
		e.preventDefault();
		adminError = '';
		if (invName.trim() && !validateName(invName).ok) {
			adminError = validateName(invName).error || 'Invalid name.';
			return;
		}
		if (invPhone.trim() && !validatePhone(invPhone).ok) {
			adminError = validatePhone(invPhone).error || 'Invalid phone.';
			return;
		}
		const seatDef = SEATS.find((s) => s.id === invSeatId) ?? SEATS[0];
		const days = invPlan === 'daily' ? 1 : invPlan === 'weekly' ? 7 : 30;
		const endDate = addDaysIso(invStartDate, days);
		const overlap = bookings.some(
			(b) =>
				b.seat_id === seatDef.id &&
				b.status !== 'cancelled' &&
				b.start_date <= endDate &&
				b.end_date >= invStartDate &&
				shiftsOverlap(invShift, b.shift)
		);
		if (overlap) {
			adminError = `Desk ${seatDef.id} already has an overlapping booking between ${invStartDate} and ${endDate}.`;
			return;
		}
		const amountInr = calculatePrice(invShift, invPlan, resolveShifts(site.ratesJson));
		const token = `INV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
		const phoneNorm = invPhone.trim() ? validatePhone(invPhone).normalized : '';
		const rec: SeatInviteRecord = {
			token,
			seat_id: seatDef.id,
			zone_label: seatDef.zoneLabel,
			shift: invShift,
			plan_type: invPlan,
			start_date: invStartDate,
			end_date: endDate,
			amount_inr: amountInr,
			invitee_name: invName.trim(),
			invitee_phone: phoneNorm,
			status: 'pending'
		};
		persistInvites([rec, ...invites]);
		const base = `${window.location.origin}${window.location.pathname}`;
		const url = `${base}?invite=${token}#user`;
		const text = `Hello${rec.invitee_name ? ` ${rec.invitee_name}` : ''}! Your desk ${rec.seat_id} (${rec.zone_label}) at ${site.hallName} is ready. Sign up here: ${url}`;
		const waUrl = phoneNorm
			? `https://wa.me/${phoneNorm}?text=${encodeURIComponent(text)}`
			: `https://wa.me/?text=${encodeURIComponent(text)}`;
		lastSpaInvite = { url, waUrl, token, seatId: rec.seat_id };
		invName = '';
		invPhone = '';
		showToast(`Invite link ready for Desk ${rec.seat_id}!`);
	}

	function revokeInviteSpa(token: string) {
		persistInvites(
			invites.map((i) => (i.token === token && i.status === 'pending' ? { ...i, status: 'revoked' } : i))
		);
		showToast(`Revoked ${token}.`);
	}

	function addOngoingSpa(e: SubmitEvent) {
		e.preventDefault();
		adminError = '';
		const nCheck = validateName(oldName);
		if (!nCheck.ok) {
			adminError = nCheck.error || 'Enter a valid name.';
			return;
		}
		const pCheck = validatePhone(oldPhone);
		if (!pCheck.ok) {
			adminError = pCheck.error || 'Enter a valid phone.';
			return;
		}
		if (!oldStartDate || !oldEndDate || oldEndDate < oldStartDate) {
			adminError = 'Valid Until date cannot be before Start Date.';
			return;
		}
		const seatDef = SEATS.find((s) => s.id === oldSeatId) ?? SEATS[0];
		const overlap = bookings.some(
			(b) =>
				b.seat_id === seatDef.id &&
				b.status !== 'cancelled' &&
				b.start_date <= oldEndDate &&
				b.end_date >= oldStartDate &&
				shiftsOverlap(oldShift, b.shift)
		);
		if (overlap) {
			adminError = `Desk ${seatDef.id} already has an overlapping booking between ${oldStartDate} and ${oldEndDate}.`;
			return;
		}
		const code = `SSH-${oldStartDate.slice(2, 4)}${oldStartDate.slice(5, 7)}-${Math.floor(1000 + Math.random() * 9000)}`;
		const rec: BookingRecord = {
			booking_code: code,
			member_name: nCheck.cleaned,
			member_phone: pCheck.normalized,
			seat_id: seatDef.id,
			zone_label: seatDef.zoneLabel,
			shift: oldShift,
			plan_type: oldPlan,
			start_date: oldStartDate,
			end_date: oldEndDate,
			amount_inr: Math.max(0, Math.round(Number(oldAmount) || 0)),
			status: 'confirmed',
			created_at: new Date().toISOString()
		};
		persistBookings([rec, ...bookings]);
		if (!users.some((u) => u.phone === pCheck.normalized)) {
			persistUsers([
				...users,
				{
					name: nCheck.cleaned,
					phone: pCheck.normalized,
					email: '',
					password: `${nCheck.cleaned.slice(0, 3)}@12345`,
					role: 'member',
					notes: oldNotes.trim(),
					created_at: todayIso()
				}
			]);
		}
		oldName = '';
		oldPhone = '';
		showToast(`Added ongoing member ${rec.member_name} on Desk ${rec.seat_id} (${code})!`);
	}

	function addLog(entry: Omit<OutboxLog, 'time'>) {
		const next = [{ ...entry, time: new Date().toLocaleTimeString() }, ...logs].slice(0, 60);
		logs = next;
		localStorage.setItem(LS_LOGS, JSON.stringify(next));
	}

	let activeShifts = $derived(resolveShifts(site.ratesJson));
	let isOwlClock = $derived(nowHour >= 22 || nowHour < 6);
	let isNightHero = $derived(
		ambienceOverride === 'night' ? true : ambienceOverride === 'theme' ? false : isOwlClock
	);
	let sessionHeadline = $derived(
		nowHour >= 22 || nowHour < 6
			? 'Owl Hours. The Hall Is Yours.'
			: nowHour < 14
				? 'Morning Focus in Session.'
				: 'Afternoon & Evening Quiet.'
	);
	let clockLabel = $derived(
		`${String(nowHour).padStart(2, '0')}:${String(nowMinute).padStart(2, '0')}`
	);
	let timelinePct = $derived(
		Math.min(100, Math.max(0, ((nowHour * 60 + nowMinute - 360) / 960) * 100))
	);

	let liveSeats = $derived.by(() => {
		const active = bookings.filter(
			(b) => b.status !== 'cancelled' && b.start_date <= selectedDate && b.end_date >= selectedDate
		);
		const bySeat = new Map<string, ShiftId[]>();
		for (const b of active) {
			const list = bySeat.get(b.seat_id) ?? [];
			list.push(b.shift);
			bySeat.set(b.seat_id, list);
		}
		return SEATS.map((seat) => {
			const bookedShifts = bySeat.get(seat.id) ?? [];
			const conflict = bookedShifts.some((s) => shiftsOverlap(selectedShift, s));
			const state: 'available' | 'occupied' | 'partial' = conflict
				? 'occupied'
				: bookedShifts.length > 0
					? 'partial'
					: 'available';
			return { ...seat, state, bookedShifts } satisfies SeatLive;
		});
	});

	let perShift = $derived.by(() => {
		const today = todayIso();
		const active = bookings.filter(
			(b) => b.status !== 'cancelled' && b.start_date <= today && b.end_date >= today
		);
		const bySeat = new Map<string, ShiftId[]>();
		for (const b of active) {
			const list = bySeat.get(b.seat_id) ?? [];
			list.push(b.shift);
			bySeat.set(b.seat_id, list);
		}
		const counts: Record<ShiftId, number> = { morning: 0, evening: 0, fullday: 0, '24x7': 0 };
		for (const s of SHIFTS) {
			let open = 0;
			for (const seat of SEATS) {
				if (!(bySeat.get(seat.id) ?? []).some((x) => shiftsOverlap(s.id, x))) open++;
			}
			counts[s.id] = open;
		}
		return counts;
	});

	let zoneStats = $derived(
		ZONES.filter((z) => z.id !== 'all').map((z) => {
			const inZone = liveSeats.filter((s) => s.zone === z.id);
			const open = inZone.filter((s) => s.state !== 'occupied').length;
			const total = inZone.length || 1;
			return {
				id: z.id,
				label: z.label.split('(')[0].trim(),
				open,
				total,
				openPct: Math.round((open / total) * 100)
			};
		})
	);

	let openCount = $derived(liveSeats.filter((s) => s.state !== 'occupied').length);
	let occupancyPct = $derived(Math.round(((SEATS.length - openCount) / SEATS.length) * 100));
	let previewPrice = $derived(calculatePrice(selectedShift, selectedPlan, activeShifts));
	let selectedShiftObj = $derived(
		activeShifts.find((s) => s.id === selectedShift) ?? activeShifts[2] ?? SHIFTS[2]
	);
	let computedDays = $derived(selectedPlan === 'daily' ? 1 : selectedPlan === 'weekly' ? 7 : 30);
	let computedEndDate = $derived(addDaysIso(selectedDate, computedDays));

	let hasAdmin = $derived(users.some((u) => u.role === 'admin'));
	let isAdmin = $derived(currentUser?.role === 'admin');
	let myBookings = $derived(
		currentUser ? bookings.filter((b) => b.member_phone === currentUser?.phone) : []
	);
	let filteredBookings = $derived(
		searchBooking.trim()
			? bookings.filter((b) =>
					`${b.booking_code} ${b.member_name} ${b.member_phone} ${b.seat_id}`
						.toLowerCase()
						.includes(searchBooking.trim().toLowerCase())
				)
			: bookings
	);

	let membersList = $derived(
		users
			.filter((u) =>
				memberQuery.trim()
					? `${u.name} ${u.phone} ${u.email} ${u.notes ?? ''}`
							.toLowerCase()
							.includes(memberQuery.trim().toLowerCase())
					: true
			)
			.map((u) => {
				const userBookings = bookings.filter((b) => b.member_phone === u.phone);
				const active = userBookings.find((b) => b.status !== 'cancelled' && b.end_date >= todayIso());
				const totalSpent = userBookings
					.filter((b) => b.status !== 'cancelled')
					.reduce((acc, b) => acc + b.amount_inr, 0);
				return {
					...u,
					bookingCount: userBookings.length,
					activeSeat: active?.seat_id ?? null,
					activeEnd: active?.end_date ?? null,
					totalSpent
				};
			})
	);

	let expiringBookings = $derived.by(() => {
		const today = todayIso();
		const limit = addDaysIso(today, (site.expiryAlertDays ?? 1) + 1);
		return bookings.filter(
			(b) => b.status !== 'cancelled' && b.end_date >= today && b.end_date <= limit
		);
	});

	let logbookEntries = $derived(
		bookings.filter((b) => {
			if (logbookStatus !== 'all' && b.status !== logbookStatus) return false;
			if (!logbookQ.trim()) return true;
			return `${b.booking_code} ${b.member_name} ${b.member_phone} ${b.seat_id}`
				.toLowerCase()
				.includes(logbookQ.trim().toLowerCase());
		})
	);

	let nameCheck = $derived(memberName ? validateName(memberName) : { ok: true, error: undefined });
	let phoneCheck = $derived(memberPhone ? validatePhone(memberPhone) : { ok: true, error: undefined });
	let pwCheck = $derived(validatePassword(accountPassword));

	let uNameCheck = $derived(uName ? validateName(uName) : { ok: true, error: undefined });
	let uPhoneCheck = $derived(uPhone ? validatePhone(uPhone) : { ok: true, error: undefined });
	let uPwCheck = $derived(validatePassword(uPassword));
	let uPwMatch = $derived(!uConfirm || uPassword === uConfirm);

	let aPwCheck = $derived(validatePassword(aPassword));
	let aPwMatch = $derived(!aConfirm || aPassword === aConfirm);

	async function copyPassCode(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			copiedCode = true;
			setTimeout(() => (copiedCode = false), 2000);
		} catch {
			// ignore
		}
	}

	async function submitBooking(e: SubmitEvent) {
		e.preventDefault();
		bookingError = '';
		if (site.bookingsPaused) {
			bookingError = 'Online bookings are temporarily paused by the Hall Administrator.';
			return;
		}
		if (!selectedSeat) {
			bookingError = 'Please select an open desk on the 135-seat Study Hall map first.';
			return;
		}
		const dCheck = validateStartDate(selectedDate);
		if (!dCheck.ok) {
			bookingError = dCheck.error || 'Invalid start date.';
			return;
		}
		const nCheck = validateName(memberName);
		if (!nCheck.ok) {
			bookingError = nCheck.error || 'Invalid name.';
			return;
		}
		const pCheck = validatePhone(memberPhone);
		if (!pCheck.ok) {
			bookingError = pCheck.error || 'Invalid phone number.';
			return;
		}
		if (!currentUser && createAccount) {
			if (!pwCheck.ok) {
				bookingError = pwCheck.error || 'Password does not meet security rules.';
				return;
			}
			if (users.some((u) => u.phone === pCheck.normalized)) {
				bookingError = 'Account already exists with this mobile. Please sign in under User Portal.';
				return;
			}
			const newUser: UserRecord = {
				name: nCheck.cleaned,
				phone: pCheck.normalized,
				email: '',
				password: accountPassword,
				role: 'member',
				created_at: todayIso()
			};
			persistUsers([...users, newUser]);
			currentUser = newUser;
			localStorage.setItem(LS_SESSION, newUser.phone);
		}

		const overlap = bookings.some(
			(b) =>
				b.seat_id === selectedSeat?.id &&
				b.status !== 'cancelled' &&
				b.start_date <= computedEndDate &&
				b.end_date >= selectedDate &&
				shiftsOverlap(selectedShift, b.shift)
		);
		if (overlap) {
			bookingError = `Desk ${selectedSeat.id} is already booked for an overlapping shift.`;
			return;
		}

		const code = `SSH-${selectedDate.slice(2, 4)}${selectedDate.slice(5, 7)}-${Math.floor(1000 + Math.random() * 9000)}`;
		const created: BookingRecord = {
			booking_code: code,
			member_name: nCheck.cleaned,
			member_phone: pCheck.normalized,
			seat_id: selectedSeat.id,
			zone_label: selectedSeat.zoneLabel,
			shift: selectedShift,
			plan_type: selectedPlan,
			start_date: selectedDate,
			end_date: computedEndDate,
			amount_inr: previewPrice,
			status: 'confirmed',
			created_at: new Date().toISOString()
		};

		persistBookings([created, ...bookings]);
		addLog({
			channel: 'whatsapp',
			recipient: pCheck.normalized,
			summary: `Pass ${code} · Desk ${created.seat_id} (${created.shift})`,
			status: 'ready'
		});
		addLog({
			channel: 'sms',
			recipient: pCheck.normalized,
			summary: `Study Hall Booking: Desk ${created.seat_id} confirmed. Pass ${code}`,
			status: 'ready'
		});

		confirmedQrUrl = await QRCode.toDataURL(
			JSON.stringify({
				hall: site.hallName,
				code,
				seat: created.seat_id,
				phone: created.member_phone,
				valid: `${created.start_date}..${created.end_date}`
			}),
			{ width: 180, margin: 1 }
		);
		confirmedBooking = created;
		selectedSeat = null;
	}

	function waLink(b: BookingRecord): string {
		const text = [
			`*${site.hallName.toUpperCase()} — SEAT PASS CONFIRMED*`,
			`Pass Code: *${b.booking_code}*`,
			`Member: ${b.member_name}`,
			`Desk: *${b.seat_id}* (${b.zone_label})`,
			`Shift: ${b.shift.toUpperCase()} · ₹${b.amount_inr}`,
			`Valid: ${b.start_date} to ${b.end_date}`
		].join('\n');
		return `https://wa.me/${b.member_phone}?text=${encodeURIComponent(text)}`;
	}

	function claimSpaInvite(user: UserRecord): string {
		if (!activeInviteToken) return '';
		const inv = invites.find((i) => i.token === activeInviteToken && i.status === 'pending');
		if (!inv) {
			activeInviteToken = '';
			return 'This seat invite link is no longer active.';
		}
		const overlap = bookings.some(
			(b) =>
				b.seat_id === inv.seat_id &&
				b.status !== 'cancelled' &&
				b.start_date <= inv.end_date &&
				b.end_date >= inv.start_date &&
				shiftsOverlap(inv.shift, b.shift)
		);
		if (overlap) {
			activeInviteToken = '';
			return `Desk ${inv.seat_id} was already booked by someone else.`;
		}
		const code = `SSH-${inv.start_date.slice(2, 4)}${inv.start_date.slice(5, 7)}-${Math.floor(1000 + Math.random() * 9000)}`;
		persistBookings([
			{
				booking_code: code,
				member_name: user.name,
				member_phone: user.phone,
				seat_id: inv.seat_id,
				zone_label: inv.zone_label,
				shift: inv.shift,
				plan_type: inv.plan_type,
				start_date: inv.start_date,
				end_date: inv.end_date,
				amount_inr: inv.amount_inr,
				status: 'confirmed',
				created_at: new Date().toISOString()
			},
			...bookings
		]);
		persistInvites(
			invites.map((i) => (i.token === inv.token ? { ...i, status: 'claimed', booking_code: code } : i))
		);
		activeInviteToken = '';
		return '';
	}

	function handleUserAuth(e: SubmitEvent) {
		e.preventDefault();
		userError = '';
		userSuccess = '';
		const pCheck = validatePhone(uPhone);
		if (!pCheck.ok) {
			userError = pCheck.error || 'Invalid mobile number.';
			return;
		}
		if (userMode === 'signup') {
			const nCheck = validateName(uName);
			if (!nCheck.ok) {
				userError = nCheck.error || 'Invalid name.';
				return;
			}
			if (!uPwCheck.ok) {
				userError = uPwCheck.error || 'Weak password.';
				return;
			}
			if (uPassword !== uConfirm) {
				userError = 'Passwords do not match.';
				return;
			}
			if (users.some((u) => u.phone === pCheck.normalized)) {
				userError = 'Mobile already registered. Switch to Login.';
				return;
			}
			const created: UserRecord = {
				name: nCheck.cleaned,
				phone: pCheck.normalized,
				email: uEmail.trim(),
				password: uPassword,
				role: 'member',
				created_at: todayIso()
			};
			persistUsers([...users, created]);
			currentUser = created;
			memberName = created.name;
			memberPhone = created.phone;
			localStorage.setItem(LS_SESSION, created.phone);
			const invErr = claimSpaInvite(created);
			if (invErr) {
				userError = `Account created, but invite could not be claimed: ${invErr}`;
			} else {
				userSuccess = 'Account created!';
			}
		} else {
			const found = users.find((u) => u.phone === pCheck.normalized && u.password === uPassword);
			if (!found) {
				userError = 'Invalid mobile number or password.';
				return;
			}
			currentUser = found;
			memberName = found.name;
			memberPhone = found.phone;
			localStorage.setItem(LS_SESSION, found.phone);
			if (found.role === 'admin') {
				go('admin');
			} else {
				const invErr = claimSpaInvite(found);
				if (invErr) userError = `Signed in, but invite could not be claimed: ${invErr}`;
			}
		}
	}

	function handleAdminSetup(e: SubmitEvent) {
		e.preventDefault();
		adminError = '';
		if (hasAdmin) {
			adminError = 'One-time admin registration is already locked.';
			return;
		}
		const nCheck = validateName(aName);
		const pCheck = validatePhone(aPhone);
		if (!nCheck.ok || !pCheck.ok || !aPwCheck.ok || aPassword !== aConfirm) {
			adminError = nCheck.error || pCheck.error || aPwCheck.error || 'Check admin setup fields.';
			return;
		}
		const adminUser: UserRecord = {
			name: nCheck.cleaned,
			phone: pCheck.normalized,
			email: '',
			password: aPassword,
			role: 'admin',
			created_at: todayIso()
		};
		persistUsers([...users.filter((u) => u.phone !== pCheck.normalized), adminUser]);
		adminPhone = pCheck.normalized;
		localStorage.setItem(LS_ADMIN_PHONE, pCheck.normalized);
		currentUser = adminUser;
		localStorage.setItem(LS_SESSION, adminUser.phone);
	}

	function handleAdminLogin(e: SubmitEvent) {
		e.preventDefault();
		adminError = '';
		const pCheck = validatePhone(aLoginPhone);
		if (!pCheck.ok) {
			adminError = pCheck.error || 'Invalid phone number.';
			return;
		}
		const found = users.find(
			(u) => u.role === 'admin' && u.phone === pCheck.normalized && u.password === aLoginPassword
		);
		if (!found) {
			adminError = 'Invalid Admin phone or password.';
			return;
		}
		currentUser = found;
		localStorage.setItem(LS_SESSION, found.phone);
	}

	function requestOtpDemo(e: SubmitEvent) {
		e.preventDefault();
		adminError = '';
		const pCheck = validatePhone(otpPhone);
		if (!pCheck.ok) {
			adminError = pCheck.error || 'Enter valid Admin phone.';
			return;
		}
		const found = users.find((u) => u.role === 'admin' && u.phone === pCheck.normalized);
		if (!found) {
			adminError = 'No Admin account matches that phone number.';
			return;
		}
		const code = String(Math.floor(100000 + Math.random() * 900000));
		generatedOtpDemo = code;
		otpStep = 'verify';
		addLog({
			channel: 'whatsapp',
			recipient: pCheck.normalized,
			summary: `Admin Recovery OTP: ${code}`,
			status: 'ready'
		});
		addLog({
			channel: 'sms',
			recipient: pCheck.normalized,
			summary: `Admin Recovery OTP: ${code}`,
			status: 'ready'
		});
	}

	function resetPasswordWithOtp(e: SubmitEvent) {
		e.preventDefault();
		adminError = '';
		if (otpCode.trim() !== generatedOtpDemo) {
			adminError = 'OTP does not match.';
			return;
		}
		const pw = validatePassword(otpNewPw);
		if (!pw.ok) {
			adminError = pw.error || 'Weak password.';
			return;
		}
		if (otpNewPw !== otpConfirmPw) {
			adminError = 'Passwords do not match.';
			return;
		}
		const pCheck = validatePhone(otpPhone);
		const updated = users.map((u) =>
			u.role === 'admin' && u.phone === pCheck.normalized ? { ...u, password: otpNewPw } : u
		);
		persistUsers(updated);
		const adminObj = updated.find((u) => u.role === 'admin') ?? null;
		currentUser = adminObj;
		if (adminObj) localStorage.setItem(LS_SESSION, adminObj.phone);
		generatedOtpDemo = '';
		otpStep = 'request';
		adminToast = 'Admin password reset and signed in.';
	}

	function handleAdminResignup(e: SubmitEvent) {
		e.preventDefault();
		adminError = '';
		const curPhone = validatePhone(aCurPhone);
		if (!curPhone.ok) {
			adminError = 'Enter current Admin phone.';
			return;
		}
		const existing = users.find(
			(u) => u.role === 'admin' && u.phone === curPhone.normalized && u.password === aCurPassword
		);
		if (!existing) {
			adminError = 'Current Admin credentials do not match.';
			return;
		}
		const nCheck = validateName(aName);
		const pCheck = validatePhone(aPhone);
		if (!nCheck.ok || !pCheck.ok || !aPwCheck.ok || aPassword !== aConfirm) {
			adminError = nCheck.error || pCheck.error || aPwCheck.error || 'Check new admin details.';
			return;
		}
		const updated: UserRecord = {
			name: nCheck.cleaned,
			phone: pCheck.normalized,
			email: '',
			password: aPassword,
			role: 'admin',
			created_at: todayIso()
		};
		persistUsers([...users.filter((u) => u.role !== 'admin'), updated]);
		adminPhone = pCheck.normalized;
		localStorage.setItem(LS_ADMIN_PHONE, pCheck.normalized);
		currentUser = updated;
		localStorage.setItem(LS_SESSION, updated.phone);
	}

	function showToast(msg: string) {
		adminToast = msg;
		adminError = '';
		setTimeout(() => {
			if (adminToast === msg) adminToast = '';
		}, 4500);
	}

	function checkInBooking(code?: string) {
		const target = extractBookingCode(code ?? scanCode);
		if (!target) return;
		const found = bookings.find((b) => b.booking_code === target);
		if (!found) {
			adminError = `Pass ${target} not found.`;
			return;
		}
		if (found.status === 'cancelled') {
			adminError = `Pass ${target} was cancelled.`;
			return;
		}
		if (found.status === 'checked_in') {
			adminError = `Pass ${target} already checked in.`;
			return;
		}
		const nowTime = new Date().toISOString().slice(0, 19).replace('T', ' ');
		persistBookings(
			bookings.map((b) =>
				b.booking_code === target ? { ...b, status: 'checked_in', checked_in_at: nowTime } : b
			)
		);
		addLog({
			channel: 'whatsapp',
			recipient: found.member_phone,
			summary: `Check-in alert · Desk ${found.seat_id} · ${found.member_name}`,
			status: 'ready'
		});
		addLog({
			channel: 'sms',
			recipient: found.member_phone,
			summary: `${site.hallName}: ${found.member_name} checked in Desk ${found.seat_id}`,
			status: 'ready'
		});
		scanCode = '';
		showToast(`Checked in ${found.seat_id} (${found.member_name}) · WhatsApp & SMS logged.`);
	}

	function cancelBooking(code: string) {
		if (confirmingCancelCode !== code) {
			confirmingCancelCode = code;
			return;
		}
		confirmingCancelCode = null;
		const found = bookings.find((b) => b.booking_code === code);
		persistBookings(
			bookings.map((b) => (b.booking_code === code ? { ...b, status: 'cancelled' } : b))
		);
		if (found) {
			addLog({
				channel: 'whatsapp',
				recipient: found.member_phone,
				summary: `Cancellation alert · Desk ${found.seat_id} · ${found.member_name}`,
				status: 'ready'
			});
			addLog({
				channel: 'sms',
				recipient: found.member_phone,
				summary: `${site.hallName}: Pass ${code} cancelled by admin`,
				status: 'ready'
			});
		}
		showToast(`Cancelled ${code}. Desk freed · WhatsApp & SMS logged.`);
	}

	function createMemberByAdmin(e: SubmitEvent) {
		e.preventDefault();
		const nCheck = validateName(mName);
		const pCheck = validatePhone(mPhone);
		if (!nCheck.ok || !pCheck.ok) {
			adminError = nCheck.error || pCheck.error || 'Invalid member details.';
			return;
		}
		if (users.some((u) => u.phone === pCheck.normalized)) {
			adminError = 'A member with this phone already exists.';
			return;
		}
		const pw = mPw.trim() || `Shb${Math.floor(10000 + Math.random() * 89999)}`;
		const created: UserRecord = {
			name: nCheck.cleaned,
			phone: pCheck.normalized,
			email: mEmail.trim(),
			notes: mNotes.trim(),
			password: pw,
			role: 'member',
			created_at: todayIso()
		};
		persistUsers([...users, created]);
		addLog({
			channel: 'whatsapp',
			recipient: pCheck.normalized,
			summary: `Welcome message to ${nCheck.cleaned}`,
			status: 'ready'
		});
		mName = '';
		mPhone = '';
		mEmail = '';
		mNotes = '';
		mPw = '';
		showAddMember = false;
		showToast(`Registered ${created.name} (Pass: ${pw}).`);
	}

	function saveMemberEdit(e: SubmitEvent) {
		e.preventDefault();
		if (!editingPhone) return;
		const nCheck = validateName(editMName);
		if (!nCheck.ok) {
			adminError = nCheck.error || 'Invalid name.';
			return;
		}
		persistUsers(
			users.map((u) =>
				u.phone === editingPhone
					? { ...u, name: nCheck.cleaned, email: editMEmail.trim(), notes: editMNotes.trim() }
					: u
			)
		);
		editingPhone = null;
		showToast('Updated member details.');
	}

	function saveRatesFromAdmin(e: SubmitEvent) {
		e.preventDefault();
		persistSite({ ...site, ratesJson: JSON.stringify(rateDraft) });
		showToast('Live rates updated across homepage & booking checkout!');
	}

	function runExpiryAlertsNow() {
		let sent = 0;
		const stamp = todayIso();
		const next = bookings.map((b) => {
			if (
				b.status !== 'cancelled' &&
				!b.expiry_alert_sent_at &&
				expiringBookings.some((x) => x.booking_code === b.booking_code)
			) {
				sent++;
				addLog({
					channel: 'whatsapp',
					recipient: b.member_phone,
					summary: `Expiry reminder · Desk ${b.seat_id} · ends ${b.end_date}`,
					status: 'ready'
				});
				addLog({
					channel: 'sms',
					recipient: b.member_phone,
					summary: `${site.hallName}: Pass ${b.booking_code} expires ${b.end_date}`,
					status: 'ready'
				});
				return { ...b, expiry_alert_sent_at: stamp };
			}
			return b;
		});
		persistBookings(next);
		showToast(`Expiry alerts processed: ${sent} sent.`);
	}

	function downloadLogbookCsv() {
		const header = ['Pass Code', 'Member', 'Phone', 'Seat', 'Shift', 'Plan', 'Start', 'End', 'INR', 'Status', 'Checked In'];
		const rows = logbookEntries.map((b) =>
			[
				b.booking_code,
				b.member_name,
				b.member_phone,
				b.seat_id,
				b.shift,
				b.plan_type,
				b.start_date,
				b.end_date,
				String(b.amount_inr),
				b.status,
				b.checked_in_at ?? ''
			]
				.map((v) => `"${String(v).replace(/"/g, '""')}"`)
				.join(',')
		);
		const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `study-hall-logbook-${todayIso()}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	}

	function logout() {
		currentUser = null;
		localStorage.removeItem(LS_SESSION);
	}
</script>

<div
	data-theme={site.colorProfile}
	class="flex min-h-screen flex-col transition-colors duration-500"
	style="background-color: var(--th-bg); color: var(--th-ink);"
>
	{#if site.bannerEnabled && site.bannerText}
		<div
			transition:slide={{ duration: 200 }}
			class="px-4 py-2 text-center text-xs font-bold tracking-wide"
			style="background-color: var(--th-accent); color: var(--th-accent-ink);"
		>
			<span class="inline-flex items-center gap-2">
				<Megaphone class="h-3.5 w-3.5 shrink-0" />
				<span>{site.bannerText}</span>
			</span>
		</div>
	{/if}

	<header
		class="sticky top-0 z-40 border-b backdrop-blur-xl transition-colors duration-300"
		style="background-color: var(--th-header); border-color: var(--th-border);"
	>
		<div class="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
			<button type="button" onclick={() => go('home')} class="group flex items-center gap-3 text-left">
				<div
					class="relative flex h-10 w-10 items-center justify-center rounded-xl shadow-sm ring-1 ring-black/10 transition-transform group-hover:scale-105"
					style="background-color: var(--th-primary); color: var(--th-primary-ink);"
				>
					<BookOpen class="h-5 w-5" />
					<span
						class="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-white"
						style="background-color: var(--th-accent);"
					></span>
				</div>
				<div>
					<div class="font-serif text-lg font-bold sm:text-xl">{site.hallName}</div>
					<div class="hidden text-[10px] font-semibold tracking-widest uppercase sm:block" style="color: var(--th-muted);">
						{site.hallTagline}
					</div>
				</div>
			</button>

			<nav class="hidden items-center gap-1.5 md:flex">
				<button type="button" onclick={() => go('home')} class="rounded-xl px-3.5 py-2 text-sm font-semibold transition {route === 'home' ? 'th-muted-box border' : 'opacity-80 hover:opacity-100'}">
					Home
				</button>
				{#if hasAdmin}
					<button type="button" onclick={() => go('book')} class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {route === 'book' ? 'th-muted-box border font-bold' : 'opacity-85 hover:opacity-100'}">
						<LayoutGrid class="h-4 w-4" style="color: var(--th-accent);" />
						<span>Book a Seat</span>
					</button>
					<button type="button" onclick={() => go('user')} class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {route === 'user' ? 'th-muted-box border font-bold' : 'opacity-85 hover:opacity-100'}">
						{#if currentUser && currentUser.role !== 'admin'}
							<Ticket class="h-4 w-4" style="color: var(--th-accent);" />
							<span>My Passes ({currentUser.name.split(' ')[0]})</span>
						{:else}
							<UserCheck class="h-4 w-4" style="color: var(--th-accent);" />
							<span>Sign Up / Login</span>
						{/if}
					</button>
				{/if}
				{#if isAdmin}
					<button type="button" onclick={() => go('admin')} class="th-btn-primary ml-1 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold shadow-sm">
						<ShieldCheck class="h-4 w-4" />
						<span>Admin Console</span>
					</button>
				{/if}
				{#if currentUser}
					<button type="button" onclick={logout} class="th-muted-box ml-1 inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold">
						<LogOut class="h-3.5 w-3.5" />
						<span>Sign Out</span>
					</button>
				{/if}
			</nav>

			<button type="button" onclick={() => (mobileMenuOpen = !mobileMenuOpen)} class="th-card inline-flex h-10 w-10 items-center justify-center rounded-xl border md:hidden" aria-label="Toggle Menu">
				{#if mobileMenuOpen}<X class="h-5 w-5" />{:else}<Menu class="h-5 w-5" />{/if}
			</button>
		</div>

		{#if mobileMenuOpen}
			<div transition:slide={{ duration: 180 }} class="th-card border-t px-4 py-3 md:hidden">
				<div class="flex flex-col gap-1.5">
					<button type="button" onclick={() => go('home')} class="rounded-xl px-3 py-2 text-left text-sm font-semibold">Home</button>
					{#if hasAdmin}
						<button type="button" onclick={() => go('book')} class="th-muted-box rounded-xl border px-3 py-2 text-left text-sm font-bold" style="color: var(--th-accent);">Book a Seat (135 Desks)</button>
						<button type="button" onclick={() => go('user')} class="rounded-xl px-3 py-2 text-left text-sm font-semibold">Sign Up / Login &amp; Passes</button>
					{/if}
					{#if isAdmin}
						<button type="button" onclick={() => go('admin')} class="th-btn-primary rounded-xl px-3 py-2 text-left text-sm font-semibold">Admin Console</button>
					{/if}
				</div>
			</div>
		{/if}
	</header>

	<main class="flex-1">
		{#key route}
			<div in:fly={{ y: 10, duration: 220, delay: 20 }}>
				{#if route === 'home'}
					<!-- THE LIVING READING ROOM -->
					<section
						class="relative overflow-hidden border-b transition-colors duration-700"
						style={isNightHero
							? 'border-color: rgba(255,255,255,0.12); background-color: #0A1614; color: #FAF8F5;'
							: 'border-color: var(--th-border); background-color: var(--th-bg); color: var(--th-ink);'}
					>
						<div
							class="pointer-events-none absolute inset-0"
							style="background-image: radial-gradient({isNightHero ? 'rgba(255,255,255,0.14)' : 'var(--th-dot)'} 1px, transparent 1px); background-size: 22px 22px;"
						></div>
						<div
							class="pointer-events-none absolute inset-0"
							style="background: radial-gradient(ellipse at top right, {isNightHero ? 'rgba(200,109,59,0.22)' : 'var(--th-glow)'}, transparent 58%);"
						></div>

						<div class="relative mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
							<div class="grid gap-8 lg:grid-cols-12 lg:items-start">
								<div class="lg:col-span-6">
									<div class="flex flex-wrap items-center justify-between gap-2">
										<div
											class="inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
											style={isNightHero
												? 'border-color: rgba(255,255,255,0.16); background: rgba(255,255,255,0.08); color: #6ee7b7;'
												: 'border-color: var(--th-border); background: var(--th-surface); color: var(--th-ink);'}
										>
											<span class="relative flex h-2 w-2">
												<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
												<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
											</span>
											<span class="font-mono font-bold">{clockLabel}</span>
											<span class="opacity-40">·</span>
											<span><strong>{openCount}</strong> / 135 Desks Open ({occupancyPct}% filled)</span>
										</div>

										<button
											type="button"
											onclick={() => (ambienceOverride = isNightHero ? 'theme' : 'night')}
											class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase"
											style={isNightHero
												? 'border-color: rgba(255,255,255,0.16); background: rgba(255,255,255,0.08); color: #F3B082;'
												: 'border-color: var(--th-border); background: var(--th-surface); color: var(--th-muted);'}
										>
											<Sun class="h-3 w-3" />
											<span>{isNightHero ? 'Theme View' : 'Owl Night View'}</span>
										</button>
									</div>

									<h1 class="mt-5 font-serif text-4xl leading-[1.06] font-bold tracking-tight sm:text-5xl lg:text-[3.4rem]">
										{sessionHeadline}<br />
										<span style="color: {isNightHero ? '#F0A97A' : 'var(--th-accent)'};">Pick Your Desk Live.</span>
									</h1>

									<p class="mt-3.5 max-w-xl text-sm leading-relaxed sm:text-base" style="color: {isNightHero ? '#d6d3d1' : 'var(--th-muted)'};">
										33'-9" × 50'-6" climate-controlled reading hall with <strong>135 numbered desks</strong>.
										Tap any lit-lamp desk on the blueprint to reserve and receive an instant <strong>WhatsApp Barcode Entry Pass</strong>.
									</p>

									<!-- Live Shift Timeline -->
									<div
										class="mt-6 rounded-2xl border p-4"
										style={isNightHero
											? 'border-color: rgba(255,255,255,0.15); background: rgba(255,255,255,0.06);'
											: 'border-color: var(--th-border); background: var(--th-surface);'}
									>
										<div class="flex items-center justify-between text-[11px]">
											<span class="inline-flex items-center gap-1.5 font-mono font-bold tracking-wider uppercase" style="color: {isNightHero ? '#F0A97A' : 'var(--th-accent)'};">
												<Clock class="h-3.5 w-3.5" />
												Live Shift Timeline
											</span>
											<span class="font-mono text-[11px] opacity-70">{isOwlClock ? 'Now: Owl Window' : `Hall Day · ${clockLabel}`}</span>
										</div>

										<div class="mt-3 grid grid-cols-2 gap-1 rounded-xl p-1" style="background: {isNightHero ? 'rgba(0,0,0,0.35)' : 'var(--th-surface-muted)'};">
											<button type="button" onclick={() => (selectedShift = 'morning')} class="rounded-lg px-3 py-2 text-left transition {selectedShift === 'morning' ? 'th-btn-primary shadow-xs' : 'opacity-80'}">
												<div class="flex items-center justify-between text-[11px] font-bold">
													<span>06:00–14:00 Morning</span>
													<span class="font-mono text-emerald-500">{perShift.morning} open</span>
												</div>
											</button>
											<button type="button" onclick={() => (selectedShift = 'evening')} class="rounded-lg px-3 py-2 text-left transition {selectedShift === 'evening' ? 'th-btn-primary shadow-xs' : 'opacity-80'}">
												<div class="flex items-center justify-between text-[11px] font-bold">
													<span>14:00–22:00 Evening</span>
													<span class="font-mono text-emerald-500">{perShift.evening} open</span>
												</div>
											</button>
										</div>

										{#if !isOwlClock}
											<div class="pointer-events-none relative mt-1.5 h-2 rounded-full" style="background: {isNightHero ? 'rgba(255,255,255,0.12)' : 'var(--th-surface-muted)'};">
												<div class="h-full rounded-full bg-gradient-to-r from-emerald-500 to-[#C86D3B]" style="width: {timelinePct}%"></div>
												<span class="absolute -top-0.5 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white" style="left: {timelinePct}%; background-color: var(--th-accent);"></span>
											</div>
										{/if}

										<div class="mt-2 grid grid-cols-2 gap-1.5">
											<button type="button" onclick={() => (selectedShift = 'fullday')} class="flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold" style={selectedShift === 'fullday' ? 'border-color: var(--th-accent); background-color: var(--th-accent); color: var(--th-accent-ink);' : isNightHero ? 'border-color: rgba(255,255,255,0.12); background: rgba(255,255,255,0.05);' : 'border-color: var(--th-border); background: var(--th-surface-muted);'}>
												<span>Full Day (06–22)</span>
												<span class="font-mono text-[11px] font-bold">{perShift.fullday} open</span>
											</button>
											<button type="button" onclick={() => (selectedShift = '24x7')} class="flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold" style={selectedShift === '24x7' ? 'border-color: var(--th-accent); background-color: var(--th-accent); color: var(--th-accent-ink);' : isNightHero ? 'border-color: rgba(255,255,255,0.12); background: rgba(255,255,255,0.05);' : 'border-color: var(--th-border); background: var(--th-surface-muted);'}>
												<span>24×7 Owl Pass</span>
												<span class="font-mono text-[11px] font-bold">{perShift['24x7']} open</span>
											</button>
										</div>
									</div>

									<!-- Ticket Stub Estimator -->
									<div class="relative mt-5 rounded-2xl border" style={isNightHero ? 'border-color: rgba(255,255,255,0.15); background: #0F1F1C; color: #FFFFFF;' : 'border-color: var(--th-border); background: var(--th-surface); color: var(--th-ink);'}>
										<div class="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3">
											<div>
												<div class="font-mono text-[10px] font-bold tracking-widest uppercase" style="color: {isNightHero ? '#F0A97A' : 'var(--th-accent)'};">Desk Pass Ticket Stub</div>
												<div class="mt-0.5 font-serif text-lg font-bold">{selectedShiftObj.label}</div>
											</div>
											<div class="text-right">
												<div class="font-mono text-2xl font-bold">₹{previewPrice}</div>
												<div class="font-mono text-[10px] opacity-65">{selectedShiftObj.timing}</div>
											</div>
										</div>
										<div class="relative flex items-center px-3">
											<span class="-ml-5 h-4 w-4 rounded-full border" style={isNightHero ? 'border-color: rgba(255,255,255,0.15); background: #0A1614;' : 'border-color: var(--th-border); background: var(--th-bg);'}></span>
											<div class="mx-2 flex-1 border-t-2 border-dashed" style="border-color: {isNightHero ? 'rgba(255,255,255,0.15)' : 'var(--th-border)'};"></div>
											<span class="-mr-5 h-4 w-4 rounded-full border" style={isNightHero ? 'border-color: rgba(255,255,255,0.15); background: #0A1614;' : 'border-color: var(--th-border); background: var(--th-bg);'}></span>
										</div>
										<div class="flex flex-col gap-3 px-5 pt-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
											<div class="inline-flex rounded-xl p-1" style="background: {isNightHero ? 'rgba(0,0,0,0.35)' : 'var(--th-surface-muted)'};">
												{#each PLANS as p}
													<button type="button" onclick={() => (selectedPlan = p.id)} class="rounded-lg px-3 py-1.5 font-mono text-[11px] font-bold {selectedPlan === p.id ? 'th-btn-primary shadow-xs' : 'opacity-70'}">{p.id.toUpperCase()}</button>
												{/each}
											</div>
											<button type="button" onclick={() => go('book')} class="th-btn-accent inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold shadow-sm">
												<span>Reserve for ₹{previewPrice}</span>
												<ArrowRight class="h-4 w-4" />
											</button>
										</div>
									</div>
								</div>

								<div class="lg:col-span-6">
									<div class="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs" style="color: {isNightHero ? '#d6d3d1' : 'var(--th-muted)'};">
										<span class="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase">
											<span class="h-2 w-2 rounded-full bg-emerald-500"></span>
											<span>Live Floor · {selectedShiftObj.label}</span>
										</span>
										<button type="button" onclick={() => go('book')} class="inline-flex items-center gap-1 font-bold underline">
											<span>Tap any desk to book</span>
											<ArrowRight class="h-3.5 w-3.5" />
										</button>
									</div>
									<div class="rounded-3xl shadow-xl ring-1 ring-black/10">
										<FloorPlan readOnly={true} seats={liveSeats} onSelect={(s) => { selectedSeat = s; go('book'); }} />
									</div>
								</div>
							</div>
						</div>
					</section>

					<!-- Hall Ledger + Zone Bars -->
					<section class="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
						<div class="th-card rounded-3xl border p-5 shadow-2xs sm:p-6">
							<div class="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5" style="border-color: var(--th-border);">
								<div class="font-mono text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">Hall Ledger · {site.hallName} Specs</div>
								<div class="font-mono text-[11px]" style="color: var(--th-muted);">PAX-135 · 33'-9" × 50'-6" · 3'-3" CORRIDORS</div>
							</div>
							<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
								{#each zoneStats as z}
									<button type="button" onclick={() => go('book')} class="th-muted-box th-card-hover block rounded-2xl border p-3.5 text-left">
										<div class="flex items-center justify-between text-xs font-bold">
											<span class="truncate">{z.label}</span>
											<span class="font-mono text-[11px] text-emerald-600">{z.open}/{z.total}</span>
										</div>
										<div class="mt-2 h-2 overflow-hidden rounded-full bg-black/10">
											<div class="h-full rounded-full bg-emerald-500 transition-all duration-700" style="width: {z.openPct}%"></div>
										</div>
									</button>
								{/each}
							</div>
							<div class="mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2 lg:grid-cols-4" style="border-color: var(--th-border);">
								<div class="flex items-start gap-3">
									<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600"><Users class="h-4 w-4" /></div>
									<div><div class="text-xs font-bold">135 Numbered Desks</div><div class="mt-0.5 text-[11px]" style="color: var(--th-muted);">Lit amber lamp = open desk; hatched = booked.</div></div>
								</div>
								<div class="flex items-start gap-3">
									<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15" style="color: var(--th-accent);"><Zap class="h-4 w-4" /></div>
									<div><div class="text-xs font-bold">Power + Fiber Wi-Fi</div><div class="mt-0.5 text-[11px]" style="color: var(--th-muted);">Individual desk socket and quiet cooling.</div></div>
								</div>
								<div class="flex items-start gap-3">
									<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600"><Building2 class="h-4 w-4" /></div>
									<div><div class="text-xs font-bold">Reception &amp; Lift</div><div class="mt-0.5 text-[11px]" style="color: var(--th-muted);">12'-9" × 12'-0" lounge &amp; instant scan-in.</div></div>
								</div>
								<div class="flex items-start gap-3">
									<div class="th-muted-box flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"><ShieldCheck class="h-4 w-4" style="color: var(--th-accent);" /></div>
									<div><div class="text-xs font-bold">WhatsApp + SMS Lifecycle</div><div class="mt-0.5 text-[11px]" style="color: var(--th-muted);">Barcode pass, check-in, expiry &amp; cancel alerts.</div></div>
								</div>
							</div>
						</div>
					</section>

				{:else if route === 'book'}
					<!-- LIVE HALL BOOKING -->
					<div class="mx-auto max-w-[1440px] px-4 py-7 pb-24 sm:px-6 lg:px-8 lg:pb-7">
						{#if site.bookingsPaused}
							<div class="mb-5 flex items-center gap-3 rounded-2xl border border-rose-300/60 bg-rose-500/10 p-4 text-xs font-semibold text-rose-700">
								<PauseCircle class="h-5 w-5 shrink-0" />
								<span>Online reservations are temporarily paused by the Hall Administrator.</span>
							</div>
						{/if}

						<div class="th-card mb-6 flex flex-col gap-5 rounded-3xl border p-5 shadow-2xs lg:flex-row lg:items-end lg:justify-between">
							<div>
								<div class="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700">
									<span class="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
									<span>{openCount} / 135 STUDY DESKS OPEN</span>
								</div>
								<h1 class="mt-2 font-serif text-2xl font-bold sm:text-3xl">Reserve Your Study Hall Desk</h1>
								<p class="mt-0.5 text-xs" style="color: var(--th-muted);">Tap any lit-lamp desk (#1–#135) on the Study Hall layout to reserve.</p>
							</div>

							<div class="grid gap-3 sm:grid-cols-3">
								<label class="block">
									<span class="mb-1 block text-[11px] font-bold uppercase" style="color: var(--th-muted);">Start Date</span>
									<input type="date" min={todayIso()} bind:value={selectedDate} class="th-input w-full rounded-xl border px-3 py-2 text-sm font-semibold" />
									<span class="mt-1.5 flex gap-1.5">
										<button type="button" onclick={() => (selectedDate = todayIso())} class="rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition {selectedDate === todayIso() ? 'border-[#0F1F1C] bg-[#0F1F1C] text-white' : 'border-stone-200 bg-white text-stone-600'}">Today</button>
										<button type="button" onclick={() => (selectedDate = addDaysIso(todayIso(), 2))} class="rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition {selectedDate === addDaysIso(todayIso(), 2) ? 'border-[#0F1F1C] bg-[#0F1F1C] text-white' : 'border-stone-200 bg-white text-stone-600'}">Tomorrow</button>
									</span>
								</label>
								<label class="block">
									<span class="mb-1 block text-[11px] font-bold uppercase" style="color: var(--th-muted);">Study Shift</span>
									<select bind:value={selectedShift} class="th-input w-full rounded-xl border px-3 py-2 text-sm font-semibold">
										{#each activeShifts as shift}<option value={shift.id}>{shift.label} ({shift.timing})</option>{/each}
									</select>
								</label>
								<label class="block">
									<span class="mb-1 block text-[11px] font-bold uppercase" style="color: var(--th-muted);">Duration</span>
									<select bind:value={selectedPlan} class="th-input w-full rounded-xl border px-3 py-2 text-sm font-semibold">
										{#each PLANS as plan}<option value={plan.id}>{plan.label}</option>{/each}
									</select>
								</label>
							</div>
						</div>

						<div class="grid gap-6 lg:grid-cols-12 lg:items-start">
							<div class="lg:col-span-8">
								<FloorPlan seats={liveSeats} selectedSeatId={selectedSeat?.id ?? null} onSelect={(s) => { selectedSeat = s; bookingError = ''; }} />
							</div>

							<div id="pages-checkout" class="lg:col-span-4 lg:sticky lg:top-20">
								<div class="th-card rounded-3xl border p-6 shadow-sm">
									<div class="flex items-center justify-between border-b pb-4" style="border-color: var(--th-border);">
										<div>
											<div class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">Booking Checkout</div>
											<h2 class="mt-0.5 font-serif text-xl font-bold">{selectedSeat ? `Desk ${selectedSeat.id}` : 'Pick a Desk'}</h2>
										</div>
										<div class="text-right">
											<div class="font-mono text-2xl font-bold">₹{previewPrice}</div>
											<div class="text-[10px] font-bold uppercase" style="color: var(--th-muted);">{selectedPlan} PASS</div>
										</div>
									</div>

									{#if selectedSeat}
										<div in:fly={{ y: 6, duration: 180 }} class="mt-4 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 p-3.5 text-xs">
											<div class="font-bold">{selectedSeat.zoneLabel}</div>
											<div class="mt-1 flex items-center gap-1.5 text-[11px]" style="color: var(--th-muted);">
												<Clock class="h-3.5 w-3.5 text-emerald-600" />
												<span>Valid: {selectedDate} → {computedEndDate}</span>
											</div>
										</div>
									{:else}
										<div class="th-muted-box mt-4 rounded-2xl border border-dashed p-4 text-center text-xs" style="color: var(--th-muted);">
											Select an open desk on the map to continue.
										</div>
									{/if}

									<form onsubmit={submitBooking} class="mt-4 space-y-4">
										<label class="block">
											<span class="mb-1 block text-xs font-bold">Full Name *</span>
											<input type="text" required bind:value={memberName} placeholder="e.g. Karthikeya Rao" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
											{#if !nameCheck.ok}<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600"><AlertCircle class="h-3 w-3" /> {nameCheck.error}</span>{/if}
										</label>

										<label class="block">
											<span class="mb-1 block text-xs font-bold">Active WhatsApp &amp; SMS Number *</span>
											<input type="tel" required bind:value={memberPhone} placeholder="10-digit mobile (starts with 6–9)" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
											{#if !phoneCheck.ok}<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600"><AlertCircle class="h-3 w-3" /> {phoneCheck.error}</span>{/if}
										</label>

										{#if !currentUser}
											<div class="th-muted-box rounded-2xl border p-3.5">
												<label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
													<input type="checkbox" bind:checked={createAccount} class="h-4 w-4 accent-[#0F1F1C]" />
													<span>Save my Member Account</span>
												</label>
												{#if createAccount}
													<input type="password" required bind:value={accountPassword} placeholder="8+ chars, Upper, Lower, Number" class="th-input mt-2.5 w-full rounded-xl border px-3 py-2 text-xs" />
												{/if}
											</div>
										{/if}

										{#if bookingError}
											<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700">{bookingError}</div>
										{/if}

										<button type="submit" disabled={!selectedSeat || site.bookingsPaused} class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold disabled:opacity-50">
											<Sparkles class="h-4 w-4" />
											<span>{site.bookingsPaused ? 'Bookings Paused' : selectedSeat ? `Confirm ${selectedSeat.id} · ₹${previewPrice}` : 'Select a Desk to Book'}</span>
										</button>
									</form>
								</div>
							</div>
						</div>
					</div>

					{#if selectedSeat && !confirmedBooking}
						<div class="th-card fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t px-4 py-3 backdrop-blur-xl lg:hidden">
							<div class="min-w-0">
								<div class="truncate text-xs font-bold">Desk {selectedSeat.id} · {selectedSeat.zoneLabel}</div>
								<div class="font-mono text-[11px] font-bold" style="color: var(--th-accent);">₹{previewPrice} · {selectedPlan} pass</div>
							</div>
							<button type="button" onclick={() => document.getElementById('pages-checkout')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} class="th-btn-primary shrink-0 rounded-xl px-4 py-2.5 text-xs font-bold">Continue →</button>
						</div>
					{/if}

				{:else if route === 'user'}
					<!-- USER PORTAL -->
					<div class="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
						{#if currentUser}
							<div class="th-card mb-6 flex flex-col gap-4 rounded-3xl border p-6 sm:flex-row sm:items-center sm:justify-between">
								<div>
									<div class="text-[11px] font-bold uppercase" style="color: var(--th-accent);">Member Account</div>
									<h1 class="mt-1 font-serif text-2xl font-bold">Welcome, {currentUser.name}</h1>
									<p class="font-mono text-xs" style="color: var(--th-muted);">{formatDisplayPhone(currentUser.phone)}</p>
								</div>
								<button type="button" onclick={() => go('book')} class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold">
									<Ticket class="h-4 w-4" />
									<span>Book a Desk</span>
								</button>
							</div>

							<h2 class="mb-4 font-serif text-xl font-bold">My Seat Passes ({myBookings.length})</h2>
							{#if myBookings.length === 0}
								<div class="th-card rounded-3xl border border-dashed p-10 text-center text-xs" style="color: var(--th-muted);">
									No passes booked under this number yet. Open <strong>Book a Seat</strong> to reserve a desk.
								</div>
							{:else}
								<div class="grid gap-4 md:grid-cols-2">
									{#each myBookings as b}
										<div class="th-card th-card-hover rounded-3xl border p-5">
											<div class="flex justify-between">
												<div>
													<div class="font-mono text-xs font-bold" style="color: var(--th-accent);">{b.booking_code}</div>
													<div class="font-serif text-lg font-bold">Desk {b.seat_id} · {b.zone_label}</div>
													<div class="text-xs" style="color: var(--th-muted);">{b.shift.toUpperCase()} · ₹{b.amount_inr} · {b.start_date} → {b.end_date}</div>
												</div>
												<span class="h-fit rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-700 uppercase">{b.status}</span>
											</div>
											<div class="mt-4 flex flex-wrap gap-2">
												<a href={waLink(b)} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white">
													<ExternalLink class="h-3.5 w-3.5" />
													<span>Send to WhatsApp</span>
												</a>
											</div>
										</div>
									{/each}
								</div>
							{/if}
						{:else}
							<div class="th-card mx-auto max-w-md rounded-3xl border p-6 shadow-sm">
								<div class="th-muted-box flex gap-1.5 rounded-2xl border p-1">
									<button type="button" onclick={() => { userMode = 'signup'; userError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {userMode === 'signup' ? 'th-btn-primary' : 'opacity-70'}">Member Sign Up</button>
									<button type="button" onclick={() => { userMode = 'login'; userError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {userMode === 'login' ? 'th-btn-primary' : 'opacity-70'}">Login</button>
								</div>
								<h1 class="mt-5 font-serif text-2xl font-bold">{userMode === 'signup' ? 'Create Member Account' : 'Member Sign In'}</h1>
								<form onsubmit={handleUserAuth} class="mt-4 space-y-3.5">
									{#if userMode === 'signup'}
										<input type="text" required bind:value={uName} placeholder="Full Name" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
										{#if !uNameCheck.ok}<p class="text-[11px] text-rose-600">{uNameCheck.error}</p>{/if}
									{/if}
									<input type="tel" required bind:value={uPhone} placeholder="10-digit WhatsApp mobile (6–9...)" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
									{#if !uPhoneCheck.ok}<p class="text-[11px] text-rose-600">{uPhoneCheck.error}</p>{/if}
									<input type="password" required bind:value={uPassword} placeholder="Password (8+ chars, Upper, Lower, Number)" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									{#if userMode === 'signup'}
										<input type="password" required bind:value={uConfirm} placeholder="Confirm Password" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
										{#if !uPwMatch}<p class="text-[11px] text-rose-600">Passwords do not match.</p>{/if}
									{/if}
									{#if userError}<div class="rounded-xl bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700">{userError}</div>{/if}
									{#if userSuccess}<div class="rounded-xl bg-emerald-500/10 p-2.5 text-xs font-semibold text-emerald-700">{userSuccess}</div>{/if}
									<button type="submit" class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold">
										<UserPlus class="h-4 w-4" />
										<span>{userMode === 'signup' ? 'Create Account' : 'Sign In'}</span>
									</button>
								</form>
							</div>
						{/if}
					</div>

				{:else if route === 'admin'}
					<!-- ADMIN CONSOLE -->
					<div class="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
						{#if !hasAdmin}
							<div class="th-card mx-auto max-w-md rounded-3xl border p-6 shadow-sm">
								<div class="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-700">
									<ShieldCheck class="h-3.5 w-3.5" />
									<span>ONE-TIME ADMIN SETUP</span>
								</div>
								<h1 class="mt-3 font-serif text-2xl font-bold">Register Hall Admin</h1>
								<form onsubmit={handleAdminSetup} class="mt-4 space-y-3.5">
									<input type="text" required bind:value={aName} placeholder="Admin Name" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									<input type="tel" required bind:value={aPhone} placeholder="Admin 10-digit WhatsApp phone" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
									<input type="password" required bind:value={aPassword} placeholder="8+ chars, Upper, Lower, Number" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									<input type="password" required bind:value={aConfirm} placeholder="Confirm Password" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									{#if !aPwMatch}<p class="text-[11px] text-rose-600">Passwords do not match.</p>{/if}
									{#if adminError}<div class="rounded-xl bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700">{adminError}</div>{/if}
									<button type="submit" class="th-btn-primary w-full rounded-2xl px-4 py-3 text-sm font-bold">Complete Admin Setup</button>
								</form>
							</div>
						{:else if !isAdmin}
							<div class="th-card mx-auto max-w-md rounded-3xl border p-6 shadow-sm">
								<div class="th-muted-box flex gap-1 rounded-2xl border p-1">
									<button type="button" onclick={() => { adminAuthTab = 'login'; adminError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'login' ? 'th-btn-primary' : 'opacity-70'}">Sign In</button>
									<button type="button" onclick={() => { adminAuthTab = 'forgot'; adminError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'forgot' ? 'th-btn-primary' : 'opacity-70'}">Forgot Password</button>
									<button type="button" onclick={() => { adminAuthTab = 'resignup'; adminError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'resignup' ? 'th-btn-primary' : 'opacity-70'}">Re-Signup</button>
								</div>
								{#if adminAuthTab === 'login'}
									<h1 class="mt-4 font-serif text-2xl font-bold">Admin Sign In</h1>
									<form onsubmit={handleAdminLogin} class="mt-4 space-y-3.5">
										<input type="tel" required bind:value={aLoginPhone} placeholder="Admin 10-digit phone" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
										<input type="password" required bind:value={aLoginPassword} placeholder="Password" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
										{#if adminError}<div class="rounded-xl bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700">{adminError}</div>{/if}
										<button type="submit" class="th-btn-primary w-full rounded-2xl px-4 py-3 text-sm font-bold">Open Admin Console</button>
									</form>
								{:else if adminAuthTab === 'forgot'}
									<div class="mt-4 space-y-3">
										<div class="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase" style="color: var(--th-accent);"><KeyRound class="h-3.5 w-3.5" /> Admin OTP Recovery</div>
										{#if otpStep === 'request'}
											<form onsubmit={requestOtpDemo} class="space-y-3">
												<input type="tel" required bind:value={otpPhone} placeholder="Registered Admin mobile" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
												{#if adminError}<div class="rounded-xl bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700">{adminError}</div>{/if}
												<button type="submit" class="th-btn-accent w-full rounded-2xl px-4 py-3 text-sm font-bold">Send 6-Digit OTP</button>
											</form>
										{:else}
											<form onsubmit={resetPasswordWithOtp} class="space-y-3">
												{#if generatedOtpDemo}<div class="rounded-xl bg-emerald-500/10 p-2.5 text-xs font-semibold text-emerald-700">OTP dispatched to Outbox (Static Demo OTP: <span class="font-mono font-bold">{generatedOtpDemo}</span>)</div>{/if}
												<input type="text" required maxlength="6" bind:value={otpCode} placeholder="6-digit OTP" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
												<input type="password" required bind:value={otpNewPw} placeholder="New Password" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
												<input type="password" required bind:value={otpConfirmPw} placeholder="Confirm New Password" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
												{#if adminError}<div class="rounded-xl bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700">{adminError}</div>{/if}
												<button type="submit" class="th-btn-primary w-full rounded-2xl px-4 py-3 text-sm font-bold">Verify OTP &amp; Reset</button>
											</form>
										{/if}
									</div>
								{:else}
									<h1 class="mt-4 font-serif text-2xl font-bold">Admin Re-Signup</h1>
									<form onsubmit={handleAdminResignup} class="mt-4 space-y-3">
										<input type="tel" required bind:value={aCurPhone} placeholder="Current Admin phone" class="th-input w-full rounded-xl border px-3.5 py-2 font-mono text-xs" />
										<input type="password" required bind:value={aCurPassword} placeholder="Current Admin password" class="th-input w-full rounded-xl border px-3.5 py-2 text-xs" />
										<hr style="border-color: var(--th-border);" />
										<input type="text" required bind:value={aName} placeholder="New Admin Name" class="th-input w-full rounded-xl border px-3.5 py-2 text-xs" />
										<input type="tel" required bind:value={aPhone} placeholder="New Admin 10-digit WhatsApp phone" class="th-input w-full rounded-xl border px-3.5 py-2 font-mono text-xs" />
										<input type="password" required bind:value={aPassword} placeholder="New Password (8+ chars, Upper, Lower, Number)" class="th-input w-full rounded-xl border px-3.5 py-2 text-xs" />
										<input type="password" required bind:value={aConfirm} placeholder="Confirm New Password" class="th-input w-full rounded-xl border px-3.5 py-2 text-xs" />
										{#if adminError}<div class="rounded-xl bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-700">{adminError}</div>{/if}
										<button type="submit" class="th-btn-accent w-full rounded-2xl px-4 py-3 text-sm font-bold">Re-Signup Admin</button>
									</form>
								{/if}
							</div>
						{:else}
							<!-- Minimalist Command Header -->
							<div class="mb-6 flex flex-wrap items-end justify-between gap-4 border-b pb-5" style="border-color: var(--th-border);">
								<div>
									<div class="font-mono text-[10px] font-bold tracking-[0.2em] uppercase" style="color: var(--th-accent);">{site.hallName} · Control Panel</div>
									<h1 class="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Workspace</h1>
								</div>
								<div class="flex items-center gap-2 text-xs font-mono" style="color: var(--th-muted);">
									<span class="inline-block h-2 w-2 rounded-full bg-emerald-500"></span>
									<span>{bookings.filter((b) => b.status !== 'cancelled').length} active bookings</span>
								</div>
							</div>

							<!-- Flat Hairline KPI Ledger Strip -->
							<div class="th-card mb-6 grid grid-cols-2 divide-x divide-y overflow-hidden border sm:grid-cols-4 sm:divide-y-0" style="border-color: var(--th-border);">
								<div class="px-5 py-4" style="border-color: var(--th-border);">
									<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Capacity</div>
									<div class="mt-1 font-mono text-2xl font-bold">135</div>
								</div>
								<div class="px-5 py-4" style="border-color: var(--th-border);">
									<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Active Passes</div>
									<div class="mt-1 font-mono text-2xl font-bold text-emerald-600">{bookings.filter((b) => b.status !== 'cancelled').length}</div>
								</div>
								<div class="px-5 py-4" style="border-color: var(--th-border);">
									<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Members</div>
									<div class="mt-1 font-mono text-2xl font-bold">{users.length}</div>
								</div>
								<div class="px-5 py-4" style="border-color: var(--th-border);">
									<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Expiring</div>
									<div class="mt-1 font-mono text-2xl font-bold" style="color: var(--th-accent);">{expiringBookings.length}</div>
								</div>
							</div>

							{#if adminToast}<div transition:slide class="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700">{adminToast}</div>{/if}
							{#if adminError}<div transition:slide class="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-700">{adminError}</div>{/if}

							<!-- Split Sidebar Rail + Open Canvas -->
							<div class="flex flex-col gap-6 lg:flex-row lg:items-start">
								<aside class="w-full lg:w-56 lg:shrink-0 lg:sticky lg:top-20">
									<div class="flex flex-wrap gap-1.5 pb-1 lg:flex-col lg:gap-1 lg:pb-0">
										<div class="hidden px-3 pb-1 font-mono text-[10px] font-bold tracking-[0.16em] uppercase lg:block" style="color: var(--th-muted);">Operations</div>
										<button type="button" onclick={() => (adminTab = 'invites')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'invites' ? 'th-rail-item-active' : ''}"><Link2 class="h-4 w-4 shrink-0" /><span>Invites &amp; URLs</span></button>
										<button type="button" onclick={() => (adminTab = 'bookings')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'bookings' ? 'th-rail-item-active' : ''}"><ScanBarcode class="h-4 w-4 shrink-0" /><span>Check-In</span><span class="ml-auto font-mono text-[10px] opacity-70">{bookings.length}</span></button>
										<button type="button" onclick={() => (adminTab = 'members')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'members' ? 'th-rail-item-active' : ''}"><Users class="h-4 w-4 shrink-0" /><span>Members</span><span class="ml-auto font-mono text-[10px] opacity-70">{users.length}</span></button>
										<button type="button" onclick={() => (adminTab = 'logbook')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'logbook' ? 'th-rail-item-active' : ''}"><BookOpenCheck class="h-4 w-4 shrink-0" /><span>Logbook</span></button>
										<div class="hidden px-3 pt-4 pb-1 font-mono text-[10px] font-bold tracking-[0.16em] uppercase lg:block" style="color: var(--th-muted);">System</div>
										<button type="button" onclick={() => (adminTab = 'rates')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'rates' ? 'th-rail-item-active' : ''}"><IndianRupee class="h-4 w-4 shrink-0" /><span>Rates</span></button>
										<button type="button" onclick={() => (adminTab = 'website')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'website' ? 'th-rail-item-active' : ''}"><Palette class="h-4 w-4 shrink-0" /><span>Site &amp; Theme</span></button>
										<button type="button" onclick={() => (adminTab = 'alerts')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'alerts' ? 'th-rail-item-active' : ''}"><BellRing class="h-4 w-4 shrink-0" /><span>Expiry</span><span class="ml-auto font-mono text-[10px] opacity-70">{expiringBookings.length}</span></button>
										<button type="button" onclick={() => (adminTab = 'logs')} class="th-rail-item shrink-0 whitespace-nowrap {adminTab === 'logs' ? 'th-rail-item-active' : ''}"><Send class="h-4 w-4 shrink-0" /><span>Outbox</span><span class="ml-auto font-mono text-[10px] opacity-70">{logs.length}</span></button>
									</div>
								</aside>

								<div class="min-w-0 flex-1">

							{#if adminTab === 'invites'}
								<div class="space-y-6" in:fly={{ y: 8, duration: 200 }}>
									<div class="grid gap-3 md:grid-cols-3">
										{#each [
											{ key: 'public', label: 'Public User Sign-Up URL', hint: 'Share with joinees', url: `${typeof window !== 'undefined' ? window.location.origin + window.location.pathname : ''}#user` },
											{ key: 'book', label: 'Direct 135-Desk Map URL', hint: 'Self-service booking', url: `${typeof window !== 'undefined' ? window.location.origin + window.location.pathname : ''}#book` },
											{ key: 'admin', label: 'Private Admin Console URL', hint: 'Bookmark for owner', url: `${typeof window !== 'undefined' ? window.location.origin + window.location.pathname : ''}#admin` }
										] as link}
											<div class="th-card rounded-2xl border p-4 shadow-2xs">
												<div class="text-[10px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">{link.hint}</div>
												<div class="mt-0.5 text-xs font-bold">{link.label}</div>
												<div class="mt-1.5 truncate font-mono text-[11px]" style="color: var(--th-muted);">{link.url}</div>
												<button type="button" onclick={() => copyUrlSpa(link.key, link.url)} class="th-muted-box mt-3 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold">
													{#if copiedUrlKey === link.key}<Check class="h-3.5 w-3.5 text-emerald-600" />Copied{:else}<Copy class="h-3.5 w-3.5" />Copy URL{/if}
												</button>
											</div>
										{/each}
									</div>

									<div class="th-card rounded-3xl border p-5 sm:p-6">
										<div class="th-muted-box inline-flex rounded-2xl border p-1">
											<button type="button" onclick={() => (inviteSubTab = 'invite')} class="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold {inviteSubTab === 'invite' ? 'th-btn-primary' : 'opacity-70'}"><Link2 class="h-3.5 w-3.5" />New Joinee Seat Invite</button>
											<button type="button" onclick={() => (inviteSubTab = 'ongoing')} class="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold {inviteSubTab === 'ongoing' ? 'th-btn-primary' : 'opacity-70'}"><UserPlus class="h-3.5 w-3.5" />Add Old / Ongoing Member</button>
										</div>

										{#if inviteSubTab === 'invite'}
											<form onsubmit={createInviteSpa} class="mt-5 grid gap-3 md:grid-cols-2">
												<select bind:value={invZoneFilter} class="th-input rounded-xl border px-3 py-2 text-xs font-semibold">
													{#each ZONES as z}<option value={z.id}>{z.label}</option>{/each}
												</select>
												<select bind:value={invSeatId} class="th-input rounded-xl border px-3 py-2 font-mono text-xs font-bold">
													{#each (invZoneFilter === 'all' ? SEATS : SEATS.filter((s) => s.zone === invZoneFilter)) as s}<option value={s.id}>{s.id} · {s.zoneLabel}</option>{/each}
												</select>
												<select bind:value={invShift} class="th-input rounded-xl border px-3 py-2 text-xs font-semibold">
													{#each activeShifts as sh}<option value={sh.id}>{sh.label}</option>{/each}
												</select>
												<div class="flex gap-2">
													<select bind:value={invPlan} class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold">
														{#each PLANS as pl}<option value={pl.id}>{pl.label}</option>{/each}
													</select>
													<input type="date" bind:value={invStartDate} class="th-input rounded-xl border px-3 py-2 text-xs font-semibold" />
												</div>
												<input type="text" bind:value={invName} placeholder="Prospective Student Name (optional)" class="th-input rounded-xl border px-3 py-2 text-xs" />
												<input type="tel" bind:value={invPhone} placeholder="WhatsApp 10-digit mobile (optional)" class="th-input rounded-xl border px-3 py-2 font-mono text-xs" />
												<div class="md:col-span-2 flex justify-end">
													<button type="submit" class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-xs font-bold"><Send class="h-3.5 w-3.5" />Generate Sign-Up Link</button>
												</div>
											</form>

											{#if lastSpaInvite}
												<div class="th-muted-box mt-4 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
													<div class="min-w-0">
														<div class="text-[10px] font-bold uppercase" style="color: var(--th-accent);">Invite Ready · Desk {lastSpaInvite.seatId}</div>
														<div class="truncate font-mono text-xs font-bold">{lastSpaInvite.url}</div>
													</div>
													<div class="flex shrink-0 gap-2">
														<button type="button" onclick={() => copyUrlSpa('last', lastSpaInvite!.url)} class="th-card rounded-xl border px-3 py-2 text-xs font-bold">{copiedUrlKey === 'last' ? 'Copied' : 'Copy'}</button>
														<a href={lastSpaInvite.waUrl} target="_blank" rel="noopener noreferrer" class="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white">Send WhatsApp</a>
													</div>
												</div>
											{/if}

											{#if invites.length > 0}
												<div class="mt-5 overflow-x-auto rounded-2xl border" style="border-color: var(--th-border);">
													<table class="w-full text-left text-xs">
														<thead class="th-muted-box border-b text-[10px] font-bold uppercase" style="border-color: var(--th-border); color: var(--th-muted);">
															<tr><th class="px-4 py-2">Token</th><th class="px-4 py-2">Desk</th><th class="px-4 py-2">Joinee</th><th class="px-4 py-2">Status</th><th class="px-4 py-2 text-right">Action</th></tr>
														</thead>
														<tbody class="divide-y" style="border-color: var(--th-border);">
															{#each invites as inv}
																<tr>
																	<td class="px-4 py-2 font-mono font-bold">{inv.token}</td>
																	<td class="px-4 py-2 font-mono font-bold" style="color: var(--th-accent);">{inv.seat_id}</td>
																	<td class="px-4 py-2">{inv.invitee_name || 'Anyone'}</td>
																	<td class="px-4 py-2 uppercase text-[10px] font-bold">{inv.status}</td>
																	<td class="px-4 py-2 text-right">
																		{#if inv.status === 'pending'}
																			<button type="button" onclick={() => revokeInviteSpa(inv.token)} class="rounded-lg border border-rose-300/60 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-700">Revoke</button>
																		{/if}
																	</td>
																</tr>
															{/each}
														</tbody>
													</table>
												</div>
											{/if}
										{:else}
											<form onsubmit={addOngoingSpa} class="mt-5 grid gap-3 md:grid-cols-2">
												<input type="text" required bind:value={oldName} placeholder="Member Full Name *" class="th-input rounded-xl border px-3 py-2 text-xs" />
												<input type="tel" required bind:value={oldPhone} placeholder="10-digit WhatsApp mobile *" class="th-input rounded-xl border px-3 py-2 font-mono text-xs" />
												<select bind:value={oldSeatId} class="th-input rounded-xl border px-3 py-2 font-mono text-xs font-bold">
													{#each SEATS as s}<option value={s.id}>{s.id} · {s.zoneLabel}</option>{/each}
												</select>
												<div class="flex gap-2">
													<select bind:value={oldShift} onchange={() => (oldAmount = String(calculatePrice(oldShift, oldPlan, resolveShifts(site.ratesJson))))} class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold">
														{#each activeShifts as sh}<option value={sh.id}>{sh.label}</option>{/each}
													</select>
													<select bind:value={oldPlan} onchange={() => { const d = oldPlan === 'daily' ? 1 : oldPlan === 'weekly' ? 7 : 30; oldEndDate = addDaysIso(oldStartDate, d); oldAmount = String(calculatePrice(oldShift, oldPlan, resolveShifts(site.ratesJson))); }} class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold">
														{#each PLANS as pl}<option value={pl.id}>{pl.label}</option>{/each}
													</select>
												</div>
												<label class="block text-[11px] font-bold">Start Date (past allowed)<input type="date" required bind:value={oldStartDate} onchange={() => { const d = oldPlan === 'daily' ? 1 : oldPlan === 'weekly' ? 7 : 30; if (oldStartDate) oldEndDate = addDaysIso(oldStartDate, d); }} class="th-input mt-1 w-full rounded-xl border px-3 py-2 text-xs" /></label>
												<label class="block text-[11px] font-bold">Valid Until<input type="date" required bind:value={oldEndDate} class="th-input mt-1 w-full rounded-xl border px-3 py-2 text-xs" /></label>
												<input type="number" min="0" bind:value={oldAmount} placeholder="Amount Paid ₹" class="th-input rounded-xl border px-3 py-2 font-mono text-xs font-bold" />
												<input type="text" bind:value={oldNotes} placeholder="Notes" class="th-input rounded-xl border px-3 py-2 text-xs" />
												<div class="md:col-span-2 flex justify-end">
													<button type="submit" class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-xs font-bold"><UserPlus class="h-3.5 w-3.5" />Save Ongoing Member</button>
												</div>
											</form>
										{/if}
									</div>
								</div>
							{:else if adminTab === 'bookings'}
								<div class="th-card mb-4 space-y-4 rounded-3xl border p-4">
									<div class="flex flex-wrap gap-2">
										<input type="text" bind:value={scanCode} placeholder="Scan barcode / paste QR JSON / enter SSH-..." class="th-input min-w-[200px] flex-1 rounded-xl border px-3 py-2 font-mono text-xs" />
										<button type="button" onclick={() => checkInBooking()} class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold">Check In</button>
										<input type="search" bind:value={searchBooking} placeholder="Filter name/seat..." class="th-input rounded-xl border px-3 py-2 text-xs" />
									</div>
									<CameraScanner oncode={checkInBooking} />
								</div>
								<div class="th-card overflow-x-auto rounded-3xl border">
									<table class="w-full text-left text-xs">
										<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
											<tr><th class="px-4 py-3">Pass</th><th class="px-4 py-3">Desk</th><th class="px-4 py-3">Member</th><th class="px-4 py-3">Status</th><th class="px-4 py-3 text-right">Actions</th></tr>
										</thead>
										<tbody class="divide-y" style="border-color: var(--th-border);">
											{#each filteredBookings as b}
												<tr>
													<td class="px-4 py-3 font-mono font-bold">{b.booking_code}</td>
													<td class="px-4 py-3 font-mono font-bold" style="color: var(--th-accent);">{b.seat_id}</td>
													<td class="px-4 py-3"><div class="font-bold">{b.member_name}</div><div class="font-mono text-[11px]" style="color: var(--th-muted);">{formatDisplayPhone(b.member_phone)}</div></td>
													<td class="px-4 py-3"><span class="rounded-full bg-black/8 px-2.5 py-0.5 text-[10px] font-bold uppercase">{b.status}</span></td>
													<td class="px-4 py-3 text-right">
														{#if b.status === 'confirmed'}<button type="button" onclick={() => checkInBooking(b.booking_code)} class="mr-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white">Check In</button>{/if}
														{#if b.status !== 'cancelled'}<button type="button" onclick={() => cancelBooking(b.booking_code)} class="rounded-lg px-2.5 py-1 text-[11px] font-bold {confirmingCancelCode === b.booking_code ? 'bg-rose-600 text-white' : 'bg-rose-500/15 text-rose-700'}">{confirmingCancelCode === b.booking_code ? 'Confirm cancel?' : 'Cancel'}</button>{/if}
													</td>
												</tr>
											{/each}
										</tbody>
									</table>
								</div>
							{:else if adminTab === 'members'}
								<div class="space-y-4">
									<div class="th-card flex flex-wrap items-center justify-between gap-3 rounded-3xl border p-4">
										<div class="relative flex-1 min-w-[200px]">
											<Search class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 opacity-50" />
											<input type="search" bind:value={memberQuery} placeholder="Search registered members..." class="th-input w-full rounded-xl border py-2 pr-3 pl-9 text-xs" />
										</div>
										<button type="button" onclick={() => (showAddMember = !showAddMember)} class="th-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
											<UserPlus class="h-3.5 w-3.5" />
											<span>{showAddMember ? 'Close' : 'Register / Sign Up Member'}</span>
										</button>
									</div>

									{#if showAddMember}
										<form onsubmit={createMemberByAdmin} class="th-card grid gap-3 rounded-3xl border p-5 sm:grid-cols-3" transition:slide>
											<input type="text" required bind:value={mName} placeholder="Full Name *" class="th-input rounded-xl border px-3 py-2 text-xs" />
											<input type="tel" required bind:value={mPhone} placeholder="10-digit WhatsApp *" class="th-input rounded-xl border px-3 py-2 font-mono text-xs" />
											<input type="email" bind:value={mEmail} placeholder="Email" class="th-input rounded-xl border px-3 py-2 text-xs" />
											<input type="text" bind:value={mPw} placeholder="Password (optional)" class="th-input rounded-xl border px-3 py-2 text-xs" />
											<input type="text" bind:value={mNotes} placeholder="Locker / Admin notes" class="th-input rounded-xl border px-3 py-2 text-xs sm:col-span-2" />
											<div class="sm:col-span-3 flex justify-end"><button type="submit" class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold">Create Member</button></div>
										</form>
									{/if}

									{#if editingPhone}
										<form onsubmit={saveMemberEdit} class="th-card grid gap-3 rounded-3xl border p-5 sm:grid-cols-3" transition:slide>
											<input type="text" required bind:value={editMName} class="th-input rounded-xl border px-3 py-2 text-xs" />
											<input type="email" bind:value={editMEmail} placeholder="Email" class="th-input rounded-xl border px-3 py-2 text-xs" />
											<input type="text" bind:value={editMNotes} placeholder="Notes" class="th-input rounded-xl border px-3 py-2 text-xs" />
											<div class="sm:col-span-3 flex justify-end gap-2">
												<button type="button" onclick={() => (editingPhone = null)} class="th-muted-box rounded-xl border px-3 py-2 text-xs">Cancel</button>
												<button type="submit" class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold">Save Details</button>
											</div>
										</form>
									{/if}

									<div class="th-card overflow-x-auto rounded-3xl border">
										<table class="w-full text-left text-xs">
											<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
												<tr><th class="px-4 py-3">Member</th><th class="px-4 py-3">Phone &amp; Notes</th><th class="px-4 py-3">Active Desk</th><th class="px-4 py-3">Spend</th><th class="px-4 py-3 text-right">Edit</th></tr>
											</thead>
											<tbody class="divide-y" style="border-color: var(--th-border);">
												{#each membersList as m}
													<tr>
														<td class="px-4 py-3 font-bold">{m.name}</td>
														<td class="px-4 py-3"><div class="font-mono">{formatDisplayPhone(m.phone)}</div>{#if m.notes}<div class="text-[11px] italic" style="color: var(--th-accent);">{m.notes}</div>{/if}</td>
														<td class="px-4 py-3 font-mono">{m.activeSeat ?? '—'}</td>
														<td class="px-4 py-3 font-mono">₹{m.totalSpent} ({m.bookingCount})</td>
														<td class="px-4 py-3 text-right"><button type="button" onclick={() => { editingPhone = m.phone; editMName = m.name; editMEmail = m.email || ''; editMNotes = m.notes || ''; }} class="th-muted-box inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold"><Edit3 class="h-3 w-3" />Edit</button></td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								</div>
							{:else if adminTab === 'logbook'}
								<div class="space-y-4">
									<div class="th-card flex flex-wrap items-center justify-between gap-2 rounded-3xl border p-4">
										<div class="flex flex-wrap gap-2">
											<input type="search" bind:value={logbookQ} placeholder="Search logbook..." class="th-input rounded-xl border px-3 py-2 text-xs" />
											<select bind:value={logbookStatus} class="th-input rounded-xl border px-3 py-2 text-xs font-semibold">
												<option value="all">All</option><option value="confirmed">Confirmed</option><option value="checked_in">Checked In</option><option value="cancelled">Cancelled</option>
											</select>
										</div>
										<button type="button" onclick={downloadLogbookCsv} class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"><Download class="h-3.5 w-3.5" />Export CSV</button>
									</div>
									<div class="th-card overflow-x-auto rounded-3xl border">
										<table class="w-full text-left text-xs">
											<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
												<tr><th class="px-4 py-3">Pass</th><th class="px-4 py-3">Member</th><th class="px-4 py-3">Desk</th><th class="px-4 py-3">Validity</th><th class="px-4 py-3">Checked In</th><th class="px-4 py-3">Status</th></tr>
											</thead>
											<tbody class="divide-y" style="border-color: var(--th-border);">
												{#each logbookEntries as e}
													<tr>
														<td class="px-4 py-3 font-mono font-bold">{e.booking_code}</td>
														<td class="px-4 py-3"><div class="font-bold">{e.member_name}</div><div class="font-mono text-[11px]" style="color: var(--th-muted);">{formatDisplayPhone(e.member_phone)}</div></td>
														<td class="px-4 py-3 font-mono font-bold" style="color: var(--th-accent);">{e.seat_id}</td>
														<td class="px-4 py-3 font-mono text-[11px]">{e.start_date} → {e.end_date} (₹{e.amount_inr})</td>
														<td class="px-4 py-3 font-mono text-[11px]">{e.checked_in_at ?? '—'}</td>
														<td class="px-4 py-3 uppercase text-[10px] font-bold">{e.status}</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								</div>
							{:else if adminTab === 'rates'}
								<form onsubmit={saveRatesFromAdmin} class="th-card space-y-4 rounded-3xl border p-6">
									<div class="flex items-center justify-between">
										<h2 class="font-serif text-xl font-bold">Desk Pass Rates (₹ INR)</h2>
										<button type="button" onclick={() => (rateDraft = buildRateDraft(SHIFTS))} class="th-muted-box inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold"><RotateCcw class="h-3.5 w-3.5" />Reset</button>
									</div>
									<div class="grid gap-3 md:grid-cols-2">
										{#each SHIFTS as s}
											<div class="th-muted-box rounded-2xl border p-4">
												<div class="text-sm font-bold">{s.label}</div>
												<div class="mt-2 grid grid-cols-3 gap-2">
													<label class="block text-[10px] font-bold">Daily <input type="number" min="10" bind:value={rateDraft[s.id].dailyInr} class="th-input mt-1 w-full rounded-lg border px-2 py-1.5 font-mono text-xs" /></label>
													<label class="block text-[10px] font-bold">Weekly <input type="number" min="10" bind:value={rateDraft[s.id].weeklyInr} class="th-input mt-1 w-full rounded-lg border px-2 py-1.5 font-mono text-xs" /></label>
													<label class="block text-[10px] font-bold">Monthly <input type="number" min="10" bind:value={rateDraft[s.id].monthlyInr} class="th-input mt-1 w-full rounded-lg border px-2 py-1.5 font-mono text-xs" /></label>
												</div>
											</div>
										{/each}
									</div>
									<button type="submit" class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold"><Save class="h-4 w-4" />Save Live Rates</button>
								</form>
							{:else if adminTab === 'website'}
								<div class="space-y-5">
									<div class="th-card rounded-3xl border p-6">
										<h2 class="font-serif text-xl font-bold">Color Profile Theme</h2>
										<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
											{#each THEME_PROFILES as tp}
												{@const active = site.colorProfile === tp.id}
												<button type="button" onclick={() => persistSite({ ...site, colorProfile: tp.id })} class="th-muted-box rounded-2xl border p-4 text-left {active ? 'ring-2' : ''}" style={active ? 'border-color: var(--th-accent); --tw-ring-color: var(--th-accent);' : ''}>
													<div class="flex items-center justify-between">
														<div class="flex gap-1.5">{#each tp.swatches as sw}<span class="h-5 w-5 rounded-full border border-black/15" style="background-color: {sw};"></span>{/each}</div>
														{#if active}<Check class="h-4 w-4" style="color: var(--th-accent);" />{/if}
													</div>
													<div class="mt-2 text-sm font-bold">{tp.label}</div>
													<div class="mt-0.5 text-[11px]" style="color: var(--th-muted);">{tp.description}</div>
												</button>
											{/each}
										</div>
									</div>

									<div class="th-card space-y-4 rounded-3xl border p-6">
										<div class="flex items-center gap-2"><Globe class="h-5 w-5" style="color: var(--th-accent);" /><h2 class="font-serif text-xl font-bold">Website Controls</h2></div>
										<div class="grid gap-3 sm:grid-cols-2">
											<label class="block text-xs font-bold">Hall Name <input type="text" bind:value={site.hallName} class="th-input mt-1 w-full rounded-xl border px-3 py-2 text-xs" /></label>
											<label class="block text-xs font-bold">Tagline <input type="text" bind:value={site.hallTagline} class="th-input mt-1 w-full rounded-xl border px-3 py-2 text-xs" /></label>
											<label class="block text-xs font-bold sm:col-span-2">Footer Address <input type="text" bind:value={site.hallAddress} class="th-input mt-1 w-full rounded-xl border px-3 py-2 text-xs" /></label>
											<label class="th-muted-box flex items-center justify-between rounded-xl border p-3 text-xs font-bold"><span>Show Announcement Banner</span><input type="checkbox" bind:checked={site.bannerEnabled} class="h-4 w-4" /></label>
											<label class="th-muted-box flex items-center justify-between rounded-xl border p-3 text-xs font-bold"><span>Pause Online Bookings</span><input type="checkbox" bind:checked={site.bookingsPaused} class="h-4 w-4" /></label>
											<input type="text" bind:value={site.bannerText} placeholder="Announcement banner text..." class="th-input rounded-xl border px-3 py-2 text-xs sm:col-span-2" />
										</div>
										<button type="button" onclick={() => { persistSite({ ...site }); showToast('Website controls saved.'); }} class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold"><Save class="h-4 w-4" />Save Controls</button>
									</div>
								</div>
							{:else if adminTab === 'alerts'}
								<div class="space-y-4">
									<div class="th-card flex flex-wrap items-center justify-between gap-3 rounded-3xl border p-5">
										<div><h2 class="font-serif text-xl font-bold">Pass Time Expiry Alerts</h2><p class="text-xs" style="color: var(--th-muted);">Dispatch WhatsApp &amp; SMS reminders for passes ending soon.</p></div>
										<button type="button" onclick={runExpiryAlertsNow} class="th-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"><Send class="h-4 w-4" />Run Expiry Alerts Now</button>
									</div>
									<div class="th-card overflow-x-auto rounded-3xl border">
										<table class="w-full text-left text-xs">
											<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);"><tr><th class="px-4 py-3">Pass</th><th class="px-4 py-3">Desk</th><th class="px-4 py-3">Member</th><th class="px-4 py-3">End Date</th><th class="px-4 py-3">Alert</th></tr></thead>
											<tbody class="divide-y" style="border-color: var(--th-border);">
												{#each expiringBookings as b}
													<tr><td class="px-4 py-3 font-mono font-bold">{b.booking_code}</td><td class="px-4 py-3 font-mono" style="color: var(--th-accent);">{b.seat_id}</td><td class="px-4 py-3">{b.member_name}</td><td class="px-4 py-3 font-mono">{b.end_date}</td><td class="px-4 py-3 font-mono text-[11px]">{b.expiry_alert_sent_at ? `Sent (${b.expiry_alert_sent_at})` : 'Pending'}</td></tr>
												{:else}
													<tr><td colspan="5" class="px-4 py-6 text-center text-xs" style="color: var(--th-muted);">No passes expiring soon.</td></tr>
												{/each}
											</tbody>
										</table>
									</div>
								</div>
							{:else}
								<div class="th-card space-y-2 rounded-3xl border p-4 text-xs">
									{#each logs as log}
										<div class="flex justify-between border-b pb-2" style="border-color: var(--th-border);">
											<div><strong class="uppercase">{log.channel}</strong> → <span class="font-mono">{log.recipient}</span> · {log.summary}</div>
											<span class="font-mono opacity-60">{log.time}</span>
										</div>
									{:else}
										<p style="color: var(--th-muted);">No alerts sent yet.</p>
									{/each}
								</div>
							{/if}
								</div>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/key}
	</main>

	<footer class="th-card border-t py-6 text-xs" style="color: var(--th-muted);">
		<div class="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-3 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
			<div><strong style="color: var(--th-ink);">{site.hallName}</strong> · {site.hallAddress}</div>
			<div class="flex gap-4 font-medium">
				<button type="button" onclick={() => go('home')} class="hover:underline">Home</button>
				{#if hasAdmin}
					<button type="button" onclick={() => go('book')} class="hover:underline">Book a Seat</button>
					<button type="button" onclick={() => go('user')} class="hover:underline">Sign Up / Login</button>
				{/if}
				<button type="button" onclick={() => go('admin')} class="opacity-60 hover:opacity-100 hover:underline">Owner</button>
			</div>
		</div>
	</footer>
</div>

{#if confirmedBooking}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
		<div transition:scale={{ start: 0.96, duration: 200 }} class="th-card w-full max-w-xl rounded-3xl border p-6 shadow-2xl">
			<div class="flex items-start justify-between">
				<div class="flex items-center gap-3">
					<CheckCircle2 class="h-8 w-8 text-emerald-600" />
					<div>
						<h3 class="font-serif text-xl font-bold">Desk {confirmedBooking.seat_id} Reserved!</h3>
						<div class="mt-0.5 flex items-center gap-2 font-mono text-xs" style="color: var(--th-muted);">
							<span>Pass: {confirmedBooking.booking_code}</span>
							<button type="button" onclick={() => copyPassCode(confirmedBooking!.booking_code)} class="th-muted-box inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold">
								{#if copiedCode}<Check class="h-3 w-3 text-emerald-600" />Copied{:else}<Copy class="h-3 w-3" />Copy{/if}
							</button>
						</div>
					</div>
				</div>
				<button type="button" onclick={() => (confirmedBooking = null)} class="th-muted-box rounded-xl border px-3 py-1 text-xs font-bold">Close</button>
			</div>

			<div class="th-muted-box mt-4 flex items-center gap-4 rounded-2xl border p-4">
				{#if confirmedQrUrl}<img src={confirmedQrUrl} alt="Entry Pass QR" class="h-28 w-28 rounded-xl bg-white p-1" />{/if}
				<div class="space-y-1 text-xs">
					<div class="font-bold">{confirmedBooking.member_name}</div>
					<div class="font-mono" style="color: var(--th-muted);">{formatDisplayPhone(confirmedBooking.member_phone)}</div>
					<div>{confirmedBooking.zone_label}</div>
					<div class="font-mono font-bold text-emerald-600">{confirmedBooking.start_date} → {confirmedBooking.end_date}</div>
				</div>
			</div>

			<div class="th-muted-box mt-4 rounded-2xl border p-3.5 text-[11px]" style="color: var(--th-muted);">
				<div class="flex items-center justify-between">
					<span class="font-mono font-bold uppercase" style="color: var(--th-accent);">Where to Scan Your Pass</span>
					<button type="button" onclick={() => { scanCode = confirmedBooking!.booking_code; confirmedBooking = null; adminTab = 'bookings'; go('admin'); }} class="font-bold underline" style="color: var(--th-ink);">Open Reception Scanner →</button>
				</div>
				<p class="mt-1">Show this QR/Pass ID at Reception (Admin Console → Check-In) to scan via phone camera and trigger WhatsApp &amp; SMS confirmation.</p>
			</div>

			<div class="mt-4 flex flex-wrap gap-2">
				<a href={waLink(confirmedBooking)} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white">
					<ExternalLink class="h-4 w-4" />
					<span>Send Pass on WhatsApp</span>
				</a>
				<a href={`sms:${confirmedBooking.member_phone}?body=${encodeURIComponent(`${site.hallName}: Desk ${confirmedBooking.seat_id} confirmed. Pass ${confirmedBooking.booking_code}`)}`} class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold">
					<Smartphone class="h-4 w-4" style="color: var(--th-accent);" />
					<span>Send SMS Alert</span>
				</a>
			</div>
		</div>
	</div>
{/if}
