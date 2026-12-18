<script lang="ts">
	import { onMount } from 'svelte';
	import QRCode from 'qrcode';
	import FloorPlan, { type SeatLive } from '../src/lib/components/FloorPlan.svelte';
	import {
		PLANS,
		SEATS,
		SHIFTS,
		addDaysIso,
		calculatePrice,
		formatDisplayPhone,
		shiftsOverlap,
		type PlanType,
		type ShiftId
	} from '../src/lib/data/floorplan';
	import {
		validateName,
		validatePassword,
		validatePhone,
		validateStartDate
	} from '../src/lib/validation';
	import {
		AlertCircle,
		ArrowRight,
		BookOpen,
		Building2,
		CheckCircle2,
		Clock,
		Download,
		ExternalLink,
		LayoutGrid,
		Lock,
		LogOut,
		Menu,
		MessageSquare,
		PhoneCall,
		QrCode,
		ScanBarcode,
		ShieldCheck,
		Smartphone,
		Sparkles,
		Ticket,
		Trash2,
		UserCheck,
		UserPlus,
		Users,
		X,
		Zap
	} from '@lucide/svelte';

	type RouteTab = 'home' | 'book' | 'user' | 'admin';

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
		created_at: string;
	}

	interface UserRecord {
		name: string;
		phone: string;
		email: string;
		password: string;
		role: 'member' | 'admin';
	}

	interface OutboxLog {
		time: string;
		channel: 'whatsapp' | 'sms';
		recipient: string;
		summary: string;
		status: 'ready' | 'sent';
	}

	const LS_BOOKINGS = 'shb_bookings_v1';
	const LS_USERS = 'shb_users_v1';
	const LS_SESSION = 'shb_session_v1';
	const LS_ADMIN_PHONE = 'shb_admin_phone_v1';
	const LS_LOGS = 'shb_logs_v1';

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
				booking_code: `SHB-${today.slice(2, 4)}${today.slice(5, 7)}-${1010 + idx}`,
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

	let bookings = $state<BookingRecord[]>([]);
	let users = $state<UserRecord[]>([]);
	let currentUser = $state<UserRecord | null>(null);
	let adminPhone = $state('');
	let logs = $state<OutboxLog[]>([]);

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

	// User Portal Form
	let userMode = $state<'signup' | 'login'>('signup');
	let uName = $state('');
	let uPhone = $state('');
	let uEmail = $state('');
	let uPassword = $state('');
	let uConfirm = $state('');
	let userError = $state('');
	let userSuccess = $state('');

	// Admin Console Form
	let adminAuthTab = $state<'login' | 'resignup'>('login');
	let aName = $state('Study Hall Admin');
	let aPhone = $state('');
	let aPassword = $state('');
	let aConfirm = $state('');
	let aLoginPhone = $state('');
	let aLoginPassword = $state('');
	let aCurPhone = $state('');
	let aCurPassword = $state('');
	let adminError = $state('');
	let adminToast = $state('');
	let scanCode = $state('');
	let searchBooking = $state('');
	let adminTab = $state<'wiring' | 'bookings' | 'logs'>('bookings');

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

		syncHashToRoute();
		window.addEventListener('hashchange', syncHashToRoute);
		return () => window.removeEventListener('hashchange', syncHashToRoute);
	});

	function persistBookings(next: BookingRecord[]) {
		bookings = next;
		localStorage.setItem(LS_BOOKINGS, JSON.stringify(next));
	}

	function persistUsers(next: UserRecord[]) {
		users = next;
		localStorage.setItem(LS_USERS, JSON.stringify(next));
	}

	function addLog(entry: Omit<OutboxLog, 'time'>) {
		const next = [{ ...entry, time: new Date().toLocaleTimeString() }, ...logs].slice(0, 50);
		logs = next;
		localStorage.setItem(LS_LOGS, JSON.stringify(next));
	}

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

	let openCount = $derived(liveSeats.filter((s) => s.state !== 'occupied').length);
	let occupancyPct = $derived(Math.round(((SEATS.length - openCount) / SEATS.length) * 100));
	let previewPrice = $derived(calculatePrice(selectedShift, selectedPlan));
	let selectedShiftObj = $derived(SHIFTS.find((s) => s.id === selectedShift) ?? SHIFTS[2]);
	let computedDays = $derived(selectedPlan === 'daily' ? 1 : selectedPlan === 'weekly' ? 7 : 30);
	let computedEndDate = $derived(addDaysIso(selectedDate, computedDays));

	let hasAdmin = $derived(users.some((u) => u.role === 'admin'));
	let isAdmin = $derived(currentUser?.role === 'admin');
	let myBookings = $derived(
		currentUser
			? bookings.filter((b) => b.member_phone === currentUser?.phone)
			: []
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

	let nameCheck = $derived(memberName ? validateName(memberName) : { ok: true, error: undefined });
	let phoneCheck = $derived(memberPhone ? validatePhone(memberPhone) : { ok: true, error: undefined });
	let pwCheck = $derived(validatePassword(accountPassword));

	let uNameCheck = $derived(uName ? validateName(uName) : { ok: true, error: undefined });
	let uPhoneCheck = $derived(uPhone ? validatePhone(uPhone) : { ok: true, error: undefined });
	let uPwCheck = $derived(validatePassword(uPassword));
	let uPwMatch = $derived(!uConfirm || uPassword === uConfirm);

	let aPwCheck = $derived(validatePassword(aPassword));
	let aPwMatch = $derived(!aConfirm || aPassword === aConfirm);

	async function submitBooking(e: SubmitEvent) {
		e.preventDefault();
		bookingError = '';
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
				role: 'member'
			};
			persistUsers([...users, newUser]);
			currentUser = newUser;
			localStorage.setItem(LS_SESSION, newUser.phone);
		}

		// Check overlap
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

		const code = `SHB-${selectedDate.slice(2, 4)}${selectedDate.slice(5, 7)}-${Math.floor(1000 + Math.random() * 9000)}`;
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
				hall: 'Study Hall Booking',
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
			`*STUDY HALL BOOKING — SEAT PASS CONFIRMED*`,
			`Pass Code: *${b.booking_code}*`,
			`Member: ${b.member_name}`,
			`Desk: *${b.seat_id}* (${b.zone_label})`,
			`Shift: ${b.shift.toUpperCase()} · ₹${b.amount_inr}`,
			`Valid: ${b.start_date} to ${b.end_date}`
		].join('\n');
		return `https://wa.me/${b.member_phone}?text=${encodeURIComponent(text)}`;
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
				role: 'member'
			};
			persistUsers([...users, created]);
			currentUser = created;
			memberName = created.name;
			memberPhone = created.phone;
			localStorage.setItem(LS_SESSION, created.phone);
			userSuccess = 'Account created!';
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
		if (!nCheck.ok) {
			adminError = nCheck.error || 'Invalid name.';
			return;
		}
		const pCheck = validatePhone(aPhone);
		if (!pCheck.ok) {
			adminError = pCheck.error || 'Invalid WhatsApp phone.';
			return;
		}
		if (!aPwCheck.ok) {
			adminError = aPwCheck.error || 'Password does not meet security rules.';
			return;
		}
		if (aPassword !== aConfirm) {
			adminError = 'Passwords do not match.';
			return;
		}
		const adminUser: UserRecord = {
			name: nCheck.cleaned,
			phone: pCheck.normalized,
			email: '',
			password: aPassword,
			role: 'admin'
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
			role: 'admin'
		};
		persistUsers([...users.filter((u) => u.role !== 'admin'), updated]);
		adminPhone = pCheck.normalized;
		localStorage.setItem(LS_ADMIN_PHONE, pCheck.normalized);
		currentUser = updated;
		localStorage.setItem(LS_SESSION, updated.phone);
	}

	function checkInBooking(code?: string) {
		const target = (code ?? scanCode).trim().toUpperCase();
		if (!target) return;
		const found = bookings.find((b) => b.booking_code === target);
		if (!found) {
			adminError = `Pass ${target} not found.`;
			return;
		}
		persistBookings(
			bookings.map((b) => (b.booking_code === target ? { ...b, status: 'checked_in' } : b))
		);
		scanCode = '';
		adminToast = `Checked in ${found.seat_id} (${found.member_name})!`;
	}

	function cancelBooking(code: string) {
		persistBookings(
			bookings.map((b) => (b.booking_code === code ? { ...b, status: 'cancelled' } : b))
		);
		adminToast = `Cancelled ${code}.`;
	}

	function logout() {
		currentUser = null;
		localStorage.removeItem(LS_SESSION);
	}
</script>

<div class="flex min-h-screen flex-col bg-[#F7F6F2] text-[#0F1F1C]">
	<!-- Unified GitHub Pages Navigation -->
	<header class="sticky top-0 z-40 border-b border-stone-200/80 bg-white/85 backdrop-blur-xl">
		<div class="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
			<button type="button" onclick={() => go('home')} class="group flex items-center gap-3 text-left">
				<div class="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F1F1C] text-white shadow-sm transition-transform group-hover:scale-105">
					<BookOpen class="h-5 w-5 text-[#F0A97A]" />
				</div>
				<div>
					<div class="font-serif text-lg font-bold sm:text-xl">Study Hall Booking</div>
					<div class="hidden text-[10px] font-semibold tracking-widest text-stone-500 uppercase sm:block">
						135 Study Desks · 33'-9" × 50'-6" · Barcode Entry
					</div>
				</div>
			</button>

			<nav class="hidden items-center gap-1.5 md:flex">
				<button
					type="button"
					onclick={() => go('home')}
					class="rounded-xl px-3.5 py-2 text-sm font-semibold transition {route === 'home'
						? 'bg-stone-100 text-[#0F1F1C]'
						: 'text-stone-600 hover:bg-stone-100/70'}"
				>
					Home
				</button>
				<button
					type="button"
					onclick={() => go('book')}
					class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {route ===
					'book'
						? 'bg-[#C86D3B]/15 text-[#A75123]'
						: 'text-stone-700 hover:bg-stone-100/70'}"
				>
					<LayoutGrid class="h-4 w-4 text-[#C86D3B]" />
					<span>Live Hall Booking</span>
				</button>
				<button
					type="button"
					onclick={() => go('user')}
					class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {route ===
					'user'
						? 'bg-stone-100 text-[#0F1F1C]'
						: 'text-stone-700 hover:bg-stone-100/70'}"
				>
					{#if currentUser && currentUser.role !== 'admin'}
						<Ticket class="h-4 w-4 text-[#C86D3B]" />
						<span>My Passes ({currentUser.name.split(' ')[0]})</span>
					{:else}
						<UserCheck class="h-4 w-4 text-[#C86D3B]" />
						<span>User Portal</span>
					{/if}
				</button>
				<button
					type="button"
					onclick={() => go('admin')}
					class="ml-1 inline-flex items-center gap-1.5 rounded-xl bg-[#0F1F1C] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1B3530]"
				>
					<ShieldCheck class="h-4 w-4 text-[#F0A97A]" />
					<span>{hasAdmin ? 'Admin Console' : 'Admin Setup'}</span>
				</button>
				{#if currentUser}
					<button
						type="button"
						onclick={logout}
						class="ml-1 inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
					>
						<LogOut class="h-3.5 w-3.5" />
						<span>Sign Out</span>
					</button>
				{/if}
			</nav>

			<button
				type="button"
				onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
				class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white md:hidden"
				aria-label="Toggle Menu"
			>
				{#if mobileMenuOpen}<X class="h-5 w-5" />{:else}<Menu class="h-5 w-5" />{/if}
			</button>
		</div>

		{#if mobileMenuOpen}
			<div class="border-t border-stone-200 bg-white px-4 py-3 md:hidden">
				<div class="flex flex-col gap-1.5">
					<button type="button" onclick={() => go('home')} class="rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-stone-100">Home</button>
					<button type="button" onclick={() => go('book')} class="rounded-xl bg-[#C86D3B]/10 px-3 py-2 text-left text-sm font-bold text-[#A75123]">Live Hall Booking (135 Desks)</button>
					<button type="button" onclick={() => go('user')} class="rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-stone-100">User Portal &amp; Passes</button>
					<button type="button" onclick={() => go('admin')} class="rounded-xl bg-[#0F1F1C] px-3 py-2 text-left text-sm font-semibold text-white">Admin Console</button>
				</div>
			</div>
		{/if}
	</header>

	<main class="flex-1">
		{#if route === 'home'}
			<!-- HOMEPAGE DEMO + PASS ESTIMATOR -->
			<section class="relative overflow-hidden bg-[#0A1614] text-white">
				<div
					class="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(200,109,59,0.26),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(16,185,129,0.16),transparent_55%)]"
				></div>
				<div class="relative mx-auto grid max-w-[1440px] gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:items-center lg:px-8">
					<div class="lg:col-span-7">
						<div class="inline-flex items-center gap-3 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold backdrop-blur-md">
							<span class="relative flex h-2.5 w-2.5">
								<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
								<span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400"></span>
							</span>
							<span class="text-emerald-300">{openCount} / 135 Desks Open Today</span>
							<span class="hidden h-1.5 w-16 overflow-hidden rounded-full bg-white/15 sm:inline-block">
								<span class="block h-full rounded-full bg-emerald-400" style="width: {100 - occupancyPct}%"></span>
							</span>
						</div>

						<h1 class="mt-6 font-serif text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
							Deep Focus.<br />
							<span class="bg-gradient-to-r from-[#F3B082] via-[#F9D5BA] to-white bg-clip-text text-transparent">
								Reserved in 10 Seconds.
							</span>
						</h1>

						<p class="mt-5 max-w-xl text-sm leading-relaxed text-stone-300 sm:text-base">
							Study Hall Booking offers <strong class="text-white">135 quiet study desks</strong> inside a
							33'-9" × 50'-6" climate-controlled reading room. Explore the live layout or open
							<strong>Live Hall Booking</strong> to reserve your desk with WhatsApp &amp; SMS barcode passes.
						</p>

						<div class="mt-7 max-w-xl rounded-3xl border border-white/15 bg-white/8 p-4 backdrop-blur-xl sm:p-5">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="text-[11px] font-bold tracking-widest text-[#F3B082] uppercase">Interactive Pass Estimator</span>
								<span class="font-mono text-xs text-stone-300">{selectedShiftObj.timing}</span>
							</div>
							<div class="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
								{#each SHIFTS as s}
									<button
										type="button"
										onclick={() => (selectedShift = s.id)}
										class="rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-all {selectedShift ===
										s.id
											? 'bg-[#C86D3B] text-white shadow-md'
											: 'bg-white/5 text-stone-300 hover:bg-white/12'}"
									>
										<div class="truncate">{s.label.split(' ')[0]}</div>
										<div class="font-mono text-[10px] opacity-80">₹{s.monthlyInr}/mo</div>
									</button>
								{/each}
							</div>
							<div class="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
								<div class="inline-flex rounded-xl bg-black/30 p-1">
									{#each PLANS as p}
										<button
											type="button"
											onclick={() => (selectedPlan = p.id)}
											class="rounded-lg px-3 py-1.5 text-[11px] font-bold transition {selectedPlan === p.id
												? 'bg-white text-[#0A1614]'
												: 'text-stone-300 hover:text-white'}"
										>
											{p.id.toUpperCase()}
										</button>
									{/each}
								</div>
								<button
									type="button"
									onclick={() => go('book')}
									class="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-[#071311] shadow-lg transition hover:-translate-y-0.5 hover:bg-emerald-400"
								>
									<span>Live Hall Booking · ₹{previewPrice}</span>
									<ArrowRight class="h-4 w-4" />
								</button>
							</div>
						</div>
					</div>

					<div class="lg:col-span-5">
						<div class="rounded-3xl border border-white/15 bg-gradient-to-b from-white/12 to-white/5 p-6 shadow-2xl backdrop-blur-2xl">
							<div class="flex items-center justify-between border-b border-white/10 pb-4">
								<div>
									<div class="text-[10px] font-bold tracking-widest text-[#F3B082] uppercase">WhatsApp Instant Delivery</div>
									<div class="mt-0.5 font-serif text-xl font-bold">Digital Entry Pass</div>
								</div>
								<span class="rounded-full bg-emerald-500/20 px-3 py-1 font-mono text-[11px] font-bold text-emerald-300">LIVE PASS</span>
							</div>
							<div class="mt-4 space-y-2.5 rounded-2xl bg-[#07100E]/90 p-4 text-xs">
								<div class="flex justify-between"><span class="text-stone-400">Study Hall</span><span class="font-bold text-white">Study Hall Booking (PAX-135)</span></div>
								<div class="flex justify-between"><span class="text-stone-400">Shift &amp; Plan</span><span class="font-semibold text-white">{selectedShiftObj.label} · ₹{previewPrice}</span></div>
								<div class="relative mt-3 overflow-hidden rounded-xl bg-white px-4 py-3.5 text-[#0F1F1C]">
									<div class="scan-beam pointer-events-none absolute inset-x-0 top-1 h-0.5 bg-rose-500/80 shadow-[0_0_8px_#f43f5e]"></div>
									<div class="flex items-center justify-between">
										<div>
											<div class="font-mono text-[10px] font-bold text-stone-400">CODE128 + QR</div>
											<div class="font-mono text-sm font-bold tracking-wider">SHB-2612-8492</div>
										</div>
										<div class="flex items-center gap-0.5">
											{#each [3, 1, 2, 4, 1, 2, 3, 1, 2, 3, 1, 2, 4, 1] as w}
												<span class="inline-block h-8 bg-[#0F1F1C]" style="width: {w * 1.6}px"></span>
											{/each}
										</div>
									</div>
								</div>
							</div>
							<button
								type="button"
								onclick={() => go('book')}
								class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#C86D3B] px-4 py-3 text-xs font-bold text-white hover:bg-[#B45E2F]"
							>
								<span>Open Live Hall Booking</span>
								<ArrowRight class="h-4 w-4" />
							</button>
						</div>
					</div>
				</div>
			</section>

			<section class="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-8">
				<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
					<div class="rounded-3xl border border-stone-200/80 bg-white p-6">
						<Users class="h-5 w-5 text-emerald-700" />
						<h2 class="mt-3 font-serif text-lg font-bold">135 Study Desks Only</h2>
						<p class="mt-1 text-xs text-stone-500">Moving-chair open animation &amp; shuttered closed booked desks.</p>
					</div>
					<div class="rounded-3xl border border-stone-200/80 bg-white p-6">
						<Zap class="h-5 w-5 text-[#C86D3B]" />
						<h2 class="mt-3 font-serif text-lg font-bold">Power + Fiber Wi-Fi</h2>
						<p class="mt-1 text-xs text-stone-500">Dedicated power outlet at every desk with high-speed Wi-Fi.</p>
					</div>
					<div class="rounded-3xl border border-stone-200/80 bg-white p-6">
						<Building2 class="h-5 w-5 text-sky-700" />
						<h2 class="mt-3 font-serif text-lg font-bold">Reception &amp; Lift</h2>
						<p class="mt-1 text-xs text-stone-500">12'-9" × 12'-0" waiting lounge, lift, and clean washrooms.</p>
					</div>
					<div class="rounded-3xl border border-stone-200/80 bg-white p-6">
						<ShieldCheck class="h-5 w-5 text-[#C86D3B]" />
						<h2 class="mt-3 font-serif text-lg font-bold">WhatsApp + SMS Pass</h2>
						<p class="mt-1 text-xs text-stone-500">Instant QR &amp; Barcode Entry Pass ready for reception scan.</p>
					</div>
				</div>
			</section>

		{:else if route === 'book'}
			<!-- LIVE HALL BOOKING WEBAPP -->
			<div class="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
				<div class="mb-6 flex flex-col gap-5 rounded-3xl border border-stone-200/90 bg-white p-5 shadow-2xs lg:flex-row lg:items-end lg:justify-between">
					<div>
						<div class="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
							<span class="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
							<span>{openCount} / 135 STUDY DESKS OPEN</span>
						</div>
						<h1 class="mt-2 font-serif text-2xl font-bold sm:text-3xl">Live Hall Booking</h1>
						<p class="mt-0.5 text-xs text-stone-500">
							Tap any green or amber desk (#1–#135) on the Study Hall layout to animate &amp; reserve.
						</p>
					</div>

					<div class="grid gap-3 sm:grid-cols-3">
						<label class="block">
							<span class="mb-1 block text-[11px] font-bold text-stone-500 uppercase">Start Date</span>
							<input type="date" min={todayIso()} bind:value={selectedDate} class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold" />
						</label>
						<label class="block">
							<span class="mb-1 block text-[11px] font-bold text-stone-500 uppercase">Study Shift</span>
							<select bind:value={selectedShift} class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold">
								{#each SHIFTS as shift}<option value={shift.id}>{shift.label} ({shift.timing})</option>{/each}
							</select>
						</label>
						<label class="block">
							<span class="mb-1 block text-[11px] font-bold text-stone-500 uppercase">Duration</span>
							<select bind:value={selectedPlan} class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold">
								{#each PLANS as plan}<option value={plan.id}>{plan.label}</option>{/each}
							</select>
						</label>
					</div>
				</div>

				<div class="grid gap-6 lg:grid-cols-12 lg:items-start">
					<div class="lg:col-span-8">
						<FloorPlan seats={liveSeats} selectedSeatId={selectedSeat?.id ?? null} onSelect={(s) => { selectedSeat = s; bookingError = ''; }} />
					</div>

					<div class="lg:col-span-4 lg:sticky lg:top-20">
						<div class="rounded-3xl border border-stone-200/90 bg-white p-6 shadow-sm">
							<div class="flex items-center justify-between border-b border-stone-100 pb-4">
								<div>
									<div class="text-[11px] font-bold tracking-widest text-[#C86D3B] uppercase">Booking Checkout</div>
									<h2 class="mt-0.5 font-serif text-xl font-bold">{selectedSeat ? `Desk ${selectedSeat.id}` : 'Pick a Desk'}</h2>
								</div>
								<div class="text-right">
									<div class="font-mono text-2xl font-bold">₹{previewPrice}</div>
									<div class="text-[10px] font-bold text-stone-500 uppercase">{selectedPlan} PASS</div>
								</div>
							</div>

							{#if selectedSeat}
								<div class="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
									<div class="font-bold">{selectedSeat.zoneLabel}</div>
									<div class="mt-1 flex items-center gap-1.5 text-[11px] text-stone-600">
										<Clock class="h-3.5 w-3.5 text-emerald-700" />
										<span>Valid: {selectedDate} → {computedEndDate}</span>
									</div>
								</div>
							{:else}
								<div class="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-center text-xs text-stone-500">
									Select an open desk on the map to continue.
								</div>
							{/if}

							<form onsubmit={submitBooking} class="mt-4 space-y-4">
								<label class="block">
									<span class="mb-1 block text-xs font-bold">Full Name *</span>
									<input type="text" required bind:value={memberName} placeholder="e.g. Karthikeya Swaroop" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
									{#if !nameCheck.ok}<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600"><AlertCircle class="h-3 w-3" /> {nameCheck.error}</span>{/if}
								</label>

								<label class="block">
									<span class="mb-1 block text-xs font-bold">Active WhatsApp &amp; SMS Number *</span>
									<input type="tel" required bind:value={memberPhone} placeholder="10-digit mobile (starts with 6–9)" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-sm" />
									{#if !phoneCheck.ok}<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600"><AlertCircle class="h-3 w-3" /> {phoneCheck.error}</span>{/if}
								</label>

								{#if !currentUser}
									<div class="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
										<label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
											<input type="checkbox" bind:checked={createAccount} class="h-4 w-4 accent-[#0F1F1C]" />
											<span>Save my Member Account</span>
										</label>
										{#if createAccount}
											<input type="password" required bind:value={accountPassword} placeholder="8+ chars, Upper, Lower, Number" class="mt-2.5 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs" />
										{/if}
									</div>
								{/if}

								{#if bookingError}
									<div class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">{bookingError}</div>
								{/if}

								<button type="submit" disabled={!selectedSeat} class="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0F1F1C] px-4 py-3.5 text-sm font-bold text-white hover:bg-[#1B3530] disabled:opacity-50">
									<Sparkles class="h-4 w-4 text-[#F0A97A]" />
									<span>{selectedSeat ? `Confirm ${selectedSeat.id} · ₹${previewPrice}` : 'Select a Desk to Book'}</span>
								</button>
							</form>
						</div>
					</div>
				</div>
			</div>

		{:else if route === 'user'}
			<!-- USER PORTAL -->
			<div class="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
				{#if currentUser}
					<div class="mb-6 flex flex-col gap-4 rounded-3xl border border-stone-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<div class="text-[11px] font-bold text-[#C86D3B] uppercase">Member Account</div>
							<h1 class="mt-1 font-serif text-2xl font-bold">Welcome, {currentUser.name}</h1>
							<p class="font-mono text-xs text-stone-500">{formatDisplayPhone(currentUser.phone)}</p>
						</div>
						<button type="button" onclick={() => go('book')} class="inline-flex items-center gap-2 rounded-2xl bg-[#0F1F1C] px-5 py-3 text-sm font-bold text-white">
							<Ticket class="h-4 w-4 text-[#F0A97A]" />
							<span>Book a Desk</span>
						</button>
					</div>

					<h2 class="mb-4 font-serif text-xl font-bold">My Seat Passes ({myBookings.length})</h2>
					{#if myBookings.length === 0}
						<div class="rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center text-xs text-stone-500">
							No passes booked under this number yet. Open <strong>Live Hall Booking</strong> to reserve a desk.
						</div>
					{:else}
						<div class="grid gap-4 md:grid-cols-2">
							{#each myBookings as b}
								<div class="rounded-3xl border border-stone-200 bg-white p-5">
									<div class="flex justify-between">
										<div>
											<div class="font-mono text-xs font-bold text-[#C86D3B]">{b.booking_code}</div>
											<div class="font-serif text-lg font-bold">Desk {b.seat_id} · {b.zone_label}</div>
											<div class="text-xs text-stone-500">{b.shift.toUpperCase()} · ₹{b.amount_inr} · {b.start_date} → {b.end_date}</div>
										</div>
										<span class="h-fit rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-800 uppercase">{b.status}</span>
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
					<div class="mx-auto max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
						<div class="flex gap-1.5 rounded-2xl bg-stone-100 p-1">
							<button type="button" onclick={() => { userMode = 'signup'; userError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {userMode === 'signup' ? 'bg-[#0F1F1C] text-white' : 'text-stone-600'}">Member Sign Up</button>
							<button type="button" onclick={() => { userMode = 'login'; userError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {userMode === 'login' ? 'bg-[#0F1F1C] text-white' : 'text-stone-600'}">Login</button>
						</div>
						<h1 class="mt-5 font-serif text-2xl font-bold">{userMode === 'signup' ? 'Create Member Account' : 'Member Sign In'}</h1>
						<form onsubmit={handleUserAuth} class="mt-4 space-y-3.5">
							{#if userMode === 'signup'}
								<input type="text" required bind:value={uName} placeholder="Full Name" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
								{#if !uNameCheck.ok}<p class="text-[11px] text-rose-600">{uNameCheck.error}</p>{/if}
							{/if}
							<input type="tel" required bind:value={uPhone} placeholder="10-digit WhatsApp mobile (6–9...)" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-sm" />
							{#if !uPhoneCheck.ok}<p class="text-[11px] text-rose-600">{uPhoneCheck.error}</p>{/if}
							<input type="password" required bind:value={uPassword} placeholder="Password (8+ chars, Upper, Lower, Number)" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
							{#if userMode === 'signup'}
								<input type="password" required bind:value={uConfirm} placeholder="Confirm Password" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
								{#if !uPwMatch}<p class="text-[11px] text-rose-600">Passwords do not match.</p>{/if}
							{/if}
							{#if userError}<div class="rounded-xl bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">{userError}</div>{/if}
							{#if userSuccess}<div class="rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-800">{userSuccess}</div>{/if}
							<button type="submit" class="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0F1F1C] px-4 py-3 text-sm font-bold text-white">
								<UserPlus class="h-4 w-4 text-[#F0A97A]" />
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
					<div class="mx-auto max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
						<div class="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
							<ShieldCheck class="h-3.5 w-3.5" />
							<span>ONE-TIME ADMIN SETUP</span>
						</div>
						<h1 class="mt-3 font-serif text-2xl font-bold">Register Hall Admin</h1>
						<form onsubmit={handleAdminSetup} class="mt-4 space-y-3.5">
							<input type="text" required bind:value={aName} placeholder="Admin Name" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
							<input type="tel" required bind:value={aPhone} placeholder="Admin 10-digit WhatsApp phone" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-sm" />
							<input type="password" required bind:value={aPassword} placeholder="8+ chars, Upper, Lower, Number" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
							<input type="password" required bind:value={aConfirm} placeholder="Confirm Password" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
							{#if !aPwMatch}<p class="text-[11px] text-rose-600">Passwords do not match.</p>{/if}
							{#if adminError}<div class="rounded-xl bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">{adminError}</div>{/if}
							<button type="submit" class="w-full rounded-2xl bg-[#0F1F1C] px-4 py-3 text-sm font-bold text-white">Complete Admin Setup</button>
						</form>
					</div>
				{:else if !isAdmin}
					<div class="mx-auto max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
						<div class="flex gap-1.5 rounded-2xl bg-stone-100 p-1">
							<button type="button" onclick={() => { adminAuthTab = 'login'; adminError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'login' ? 'bg-[#0F1F1C] text-white' : 'text-stone-600'}">Admin Sign In</button>
							<button type="button" onclick={() => { adminAuthTab = 'resignup'; adminError = ''; }} class="flex-1 rounded-xl py-2 text-xs font-bold {adminAuthTab === 'resignup' ? 'bg-[#0F1F1C] text-white' : 'text-stone-600'}">Admin Re-Signup</button>
						</div>
						{#if adminAuthTab === 'login'}
							<h1 class="mt-4 font-serif text-2xl font-bold">Admin Sign In</h1>
							<form onsubmit={handleAdminLogin} class="mt-4 space-y-3.5">
								<input type="tel" required bind:value={aLoginPhone} placeholder="Admin 10-digit phone" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-sm" />
								<input type="password" required bind:value={aLoginPassword} placeholder="Password" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm" />
								{#if adminError}<div class="rounded-xl bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">{adminError}</div>{/if}
								<button type="submit" class="w-full rounded-2xl bg-[#0F1F1C] px-4 py-3 text-sm font-bold text-white">Open Admin Console</button>
							</form>
						{:else}
							<h1 class="mt-4 font-serif text-2xl font-bold">Admin Re-Signup</h1>
							<form onsubmit={handleAdminResignup} class="mt-4 space-y-3">
								<input type="tel" required bind:value={aCurPhone} placeholder="Current Admin phone" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs" />
								<input type="password" required bind:value={aCurPassword} placeholder="Current Admin password" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs" />
								<hr class="border-stone-200" />
								<input type="text" required bind:value={aName} placeholder="New Admin Name" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs" />
								<input type="tel" required bind:value={aPhone} placeholder="New Admin 10-digit WhatsApp phone" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs" />
								<input type="password" required bind:value={aPassword} placeholder="New Password (8+ chars, Upper, Lower, Number)" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs" />
								<input type="password" required bind:value={aConfirm} placeholder="Confirm New Password" class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs" />
								{#if adminError}<div class="rounded-xl bg-rose-50 p-2.5 text-xs font-semibold text-rose-800">{adminError}</div>{/if}
								<button type="submit" class="w-full rounded-2xl bg-[#C86D3B] px-4 py-3 text-sm font-bold text-white">Re-Signup Admin</button>
							</form>
						{/if}
					</div>
				{:else}
					<div class="mb-6 flex flex-wrap items-center justify-between gap-4">
						<div>
							<div class="text-[11px] font-bold text-[#C86D3B] uppercase">Study Hall Booking · Admin</div>
							<h1 class="font-serif text-2xl font-bold sm:text-3xl">Admin &amp; Reception Console</h1>
						</div>
						<div class="flex gap-2">
							<button type="button" onclick={() => (adminTab = 'bookings')} class="rounded-xl px-4 py-2 text-xs font-bold {adminTab === 'bookings' ? 'bg-[#0F1F1C] text-white' : 'bg-white border border-stone-200'}">Bookings ({bookings.length})</button>
							<button type="button" onclick={() => (adminTab = 'logs')} class="rounded-xl px-4 py-2 text-xs font-bold {adminTab === 'logs' ? 'bg-[#0F1F1C] text-white' : 'bg-white border border-stone-200'}">Outbox ({logs.length})</button>
						</div>
					</div>
					{#if adminToast}<div class="mb-4 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-900">{adminToast}</div>{/if}
					{#if adminError}<div class="mb-4 rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-900">{adminError}</div>{/if}

					{#if adminTab === 'bookings'}
						<div class="mb-4 flex flex-wrap gap-2 rounded-2xl border border-stone-200 bg-white p-4">
							<input type="text" bind:value={scanCode} placeholder="Enter Pass Code to Check In..." class="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs" />
							<button type="button" onclick={() => checkInBooking()} class="rounded-xl bg-[#0F1F1C] px-4 py-2 text-xs font-bold text-white">Check In</button>
							<input type="search" bind:value={searchBooking} placeholder="Filter name/seat..." class="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs" />
						</div>
						<div class="overflow-x-auto rounded-3xl border border-stone-200 bg-white">
							<table class="w-full text-left text-xs">
								<thead class="border-b border-stone-200 bg-stone-50 text-[11px] font-bold text-stone-500 uppercase">
									<tr><th class="px-4 py-3">Pass</th><th class="px-4 py-3">Desk</th><th class="px-4 py-3">Member</th><th class="px-4 py-3">Status</th><th class="px-4 py-3 text-right">Actions</th></tr>
								</thead>
								<tbody class="divide-y divide-stone-100">
									{#each filteredBookings as b}
										<tr>
											<td class="px-4 py-3 font-mono font-bold">{b.booking_code}</td>
											<td class="px-4 py-3 font-mono font-bold text-[#C86D3B]">{b.seat_id}</td>
											<td class="px-4 py-3"><div class="font-bold">{b.member_name}</div><div class="font-mono text-[11px] text-stone-500">{formatDisplayPhone(b.member_phone)}</div></td>
											<td class="px-4 py-3"><span class="rounded-full bg-stone-100 px-2.5 py-0.5 text-[10px] font-bold uppercase">{b.status}</span></td>
											<td class="px-4 py-3 text-right">
												{#if b.status === 'confirmed'}<button type="button" onclick={() => checkInBooking(b.booking_code)} class="mr-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white">Check In</button>{/if}
												{#if b.status !== 'cancelled'}<button type="button" onclick={() => cancelBooking(b.booking_code)} class="rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700">Cancel</button>{/if}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{:else}
						<div class="space-y-2 rounded-3xl border border-stone-200 bg-white p-4 text-xs">
							{#each logs as log}
								<div class="flex justify-between border-b border-stone-100 pb-2">
									<div><strong class="uppercase">{log.channel}</strong> → <span class="font-mono">{log.recipient}</span> · {log.summary}</div>
									<span class="font-mono text-stone-400">{log.time}</span>
								</div>
							{:else}
								<p class="text-stone-500">No alerts sent yet.</p>
							{/each}
						</div>
					{/if}
				{/if}
			</div>
		{/if}
	</main>

	<footer class="border-t border-stone-200/80 bg-white py-6 text-xs text-stone-500">
		<div class="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-3 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
			<div><strong class="text-[#0F1F1C]">Study Hall Booking</strong> · 135 Study Desks · 33'-9" × 50'-6"</div>
			<div class="flex gap-4 font-medium">
				<button type="button" onclick={() => go('home')} class="hover:text-[#0F1F1C]">Home</button>
				<button type="button" onclick={() => go('book')} class="hover:text-[#0F1F1C]">Live Hall Booking</button>
				<button type="button" onclick={() => go('user')} class="hover:text-[#0F1F1C]">User Portal</button>
				<button type="button" onclick={() => go('admin')} class="hover:text-[#0F1F1C]">Admin Console</button>
			</div>
		</div>
	</footer>
</div>

{#if confirmedBooking}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
		<div class="w-full max-w-lg rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
			<div class="flex items-start justify-between">
				<div class="flex items-center gap-3">
					<CheckCircle2 class="h-8 w-8 text-emerald-600" />
					<div>
						<h3 class="font-serif text-xl font-bold">Desk {confirmedBooking.seat_id} Reserved!</h3>
						<p class="font-mono text-xs text-stone-500">Pass: {confirmedBooking.booking_code}</p>
					</div>
				</div>
				<button type="button" onclick={() => (confirmedBooking = null)} class="rounded-xl border border-stone-200 px-3 py-1 text-xs font-bold">Close</button>
			</div>
			<div class="mt-4 flex items-center gap-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
				{#if confirmedQrUrl}<img src={confirmedQrUrl} alt="Entry Pass QR" class="h-28 w-28 rounded-xl bg-white p-1" />{/if}
				<div class="space-y-1 text-xs">
					<div class="font-bold text-[#0F1F1C]">{confirmedBooking.member_name}</div>
					<div class="font-mono text-stone-500">{formatDisplayPhone(confirmedBooking.member_phone)}</div>
					<div>{confirmedBooking.zone_label}</div>
					<div class="font-mono font-bold text-emerald-700">{confirmedBooking.start_date} → {confirmedBooking.end_date}</div>
				</div>
			</div>
			<div class="mt-4 flex flex-wrap gap-2">
				<a href={waLink(confirmedBooking)} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white">
					<ExternalLink class="h-4 w-4" />
					<span>Send Pass on WhatsApp</span>
				</a>
				<a href={`sms:${confirmedBooking.member_phone}?body=${encodeURIComponent(`Study Hall Booking: Desk ${confirmedBooking.seat_id} confirmed. Pass ${confirmedBooking.booking_code}`)}`} class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-4 py-2.5 text-xs font-bold">
					<Smartphone class="h-4 w-4 text-[#C86D3B]" />
					<span>Send SMS Alert</span>
				</a>
			</div>
		</div>
	</div>
{/if}
