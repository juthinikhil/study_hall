<script lang="ts">
	import FloorPlan, { type SeatLive } from '../src/lib/components/FloorPlan.svelte';
	import {
		PLANS,
		SEATS,
		SHIFTS,
		calculatePrice,
		type PlanType,
		type ShiftId
	} from '../src/lib/data/floorplan';
	import { ArrowRight, BookOpen, CheckCircle2, ExternalLink, QrCode, Sparkles } from '@lucide/svelte';

	const HALL_SERVER_URL = 'http://192.168.31.174:3100';
	const SAMPLE_OCCUPIED = new Set([
		'S-002',
		'S-005',
		'S-012',
		'S-018',
		'S-025',
		'S-037',
		'S-048',
		'S-058',
		'S-071',
		'S-088',
		'S-106',
		'S-114',
		'S-126',
		'S-130'
	]);

	let activeShift = $state<ShiftId>('fullday');
	let activePlan = $state<PlanType>('monthly');
	let selectedSeat = $state<SeatLive | null>(null);

	const seats: SeatLive[] = SEATS.map((s) => ({
		...s,
		state: SAMPLE_OCCUPIED.has(s.id) ? 'occupied' : 'available'
	}));

	let previewPrice = $derived(calculatePrice(activeShift, activePlan));
	let selectedShiftObj = $derived(SHIFTS.find((s) => s.id === activeShift) ?? SHIFTS[2]);
	let openCount = $derived(seats.filter((s) => s.state !== 'occupied').length);
</script>

<div class="min-h-screen bg-[#F7F6F2] text-[#0F1F1C]">
	<header class="sticky top-0 z-30 border-b border-stone-200/80 bg-white/85 backdrop-blur-xl">
		<div class="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
			<div class="flex items-center gap-3">
				<div class="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F1F1C] text-white">
					<BookOpen class="h-5 w-5 text-[#F0A97A]" />
				</div>
				<div>
					<div class="font-serif text-lg font-bold sm:text-xl">Swaroop Study Hall</div>
					<div class="text-[10px] font-semibold tracking-widest text-stone-500 uppercase">
						135 Study Desks · 33'-9" × 50'-6"
					</div>
				</div>
			</div>

			<div class="flex items-center gap-2">
				<a
					href="#floor-plan"
					class="rounded-xl px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 sm:text-sm"
				>
					135-Desk Map
				</a>
				<a
					href={`${HALL_SERVER_URL}/book?shift=${activeShift}&plan=${activePlan}`}
					class="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1F1C] px-4 py-2 text-xs font-bold text-white hover:bg-[#1B3530] sm:text-sm"
				>
					<span>Live Hall Booking</span>
					<ExternalLink class="h-3.5 w-3.5 text-[#F0A97A]" />
				</a>
			</div>
		</div>
	</header>

	<section class="relative overflow-hidden bg-[#0A1614] text-white">
		<div
			class="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(200,109,59,0.26),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(16,185,129,0.16),transparent_55%)]"
		></div>
		<div class="relative mx-auto grid max-w-[1440px] gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:items-center lg:px-8">
			<div class="lg:col-span-7">
				<div class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
					<span class="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
					<span>{openCount} / 135 STUDY DESKS · INTERACTIVE PREVIEW</span>
				</div>
				<h1 class="mt-5 font-serif text-4xl leading-tight font-bold sm:text-5xl">
					Deep Focus.<br />
					<span class="text-[#F3B082]">Reserved in 10 Seconds.</span>
				</h1>
				<p class="mt-4 max-w-xl text-sm text-stone-300 sm:text-base">
					Explore all 135 desks of Swaroop Study Hall below. Confirm live bookings, WhatsApp Barcode
					Passes, and SMS alerts on the Hall Server.
				</p>

				<div class="mt-6 max-w-xl rounded-3xl border border-white/15 bg-white/8 p-4 backdrop-blur-xl">
					<div class="flex items-center justify-between text-xs">
						<span class="font-bold tracking-wider text-[#F3B082] uppercase">Pass Estimator</span>
						<span class="font-mono text-stone-300">{selectedShiftObj.timing}</span>
					</div>
					<div class="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
						{#each SHIFTS as s}
							<button
								type="button"
								onclick={() => (activeShift = s.id)}
								class="rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition {activeShift ===
								s.id
									? 'bg-[#C86D3B] text-white'
									: 'bg-white/5 text-stone-300 hover:bg-white/12'}"
							>
								<div class="truncate">{s.label.split(' ')[0]}</div>
								<div class="font-mono text-[10px] opacity-80">₹{s.monthlyInr}/mo</div>
							</button>
						{/each}
					</div>
					<div class="mt-3 flex flex-wrap items-center justify-between gap-3">
						<div class="inline-flex rounded-xl bg-black/30 p-1">
							{#each PLANS as p}
								<button
									type="button"
									onclick={() => (activePlan = p.id)}
									class="rounded-lg px-3 py-1.5 text-[11px] font-bold {activePlan === p.id
										? 'bg-white text-[#0A1614]'
										: 'text-stone-300'}"
								>
									{p.id.toUpperCase()}
								</button>
							{/each}
						</div>
						<a
							href="#floor-plan"
							class="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-[#071311] hover:bg-emerald-400"
						>
							<span>Preview ₹{previewPrice} on Map</span>
							<ArrowRight class="h-4 w-4" />
						</a>
					</div>
				</div>
			</div>

			<div class="lg:col-span-5">
				<div class="rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur-xl">
					<div class="flex items-center justify-between border-b border-white/10 pb-3">
						<div class="font-serif text-lg font-bold">WhatsApp Barcode Entry Pass</div>
						<QrCode class="h-5 w-5 text-[#F3B082]" />
					</div>
					<div class="mt-4 space-y-2 text-xs text-stone-200">
						<div class="flex justify-between">
							<span class="text-stone-400">Selected Desk</span>
							<span class="font-mono font-bold text-[#F3B082]">
								{selectedSeat ? selectedSeat.id : 'Tap any green desk below'}
							</span>
						</div>
						<div class="flex justify-between">
							<span class="text-stone-400">Selected Shift</span>
							<span>{selectedShiftObj.label} (₹{previewPrice})</span>
						</div>
					</div>
					<a
						href={`${HALL_SERVER_URL}/book?shift=${activeShift}&plan=${activePlan}`}
						class="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#C86D3B] px-4 py-3 text-xs font-bold text-white hover:bg-[#B45E2F]"
					>
						<Sparkles class="h-4 w-4" />
						<span>Book Live on Hall Server ({HALL_SERVER_URL})</span>
					</a>
				</div>
			</div>
		</div>
	</section>

	<section id="floor-plan" class="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
		<div class="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
			<div>
				<h2 class="font-serif text-2xl font-bold sm:text-3xl">
					Interactive 135-Desk Study Hall Blueprint
				</h2>
				<p class="text-xs text-stone-500">
					Tap any open desk to preview the chair animation &amp; reserve on the live server.
				</p>
			</div>
			{#if selectedSeat}
				<div class="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-4 py-1.5 text-xs font-bold text-emerald-900">
					<CheckCircle2 class="h-4 w-4 text-emerald-700" />
					<span>Selected {selectedSeat.id} · {selectedSeat.zoneLabel}</span>
				</div>
			{/if}
		</div>

		<FloorPlan
			{seats}
			selectedSeatId={selectedSeat?.id ?? null}
			onSelect={(seat) => (selectedSeat = seat)}
		/>
	</section>
</div>
