<script lang="ts">
	import { PILLARS, ZONES, type SeatDef } from '#lib/data/floorplan';
	import { ZoomIn, ZoomOut, RotateCcw, LayoutGrid, Map as MapIcon, Zap, Sun } from '@lucide/svelte';

	export interface SeatLive extends SeatDef {
		state: 'available' | 'occupied' | 'partial';
		bookedShifts?: string[];
	}

	let {
		seats,
		selectedSeatId,
		onSelect
	}: {
		seats: SeatLive[];
		selectedSeatId: string | null;
		onSelect: (seat: SeatLive) => void;
	} = $props();

	let viewMode = $state<'blueprint' | 'grid'>('blueprint');
	let activeZone = $state('all');
	let zoom = $state(1);

	let filteredSeats = $derived(
		activeZone === 'all' ? seats : seats.filter((s) => s.zone === activeZone)
	);

	function seatFill(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#0F1F1C';
		if (seat.state === 'occupied') return '#FFF1F2';
		if (seat.state === 'partial') return '#FFFBEB';
		return '#ECFDF5';
	}

	function seatStroke(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#C86D3B';
		if (seat.state === 'occupied') return '#FB7185';
		if (seat.state === 'partial') return '#F59E0B';
		return '#10B981';
	}

	function seatTextColor(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#FFFFFF';
		if (seat.state === 'occupied') return '#BE123C';
		if (seat.state === 'partial') return '#B45309';
		return '#047857';
	}
</script>

<div class="overflow-hidden rounded-3xl border border-stone-200/80 bg-white shadow-xs">
	<!-- Minimalistic Floating-Style Toolbar -->
	<div
		class="flex flex-col gap-3 border-b border-stone-100 bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
	>
		<div class="flex flex-wrap items-center gap-2">
			<div class="inline-flex rounded-full border border-stone-200 bg-stone-50 p-0.5">
				<button
					type="button"
					onclick={() => (viewMode = 'blueprint')}
					class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition {viewMode ===
					'blueprint'
						? 'bg-[#0F1F1C] text-white shadow-xs'
						: 'text-stone-600 hover:text-[#0F1F1C]'}"
				>
					<MapIcon class="h-3.5 w-3.5" />
					<span>Blueprint</span>
				</button>
				<button
					type="button"
					onclick={() => (viewMode = 'grid')}
					class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition {viewMode ===
					'grid'
						? 'bg-[#0F1F1C] text-white shadow-xs'
						: 'text-stone-600 hover:text-[#0F1F1C]'}"
				>
					<LayoutGrid class="h-3.5 w-3.5" />
					<span>Grid</span>
				</button>
			</div>

			<select
				bind:value={activeZone}
				class="rounded-full border border-stone-200 bg-stone-50 px-3.5 py-1.5 text-xs font-semibold text-[#0F1F1C] focus:border-[#C86D3B] focus:bg-white focus:outline-none"
				aria-label="Filter by zone"
			>
				{#each ZONES as z}
					<option value={z.id}>{z.label}</option>
				{/each}
			</select>
		</div>

		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex flex-wrap items-center gap-3 text-[11px] font-medium text-stone-600">
				<span class="inline-flex items-center gap-1.5">
					<span class="h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
					Open
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="h-2.5 w-2.5 rounded-full bg-amber-400"></span>
					Half-Day
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="h-2.5 w-2.5 rounded-full bg-rose-400"></span>
					Booked
				</span>
				<span class="inline-flex items-center gap-1.5 font-semibold text-[#0F1F1C]">
					<span class="h-2.5 w-2.5 rounded-full bg-[#0F1F1C] ring-2 ring-[#C86D3B]"></span>
					Selected
				</span>
			</div>

			{#if viewMode === 'blueprint'}
				<div class="hidden items-center gap-1 sm:flex">
					<button
						type="button"
						onclick={() => (zoom = Math.max(0.75, +(zoom - 0.15).toFixed(2)))}
						class="rounded-full border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
						title="Zoom out"
					>
						<ZoomOut class="h-3.5 w-3.5" />
					</button>
					<span class="min-w-[40px] text-center font-mono text-[11px] font-semibold text-stone-500">
						{Math.round(zoom * 100)}%
					</span>
					<button
						type="button"
						onclick={() => (zoom = Math.min(1.5, +(zoom + 0.15).toFixed(2)))}
						class="rounded-full border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
						title="Zoom in"
					>
						<ZoomIn class="h-3.5 w-3.5" />
					</button>
					<button
						type="button"
						onclick={() => (zoom = 1)}
						class="rounded-full border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
						title="Reset zoom"
					>
						<RotateCcw class="h-3.5 w-3.5" />
					</button>
				</div>
			{/if}
		</div>
	</div>

	{#if viewMode === 'blueprint'}
		<div class="overflow-auto bg-stone-50/60 p-3 sm:p-5">
			<div
				class="mx-auto transition-all duration-200"
				style="width: {Math.round(100 * zoom)}%; min-width: {zoom > 1 ? `${Math.round(680 * zoom)}px` : '100%'}; max-width: 920px;"
			>
				<svg
					viewBox="0 0 880 1020"
					class="h-auto w-full select-none rounded-2xl border border-stone-200/80 bg-white"
					role="img"
					aria-label="Swaroop Study Hall 135-Desk Seating Layout"
				>
					<defs>
						<pattern id="halldots" width="20" height="20" patternUnits="userSpaceOnUse">
							<circle cx="10" cy="10" r="0.8" fill="#E7E5E4" />
						</pattern>
					</defs>

					<!-- Study Hall Interior ONLY (33'-9" x 50'-6" · PAX-135) -->
					<rect x="56" y="48" width="768" height="926" fill="url(#halldots)" stroke="#1E293B" stroke-width="2.5" rx="8" />

					<!-- Subtle Window Markers -->
					<line x1="120" y1="48" x2="780" y2="48" stroke="#38BDF8" stroke-width="3.5" stroke-dasharray="18 14" opacity="0.55" />
					<line x1="56" y1="90" x2="56" y2="930" stroke="#38BDF8" stroke-width="3.5" stroke-dasharray="18 14" opacity="0.55" />
					<line x1="824" y1="90" x2="824" y2="930" stroke="#38BDF8" stroke-width="3.5" stroke-dasharray="18 14" opacity="0.55" />

					<text x="440" y="28" text-anchor="middle" font-size="12" font-weight="600" fill="#94A3B8" letter-spacing="1.2">
						NORTH WINDOWS · 3'-3" CORRIDOR
					</text>
					<text
						x="28"
						y="510"
						text-anchor="middle"
						font-size="12"
						font-weight="600"
						fill="#94A3B8"
						letter-spacing="1.2"
						transform="rotate(-90 28 510)"
					>
						WEST WINDOW WING · ROAD SIDE
					</text>
					<text
						x="852"
						y="510"
						text-anchor="middle"
						font-size="12"
						font-weight="600"
						fill="#94A3B8"
						letter-spacing="1.2"
						transform="rotate(90 852 510)"
					>
						EAST WINDOW WING
					</text>

					<!-- Minimal Central Hall Pill -->
					<rect x="240" y="390" width="400" height="52" rx="26" fill="#FAFAFA" stroke="#E2E8F0" stroke-width="1.5" />
					<text x="440" y="413" text-anchor="middle" font-size="15" font-weight="700" fill="#0F1F1C">
						Swaroop Study Hall · 33'-9" × 50'-6"
					</text>
					<text
						x="440"
						y="431"
						text-anchor="middle"
						font-size="11"
						font-weight="700"
						fill="#C86D3B"
						font-family="monospace"
					>
						PAX-135 STUDY DESKS ONLY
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

					<!-- 135 Interactive Study Desks with Selection Animation -->
					{#each seats as seat (seat.id)}
						{@const isSelected = selectedSeatId === seat.id}
						{@const isDimmed = activeZone !== 'all' && seat.zone !== activeZone}
						<g
							class="seat-node {isSelected
								? 'seat-node-selected cursor-pointer'
								: seat.state !== 'occupied'
									? 'seat-node-available cursor-pointer'
									: 'cursor-not-allowed'}"
							opacity={isDimmed ? 0.18 : 1}
							onclick={() => {
								if (seat.state !== 'occupied') onSelect(seat);
							}}
							role="button"
							tabindex="0"
							aria-label={`Desk ${seat.id}, ${seat.zoneLabel}, ${seat.state}`}
							onkeydown={(e) => {
								if ((e.key === 'Enter' || e.key === ' ') && seat.state !== 'occupied') {
									e.preventDefault();
									onSelect(seat);
								}
							}}
						>
							<title>
								{seat.id} · {seat.zoneLabel} · {seat.state.toUpperCase()}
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

							<rect
								x={seat.x}
								y={seat.y}
								width={seat.w}
								height={seat.h}
								rx="7"
								fill={seatFill(seat, isSelected)}
								stroke={seatStroke(seat, isSelected)}
								stroke-width={isSelected ? 2.5 : 1.3}
							/>

							{#if seat.orientation === 'left'}
								<rect
									x={seat.x + 2.5}
									y={seat.y + 5}
									width="5"
									height={seat.h - 10}
									rx="2.5"
									fill={seatStroke(seat, isSelected)}
									opacity="0.45"
								/>
							{:else if seat.orientation === 'right'}
								<rect
									x={seat.x + seat.w - 7.5}
									y={seat.y + 5}
									width="5"
									height={seat.h - 10}
									rx="2.5"
									fill={seatStroke(seat, isSelected)}
									opacity="0.45"
								/>
							{:else}
								<rect
									x={seat.x + 5}
									y={seat.y + 2.5}
									width={seat.w - 10}
									height="5"
									rx="2.5"
									fill={seatStroke(seat, isSelected)}
									opacity="0.45"
								/>
							{/if}

							<text
								x={seat.x + seat.w / 2}
								y={seat.y + seat.h / 2 + 4}
								text-anchor="middle"
								font-size="11"
								font-weight="700"
								font-family="monospace"
								fill={seatTextColor(seat, isSelected)}
							>
								{seat.num}
							</text>
						</g>
					{/each}
				</svg>
			</div>
			<p class="mt-2.5 text-center text-[11px] font-medium text-stone-400">
				135 Study Hall Desks (#1–#135) · Tap any green or amber desk to animate &amp; reserve.
			</p>
		</div>
	{:else}
		<div class="grid grid-cols-3 gap-2 p-4 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9">
			{#each filteredSeats as seat (seat.id)}
				{@const isSelected = selectedSeatId === seat.id}
				<button
					type="button"
					disabled={seat.state === 'occupied'}
					onclick={() => onSelect(seat)}
					class="flex flex-col items-center justify-between rounded-2xl border p-2.5 text-left transition-all duration-200 {isSelected
						? 'scale-105 border-2 border-[#C86D3B] bg-[#0F1F1C] text-white shadow-lg ring-4 ring-[#C86D3B]/20'
						: seat.state === 'occupied'
							? 'cursor-not-allowed border-rose-200 bg-rose-50/70 text-rose-700 opacity-65'
							: seat.state === 'partial'
								? 'border-amber-300 bg-amber-50/80 text-amber-900 hover:scale-105 hover:border-amber-500'
								: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:scale-105 hover:border-emerald-500'}"
				>
					<div class="flex w-full items-center justify-between text-[10px]">
						<span class="font-mono font-bold">{seat.id}</span>
						<span class="flex items-center gap-0.5">
							{#if seat.isWindow}<Sun class="h-2.5 w-2.5" />{/if}
							<Zap class="h-2.5 w-2.5" />
						</span>
					</div>
					<div class="mt-1 w-full truncate text-[9px] font-medium opacity-75">
						{seat.zoneLabel.split('·')[0]}
					</div>
				</button>
			{/each}
		</div>
	{/if}
</div>
