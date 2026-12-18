<script lang="ts">
	import { goto } from '$app/navigation';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import FloorPlan, { type SeatLive } from '#lib/components/FloorPlan.svelte';
	import {
		PLANS,
		SHIFTS,
		ZONES,
		calculatePrice,
		type PlanType,
		type ShiftId
	} from '#lib/data/floorplan';
	import {
		ArrowRight,
		Building2,
		Clock,
		MessageSquare,
		QrCode,
		ShieldCheck,
		Smartphone,
		Sun,
		Users,
		Zap
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let nowHour = $state(untrack(() => data.serverHour));
	let nowMinute = $state(untrack(() => data.serverMinute));
	let activeShift = $state<ShiftId>(untrack(() => data.defaultShift));
	let activePlan = $state<PlanType>('monthly');
	let previewSeats = $state<SeatLive[]>(untrack(() => data.initialSeats));
	let loadingPreview = $state(false);
	let ambienceOverride = $state<'auto' | 'night' | 'theme'>('auto');

	let activeShifts = $derived(data.shifts?.length ? data.shifts : SHIFTS);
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

	let previewPrice = $derived(calculatePrice(activeShift, activePlan, activeShifts));
	let selectedShiftObj = $derived(
		activeShifts.find((s) => s.id === activeShift) ?? activeShifts[2] ?? SHIFTS[2]
	);
	let previewOpenCount = $derived(previewSeats.filter((s) => s.state !== 'occupied').length);
	let occupancyPct = $derived(
		Math.round(((data.totalSeats - previewOpenCount) / data.totalSeats) * 100)
	);

	let zoneStats = $derived(
		ZONES.filter((z) => z.id !== 'all').map((z) => {
			const inZone = previewSeats.filter((s) => s.zone === z.id);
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

	let clockTimer: ReturnType<typeof setInterval> | null = null;
	let pollTimer: ReturnType<typeof setInterval> | null = null;

	async function selectShift(shiftId: ShiftId) {
		activeShift = shiftId;
		await refreshPreview(shiftId);
	}

	async function refreshPreview(shiftId = activeShift) {
		loadingPreview = true;
		try {
			const res = await fetch(
				`/api/seats?date=${encodeURIComponent(data.today)}&shift=${encodeURIComponent(shiftId)}`
			);
			if (res.ok) {
				const payload = await res.json();
				previewSeats = payload.seats;
			}
		} catch {
			// Keep existing seats if network briefly drops
		} finally {
			loadingPreview = false;
		}
	}

	onMount(() => {
		const syncClock = () => {
			const d = new Date();
			nowHour = d.getHours();
			nowMinute = d.getMinutes();
		};
		syncClock();
		clockTimer = setInterval(syncClock, 30_000);
		pollTimer = setInterval(() => {
			if (document.visibilityState === 'visible') {
				refreshPreview(activeShift);
			}
		}, 45_000);
	});

	onDestroy(() => {
		if (clockTimer) clearInterval(clockTimer);
		if (pollTimer) clearInterval(pollTimer);
	});
</script>

<!-- The Living Reading Room: Theme-Synced / Owl-Night Surface + Real Floor Plan -->
<section
	class="relative overflow-hidden border-b transition-colors duration-700"
	style={isNightHero
		? 'border-color: rgba(255,255,255,0.12); background-color: #0A1614; color: #FAF8F5;'
		: 'border-color: var(--th-border); background-color: var(--th-bg); color: var(--th-ink);'}
>
	<!-- Subtle Architectural Blueprint Dot Grid -->
	<div
		class="pointer-events-none absolute inset-0 transition-opacity duration-700"
		style="background-image: radial-gradient({isNightHero
			? 'rgba(255,255,255,0.14)'
			: 'var(--th-dot)'} 1px, transparent 1px); background-size: 22px 22px;"
	></div>
	<div
		class="pointer-events-none absolute inset-0 transition-opacity duration-700"
		style="background: radial-gradient(ellipse at top right, {isNightHero
			? 'rgba(200,109,59,0.22)'
			: 'var(--th-glow)'}, transparent 58%);"
	></div>

	<div class="relative mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
		<div class="grid gap-8 lg:grid-cols-12 lg:items-start">
			<!-- Left Column: Live Hall Clock, Shift Timeline & Ticket-Stub Pass Estimator -->
			<div class="lg:col-span-6" in:fly={{ y: 12, duration: 280 }}>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div
						class="inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors"
						style={isNightHero
							? 'border-color: rgba(255,255,255,0.16); background: rgba(255,255,255,0.08); color: #6ee7b7;'
							: 'border-color: var(--th-border); background: var(--th-surface); color: var(--th-ink);'}
					>
						<span class="relative flex h-2 w-2">
							<span
								class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"
							></span>
							<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
						</span>
						<span class="font-mono font-bold">{clockLabel}</span>
						<span class="opacity-40">·</span>
						<span>
							<strong>{previewOpenCount}</strong> / {data.totalSeats} Desks Open ({occupancyPct}% filled)
						</span>
					</div>

					<button
						type="button"
						onclick={() => (ambienceOverride = isNightHero ? 'theme' : 'night')}
						class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase transition"
						style={isNightHero
							? 'border-color: rgba(255,255,255,0.16); background: rgba(255,255,255,0.08); color: #F3B082;'
							: 'border-color: var(--th-border); background: var(--th-surface); color: var(--th-muted);'}
						title="Preview theme daylight or owl-hours lighting"
					>
						<Sun class="h-3 w-3" />
						<span>{isNightHero ? 'Theme View' : 'Owl Night View'}</span>
					</button>
				</div>

				<h1 class="mt-5 font-serif text-4xl leading-[1.06] font-bold tracking-tight sm:text-5xl lg:text-[3.4rem]">
					{sessionHeadline}<br />
					<span style="color: {isNightHero ? '#F0A97A' : 'var(--th-accent)'};">
						Pick Your Desk Live.
					</span>
				</h1>

				<p
					class="mt-3.5 max-w-xl text-sm leading-relaxed sm:text-base"
					style="color: {isNightHero ? '#d6d3d1' : 'var(--th-muted)'};"
				>
					33'-9" × 50'-6" climate-controlled reading hall with <strong>135 numbered desks</strong>.
					Tap any lit-lamp desk on the blueprint to reserve and receive an instant
					<strong>WhatsApp Barcode Entry Pass</strong>.
				</p>

				<!-- Live Shift Timeline Ribbon (06:00 -> 22:00 + 24x7 Owl) -->
				<div
					class="mt-6 rounded-2xl border p-4 transition-colors"
					style={isNightHero
						? 'border-color: rgba(255,255,255,0.15); background: rgba(255,255,255,0.06); backdrop-filter: blur(12px);'
						: 'border-color: var(--th-border); background: var(--th-surface);'}
				>
					<div class="flex items-center justify-between text-[11px]">
						<span
							class="inline-flex items-center gap-1.5 font-mono font-bold tracking-wider uppercase"
							style="color: {isNightHero ? '#F0A97A' : 'var(--th-accent)'};"
						>
							<Clock class="h-3.5 w-3.5" />
							Live Shift Timeline
						</span>
						<span class="font-mono text-[11px] opacity-70">
							{isOwlClock ? 'Now: Owl Window (22:00–06:00)' : `Hall Day · ${clockLabel}`}
						</span>
					</div>

					<!-- Daytime Progress Bar (06:00 -> 22:00) -->
					<div class="relative mt-3">
						<div
							class="grid grid-cols-2 gap-1 rounded-xl p-1"
							style="background: {isNightHero ? 'rgba(0,0,0,0.35)' : 'var(--th-surface-muted)'};"
						>
							<button
								type="button"
								onclick={() => selectShift('morning')}
								class="rounded-lg px-3 py-2 text-left transition {activeShift === 'morning'
									? 'th-btn-primary shadow-xs'
									: 'opacity-80 hover:opacity-100'}"
							>
								<div class="flex items-center justify-between text-[11px] font-bold">
									<span>06:00–14:00 Morning</span>
									<span class="font-mono text-emerald-500">{data.perShift.morning} open</span>
								</div>
							</button>
							<button
								type="button"
								onclick={() => selectShift('evening')}
								class="rounded-lg px-3 py-2 text-left transition {activeShift === 'evening'
									? 'th-btn-primary shadow-xs'
									: 'opacity-80 hover:opacity-100'}"
							>
								<div class="flex items-center justify-between text-[11px] font-bold">
									<span>14:00–22:00 Evening</span>
									<span class="font-mono text-emerald-500">{data.perShift.evening} open</span>
								</div>
							</button>
						</div>

						{#if !isOwlClock}
							<div
								class="pointer-events-none relative mt-1.5 h-2 rounded-full"
								style="background: {isNightHero ? 'rgba(255,255,255,0.12)' : 'var(--th-surface-muted)'};"
							>
								<div
									class="h-full rounded-full bg-gradient-to-r from-emerald-500 to-[#C86D3B] transition-all duration-1000 ease-linear"
									style="width: {timelinePct}%"
								></div>
								<span
									class="absolute -top-0.5 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white shadow-xs transition-[left] duration-1000 ease-linear"
									style="left: {timelinePct}%; background-color: var(--th-accent);"
								></span>
							</div>
						{/if}
					</div>

					<!-- All-Day & 24x7 Owl Bands -->
					<div class="mt-2 grid grid-cols-2 gap-1.5">
						<button
							type="button"
							onclick={() => selectShift('fullday')}
							class="flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition"
							style={activeShift === 'fullday'
								? 'border-color: var(--th-accent); background-color: var(--th-accent); color: var(--th-accent-ink);'
								: isNightHero
									? 'border-color: rgba(255,255,255,0.12); background: rgba(255,255,255,0.05);'
									: 'border-color: var(--th-border); background: var(--th-surface-muted);'}
						>
							<span>Full Day (06–22)</span>
							<span class="font-mono text-[11px] font-bold opacity-90">
								{data.perShift.fullday} open
							</span>
						</button>
						<button
							type="button"
							onclick={() => selectShift('24x7')}
							class="flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition"
							style={activeShift === '24x7'
								? 'border-color: var(--th-accent); background-color: var(--th-accent); color: var(--th-accent-ink);'
								: isNightHero
									? 'border-color: rgba(255,255,255,0.12); background: rgba(255,255,255,0.05);'
									: 'border-color: var(--th-border); background: var(--th-surface-muted);'}
						>
							<span>24×7 Owl Pass</span>
							<span class="font-mono text-[11px] font-bold opacity-90">
								{data.perShift['24x7']} open
							</span>
						</button>
					</div>
				</div>

				<!-- Perforated Reception Ticket-Stub Pass Estimator -->
				<div
					class="ticket-stub relative mt-5 rounded-2xl border transition-colors"
					style={isNightHero
						? 'border-color: rgba(255,255,255,0.15); background: #0F1F1C; color: #FFFFFF;'
						: 'border-color: var(--th-border); background: var(--th-surface); color: var(--th-ink);'}
				>
					<div class="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3">
						<div>
							<div
								class="font-mono text-[10px] font-bold tracking-widest uppercase"
								style="color: {isNightHero ? '#F0A97A' : 'var(--th-accent)'};"
							>
								Desk Pass Ticket Stub
							</div>
							<div class="mt-0.5 font-serif text-lg font-bold">
								{selectedShiftObj.label}
							</div>
						</div>
						<div class="text-right">
							<div class="font-mono text-2xl font-bold">₹{previewPrice}</div>
							<div class="font-mono text-[10px] opacity-65">{selectedShiftObj.timing}</div>
						</div>
					</div>

					<!-- Perforated Tear Line -->
					<div class="relative flex items-center px-3">
						<span
							class="-ml-5 h-4 w-4 rounded-full border"
							style={isNightHero
								? 'border-color: rgba(255,255,255,0.15); background: #0A1614;'
								: 'border-color: var(--th-border); background: var(--th-bg);'}
						></span>
						<div
							class="mx-2 flex-1 border-t-2 border-dashed"
							style="border-color: {isNightHero ? 'rgba(255,255,255,0.15)' : 'var(--th-border)'};"
						></div>
						<span
							class="-mr-5 h-4 w-4 rounded-full border"
							style={isNightHero
								? 'border-color: rgba(255,255,255,0.15); background: #0A1614;'
								: 'border-color: var(--th-border); background: var(--th-bg);'}
						></span>
					</div>

					<div class="flex flex-col gap-3 px-5 pt-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
						<div
							class="inline-flex rounded-xl p-1"
							style="background: {isNightHero ? 'rgba(0,0,0,0.35)' : 'var(--th-surface-muted)'};"
						>
							{#each PLANS as p}
								<button
									type="button"
									onclick={() => (activePlan = p.id)}
									class="rounded-lg px-3 py-1.5 font-mono text-[11px] font-bold transition {activePlan ===
									p.id
										? 'th-btn-primary shadow-xs'
										: 'opacity-70 hover:opacity-100'}"
								>
									{p.id.toUpperCase()}
								</button>
							{/each}
						</div>

						<a
							href={`/book?shift=${activeShift}&plan=${activePlan}`}
							class="th-btn-accent inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold shadow-sm"
						>
							<span>Reserve for ₹{previewPrice}</span>
							<ArrowRight class="h-4 w-4" />
						</a>
					</div>
				</div>
			</div>

			<!-- Right Column: Live Architectural 135-Desk Hall Blueprint -->
			<div class="lg:col-span-6" in:fly={{ y: 14, duration: 300, delay: 60 }}>
				<div
					class="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
					style="color: {isNightHero ? '#d6d3d1' : 'var(--th-muted)'};"
				>
					<span class="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase">
						<span class="h-2 w-2 rounded-full bg-emerald-500"></span>
						<span>
							Live Floor · {selectedShiftObj.label}
							{#if loadingPreview}
								<span class="ml-1" style="color: var(--th-accent);">updating...</span>
							{/if}
						</span>
					</span>
					<a
						href={`/book?shift=${activeShift}&plan=${activePlan}`}
						class="inline-flex items-center gap-1 font-bold underline underline-offset-4"
					>
						<span>Tap any desk to book</span>
						<ArrowRight class="h-3.5 w-3.5" />
					</a>
				</div>

				<div class="rounded-3xl shadow-xl ring-1 ring-black/10">
					<FloorPlan
						readOnly={true}
						seats={previewSeats}
						onSelect={(seat) =>
							goto(`/book?shift=${activeShift}&plan=${activePlan}&seat=${seat.id}`)}
					/>
				</div>
			</div>
		</div>
	</div>
</section>

<!-- Architectural Hall Notice Board Ledger + Live Zone Capacity Bars -->
<section class="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
	<div class="th-card rounded-3xl border p-5 shadow-2xs sm:p-6">
		<div class="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5" style="border-color: var(--th-border);">
			<div class="font-mono text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
				Hall Ledger · Study Hall Booking Specs
			</div>
			<div class="font-mono text-[11px]" style="color: var(--th-muted);">
				PAX-135 · 33'-9" × 50'-6" · 3'-3" CORRIDORS
			</div>
		</div>

		<!-- Animated Live Zone Bars -->
		<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			{#each zoneStats as z}
				<a
					href={`/book?shift=${activeShift}&plan=${activePlan}`}
					class="th-muted-box th-card-hover block rounded-2xl border p-3.5"
				>
					<div class="flex items-center justify-between text-xs font-bold">
						<span class="truncate">{z.label}</span>
						<span class="font-mono text-[11px] text-emerald-600">{z.open}/{z.total}</span>
					</div>
					<div class="mt-2 h-2 overflow-hidden rounded-full bg-black/10">
						<div
							class="h-full rounded-full bg-emerald-500 transition-all duration-700"
							style="width: {z.openPct}%"
						></div>
					</div>
				</a>
			{/each}
		</div>

		<div class="mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2 lg:grid-cols-4" style="border-color: var(--th-border);">
			<div class="flex items-start gap-3">
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600">
					<Users class="h-4.5 w-4.5" />
				</div>
				<div>
					<div class="text-xs font-bold">135 Numbered Desks</div>
					<div class="mt-0.5 text-[11px] leading-relaxed" style="color: var(--th-muted);">
						Lit amber lamp = open desk; hatched cover = booked for your shift.
					</div>
				</div>
			</div>

			<div class="flex items-start gap-3">
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15" style="color: var(--th-accent);">
					<Zap class="h-4.5 w-4.5" />
				</div>
				<div>
					<div class="text-xs font-bold">Power + Dual-Band Wi-Fi</div>
					<div class="mt-0.5 text-[11px] leading-relaxed" style="color: var(--th-muted);">
						Dedicated power socket at every desk with quiet climate cooling.
					</div>
				</div>
			</div>

			<div class="flex items-start gap-3">
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600">
					<Building2 class="h-4.5 w-4.5" />
				</div>
				<div>
					<div class="text-xs font-bold">Reception &amp; Lift Access</div>
					<div class="mt-0.5 text-[11px] leading-relaxed" style="color: var(--th-muted);">
						12'-9" × 12'-0" reception lounge, clean washrooms, instant scan-in.
					</div>
				</div>
			</div>

			<div class="flex items-start gap-3">
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl th-muted-box border">
					<ShieldCheck class="h-4.5 w-4.5" style="color: var(--th-accent);" />
				</div>
				<div>
					<div class="text-xs font-bold">WhatsApp + SMS Lifecycle</div>
					<div class="mt-0.5 text-[11px] leading-relaxed" style="color: var(--th-muted);">
						Barcode PNG on booking plus alerts on check-in, expiry, or cancellation.
					</div>
				</div>
			</div>
		</div>

		<div class="mt-5 flex flex-col items-start justify-between gap-4 border-t pt-4 sm:flex-row sm:items-center" style="border-color: var(--th-border);">
			<div class="flex flex-wrap items-center gap-4 text-xs" style="color: var(--th-muted);">
				<span class="inline-flex items-center gap-1.5 font-medium">
					<MessageSquare class="h-3.5 w-3.5 text-emerald-600" />
					WhatsApp Pass PNG
				</span>
				<span class="inline-flex items-center gap-1.5 font-medium">
					<Smartphone class="h-3.5 w-3.5" style="color: var(--th-accent);" />
					SMS Gate Alerts
				</span>
				<span class="inline-flex items-center gap-1.5 font-medium">
					<QrCode class="h-3.5 w-3.5" />
					Code128 + QR Check-in
				</span>
			</div>

			<div class="flex flex-wrap gap-2.5">
				<a
					href="/book"
					class="th-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold"
				>
					<span>Open Full 135-Desk Map</span>
					<ArrowRight class="h-3.5 w-3.5" />
				</a>
				<a
					href="/user"
					class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold hover:opacity-85"
				>
					<span>Member Passes</span>
				</a>
				<a
					href="/admin"
					class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold hover:opacity-85"
				>
					<span>Admin Console</span>
				</a>
			</div>
		</div>
	</div>
</section>
