<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { fly, scale } from 'svelte/transition';
	import FloorPlan, { type SeatLive } from '#lib/components/FloorPlan.svelte';
	import {
		PLANS,
		SHIFTS,
		ZONES,
		addDaysIso,
		calculatePrice,
		type PlanType,
		type ShiftId
	} from '#lib/data/floorplan';
	import {
		validateName,
		validatePassword,
		validatePhone,
		validateStartDate
	} from '#lib/validation';
	import {
		AlertCircle,
		BellRing,
		Check,
		CheckCircle2,
		Clock,
		Copy,
		Download,
		ExternalLink,
		MessageSquare,
		PauseCircle,
		Printer,
		ScanBarcode,
		ShieldCheck,
		Smartphone,
		Sparkles
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let selectedDate = $state(untrack(() => data.initialDate));
	let selectedShift = $state<ShiftId>(untrack(() => data.initialShift));
	let selectedPlan = $state<PlanType>(untrack(() => data.initialPlan ?? 'monthly'));
	let seats = $state<SeatLive[]>(untrack(() => data.initialSeats));
	let availableCount = $state(untrack(() => data.availableCount));
	let loadingSeats = $state(false);

	let selectedSeat = $state<SeatLive | null>(
		untrack(() => {
			const seatParam = page.url.searchParams.get('seat')?.trim().toUpperCase();
			if (!seatParam) return null;
			const match = data.initialSeats.find((s) => s.id === seatParam);
			return match && match.state !== 'occupied' ? match : null;
		})
	);
	let memberName = $state(untrack(() => data.user?.name ?? ''));
	let memberPhone = $state(untrack(() => data.user?.phone ?? ''));
	let createAccount = $state(false);
	let accountPassword = $state('');
	let paymentMode = $state<'upi' | 'cash' | 'online'>('upi');

	let wlZone = $state('all');
	let wlSeatId = $state('');
	let wlShift = $state<ShiftId>(untrack(() => data.initialShift));
	let wlPlan = $state<PlanType>(untrack(() => data.initialPlan ?? 'monthly'));
	let wlStartDate = $state(untrack(() => data.initialDate));
	let wlEntries = $state<any[]>([]);
	let wlSubmitting = $state(false);
	let wlError = $state('');
	let wlSuccess = $state('');

	let submitting = $state(false);
	let bookingError = $state('');
	let confirmedResult = $state<{
		booking: any;
		notifications: {
			whatsappStatus: string;
			smsStatus: string;
			waMeFallbackUrl: string;
		};
	} | null>(null);

	let activeShifts = $derived(data.shifts?.length ? data.shifts : SHIFTS);
	let computedPrice = $derived(calculatePrice(selectedShift, selectedPlan, activeShifts));
	let computedDays = $derived(selectedPlan === 'daily' ? 1 : selectedPlan === 'weekly' ? 7 : 30);
	let computedEndDate = $derived(addDaysIso(selectedDate, computedDays));

	let closeBtn = $state<HTMLButtonElement | null>(null);
	let copiedCode = $state(false);

	async function copyPassCode(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			copiedCode = true;
			setTimeout(() => (copiedCode = false), 2000);
		} catch {
			// Clipboard API may be unavailable on non-HTTPS origins
		}
	}

	$effect(() => {
		const timer = setInterval(() => {
			if (document.visibilityState === 'visible' && !submitting && !confirmedResult) {
				refreshAvailability();
			}
		}, 30_000);
		return () => clearInterval(timer);
	});

	$effect(() => {
		if (!confirmedResult) return;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		const onKeydown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') confirmedResult = null;
		};
		window.addEventListener('keydown', onKeydown);
		closeBtn?.focus();
		return () => {
			document.body.style.overflow = previousOverflow;
			window.removeEventListener('keydown', onKeydown);
		};
	});

	let nameCheck = $derived(memberName ? validateName(memberName) : { ok: true, error: undefined });
	let phoneCheck = $derived(
		memberPhone ? validatePhone(memberPhone) : { ok: true, error: undefined }
	);
	let pwCheck = $derived(validatePassword(accountPassword));
	let dateCheck = $derived(validateStartDate(selectedDate));

	async function refreshAvailability() {
		if (!dateCheck.ok) return;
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
					if (!updated || updated.state === 'occupied') {
						selectedSeat = null;
					} else {
						selectedSeat = updated;
					}
				}
			}
		} finally {
			loadingSeats = false;
		}
	}

	async function submitBooking(e: SubmitEvent) {
		e.preventDefault();
		bookingError = '';
		if (data.bookingsPaused) {
			bookingError = 'Online bookings are temporarily paused by the hall administrator.';
			return;
		}
		if (!selectedSeat) {
			bookingError = 'Please select an available green or amber desk on the Study Hall layout.';
			return;
		}
		const dCheck = validateStartDate(selectedDate);
		if (!dCheck.ok) {
			bookingError = dCheck.error || 'Invalid date';
			return;
		}
		const nCheck = validateName(memberName);
		if (!nCheck.ok) {
			bookingError = nCheck.error || 'Invalid name';
			return;
		}
		const pCheck = validatePhone(memberPhone);
		if (!pCheck.ok) {
			bookingError = pCheck.error || 'Invalid phone number';
			return;
		}
		if (!data.user && createAccount && !pwCheck.ok) {
			bookingError = pwCheck.error || 'Please choose a stronger password.';
			return;
		}

		submitting = true;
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
					createAccount: !data.user && createAccount,
					password: accountPassword,
					paymentMode
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				bookingError = payload.error || 'Booking failed. Please verify your inputs.';
				return;
			}
			confirmedResult = payload;
			selectedSeat = null;
			await refreshAvailability();
		} catch {
			bookingError = 'Network error while confirming seat. Please retry.';
		} finally {
			submitting = false;
		}
	}

	async function loadWaitlist() {
		try {
			const res = await fetch('/api/waitlist');
			if (res.ok) {
				const payload = await res.json();
				wlEntries = (payload.entries ?? []).filter((e: any) => e.status === 'waiting');
			}
		} catch {
			// Waitlist preview is best-effort; joining still surfaces errors inline
		}
	}

	onMount(() => {
		if (data.user && data.user.role !== 'admin') loadWaitlist();
	});

	async function joinWaitlist(e: SubmitEvent) {
		e.preventDefault();
		wlError = '';
		wlSuccess = '';
		wlSubmitting = true;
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
			if (!res.ok) {
				wlError = payload.error || 'Could not join the waitlist. Please retry.';
				return;
			}
			wlSuccess = 'Added! We will alert you on WhatsApp when a matching desk opens.';
			await loadWaitlist();
		} catch {
			wlError = 'Network error. Please retry.';
		} finally {
			wlSubmitting = false;
		}
	}

	async function cancelWaitlist(id: number) {
		wlError = '';
		wlSuccess = '';
		try {
			const res = await fetch('/api/waitlist', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'cancel', id })
			});
			const payload = await res.json();
			if (!res.ok) {
				wlError = payload.error || 'Could not cancel this entry.';
				return;
			}
			wlEntries = wlEntries.filter((entry) => entry.id !== id);
			wlSuccess = 'Waitlist entry cancelled.';
		} catch {
			wlError = 'Network error. Please retry.';
		}
	}
</script>

<div class="mx-auto max-w-[1440px] px-4 py-7 pb-24 sm:px-6 lg:px-8 lg:pb-7">
	{#if data.bookingsPaused}
		<div class="mb-5 flex items-center gap-3 rounded-2xl border border-rose-300/60 bg-rose-500/10 p-4 text-xs font-semibold text-rose-700">
			<PauseCircle class="h-5 w-5 shrink-0" />
			<span>
				Online reservations are temporarily paused by the Hall Administrator. Existing members can still view passes or check in at reception.
			</span>
		</div>
	{/if}

	<!-- Top Booking Header & Filters -->
	<div
		class="th-card mb-6 flex flex-col gap-5 rounded-3xl border p-5 shadow-2xs lg:flex-row lg:items-end lg:justify-between"
	>
		<div>
			<div class="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700">
				<span class="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
				<span>{availableCount} / {data.totalSeats} STUDY DESKS AVAILABLE</span>
			</div>
			<h1 class="mt-2 font-serif text-2xl font-bold sm:text-3xl">
				Reserve Your Study Hall Desk
			</h1>
			<p class="mt-0.5 text-xs" style="color: var(--th-muted);">
				Interactive layout of Study Hall Booking only (excludes reception &amp; waiting lounge).
				{#if loadingSeats}
					<span class="ml-2 font-semibold" style="color: var(--th-accent);">Refreshing...</span>
				{/if}
			</p>
		</div>

		<div class="grid gap-3 sm:grid-cols-3">
			<label class="block">
				<span class="mb-1 block text-[11px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">
					Start Date
				</span>
				<input
					type="date"
					min={data.initialDate}
					bind:value={selectedDate}
					onchange={refreshAvailability}
					class="th-input w-full rounded-xl border px-3 py-2 text-sm font-semibold"
				/>
				<span class="mt-1.5 flex gap-1.5">
					<button
						type="button"
						onclick={() => {
							selectedDate = data.initialDate;
							refreshAvailability();
						}}
						class="rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition {selectedDate ===
						data.initialDate
							? 'border-[#0F1F1C] bg-[#0F1F1C] text-white'
							: 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'}"
					>
						Today
					</button>
					<button
						type="button"
						onclick={() => {
							selectedDate = addDaysIso(data.initialDate, 1);
							refreshAvailability();
						}}
						class="rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition {selectedDate ===
						addDaysIso(data.initialDate, 1)
							? 'border-[#0F1F1C] bg-[#0F1F1C] text-white'
							: 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'}"
					>
						Tomorrow
					</button>
				</span>
			</label>

			<label class="block">
				<span class="mb-1 block text-[11px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">
					Study Shift
				</span>
				<select
					bind:value={selectedShift}
					onchange={refreshAvailability}
					class="th-input w-full rounded-xl border px-3 py-2 text-sm font-semibold"
				>
					{#each activeShifts as shift}
						<option value={shift.id}>{shift.label} ({shift.timing})</option>
					{/each}
				</select>
			</label>

			<label class="block">
				<span class="mb-1 block text-[11px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">
					Pass Duration
				</span>
				<select
					bind:value={selectedPlan}
					class="th-input w-full rounded-xl border px-3 py-2 text-sm font-semibold"
				>
					{#each PLANS as plan}
						<option value={plan.id}>{plan.label}</option>
					{/each}
				</select>
			</label>
		</div>
	</div>

	<div class="grid gap-6 lg:grid-cols-12 lg:items-start">
		<!-- Study Hall 135-Desk Floor Plan -->
		<div class="lg:col-span-8">
			<FloorPlan
				{seats}
				selectedSeatId={selectedSeat?.id ?? null}
				onSelect={(seat) => {
					selectedSeat = seat;
					bookingError = '';
				}}
			/>
		</div>

		<!-- Sticky Reservation Panel -->
		<div id="checkout-panel" class="lg:col-span-4 lg:sticky lg:top-20">
			<div
				class="th-card rounded-3xl border p-6 transition-all duration-300 {selectedSeat
					? 'shadow-md ring-4'
					: 'shadow-sm'}"
				style={selectedSeat
					? 'border-color: var(--th-accent); --tw-ring-color: var(--th-glow);'
					: ''}
			>
				<div class="flex items-center justify-between border-b pb-4" style="border-color: var(--th-border);">
					<div>
						<div class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
							Booking Checkout
						</div>
						<h2 class="mt-0.5 font-serif text-xl font-bold">
							{selectedSeat ? `Desk ${selectedSeat.id}` : 'Pick a Desk'}
						</h2>
					</div>
					<div class="text-right">
						<div class="font-mono text-2xl font-bold">₹{computedPrice}</div>
						<div class="text-[10px] font-bold uppercase" style="color: var(--th-muted);">
							{selectedPlan} PASS
						</div>
					</div>
				</div>

				{#if selectedSeat}
					<div
						in:fly={{ y: 6, duration: 180 }}
						class="mt-4 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 p-3.5 text-xs"
					>
						<div class="flex items-center justify-between font-bold">
							<span>{selectedSeat.zoneLabel}</span>
							<span class="rounded-lg bg-emerald-700 px-2 py-0.5 text-[10px] text-white">
								{selectedSeat.isWindow ? 'Window Desk' : 'Quiet Pod'}
							</span>
						</div>
						<div class="mt-1.5 flex items-center gap-2 text-[11px]" style="color: var(--th-muted);">
							<Clock class="h-3.5 w-3.5 text-emerald-600" />
							<span>Valid: {selectedDate} → {computedEndDate}</span>
						</div>
					</div>
				{:else}
					<div class="th-muted-box mt-4 rounded-2xl border border-dashed p-4 text-center text-xs" style="color: var(--th-muted);">
						Tap any green or amber desk (#1–#135) on the Study Hall map to continue.
					</div>
				{/if}

				<form onsubmit={submitBooking} class="mt-4 space-y-4">
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Full Name *</span>
						<input
							type="text"
							required
							bind:value={memberName}
							placeholder="e.g. Karthikeya Rao"
							class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!nameCheck.ok
								? 'border-rose-500'
								: ''}"
						/>
						{#if !nameCheck.ok}
							<span class="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600">
								<AlertCircle class="h-3 w-3" /> {nameCheck.error}
							</span>
						{/if}
					</label>

					<label class="block">
						<span class="mb-1 block text-xs font-bold">
							Active WhatsApp &amp; SMS Number *
						</span>
						<input
							type="tel"
							required
							bind:value={memberPhone}
							placeholder="10-digit mobile (starts with 6–9)"
							class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm {!phoneCheck.ok
								? 'border-rose-500'
								: ''}"
						/>
						{#if !phoneCheck.ok}
							<span class="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600">
								<AlertCircle class="h-3 w-3" /> {phoneCheck.error}
							</span>
						{:else}
							<span class="mt-1 block text-[11px]" style="color: var(--th-muted);">
								Barcode entry pass PNG &amp; SMS alert will be sent here.
							</span>
						{/if}
					</label>

					<label class="block">
						<span class="mb-1 block text-xs font-bold">Payment Mode</span>
						<select
							bind:value={paymentMode}
							class="th-input w-full rounded-xl border px-3 py-2 text-sm font-semibold"
						>
							<option value="upi">UPI</option>
							<option value="cash">Cash</option>
							<option value="online">Online</option>
						</select>
						<span class="mt-1 block text-[11px]" style="color: var(--th-muted);">
							Reception confirms payment on arrival.
						</span>
					</label>

					{#if !data.user}
						<div class="th-muted-box rounded-2xl border p-3.5">
							<label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
								<input
									type="checkbox"
									bind:checked={createAccount}
									class="h-4 w-4 rounded accent-[#0F1F1C]"
								/>
								<span>Also create my Member Account</span>
							</label>
							{#if createAccount}
								<input
									type="password"
									required
									bind:value={accountPassword}
									placeholder="Min 8 chars, upper, lower & number"
									class="th-input mt-2.5 w-full rounded-xl border px-3 py-2 text-xs"
								/>
								<div class="mt-2 grid grid-cols-2 gap-1 text-[10px]">
									<span class={pwCheck.rules.minLength ? 'text-emerald-600 font-semibold' : 'opacity-60'}>
										✓ 8+ characters
									</span>
									<span class={pwCheck.rules.hasUpper ? 'text-emerald-600 font-semibold' : 'opacity-60'}>
										✓ 1 Uppercase (A–Z)
									</span>
									<span class={pwCheck.rules.hasLower ? 'text-emerald-600 font-semibold' : 'opacity-60'}>
										✓ 1 Lowercase (a–z)
									</span>
									<span class={pwCheck.rules.hasDigit ? 'text-emerald-600 font-semibold' : 'opacity-60'}>
										✓ 1 Number (0–9)
									</span>
								</div>
							{/if}
						</div>
					{/if}

					{#if bookingError}
						<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
							{bookingError}
						</div>
					{/if}

					<button
						type="submit"
						disabled={submitting || !selectedSeat || data.bookingsPaused}
						class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
					>
						<Sparkles class="h-4 w-4" />
						<span>
							{data.bookingsPaused
								? 'Bookings Paused'
								: submitting
									? 'Generating Barcode & Sending...'
									: selectedSeat
										? `Confirm ${selectedSeat.id} · ₹${computedPrice}`
										: 'Select a Desk to Book'}
						</span>
					</button>
				</form>

				<div class="th-muted-box mt-4 flex items-start gap-2 rounded-xl border p-3 text-[11px]" style="color: var(--th-muted);">
					<ShieldCheck class="mt-0.5 h-4 w-4 shrink-0" style="color: var(--th-accent);" />
					<span>
						Double-booking is prevented automatically. Need WhatsApp owner setup? Visit
						<a href="/admin" class="font-bold underline" style="color: var(--th-ink);">Admin Console</a>.
					</span>
				</div>
			</div>

			{#if data.user && data.user.role !== 'admin'}
				<div class="th-card mt-5 rounded-3xl border p-5 shadow-2xs">
					<div class="flex items-center gap-2 text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
						<BellRing class="h-4 w-4" />
						<span>Join Waitlist</span>
					</div>
					<p class="mt-1 text-[11px]" style="color: var(--th-muted);">
						Fully booked? Get a WhatsApp alert when a matching desk opens.
					</p>

					<form onsubmit={joinWaitlist} class="mt-3 space-y-2.5">
						<label class="block">
							<span class="mb-1 block text-[11px] font-bold">Preferred Zone</span>
							<select
								bind:value={wlZone}
								class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold"
							>
								{#each ZONES as z}
									<option value={z.id}>{z.label}</option>
								{/each}
							</select>
						</label>

						<label class="block">
							<span class="mb-1 block text-[11px] font-bold">Specific Desk (Optional)</span>
							<input
								type="text"
								bind:value={wlSeatId}
								placeholder="Blank = any open desk in zone"
								class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs"
							/>
						</label>

						<div class="grid grid-cols-2 gap-2.5">
							<label class="block">
								<span class="mb-1 block text-[11px] font-bold">Shift</span>
								<select
									bind:value={wlShift}
									class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold"
								>
									{#each activeShifts as shift}
										<option value={shift.id}>{shift.label}</option>
									{/each}
								</select>
							</label>
							<label class="block">
								<span class="mb-1 block text-[11px] font-bold">Plan</span>
								<select
									bind:value={wlPlan}
									class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold"
								>
									{#each PLANS as plan}
										<option value={plan.id}>{plan.label}</option>
									{/each}
								</select>
							</label>
						</div>

						<label class="block">
							<span class="mb-1 block text-[11px] font-bold">Start Date</span>
							<input
								type="date"
								min={data.initialDate}
								bind:value={wlStartDate}
								class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold"
							/>
						</label>

						{#if wlError}
							<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-700">
								{wlError}
							</div>
						{/if}
						{#if wlSuccess}
							<div class="rounded-xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-700">
								{wlSuccess}
							</div>
						{/if}

						<button
							type="submit"
							disabled={wlSubmitting}
							class="th-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-sm disabled:opacity-60"
						>
							<BellRing class="h-3.5 w-3.5" />
							<span>{wlSubmitting ? 'Adding...' : 'Notify Me When Open'}</span>
						</button>
					</form>

					{#if wlEntries.length > 0}
						<div class="mt-4 space-y-2">
							<div class="text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">
								My Active Waitlist Entries
							</div>
							{#each wlEntries as entry (entry.id)}
								<div class="th-muted-box flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px]">
									<div class="min-w-0">
										<div class="truncate font-bold">
											{entry.seat_id || (ZONES.find((z) => z.id === entry.zone)?.label ?? entry.zone)}
										</div>
										<div class="font-mono text-[10px]" style="color: var(--th-muted);">
											{entry.shift} · {entry.plan_type} · {entry.start_date}
										</div>
									</div>
									<button
										type="button"
										onclick={() => cancelWaitlist(entry.id)}
										class="shrink-0 rounded-lg border border-rose-300/60 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-700 transition hover:bg-rose-500/20"
									>
										Cancel
									</button>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</div>

<!-- Mobile Sticky Checkout Bar -->
{#if selectedSeat && !confirmedResult}
	<div
		transition:fly={{ y: 20, duration: 200 }}
		class="th-card fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t px-4 py-3 backdrop-blur-xl lg:hidden"
	>
		<div class="min-w-0">
			<div class="truncate text-xs font-bold">
				Desk {selectedSeat.id} · {selectedSeat.zoneLabel}
			</div>
			<div class="font-mono text-[11px] font-bold" style="color: var(--th-accent);">
				₹{computedPrice} · {selectedPlan} pass
			</div>
		</div>
		<button
			type="button"
			onclick={() =>
				document
					.getElementById('checkout-panel')
					?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
			class="th-btn-primary shrink-0 rounded-xl px-4 py-2.5 text-xs font-bold shadow-sm"
		>
			Continue →
		</button>
	</div>
{/if}

<!-- Confirmation & Barcode Pass Modal -->
{#if confirmedResult}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
		role="dialog"
		aria-modal="true"
		aria-label="Booking confirmation"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) confirmedResult = null;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') confirmedResult = null;
		}}
	>
		<div
			transition:scale={{ start: 0.96, duration: 200 }}
			class="th-card max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border p-5 shadow-2xl sm:p-7"
		>
			<div class="flex items-start justify-between gap-4">
				<div class="flex items-center gap-3">
					<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
						<CheckCircle2 class="h-6 w-6" />
					</div>
					<div>
						<h3 class="font-serif text-xl font-bold">
							Desk {confirmedResult.booking.seat_id} Confirmed!
						</h3>
						<div class="mt-0.5 flex flex-wrap items-center gap-2 text-xs" style="color: var(--th-muted);">
							<span>
								Pass Code: <span class="font-mono font-bold" style="color: var(--th-ink);">{confirmedResult.booking.booking_code}</span>
							</span>
							<button
								type="button"
								onclick={() => copyPassCode(confirmedResult!.booking.booking_code)}
								class="th-muted-box inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[10px] font-bold"
							>
								{#if copiedCode}
									<Check class="h-3 w-3 text-emerald-600" />
									<span>Copied</span>
								{:else}
									<Copy class="h-3 w-3" />
									<span>Copy</span>
								{/if}
							</button>
						</div>
					</div>
				</div>
				<button
					type="button"
					bind:this={closeBtn}
					onclick={() => (confirmedResult = null)}
					class="th-muted-box rounded-xl border px-3 py-1.5 text-xs font-bold"
				>
					Close
				</button>
			</div>

			<div class="mt-4 grid gap-2.5 sm:grid-cols-2">
				<div class="th-muted-box flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs">
					<span class="flex items-center gap-2 font-semibold">
						<MessageSquare class="h-4 w-4 text-emerald-600" />
						WhatsApp Barcode Pass
					</span>
					<span
						class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {confirmedResult
							.notifications.whatsappStatus === 'sent'
							? 'bg-emerald-500/20 text-emerald-700'
							: 'bg-amber-500/20 text-amber-700'}"
					>
						{confirmedResult.notifications.whatsappStatus === 'sent'
							? 'Sent'
							: 'Ready (Link in Admin)'}
					</span>
				</div>
				<div class="th-muted-box flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs">
					<span class="flex items-center gap-2 font-semibold">
						<Smartphone class="h-4 w-4" style="color: var(--th-accent);" />
						SMS Alert
					</span>
					<span
						class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {confirmedResult
							.notifications.smsStatus === 'sent'
							? 'bg-emerald-500/20 text-emerald-700'
							: 'bg-amber-500/20 text-amber-700'}"
					>
						{confirmedResult.notifications.smsStatus === 'sent' ? 'Sent' : 'Logged'}
					</span>
				</div>
			</div>

			<div class="th-muted-box mt-4 overflow-hidden rounded-2xl border p-2 shadow-inner">
				<img
					src={`/api/pass/${confirmedResult.booking.booking_code}`}
					alt={`Pass ${confirmedResult.booking.booking_code}`}
					class="h-auto w-full rounded-xl"
				/>
			</div>

			<!-- How to Scan & Use at Reception -->
			<div class="th-muted-box mt-4 rounded-2xl border p-4 text-xs">
				<div class="flex items-center justify-between gap-2">
					<span class="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold tracking-wider uppercase" style="color: var(--th-accent);">
						<ScanBarcode class="h-4 w-4" />
						Where to Scan Your Barcode Pass
					</span>
					<a
						href={`/admin?tab=bookings&code=${encodeURIComponent(confirmedResult.booking.booking_code)}`}
						class="font-semibold underline underline-offset-2"
					>
						Admin Reception Scanner →
					</a>
				</div>
				<ol class="mt-2 grid gap-2 text-[11px] sm:grid-cols-3" style="color: var(--th-muted);">
					<li class="th-card rounded-xl border p-2.5">
						<strong class="block" style="color: var(--th-ink);">1. Arrive at Reception</strong>
						Show this Pass PNG (also sent on WhatsApp) or your Pass ID <span class="font-mono font-bold">{confirmedResult.booking.booking_code}</span>.
					</li>
					<li class="th-card rounded-xl border p-2.5">
						<strong class="block" style="color: var(--th-ink);">2. Staff Scans Barcode / QR</strong>
						Reception scans the Code128 or QR code via phone camera, pass image, or barcode reader in Admin Check-In.
					</li>
					<li class="th-card rounded-xl border p-2.5">
						<strong class="block" style="color: var(--th-ink);">3. Desk Check-In Alert</strong>
						Desk {confirmedResult.booking.seat_id} is marked <strong>Checked In</strong> and you receive a WhatsApp &amp; SMS confirmation.
					</li>
				</ol>
			</div>

			<div class="mt-4 flex flex-wrap gap-2.5">
				<a
					href={`/api/pass/${confirmedResult.booking.booking_code}`}
					download={`${confirmedResult.booking.booking_code}-pass.png`}
					class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
				>
					<Download class="h-4 w-4" />
					<span>Download Pass PNG</span>
				</a>
				<a
					href={`/pass/${confirmedResult.booking.booking_code}`}
					class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold"
				>
					<Printer class="h-4 w-4" />
					<span>Printable View</span>
				</a>
				<a
					href={confirmedResult.notifications.waMeFallbackUrl}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
				>
					<ExternalLink class="h-4 w-4" />
					<span>Open in WhatsApp</span>
				</a>
			</div>
		</div>
	</div>
{/if}
