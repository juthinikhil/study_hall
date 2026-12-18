<script lang="ts">
	import { PILLARS, ZONES, type SeatDef } from '#lib/data/floorplan';
	import { ZoomIn, ZoomOut, RotateCcw, LayoutGrid, Map as MapIcon, Zap, Sun, Lock } from '@lucide/svelte';

	export interface SeatLive extends SeatDef {
		state: 'available' | 'occupied' | 'partial';
		bookedShifts?: string[];
	}

	let {
		seats,
		selectedSeatId = null,
		onSelect,
		readOnly = false
	}: {
		seats: SeatLive[];
		selectedSeatId?: string | null;
		onSelect?: (seat: SeatLive) => void;
		readOnly?: boolean;
	} = $props();

	let viewMode = $state<'blueprint' | 'grid'>('blueprint');
	let activeZone = $state('all');
	let zoom = $state(1);
	let hoveredSeat = $state<SeatLive | null>(null);

	let filteredSeats = $derived(
		activeZone === 'all' ? seats : seats.filter((s) => s.zone === activeZone)
	);

	let openCounts = $derived.by(() => {
		const counts: Record<string, number> = { all: 0 };
		for (const s of seats) {
			if (s.state !== 'occupied') {
				counts.all++;
				counts[s.zone] = (counts[s.zone] ?? 0) + 1;
			}
		}
		return counts;
	});

	function deskFill(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#0F1F1C';
		if (seat.state === 'occupied') return '#F1F5F9';
		if (seat.state === 'partial') return '#FFFBEB';
		return '#ECFDF5';
	}

	function deskStroke(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#C86D3B';
		if (seat.state === 'occupied') return '#94A3B8';
		if (seat.state === 'partial') return '#F59E0B';
		return '#10B981';
	}

	function deskTextColor(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#FFFFFF';
		if (seat.state === 'occupied') return '#64748B';
		if (seat.state === 'partial') return '#B45309';
		return '#047857';
	}
</script>

<div class="th-card overflow-hidden rounded-3xl border shadow-sm">
	<!-- Dynamic Zone Pills & View Controls -->
	<div class="flex flex-col gap-3 border-b p-4 backdrop-blur-md" style="border-color: var(--th-border);">
		{#if !readOnly}
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-1.5">
				{#each ZONES as z}
					<button
						type="button"
						onclick={() => (activeZone = z.id)}
						class="rounded-full px-3 py-1.5 text-[11px] font-semibold transition-all {activeZone === z.id
							? 'th-btn-primary shadow-xs'
							: 'th-muted-box border hover:opacity-85'}"
					>
						{z.label}
						<span class="ml-1 font-mono text-[10px] opacity-70">{openCounts[z.id] ?? 0}</span>
					</button>
				{/each}
			</div>

			<div class="flex items-center gap-2">
				<div class="th-muted-box inline-flex rounded-full border p-0.5">
					<button
						type="button"
						onclick={() => (viewMode = 'blueprint')}
						class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition {viewMode ===
						'blueprint'
							? 'th-btn-primary shadow-xs'
							: 'opacity-75 hover:opacity-100'}"
					>
						<MapIcon class="h-3.5 w-3.5" />
						<span>Blueprint</span>
					</button>
					<button
						type="button"
						onclick={() => (viewMode = 'grid')}
						class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition {viewMode ===
						'grid'
							? 'th-btn-primary shadow-xs'
							: 'opacity-75 hover:opacity-100'}"
					>
						<LayoutGrid class="h-3.5 w-3.5" />
						<span>Grid</span>
					</button>
				</div>

				{#if viewMode === 'blueprint'}
					<div class="hidden items-center gap-1 sm:flex">
						<button
							type="button"
							onclick={() => (zoom = Math.max(0.75, +(zoom - 0.15).toFixed(2)))}
							class="th-muted-box rounded-full border p-1.5 hover:opacity-80"
							title="Zoom out"
						>
							<ZoomOut class="h-3.5 w-3.5" />
						</button>
						<span class="min-w-[38px] text-center font-mono text-[11px] font-semibold" style="color: var(--th-muted);">
							{Math.round(zoom * 100)}%
						</span>
						<button
							type="button"
							onclick={() => (zoom = Math.min(1.5, +(zoom + 0.15).toFixed(2)))}
							class="th-muted-box rounded-full border p-1.5 hover:opacity-80"
							title="Zoom in"
						>
							<ZoomIn class="h-3.5 w-3.5" />
						</button>
						<button
							type="button"
							onclick={() => (zoom = 1)}
							class="th-muted-box rounded-full border p-1.5 hover:opacity-80"
							title="Reset zoom"
						>
							<RotateCcw class="h-3.5 w-3.5" />
						</button>
					</div>
				{/if}
			</div>
		</div>
		{/if}

		<!-- Animated Legend + Live Hover Inspector -->
		<div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
			<div class="flex flex-wrap items-center gap-4 font-medium" style="color: var(--th-muted);">
				<span class="inline-flex items-center gap-1.5">
					<span class="h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
					Open (Lamp Lit)
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="h-2.5 w-2.5 rounded-full bg-amber-400"></span>
					Half-Day Open
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="h-2.5 w-2.5 rounded-sm bg-slate-400"></span>
					Closed / Booked
				</span>
				<span class="inline-flex items-center gap-1.5 font-semibold" style="color: var(--th-ink);">
					<span class="h-2.5 w-2.5 rounded-full bg-[#0F1F1C] ring-2 ring-[#C86D3B]"></span>
					Selected
				</span>
			</div>

			{#if hoveredSeat}
				<div class="th-muted-box inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-bold">
					<span>{hoveredSeat.id}</span>
					<span class="font-sans font-medium" style="color: var(--th-muted);">· {hoveredSeat.zoneLabel}</span>
					<span
						class="rounded-full px-2 py-0.5 text-[9px] uppercase {hoveredSeat.state === 'occupied'
							? 'bg-slate-200 text-slate-700'
							: 'bg-emerald-100 text-emerald-800'}"
					>
						{hoveredSeat.state === 'occupied' ? 'Closed' : 'Open'}
					</span>
				</div>
			{/if}
		</div>
	</div>

	{#if viewMode === 'blueprint'}
		<div class="overflow-auto p-3 sm:p-5" style="background: var(--th-surface-muted);">
			<div
				class="mx-auto transition-all duration-200"
				style="width: {Math.round(100 * zoom)}%; min-width: {zoom > 1 ? `${Math.round(680 * zoom)}px` : '100%'}; max-width: 920px;"
			>
				<svg
					viewBox="0 0 880 1020"
					class="h-auto w-full select-none rounded-2xl border border-stone-200/90 bg-white shadow-xs"
					role="img"
					aria-label="Study Hall Booking 135-Desk Seating Layout"
				>
					<defs>
						<pattern id="halldots" width="20" height="20" patternUnits="userSpaceOnUse">
							<circle cx="10" cy="10" r="0.8" fill="#E7E5E4" />
						</pattern>
						<pattern id="closedHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
							<line x1="0" y1="0" x2="0" y2="8" stroke="#CBD5E1" stroke-width="2" />
						</pattern>
						<linearGradient id="daylightGrad" x1="0" y1="0" x2="1" y2="0">
							<stop offset="0" stop-color="#FDE68A" stop-opacity="0" />
							<stop offset="0.5" stop-color="#FDE68A" stop-opacity="0.16" />
							<stop offset="1" stop-color="#FDE68A" stop-opacity="0" />
						</linearGradient>
						<clipPath id="hallInterior">
							<rect x="56" y="48" width="768" height="926" rx="10" />
						</clipPath>
					</defs>

					<!-- Study Hall Interior ONLY (33'-9" x 50'-6" · PAX-135) -->
					<rect x="56" y="48" width="768" height="926" fill="url(#halldots)" stroke="#0F1F1C" stroke-width="2.5" rx="10" />

					<!-- Window Glazing Markers -->
					<line x1="120" y1="48" x2="780" y2="48" stroke="#38BDF8" stroke-width="3.5" stroke-dasharray="18 14" opacity="0.55" />
					<line x1="56" y1="90" x2="56" y2="930" stroke="#38BDF8" stroke-width="3.5" stroke-dasharray="18 14" opacity="0.55" />
					<line x1="824" y1="90" x2="824" y2="930" stroke="#38BDF8" stroke-width="3.5" stroke-dasharray="18 14" opacity="0.55" />

					<text x="440" y="28" text-anchor="middle" font-size="11" font-weight="700" fill="#94A3B8" letter-spacing="1.4">
						NORTH WINDOWS · 3'-3" CORRIDOR
					</text>
					<text
						x="28"
						y="510"
						text-anchor="middle"
						font-size="11"
						font-weight="700"
						fill="#94A3B8"
						letter-spacing="1.4"
						transform="rotate(-90 28 510)"
					>
						WEST WINDOW WING · ROAD SIDE
					</text>
					<text
						x="852"
						y="510"
						text-anchor="middle"
						font-size="11"
						font-weight="700"
						fill="#94A3B8"
						letter-spacing="1.4"
						transform="rotate(90 852 510)"
					>
						EAST WINDOW WING
					</text>

					<!-- Central Aisle Pill -->
					<rect x="240" y="390" width="400" height="50" rx="25" fill="#FAFAFA" stroke="#E2E8F0" stroke-width="1.5" />
					<text x="440" y="412" text-anchor="middle" font-size="14" font-weight="700" fill="#0F1F1C">
						Study Hall Booking · 33'-9" × 50'-6"
					</text>
					<text
						x="440"
						y="429"
						text-anchor="middle"
						font-size="10.5"
						font-weight="700"
						fill="#C86D3B"
						font-family="monospace"
					>
						PAX-135 STUDY DESKS · POWER &amp; WI-FI
					</text>

					<!-- Entry Door Marker -->
					<rect x="340" y="966" width="110" height="12" fill="#FFFFFF" />
					<path d="M 345 974 L 445 974" stroke="#C86D3B" stroke-width="3" stroke-dasharray="6 4" />
					<text x="395" y="1002" text-anchor="middle" font-size="11" font-weight="700" fill="#64748B" letter-spacing="0.8">
						STUDY HALL ENTRY DOOR
					</text>

					<!-- Structural Red Pillars -->
					{#each PILLARS as p}
						<rect x={p.x} y={p.y} width={p.w} height={p.h} fill="#EF4444" rx="2" />
					{/each}

					<!-- 135 Interactive Desks: Moving Chair (Open) vs Closed Desk (Booked) -->
					{#each seats as seat (seat.id)}
						{@const isSelected = selectedSeatId === seat.id}
						{@const isDimmed = activeZone !== 'all' && seat.zone !== activeZone}
						{@const isClosed = seat.state === 'occupied'}
						{@const canInteract = !isClosed && (!readOnly || Boolean(onSelect))}
						<g
							class="seat-node {isSelected
								? 'seat-node-selected cursor-pointer'
								: !isClosed
									? canInteract
										? 'seat-node-available cursor-pointer'
										: 'seat-node-available cursor-default'
									: 'cursor-not-allowed'}"
							opacity={isDimmed ? 0.16 : 1}
							onmouseenter={() => (hoveredSeat = seat)}
							onmouseleave={() => {
								if (hoveredSeat?.id === seat.id) hoveredSeat = null;
							}}
							onclick={() => {
								if (canInteract) onSelect?.(seat);
							}}
							role="button"
							tabindex="0"
							aria-label={`Desk ${seat.id}, ${seat.zoneLabel}, ${seat.state}`}
							onkeydown={(e) => {
								if ((e.key === 'Enter' || e.key === ' ') && canInteract) {
									e.preventDefault();
									onSelect?.(seat);
								}
							}}
						>
							<title>
								{seat.id} · {seat.zoneLabel} · {isClosed ? 'CLOSED / BOOKED' : 'OPEN'}
							</title>

							{#if isSelected}
								<rect
									x={seat.x - 3}
									y={seat.y - 3}
									width={seat.w + 6}
									height={seat.h + 6}
									rx="9"
									fill="none"
									stroke="#C86D3B"
									class="seat-pulse-ring"
								/>
							{/if}

							<!-- Chair Silhouette (pulled out when open, slides further on hover; tucked when booked) -->
							{#if seat.orientation === 'left'}
								<g class="chair-part {!isClosed ? 'chair-open-left' : ''}">
									<rect
										x={isClosed ? seat.x + 2 : seat.x - 8}
										y={seat.y + 6}
										width="8"
										height={seat.h - 12}
										rx="4"
										fill={isSelected ? '#C86D3B' : isClosed ? '#CBD5E1' : '#34D399'}
										stroke={isClosed ? '#94A3B8' : '#059669'}
										stroke-width="1"
									/>
								</g>
							{:else if seat.orientation === 'right'}
								<g class="chair-part {!isClosed ? 'chair-open-right' : ''}">
									<rect
										x={isClosed ? seat.x + seat.w - 10 : seat.x + seat.w}
										y={seat.y + 6}
										width="8"
										height={seat.h - 12}
										rx="4"
										fill={isSelected ? '#C86D3B' : isClosed ? '#CBD5E1' : '#34D399'}
										stroke={isClosed ? '#94A3B8' : '#059669'}
										stroke-width="1"
									/>
								</g>
							{/if}

							<!-- Desk Surface -->
							<rect
								x={seat.x}
								y={seat.y}
								width={seat.w}
								height={seat.h}
								rx="6"
								fill={deskFill(seat, isSelected)}
								stroke={deskStroke(seat, isSelected)}
								stroke-width={isSelected ? 2.5 : 1.3}
							/>

							<!-- Closed Desk Privacy Cover Hatch when Booked -->
							{#if isClosed}
								<rect
									x={seat.x + 2}
									y={seat.y + 2}
									width={seat.w - 4}
									height={seat.h - 4}
									rx="4"
									fill="url(#closedHatch)"
									opacity="0.7"
								/>
								<line
									x1={seat.x + 6}
									y1={seat.y + 6}
									x2={seat.x + seat.w - 6}
									y2={seat.y + 6}
									stroke="#94A3B8"
									stroke-width="2"
									stroke-linecap="round"
								/>
							{/if}

							<text
								x={seat.x + seat.w / 2}
								y={seat.y + seat.h / 2 + 4}
								text-anchor="middle"
								font-size="10.5"
								font-weight="700"
								font-family="monospace"
								fill={deskTextColor(seat, isSelected)}
							>
								{seat.num}
							</text>
						</g>
					{/each}

					<!-- Desk lamps on open seats: 3 phase-shifted groups, opacity-only animation -->
					{#each [0, 1, 2] as phase (phase)}
						<g class="lamp-phase-{phase}" pointer-events="none">
							{#each seats.filter((s) => s.state !== 'occupied' && s.num % 3 === phase) as seat (seat.id)}
								<circle
									cx={seat.x + seat.w - 5}
									cy={seat.y + 5}
									r="2.2"
									fill="#F59E0B"
									opacity={activeZone !== 'all' && seat.zone !== activeZone ? 0.16 : 1}
								/>
							{/each}
						</g>
					{/each}

					<!-- Single daylight band drifting across the hall interior -->
					<g clip-path="url(#hallInterior)" pointer-events="none">
						<rect class="daylight-sweep" x="-240" y="48" width="240" height="926" fill="url(#daylightGrad)" />
					</g>
				</svg>
			</div>
			<p class="mt-2.5 text-center text-[11px] font-medium text-stone-400">
				A lit lamp marks an open desk ready to book · Booked desks appear shuttered &amp; closed.
			</p>
		</div>
	{:else}
		<div class="grid grid-cols-3 gap-2.5 p-4 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9">
			{#each filteredSeats as seat (seat.id)}
				{@const isSelected = selectedSeatId === seat.id}
				{@const isClosed = seat.state === 'occupied'}
				<button
					type="button"
					disabled={isClosed}
					onclick={() => onSelect?.(seat)}
					class="group flex flex-col items-center justify-between rounded-2xl border p-2.5 text-left transition-all duration-200 {isSelected
						? 'scale-105 border-2 border-[#C86D3B] bg-[#0F1F1C] text-white shadow-lg ring-4 ring-[#C86D3B]/20'
						: isClosed
							? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500'
							: seat.state === 'partial'
								? 'border-amber-300 bg-amber-50/80 text-amber-900 hover:-translate-y-0.5 hover:border-amber-500'
								: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:-translate-y-0.5 hover:border-emerald-500'}"
				>
					<div class="flex w-full items-center justify-between text-[10px]">
						<span class="font-mono font-bold">{seat.id}</span>
						<span class="flex items-center gap-0.5">
							{#if isClosed}
								<Lock class="h-2.5 w-2.5 text-slate-400" />
							{:else}
								{#if seat.isWindow}<Sun class="h-2.5 w-2.5" />{/if}
								<Zap class="h-2.5 w-2.5" />
							{/if}
						</span>
					</div>
					<div class="mt-1 w-full truncate text-[9px] font-medium opacity-75">
						{isClosed ? 'Closed' : seat.zoneLabel.split('·')[0]}
					</div>
				</button>
			{/each}
		</div>
	{/if}
</div>
