<script lang="ts">
	import { untrack } from 'svelte';
	import FloorPlan, { type SeatLive } from '#lib/components/FloorPlan.svelte';
	import {
		PLANS,
		SHIFTS,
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
		CheckCircle2,
		Clock,
		Download,
		ExternalLink,
		MessageSquare,
		Printer,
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

	let selectedSeat = $state<SeatLive | null>(null);
	let memberName = $state(untrack(() => data.user?.name ?? ''));
	let memberPhone = $state(untrack(() => data.user?.phone ?? ''));
	let createAccount = $state(false);
	let accountPassword = $state('');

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

	let computedPrice = $derived(calculatePrice(selectedShift, selectedPlan));
	let computedDays = $derived(selectedPlan === 'daily' ? 1 : selectedPlan === 'weekly' ? 7 : 30);
	let computedEndDate = $derived(addDaysIso(selectedDate, computedDays));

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
					password: accountPassword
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
</script>

<div class="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
	<!-- Top Booking Header & Filters -->
	<div
		class="mb-6 flex flex-col gap-5 rounded-3xl border border-stone-200/90 bg-white p-5 shadow-2xs lg:flex-row lg:items-end lg:justify-between"
	>
		<div>
			<div class="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
				<span class="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
				<span>{availableCount} / {data.totalSeats} STUDY DESKS AVAILABLE</span>
			</div>
			<h1 class="mt-2 font-serif text-2xl font-bold text-[#0F1F1C] sm:text-3xl">
				Reserve Your Study Hall Desk
			</h1>
			<p class="mt-0.5 text-xs text-stone-500">
				Interactive layout of Swaroop Study Hall only (excludes reception &amp; waiting lounge).
				{#if loadingSeats}
					<span class="ml-2 font-semibold text-[#C86D3B]">Refreshing...</span>
				{/if}
			</p>
		</div>

		<div class="grid gap-3 sm:grid-cols-3">
			<label class="block">
				<span class="mb-1 block text-[11px] font-bold tracking-wider text-stone-500 uppercase">
					Start Date
				</span>
				<input
					type="date"
					min={data.initialDate}
					bind:value={selectedDate}
					onchange={refreshAvailability}
					class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold focus:border-[#C86D3B] focus:bg-white focus:outline-none"
				/>
			</label>

			<label class="block">
				<span class="mb-1 block text-[11px] font-bold tracking-wider text-stone-500 uppercase">
					Study Shift
				</span>
				<select
					bind:value={selectedShift}
					onchange={refreshAvailability}
					class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold focus:border-[#C86D3B] focus:bg-white focus:outline-none"
				>
					{#each SHIFTS as shift}
						<option value={shift.id}>{shift.label} ({shift.timing})</option>
					{/each}
				</select>
			</label>

			<label class="block">
				<span class="mb-1 block text-[11px] font-bold tracking-wider text-stone-500 uppercase">
					Pass Duration
				</span>
				<select
					bind:value={selectedPlan}
					class="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold focus:border-[#C86D3B] focus:bg-white focus:outline-none"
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
		<div class="lg:col-span-4 lg:sticky lg:top-20">
			<div class="rounded-3xl border border-stone-200/90 bg-white p-6 shadow-sm">
				<div class="flex items-center justify-between border-b border-stone-100 pb-4">
					<div>
						<div class="text-[11px] font-bold tracking-widest text-[#C86D3B] uppercase">
							Booking Checkout
						</div>
						<h2 class="mt-0.5 font-serif text-xl font-bold">
							{selectedSeat ? `Desk ${selectedSeat.id}` : 'Pick a Desk'}
						</h2>
					</div>
					<div class="text-right">
						<div class="font-mono text-2xl font-bold text-[#0F1F1C]">₹{computedPrice}</div>
						<div class="text-[10px] font-bold text-stone-500 uppercase">
							{selectedPlan} PASS
						</div>
					</div>
				</div>

				{#if selectedSeat}
					<div class="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-[#0F1F1C]">
						<div class="flex items-center justify-between font-bold">
							<span>{selectedSeat.zoneLabel}</span>
							<span class="rounded-lg bg-emerald-700 px-2 py-0.5 text-[10px] text-white">
								{selectedSeat.isWindow ? 'Window Desk' : 'Quiet Pod'}
							</span>
						</div>
						<div class="mt-1.5 flex items-center gap-2 text-[11px] text-stone-600">
							<Clock class="h-3.5 w-3.5 text-emerald-700" />
							<span>Valid: {selectedDate} → {computedEndDate}</span>
						</div>
					</div>
				{:else}
					<div class="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-center text-xs text-stone-500">
						Tap any green or amber desk (#1–#135) on the Study Hall map to continue.
					</div>
				{/if}

				<form onsubmit={submitBooking} class="mt-4 space-y-4">
					<label class="block">
						<span class="mb-1 block text-xs font-bold text-[#0F1F1C]">Full Name *</span>
						<input
							type="text"
							required
							bind:value={memberName}
							placeholder="e.g. Karthikeya Swaroop"
							class="w-full rounded-xl border bg-stone-50 px-3.5 py-2.5 text-sm focus:bg-white focus:outline-none {!nameCheck.ok
								? 'border-rose-400 focus:border-rose-500'
								: 'border-stone-200 focus:border-[#C86D3B]'}"
						/>
						{#if !nameCheck.ok}
							<span class="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600">
								<AlertCircle class="h-3 w-3" /> {nameCheck.error}
							</span>
						{/if}
					</label>

					<label class="block">
						<span class="mb-1 block text-xs font-bold text-[#0F1F1C]">
							Active WhatsApp &amp; SMS Number *
						</span>
						<input
							type="tel"
							required
							bind:value={memberPhone}
							placeholder="10-digit mobile (starts with 6–9)"
							class="w-full rounded-xl border bg-stone-50 px-3.5 py-2.5 font-mono text-sm focus:bg-white focus:outline-none {!phoneCheck.ok
								? 'border-rose-400 focus:border-rose-500'
								: 'border-stone-200 focus:border-[#C86D3B]'}"
						/>
						{#if !phoneCheck.ok}
							<span class="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600">
								<AlertCircle class="h-3 w-3" /> {phoneCheck.error}
							</span>
						{:else}
							<span class="mt-1 block text-[11px] text-stone-500">
								Barcode entry pass PNG &amp; SMS alert will be sent here.
							</span>
						{/if}
					</label>

					{#if !data.user}
						<div class="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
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
									class="mt-2.5 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs focus:border-[#C86D3B] focus:outline-none"
								/>
								<div class="mt-2 grid grid-cols-2 gap-1 text-[10px]">
									<span class={pwCheck.rules.minLength ? 'text-emerald-700 font-semibold' : 'text-stone-400'}>
										✓ 8+ characters
									</span>
									<span class={pwCheck.rules.hasUpper ? 'text-emerald-700 font-semibold' : 'text-stone-400'}>
										✓ 1 Uppercase (A–Z)
									</span>
									<span class={pwCheck.rules.hasLower ? 'text-emerald-700 font-semibold' : 'text-stone-400'}>
										✓ 1 Lowercase (a–z)
									</span>
									<span class={pwCheck.rules.hasDigit ? 'text-emerald-700 font-semibold' : 'text-stone-400'}>
										✓ 1 Number (0–9)
									</span>
								</div>
							{/if}
						</div>
					{/if}

					{#if bookingError}
						<div class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
							{bookingError}
						</div>
					{/if}

					<button
						type="submit"
						disabled={submitting || !selectedSeat}
						class="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0F1F1C] px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1B3530] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<Sparkles class="h-4 w-4 text-[#F0A97A]" />
						<span>
							{submitting
								? 'Generating Barcode & Sending...'
								: selectedSeat
									? `Confirm ${selectedSeat.id} · ₹${computedPrice}`
									: 'Select a Desk to Book'}
						</span>
					</button>
				</form>

				<div class="mt-4 flex items-start gap-2 rounded-xl bg-stone-50 p-3 text-[11px] text-stone-500">
					<ShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-[#C86D3B]" />
					<span>
						Double-booking is prevented automatically. Need WhatsApp owner setup? Visit
						<a href="/admin" class="font-bold text-[#0F1F1C] underline">Admin Console</a>.
					</span>
				</div>
			</div>
		</div>
	</div>
</div>

<!-- Confirmation & Barcode Pass Modal -->
{#if confirmedResult}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
		<div class="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-stone-200 bg-[#F7F6F2] p-5 shadow-2xl sm:p-7">
			<div class="flex items-start justify-between gap-4">
				<div class="flex items-center gap-3">
					<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
						<CheckCircle2 class="h-6 w-6" />
					</div>
					<div>
						<h3 class="font-serif text-xl font-bold text-[#0F1F1C]">
							Desk {confirmedResult.booking.seat_id} Confirmed!
						</h3>
						<p class="text-xs text-stone-500">
							Pass Code: <span class="font-mono font-bold text-[#0F1F1C]">{confirmedResult.booking.booking_code}</span>
						</p>
					</div>
				</div>
				<button
					type="button"
					onclick={() => (confirmedResult = null)}
					class="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold hover:bg-stone-100"
				>
					Close
				</button>
			</div>

			<div class="mt-4 grid gap-2.5 sm:grid-cols-2">
				<div class="flex items-center justify-between rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs">
					<span class="flex items-center gap-2 font-semibold">
						<MessageSquare class="h-4 w-4 text-emerald-600" />
						WhatsApp Barcode Pass
					</span>
					<span
						class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {confirmedResult
							.notifications.whatsappStatus === 'sent'
							? 'bg-emerald-100 text-emerald-800'
							: 'bg-amber-100 text-amber-800'}"
					>
						{confirmedResult.notifications.whatsappStatus === 'sent'
							? 'Sent'
							: 'Ready (Link in Admin)'}
					</span>
				</div>
				<div class="flex items-center justify-between rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs">
					<span class="flex items-center gap-2 font-semibold">
						<Smartphone class="h-4 w-4 text-[#C86D3B]" />
						SMS Alert
					</span>
					<span
						class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {confirmedResult
							.notifications.smsStatus === 'sent'
							? 'bg-emerald-100 text-emerald-800'
							: 'bg-amber-100 text-amber-800'}"
					>
						{confirmedResult.notifications.smsStatus === 'sent' ? 'Sent' : 'Logged'}
					</span>
				</div>
			</div>

			<div class="mt-4 overflow-hidden rounded-2xl border border-stone-200 bg-white p-2 shadow-inner">
				<img
					src={`/api/pass/${confirmedResult.booking.booking_code}`}
					alt={`Pass ${confirmedResult.booking.booking_code}`}
					class="h-auto w-full rounded-xl"
				/>
			</div>

			<div class="mt-4 flex flex-wrap gap-2.5">
				<a
					href={`/api/pass/${confirmedResult.booking.booking_code}`}
					download={`${confirmedResult.booking.booking_code}-pass.png`}
					class="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1F1C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1B3530]"
				>
					<Download class="h-4 w-4" />
					<span>Download Pass PNG</span>
				</a>
				<a
					href={`/pass/${confirmedResult.booking.booking_code}`}
					class="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-[#0F1F1C] hover:bg-stone-100"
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
