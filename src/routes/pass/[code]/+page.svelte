<script lang="ts">
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { ArrowLeft, CheckCircle2, Download, Printer, ScanBarcode, ShieldCheck } from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let booking = $state(untrack(() => data.booking));
	let checkingIn = $state(false);
	let checkinNotice = $state('');
	let checkinError = $state('');

	async function verifyAndCheckin() {
		if (checkingIn) return;
		checkingIn = true;
		checkinError = '';
		checkinNotice = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'checkin', bookingCode: booking.booking_code })
			});
			const payload = await res.json();
			if (!res.ok) {
				checkinError = payload.error || 'Could not check in pass.';
				return;
			}
			booking = payload.booking;
			checkinNotice = payload.notifications
				? `Checked in! WhatsApp: ${payload.notifications.whatsappStatus} · SMS: ${payload.notifications.smsStatus}`
				: 'Checked in successfully!';
		} catch {
			checkinError = 'Network error during check-in.';
		} finally {
			checkingIn = false;
		}
	}
</script>

<div class="mx-auto max-w-3xl px-4 py-8 sm:px-6" in:fly={{ y: 10, duration: 240 }}>
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
		<a
			href="/book"
			class="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
		>
			<ArrowLeft class="h-4 w-4" />
			<span>Back to Seat Booking</span>
		</a>
		<div class="flex gap-2">
			<a
				href={`/api/pass/${booking.booking_code}`}
				download={`${booking.booking_code}-pass.png`}
				class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
			>
				<Download class="h-4 w-4" />
				<span>Download PNG</span>
			</a>
			<button
				type="button"
				onclick={() => window.print()}
				class="th-card inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold hover:opacity-85"
			>
				<Printer class="h-4 w-4" />
				<span>Print Pass</span>
			</button>
		</div>
	</div>

	<!-- Gate Verification & Admin Check-In Bar -->
	<div
		class="mb-4 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between print:hidden {booking.status ===
		'cancelled'
			? 'border-rose-300/60 bg-rose-500/10 text-rose-700'
			: booking.status === 'checked_in'
				? 'border-emerald-300/60 bg-emerald-500/10 text-emerald-700'
				: 'border-amber-300/60 bg-amber-500/10 text-amber-800'}"
	>
		<div>
			<div class="font-mono text-[11px] font-bold uppercase">
				{booking.status === 'cancelled'
					? 'CANCELLED — NOT VALID FOR ENTRY'
					: booking.status === 'checked_in'
						? `CHECKED IN AT ${booking.checked_in_at ?? 'RECEPTION'}`
						: 'VALID PASS — READY FOR RECEPTION CHECK-IN'}
			</div>
			<div class="mt-0.5 text-xs opacity-90">
				{booking.status === 'confirmed'
					? 'Scan this pass barcode or QR code at Reception (Admin Console → Reception Check-In) to mark entry.'
					: booking.status === 'checked_in'
						? 'Desk entry verified and WhatsApp/SMS check-in alert dispatched.'
						: 'This reservation was cancelled and the desk has been released.'}
			</div>
		</div>

		{#if data.isAdmin && booking.status === 'confirmed'}
			<button
				type="button"
				disabled={checkingIn}
				onclick={verifyAndCheckin}
				class="th-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs disabled:opacity-50"
			>
				<ScanBarcode class="h-4 w-4" />
				<span>{checkingIn ? 'Checking In...' : 'Verify & Check In Now'}</span>
			</button>
		{:else}
			<a
				href={`/admin?tab=bookings&code=${encodeURIComponent(booking.booking_code)}`}
				class="th-card inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold hover:opacity-85"
			>
				<ShieldCheck class="h-3.5 w-3.5" style="color: var(--th-accent);" />
				<span>Reception Scanner</span>
			</a>
		{/if}
	</div>

	{#if checkinNotice}
		<div class="mb-4 rounded-xl border border-emerald-300/60 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-700 print:hidden">
			{checkinNotice}
		</div>
	{/if}
	{#if checkinError}
		<div class="mb-4 rounded-xl border border-rose-300/60 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-700 print:hidden">
			{checkinError}
		</div>
	{/if}

	<div class="th-card overflow-hidden rounded-3xl border shadow-lg">
		<div
			class="px-6 py-5 sm:flex sm:items-center sm:justify-between"
			style="background-color: var(--th-primary); color: var(--th-primary-ink);"
		>
			<div>
				<div class="text-xs font-bold tracking-widest uppercase opacity-80">
					Study Hall Booking · Digital Entry Pass
				</div>
				<h1 class="mt-1 font-serif text-2xl font-bold">{booking.member_name}</h1>
				<div class="mt-0.5 font-mono text-xs opacity-75">
					{formatDisplayPhone(booking.member_phone)}
				</div>
			</div>
			<div
				class="mt-4 rounded-2xl px-5 py-3 text-center sm:mt-0"
				style="background-color: var(--th-accent); color: var(--th-accent-ink);"
			>
				<div class="text-[10px] font-bold tracking-wider uppercase opacity-90">Reserved Seat</div>
				<div class="font-mono text-2xl font-bold">{booking.seat_id}</div>
			</div>
		</div>

		<div class="grid gap-4 p-6 sm:grid-cols-2">
			<div>
				<div class="text-[11px] font-bold tracking-wide uppercase" style="color: var(--th-muted);">Hall Zone</div>
				<div class="mt-0.5 text-sm font-bold">{data.zoneLabel}</div>
			</div>
			<div>
				<div class="text-[11px] font-bold tracking-wide uppercase" style="color: var(--th-muted);">Shift &amp; Plan</div>
				<div class="mt-0.5 text-sm font-bold">
					{data.shiftLabel} · {booking.plan_type.toUpperCase()} (₹{booking.amount_inr})
				</div>
			</div>
			<div>
				<div class="text-[11px] font-bold tracking-wide uppercase" style="color: var(--th-muted);">Valid Dates</div>
				<div class="mt-0.5 font-mono text-sm font-bold text-emerald-600">
					{booking.start_date} → {booking.end_date}
				</div>
			</div>
			<div>
				<div class="text-[11px] font-bold tracking-wide uppercase" style="color: var(--th-muted);">Entry Status</div>
				<div class="mt-0.5 inline-flex items-center gap-1.5 text-sm font-bold capitalize">
					<CheckCircle2 class="h-4 w-4 text-emerald-600" />
					<span>{booking.status.replace('_', ' ')}</span>
				</div>
			</div>
		</div>

		<div class="th-muted-box border-t border-dashed px-6 py-5 text-center">
			<div class="mx-auto inline-block rounded-xl border border-stone-200 bg-white px-6 py-4">
				{@html data.barcodeSvg}
			</div>
			<p class="mt-3 text-xs" style="color: var(--th-muted);">
				Present this barcode at Study Hall Booking Reception (12'-9" × 12'-0") for instant scan &amp;
				check-in.
			</p>
		</div>
	</div>
</div>
