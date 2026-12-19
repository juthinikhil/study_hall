<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { fly, scale, slide } from 'svelte/transition';
	import CameraScanner from '../src/lib/components/CameraScanner.svelte';
	import FloorPlan, { type SeatLive } from '../src/lib/components/FloorPlan.svelte';
	import LocalAiGuide from '../src/lib/components/LocalAiGuide.svelte';
	import AdminPasswordReset from '../src/lib/components/admin/AdminPasswordReset.svelte';
	import ExpiryPanel from '../src/lib/components/admin/ExpiryPanel.svelte';
	import InvitesPanel from '../src/lib/components/admin/InvitesPanel.svelte';
	import LogbookPanel from '../src/lib/components/admin/LogbookPanel.svelte';
	import MembersPanel from '../src/lib/components/admin/MembersPanel.svelte';
	import OpsPanel from '../src/lib/components/admin/OpsPanel.svelte';
	import RatesPanel from '../src/lib/components/admin/RatesPanel.svelte';
	import WebsitePanel from '../src/lib/components/admin/WebsitePanel.svelte';
	import {
		PLANS,
		SEATS,
		SHIFTS,
		ZONES,
		addDaysIso,
		calculatePrice,
		formatDisplayPhone,
		type PlanType,
		type ShiftId,
		type ShiftOption
	} from '../src/lib/data/floorplan';
	import { DEFAULT_THEME, THEME_PROFILES, type ThemeId, type ThemeProfile } from '../src/lib/data/themes';
	import { extractBookingCode } from '../src/lib/scanner/parse';
	import { validateName, validatePassword, validatePhone, validateStartDate } from '../src/lib/validation';
	import { apiUrl, getApiBase, getAuthToken, setApiBase, setAuthToken } from './api';
	import {
		AlertCircle,
		ArrowRight,
		ArrowRightLeft,
		BellRing,
		BookOpen,
		BookOpenCheck,
		Check,
		CheckCircle2,
		Clock,
		Copy,
		Database,
		Download,
		ExternalLink,
		IndianRupee,
		LayoutGrid,
		Link2,
		Lock,
		LogOut,
		Megaphone,
		Menu,
		MessageSquare,
		Palette,
		PauseCircle,
		PhoneCall,
		QrCode,
		RefreshCw,
		ScanBarcode,
		Send,
		Server,
		Settings,
		ShieldCheck,
		Smartphone,
		Sparkles,
		Ticket,
		Trash2,
		Unlink,
		UserCheck,
		UserPlus,
		Users,
		X
	} from '@lucide/svelte';

	type RouteTab = 'home' | 'book' | 'user' | 'admin';
	type AdminTab =
		| 'invites'
		| 'wiring'
		| 'bookings'
		| 'members'
		| 'logbook'
		| 'broadcast'
		| 'rates'
		| 'website'
		| 'alerts'
		| 'system'
		| 'logs';

	interface AuthUser {
		id: number;
		name: string;
		phone: string;
		email: string;
		role: 'member' | 'admin';
		whatsapp_verified?: number;
	}

	function todayIso(): string {
		return new Date().toISOString().slice(0, 10);
	}

	// Global Live Server State
	let apiBase = $state(getApiBase());
	let apiBaseDraft = $state(getApiBase());
	let serverOnline = $state<'checking' | 'online' | 'offline'>('checking');
	let serverError = $state('');
	let mobileMenuOpen = $state(false);
	let route = $state<RouteTab>('home');

	// Public Config from GET /api/auth
	let hasAdmin = $state(true);
	let user = $state<AuthUser | null>(null);
	let hallName = $state('Study Hall Booking');
	let hallTagline = $state('Quiet Focus · 135 Study Desks · Barcode Entry');
	let hallAddress = $state('Main Road · 33\'-9" × 50\'-6" (135 Seats)');
	let activeTheme = $state<ThemeId>(DEFAULT_THEME);
	let banner = $state({ enabled: false, text: '' });
	let bookingsPaused = $state(false);
	let shifts = $state<ShiftOption[]>(SHIFTS);
	let themeProfiles = $state<ThemeProfile[]>(THEME_PROFILES);

	// Invite Token from ?invite=
	let invite = $state<any>(null);

	// Initial Admin Setup (only when !hasAdmin)
	let setupHallName = $state('Swaroop Study Hall');
	let setupHallTagline = $state('Quiet Focus · 135 Study Desks · Barcode Entry');
	let setupHallAddress = $state('Main Road · 135 Dedicated Desks');
	let setupTheme = $state<ThemeId>(DEFAULT_THEME);
	let setupName = $state('Hall Owner');
	let setupPhone = $state('');
	let setupPassword = $state('');
	let setupConfirm = $state('');
	let setupLoading = $state(false);
	let setupError = $state('');

	// Member Sign Up / Login State
	let authMode = $state<'signup' | 'login'>('signup');
	let uName = $state('');
	let uPhone = $state('');
	let uEmail = $state('');
	let uPassword = $state('');
	let uConfirm = $state('');
	let uLoading = $state(false);
	let uError = $state('');
	let uSuccess = $state('');
	let claimedBooking = $state<any>(null);
	let myBookings = $state<any[]>([]);
	let renewingCode = $state('');
	let renewToast = $state<Record<string, { ok: boolean; msg: string }>>({});

	// Live Booking Map State (#book)
	let selectedDate = $state(todayIso());
	let selectedShift = $state<ShiftId>('fullday');
	let selectedPlan = $state<PlanType>('monthly');
	let seats = $state<SeatLive[]>(SEATS.map((s) => ({ ...s, state: 'available', bookedShifts: [] })));
	let availableCount = $state(SEATS.length);
	let loadingSeats = $state(false);
	let selectedSeat = $state<SeatLive | null>(null);
	let memberName = $state('');
	let memberPhone = $state('');
	let paymentMode = $state<'upi' | 'cash' | 'online'>('upi');
	let submittingBooking = $state(false);
	let bookingError = $state('');
	let confirmedResult = $state<any>(null);
	let copiedCode = $state(false);

	// Waitlist (#book)
	let wlZone = $state('all');
	let wlSeatId = $state('');
	let wlShift = $state<ShiftId>('fullday');
	let wlPlan = $state<PlanType>('monthly');
	let wlStartDate = $state(todayIso());
	let wlBusy = $state(false);
	let wlMsg = $state('');
	let wlError = $state('');
	let myWaitlist = $state<any[]>([]);

	// Admin Auth State (#admin when signed out)
	let adminAuthTab = $state<'login' | 'forgot' | 'resignup'>('login');
	let loginPhone = $state('');
	let loginPassword = $state('');
	let resignupCurrentPhone = $state('');
	let resignupCurrentPassword = $state('');
	let resignupName = $state('Study Hall Booking Admin');
	let resignupPhone = $state('');
	let resignupPassword = $state('');
	let resignupConfirm = $state('');
	let adminAuthLoading = $state(false);
	let adminAuthError = $state('');

	// Admin Dashboard State
	let activeTab = $state<AdminTab>('wiring');
	let loadingDashboard = $state(false);
	let settings = $state<Record<string, string>>({});
	let expiringBookings = $state<any[]>([]);
	let waStatus = $state<{
		state: string;
		qrDataUrl: string | null;
		pairingCode: string | null;
		connectedPhone: string | null;
		connectedName: string | null;
		lastError: string | null;
	}>({
		state: 'disconnected',
		qrDataUrl: null,
		pairingCode: null,
		connectedPhone: null,
		connectedName: null,
		lastError: null
	});
	let bookings = $state<any[]>([]);
	let logs = $state<any[]>([]);
	let stats = $state({
		totalSeats: 135,
		occupiedToday: 0,
		availableToday: 135,
		totalRevenueInr: 0,
		pendingDuesInr: 0,
		pendingDuesCount: 0,
		waitlistCount: 0,
		expiringSoonCount: 0,
		totalMembersCount: 0
	});
	let waPairPhone = $state('');
	let testPhone = $state('');
	let scanCode = $state('');
	let searchBooking = $state('');
	let bookingFilter = $state<'all' | 'dues'>('all');
	let actionToast = $state('');
	let actionError = $state('');
	let saving = $state(false);
	let checkingIn = $state(false);
	let sendingExpiry = $state(false);
	let confirmingCancelCode = $state<string | null>(null);
	let cancellingCode = $state<string | null>(null);
	let transferTarget = $state<{ code: string; oldSeat: string; newSeat: string } | null>(null);
	let renewTarget = $state<{ code: string; planType: PlanType } | null>(null);
	let paymentEdit = $state<{ code: string; status: string; mode: string; receipt: string } | null>(null);

	let pollTimer: ReturnType<typeof setInterval> | null = null;
	let seatTimer: ReturnType<typeof setInterval> | null = null;

	let isAdmin = $derived(user?.role === 'admin');
	let computedPrice = $derived(calculatePrice(selectedShift, selectedPlan, shifts));
	let computedDays = $derived(selectedPlan === 'daily' ? 1 : selectedPlan === 'weekly' ? 7 : 30);
	let computedEndDate = $derived(addDaysIso(selectedDate, computedDays));
	let occupancyPct = $derived(stats.totalSeats ? Math.round((stats.occupiedToday / stats.totalSeats) * 100) : 0);
	let selectedSetupTheme = $derived(themeProfiles.find((t) => t.id === setupTheme) ?? themeProfiles[0]);

	let filteredBookings = $derived(
		bookings.filter((b) => {
			if (bookingFilter === 'dues') {
				if (b.status === 'cancelled' || !['pending', 'partial'].includes(b.payment_status)) return false;
			}
			if (!searchBooking.trim()) return true;
			return `${b.booking_code} ${b.member_name} ${b.member_phone} ${b.seat_id}`
				.toLowerCase()
				.includes(searchBooking.trim().toLowerCase());
		})
	);

	function showToast(msg: string) {
		actionToast = msg;
		actionError = '';
		setTimeout(() => {
			if (actionToast === msg) actionToast = '';
		}, 4500);
	}

	function go(tab: RouteTab) {
		route = tab;
		mobileMenuOpen = false;
		if (window.location.hash !== `#${tab}`) {
			window.location.hash = `#${tab}`;
		}
		if (tab === 'book' && user) {
			refreshAvailability();
			loadMyWaitlist();
		}
		if (tab === 'admin' && isAdmin) {
			loadDashboard();
		}
		if ((tab === 'home' || tab === 'user') && user && user.role !== 'admin') {
			loadMyBookings();
		}
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	function syncHash() {
		const h = window.location.hash.replace('#', '').toLowerCase();
		if (h === 'book' || h === 'user' || h === 'admin' || h === 'home') {
			route = h as RouteTab;
		} else {
			route = 'home';
		}
	}

	async function bootstrapLiveServer() {
		serverOnline = 'checking';
		serverError = '';
		try {
			const res = await fetch('/api/auth');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const cfg = await res.json();
			hasAdmin = Boolean(cfg.hasAdmin);
			user = cfg.user ?? null;
			if (cfg.hallName) hallName = cfg.hallName;
			if (cfg.hallTagline) hallTagline = cfg.hallTagline;
			if (cfg.hallAddress) hallAddress = cfg.hallAddress;
			if (cfg.theme) activeTheme = cfg.theme;
			if (cfg.banner) banner = cfg.banner;
			bookingsPaused = Boolean(cfg.bookingsPaused);
			if (cfg.shifts?.length) shifts = cfg.shifts;
			if (cfg.themeProfiles?.length) themeProfiles = cfg.themeProfiles;
			serverOnline = 'online';

			if (user) {
				if (!memberName) memberName = user.name;
				if (!memberPhone) memberPhone = user.phone;
				if (user.role === 'admin') {
					await loadDashboard();
				} else {
					await loadMyBookings();
				}
			}

			// Refresh seats for live preview
			await refreshAvailability();

			// Check URL invite token
			const invToken = new URLSearchParams(window.location.search).get('invite')?.trim().toUpperCase();
			if (invToken) {
				const ir = await fetch(`/api/admin/invites?token=${encodeURIComponent(invToken)}`);
				if (ir.ok) {
					const ip = await ir.json();
					if (ip.invite?.status === 'pending') {
						invite = ip.invite;
						if (ip.invite.invitee_name && !uName) uName = ip.invite.invitee_name;
					}
				}
			}

			// Route signed-in admin visiting root straight to admin console
			if (hasAdmin && user?.role === 'admin' && !invToken && (!window.location.hash || window.location.hash === '#home')) {
				go('admin');
			}
		} catch (err: any) {
			serverOnline = 'offline';
			serverError = `Could not reach live server at ${getApiBase()}. Check your connection or update Server URL below.`;
		}
	}

	async function saveServerUrl() {
		apiBase = setApiBase(apiBaseDraft);
		setAuthToken(null);
		user = null;
		await bootstrapLiveServer();
	}

	async function loadMyBookings() {
		if (!user) return;
		const res = await fetch('/api/bookings');
		if (res.ok) {
			const payload = await res.json();
			myBookings = payload.bookings ?? [];
		}
	}

	async function loadMyWaitlist() {
		if (!user) return;
		const res = await fetch('/api/waitlist');
		if (res.ok) {
			const payload = await res.json();
			myWaitlist = payload.entries ?? [];
		}
	}

	async function refreshAvailability() {
		if (!validateStartDate(selectedDate).ok) return;
		loadingSeats = true;
		try {
			const res = await fetch(
				`/api/seats?date=${encodeURIComponent(selectedDate)}&shift=${encodeURIComponent(selectedShift)}`
			);
			if (res.ok) {
				const payload = await res.json();
				seats = payload.seats;
				availableCount = payload.availableCount;
				if (selectedSeat) {
					const updated = seats.find((s) => s.id === selectedSeat?.id);
					selectedSeat = updated && updated.state !== 'occupied' ? updated : null;
				}
			}
		} finally {
			loadingSeats = false;
		}
	}

	async function loadDashboard() {
		if (!isAdmin) return;
		loadingDashboard = true;
		try {
			const res = await fetch('/api/admin');
			if (res.ok) {
				const payload = await res.json();
				settings = payload.settings ?? {};
				waStatus = payload.waStatus ?? waStatus;
				bookings = payload.bookings ?? [];
				logs = payload.logs ?? [];
				stats = { ...stats, ...(payload.stats ?? {}) };
				if (payload.shifts?.length) shifts = payload.shifts;
				if (payload.themeProfiles?.length) themeProfiles = payload.themeProfiles;
				expiringBookings = payload.expiringBookings ?? [];
				if (!waPairPhone) waPairPhone = settings.admin_phone || '';
				if (!testPhone) testPhone = settings.admin_phone || '';
			}
		} finally {
			loadingDashboard = false;
		}
	}

	async function pollWaStatus() {
		if (!isAdmin) return;
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'wa_status' })
		});
		if (res.ok) {
			const payload = await res.json();
			waStatus = payload.waStatus;
		}
	}

	async function handleLogout() {
		await fetch('/api/auth', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'logout' })
		}).catch(() => {});
		setAuthToken(null);
		user = null;
		myBookings = [];
		myWaitlist = [];
		claimedBooking = null;
		go('home');
	}

	// Auth Handlers
	async function handleInitialAdminSetup(e: SubmitEvent) {
		e.preventDefault();
		setupError = '';
		const nCheck = validateName(setupName);
		if (!nCheck.ok) { setupError = nCheck.error || 'Invalid admin name.'; return; }
		const pCheck = validatePhone(setupPhone);
		if (!pCheck.ok) { setupError = pCheck.error || 'Invalid phone number.'; return; }
		if (!validatePassword(setupPassword).ok) { setupError = validatePassword(setupPassword).error || 'Weak password.'; return; }
		if (setupPassword !== setupConfirm) { setupError = 'Passwords do not match.'; return; }
		setupLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'setup_admin',
					name: nCheck.cleaned,
					phone: pCheck.normalized,
					password: setupPassword,
					hallName: setupHallName.trim(),
					hallTagline: setupHallTagline.trim(),
					hallAddress: setupHallAddress.trim(),
					colorProfile: setupTheme,
					startWaPairing: false
				})
			});
			const payload = await res.json();
			if (!res.ok) { setupError = payload.error || 'Setup failed.'; return; }
			if (payload.token) setAuthToken(payload.token);
			await bootstrapLiveServer();
			activeTab = 'wiring';
			go('admin');
		} finally {
			setupLoading = false;
		}
	}

	async function handleUserAuth(e: SubmitEvent) {
		e.preventDefault();
		uError = '';
		uSuccess = '';
		const pCheck = validatePhone(uPhone);
		if (!pCheck.ok) { uError = pCheck.error || 'Invalid mobile number.'; return; }
		if (authMode === 'signup') {
			const nCheck = validateName(uName);
			if (!nCheck.ok) { uError = nCheck.error || 'Invalid name.'; return; }
			if (!validatePassword(uPassword).ok) { uError = validatePassword(uPassword).error || 'Weak password.'; return; }
			if (uPassword !== uConfirm) { uError = 'Passwords do not match.'; return; }
		}
		uLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: authMode,
					name: uName.trim(),
					phone: pCheck.normalized,
					email: uEmail.trim(),
					password: uPassword,
					inviteToken: invite?.token || ''
				})
			});
			const payload = await res.json();
			if (!res.ok) { uError = payload.error || 'Authentication failed.'; return; }
			if (payload.token) setAuthToken(payload.token);
			user = payload.user;
			memberName = user?.name || '';
			memberPhone = user?.phone || '';
			if (payload.booking) {
				claimedBooking = payload.booking;
				invite = null;
				uSuccess = `Desk ${payload.booking.seat_id} confirmed!`;
			} else if (payload.inviteError) {
				uError = `Signed in, but invite could not be claimed: ${payload.inviteError}`;
			} else if (payload.user?.role === 'admin') {
				activeTab = 'wiring';
				go('admin');
				await loadDashboard();
			} else {
				uSuccess = authMode === 'signup' ? 'Account created!' : 'Signed in!';
				await loadMyBookings();
				go('book');
			}
		} finally {
			uLoading = false;
		}
	}

	async function handleAdminLogin(e: SubmitEvent) {
		e.preventDefault();
		adminAuthError = '';
		const pCheck = validatePhone(loginPhone);
		if (!pCheck.ok) { adminAuthError = pCheck.error || 'Invalid phone number.'; return; }
		adminAuthLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'login', phone: pCheck.normalized, password: loginPassword })
			});
			const payload = await res.json();
			if (!res.ok) { adminAuthError = payload.error || 'Login failed.'; return; }
			if (payload.user?.role !== 'admin') {
				adminAuthError = 'This is a member account, not the hall admin.';
				return;
			}
			if (payload.token) setAuthToken(payload.token);
			user = payload.user;
			activeTab = 'wiring';
			await loadDashboard();
		} finally {
			adminAuthLoading = false;
		}
	}

	async function handleResignupAdmin(e: SubmitEvent) {
		e.preventDefault();
		adminAuthError = '';
		const nCheck = validateName(resignupName);
		const pCheck = validatePhone(resignupPhone);
		if (!nCheck.ok || !pCheck.ok || !validatePassword(resignupPassword).ok || resignupPassword !== resignupConfirm) {
			adminAuthError = nCheck.error || pCheck.error || validatePassword(resignupPassword).error || 'Passwords do not match.';
			return;
		}
		adminAuthLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'resignup_admin',
					currentPhone: resignupCurrentPhone,
					currentPassword: resignupCurrentPassword,
					name: nCheck.cleaned,
					phone: pCheck.normalized,
					password: resignupPassword
				})
			});
			const payload = await res.json();
			if (!res.ok) { adminAuthError = payload.error || 'Admin re-signup failed.'; return; }
			if (payload.token) setAuthToken(payload.token);
			user = payload.user;
			activeTab = 'wiring';
			await loadDashboard();
		} finally {
			adminAuthLoading = false;
		}
	}

	// Booking & Waitlist
	async function submitBooking(e: SubmitEvent) {
		e.preventDefault();
		bookingError = '';
		if (!selectedSeat) { bookingError = 'Please select an available desk on the map.'; return; }
		const dCheck = validateStartDate(selectedDate);
		if (!dCheck.ok) { bookingError = dCheck.error || 'Invalid date.'; return; }
		const nCheck = validateName(memberName);
		if (!nCheck.ok) { bookingError = nCheck.error || 'Invalid name.'; return; }
		const pCheck = validatePhone(memberPhone);
		if (!pCheck.ok) { bookingError = pCheck.error || 'Invalid phone.'; return; }
		submittingBooking = true;
		try {
			const res = await fetch('/api/bookings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					seatId: selectedSeat.id,
					shift: selectedShift,
					planType: selectedPlan,
					startDate: selectedDate,
					memberName: nCheck.cleaned,
					memberPhone: pCheck.normalized,
					paymentMode
				})
			});
			const payload = await res.json();
			if (!res.ok) { bookingError = payload.error || 'Booking failed.'; return; }
			confirmedResult = payload;
			selectedSeat = null;
			await refreshAvailability();
			await loadMyBookings();
		} finally {
			submittingBooking = false;
		}
	}

	async function renewMemberBooking(code: string, planType: PlanType) {
		renewingCode = `${code}:${planType}`;
		try {
			const res = await fetch('/api/bookings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'renew', bookingCode: code, planType })
			});
			const payload = await res.json();
			if (!res.ok) {
				renewToast = { ...renewToast, [code]: { ok: false, msg: payload.error || 'Renewal failed.' } };
				return;
			}
			myBookings = myBookings.map((b) => (b.booking_code === code ? payload.booking : b));
			renewToast = {
				...renewToast,
				[code]: { ok: true, msg: `Renewed until ${payload.booking.end_date}!` }
			};
		} finally {
			renewingCode = '';
		}
	}

	async function joinWaitlist(e: SubmitEvent) {
		e.preventDefault();
		wlMsg = '';
		wlError = '';
		wlBusy = true;
		try {
			const res = await fetch('/api/waitlist', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'join',
					zone: wlZone,
					seatId: wlSeatId.trim().toUpperCase(),
					shift: wlShift,
					planType: wlPlan,
					startDate: wlStartDate
				})
			});
			const payload = await res.json();
			if (!res.ok) { wlError = payload.error || 'Could not join waitlist.'; return; }
			wlMsg = 'Added to waitlist! We will alert you when a desk opens.';
			wlSeatId = '';
			await loadMyWaitlist();
		} finally {
			wlBusy = false;
		}
	}

	async function cancelWaitlist(id: number) {
		await fetch('/api/waitlist', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'cancel', id })
		});
		await loadMyWaitlist();
	}

	// Admin Actions (WhatsApp Wiring + Operations)
	async function saveAllSettings() {
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'save_settings', settings })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Failed saving settings.'; return; }
			settings = payload.settings;
			if (payload.shifts) shifts = payload.shifts;
			hallName = settings.hall_name || hallName;
			hallTagline = settings.hall_tagline || hallTagline;
			hallAddress = settings.hall_address || hallAddress;
			if (settings.color_profile) activeTheme = settings.color_profile as ThemeId;
			banner = { enabled: settings.banner_enabled === 'true', text: settings.banner_text || '' };
			bookingsPaused = settings.bookings_paused === 'true';
			showToast('Settings & theme applied live!');
		} finally {
			saving = false;
		}
	}

	async function saveRates(ratesJson: string) {
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'save_settings', settings: { rates_json: ratesJson } })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Failed updating rates.'; return; }
			settings = payload.settings;
			if (payload.shifts) shifts = payload.shifts;
			showToast('Live rates updated across all pages!');
		} finally {
			saving = false;
		}
	}

	async function requestPairingCode() {
		const pCheck = validatePhone(waPairPhone, settings.default_country_code || '91');
		if (!pCheck.ok) { actionError = pCheck.error || 'Enter a valid WhatsApp phone.'; return; }
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_pair_phone', phone: pCheck.normalized })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Could not start pairing.'; return; }
			waStatus = payload.waStatus;
			settings.admin_phone = payload.adminPhone;
			showToast('Pairing code requested! Enter it in WhatsApp → Linked Devices.');
		} finally {
			saving = false;
		}
	}

	async function requestQrCode() {
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_qr' })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Could not generate QR.'; return; }
			waStatus = payload.waStatus;
			showToast('QR Code ready — scan with WhatsApp Linked Devices.');
		} finally {
			saving = false;
		}
	}

	async function disconnectWa() {
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_disconnect' })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Disconnect failed.'; return; }
			waStatus = payload.waStatus;
			showToast('WhatsApp device unlinked.');
		} finally {
			saving = false;
		}
	}

	async function sendTestAlert() {
		const rawPhone = testPhone || settings.admin_phone;
		const pCheck = validatePhone(rawPhone, settings.default_country_code || '91');
		if (!pCheck.ok) { actionError = `Test Recipient: ${pCheck.error}`; return; }
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'test_alert', phone: pCheck.normalized })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Test alert failed.'; return; }
			showToast(`Test Pass ${payload.testCode} dispatched!`);
			await loadDashboard();
		} finally {
			saving = false;
		}
	}

	async function handleCheckin(codeToUse?: string) {
		if (checkingIn) return;
		const code = extractBookingCode(codeToUse ?? scanCode);
		if (!code) return;
		scanCode = code;
		checkingIn = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'checkin', bookingCode: code })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Check-in failed.'; return; }
			scanCode = '';
			showToast(`Checked in Desk ${payload.booking.seat_id} (${payload.booking.member_name})!`);
			await loadDashboard();
		} finally {
			checkingIn = false;
		}
	}

	async function resendPass(code: string) {
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'resend_pass', bookingCode: code })
		});
		if (!res.ok) { actionError = `Failed resending ${code}.`; return; }
		showToast(`Re-sent WhatsApp Barcode Pass & SMS for ${code}`);
		await loadDashboard();
	}

	async function cancelBooking(code: string) {
		if (cancellingCode) return;
		if (confirmingCancelCode !== code) { confirmingCancelCode = code; return; }
		confirmingCancelCode = null;
		cancellingCode = code;
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'cancel_booking', bookingCode: code })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Cancellation failed.'; return; }
			showToast(`Cancelled ${code}. Desk freed.`);
			await loadDashboard();
		} finally {
			cancellingCode = null;
		}
	}

	async function quickTogglePayment(b: any) {
		const nextStatus = b.payment_status === 'paid' ? 'pending' : 'paid';
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'update_payment',
				bookingCode: b.booking_code,
				paymentStatus: nextStatus,
				paymentMode: b.payment_mode || 'cash',
				receiptNo: b.receipt_no || ''
			})
		});
		if (!res.ok) { actionError = 'Could not update payment.'; return; }
		showToast(`Marked ${b.booking_code} as ${nextStatus.toUpperCase()}.`);
		await loadDashboard();
	}

	async function savePaymentEdit() {
		if (!paymentEdit) return;
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'update_payment',
				bookingCode: paymentEdit.code,
				paymentStatus: paymentEdit.status,
				paymentMode: paymentEdit.mode,
				receiptNo: paymentEdit.receipt
			})
		});
		const payload = await res.json();
		if (!res.ok) { actionError = payload.error || 'Payment update failed.'; return; }
		showToast(`Updated payment for ${paymentEdit.code}.`);
		paymentEdit = null;
		await loadDashboard();
	}

	async function confirmTransfer() {
		if (!transferTarget) return;
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'transfer_seat',
				bookingCode: transferTarget.code,
				newSeatId: transferTarget.newSeat
			})
		});
		const payload = await res.json();
		if (!res.ok) { actionError = payload.error || 'Transfer failed.'; return; }
		showToast(`Transferred ${transferTarget.code} from ${transferTarget.oldSeat} to ${transferTarget.newSeat}!`);
		transferTarget = null;
		await loadDashboard();
	}

	async function confirmAdminRenew() {
		if (!renewTarget) return;
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'renew_booking',
				bookingCode: renewTarget.code,
				planType: renewTarget.planType,
				paymentStatus: 'paid',
				paymentMode: 'cash'
			})
		});
		const payload = await res.json();
		if (!res.ok) { actionError = payload.error || 'Renewal failed.'; return; }
		showToast(`Renewed ${renewTarget.code} until ${payload.booking.end_date}!`);
		renewTarget = null;
		await loadDashboard();
	}

	async function sendExpiryAlertsNow() {
		sendingExpiry = true;
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'send_expiry_alerts' })
			});
			const payload = await res.json();
			if (!res.ok) { actionError = payload.error || 'Expiry sweep failed.'; return; }
			showToast(`Expiry alerts: ${payload.sentCount} sent, ${payload.skippedCount} skipped.`);
			await loadDashboard();
		} finally {
			sendingExpiry = false;
		}
	}

	async function clearDemoBookings() {
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'clear_demo' })
		});
		if (!res.ok) { actionError = 'Could not clear samples.'; return; }
		showToast('Sample bookings cleared.');
		await loadDashboard();
	}

	async function copyPassCode(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			copiedCode = true;
			setTimeout(() => (copiedCode = false), 2000);
		} catch { /* ignore */ }
	}

	onMount(() => {
		syncHash();
		window.addEventListener('hashchange', syncHash);
		bootstrapLiveServer();
		pollTimer = setInterval(() => {
			if (isAdmin && ['connecting', 'qr', 'pairing'].includes(waStatus.state)) pollWaStatus();
		}, 3000);
		seatTimer = setInterval(() => {
			if (document.visibilityState === 'visible' && route === 'book' && !submittingBooking && !confirmedResult) {
				refreshAvailability();
			}
		}, 30_000);
		return () => {
			window.removeEventListener('hashchange', syncHash);
		};
	});

	onDestroy(() => {
		if (pollTimer) clearInterval(pollTimer);
		if (seatTimer) clearInterval(seatTimer);
	});
</script>

<svelte:head>
	<title>{hallName} — {hallTagline}</title>
</svelte:head>

<div
	data-theme={activeTheme}
	class="flex min-h-screen flex-col transition-colors duration-500"
	style="background-color: var(--th-bg); color: var(--th-ink);"
>
	{#if banner.enabled && banner.text}
		<div transition:slide class="px-4 py-2 text-center text-xs font-bold tracking-wide" style="background-color: var(--th-accent); color: var(--th-accent-ink);">
			<span class="inline-flex items-center gap-2"><Megaphone class="h-3.5 w-3.5" /><span>{banner.text}</span></span>
		</div>
	{/if}

	<header class="sticky top-0 z-40 border-b backdrop-blur-xl" style="background-color: var(--th-header); border-color: var(--th-border);">
		<div class="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
			<button type="button" onclick={() => go('home')} class="group flex items-center gap-3 text-left">
				<div class="relative flex h-10 w-10 items-center justify-center rounded-xl shadow-sm" style="background-color: var(--th-primary); color: var(--th-primary-ink);">
					<BookOpen class="h-5 w-5" />
					<span class="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-white {serverOnline === 'online' ? 'bg-emerald-500' : serverOnline === 'checking' ? 'bg-amber-400 animate-pulse' : 'bg-rose-500'}"></span>
				</div>
				<div>
					<div class="font-serif text-lg font-bold tracking-tight sm:text-xl">{hallName}</div>
					<div class="hidden text-[10px] font-semibold tracking-widest uppercase sm:block" style="color: var(--th-muted);">{hallTagline}</div>
				</div>
			</button>

			<nav class="hidden items-center gap-1.5 md:flex">
				{#if !hasAdmin}
					<button type="button" onclick={() => go('home')} class="th-muted-box rounded-xl border px-3.5 py-2 text-sm font-bold">Initial Setup</button>
				{:else}
					<button type="button" onclick={() => go('home')} class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {route === 'home' || route === 'user' ? 'th-muted-box border font-bold' : 'opacity-85 hover:opacity-100'}">
						{#if user && user.role !== 'admin'}
							<Ticket class="h-4 w-4" style="color: var(--th-accent);" />
							<span>My Passes ({user.name.split(' ')[0]})</span>
						{:else if user?.role === 'admin'}
							<UserCheck class="h-4 w-4" style="color: var(--th-accent);" />
							<span>Home</span>
						{:else}
							<UserCheck class="h-4 w-4" style="color: var(--th-accent);" />
							<span>Sign Up / Login</span>
						{/if}
					</button>
					{#if user}
						<button type="button" onclick={() => go('book')} class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {route === 'book' ? 'th-muted-box border font-bold' : 'opacity-85 hover:opacity-100'}">
							<LayoutGrid class="h-4 w-4" style="color: var(--th-accent);" />
							<span>Book a Seat</span>
						</button>
					{/if}
				{/if}
				{#if isAdmin}
					<button type="button" onclick={() => go('admin')} class="th-btn-primary ml-1 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold shadow-sm">
						<ShieldCheck class="h-4 w-4" />
						<span>Admin Console</span>
					</button>
				{/if}
				{#if user}
					<button type="button" onclick={handleLogout} class="th-muted-box ml-1 inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold">
						<LogOut class="h-3.5 w-3.5" />
						<span class="hidden lg:inline">Sign Out</span>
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
					<button type="button" onclick={() => go('home')} class="rounded-xl px-3 py-2.5 text-left text-sm font-semibold">
						{!hasAdmin ? 'Initial Setup' : user && user.role !== 'admin' ? `My Passes (${user.name})` : 'Sign Up / Login'}
					</button>
					{#if hasAdmin && user}
						<button type="button" onclick={() => go('book')} class="th-muted-box rounded-xl border px-3 py-2.5 text-left text-sm font-bold" style="color: var(--th-accent);">Book a Seat (135 Desks)</button>
					{/if}
					{#if isAdmin}
						<button type="button" onclick={() => go('admin')} class="th-btn-primary rounded-xl px-3 py-2.5 text-left text-sm font-semibold">Admin Console</button>
					{/if}
					{#if user}
						<button type="button" onclick={handleLogout} class="th-muted-box rounded-xl border px-3 py-2 text-left text-sm font-semibold">Sign Out ({user.name})</button>
					{/if}
				</div>
			</div>
		{/if}
	</header>

	<main class="flex-1">
		{#if serverOnline === 'offline'}
			<div class="mx-auto max-w-xl px-4 py-14">
				<div class="th-card rounded-3xl border p-6 shadow-sm space-y-4">
					<div class="inline-flex items-center gap-2 rounded-full bg-rose-500/15 px-3 py-1 text-[11px] font-bold text-rose-600">
						<Server class="h-3.5 w-3.5" /> Live Backend Offline
					</div>
					<h1 class="font-serif text-2xl font-bold">Connect to Study Hall Server</h1>
					<p class="text-xs" style="color: var(--th-muted);">{serverError}</p>
					<div class="flex gap-2">
						<input type="url" bind:value={apiBaseDraft} placeholder="https://your-server-url" class="th-input flex-1 rounded-xl border px-3 py-2 font-mono text-xs" />
						<button type="button" onclick={saveServerUrl} class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold">Connect</button>
					</div>
					<button type="button" onclick={() => { apiBaseDraft = 'https://juthi.tailf4e26d.ts.net:10000'; saveServerUrl(); }} class="text-xs font-semibold underline" style="color: var(--th-accent);">
						Reset to default live server
					</button>
				</div>
			</div>
		{:else if serverOnline === 'checking'}
			<div class="mx-auto max-w-md px-4 py-20 text-center text-sm font-semibold opacity-70">
				Connecting to live Study Hall server...
			</div>
		{:else if route === 'home' || route === 'user'}
			{#if !hasAdmin}
				<!-- Initial Admin Setup -->
				<div class="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:px-8" in:fly={{ y: 10, duration: 240 }}>
					<div class="grid gap-8 lg:grid-cols-12 lg:items-start">
						<div class="space-y-6 lg:col-span-7">
							<div class="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase" style="border-color: var(--th-border); color: var(--th-accent);">
								<Sparkles class="h-3.5 w-3.5" /> Launch Your Study Hall
							</div>
							<h1 class="font-serif text-3xl font-bold sm:text-5xl">Design your hall look,<br />then claim your control panel.</h1>
							<div class="overflow-hidden rounded-3xl border shadow-xl" style="background-color: {selectedSetupTheme.swatches[0]}; color: {selectedSetupTheme.swatches[1]}; border-color: var(--th-border);">
								<div class="p-6 sm:p-8">
									<div class="font-serif text-2xl font-bold">{setupHallName || 'Your Study Hall'}</div>
									<div class="mt-2 text-xs opacity-75">{setupHallTagline} · {setupHallAddress}</div>
								</div>
							</div>
							<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
								{#each themeProfiles as tp}
									<button type="button" onclick={() => (setupTheme = tp.id)} class="th-card rounded-2xl border p-3 text-left {setupTheme === tp.id ? 'ring-2' : ''}" style={setupTheme === tp.id ? `--tw-ring-color: var(--th-accent);` : ''}>
										<div class="flex gap-1">{#each tp.swatches as sw}<span class="h-4 w-4 rounded-full border border-black/15" style="background:{sw};"></span>{/each}</div>
										<div class="mt-2 text-xs font-bold">{tp.label}</div>
									</button>
								{/each}
							</div>
						</div>
						<form onsubmit={handleInitialAdminSetup} class="th-card space-y-3.5 rounded-3xl border p-6 shadow-sm lg:col-span-5">
							<h2 class="font-serif text-2xl font-bold">One-Time Admin Setup</h2>
							<input type="text" required bind:value={setupHallName} placeholder="Hall Name" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm font-semibold" />
							<input type="text" bind:value={setupHallTagline} placeholder="Tagline" class="th-input w-full rounded-xl border px-3.5 py-2 text-xs" />
							<input type="text" bind:value={setupHallAddress} placeholder="Address" class="th-input w-full rounded-xl border px-3.5 py-2 text-xs" />
							<input type="text" required bind:value={setupName} placeholder="Admin Name" class="th-input w-full rounded-xl border px-3.5 py-2 text-sm" />
							<input type="tel" required bind:value={setupPhone} placeholder="Admin 10-digit WhatsApp" class="th-input w-full rounded-xl border px-3.5 py-2 font-mono text-sm" />
							<input type="password" required bind:value={setupPassword} placeholder="Password (8+ chars, A-z, 0-9)" class="th-input w-full rounded-xl border px-3.5 py-2 text-sm" />
							<input type="password" required bind:value={setupConfirm} placeholder="Confirm password" class="th-input w-full rounded-xl border px-3.5 py-2 text-sm" />
							{#if setupError}<div class="rounded-xl border border-rose-400/50 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-600">{setupError}</div>{/if}
							<button type="submit" disabled={setupLoading} class="th-btn-primary w-full rounded-2xl px-4 py-3 text-sm font-bold">{setupLoading ? 'Launching...' : 'Launch Hall & Open Admin Console'}</button>
						</form>
					</div>
				</div>
			{:else if user && user.role !== 'admin' && !claimedBooking}
				<!-- Signed-In Member My Passes -->
				<div class="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 lg:px-8" in:fly={{ y: 8, duration: 220 }}>
					<div class="th-card flex flex-col gap-4 rounded-3xl border p-6 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<div class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">Member Portal · Live</div>
							<h1 class="mt-1 font-serif text-3xl font-bold">Welcome, {user.name}</h1>
							<p class="font-mono text-xs" style="color: var(--th-muted);">{formatDisplayPhone(user.phone)}</p>
						</div>
						<button type="button" onclick={() => go('book')} class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold">
							<LayoutGrid class="h-4 w-4" /><span>Book a Study Desk</span>
						</button>
					</div>

					<h2 class="mt-8 mb-4 font-serif text-xl font-bold">My Entry Passes</h2>
					{#if myBookings.length === 0}
						<div class="th-card rounded-3xl border border-dashed p-10 text-center">
							<QrCode class="mx-auto h-10 w-10" style="color: var(--th-accent);" />
							<div class="mt-3 font-serif text-lg font-bold">No active passes yet</div>
							<button type="button" onclick={() => go('book')} class="th-btn-primary mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold">Open 135-Desk Map <ArrowRight class="h-3.5 w-3.5" /></button>
						</div>
					{:else}
						<div class="grid gap-5 md:grid-cols-2">
							{#each myBookings as b (b.booking_code)}
								<div class="th-card rounded-3xl border p-5">
									<div class="flex items-start justify-between gap-2">
										<div>
											<span class="font-mono text-xs font-bold" style="color: var(--th-accent);">{b.booking_code}</span>
											<h3 class="mt-0.5 font-serif text-lg font-bold">Desk {b.seat_id}</h3>
											<p class="text-xs" style="color: var(--th-muted);">{b.shift.toUpperCase()} · {b.plan_type.toUpperCase()} · ₹{b.amount_inr}</p>
										</div>
										<div class="flex flex-col items-end gap-1">
											<span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {b.status === 'cancelled' ? 'bg-rose-500/15 text-rose-600' : 'bg-emerald-500/15 text-emerald-600'}">{b.status.replace('_', ' ')}</span>
											<span class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {b.payment_status === 'paid' ? 'bg-emerald-500/15 text-emerald-600' : b.payment_status === 'partial' ? 'bg-sky-500/15 text-sky-600' : 'bg-amber-500/15 text-amber-600'}">{b.payment_status || 'paid'}{b.payment_mode ? ` · ${b.payment_mode}` : ''}</span>
										</div>
									</div>
									<div class="mt-3 font-mono text-xs">Valid: {b.start_date} → {b.end_date}</div>
									<div class="mt-3 overflow-hidden rounded-2xl border p-1" style="border-color: var(--th-border);">
										<img src={apiUrl(`/api/pass/${b.booking_code}?v=${encodeURIComponent(b.end_date)}`, true)} alt={`Pass ${b.booking_code}`} class="h-auto w-full rounded-xl" />
									</div>
									{#if b.status !== 'cancelled'}
										<div class="th-muted-box mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px]">
											<span class="mr-1 font-bold uppercase" style="color: var(--th-muted);">Renew:</span>
											{#each [{ id: 'daily', label: '+1d' }, { id: 'weekly', label: '+7d' }, { id: 'monthly', label: '+30d' }] as rp}
												<button type="button" disabled={renewingCode !== ''} onclick={() => renewMemberBooking(b.booking_code, rp.id as PlanType)} class="th-btn-primary rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold disabled:opacity-50">{renewingCode === `${b.booking_code}:${rp.id}` ? '...' : rp.label}</button>
											{/each}
										</div>
										{#if renewToast[b.booking_code]}
											<div class="mt-1.5 text-[11px] font-semibold {renewToast[b.booking_code].ok ? 'text-emerald-600' : 'text-rose-600'}">{renewToast[b.booking_code].msg}</div>
										{/if}
									{/if}
									<div class="mt-3 flex gap-2">
										<a href={`/api/pass/${b.booking_code}`} download={`${b.booking_code}-pass.png`} class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"><Download class="h-3.5 w-3.5" /><span>Download PNG</span></a>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{:else}
				<!-- Clean Member Sign Up / Login Portal -->
				<div class="mx-auto max-w-[1040px] px-4 py-12 sm:px-6 lg:px-8" in:fly={{ y: 8, duration: 220 }}>
					{#if claimedBooking}
						<div class="th-card mx-auto max-w-xl rounded-3xl border p-7 text-center shadow-lg">
							<CheckCircle2 class="mx-auto h-10 w-10 text-emerald-600" />
							<h1 class="mt-3 font-serif text-2xl font-bold">Desk {claimedBooking.seat_id} Claimed!</h1>
							<p class="font-mono text-xs" style="color: var(--th-muted);">{claimedBooking.booking_code}</p>
							<img src={apiUrl(`/api/pass/${claimedBooking.booking_code}`, true)} alt="Pass" class="mt-4 h-auto w-full rounded-xl border" />
							<div class="mt-4 flex justify-center gap-2">
								<a href={`/api/pass/${claimedBooking.booking_code}`} download={`${claimedBooking.booking_code}-pass.png`} class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"><Download class="h-4 w-4" />Download PNG</a>
								<button type="button" onclick={() => { claimedBooking = null; loadMyBookings(); }} class="th-muted-box rounded-xl border px-4 py-2 text-xs font-bold">My Passes</button>
							</div>
						</div>
					{:else}
						<div class="grid gap-10 lg:grid-cols-12 lg:items-center">
							<div class="lg:col-span-6">
								<div class="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase" style="border-color: var(--th-border); color: var(--th-accent);">
									<span class="h-2 w-2 rounded-full bg-emerald-500"></span>
									<span>{availableCount} / {SEATS.length} Desks Available · Live</span>
								</div>
								<h1 class="mt-4 font-serif text-4xl font-bold sm:text-5xl">{hallName}</h1>
								<p class="mt-3 text-sm" style="color: var(--th-muted);">{hallTagline}</p>
								<p class="mt-1 text-xs" style="color: var(--th-muted);">{hallAddress}</p>
								{#if invite}
									<div class="th-card mt-6 rounded-2xl border p-4" style="border-color: var(--th-accent);">
										<div class="flex items-center gap-2 text-xs font-bold uppercase" style="color: var(--th-accent);"><Ticket class="h-4 w-4" />Personal Seat Invitation</div>
										<div class="mt-1 font-serif text-xl font-bold">Desk {invite.seat_id} · {invite.zone_label}</div>
										<div class="mt-0.5 font-mono text-xs" style="color: var(--th-muted);">{invite.shift.toUpperCase()} · {invite.plan_type.toUpperCase()} · ₹{invite.amount_inr} · {invite.start_date} → {invite.end_date}</div>
									</div>
								{:else}
									<div class="th-muted-box mt-6 inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-semibold" style="color: var(--th-muted);">
										<LayoutGrid class="h-4 w-4 shrink-0" style="color: var(--th-accent);" />
										<span>Sign up or log in to browse the live 135-desk map and book your seat.</span>
									</div>
								{/if}
							</div>

							<div class="th-card rounded-3xl border p-6 shadow-sm sm:p-8 lg:col-span-6">
								<div class="th-muted-box flex gap-1 rounded-2xl border p-1">
									<button type="button" onclick={() => { authMode = 'signup'; uError = ''; }} class="flex-1 rounded-xl py-2.5 text-xs font-bold {authMode === 'signup' ? 'th-btn-primary' : 'opacity-70'}">User Sign Up</button>
									<button type="button" onclick={() => { authMode = 'login'; uError = ''; }} class="flex-1 rounded-xl py-2.5 text-xs font-bold {authMode === 'login' ? 'th-btn-primary' : 'opacity-70'}">User Login</button>
								</div>
								<h2 class="mt-5 font-serif text-2xl font-bold">{authMode === 'signup' ? 'Create Member Account' : 'Welcome Back'}</h2>
								<form onsubmit={handleUserAuth} class="mt-4 space-y-3.5">
									{#if authMode === 'signup'}
										<input type="text" required bind:value={uName} placeholder="Full Name *" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									{/if}
									<input type="tel" required bind:value={uPhone} placeholder="10-digit WhatsApp mobile *" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
									{#if authMode === 'signup'}
										<input type="email" bind:value={uEmail} placeholder="Email (optional)" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									{/if}
									<input type="password" required bind:value={uPassword} placeholder={authMode === 'signup' ? 'Password (8+ chars, A-z, 0-9)' : 'Password'} class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									{#if authMode === 'signup'}
										<input type="password" required bind:value={uConfirm} placeholder="Confirm Password *" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									{/if}
									{#if uError}<div class="rounded-xl border border-rose-400/50 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-600">{uError}</div>{/if}
									{#if uSuccess}<div class="rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-2.5 text-xs font-semibold text-emerald-600">{uSuccess}</div>{/if}
									<button type="submit" disabled={uLoading} class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold">
										<UserPlus class="h-4 w-4" />
										<span>{uLoading ? 'Please wait...' : authMode === 'signup' ? 'Create Account' : 'Sign In'}</span>
									</button>
									<p class="pt-1 text-center text-[11px]" style="color: var(--th-muted);">
										Hall owner? <button type="button" onclick={() => go('admin')} class="font-semibold underline">Open Admin Console →</button>
									</p>
								</form>
							</div>
						</div>
					{/if}
				</div>
			{/if}

		{:else if route === 'book'}
			{#if !user}
				<div class="mx-auto max-w-md px-4 py-16 text-center">
					<p class="text-sm">Please sign in first to book a study desk.</p>
					<button type="button" onclick={() => go('home')} class="th-btn-primary mt-4 rounded-xl px-5 py-2.5 text-xs font-bold">Go to Sign Up / Login</button>
				</div>
			{:else}
				<div class="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
					{#if bookingsPaused}
						<div class="mb-5 flex items-center gap-3 rounded-2xl border border-rose-400/50 bg-rose-500/10 p-4 text-xs font-semibold text-rose-600">
							<PauseCircle class="h-5 w-5 shrink-0" /> Online reservations are temporarily paused by the administrator.
						</div>
					{/if}

					<div class="th-card mb-6 flex flex-col gap-4 rounded-3xl border p-5 lg:flex-row lg:items-end lg:justify-between">
						<div>
							<div class="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700">
								<span class="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
								<span>{availableCount} / {SEATS.length} STUDY DESKS OPEN · LIVE</span>
							</div>
							<h1 class="mt-2 font-serif text-2xl font-bold sm:text-3xl">Reserve Your Study Hall Desk</h1>
							{#if loadingSeats}<span class="text-xs font-semibold" style="color: var(--th-accent);">Refreshing live occupancy...</span>{/if}
						</div>
						<div class="grid gap-3 sm:grid-cols-3">
							<input type="date" min={todayIso()} bind:value={selectedDate} onchange={refreshAvailability} class="th-input rounded-xl border px-3 py-2 text-sm font-semibold" />
							<select bind:value={selectedShift} onchange={refreshAvailability} class="th-input rounded-xl border px-3 py-2 text-sm font-semibold">
								{#each shifts as sh}<option value={sh.id}>{sh.label}</option>{/each}
							</select>
							<select bind:value={selectedPlan} class="th-input rounded-xl border px-3 py-2 text-sm font-semibold">
								{#each PLANS as pl}<option value={pl.id}>{pl.label}</option>{/each}
							</select>
						</div>
					</div>

					<div class="grid gap-6 lg:grid-cols-12 lg:items-start">
						<div class="lg:col-span-8">
							<FloorPlan {seats} selectedSeatId={selectedSeat?.id ?? null} onSelect={(s) => { selectedSeat = s; bookingError = ''; }} />
						</div>
						<div class="space-y-4 lg:col-span-4 lg:sticky lg:top-20">
							<div class="th-card rounded-3xl border p-6">
								<div class="flex items-center justify-between border-b pb-3" style="border-color: var(--th-border);">
									<div>
										<div class="text-[11px] font-bold uppercase" style="color: var(--th-accent);">Checkout</div>
										<h2 class="font-serif text-xl font-bold">{selectedSeat ? `Desk ${selectedSeat.id}` : 'Pick a Desk'}</h2>
									</div>
									<div class="text-right">
										<div class="font-mono text-2xl font-bold">₹{computedPrice}</div>
										<div class="text-[10px] font-bold uppercase" style="color: var(--th-muted);">{selectedPlan}</div>
									</div>
								</div>
								{#if selectedSeat}
									<div class="mt-3 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-3 text-xs">
										<strong>{selectedSeat.zoneLabel}</strong>
										<div class="mt-1 flex items-center gap-1.5 text-[11px]"><Clock class="h-3.5 w-3.5 text-emerald-600" />{selectedDate} → {computedEndDate}</div>
									</div>
								{/if}
								<form onsubmit={submitBooking} class="mt-4 space-y-3">
									<input type="text" required bind:value={memberName} placeholder="Full Name *" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
									<input type="tel" required bind:value={memberPhone} placeholder="10-digit WhatsApp mobile *" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
									<label class="block">
										<span class="mb-1 block text-xs font-bold">Payment Mode</span>
										<select bind:value={paymentMode} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold">
											<option value="upi">UPI</option>
											<option value="cash">Cash</option>
											<option value="online">Online</option>
										</select>
										<span class="mt-1 block text-[11px]" style="color: var(--th-muted);">Reception confirms payment on arrival.</span>
									</label>
									{#if bookingError}<div class="rounded-xl border border-rose-400/50 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-600">{bookingError}</div>{/if}
									<button type="submit" disabled={submittingBooking || !selectedSeat || bookingsPaused} class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold disabled:opacity-50">
										<Sparkles class="h-4 w-4" />
										<span>{submittingBooking ? 'Booking...' : selectedSeat ? `Confirm ${selectedSeat.id} · ₹${computedPrice}` : 'Select a Desk'}</span>
									</button>
								</form>
							</div>

							<!-- Join Waitlist -->
							{#if user.role !== 'admin'}
								<div class="th-card rounded-3xl border p-5 space-y-3">
									<div class="font-serif text-base font-bold">Join Waitlist</div>
									<form onsubmit={joinWaitlist} class="space-y-2.5 text-xs">
										<select bind:value={wlZone} class="th-input w-full rounded-xl border px-3 py-2 font-semibold">
											{#each ZONES as z}<option value={z.id}>{z.label}</option>{/each}
										</select>
										<div class="grid grid-cols-2 gap-2">
											<input type="text" bind:value={wlSeatId} placeholder="Seat e.g. S-001 (opt)" class="th-input rounded-xl border px-3 py-2 font-mono" />
											<input type="date" bind:value={wlStartDate} min={todayIso()} class="th-input rounded-xl border px-3 py-2" />
										</div>
										<div class="grid grid-cols-2 gap-2">
											<select bind:value={wlShift} class="th-input rounded-xl border px-3 py-2 font-semibold">
												{#each shifts as sh}<option value={sh.id}>{sh.label}</option>{/each}
											</select>
											<select bind:value={wlPlan} class="th-input rounded-xl border px-3 py-2 font-semibold">
												{#each PLANS as pl}<option value={pl.id}>{pl.label}</option>{/each}
											</select>
										</div>
										{#if wlError}<div class="text-rose-600 font-semibold">{wlError}</div>{/if}
										{#if wlMsg}<div class="text-emerald-600 font-semibold">{wlMsg}</div>{/if}
										<button type="submit" disabled={wlBusy} class="th-btn-accent w-full rounded-xl px-4 py-2 font-bold">{wlBusy ? 'Joining...' : 'Notify Me When Open'}</button>
									</form>
									{#if myWaitlist.length > 0}
										<div class="space-y-1.5 border-t pt-2.5 text-[11px]" style="border-color: var(--th-border);">
											{#each myWaitlist as w}
												<div class="flex items-center justify-between gap-2">
													<span class="truncate">{w.seat_id || w.zone} · {w.shift} · {w.status}</span>
													{#if w.status === 'waiting'}
														<button type="button" onclick={() => cancelWaitlist(w.id)} class="font-bold text-rose-600 hover:underline">Cancel</button>
													{/if}
												</div>
											{/each}
										</div>
									{/if}
								</div>
							{/if}
						</div>
					</div>
				</div>
			{/if}

		{:else if route === 'admin'}
			<div class="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
				{#if !isAdmin}
					<div class="th-card mx-auto max-w-md rounded-3xl border p-6 shadow-sm">
						<div class="th-muted-box flex gap-1 rounded-2xl border p-1">
							<button type="button" onclick={() => { adminAuthTab = 'login'; adminAuthError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'login' ? 'th-btn-primary' : 'opacity-70'}">Sign In</button>
							<button type="button" onclick={() => { adminAuthTab = 'forgot'; adminAuthError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'forgot' ? 'th-btn-primary' : 'opacity-70'}">Forgot Password</button>
							<button type="button" onclick={() => { adminAuthTab = 'resignup'; adminAuthError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'resignup' ? 'th-btn-primary' : 'opacity-70'}">Re-Signup</button>
						</div>
						{#if adminAuthTab === 'login'}
							<h1 class="mt-4 font-serif text-2xl font-bold">Admin Console Sign In</h1>
							<form onsubmit={handleAdminLogin} class="mt-4 space-y-3.5">
								<input type="tel" required bind:value={loginPhone} placeholder="Admin 10-digit phone" class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm" />
								<input type="password" required bind:value={loginPassword} placeholder="Password" class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm" />
								{#if adminAuthError}<div class="rounded-xl border border-rose-400/50 bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-600">{adminAuthError}</div>{/if}
								<button type="submit" disabled={adminAuthLoading} class="th-btn-primary w-full rounded-2xl px-4 py-3 text-sm font-bold">{adminAuthLoading ? 'Signing in...' : 'Open Admin Console'}</button>
							</form>
						{:else if adminAuthTab === 'forgot'}
							<AdminPasswordReset onBack={() => (adminAuthTab = 'login')} />
						{:else}
							<h1 class="mt-4 font-serif text-2xl font-bold">Re-Signup Admin</h1>
							<form onsubmit={handleResignupAdmin} class="mt-4 space-y-2.5">
								<input type="tel" required bind:value={resignupCurrentPhone} placeholder="Current Admin phone" class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
								<input type="password" required bind:value={resignupCurrentPassword} placeholder="Current Admin password" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
								<input type="text" required bind:value={resignupName} placeholder="New Admin Name" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
								<input type="tel" required bind:value={resignupPhone} placeholder="New Admin WhatsApp phone" class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
								<input type="password" required bind:value={resignupPassword} placeholder="New Password" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
								<input type="password" required bind:value={resignupConfirm} placeholder="Confirm New Password" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
								{#if adminAuthError}<div class="text-xs font-semibold text-rose-600">{adminAuthError}</div>{/if}
								<button type="submit" disabled={adminAuthLoading} class="th-btn-accent w-full rounded-2xl px-4 py-3 text-sm font-bold">Re-Signup Admin</button>
							</form>
						{/if}
					</div>
				{:else}
					<!-- FULL AUTHENTICATED ADMIN CONSOLE -->
					<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<div class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">{hallName} · Live Command Center</div>
							<h1 class="font-serif text-2xl font-bold sm:text-3xl">Admin, Control &amp; WhatsApp Console</h1>
						</div>
						<div class="flex flex-wrap items-center gap-2">
							<span class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold {waStatus.state === 'connected' ? 'bg-emerald-500/15 text-emerald-700' : 'bg-amber-500/15 text-amber-700'}">
								<span class="h-2 w-2 rounded-full {waStatus.state === 'connected' ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}"></span>
								WhatsApp: {waStatus.state === 'connected' ? `Connected (${waStatus.connectedPhone})` : waStatus.state.toUpperCase()}
							</span>
							<button type="button" onclick={loadDashboard} class="th-card inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold">
								<RefreshCw class="h-3.5 w-3.5 {loadingDashboard ? 'animate-spin' : ''}" /> Refresh
							</button>
						</div>
					</div>

					{#if actionToast}<div transition:slide class="mb-4 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-700">{actionToast}</div>{/if}
					{#if actionError}<div transition:slide class="mb-4 rounded-2xl border border-rose-400/50 bg-rose-500/15 px-4 py-3 text-xs font-bold text-rose-700">{actionError}</div>{/if}

					<!-- KPI Strip -->
					<div class="th-card mb-6 grid grid-cols-2 divide-x divide-y overflow-hidden border lg:grid-cols-6 lg:divide-y-0" style="border-color: var(--th-border);">
						<div class="px-5 py-4" style="border-color: var(--th-border);">
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Occupied</div>
							<div class="mt-1 font-mono text-2xl font-bold">{stats.occupiedToday}<span class="text-xs opacity-45">/{stats.totalSeats}</span></div>
							<div class="mt-2 h-1 overflow-hidden rounded-full bg-black/10"><div class="h-full rounded-full" style="width:{occupancyPct}%; background: var(--th-accent);"></div></div>
						</div>
						<div class="px-5 py-4" style="border-color: var(--th-border);">
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Open Desks</div>
							<div class="mt-1 font-mono text-2xl font-bold text-emerald-600">{stats.availableToday}</div>
						</div>
						<div class="px-5 py-4" style="border-color: var(--th-border);">
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Revenue</div>
							<div class="mt-1 font-mono text-2xl font-bold">₹{stats.totalRevenueInr}</div>
						</div>
						<button type="button" onclick={() => { activeTab = 'bookings'; bookingFilter = 'dues'; }} class="px-5 py-4 text-left hover:opacity-80" style="border-color: var(--th-border);">
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Pending Dues</div>
							<div class="mt-1 font-mono text-xl font-bold text-rose-600">₹{stats.pendingDuesInr}</div>
							<div class="text-[10px] opacity-70">{stats.pendingDuesCount} unpaid</div>
						</button>
						<button type="button" onclick={() => (activeTab = 'members')} class="px-5 py-4 text-left hover:opacity-80" style="border-color: var(--th-border);">
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Members</div>
							<div class="mt-1 font-mono text-2xl font-bold">{stats.totalMembersCount}</div>
						</button>
						<button type="button" onclick={() => (activeTab = 'alerts')} class="px-5 py-4 text-left hover:opacity-80" style="border-color: var(--th-border);">
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Expiring</div>
							<div class="mt-1 font-mono text-2xl font-bold" style="color: var(--th-accent);">{stats.expiringSoonCount}</div>
						</button>
					</div>

					<div class="flex flex-col gap-6 lg:flex-row lg:items-start">
						<aside class="w-full lg:w-56 lg:shrink-0 lg:sticky lg:top-20">
							<div class="flex flex-wrap gap-1.5 pb-1 lg:flex-col lg:gap-1 lg:pb-0">
								<div class="hidden px-3 pb-1 font-mono text-[10px] font-bold uppercase lg:block" style="color: var(--th-muted);">Operations</div>
								<button type="button" onclick={() => (activeTab = 'wiring')} class="th-rail-item {activeTab === 'wiring' ? 'th-rail-item-active' : ''}"><MessageSquare class="h-4 w-4" /><span>WhatsApp &amp; SMS</span></button>
								<button type="button" onclick={() => (activeTab = 'invites')} class="th-rail-item {activeTab === 'invites' ? 'th-rail-item-active' : ''}"><Link2 class="h-4 w-4" /><span>Invites &amp; URLs</span></button>
								<button type="button" onclick={() => (activeTab = 'bookings')} class="th-rail-item {activeTab === 'bookings' ? 'th-rail-item-active' : ''}"><ScanBarcode class="h-4 w-4" /><span>Check-In</span><span class="ml-auto font-mono text-[10px] opacity-65">{bookings.length}</span></button>
								<button type="button" onclick={() => (activeTab = 'members')} class="th-rail-item {activeTab === 'members' ? 'th-rail-item-active' : ''}"><Users class="h-4 w-4" /><span>Members</span><span class="ml-auto font-mono text-[10px] opacity-65">{stats.totalMembersCount}</span></button>
								<button type="button" onclick={() => (activeTab = 'logbook')} class="th-rail-item {activeTab === 'logbook' ? 'th-rail-item-active' : ''}"><BookOpenCheck class="h-4 w-4" /><span>Logbook</span></button>
								<button type="button" onclick={() => (activeTab = 'broadcast')} class="th-rail-item {activeTab === 'broadcast' ? 'th-rail-item-active' : ''}"><Megaphone class="h-4 w-4" /><span>Broadcast &amp; Waitlist</span><span class="ml-auto font-mono text-[10px] opacity-65">{stats.waitlistCount}</span></button>

								<div class="hidden px-3 pt-4 pb-1 font-mono text-[10px] font-bold uppercase lg:block" style="color: var(--th-muted);">System</div>
								<button type="button" onclick={() => (activeTab = 'rates')} class="th-rail-item {activeTab === 'rates' ? 'th-rail-item-active' : ''}"><IndianRupee class="h-4 w-4" /><span>Rates</span></button>
								<button type="button" onclick={() => (activeTab = 'website')} class="th-rail-item {activeTab === 'website' ? 'th-rail-item-active' : ''}"><Palette class="h-4 w-4" /><span>Site &amp; Theme</span></button>
								<button type="button" onclick={() => (activeTab = 'alerts')} class="th-rail-item {activeTab === 'alerts' ? 'th-rail-item-active' : ''}"><BellRing class="h-4 w-4" /><span>Expiry Alerts</span><span class="ml-auto font-mono text-[10px] opacity-65">{stats.expiringSoonCount}</span></button>
								<button type="button" onclick={() => (activeTab = 'system')} class="th-rail-item {activeTab === 'system' ? 'th-rail-item-active' : ''}"><Database class="h-4 w-4" /><span>Backups &amp; Audit</span></button>
								<button type="button" onclick={() => (activeTab = 'logs')} class="th-rail-item {activeTab === 'logs' ? 'th-rail-item-active' : ''}"><Send class="h-4 w-4" /><span>Outbox</span><span class="ml-auto font-mono text-[10px] opacity-65">{logs.length}</span></button>
							</div>
						</aside>

						<div class="min-w-0 flex-1">
							{#if activeTab === 'wiring'}
								<!-- FULL WHATSAPP & SMS WIRING -->
								<div class="grid gap-6 lg:grid-cols-12" in:fly={{ y: 8, duration: 220 }}>
									<div class="space-y-6 lg:col-span-6">
										<div class="th-card rounded-3xl border p-6 space-y-4">
											<div class="flex items-start justify-between">
												<div>
													<div class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[10px] font-bold text-emerald-700 uppercase"><MessageSquare class="h-3.5 w-3.5" />Live WhatsApp Direct Link</div>
													<h2 class="mt-2 font-serif text-xl font-bold">Connect WhatsApp (Baileys)</h2>
													<p class="mt-0.5 text-xs" style="color: var(--th-muted);">Link your hall's WhatsApp to auto-send Code128 Barcode Entry Pass PNGs and alerts.</p>
												</div>
												{#if waStatus.state === 'connected'}
													<button type="button" onclick={disconnectWa} disabled={saving} class="inline-flex items-center gap-1 rounded-xl border border-rose-400/50 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-600"><Unlink class="h-3.5 w-3.5" />Unlink</button>
												{/if}
											</div>

											{#if waStatus.state === 'connected'}
												<div class="rounded-2xl border border-emerald-400/50 bg-emerald-500/10 p-4 text-xs font-semibold text-emerald-700">
													<div class="flex items-center gap-2"><CheckCircle2 class="h-5 w-5" /><span>Connected as <strong>{waStatus.connectedName || 'Study Hall'}</strong> ({waStatus.connectedPhone})</span></div>
												</div>
											{:else}
												<div class="flex flex-wrap gap-2">
													<input type="tel" bind:value={waPairPhone} placeholder="10-digit WhatsApp number" class="th-input min-w-[180px] flex-1 rounded-xl border px-3 py-2 font-mono text-xs" />
													<button type="button" onclick={requestPairingCode} disabled={saving} class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"><PhoneCall class="h-3.5 w-3.5" />8-Digit Code</button>
													<button type="button" onclick={requestQrCode} disabled={saving} class="th-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"><QrCode class="h-3.5 w-3.5" />QR Code</button>
												</div>

												{#if waStatus.pairingCode}
													<div class="th-muted-box rounded-2xl border p-4 text-center">
														<div class="text-[10px] font-bold uppercase" style="color: var(--th-muted);">Enter in WhatsApp → Linked Devices → Link with phone number</div>
														<div class="mt-2 font-mono text-3xl font-bold tracking-[0.2em]" style="color: var(--th-accent);">{waStatus.pairingCode}</div>
													</div>
												{/if}
												{#if waStatus.qrDataUrl}
													<div class="th-muted-box rounded-2xl border p-4 text-center">
														<div class="mb-2 text-[10px] font-bold uppercase" style="color: var(--th-muted);">Scan in WhatsApp → Linked Devices</div>
														<img src={waStatus.qrDataUrl} alt="WhatsApp QR Code" class="mx-auto h-56 w-56 rounded-xl bg-white p-2" />
													</div>
												{/if}
												{#if waStatus.lastError}
													<div class="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-xs font-semibold text-amber-700">{waStatus.lastError}</div>
												{/if}
											{/if}

											<div class="border-t pt-4 space-y-2" style="border-color: var(--th-border);">
												<div class="text-xs font-bold">Send Test Barcode Pass</div>
												<div class="flex gap-2">
													<input type="tel" bind:value={testPhone} placeholder="10-digit recipient" class="th-input flex-1 rounded-xl border px-3 py-2 font-mono text-xs" />
													<button type="button" onclick={sendTestAlert} disabled={saving} class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold">Send Test Pass</button>
												</div>
											</div>
										</div>

										<div class="th-card rounded-3xl border p-5 space-y-2.5">
											<div class="flex items-center gap-2 text-xs font-bold"><Server class="h-4 w-4" style="color: var(--th-accent);" />Connected Live Backend Server</div>
											<div class="flex gap-2">
												<input type="url" bind:value={apiBaseDraft} class="th-input flex-1 rounded-xl border px-3 py-2 font-mono text-xs" />
												<button type="button" onclick={saveServerUrl} class="th-muted-box rounded-xl border px-3.5 py-2 text-xs font-bold">Switch</button>
											</div>
											<div class="text-[11px]" style="color: var(--th-muted);">Active: <span class="font-mono font-bold">{apiBase}</span></div>
										</div>
									</div>

									<div class="space-y-6 lg:col-span-6">
										<div class="th-card rounded-3xl border p-6 space-y-4">
											<div class="flex items-center gap-2"><Settings class="h-5 w-5" style="color: var(--th-accent);" /><h2 class="font-serif text-xl font-bold">WhatsApp &amp; SMS Gateways</h2></div>
											<label class="block">
												<span class="mb-1 block text-xs font-bold">WhatsApp Provider</span>
												<select bind:value={settings.whatsapp_provider} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold">
													<option value="baileys">Baileys Direct Link (Free · QR / 8-Digit Code)</option>
													<option value="cloud_api">Meta WhatsApp Cloud API</option>
													<option value="twilio">Twilio WhatsApp</option>
													<option value="demo">Outbox Simulation Only</option>
												</select>
											</label>
											{#if settings.whatsapp_provider === 'cloud_api'}
												<input type="password" bind:value={settings.whatsapp_cloud_token} placeholder="Meta Permanent Access Token" class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
												<input type="text" bind:value={settings.whatsapp_cloud_phone_id} placeholder="Meta Phone Number ID" class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
											{/if}
											<label class="block">
												<span class="mb-1 block text-xs font-bold">SMS Alert Gateway</span>
												<select bind:value={settings.sms_provider} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold">
													<option value="demo">Outbox Simulation Mode (Free)</option>
													<option value="fast2sms">Fast2SMS (India)</option>
													<option value="twilio">Twilio SMS</option>
													<option value="msg91">MSG91 Flow API</option>
													<option value="webhook">Custom HTTP Webhook</option>
												</select>
											</label>
											{#if settings.sms_provider === 'fast2sms'}
												<input type="password" bind:value={settings.fast2sms_api_key} placeholder="Fast2SMS API Key" class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
											{:else if settings.sms_provider === 'twilio' || settings.whatsapp_provider === 'twilio'}
												<div class="grid gap-2 sm:grid-cols-2">
													<input type="text" bind:value={settings.twilio_sid} placeholder="Twilio Account SID" class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
													<input type="password" bind:value={settings.twilio_token} placeholder="Twilio Auth Token" class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
													<input type="text" bind:value={settings.twilio_sms_from} placeholder="SMS From" class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
													<input type="text" bind:value={settings.twilio_whatsapp_from} placeholder="whatsapp:+14155238886" class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
												</div>
											{:else if settings.sms_provider === 'msg91'}
												<div class="grid gap-2 sm:grid-cols-2">
													<input type="password" bind:value={settings.msg91_auth_key} placeholder="MSG91 Auth Key" class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
													<input type="text" bind:value={settings.msg91_template_id} placeholder="Template ID" class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
												</div>
											{:else if settings.sms_provider === 'webhook'}
												<input type="url" bind:value={settings.sms_webhook_url} placeholder="https://your-sms-gateway.example/send" class="th-input w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
												<input type="password" bind:value={settings.sms_webhook_secret} placeholder="Optional x-webhook-secret" class="th-input w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs" />
											{/if}
											<button type="button" disabled={saving} onclick={saveAllSettings} class="th-btn-primary w-full rounded-2xl px-4 py-3 text-sm font-bold">{saving ? 'Saving...' : 'Save Messaging Settings'}</button>
										</div>
										<LocalAiGuide role="admin" />
									</div>
								</div>

							{:else if activeTab === 'invites'}
								<InvitesPanel {shifts} onCreated={loadDashboard} />

							{:else if activeTab === 'bookings'}
								<div class="space-y-5" in:fly={{ y: 8, duration: 220 }}>
									<div class="th-card space-y-4 rounded-3xl border p-4 sm:p-5">
										<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
											<form onsubmit={(e) => { e.preventDefault(); handleCheckin(); }} class="flex flex-1 flex-wrap gap-2">
												<input type="text" bind:value={scanCode} placeholder="Scan barcode / paste QR JSON / enter SSH-..." class="th-input min-w-[200px] flex-1 rounded-xl border px-3.5 py-2.5 font-mono text-xs" />
												<button type="submit" disabled={checkingIn} class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold">{checkingIn ? '...' : 'Check In'}</button>
											</form>
											<div class="flex flex-wrap gap-2">
												<button type="button" onclick={() => (bookingFilter = 'all')} class="rounded-xl border px-3 py-2 text-xs font-bold {bookingFilter === 'all' ? 'th-btn-primary' : 'th-muted-box'}">All ({bookings.length})</button>
												<button type="button" onclick={() => (bookingFilter = 'dues')} class="rounded-xl border px-3 py-2 text-xs font-bold {bookingFilter === 'dues' ? 'bg-rose-600 text-white' : 'th-muted-box'}">Pending Dues ({stats.pendingDuesCount})</button>
												<input type="search" bind:value={searchBooking} placeholder="Filter..." class="th-input rounded-xl border px-3 py-2 text-xs" />
												<button type="button" onclick={clearDemoBookings} class="th-muted-box inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold"><Trash2 class="h-3.5 w-3.5" />Clear Samples</button>
											</div>
										</div>
										<CameraScanner oncode={handleCheckin} busy={checkingIn} />
									</div>

									{#if transferTarget}
										<div class="th-card flex flex-wrap items-center gap-3 rounded-2xl border p-4" style="border-color: var(--th-accent);">
											<ArrowRightLeft class="h-4 w-4" style="color: var(--th-accent);" />
											<span class="text-xs font-bold">Transfer {transferTarget.code} ({transferTarget.oldSeat}) to:</span>
											<select bind:value={transferTarget.newSeat} class="th-input rounded-xl border px-3 py-1.5 font-mono text-xs font-bold">
												{#each SEATS.filter((s) => s.id !== transferTarget!.oldSeat) as s}<option value={s.id}>{s.id} · {s.zoneLabel}</option>{/each}
											</select>
											<button type="button" onclick={confirmTransfer} class="th-btn-primary rounded-xl px-4 py-1.5 text-xs font-bold">Confirm Transfer</button>
											<button type="button" onclick={() => (transferTarget = null)} class="text-xs underline">Cancel</button>
										</div>
									{/if}

									{#if renewTarget}
										<div class="th-card flex flex-wrap items-center gap-3 rounded-2xl border p-4" style="border-color: var(--th-accent);">
											<span class="text-xs font-bold">Renew {renewTarget.code}:</span>
											<select bind:value={renewTarget.planType} class="th-input rounded-xl border px-3 py-1.5 text-xs font-bold">
												{#each PLANS as pl}<option value={pl.id}>{pl.label}</option>{/each}
											</select>
											<button type="button" onclick={confirmAdminRenew} class="th-btn-primary rounded-xl px-4 py-1.5 text-xs font-bold">Confirm Renew</button>
											<button type="button" onclick={() => (renewTarget = null)} class="text-xs underline">Cancel</button>
										</div>
									{/if}

									{#if paymentEdit}
										<div class="th-card flex flex-wrap items-center gap-3 rounded-2xl border p-4" style="border-color: var(--th-accent);">
											<span class="text-xs font-bold">Payment for {paymentEdit.code}:</span>
											<select bind:value={paymentEdit.status} class="th-input rounded-xl border px-2.5 py-1.5 text-xs font-bold">
												<option value="paid">Paid</option><option value="pending">Pending</option><option value="partial">Partial</option>
											</select>
											<select bind:value={paymentEdit.mode} class="th-input rounded-xl border px-2.5 py-1.5 text-xs font-bold">
												<option value="cash">Cash</option><option value="upi">UPI</option><option value="online">Online</option><option value="other">Other</option>
											</select>
											<input type="text" bind:value={paymentEdit.receipt} placeholder="Receipt #" class="th-input rounded-xl border px-2.5 py-1.5 text-xs" />
											<button type="button" onclick={savePaymentEdit} class="th-btn-primary rounded-xl px-4 py-1.5 text-xs font-bold">Save</button>
											<button type="button" onclick={() => (paymentEdit = null)} class="text-xs underline">Cancel</button>
										</div>
									{/if}

									<div class="th-card overflow-x-auto rounded-3xl border">
										<table class="w-full text-left text-xs">
											<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
												<tr><th class="px-4 py-3">Pass ID</th><th class="px-4 py-3">Desk</th><th class="px-4 py-3">Member</th><th class="px-4 py-3">Dates</th><th class="px-4 py-3">Payment</th><th class="px-4 py-3">Status</th><th class="px-4 py-3 text-right">Actions</th></tr>
											</thead>
											<tbody class="divide-y" style="border-color: var(--th-border);">
												{#each filteredBookings as b}
													<tr>
														<td class="px-4 py-3 font-mono font-bold"><a href={`/api/pass/${b.booking_code}`} class="underline">{b.booking_code}</a></td>
														<td class="px-4 py-3 font-mono font-bold" style="color: var(--th-accent);">{b.seat_id}</td>
														<td class="px-4 py-3"><div class="font-bold">{b.member_name}</div><div class="font-mono text-[10px]" style="color: var(--th-muted);">{formatDisplayPhone(b.member_phone)}</div></td>
														<td class="px-4 py-3 font-mono text-[11px]">{b.start_date} → {b.end_date}<div class="opacity-70">₹{b.amount_inr} · {b.shift}</div></td>
														<td class="px-4 py-3">
															<button type="button" onclick={() => quickTogglePayment(b)} class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {b.payment_status === 'paid' ? 'bg-emerald-500/15 text-emerald-700' : b.payment_status === 'partial' ? 'bg-amber-500/15 text-amber-700' : 'bg-rose-500/15 text-rose-700'}">{b.payment_status || 'paid'} · {b.payment_mode || 'cash'}</button>
															<button type="button" onclick={() => (paymentEdit = { code: b.booking_code, status: b.payment_status || 'paid', mode: b.payment_mode || 'cash', receipt: b.receipt_no || '' })} class="ml-1 text-[10px] underline opacity-70">edit</button>
														</td>
														<td class="px-4 py-3"><span class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {b.status === 'checked_in' ? 'bg-emerald-500/15 text-emerald-700' : b.status === 'cancelled' ? 'bg-rose-500/15 text-rose-700' : 'bg-amber-500/15 text-amber-700'}">{b.status.replace('_', ' ')}</span></td>
														<td class="px-4 py-3 text-right">
															<div class="inline-flex flex-wrap justify-end gap-1">
																{#if b.status === 'confirmed'}<button type="button" onclick={() => handleCheckin(b.booking_code)} class="rounded-lg bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white">Check In</button>{/if}
																{#if b.status !== 'cancelled'}
																	<button type="button" onclick={() => (transferTarget = { code: b.booking_code, oldSeat: b.seat_id, newSeat: SEATS.find((s) => s.id !== b.seat_id)?.id || 'S-001' })} class="th-muted-box rounded-lg border px-2 py-1 text-[10px] font-bold">Transfer</button>
																	<button type="button" onclick={() => (renewTarget = { code: b.booking_code, planType: 'monthly' })} class="th-muted-box rounded-lg border px-2 py-1 text-[10px] font-bold">Renew</button>
																{/if}
																<button type="button" onclick={() => resendPass(b.booking_code)} class="th-muted-box rounded-lg border px-2 py-1 text-[10px] font-bold">Resend</button>
																{#if b.status !== 'cancelled'}<button type="button" onclick={() => cancelBooking(b.booking_code)} class="rounded-lg border px-2 py-1 text-[10px] font-bold {confirmingCancelCode === b.booking_code ? 'bg-rose-600 text-white' : 'border-rose-400/50 bg-rose-500/10 text-rose-600'}">{confirmingCancelCode === b.booking_code ? 'Confirm?' : 'Cancel'}</button>{/if}
															</div>
														</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								</div>

							{:else if activeTab === 'members'}
								<MembersPanel onToast={showToast} onError={(m) => (actionError = m)} />
							{:else if activeTab === 'logbook'}
								<LogbookPanel />
							{:else if activeTab === 'broadcast'}
								<OpsPanel mode="broadcast" onToast={showToast} onError={(m) => (actionError = m)} onRefresh={loadDashboard} />
							{:else if activeTab === 'rates'}
								<RatesPanel {shifts} {saving} onSave={saveRates} />
							{:else if activeTab === 'website'}
								<WebsitePanel bind:settings {themeProfiles} {saving} onSave={saveAllSettings} />
							{:else if activeTab === 'alerts'}
								<ExpiryPanel {expiringBookings} sending={sendingExpiry} onSendNow={sendExpiryAlertsNow} />
							{:else if activeTab === 'system'}
								<OpsPanel mode="system" onToast={showToast} onError={(m) => (actionError = m)} onRefresh={loadDashboard} />
							{:else}
								<div class="th-card overflow-x-auto rounded-3xl border">
									<table class="w-full text-left text-xs">
										<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
											<tr><th class="px-4 py-3">Time</th><th class="px-4 py-3">Channel</th><th class="px-4 py-3">Recipient</th><th class="px-4 py-3">Summary</th><th class="px-4 py-3">Status</th></tr>
										</thead>
										<tbody class="divide-y" style="border-color: var(--th-border);">
											{#each logs as log}
												<tr>
													<td class="px-4 py-2 font-mono text-[10px]" style="color: var(--th-muted);">{log.created_at}</td>
													<td class="px-4 py-2 font-bold uppercase">{log.channel}</td>
													<td class="px-4 py-2 font-mono text-[11px]">{log.recipient}</td>
													<td class="px-4 py-2">{log.summary}</td>
													<td class="px-4 py-2"><span class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {log.status === 'sent' ? 'bg-emerald-500/15 text-emerald-700' : log.status === 'failed' ? 'bg-rose-500/15 text-rose-700' : 'bg-amber-500/15 text-amber-700'}">{log.status} ({log.provider})</span></td>
												</tr>
											{/each}
										</tbody>
									</table>
								</div>
							{/if}
						</div>
					</div>
				{/if}
			</div>
		{/if}
	</main>

	<footer class="th-card border-t py-6 text-xs" style="color: var(--th-muted);">
		<div class="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
			<div><strong style="color: var(--th-ink);">{hallName}</strong> · {hallAddress}</div>
			<div class="flex items-center gap-4">
				<span class="font-mono text-[10px] {serverOnline === 'online' ? 'text-emerald-600' : 'text-rose-600'}">● {serverOnline === 'online' ? 'Live Server Connected' : serverOnline}</span>
				<button type="button" onclick={() => go('admin')} class="opacity-65 hover:opacity-100 hover:underline">Owner</button>
			</div>
		</div>
	</footer>
</div>

{#if confirmedResult}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
		<div transition:scale={{ start: 0.96, duration: 200 }} class="th-card max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border p-6 shadow-2xl">
			<div class="flex items-start justify-between gap-4">
				<div>
					<h3 class="font-serif text-xl font-bold">Desk {confirmedResult.booking.seat_id} Confirmed!</h3>
					<div class="mt-1 flex items-center gap-2 text-xs font-mono">
						<span>{confirmedResult.booking.booking_code}</span>
						<button type="button" onclick={() => copyPassCode(confirmedResult.booking.booking_code)} class="th-muted-box inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold">
							{#if copiedCode}<Check class="h-3 w-3 text-emerald-600" />Copied{:else}<Copy class="h-3 w-3" />Copy{/if}
						</button>
					</div>
				</div>
				<button type="button" onclick={() => (confirmedResult = null)} class="th-muted-box rounded-xl border px-3 py-1.5 text-xs font-bold">Close</button>
			</div>
			<div class="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
				<div class="th-muted-box flex items-center justify-between rounded-xl border px-3 py-2">
					<span class="flex items-center gap-1.5 font-semibold"><MessageSquare class="h-3.5 w-3.5 text-emerald-600" />WhatsApp Pass</span>
					<strong class="uppercase">{confirmedResult.notifications.whatsappStatus}</strong>
				</div>
				<div class="th-muted-box flex items-center justify-between rounded-xl border px-3 py-2">
					<span class="flex items-center gap-1.5 font-semibold"><Smartphone class="h-3.5 w-3.5" style="color: var(--th-accent);" />SMS Alert</span>
					<strong class="uppercase">{confirmedResult.notifications.smsStatus}</strong>
				</div>
			</div>
			<img src={apiUrl(`/api/pass/${confirmedResult.booking.booking_code}`, true)} alt="Entry Pass" class="mt-4 h-auto w-full rounded-xl border" />
			<div class="mt-4 flex flex-wrap gap-2">
				<a href={`/api/pass/${confirmedResult.booking.booking_code}`} download={`${confirmedResult.booking.booking_code}-pass.png`} class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"><Download class="h-4 w-4" />Download PNG</a>
				<a href={confirmedResult.notifications.waMeFallbackUrl} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"><ExternalLink class="h-4 w-4" />Open WhatsApp</a>
			</div>
		</div>
	</div>
{/if}
