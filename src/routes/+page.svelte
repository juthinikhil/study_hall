<script lang="ts">
	import { PLANS, SHIFTS, calculatePrice, type PlanType, type ShiftId } from '#lib/data/floorplan';
	import {
		ArrowRight,
		Building2,
		Clock,
		MessageSquare,
		QrCode,
		ShieldCheck,
		Smartphone,
		Sparkles,
		Users,
		Zap
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let activeShift = $state<ShiftId>('fullday');
	let activePlan = $state<PlanType>('monthly');

	let previewPrice = $derived(calculatePrice(activeShift, activePlan));
	let selectedShiftObj = $derived(SHIFTS.find((s) => s.id === activeShift) ?? SHIFTS[2]);
	let occupancyPct = $derived(
		Math.round(((data.totalSeats - data.availableCount) / data.totalSeats) * 100)
	);
</script>

<!-- Dynamic Dark-Emerald Hero + Interactive Live Pass & Price Calculator -->
<section class="relative overflow-hidden bg-[#0A1614] text-white">
	<div
		class="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(200,109,59,0.26),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(16,185,129,0.16),transparent_55%)]"
	></div>
	<div
		class="pointer-events-none absolute inset-0 opacity-20"
		style="background-image: radial-gradient(rgba(255,255,255,0.25) 1px, transparent 1px); background-size: 24px 24px;"
	></div>

	<div
		class="relative mx-auto grid max-w-[1440px] gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:items-center lg:px-8"
	>
		<div class="lg:col-span-7">
			<!-- Live Occupancy Pill + Bar -->
			<div
				class="inline-flex items-center gap-3 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-semibold backdrop-blur-md"
			>
				<span class="relative flex h-2.5 w-2.5">
					<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
					<span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400"></span>
				</span>
				<span class="text-emerald-300">{data.availableCount} / {data.totalSeats} Desks Open Today</span>
				<span class="hidden h-1.5 w-16 overflow-hidden rounded-full bg-white/15 sm:inline-block">
					<span
						class="block h-full rounded-full bg-emerald-400 transition-all duration-700"
						style="width: {100 - occupancyPct}%"
					></span>
				</span>
			</div>

			<h1 class="mt-6 font-serif text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
				Deep Focus.<br />
				<span class="bg-gradient-to-r from-[#F3B082] via-[#F9D5BA] to-white bg-clip-text text-transparent">
					Reserved in 10 Seconds.
				</span>
			</h1>

			<p class="mt-5 max-w-xl text-sm leading-relaxed text-stone-300 sm:text-base">
				Swaroop Study Hall offers <strong class="text-white">135 quiet study desks</strong> inside a
				33'-9" × 50'-6" climate-controlled reading room. Pick your desk on our animated live floor
				plan and get your <strong class="text-white">WhatsApp Barcode Entry Pass</strong> + SMS alert
				instantly.
			</p>

			<!-- Interactive Shift & Plan Live Calculator -->
			<div class="mt-7 max-w-xl rounded-3xl border border-white/15 bg-white/8 p-4 backdrop-blur-xl sm:p-5">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="text-[11px] font-bold tracking-widest text-[#F3B082] uppercase">
						Interactive Pass Estimator
					</span>
					<span class="font-mono text-xs text-stone-300">{selectedShiftObj.timing}</span>
				</div>

				<div class="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
					{#each SHIFTS as s}
						<button
							type="button"
							onclick={() => (activeShift = s.id)}
							class="rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-all {activeShift ===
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
								onclick={() => (activePlan = p.id)}
								class="rounded-lg px-3 py-1.5 text-[11px] font-bold transition {activePlan === p.id
									? 'bg-white text-[#0A1614]'
									: 'text-stone-300 hover:text-white'}"
							>
								{p.id.toUpperCase()}
							</button>
						{/each}
					</div>

					<a
						href={`/book?shift=${activeShift}&plan=${activePlan}`}
						class="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-[#071311] shadow-lg shadow-emerald-500/20 transition hover:-translate-y-0.5 hover:bg-emerald-400"
					>
						<span>Book for ₹{previewPrice}</span>
						<ArrowRight class="h-4 w-4" />
					</a>
				</div>
			</div>
		</div>

		<!-- Animated Glassmorphic Digital Pass Preview -->
		<div class="lg:col-span-5">
			<div
				class="relative rounded-3xl border border-white/15 bg-gradient-to-b from-white/12 to-white/5 p-6 shadow-2xl backdrop-blur-2xl"
			>
				<div class="flex items-center justify-between border-b border-white/10 pb-4">
					<div>
						<div class="text-[10px] font-bold tracking-widest text-[#F3B082] uppercase">
							WhatsApp Instant Delivery
						</div>
						<div class="mt-0.5 font-serif text-xl font-bold">Digital Entry Pass</div>
					</div>
					<span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 font-mono text-[11px] font-bold text-emerald-300">
						<span class="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
						LIVE PASS
					</span>
				</div>

				<div class="mt-4 space-y-2.5 rounded-2xl bg-[#07100E]/90 p-4 text-xs">
					<div class="flex items-center justify-between">
						<span class="text-stone-400">Desk Selected</span>
						<span class="font-mono font-bold text-[#F3B082]">S-024 · Pod B (North)</span>
					</div>
					<div class="flex items-center justify-between">
						<span class="text-stone-400">Shift &amp; Plan</span>
						<span class="font-semibold text-white">
							{selectedShiftObj.label} · ₹{previewPrice}
						</span>
					</div>
					<div class="flex items-center justify-between">
						<span class="text-stone-400">Check-In</span>
						<span class="font-semibold text-emerald-300">Scan Barcode at Reception</span>
					</div>

					<!-- Animated Laser-Sweep Barcode Box -->
					<div class="relative mt-3 overflow-hidden rounded-xl bg-white px-4 py-3.5 text-[#0F1F1C]">
						<div class="scan-beam pointer-events-none absolute inset-x-0 top-1 h-0.5 bg-rose-500/80 shadow-[0_0_8px_#f43f5e]"></div>
						<div class="flex items-center justify-between">
							<div>
								<div class="font-mono text-[10px] font-bold text-stone-400">CODE128 + QR</div>
								<div class="font-mono text-sm font-bold tracking-wider">SSH-2612-8492</div>
							</div>
							<div class="flex items-center gap-0.5">
								{#each [3, 1, 2, 4, 1, 2, 3, 1, 2, 3, 1, 2, 4, 1] as w}
									<span class="inline-block h-8 bg-[#0F1F1C]" style="width: {w * 1.6}px"></span>
								{/each}
							</div>
						</div>
					</div>
				</div>

				<div class="mt-4 flex items-center justify-between text-xs text-stone-300">
					<span class="inline-flex items-center gap-1.5">
						<MessageSquare class="h-3.5 w-3.5 text-emerald-400" />
						WhatsApp Pass PNG
					</span>
					<span class="inline-flex items-center gap-1.5">
						<Smartphone class="h-3.5 w-3.5 text-[#F3B082]" />
						SMS Alert
					</span>
					<a href="/user" class="inline-flex items-center gap-1 font-bold text-white hover:text-[#F3B082]">
						<QrCode class="h-3.5 w-3.5" />
						My Passes
					</a>
				</div>
			</div>
		</div>
	</div>
</section>

<!-- Bento Highlights -->
<section class="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-8">
	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<div class="group rounded-3xl border border-stone-200/80 bg-white p-6 transition-all hover:-translate-y-1 hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 transition group-hover:scale-110">
				<Users class="h-5 w-5" />
			</div>
			<h2 class="mt-4 font-serif text-lg font-bold">135 Study Desks Only</h2>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-500">
				Animated floor plan showing open chairs ready to book and closed/shuttered booked desks.
			</p>
		</div>

		<div class="group rounded-3xl border border-stone-200/80 bg-white p-6 transition-all hover:-translate-y-1 hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50 text-[#C86D3B] transition group-hover:scale-110">
				<Zap class="h-5 w-5" />
			</div>
			<h2 class="mt-4 font-serif text-lg font-bold">Power + Fiber Wi-Fi</h2>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-500">
				Individual power outlet at every desk with dual-band fiber internet and quiet AC cooling.
			</p>
		</div>

		<div class="group rounded-3xl border border-stone-200/80 bg-white p-6 transition-all hover:-translate-y-1 hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 transition group-hover:scale-110">
				<Building2 class="h-5 w-5" />
			</div>
			<h2 class="mt-4 font-serif text-lg font-bold">Reception, Lift &amp; Hygiene</h2>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-500">
				12'-9" × 12'-0" waiting lounge, lift access, 3'-3" wide corridors, and clean washrooms.
			</p>
		</div>

		<div class="group rounded-3xl border border-stone-200/80 bg-white p-6 transition-all hover:-translate-y-1 hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-stone-100 text-[#0F1F1C] transition group-hover:scale-110">
				<ShieldCheck class="h-5 w-5 text-[#C86D3B]" />
			</div>
			<h2 class="mt-4 font-serif text-lg font-bold">WhatsApp + SMS Gate Pass</h2>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-500">
				Instant Code128 barcode &amp; QR pass delivered to your WhatsApp and SMS upon booking.
			</p>
		</div>
	</div>
</section>

<!-- Quick Action Bar -->
<section class="mx-auto max-w-[1440px] px-4 pb-14 sm:px-6 lg:px-8">
	<div
		class="flex flex-col items-start justify-between gap-6 rounded-3xl border border-stone-200 bg-white p-7 shadow-2xs sm:p-10 lg:flex-row lg:items-center"
	>
		<div>
			<div class="inline-flex items-center gap-1.5 text-xs font-bold text-[#C86D3B] uppercase">
				<Sparkles class="h-4 w-4" />
				<span>3-Step Instant Booking</span>
			</div>
			<h2 class="mt-1.5 font-serif text-2xl font-bold text-[#0F1F1C] sm:text-3xl">
				Pick your desk on the interactive 135-seat map
			</h2>
			<p class="mt-1 text-xs text-stone-500 sm:text-sm">
				Separate portals for <a href="/book" class="font-bold underline">Seat Booking</a>,
				<a href="/user" class="font-bold underline">Members</a>, and
				<a href="/admin" class="font-bold underline">Hall Admin</a>.
			</p>
		</div>
		<div class="flex flex-wrap gap-3">
			<a
				href="/book"
				class="inline-flex items-center gap-2 rounded-2xl bg-[#0F1F1C] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#1B3530]"
			>
				<span>Open Seat Map</span>
				<ArrowRight class="h-4 w-4" />
			</a>
			<a
				href="/user"
				class="inline-flex items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50 px-5 py-3.5 text-sm font-semibold text-[#0F1F1C] transition hover:bg-stone-100"
			>
				<span>Member Portal</span>
			</a>
		</div>
	</div>
</section>
