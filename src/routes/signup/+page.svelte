<script lang="ts">
	import { fly } from 'svelte/transition';
	import LocalAiGuide from '#lib/components/LocalAiGuide.svelte';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { validateName, validatePassword, validatePhone } from '#lib/validation';
	import {
		AlertCircle,
		CheckCircle2,
		Download,
		Info,
		MessageSquare,
		QrCode,
		Smartphone,
		Ticket,
		UserPlus
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let mode = $state<'signup' | 'login'>('signup');
	let name = $state('');
	let phone = $state('');
	let email = $state('');
	let password = $state('');
	let confirmPassword = $state('');
	let loading = $state(false);
	let errorMsg = $state('');
	let successMsg = $state('');

	let nameCheck = $derived(name ? validateName(name) : { ok: true, error: undefined });
	let phoneCheck = $derived(phone ? validatePhone(phone) : { ok: true, error: undefined });
	let pwCheck = $derived(validatePassword(password));
	let pwMatch = $derived(!confirmPassword || password === confirmPassword);

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		successMsg = '';

		const pCheck = validatePhone(phone);
		if (!pCheck.ok) {
			errorMsg = pCheck.error || 'Enter a valid mobile number.';
			return;
		}
		if (mode === 'signup') {
			const nCheck = validateName(name);
			if (!nCheck.ok) {
				errorMsg = nCheck.error || 'Enter a valid full name.';
				return;
			}
			if (!pwCheck.ok) {
				errorMsg = pwCheck.error || 'Password does not meet security rules.';
				return;
			}
			if (password !== confirmPassword) {
				errorMsg = 'Passwords do not match.';
				return;
			}
		}

		loading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: mode,
					name: name.trim(),
					phone: pCheck.normalized,
					email: email.trim(),
					password
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				errorMsg = payload.error || 'Authentication failed';
				return;
			}
			successMsg =
				mode === 'signup'
					? 'Account created! Welcome WhatsApp & SMS dispatched. Loading your portal...'
					: 'Signed in! Loading your passes...';
			setTimeout(() => {
				window.location.reload();
			}, 700);
		} catch {
			errorMsg = 'Network error. Please retry.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8" in:fly={{ y: 8, duration: 220 }}>
	{#if data.user}
		<div class="th-card mb-6 flex flex-col gap-4 rounded-3xl border p-6 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
			<div>
				<div class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
					Member Account
				</div>
				<h1 class="mt-1 font-serif text-2xl font-bold">
					Welcome, {data.user.name}
				</h1>
				<p class="font-mono text-xs" style="color: var(--th-muted);">{formatDisplayPhone(data.user.phone)}</p>
			</div>
			<a
				href="/book"
				class="th-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold"
			>
				<Ticket class="h-4 w-4" />
				<span>Book a Study Desk</span>
			</a>
		</div>

		<h2 class="mb-4 font-serif text-xl font-bold">
			My Seat Bookings &amp; Barcode Passes
		</h2>
		{#if data.myBookings.length === 0}
			<div class="th-card rounded-3xl border border-dashed p-10 text-center">
				<QrCode class="mx-auto h-10 w-10" style="color: var(--th-accent);" />
				<div class="mt-3 font-serif text-lg font-bold">No seat passes yet</div>
				<p class="mt-1 text-xs" style="color: var(--th-muted);">
					Reserve any open desk on the 135-desk Study Hall map to receive your WhatsApp Barcode Pass.
				</p>
				<a
					href="/book"
					class="th-btn-accent mt-4 inline-flex rounded-xl px-5 py-2.5 text-xs font-bold"
				>
					Open 135-Seat Map
				</a>
			</div>
		{:else}
			<div class="grid gap-5 md:grid-cols-2">
				{#each data.myBookings as b}
					<div class="th-card th-card-hover rounded-3xl border p-5 shadow-2xs">
						<div class="flex items-start justify-between">
							<div>
								<span class="font-mono text-xs font-bold" style="color: var(--th-accent);">{b.booking_code}</span>
								<h3 class="mt-0.5 font-serif text-lg font-bold">Desk {b.seat_id}</h3>
								<p class="text-xs" style="color: var(--th-muted);">
									{b.shift.toUpperCase()} · {b.plan_type.toUpperCase()} · ₹{b.amount_inr}
								</p>
							</div>
							<span
								class="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase {b.status ===
								'cancelled'
									? 'bg-rose-500/15 text-rose-700'
									: 'bg-emerald-500/15 text-emerald-700'}"
							>
								{b.status.replace('_', ' ')}
							</span>
						</div>
						<div class="mt-3 font-mono text-xs">
							Valid: {b.start_date} → {b.end_date}
						</div>
						<div class="th-muted-box mt-4 overflow-hidden rounded-2xl border p-1">
							<img
								src={`/api/pass/${b.booking_code}`}
								alt={`Pass ${b.booking_code}`}
								loading="lazy"
								class="h-auto w-full rounded-xl"
							/>
						</div>
						<div class="mt-3 flex flex-wrap gap-2">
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
								class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold"
							>
								<span>Gate Pass &amp; Print</span>
							</a>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	{:else}
		<div class="grid gap-8 lg:grid-cols-12 lg:items-start">
			<!-- Auth Card -->
			<div class="th-card rounded-3xl border p-6 shadow-sm sm:p-7 lg:col-span-6">
				<div class="th-muted-box flex gap-1.5 rounded-2xl border p-1">
					<button
						type="button"
						onclick={() => {
							mode = 'signup';
							errorMsg = '';
						}}
						class="flex-1 rounded-xl py-2.5 text-xs font-bold transition {mode === 'signup'
							? 'th-btn-primary shadow-xs'
							: 'opacity-70'}"
					>
						Member Sign Up
					</button>
					<button
						type="button"
						onclick={() => {
							mode = 'login';
							errorMsg = '';
						}}
						class="flex-1 rounded-xl py-2.5 text-xs font-bold transition {mode === 'login'
							? 'th-btn-primary shadow-xs'
							: 'opacity-70'}"
					>
						Existing Member Login
					</button>
				</div>

				<h1 class="mt-5 font-serif text-2xl font-bold">
					{mode === 'signup' ? 'Create Your Study Hall Account' : 'Sign In to Your Passes'}
				</h1>
				<p class="mt-1 text-xs" style="color: var(--th-muted);">
					{mode === 'signup'
						? 'Register with a verified mobile number & strong password to receive WhatsApp Barcode passes.'
						: 'Enter your registered 10-digit WhatsApp number and password.'}
				</p>

				<form onsubmit={handleSubmit} class="mt-5 space-y-4">
					{#if mode === 'signup'}
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Full Name *</span>
							<input
								type="text"
								required
								bind:value={name}
								placeholder="e.g. Ananya Reddy"
								class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!nameCheck.ok
									? 'border-rose-500'
									: ''}"
							/>
							{#if !nameCheck.ok}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> {nameCheck.error}
								</span>
							{/if}
						</label>
					{/if}

					<label class="block">
						<span class="mb-1 block text-xs font-bold">WhatsApp Mobile Number *</span>
						<input
							type="tel"
							required
							bind:value={phone}
							placeholder="10-digit mobile (starts with 6–9)"
							class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm {!phoneCheck.ok
								? 'border-rose-500'
								: ''}"
						/>
						{#if !phoneCheck.ok}
							<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
								<AlertCircle class="h-3 w-3" /> {phoneCheck.error}
							</span>
						{/if}
					</label>

					{#if mode === 'signup'}
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Email (Optional)</span>
							<input
								type="email"
								bind:value={email}
								placeholder="student@example.com"
								class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
							/>
						</label>
					{/if}

					<label class="block">
						<span class="mb-1 block text-xs font-bold">Password *</span>
						<input
							type="password"
							required
							bind:value={password}
							placeholder={mode === 'signup' ? '8+ chars, Uppercase, Lowercase & Number' : 'Enter password'}
							class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
						/>
					</label>

					{#if mode === 'signup'}
						<!-- Strength Bar & Checklist -->
						<div class="th-muted-box rounded-2xl border p-3">
							<div class="flex gap-1.5">
								{#each [1, 2, 3, 4] as step}
									<div
										class="h-1.5 flex-1 rounded-full transition {pwCheck.score >= step
											? pwCheck.score >= 4
												? 'bg-emerald-500'
												: 'bg-amber-500'
											: 'bg-stone-300/60'}"
									></div>
								{/each}
							</div>
							<div class="mt-2 grid grid-cols-2 gap-1 text-[11px]">
								<span class={pwCheck.rules.minLength ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ 8+ characters
								</span>
								<span class={pwCheck.rules.hasUpper ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ Uppercase (A–Z)
								</span>
								<span class={pwCheck.rules.hasLower ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ Lowercase (a–z)
								</span>
								<span class={pwCheck.rules.hasDigit ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ Number (0–9)
								</span>
							</div>
						</div>

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Confirm Password *</span>
							<input
								type="password"
								required
								bind:value={confirmPassword}
								placeholder="Re-enter password"
								class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!pwMatch
									? 'border-rose-500'
									: ''}"
							/>
							{#if !pwMatch}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> Passwords do not match.
								</span>
							{/if}
						</label>
					{/if}

					{#if errorMsg}
						<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
							{errorMsg}
						</div>
					{/if}

					{#if successMsg}
						<div class="rounded-xl border border-emerald-300/60 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
							{successMsg}
						</div>
					{/if}

					<button
						type="submit"
						disabled={loading}
						class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold shadow-sm disabled:opacity-60"
					>
						<UserPlus class="h-4 w-4" />
						<span>
							{loading
								? 'Please wait...'
								: mode === 'signup'
									? 'Sign Up & Activate WhatsApp Alerts'
									: 'Sign In'}
						</span>
					</button>
				</form>
			</div>

			<!-- Instructions Column -->
			<div class="space-y-4 lg:col-span-6">
				<div
					class="rounded-3xl p-6 shadow-sm sm:p-7"
					style="background-color: var(--th-primary); color: var(--th-primary-ink);"
				>
					<div class="inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-[11px] font-bold">
						<Info class="h-3.5 w-3.5" />
						<span>FIRST-TIME MEMBER GUIDE</span>
					</div>
					<h2 class="mt-3 font-serif text-xl font-bold">
						How WhatsApp &amp; Barcode Passes Work
					</h2>
					<ol class="mt-4 space-y-3 text-xs leading-relaxed opacity-90">
						<li class="flex gap-3">
							<span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold" style="background-color: var(--th-accent); color: var(--th-accent-ink);">1</span>
							<span>
								<strong>Valid WhatsApp Number:</strong> Enter a real 10-digit
								mobile number (starting with 6–9). Dummy or repeated numbers are blocked automatically.
							</span>
						</li>
						<li class="flex gap-3">
							<span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold" style="background-color: var(--th-accent); color: var(--th-accent-ink);">2</span>
							<span>
								<strong>Welcome Notification:</strong> Right after signup, you
								receive a WhatsApp welcome message &amp; SMS confirmation.
							</span>
						</li>
						<li class="flex gap-3">
							<span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold" style="background-color: var(--th-accent); color: var(--th-accent-ink);">3</span>
							<span>
								<strong>Reserve on /book:</strong> Pick any open desk (#1–#135)
								to immediately receive a <strong>Code128 Barcode + QR Entry Pass PNG</strong> on WhatsApp.
							</span>
						</li>
					</ol>
				</div>

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="th-card th-card-hover rounded-2xl border p-4">
						<MessageSquare class="h-5 w-5 text-emerald-600" />
						<div class="mt-2 text-sm font-bold">WhatsApp Barcode PNG</div>
						<p class="mt-1 text-xs" style="color: var(--th-muted);">
							Includes desk number, shift hours, validity dates, and scannable Code128 barcode.
						</p>
					</div>
					<div class="th-card th-card-hover rounded-2xl border p-4">
						<Smartphone class="h-5 w-5" style="color: var(--th-accent);" />
						<div class="mt-2 text-sm font-bold">Instant SMS Backup</div>
						<p class="mt-1 text-xs" style="color: var(--th-muted);">
							Pass ID and desk number arrive by SMS even without mobile data.
						</p>
					</div>
				</div>

				<LocalAiGuide role="user" />
			</div>
		</div>
	{/if}
</div>
