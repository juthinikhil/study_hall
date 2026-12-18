<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import LocalAiGuide from '#lib/components/LocalAiGuide.svelte';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { validateName, validatePassword, validatePhone } from '#lib/validation';
	import {
		AlertCircle,
		CheckCircle2,
		Lock,
		MessageSquare,
		PhoneCall,
		QrCode,
		RefreshCw,
		ScanBarcode,
		Send,
		Settings,
		ShieldCheck,
		Smartphone,
		Trash2,
		Unlink,
		Users
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// One-Time Setup / Login states
	let setupName = $state('Swaroop Study Hall Admin');
	let setupPhone = $state('');
	let setupPassword = $state('');
	let setupConfirm = $state('');
	let startWaPairing = $state(true);

	let loginPhone = $state('');
	let loginPassword = $state('');
	let adminAuthTab = $state<'login' | 'resignup'>('login');
	let resignupCurrentPhone = $state('');
	let resignupCurrentPassword = $state('');
	let resignupName = $state('Swaroop Study Hall Admin');
	let resignupPhone = $state('');
	let resignupPassword = $state('');
	let resignupConfirm = $state('');
	let authLoading = $state(false);
	let authError = $state('');

	let setupNameCheck = $derived(setupName ? validateName(setupName) : { ok: true, error: undefined });
	let setupPhoneCheck = $derived(
		setupPhone ? validatePhone(setupPhone) : { ok: true, error: undefined }
	);
	let setupPwCheck = $derived(validatePassword(setupPassword));
	let setupPwMatch = $derived(!setupConfirm || setupPassword === setupConfirm);
	let loginPhoneCheck = $derived(
		loginPhone ? validatePhone(loginPhone) : { ok: true, error: undefined }
	);

	// Admin Dashboard state
	let activeTab = $state<'wiring' | 'bookings' | 'logs'>('wiring');
	let loadingDashboard = $state(false);
	let settings = $state<Record<string, string>>({});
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
		totalRevenueInr: 0
	});

	let waPairPhone = $state('');
	let testPhone = $state('');
	let scanCode = $state('');
	let searchBooking = $state('');
	let actionToast = $state('');
	let actionError = $state('');
	let saving = $state(false);

	let pollTimer: ReturnType<typeof setInterval> | null = null;

	function showToast(msg: string) {
		actionToast = msg;
		actionError = '';
		setTimeout(() => {
			if (actionToast === msg) actionToast = '';
		}, 4500);
	}

	async function loadDashboard() {
		if (!data.isAdmin) return;
		loadingDashboard = true;
		try {
			const res = await fetch('/api/admin');
			if (res.ok) {
				const payload = await res.json();
				settings = payload.settings;
				waStatus = payload.waStatus;
				bookings = payload.bookings;
				logs = payload.logs;
				stats = payload.stats;
				if (!waPairPhone) waPairPhone = settings.admin_phone || '';
				if (!testPhone) testPhone = settings.admin_phone || '';
			}
		} finally {
			loadingDashboard = false;
		}
	}

	async function pollWaStatus() {
		if (!data.isAdmin) return;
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

	onMount(() => {
		if (data.isAdmin) {
			loadDashboard();
			pollTimer = setInterval(() => {
				if (['connecting', 'qr', 'pairing'].includes(waStatus.state)) {
					pollWaStatus();
				}
			}, 3000);
		}
	});

	onDestroy(() => {
		if (pollTimer) clearInterval(pollTimer);
	});

	async function handleSetupAdmin(e: SubmitEvent) {
		e.preventDefault();
		authError = '';
		const nCheck = validateName(setupName);
		if (!nCheck.ok) {
			authError = nCheck.error || 'Invalid admin name.';
			return;
		}
		const pCheck = validatePhone(setupPhone);
		if (!pCheck.ok) {
			authError = pCheck.error || 'Invalid WhatsApp phone number.';
			return;
		}
		if (!setupPwCheck.ok) {
			authError = setupPwCheck.error || 'Password does not meet security rules.';
			return;
		}
		if (setupPassword !== setupConfirm) {
			authError = 'Passwords do not match.';
			return;
		}

		authLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'setup_admin',
					name: nCheck.cleaned,
					phone: pCheck.normalized,
					password: setupPassword,
					startWaPairing
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				authError = payload.error || 'Setup failed';
				return;
			}
			window.location.reload();
		} finally {
			authLoading = false;
		}
	}

	async function handleAdminLogin(e: SubmitEvent) {
		e.preventDefault();
		authError = '';
		const pCheck = validatePhone(loginPhone);
		if (!pCheck.ok) {
			authError = pCheck.error || 'Invalid phone number.';
			return;
		}
		authLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'login',
					phone: pCheck.normalized,
					password: loginPassword
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				authError = payload.error || 'Login failed';
				return;
			}
			if (payload.user?.role !== 'admin') {
				authError = 'This account is a member account, not the hall admin.';
				return;
			}
			window.location.reload();
		} finally {
			authLoading = false;
		}
	}

	async function handleResignupAdmin(e: SubmitEvent) {
		e.preventDefault();
		authError = '';
		const nCheck = validateName(resignupName);
		if (!nCheck.ok) {
			authError = nCheck.error || 'Invalid admin name.';
			return;
		}
		const pCheck = validatePhone(resignupPhone);
		if (!pCheck.ok) {
			authError = pCheck.error || 'Invalid new WhatsApp phone number.';
			return;
		}
		const pwCheck = validatePassword(resignupPassword);
		if (!pwCheck.ok) {
			authError = pwCheck.error || 'New password does not meet security rules.';
			return;
		}
		if (resignupPassword !== resignupConfirm) {
			authError = 'New passwords do not match.';
			return;
		}

		authLoading = true;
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
					password: resignupPassword,
					startWaPairing: false
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				authError = payload.error || 'Admin re-signup failed';
				return;
			}
			window.location.reload();
		} finally {
			authLoading = false;
		}
	}

	async function saveAllSettings() {
		if (settings.admin_phone) {
			const pCheck = validatePhone(settings.admin_phone, settings.default_country_code || '91');
			if (!pCheck.ok) {
				actionError = `Admin Alert Phone: ${pCheck.error}`;
				return;
			}
		}
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'save_settings', settings })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Failed saving settings';
				return;
			}
			settings = payload.settings;
			showToast('WhatsApp & SMS settings saved!');
		} finally {
			saving = false;
		}
	}

	async function requestPairingCode() {
		const pCheck = validatePhone(waPairPhone, settings.default_country_code || '91');
		if (!pCheck.ok) {
			actionError = pCheck.error || 'Enter a valid WhatsApp phone number.';
			return;
		}
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_pair_phone', phone: pCheck.normalized })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Could not start WhatsApp pairing';
				return;
			}
			waStatus = payload.waStatus;
			settings.admin_phone = payload.adminPhone;
			showToast('Pairing code requested! Enter it in WhatsApp → Linked Devices on your phone.');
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
			waStatus = payload.waStatus;
			showToast('QR Code ready — scan with WhatsApp Linked Devices.');
		} finally {
			saving = false;
		}
	}

	async function disconnectWa() {
		saving = true;
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_disconnect' })
			});
			const payload = await res.json();
			waStatus = payload.waStatus;
			showToast('WhatsApp device unlinked.');
		} finally {
			saving = false;
		}
	}

	async function sendTestAlert() {
		const rawPhone = testPhone || settings.admin_phone;
		const pCheck = validatePhone(rawPhone, settings.default_country_code || '91');
		if (!pCheck.ok) {
			actionError = `Test Recipient: ${pCheck.error}`;
			return;
		}
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'test_alert', phone: pCheck.normalized })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Test alert failed';
				return;
			}
			showToast(`Test Pass ${payload.testCode} dispatched! Check Outbox Logs & your phone.`);
			await loadDashboard();
		} finally {
			saving = false;
		}
	}

	async function handleCheckin(codeToUse?: string) {
		const code = (codeToUse ?? scanCode).trim().toUpperCase();
		if (!code) return;
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'checkin', bookingCode: code })
		});
		const payload = await res.json();
		if (!res.ok) {
			actionError = payload.error || 'Check-in failed';
			return;
		}
		scanCode = '';
		showToast(`Checked in Desk ${payload.booking.seat_id} (${payload.booking.member_name})!`);
		await loadDashboard();
	}

	async function resendPass(code: string) {
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'resend_pass', bookingCode: code })
		});
		if (res.ok) {
			showToast(`Re-sent WhatsApp Barcode Pass & SMS for ${code}`);
			await loadDashboard();
		}
	}

	async function cancelBooking(code: string) {
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'cancel_booking', bookingCode: code })
		});
		if (res.ok) {
			showToast(`Cancelled ${code}. Desk is now free.`);
			await loadDashboard();
		}
	}

	async function clearDemoBookings() {
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'clear_demo' })
		});
		if (res.ok) {
			showToast('Sample bookings cleared.');
			await loadDashboard();
		}
	}

	let filteredBookings = $derived(
		searchBooking.trim()
			? bookings.filter((b) =>
					`${b.booking_code} ${b.member_name} ${b.member_phone} ${b.seat_id}`
						.toLowerCase()
						.includes(searchBooking.trim().toLowerCase())
				)
			: bookings
	);
</script>

<div class="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
	{#if !data.hasAdmin}
		<!-- ONE-TIME OWNER/ADMIN REGISTRATION -->
		<div class="mx-auto max-w-4xl">
			<div class="grid gap-6 lg:grid-cols-12">
				<div class="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7 lg:col-span-7">
					<div class="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
						<ShieldCheck class="h-3.5 w-3.5" />
						<span>ONE-TIME ADMIN REGISTRATION</span>
					</div>
					<h1 class="mt-3 font-serif text-2xl font-bold text-[#0F1F1C]">
						Register Hall Owner &amp; Wire WhatsApp
					</h1>
					<p class="mt-1 text-xs text-stone-500">
						Admin registration runs <strong>once only</strong> and locks permanently once created.
					</p>

					<form onsubmit={handleSetupAdmin} class="mt-5 space-y-4">
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Hall Owner / Admin Name *</span>
							<input
								type="text"
								required
								bind:value={setupName}
								class="w-full rounded-xl border bg-stone-50 px-3.5 py-2.5 text-sm focus:bg-white focus:outline-none {!setupNameCheck.ok
									? 'border-rose-400'
									: 'border-stone-200 focus:border-[#C86D3B]'}"
							/>
							{#if !setupNameCheck.ok}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> {setupNameCheck.error}
								</span>
							{/if}
						</label>

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Admin WhatsApp Phone Number *</span>
							<input
								type="tel"
								required
								bind:value={setupPhone}
								placeholder="10-digit mobile (starts with 6–9)"
								class="w-full rounded-xl border bg-stone-50 px-3.5 py-2.5 font-mono text-sm focus:bg-white focus:outline-none {!setupPhoneCheck.ok
									? 'border-rose-400'
									: 'border-stone-200 focus:border-[#C86D3B]'}"
							/>
							{#if !setupPhoneCheck.ok}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> {setupPhoneCheck.error}
								</span>
							{/if}
						</label>

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Admin Password *</span>
							<input
								type="password"
								required
								bind:value={setupPassword}
								placeholder="8+ chars, Uppercase, Lowercase & Number"
								class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm focus:border-[#C86D3B] focus:bg-white focus:outline-none"
							/>
						</label>

						<div class="rounded-2xl border border-stone-200 bg-stone-50 p-3">
							<div class="flex gap-1.5">
								{#each [1, 2, 3, 4] as step}
									<div
										class="h-1.5 flex-1 rounded-full transition {setupPwCheck.score >= step
											? setupPwCheck.score >= 4
												? 'bg-emerald-500'
												: 'bg-amber-500'
											: 'bg-stone-200'}"
									></div>
								{/each}
							</div>
							<div class="mt-2 grid grid-cols-2 gap-1 text-[11px]">
								<span class={setupPwCheck.rules.minLength ? 'font-semibold text-emerald-700' : 'text-stone-400'}>
									✓ 8+ characters
								</span>
								<span class={setupPwCheck.rules.hasUpper ? 'font-semibold text-emerald-700' : 'text-stone-400'}>
									✓ Uppercase (A–Z)
								</span>
								<span class={setupPwCheck.rules.hasLower ? 'font-semibold text-emerald-700' : 'text-stone-400'}>
									✓ Lowercase (a–z)
								</span>
								<span class={setupPwCheck.rules.hasDigit ? 'font-semibold text-emerald-700' : 'text-stone-400'}>
									✓ Number (0–9)
								</span>
							</div>
						</div>

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Confirm Admin Password *</span>
							<input
								type="password"
								required
								bind:value={setupConfirm}
								placeholder="Re-enter password"
								class="w-full rounded-xl border bg-stone-50 px-3.5 py-2.5 text-sm focus:bg-white focus:outline-none {!setupPwMatch
									? 'border-rose-400'
									: 'border-stone-200 focus:border-[#C86D3B]'}"
							/>
							{#if !setupPwMatch}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> Passwords do not match.
								</span>
							{/if}
						</label>

						<label class="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs font-semibold">
							<input type="checkbox" bind:checked={startWaPairing} class="h-4 w-4 accent-[#0F1F1C]" />
							<span>Immediately generate my 8-digit WhatsApp Pairing Code</span>
						</label>

						{#if authError}
							<div class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
								{authError}
							</div>
						{/if}

						<button
							type="submit"
							disabled={authLoading}
							class="w-full rounded-2xl bg-[#0F1F1C] px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#1B3530]"
						>
							{authLoading ? 'Locking Admin & Initializing WhatsApp...' : 'Complete One-Time Admin Setup'}
						</button>
					</form>
				</div>

				<div class="rounded-3xl bg-[#0F1F1C] p-6 text-white sm:p-7 lg:col-span-5">
					<h2 class="font-serif text-xl font-bold text-[#F0A97A]">
						One-Time Registration Security
					</h2>
					<ol class="mt-4 space-y-3 text-xs leading-relaxed text-stone-300">
						<li>
							<strong class="text-white">Single Admin Lock:</strong> Once created, new admin
							registrations are permanently blocked in SQLite. Only this owner account can access
							`/admin`.
						</li>
						<li>
							<strong class="text-white">Strict Validation:</strong> Mobile numbers must be valid
							10-digit numbers (starting 6–9) and passwords require uppercase, lowercase, and numbers.
						</li>
						<li>
							<strong class="text-white">Instant WhatsApp Link:</strong> Next screen gives your
							8-digit pairing code (or QR) to connect WhatsApp in 30 seconds.
						</li>
					</ol>
				</div>
			</div>
		</div>
	{:else if !data.isAdmin}
		<!-- ADMIN SIGN IN OR VERIFIED RE-SIGNUP -->
		<div class="mx-auto max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7">
			<div class="flex gap-1.5 rounded-2xl bg-stone-100 p-1">
				<button
					type="button"
					onclick={() => {
						adminAuthTab = 'login';
						authError = '';
					}}
					class="flex-1 rounded-xl py-2 text-xs font-bold transition {adminAuthTab === 'login'
						? 'bg-[#0F1F1C] text-white shadow-xs'
						: 'text-stone-600'}"
				>
					Admin Sign In
				</button>
				<button
					type="button"
					onclick={() => {
						adminAuthTab = 'resignup';
						authError = '';
					}}
					class="flex-1 rounded-xl py-2 text-xs font-bold transition {adminAuthTab === 'resignup'
						? 'bg-[#0F1F1C] text-white shadow-xs'
						: 'text-stone-600'}"
				>
					Admin Re-Signup
				</button>
			</div>

			{#if adminAuthTab === 'login'}
				<div class="mt-4 inline-flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1 text-[11px] font-bold text-[#0F1F1C]">
					<Lock class="h-3.5 w-3.5 text-[#C86D3B]" />
					<span>SWAROOP STUDY HALL · ADMIN PORTAL</span>
				</div>
				<h1 class="mt-3 font-serif text-2xl font-bold">Admin Console Sign In</h1>
				<p class="mt-1 text-xs text-stone-500">
					Sign in with the registered Admin mobile number and password.
				</p>

				<form onsubmit={handleAdminLogin} class="mt-5 space-y-4">
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Admin Phone Number</span>
						<input
							type="tel"
							required
							bind:value={loginPhone}
							placeholder="10-digit registered mobile"
							class="w-full rounded-xl border bg-stone-50 px-3.5 py-2.5 font-mono text-sm focus:bg-white focus:outline-none {!loginPhoneCheck.ok
								? 'border-rose-400'
								: 'border-stone-200 focus:border-[#C86D3B]'}"
						/>
						{#if !loginPhoneCheck.ok}
							<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
								<AlertCircle class="h-3 w-3" /> {loginPhoneCheck.error}
							</span>
						{/if}
					</label>
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Password</span>
						<input
							type="password"
							required
							bind:value={loginPassword}
							class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm focus:border-[#C86D3B] focus:bg-white focus:outline-none"
						/>
					</label>
					{#if authError}
						<div class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
							{authError}
						</div>
					{/if}
					<button
						type="submit"
						disabled={authLoading}
						class="w-full rounded-2xl bg-[#0F1F1C] px-4 py-3.5 text-sm font-bold text-white hover:bg-[#1B3530]"
					>
						{authLoading ? 'Signing in...' : 'Open Admin Console'}
					</button>
				</form>
			{:else}
				<h1 class="mt-4 font-serif text-2xl font-bold">Re-Signup / Transfer Admin</h1>
				<p class="mt-1 text-xs text-stone-500">
					Verify your current Admin phone &amp; password to re-register the Admin account with a new number or password.
				</p>

				<form onsubmit={handleResignupAdmin} class="mt-4 space-y-3">
					<input
						type="tel"
						required
						bind:value={resignupCurrentPhone}
						placeholder="Current Admin 10-digit phone"
						class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 font-mono text-xs"
					/>
					<input
						type="password"
						required
						bind:value={resignupCurrentPassword}
						placeholder="Current Admin password"
						class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs"
					/>
					<hr class="border-stone-200" />
					<input
						type="text"
						required
						bind:value={resignupName}
						placeholder="New Admin Name"
						class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs"
					/>
					<input
						type="tel"
						required
						bind:value={resignupPhone}
						placeholder="New Admin 10-digit WhatsApp phone"
						class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 font-mono text-xs"
					/>
					<input
						type="password"
						required
						bind:value={resignupPassword}
						placeholder="New Password (8+ chars, Upper, Lower, Number)"
						class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs"
					/>
					<input
						type="password"
						required
						bind:value={resignupConfirm}
						placeholder="Confirm New Password"
						class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs"
					/>
					{#if authError}
						<div class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800">
							{authError}
						</div>
					{/if}
					<button
						type="submit"
						disabled={authLoading}
						class="w-full rounded-2xl bg-[#C86D3B] px-4 py-3 text-sm font-bold text-white hover:bg-[#B45E2F]"
					>
						{authLoading ? 'Updating Admin...' : 'Re-Signup Admin Account'}
					</button>
				</form>
			{/if}
		</div>
	{:else}
		<!-- AUTHENTICATED ADMIN CONSOLE -->
		<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<div class="text-[11px] font-bold tracking-widest text-[#C86D3B] uppercase">
					Swaroop Study Hall · Management
				</div>
				<h1 class="font-serif text-2xl font-bold text-[#0F1F1C] sm:text-3xl">
					Admin &amp; Messaging Console
				</h1>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<span
					class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold {waStatus.state ===
					'connected'
						? 'bg-emerald-100 text-emerald-800'
						: 'bg-amber-100 text-amber-900'}"
				>
					<span
						class="h-2 w-2 rounded-full {waStatus.state === 'connected'
							? 'bg-emerald-600'
							: 'bg-amber-500 animate-pulse'}"
					></span>
					WhatsApp: {waStatus.state === 'connected'
						? `Connected (${waStatus.connectedPhone})`
						: waStatus.state.toUpperCase()}
				</span>
				<button
					type="button"
					onclick={loadDashboard}
					class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-bold hover:bg-stone-100"
				>
					<RefreshCw class="h-3.5 w-3.5 {loadingDashboard ? 'animate-spin' : ''}" />
					<span>Refresh</span>
				</button>
			</div>
		</div>

		{#if actionToast}
			<div class="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900">
				{actionToast}
			</div>
		{/if}
		{#if actionError}
			<div class="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900">
				{actionError}
			</div>
		{/if}

		<!-- KPI Stats Row -->
		<div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
			<div class="rounded-3xl border border-stone-200 bg-white p-5">
				<div class="text-[11px] font-bold text-stone-500 uppercase">Occupied Today</div>
				<div class="mt-1 font-mono text-2xl font-bold text-[#0F1F1C]">
					{stats.occupiedToday} <span class="text-sm font-normal text-stone-400">/ {stats.totalSeats}</span>
				</div>
			</div>
			<div class="rounded-3xl border border-stone-200 bg-white p-5">
				<div class="text-[11px] font-bold text-stone-500 uppercase">Available Desks</div>
				<div class="mt-1 font-mono text-2xl font-bold text-emerald-700">{stats.availableToday}</div>
			</div>
			<div class="rounded-3xl border border-stone-200 bg-white p-5">
				<div class="text-[11px] font-bold text-stone-500 uppercase">Total Revenue</div>
				<div class="mt-1 font-mono text-2xl font-bold text-[#0F1F1C]">₹{stats.totalRevenueInr}</div>
			</div>
			<div class="rounded-3xl border border-stone-200 bg-white p-5">
				<div class="text-[11px] font-bold text-stone-500 uppercase">Admin Alert Phone</div>
				<div class="mt-1 font-mono text-sm font-bold text-[#C86D3B]">
					{settings.admin_phone ? formatDisplayPhone(settings.admin_phone) : 'Not set'}
				</div>
			</div>
		</div>

		<!-- Tabs -->
		<div class="mb-6 flex flex-wrap gap-2 border-b border-stone-200 pb-3">
			<button
				type="button"
				onclick={() => (activeTab = 'wiring')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition {activeTab ===
				'wiring'
					? 'bg-[#0F1F1C] text-white'
					: 'border border-stone-200 bg-white text-stone-600'}"
			>
				<MessageSquare class="h-4 w-4" />
				<span>Easy WhatsApp &amp; SMS Setup</span>
			</button>
			<button
				type="button"
				onclick={() => (activeTab = 'bookings')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition {activeTab ===
				'bookings'
					? 'bg-[#0F1F1C] text-white'
					: 'border border-stone-200 bg-white text-stone-600'}"
			>
				<ScanBarcode class="h-4 w-4" />
				<span>Reception Check-In &amp; Bookings ({bookings.length})</span>
			</button>
			<button
				type="button"
				onclick={() => (activeTab = 'logs')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition {activeTab ===
				'logs'
					? 'bg-[#0F1F1C] text-white'
					: 'border border-stone-200 bg-white text-stone-600'}"
			>
				<Users class="h-4 w-4" />
				<span>WhatsApp &amp; SMS Outbox ({logs.length})</span>
			</button>
		</div>

		{#if activeTab === 'wiring'}
			<div class="grid gap-6 lg:grid-cols-12">
				<div class="space-y-6 lg:col-span-6">
					<div class="rounded-3xl border border-stone-200 bg-white p-6 shadow-2xs">
						<div class="flex items-start justify-between gap-3">
							<div>
								<span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 uppercase">
									Recommended · Free Direct Link
								</span>
								<h2 class="mt-2 font-serif text-xl font-bold">
									Link WhatsApp Simply by Phone Number
								</h2>
							</div>
							<PhoneCall class="h-6 w-6 text-[#C86D3B]" />
						</div>

						<p class="mt-2 text-xs leading-relaxed text-stone-500">
							Enter your 10-digit WhatsApp phone number below and click <strong>Get 8-Digit Pairing Code</strong>
							(or scan the QR code). Once linked, every booking automatically sends a Barcode Pass PNG!
						</p>

						<div class="mt-4 space-y-3">
							<label class="block">
								<span class="mb-1 block text-xs font-bold">Study Hall WhatsApp Phone Number</span>
								<div class="flex flex-col gap-2 sm:flex-row">
									<input
										type="tel"
										bind:value={waPairPhone}
										placeholder="10-digit number e.g. 9848012345"
										class="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-sm focus:border-[#C86D3B] focus:bg-white focus:outline-none"
									/>
									<button
										type="button"
										disabled={saving}
										onclick={requestPairingCode}
										class="rounded-xl bg-[#0F1F1C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1B3530]"
									>
										Get 8-Digit Pairing Code
									</button>
								</div>
							</label>

							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									disabled={saving}
									onclick={requestQrCode}
									class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-bold hover:bg-stone-100"
								>
									<QrCode class="h-4 w-4 text-[#C86D3B]" />
									<span>Link via QR Code Instead</span>
								</button>
								{#if waStatus.state === 'connected' || waStatus.state === 'pairing' || waStatus.state === 'qr'}
									<button
										type="button"
										disabled={saving}
										onclick={disconnectWa}
										class="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100"
									>
										<Unlink class="h-4 w-4" />
										<span>Unlink Device</span>
									</button>
								{/if}
							</div>
						</div>

						{#if waStatus.state === 'connected'}
							<div class="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
								<div class="flex items-center gap-2 text-sm font-bold text-emerald-900">
									<CheckCircle2 class="h-5 w-5 text-emerald-600" />
									<span>WhatsApp Live &amp; Ready!</span>
								</div>
								<p class="mt-1 text-xs text-emerald-800">
									Connected device: <span class="font-mono font-bold">+{waStatus.connectedPhone}</span>
									({waStatus.connectedName}).
								</p>
							</div>
						{:else if waStatus.pairingCode}
							<div class="mt-5 rounded-2xl border-2 border-[#C86D3B] bg-[#FFF8F3] p-5 text-center">
								<div class="text-xs font-bold tracking-wider text-[#C86D3B] uppercase">
									Your WhatsApp Pairing Code
								</div>
								<div class="mt-2 font-mono text-3xl font-bold tracking-widest text-[#0F1F1C]">
									{waStatus.pairingCode}
								</div>
								<ol class="mt-4 space-y-1 text-left text-xs text-stone-600">
									<li>1. Open <strong>WhatsApp</strong> on your phone.</li>
									<li>2. Tap <strong>Linked Devices → Link a Device</strong>.</li>
									<li>3. Tap <strong>"Link with phone number instead"</strong> at the bottom.</li>
									<li>4. Type <strong class="font-mono">{waStatus.pairingCode}</strong>.</li>
								</ol>
							</div>
						{:else if waStatus.qrDataUrl}
							<div class="mt-5 rounded-2xl border border-stone-200 bg-stone-50 p-5 text-center">
								<img
									src={waStatus.qrDataUrl}
									alt="WhatsApp Link QR Code"
									class="mx-auto h-52 w-52 rounded-2xl border border-stone-200 bg-white p-2"
								/>
								<p class="mt-3 text-xs font-semibold text-[#0F1F1C]">
									Scan with WhatsApp → Linked Devices → Link a Device
								</p>
							</div>
						{/if}

						{#if waStatus.lastError}
							<div class="mt-3 rounded-xl bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
								Status note: {waStatus.lastError}
							</div>
						{/if}
					</div>

					<div class="rounded-3xl border border-stone-200 bg-white p-6 shadow-2xs">
						<h3 class="font-serif text-lg font-bold">Send Test Barcode Pass &amp; SMS</h3>
						<p class="mt-1 text-xs text-stone-500">
							Verify your WhatsApp &amp; SMS setup in 5 seconds by sending a sample Desk Pass.
						</p>
						<div class="mt-3 flex flex-col gap-2 sm:flex-row">
							<input
								type="tel"
								bind:value={testPhone}
								placeholder="10-digit test number"
								class="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 font-mono text-sm"
							/>
							<button
								type="button"
								disabled={saving}
								onclick={sendTestAlert}
								class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C86D3B] px-4 py-2 text-xs font-bold text-white hover:bg-[#B45E2F]"
							>
								<Send class="h-4 w-4" />
								<span>Send Test Pass</span>
							</button>
						</div>
					</div>
				</div>

				<div class="space-y-6 lg:col-span-6">
					<div class="rounded-3xl border border-stone-200 bg-white p-6 shadow-2xs">
						<div class="flex items-center gap-2">
							<Settings class="h-5 w-5 text-[#C86D3B]" />
							<h2 class="font-serif text-xl font-bold">SMS Alert &amp; Cloud API Settings</h2>
						</div>

						<div class="mt-4 space-y-4">
							<div class="grid gap-3 sm:grid-cols-2">
								<label class="block">
									<span class="mb-1 block text-xs font-bold">Admin Alert Phone</span>
									<input
										type="tel"
										bind:value={settings.admin_phone}
										placeholder="919848012345"
										class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs"
									/>
								</label>
								<label class="block">
									<span class="mb-1 block text-xs font-bold">Default Country Code</span>
									<input
										type="text"
										bind:value={settings.default_country_code}
										placeholder="91"
										class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs"
									/>
								</label>
							</div>

							<div class="grid gap-2 sm:grid-cols-2">
								<label class="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs font-semibold">
									<input
										type="checkbox"
										checked={settings.send_admin_copy === 'true'}
										onchange={(e) =>
											(settings.send_admin_copy = e.currentTarget.checked ? 'true' : 'false')}
										class="h-4 w-4 accent-[#0F1F1C]"
									/>
									<span>Alert Admin on every new booking</span>
								</label>
								<label class="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs font-semibold">
									<input
										type="checkbox"
										checked={settings.auto_send_on_signup === 'true'}
										onchange={(e) =>
											(settings.auto_send_on_signup = e.currentTarget.checked ? 'true' : 'false')}
										class="h-4 w-4 accent-[#0F1F1C]"
									/>
									<span>Send welcome alert on user signup</span>
								</label>
							</div>

							<label class="block">
								<span class="mb-1 block text-xs font-bold">WhatsApp Delivery Method</span>
								<select
									bind:value={settings.whatsapp_provider}
									class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold"
								>
									<option value="baileys">Direct Linked WhatsApp (Phone Pairing / QR)</option>
									<option value="cloud_api">Meta WhatsApp Cloud API</option>
									<option value="twilio">Twilio WhatsApp API</option>
									<option value="demo">Outbox Simulation Only</option>
								</select>
							</label>

							{#if settings.whatsapp_provider === 'cloud_api'}
								<div class="grid gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:grid-cols-2">
									<input
										type="text"
										bind:value={settings.whatsapp_cloud_phone_id}
										placeholder="Meta Phone Number ID"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="password"
										bind:value={settings.whatsapp_cloud_token}
										placeholder="Meta Permanent Token"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{/if}

							<label class="block">
								<span class="mb-1 block text-xs font-bold">
									<Smartphone class="mr-1 inline h-3.5 w-3.5 text-[#C86D3B]" />
									SMS Alert Gateway
								</span>
								<select
									bind:value={settings.sms_provider}
									class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold"
								>
									<option value="demo">Outbox Simulation Mode (Free · Logs all SMS)</option>
									<option value="fast2sms">Fast2SMS (India — Paste API Key)</option>
									<option value="twilio">Twilio SMS</option>
									<option value="msg91">MSG91 Flow API</option>
									<option value="webhook">Custom HTTP SMS Webhook</option>
								</select>
							</label>

							{#if settings.sms_provider === 'fast2sms'}
								<input
									type="password"
									bind:value={settings.fast2sms_api_key}
									placeholder="Paste Fast2SMS Authorization API Key"
									class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs"
								/>
							{:else if settings.sms_provider === 'twilio' || settings.whatsapp_provider === 'twilio'}
								<div class="grid gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:grid-cols-2">
									<input
										type="text"
										bind:value={settings.twilio_sid}
										placeholder="Twilio Account SID"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="password"
										bind:value={settings.twilio_token}
										placeholder="Twilio Auth Token"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="text"
										bind:value={settings.twilio_sms_from}
										placeholder="SMS From (+1...)"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="text"
										bind:value={settings.twilio_whatsapp_from}
										placeholder="whatsapp:+14155238886"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{:else if settings.sms_provider === 'msg91'}
								<div class="grid gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:grid-cols-2">
									<input
										type="password"
										bind:value={settings.msg91_auth_key}
										placeholder="MSG91 Auth Key"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="text"
										bind:value={settings.msg91_template_id}
										placeholder="MSG91 Flow Template ID"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{:else if settings.sms_provider === 'webhook'}
								<div class="grid gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
									<input
										type="url"
										bind:value={settings.sms_webhook_url}
										placeholder="https://your-sms-gateway.example/send"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="password"
										bind:value={settings.sms_webhook_secret}
										placeholder="Optional x-webhook-secret header"
										class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{/if}

							<button
								type="button"
								disabled={saving}
								onclick={saveAllSettings}
								class="w-full rounded-2xl bg-[#0F1F1C] px-4 py-3 text-sm font-bold text-white hover:bg-[#1B3530]"
							>
								{saving ? 'Saving...' : 'Save Messaging Settings'}
							</button>
						</div>
					</div>

					<LocalAiGuide role="admin" />
				</div>
			</div>
		{:else if activeTab === 'bookings'}
			<div class="space-y-5">
				<div class="flex flex-col gap-3 rounded-3xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
					<form
						onsubmit={(e) => {
							e.preventDefault();
							handleCheckin();
						}}
						class="flex flex-1 gap-2"
					>
						<input
							type="text"
							bind:value={scanCode}
							placeholder="Scan or type Pass Barcode (e.g. SSH-2612-1010) & hit Enter..."
							class="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 font-mono text-xs focus:border-[#C86D3B] focus:bg-white focus:outline-none"
						/>
						<button
							type="submit"
							class="rounded-xl bg-[#0F1F1C] px-4 py-2 text-xs font-bold text-white hover:bg-[#1B3530]"
						>
							Check In
						</button>
					</form>

					<div class="flex gap-2">
						<input
							type="search"
							bind:value={searchBooking}
							placeholder="Filter name, phone, seat..."
							class="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
						/>
						<button
							type="button"
							onclick={clearDemoBookings}
							class="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-600 hover:bg-stone-100"
						>
							<Trash2 class="h-3.5 w-3.5" />
							<span class="hidden sm:inline">Clear Samples</span>
						</button>
					</div>
				</div>

				<div class="overflow-x-auto rounded-3xl border border-stone-200 bg-white">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-stone-200 bg-stone-50 text-[11px] font-bold text-stone-500 uppercase">
							<tr>
								<th class="px-4 py-3">Pass ID</th>
								<th class="px-4 py-3">Desk</th>
								<th class="px-4 py-3">Member</th>
								<th class="px-4 py-3">Shift / Dates</th>
								<th class="px-4 py-3">Alerts</th>
								<th class="px-4 py-3">Status</th>
								<th class="px-4 py-3 text-right">Actions</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-stone-100">
							{#each filteredBookings as b}
								<tr class="hover:bg-stone-50/70">
									<td class="px-4 py-3 font-mono font-bold text-[#0F1F1C]">
										<a href={`/pass/${b.booking_code}`} class="underline">{b.booking_code}</a>
									</td>
									<td class="px-4 py-3 font-mono font-bold text-[#C86D3B]">{b.seat_id}</td>
									<td class="px-4 py-3">
										<div class="font-bold">{b.member_name}</div>
										<div class="font-mono text-[11px] text-stone-500">
											{formatDisplayPhone(b.member_phone)}
										</div>
									</td>
									<td class="px-4 py-3">
										<div class="font-semibold uppercase">{b.shift} · ₹{b.amount_inr}</div>
										<div class="font-mono text-[11px] text-stone-500">
											{b.start_date} → {b.end_date}
										</div>
									</td>
									<td class="px-4 py-3">
										<div class="text-[11px]">WA: <strong>{b.whatsapp_status}</strong></div>
										<div class="text-[11px] text-stone-500">SMS: <strong>{b.sms_status}</strong></div>
									</td>
									<td class="px-4 py-3">
										<span
											class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {b.status ===
											'checked_in'
												? 'bg-emerald-100 text-emerald-800'
												: b.status === 'cancelled'
													? 'bg-rose-100 text-rose-800'
													: 'bg-amber-100 text-amber-800'}"
										>
											{b.status.replace('_', ' ')}
										</span>
									</td>
									<td class="px-4 py-3 text-right">
										<div class="inline-flex flex-wrap justify-end gap-1.5">
											{#if b.status === 'confirmed'}
												<button
													type="button"
													onclick={() => handleCheckin(b.booking_code)}
													class="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white"
												>
													Check In
												</button>
											{/if}
											<button
												type="button"
												onclick={() => resendPass(b.booking_code)}
												class="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold"
											>
												Resend WA+SMS
											</button>
											{#if b.status !== 'cancelled'}
												<button
													type="button"
													onclick={() => cancelBooking(b.booking_code)}
													class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800"
												>
													Cancel
												</button>
											{/if}
										</div>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		{:else}
			<div class="overflow-x-auto rounded-3xl border border-stone-200 bg-white">
				<table class="w-full text-left text-xs">
					<thead class="border-b border-stone-200 bg-stone-50 text-[11px] font-bold text-stone-500 uppercase">
						<tr>
							<th class="px-4 py-3">Time</th>
							<th class="px-4 py-3">Channel</th>
							<th class="px-4 py-3">Recipient</th>
							<th class="px-4 py-3">Summary</th>
							<th class="px-4 py-3">Status &amp; Provider Detail</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-stone-100">
						{#each logs as log}
							<tr>
								<td class="px-4 py-2.5 font-mono text-[11px] text-stone-500">{log.created_at}</td>
								<td class="px-4 py-2.5 font-bold uppercase">
									<span
										class="rounded px-2 py-0.5 text-[10px] {log.channel === 'whatsapp'
											? 'bg-emerald-100 text-emerald-800'
											: 'bg-orange-100 text-orange-800'}"
									>
										{log.channel}
									</span>
								</td>
								<td class="px-4 py-2.5 font-mono text-[11px]">{log.recipient}</td>
								<td class="px-4 py-2.5">{log.summary}</td>
								<td class="px-4 py-2.5">
									<span
										class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {log.status ===
										'sent'
											? 'bg-emerald-100 text-emerald-800'
											: log.status === 'failed'
												? 'bg-rose-100 text-rose-800'
												: 'bg-amber-100 text-amber-800'}"
									>
										{log.status} ({log.provider})
									</span>
									<div class="mt-0.5 text-[11px] text-stone-500">{log.detail}</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{/if}
</div>
