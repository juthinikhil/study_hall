<script lang="ts">
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { validateName, validatePassword, validatePhone } from '#lib/validation';
	import {
		AlertCircle,
		ArrowRight,
		Check,
		CheckCircle2,
		Download,
		LayoutGrid,
		Palette,
		QrCode,
		ShieldCheck,
		Sparkles,
		Ticket,
		UserPlus
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// ===== BEFORE ADMIN SETUP: Initial Admin Onboarding & Live Site Look =====
	let hallName = $state(untrack(() => data.hallName || 'Swaroop Study Hall'));
	let hallTagline = $state(
		untrack(() => data.hallTagline || 'Quiet Focus · 135 Study Desks · Barcode Entry')
	);
	let hallAddress = $state(untrack(() => data.hallAddress || 'Main Road · 135 Dedicated Desks'));
	let colorProfile = $state(untrack(() => data.theme || 'warm-parchment'));
	let adminName = $state('Hall Owner');
	let adminPhone = $state('');
	let adminPassword = $state('');
	let adminConfirm = $state('');
	let setupLoading = $state(false);
	let setupError = $state('');

	let adminNameCheck = $derived(adminName ? validateName(adminName) : { ok: true, error: undefined });
	let adminPhoneCheck = $derived(
		adminPhone ? validatePhone(adminPhone) : { ok: true, error: undefined }
	);
	let adminPwCheck = $derived(validatePassword(adminPassword));
	let adminPwMatch = $derived(!adminConfirm || adminPassword === adminConfirm);

	let selectedTheme = $derived(
		data.themeProfiles.find((t) => t.id === colorProfile) ?? data.themeProfiles[0]
	);

	async function handleInitialAdminSetup(e: SubmitEvent) {
		e.preventDefault();
		setupError = '';

		const nCheck = validateName(adminName);
		if (!nCheck.ok) {
			setupError = nCheck.error || 'Enter a valid admin name.';
			return;
		}
		const pCheck = validatePhone(adminPhone);
		if (!pCheck.ok) {
			setupError = pCheck.error || 'Enter a valid WhatsApp phone number.';
			return;
		}
		if (!adminPwCheck.ok) {
			setupError = adminPwCheck.error || 'Password does not meet security rules.';
			return;
		}
		if (adminPassword !== adminConfirm) {
			setupError = 'Passwords do not match.';
			return;
		}

		setupLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'setup_admin',
					name: nCheck.cleaned,
					phone: pCheck.normalized,
					password: adminPassword,
					hallName: hallName.trim(),
					hallTagline: hallTagline.trim(),
					hallAddress: hallAddress.trim(),
					colorProfile,
					startWaPairing: false
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				setupError = payload.error || 'Could not complete admin setup.';
				return;
			}
			window.location.href = '/admin';
		} catch {
			setupError = 'Network error. Please retry.';
		} finally {
			setupLoading = false;
		}
	}

	// ===== AFTER ADMIN SETUP: Clean User Sign Up / Login Portal =====
	let authMode = $state<'signup' | 'login'>('signup');
	let uName = $state(untrack(() => data.invite?.invitee_name ?? ''));
	let uPhone = $state(untrack(() => data.invite?.invitee_phone ?? ''));
	let uEmail = $state('');
	let uPassword = $state('');
	let uConfirm = $state('');
	let uLoading = $state(false);
	let uError = $state('');
	let uSuccess = $state('');
	let claimedBooking = $state<any>(null);

	let uNameCheck = $derived(uName ? validateName(uName) : { ok: true, error: undefined });
	let uPhoneCheck = $derived(uPhone ? validatePhone(uPhone) : { ok: true, error: undefined });
	let uPwCheck = $derived(validatePassword(uPassword));
	let uPwMatch = $derived(!uConfirm || uPassword === uConfirm);

	async function handleUserAuth(e: SubmitEvent) {
		e.preventDefault();
		uError = '';
		uSuccess = '';

		const pCheck = validatePhone(uPhone);
		if (!pCheck.ok) {
			uError = pCheck.error || 'Enter a valid mobile number.';
			return;
		}
		if (authMode === 'signup') {
			const nCheck = validateName(uName);
			if (!nCheck.ok) {
				uError = nCheck.error || 'Enter a valid full name.';
				return;
			}
			if (!uPwCheck.ok) {
				uError = uPwCheck.error || 'Password does not meet security rules.';
				return;
			}
			if (uPassword !== uConfirm) {
				uError = 'Passwords do not match.';
				return;
			}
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
					inviteToken: data.invite?.token || ''
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				uError = payload.error || 'Authentication failed.';
				return;
			}
			if (payload.booking) {
				claimedBooking = payload.booking;
				uSuccess = `Desk ${payload.booking.seat_id} confirmed! Your Barcode Pass is ready.`;
			} else if (payload.inviteError) {
				uError = `Signed in, but seat invite could not be claimed: ${payload.inviteError}`;
			} else if (payload.user?.role === 'admin') {
				uSuccess = 'Welcome back, Admin! Opening control panel...';
				setTimeout(() => {
					window.location.href = '/admin';
				}, 400);
			} else {
				uSuccess =
					authMode === 'signup'
						? 'Account created! Redirecting to seat booking...'
						: 'Signed in! Loading your passes...';
				setTimeout(() => {
					window.location.href = data.invite ? '/' : '/book';
				}, 550);
			}
		} catch {
			uError = 'Network error. Please retry.';
		} finally {
			uLoading = false;
		}
	}

	// ===== MEMBER PORTAL: Reactive Passes & Renewals =====
	let myBookings = $state<any[]>(untrack(() => data.myBookings));
	let renewingCode = $state('');
	let renewFeedback = $state<{ code: string; ok: boolean; msg: string } | null>(null);

	const RENEW_OPTIONS = [
		{ plan: 'daily', label: '+1d' },
		{ plan: 'weekly', label: '+7d' },
		{ plan: 'monthly', label: '+30d' }
	] as const;

	async function renewBooking(bookingCode: string, planType: 'daily' | 'weekly' | 'monthly') {
		renewingCode = bookingCode;
		renewFeedback = null;
		try {
			const res = await fetch('/api/bookings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'renew', bookingCode, planType })
			});
			const payload = await res.json();
			if (!res.ok) {
				renewFeedback = {
					code: bookingCode,
					ok: false,
					msg: payload.error || 'Renewal failed. Please retry.'
				};
				return;
			}
			myBookings = myBookings.map((b) =>
				b.booking_code === bookingCode ? payload.booking : b
			);
			renewFeedback = {
				code: bookingCode,
				ok: true,
				msg: `Renewed until ${payload.booking.end_date} · total ₹${payload.booking.amount_inr}`
			};
		} catch {
			renewFeedback = { code: bookingCode, ok: false, msg: 'Network error. Please retry.' };
		} finally {
			renewingCode = '';
		}
	}
</script>

{#if !data.hasAdmin}
	<!-- ========================================================== -->
	<!-- INITIAL STATE: Admin Onboarding & Live Site Look Preview   -->
	<!-- ========================================================== -->
	<div class="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:px-8" in:fly={{ y: 10, duration: 280 }}>
		<div class="grid gap-8 lg:grid-cols-12 lg:items-start">
			<!-- Left: Live Site Look Preview -->
			<div class="space-y-6 lg:col-span-7">
				<div>
					<div
						class="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold tracking-widest uppercase"
						style="border-color: var(--th-border); color: var(--th-accent);"
					>
						<Sparkles class="h-3.5 w-3.5" />
						<span>Launch Your Study Hall</span>
					</div>
					<h1 class="mt-4 font-serif text-3xl font-bold tracking-tight sm:text-5xl">
						Design your hall look,<br />then claim your control panel.
					</h1>
					<p class="mt-3 max-w-xl text-sm leading-relaxed" style="color: var(--th-muted);">
						Configure your hall identity and visual theme once. Once you complete Admin Sign Up,
						this public URL switches automatically to a clean member sign-up &amp; login page, while
						you manage seats, ongoing students, and invite links from your private Admin URL.
					</p>
				</div>

				<!-- Live Mini Preview Card -->
				<div
					class="overflow-hidden rounded-3xl border shadow-xl transition-all duration-300"
					style="background-color: {selectedTheme.swatches[0]}; color: {selectedTheme.swatches[1]}; border-color: var(--th-border);"
				>
					<div class="flex items-center justify-between border-b border-black/10 px-6 py-4">
						<div class="flex items-center gap-2.5">
							<span
								class="h-3 w-3 rounded-full"
								style="background-color: {selectedTheme.swatches[2]};"
							></span>
							<span class="font-serif text-base font-bold">{hallName || 'Your Study Hall'}</span>
						</div>
						<span class="rounded-full px-3 py-1 font-mono text-[10px] font-bold uppercase opacity-80 ring-1 ring-current/20">
							Live Preview
						</span>
					</div>
					<div class="p-6 sm:p-8">
						<div class="text-[11px] font-bold tracking-widest uppercase" style="color: {selectedTheme.swatches[2]};">
							{data.availableCount} / {data.totalSeats} Desks Ready
						</div>
						<div class="mt-2 font-serif text-2xl font-bold sm:text-3xl">
							{hallTagline || 'Quiet Focus · 135 Study Desks'}
						</div>
						<p class="mt-2 text-xs opacity-75">{hallAddress || 'Main Road · Floor 1'}</p>

						<div class="mt-6 grid grid-cols-3 gap-2.5 text-[11px]">
							<div class="rounded-2xl p-3 ring-1 ring-current/15">
								<div class="font-mono font-bold">135</div>
								<div class="opacity-70">Study Desks</div>
							</div>
							<div class="rounded-2xl p-3 ring-1 ring-current/15">
								<div class="font-mono font-bold">4</div>
								<div class="opacity-70">Quiet Zones</div>
							</div>
							<div class="rounded-2xl p-3 ring-1 ring-current/15">
								<div class="font-mono font-bold">QR/128</div>
								<div class="opacity-70">Entry Pass</div>
							</div>
						</div>
					</div>
				</div>

				<!-- 4 Theme Swatches -->
				<div>
					<div class="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style="color: var(--th-muted);">
						<Palette class="h-3.5 w-3.5" style="color: var(--th-accent);" />
						<span>Choose Your Site Theme</span>
					</div>
					<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
						{#each data.themeProfiles as tp}
							{@const active = colorProfile === tp.id}
							<button
								type="button"
								onclick={() => (colorProfile = tp.id)}
								class="th-card rounded-2xl border p-3.5 text-left transition {active
									? 'ring-2 shadow-sm'
									: 'hover:opacity-90'}"
								style={active ? `border-color: var(--th-accent); --tw-ring-color: var(--th-accent);` : ''}
							>
								<div class="flex items-center justify-between">
									<div class="flex gap-1">
										{#each tp.swatches as sw}
											<span class="h-4 w-4 rounded-full border border-black/15" style="background-color: {sw};"></span>
										{/each}
									</div>
									{#if active}
										<Check class="h-3.5 w-3.5" style="color: var(--th-accent);" />
									{/if}
								</div>
								<div class="mt-2.5 text-xs font-bold">{tp.label}</div>
							</button>
						{/each}
					</div>
				</div>
			</div>

			<!-- Right: One-Time Admin Registration Form -->
			<div class="th-card rounded-3xl border p-6 shadow-sm sm:p-8 lg:col-span-5">
				<div class="flex items-center gap-2 text-xs font-bold tracking-widest uppercase" style="color: var(--th-accent);">
					<ShieldCheck class="h-4 w-4" />
					<span>One-Time Admin Setup</span>
				</div>
				<h2 class="mt-2 font-serif text-2xl font-bold">Create Your Hall &amp; Admin Account</h2>

				<form onsubmit={handleInitialAdminSetup} class="mt-5 space-y-3.5">
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Study Hall Name *</span>
						<input
							type="text"
							required
							bind:value={hallName}
							placeholder="e.g. Swaroop Study Hall"
							class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm font-semibold"
						/>
					</label>

					<label class="block">
						<span class="mb-1 block text-xs font-bold">Tagline</span>
						<input
							type="text"
							bind:value={hallTagline}
							placeholder="Quiet Focus · 135 Study Desks"
							class="th-input w-full rounded-xl border px-3.5 py-2 text-xs"
						/>
					</label>

					<label class="block">
						<span class="mb-1 block text-xs font-bold">Address / Location</span>
						<input
							type="text"
							bind:value={hallAddress}
							placeholder="Main Road, Floor 1"
							class="th-input w-full rounded-xl border px-3.5 py-2 text-xs"
						/>
					</label>

					<div class="border-t pt-3" style="border-color: var(--th-border);"></div>

					<div class="grid gap-3 sm:grid-cols-2">
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Admin Name *</span>
							<input
								type="text"
								required
								bind:value={adminName}
								class="th-input w-full rounded-xl border px-3 py-2 text-sm {!adminNameCheck.ok ? 'border-rose-400' : ''}"
							/>
						</label>
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Admin WhatsApp *</span>
							<input
								type="tel"
								required
								bind:value={adminPhone}
								placeholder="10-digit mobile"
								class="th-input w-full rounded-xl border px-3 py-2 font-mono text-sm {!adminPhoneCheck.ok ? 'border-rose-400' : ''}"
							/>
						</label>
					</div>
					{#if !adminPhoneCheck.ok}
						<div class="flex items-center gap-1 text-[11px] text-rose-600">
							<AlertCircle class="h-3 w-3" /> {adminPhoneCheck.error}
						</div>
					{/if}

					<div class="grid gap-3 sm:grid-cols-2">
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Password *</span>
							<input
								type="password"
								required
								bind:value={adminPassword}
								placeholder="8+ chars, A-z, 0-9"
								class="th-input w-full rounded-xl border px-3 py-2 text-sm"
							/>
						</label>
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Confirm *</span>
							<input
								type="password"
								required
								bind:value={adminConfirm}
								placeholder="Repeat password"
								class="th-input w-full rounded-xl border px-3 py-2 text-sm {!adminPwMatch ? 'border-rose-400' : ''}"
							/>
						</label>
					</div>

					<div class="flex gap-1">
						{#each [1, 2, 3, 4] as step}
							<div
								class="h-1 flex-1 rounded-full transition {adminPwCheck.score >= step
									? adminPwCheck.score >= 4
										? 'bg-emerald-500'
										: 'bg-amber-500'
									: 'bg-current/15'}"
							></div>
						{/each}
					</div>

					{#if setupError}
						<div class="rounded-xl border border-rose-400/50 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600">
							{setupError}
						</div>
					{/if}

					<button
						type="submit"
						disabled={setupLoading}
						class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold shadow-sm transition hover:opacity-95 disabled:opacity-60"
					>
						<span>{setupLoading ? 'Creating Hall & Control Panel...' : 'Launch Hall & Open Admin URL'}</span>
						<ArrowRight class="h-4 w-4" />
					</button>
				</form>
			</div>
		</div>
	</div>
{:else if data.user && data.user.role !== 'admin' && !claimedBooking}
	<!-- ========================================================== -->
	<!-- SIGNED-IN MEMBER VIEW                                      -->
	<!-- ========================================================== -->
	<div class="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 lg:px-8" in:fly={{ y: 8, duration: 240 }}>
		<div class="th-card flex flex-col gap-4 rounded-3xl border p-6 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
			<div>
				<div class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
					Member Portal
				</div>
				<h1 class="mt-1 font-serif text-3xl font-bold">Welcome, {data.user.name}</h1>
				<p class="mt-0.5 font-mono text-xs" style="color: var(--th-muted);">
					{formatDisplayPhone(data.user.phone)}
				</p>
			</div>
			<a
				href="/book"
				class="th-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold"
			>
				<LayoutGrid class="h-4 w-4" />
				<span>Book a Study Desk</span>
			</a>
		</div>

		<h2 class="mt-8 mb-4 font-serif text-xl font-bold">My Entry Passes</h2>
		{#if myBookings.length === 0}
			<div class="th-card rounded-3xl border border-dashed p-10 text-center">
				<QrCode class="mx-auto h-10 w-10" style="color: var(--th-accent);" />
				<div class="mt-3 font-serif text-lg font-bold">No active passes yet</div>
				<p class="mt-1 text-xs" style="color: var(--th-muted);">
					Select any open desk on the live Study Hall map to get your Barcode Pass instantly.
				</p>
				<a
					href="/book"
					class="th-btn-primary mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
				>
					<span>Open 135-Desk Map</span>
					<ArrowRight class="h-3.5 w-3.5" />
				</a>
			</div>
		{:else}
			<div class="grid gap-5 md:grid-cols-2">
				{#each myBookings as b (b.booking_code)}
					<div class="th-card rounded-3xl border p-5 shadow-2xs">
						<div class="flex items-start justify-between">
							<div>
								<span class="font-mono text-xs font-bold" style="color: var(--th-accent);">
									{b.booking_code}
								</span>
								<h3 class="mt-0.5 font-serif text-lg font-bold">Desk {b.seat_id}</h3>
								<p class="text-xs" style="color: var(--th-muted);">
									{b.shift.toUpperCase()} · {b.plan_type.toUpperCase()} · ₹{b.amount_inr}
								</p>
							</div>
							<div class="flex flex-col items-end gap-1">
								<span
									class="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase {b.status ===
									'cancelled'
										? 'bg-rose-100 text-rose-800'
										: 'bg-emerald-100 text-emerald-800'}"
								>
									{b.status.replace('_', ' ')}
								</span>
								<span
									class="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase {(b.payment_status ||
										'paid') === 'paid'
										? 'bg-emerald-100 text-emerald-800'
										: (b.payment_status || 'paid') === 'partial'
											? 'bg-sky-100 text-sky-800'
											: 'bg-amber-100 text-amber-800'}"
								>
									{b.payment_status || 'paid'}{b.payment_mode ? ` · ${b.payment_mode}` : ''}
								</span>
							</div>
						</div>
						<div class="mt-3 font-mono text-xs">Valid: {b.start_date} → {b.end_date}</div>
						{#if b.status !== 'cancelled'}
							<div class="mt-3 flex flex-wrap items-center gap-1.5">
								<span class="text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">
									Renew
								</span>
								{#each RENEW_OPTIONS as opt}
									<button
										type="button"
										disabled={renewingCode === b.booking_code}
										onclick={() => renewBooking(b.booking_code, opt.plan)}
										class="th-muted-box rounded-lg border px-2.5 py-1 text-[11px] font-bold transition hover:opacity-80 disabled:opacity-50"
									>
										{opt.label}
									</button>
								{/each}
							</div>
							{#if renewFeedback && renewFeedback.code === b.booking_code}
								<div
									class="mt-2 rounded-xl border px-3 py-2 text-[11px] font-semibold {renewFeedback.ok
										? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-600'
										: 'border-rose-400/50 bg-rose-500/10 text-rose-600'}"
								>
									{renewFeedback.msg}
								</div>
							{/if}
						{/if}
						<div class="mt-3 overflow-hidden rounded-2xl border p-1" style="border-color: var(--th-border);">
							<img
								src={`/api/pass/${b.booking_code}?v=${b.end_date}`}
								alt={`Pass ${b.booking_code}`}
								class="h-auto w-full rounded-xl"
							/>
						</div>
						<div class="mt-3 flex gap-2">
							<a
								href={`/api/pass/${b.booking_code}`}
								download={`${b.booking_code}-pass.png`}
								class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
							>
								<Download class="h-3.5 w-3.5" />
								<span>Download PNG</span>
							</a>
							<a
								href={`/pass/${b.booking_code}`}
								class="th-muted-box inline-flex items-center rounded-xl border px-3.5 py-2 text-xs font-bold"
							>
								Printable View
							</a>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</div>
{:else}
	<!-- ========================================================== -->
	<!-- AFTER ADMIN SETUP: Public User Sign Up / Login ONLY        -->
	<!-- ========================================================== -->
	<div class="mx-auto max-w-[1040px] px-4 py-12 sm:px-6 lg:px-8" in:fly={{ y: 8, duration: 240 }}>
		{#if claimedBooking}
			<div class="th-card mx-auto max-w-xl rounded-3xl border p-7 text-center shadow-lg">
				<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
					<CheckCircle2 class="h-6 w-6" />
				</div>
				<h1 class="mt-4 font-serif text-2xl font-bold">Desk {claimedBooking.seat_id} Claimed!</h1>
				<p class="mt-1 font-mono text-xs" style="color: var(--th-muted);">
					Pass Code: {claimedBooking.booking_code}
				</p>
				<div class="mt-5 overflow-hidden rounded-2xl border p-1.5" style="border-color: var(--th-border);">
					<img
						src={`/api/pass/${claimedBooking.booking_code}`}
						alt={`Pass ${claimedBooking.booking_code}`}
						class="h-auto w-full rounded-xl"
					/>
				</div>
				<div class="mt-5 flex flex-wrap justify-center gap-2.5">
					<a
						href={`/api/pass/${claimedBooking.booking_code}`}
						download={`${claimedBooking.booking_code}-pass.png`}
						class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
					>
						<Download class="h-4 w-4" />
						<span>Download Pass PNG</span>
					</a>
					<a
						href={`/pass/${claimedBooking.booking_code}`}
						class="th-muted-box inline-flex items-center rounded-xl border px-4 py-2.5 text-xs font-bold"
					>
						Printable Pass
					</a>
				</div>
			</div>
		{:else}
			<div class="grid gap-10 lg:grid-cols-12 lg:items-center">
				<!-- Minimalist Brand Intro -->
				<div class="lg:col-span-6">
					<div
						class="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold tracking-wider uppercase"
						style="border-color: var(--th-border); color: var(--th-accent);"
					>
						<span class="h-2 w-2 rounded-full bg-emerald-500"></span>
						<span>{data.availableCount} / {data.totalSeats} Desks Available</span>
					</div>
					<h1 class="mt-4 font-serif text-4xl font-bold tracking-tight sm:text-5xl">
						{data.hallName}
					</h1>
					<p class="mt-3 text-sm leading-relaxed" style="color: var(--th-muted);">
						{data.hallTagline}
					</p>
					<p class="mt-1 text-xs" style="color: var(--th-muted);">
						{data.hallAddress}
					</p>

					{#if data.invite}
						<div
							class="mt-6 rounded-2xl border p-4 shadow-xs"
							style="border-color: var(--th-accent); background-color: var(--th-card);"
						>
							<div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style="color: var(--th-accent);">
								<Ticket class="h-4 w-4" />
								<span>Personal Seat Invitation</span>
							</div>
							<div class="mt-2 font-serif text-xl font-bold">
								Desk {data.invite.seat_id} · {data.invite.zone_label}
							</div>
							<div class="mt-1 font-mono text-xs" style="color: var(--th-muted);">
								{data.invite.shift.toUpperCase()} · {data.invite.plan_type.toUpperCase()} · ₹{data.invite.amount_inr}
							</div>
							<div class="mt-0.5 font-mono text-[11px]" style="color: var(--th-muted);">
								{data.invite.start_date} → {data.invite.end_date}
							</div>
							<p class="mt-2 text-xs" style="color: var(--th-muted);">
								Sign up or log in to automatically claim this desk and receive your Barcode Pass.
							</p>
						</div>
					{:else}
						<div class="th-muted-box mt-7 inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-semibold" style="color: var(--th-muted);">
							<LayoutGrid class="h-4 w-4 shrink-0" style="color: var(--th-accent);" />
							<span>Sign up or log in to browse the 135-desk live map and book your seat.</span>
						</div>
					{/if}
				</div>

				<!-- Clean User Sign Up / Login Card ONLY -->
				<div class="th-card rounded-3xl border p-6 shadow-sm sm:p-8 lg:col-span-6">
					<div class="th-muted-box flex gap-1 rounded-2xl border p-1">
						<button
							type="button"
							onclick={() => {
								authMode = 'signup';
								uError = '';
							}}
							class="flex-1 rounded-xl py-2.5 text-xs font-bold transition {authMode === 'signup'
								? 'th-btn-primary shadow-xs'
								: 'opacity-70 hover:opacity-100'}"
						>
							User Sign Up
						</button>
						<button
							type="button"
							onclick={() => {
								authMode = 'login';
								uError = '';
							}}
							class="flex-1 rounded-xl py-2.5 text-xs font-bold transition {authMode === 'login'
								? 'th-btn-primary shadow-xs'
								: 'opacity-70 hover:opacity-100'}"
						>
							User Login
						</button>
					</div>

					<h2 class="mt-5 font-serif text-2xl font-bold">
						{authMode === 'signup'
							? data.invite
								? `Sign Up to Claim Desk ${data.invite.seat_id}`
								: 'Create Member Account'
							: 'Welcome Back'}
					</h2>

					<form onsubmit={handleUserAuth} class="mt-4 space-y-3.5">
						{#if authMode === 'signup'}
							<label class="block">
								<span class="mb-1 block text-xs font-bold">Full Name *</span>
								<input
									type="text"
									required
									bind:value={uName}
									placeholder="Your full name"
									class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!uNameCheck.ok ? 'border-rose-400' : ''}"
								/>
							</label>
						{/if}

						<label class="block">
							<span class="mb-1 block text-xs font-bold">WhatsApp Mobile Number *</span>
							<input
								type="tel"
								required
								bind:value={uPhone}
								placeholder="10-digit mobile (starts with 6–9)"
								class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm {!uPhoneCheck.ok ? 'border-rose-400' : ''}"
							/>
							{#if !uPhoneCheck.ok}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> {uPhoneCheck.error}
								</span>
							{/if}
						</label>

						{#if authMode === 'signup'}
							<label class="block">
								<span class="mb-1 block text-xs font-bold">Email (Optional)</span>
								<input
									type="email"
									bind:value={uEmail}
									placeholder="you@example.com"
									class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
								/>
							</label>
						{/if}

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Password *</span>
							<input
								type="password"
								required
								bind:value={uPassword}
								placeholder={authMode === 'signup' ? '8+ chars, Upper, Lower & Number' : 'Enter password'}
								class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
							/>
						</label>

						{#if authMode === 'signup'}
							<div class="flex gap-1">
								{#each [1, 2, 3, 4] as step}
									<div
										class="h-1 flex-1 rounded-full transition {uPwCheck.score >= step
											? uPwCheck.score >= 4
												? 'bg-emerald-500'
												: 'bg-amber-500'
											: 'bg-current/15'}"
									></div>
								{/each}
							</div>
							<label class="block">
								<span class="mb-1 block text-xs font-bold">Confirm Password *</span>
								<input
									type="password"
									required
									bind:value={uConfirm}
									placeholder="Repeat password"
									class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!uPwMatch ? 'border-rose-400' : ''}"
								/>
							</label>
						{/if}

						{#if uError}
							<div class="rounded-xl border border-rose-400/50 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600">
								{uError}
							</div>
						{/if}
						{#if uSuccess}
							<div class="rounded-xl border border-emerald-400/50 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-600">
								{uSuccess}
							</div>
						{/if}

						<button
							type="submit"
							disabled={uLoading}
							class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold shadow-sm transition hover:opacity-95 disabled:opacity-60"
						>
							<UserPlus class="h-4 w-4" />
							<span>
								{uLoading
									? 'Please wait...'
									: authMode === 'signup'
										? data.invite
											? `Sign Up & Claim Desk ${data.invite.seat_id}`
											: 'Create Account'
										: 'Sign In'}
							</span>
						</button>

						{#if authMode === 'login'}
							<p class="pt-1 text-center text-[11px]" style="color: var(--th-muted);">
								Hall owner? Sign in above with your admin number to open your panel, or
								<a href="/admin" class="font-semibold underline hover:opacity-80">use Owner Recovery →</a>
							</p>
						{/if}
					</form>
				</div>
			</div>
		{/if}
	</div>
{/if}
