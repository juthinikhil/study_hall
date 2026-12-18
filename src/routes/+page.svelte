<script lang="ts">
	import { SHIFTS } from '#lib/data/floorplan';
	import {
		ArrowRight,
		Building2,
		CheckCircle2,
		Clock,
		MapPin,
		MessageSquare,
		QrCode,
		ShieldCheck,
		Smartphone,
		Sparkles,
		Users,
		Wifi,
		Zap
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<!-- Modern Hero Section -->
<section class="relative overflow-hidden bg-[#0F1F1C] text-white">
	<div
		class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(200,109,59,0.22),transparent_50%),radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.14),transparent_50%)]"
	></div>
	<div
		class="relative mx-auto grid max-w-[1440px] gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:items-center lg:px-8"
	>
		<div class="lg:col-span-7">
			<div
				class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-[#F0A97A] backdrop-blur-md"
			>
				<span class="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
				<span>LIVE HALL STATUS · {data.availableCount} OF {data.totalSeats} STUDY DESKS OPEN</span>
			</div>

			<h1 class="mt-5 font-serif text-4xl leading-[1.08] font-bold tracking-tight sm:text-6xl">
				Focused Silence.<br />
				<span class="bg-gradient-to-r from-[#F0A97A] to-[#FBD5B8] bg-clip-text text-transparent">
					Your Desk, Reserved.
				</span>
			</h1>

			<p class="mt-5 max-w-2xl text-sm leading-relaxed text-stone-300 sm:text-base">
				Welcome to <strong class="text-white">Swaroop Study Hall</strong> — a purpose-built
				33'-9" × 50'-6" academic reading room with <strong class="text-white">135 ergonomic desks</strong>,
				individual power sockets, fiber Wi-Fi, and instant <strong class="text-white">WhatsApp Barcode Pass</strong> +
				SMS alerts upon booking.
			</p>

			<div class="mt-8 flex flex-wrap items-center gap-3.5">
				<a
					href="/book"
					class="inline-flex items-center gap-2 rounded-2xl bg-[#C86D3B] px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#C86D3B]/25 transition hover:-translate-y-0.5 hover:bg-[#B45E2F]"
				>
					<span>Open 135-Seat Booking Map</span>
					<ArrowRight class="h-4 w-4" />
				</a>
				<a
					href="/signup"
					class="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/15"
				>
					<QrCode class="h-4 w-4 text-[#F0A97A]" />
					<span>Member Sign Up &amp; Passes</span>
				</a>
			</div>
		</div>

		<!-- Modern Floating Digital Pass Showcase -->
		<div class="lg:col-span-5">
			<div
				class="rounded-3xl border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl"
			>
				<div class="flex items-center justify-between border-b border-white/10 pb-4">
					<div>
						<div class="text-[10px] font-bold tracking-widest text-[#F0A97A] uppercase">
							Instant WhatsApp Delivery
						</div>
						<div class="mt-1 font-serif text-xl font-bold">Digital Barcode Entry Pass</div>
					</div>
					<span class="rounded-xl bg-emerald-500/20 px-3 py-1 font-mono text-xs font-bold text-emerald-300">
						AUTO-SENT
					</span>
				</div>

				<div class="mt-4 space-y-3 rounded-2xl bg-[#0A1513]/80 p-4 text-xs">
					<div class="flex items-center justify-between">
						<span class="text-stone-400">Study Hall</span>
						<span class="font-bold text-white">Swaroop Study Hall (PAX-135)</span>
					</div>
					<div class="flex items-center justify-between">
						<span class="text-stone-400">Reserved Desk</span>
						<span class="font-mono font-bold text-[#F0A97A]">S-024 · Pod B (Quiet North)</span>
					</div>
					<div class="flex items-center justify-between">
						<span class="text-stone-400">Shift Access</span>
						<span class="font-semibold text-white">Full Day · 06:00 AM – 10:00 PM</span>
					</div>
					<div class="mt-2 flex items-center justify-between rounded-xl bg-white px-4 py-3 text-[#0F1F1C]">
						<div class="space-y-0.5">
							<div class="font-mono text-[10px] font-bold text-stone-500">CODE128 + QR PASS</div>
							<div class="font-mono text-sm font-bold">SSH-2612-8492</div>
						</div>
						<div class="flex items-center gap-0.5">
							{#each [3, 1, 2, 4, 1, 2, 3, 1, 2, 3, 1, 2, 4, 1] as w}
								<span class="inline-block h-8 bg-[#0F1F1C]" style="width: {w * 1.6}px"></span>
							{/each}
						</div>
					</div>
				</div>

				<div class="mt-4 flex items-center justify-between text-xs text-stone-300">
					<span class="inline-flex items-center gap-1.5">
						<MessageSquare class="h-3.5 w-3.5 text-emerald-400" />
						WhatsApp Image + Caption
					</span>
					<span class="inline-flex items-center gap-1.5">
						<Smartphone class="h-3.5 w-3.5 text-[#F0A97A]" />
						SMS Alert Included
					</span>
				</div>
			</div>
		</div>
	</div>
</section>

<!-- Modern Bento Amenities Grid -->
<section class="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-8">
	<div class="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
		<div>
			<div class="text-xs font-bold tracking-widest text-[#C86D3B] uppercase">
				Designed for Serious Aspirants
			</div>
			<h2 class="mt-1 font-serif text-3xl font-bold text-[#0F1F1C]">
				Everything Inside Swaroop Study Hall
			</h2>
		</div>
		<a
			href="/book"
			class="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F1F1C] hover:text-[#C86D3B]"
		>
			<span>Inspect all 135 seats</span>
			<ArrowRight class="h-4 w-4" />
		</a>
	</div>

	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<div class="rounded-3xl border border-stone-200/90 bg-white p-6 shadow-2xs transition hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
				<Users class="h-5 w-5" />
			</div>
			<h3 class="mt-4 font-serif text-lg font-bold">135 Study-Only Desks</h3>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-600">
				Spacious 33'-9" × 50'-6" hall divided into Window Wings and Central Quiet Pods with ergonomic chairs.
			</p>
		</div>

		<div class="rounded-3xl border border-stone-200/90 bg-white p-6 shadow-2xs transition hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50 text-[#C86D3B]">
				<Zap class="h-5 w-5" />
			</div>
			<h3 class="mt-4 font-serif text-lg font-bold">Power + Fiber Wi-Fi</h3>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-600">
				Every desk has its own universal charging point backed by high-speed dual-band fiber internet.
			</p>
		</div>

		<div class="rounded-3xl border border-stone-200/90 bg-white p-6 shadow-2xs transition hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
				<Building2 class="h-5 w-5" />
			</div>
			<h3 class="mt-4 font-serif text-lg font-bold">Reception, Lift &amp; Hygiene</h3>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-600">
				Dedicated 12'-9" × 12'-0" reception &amp; waiting lounge, lift access, 3'-3" corridors, and clean washrooms.
			</p>
		</div>

		<div class="rounded-3xl border border-stone-200/90 bg-white p-6 shadow-2xs transition hover:shadow-md">
			<div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-stone-100 text-[#0F1F1C]">
				<ShieldCheck class="h-5 w-5 text-[#C86D3B]" />
			</div>
			<h3 class="mt-4 font-serif text-lg font-bold">Barcode Gate Check-In</h3>
			<p class="mt-1.5 text-xs leading-relaxed text-stone-600">
				Receive your Code128 Barcode Pass on WhatsApp and SMS immediately after booking—scan at reception.
			</p>
		</div>
	</div>
</section>

<!-- Flexible Shift Plans (Click directly to /book?shift=...) -->
<section class="border-y border-stone-200/80 bg-white py-12">
	<div class="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
		<div class="mb-8 text-center">
			<div class="text-xs font-bold tracking-widest text-[#C86D3B] uppercase">
				Simple Shift Plans
			</div>
			<h2 class="mt-1 font-serif text-3xl font-bold text-[#0F1F1C]">
				Pick Your Study Schedule &amp; Reserve a Desk
			</h2>
			<p class="mt-2 text-xs text-stone-500 sm:text-sm">
				Select any pass below to open the live 135-seat booking map pre-filtered for that shift.
			</p>
		</div>

		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			{#each SHIFTS as shift, idx}
				<a
					href={`/book?shift=${shift.id}`}
					class="group flex flex-col justify-between rounded-3xl border p-6 transition hover:-translate-y-1 hover:shadow-lg {idx ===
					2
						? 'border-[#0F1F1C] bg-[#0F1F1C] text-white'
						: 'border-stone-200 bg-[#FAF9F6] text-[#0F1F1C]'}"
				>
					<div>
						<span
							class="inline-block rounded-full px-3 py-1 text-[10px] font-bold uppercase {idx === 2
								? 'bg-[#C86D3B] text-white'
								: 'bg-stone-200/80 text-stone-700'}"
						>
							{shift.badge}
						</span>
						<h3 class="mt-4 font-serif text-xl font-bold">{shift.label}</h3>
						<div class="mt-1 flex items-center gap-1.5 text-xs {idx === 2 ? 'text-stone-300' : 'text-stone-500'}">
							<Clock class="h-3.5 w-3.5" />
							<span>{shift.timing}</span>
						</div>
					</div>

					<div class="mt-6 border-t pt-4 {idx === 2 ? 'border-white/15' : 'border-stone-200'}">
						<div class="flex items-baseline justify-between">
							<div>
								<span class="font-mono text-2xl font-bold">₹{shift.monthlyInr}</span>
								<span class="text-xs {idx === 2 ? 'text-stone-300' : 'text-stone-500'}">/month</span>
							</div>
							<span class="text-xs font-semibold {idx === 2 ? 'text-[#F0A97A]' : 'text-[#C86D3B]'}">
								₹{shift.dailyInr}/day
							</span>
						</div>
						<div
							class="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition {idx ===
							2
								? 'bg-white text-[#0F1F1C] group-hover:bg-[#F0A97A]'
								: 'bg-[#0F1F1C] text-white group-hover:bg-[#C86D3B]'}"
						>
							<span>Select Seat for {shift.label}</span>
							<ArrowRight class="h-3.5 w-3.5" />
						</div>
					</div>
				</a>
			{/each}
		</div>
	</div>
</section>

<!-- Quick Onboarding CTA -->
<section class="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-8">
	<div
		class="flex flex-col items-start justify-between gap-6 rounded-3xl border border-stone-200 bg-gradient-to-r from-[#F4EFE6] to-white p-7 sm:p-10 lg:flex-row lg:items-center"
	>
		<div>
			<div class="inline-flex items-center gap-1.5 text-xs font-bold text-[#C86D3B] uppercase">
				<Sparkles class="h-4 w-4" />
				<span>Ready in Under 60 Seconds</span>
			</div>
			<h2 class="mt-2 font-serif text-2xl font-bold text-[#0F1F1C] sm:text-3xl">
				Reserve your desk now &amp; get your WhatsApp Barcode Pass
			</h2>
			<p class="mt-1.5 max-w-xl text-xs text-stone-600 sm:text-sm">
				No long forms. Pick your desk on our dedicated Study Hall floor plan, enter your active
				WhatsApp mobile number, and walk right in.
			</p>
		</div>
		<div class="flex flex-wrap gap-3">
			<a
				href="/book"
				class="inline-flex items-center gap-2 rounded-2xl bg-[#0F1F1C] px-6 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#1B3530]"
			>
				<span>Go to Seat Booking</span>
				<ArrowRight class="h-4 w-4" />
			</a>
			<a
				href="/admin"
				class="inline-flex items-center gap-2 rounded-2xl border border-stone-300 bg-white px-5 py-3.5 text-sm font-semibold text-[#0F1F1C] hover:bg-stone-50"
			>
				<span>Owner / Admin Console</span>
			</a>
		</div>
	</div>
</section>
