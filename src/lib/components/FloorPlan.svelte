<script lang="ts">
	import { ZONES, type SeatDef } from '#lib/data/floorplan';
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
	let lightingMode = $state<'day' | 'night'>('day');

	let selectedSeatObj = $derived(selectedSeatId ? seats.find((s) => s.id === selectedSeatId) ?? null : null);

	/**
	 * Obstacle-free Manhattan aisle path from Study Hall Entry Door (395, 974)
	 * through bottom walkway (y=948) and the nearest vertical open aisle:
	 *   Aisle 1: x=150 (Wing A & Pod 1 left)
	 *   Aisle 2: x=319 (Pod 1 right & Pod 2 left)
	 *   Aisle 3: x=505 (Pod 2 right & Pod 3 left)
	 *   Aisle 4: x=700 (Pod 3 right & Wing C)
	 */
	function buildAisleWalkPath(seat: SeatLive): string {
		const tx = seat.x + seat.w / 2;
		const ty = seat.y + seat.h / 2;
		let aisleX = 319;
		if (seat.zone === 'wing-a') {
			aisleX = 150;
		} else if (seat.zone === 'wing-c') {
			aisleX = 700;
		} else if (tx < 228) {
			aisleX = 150;
		} else if (tx < 414) {
			aisleX = 319;
		} else if (tx < 600) {
			aisleX = 505;
		} else {
			aisleX = 700;
		}
		// Entry door -> inside bottom walkway -> open vertical aisle -> step into desk
		return `M 395 974 L 395 948 L ${aisleX} 948 L ${aisleX} ${ty} L ${tx} ${ty}`;
	}

	const HALL_PLANTS = [
		{ x: 64, y: 60 },
		{ x: 804, y: 60 },
		{ x: 64, y: 405 },
		{ x: 804, y: 405 },
		{ x: 64, y: 956 },
		{ x: 804, y: 956 }
	];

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

	const HOODIE_COLORS = ['#EA580C', '#2563EB', '#059669', '#7C3AED', '#DC2626', '#0891B2', '#D97706', '#4F46E5'];
	const HAIR_COLORS = ['#1C1917', '#3F2718', '#292524', '#57321A', '#0F172A'];
	const SKIN_TONES = ['#F1C27D', '#E0AC69', '#C68642', '#FFDBAC', '#8D5524'];

	function studentLook(num: number) {
		return {
			hoodie: HOODIE_COLORS[num % HOODIE_COLORS.length],
			hair: HAIR_COLORS[(num * 3) % HAIR_COLORS.length],
			skin: SKIN_TONES[(num * 7) % SKIN_TONES.length],
			hasLaptop: num % 2 === 0,
			delayClass: `tiny-human-delay-${num % 5}`
		};
	}

	let studyingCount = $derived(seats.filter((s) => s.state === 'occupied').length);

	function deskFill(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#09090B';
		if (seat.state === 'occupied') return '#FFF7ED';
		if (seat.state === 'partial') return '#FFFBEB';
		return '#ECFDF5';
	}

	function deskStroke(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#EA580C';
		if (seat.state === 'occupied') return '#FDBA74';
		if (seat.state === 'partial') return '#F59E0B';
		return '#10B981';
	}

	function deskTextColor(seat: SeatLive, isSelected: boolean): string {
		if (isSelected) return '#FFFFFF';
		if (seat.state === 'occupied') return '#9A3412';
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

			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onclick={() => (lightingMode = lightingMode === 'day' ? 'night' : 'day')}
					class="th-muted-box inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-85"
					title="Toggle Day Sun / Night Lamps"
				>
					<span>{lightingMode === 'night' ? '🌙 Night Lamps' : '☀️ Day Sun'}</span>
				</button>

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
					<div class="flex items-center gap-1">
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
				<span class="inline-flex items-center gap-1.5 font-semibold text-orange-700">
					<span class="h-2.5 w-2.5 rounded-full bg-orange-500 animate-pulse"></span>
					Studying ({studyingCount})
				</span>
				<span class="inline-flex items-center gap-1.5 font-semibold" style="color: var(--th-ink);">
					<span class="h-2.5 w-2.5 rounded-full bg-[#09090B] ring-2 ring-[#EA580C]"></span>
					Selected
				</span>
			</div>

			<div class="flex h-[28px] w-full min-w-0 items-center justify-start sm:w-auto sm:min-w-[220px] sm:justify-end">
				{#if hoveredSeat}
					<div class="th-muted-box inline-flex items-center gap-2 rounded-full border px-3 py-0.5 font-mono text-[11px] font-bold">
						<span>{hoveredSeat.id}</span>
						<span class="max-w-[130px] truncate font-sans font-medium" style="color: var(--th-muted);">· {hoveredSeat.zoneLabel}</span>
						<span
							class="rounded-full px-2 py-0.5 text-[9px] uppercase {hoveredSeat.state === 'occupied'
								? 'bg-orange-500/20 text-orange-600'
								: 'bg-emerald-500/20 text-emerald-600'}"
						>
							{hoveredSeat.state === 'occupied' ? 'Studying' : 'Open'}
						</span>
					</div>
				{:else}
					<span class="font-mono text-[10px] tracking-wide uppercase opacity-50">
						Hover any desk to inspect
					</span>
				{/if}
			</div>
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
					class="h-auto w-full select-none rounded-2xl transition-colors duration-300"
					style="background-color: {lightingMode === 'night' ? '#0F172A' : 'var(--th-surface)'};"
					role="img"
					aria-label="Study Hall Booking 135-Desk Seating Layout"
				>
					<defs>
						<pattern id="halldots" width="22" height="22" patternUnits="userSpaceOnUse">
							<circle cx="11" cy="11" r="0.9" style="fill: var(--th-dot);" />
						</pattern>
						<linearGradient id="daylightGrad" x1="0" y1="0" x2="1" y2="0">
							<stop offset="0" stop-color="#FDE68A" stop-opacity="0" />
							<stop offset="0.5" stop-color="#FDE68A" stop-opacity="0.16" />
							<stop offset="1" stop-color="#FDE68A" stop-opacity="0" />
						</linearGradient>
						<radialGradient id="nightLampHalo" cx="50%" cy="50%" r="50%">
							<stop offset="0%" stop-color="#FDE68A" stop-opacity="0.7" />
							<stop offset="100%" stop-color="#F59E0B" stop-opacity="0" />
						</radialGradient>
						<clipPath id="hallInterior">
							<rect x="56" y="48" width="768" height="926" rx="10" />
						</clipPath>
					</defs>

					<!-- Open Borderless Theme-Aware Study Hall Floor (PAX-135) -->
					<rect
						x="56"
						y="48"
						width="768"
						height="926"
						fill={lightingMode === 'night' ? '#0F172A' : 'url(#halldots)'}
						stroke="none"
						rx="10"
					/>

					<!-- Subtle Window Glazing Accents -->
					<line x1="120" y1="48" x2="780" y2="48" stroke="#38BDF8" stroke-width="2.5" stroke-dasharray="18 14" opacity="0.35" />
					<line x1="56" y1="90" x2="56" y2="930" stroke="#38BDF8" stroke-width="2.5" stroke-dasharray="18 14" opacity="0.35" />
					<line x1="824" y1="90" x2="824" y2="930" stroke="#38BDF8" stroke-width="2.5" stroke-dasharray="18 14" opacity="0.35" />

					<text x="440" y="28" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.4" style="fill: var(--th-muted);" opacity="0.75">
						NORTH WINDOWS
					</text>
					<text
						x="28"
						y="510"
						text-anchor="middle"
						font-size="11"
						font-weight="700"
						letter-spacing="1.4"
						style="fill: var(--th-muted);"
						opacity="0.75"
						transform="rotate(-90 28 510)"
					>
						WEST WINDOW WING
					</text>
					<text
						x="852"
						y="510"
						text-anchor="middle"
						font-size="11"
						font-weight="700"
						letter-spacing="1.4"
						style="fill: var(--th-muted);"
						opacity="0.75"
						transform="rotate(90 852 510)"
					>
						EAST WINDOW WING
					</text>

					<!-- Central Aisle Pill (Theme & Lighting Aware) -->
					<rect
						x="240"
						y="390"
						width="400"
						height="50"
						rx="25"
						style="fill: {lightingMode === 'night' ? '#1E293B' : 'var(--th-surface-muted)'}; stroke: {lightingMode === 'night' ? '#334155' : 'var(--th-border)'};"
						stroke-width="1.2"
					/>
					<text x="440" y="412" text-anchor="middle" font-size="14" font-weight="700" style="fill: {lightingMode === 'night' ? '#F8FAFC' : 'var(--th-ink)'};">
						Study Hall · 33'-9" × 50'-6"
					</text>
					<text
						x="440"
						y="429"
						text-anchor="middle"
						font-size="10.5"
						font-weight="700"
						font-family="monospace"
						style="fill: var(--th-accent);"
					>
						PAX-135 STUDY DESKS · POWER &amp; WI-FI
					</text>

					<!-- Entry Door Marker -->
					<path d="M 345 974 L 445 974" stroke-width="3" stroke-dasharray="6 4" style="stroke: var(--th-accent);" />
					<text x="395" y="1002" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="0.8" style="fill: var(--th-muted);">
						STUDY HALL ENTRY DOOR
					</text>

					<!-- Cozy Potted Plants around the hall perimeter -->
					{#each HALL_PLANTS as pl}
						<g pointer-events="none">
							<circle cx={pl.x} cy={pl.y} r="9" fill="#15803D" opacity="0.22" />
							<circle cx={pl.x - 3} cy={pl.y - 2} r="4.5" fill="#16A34A" />
							<circle cx={pl.x + 3.5} cy={pl.y - 1.5} r="4" fill="#22C55E" />
							<circle cx={pl.x} cy={pl.y + 3} r="4.2" fill="#15803D" />
							<circle cx={pl.x} cy={pl.y} r="2.6" fill="#C2410C" />
						</g>
					{/each}

					<!-- Water Cooler / Hydration Station near Entry -->
					<g pointer-events="none">
						<rect x="492" y="948" width="38" height="18" rx="4" fill="#E0F2FE" stroke="#0284C7" stroke-width="1.2" />
						<circle cx="502" cy="957" r="4" fill="#38BDF8" />
						<text x="519" y="960" font-size="6.5" font-weight="700" fill="#0369A1" text-anchor="middle">H₂O</text>
					</g>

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
									stroke="#EA580C"
									class="seat-pulse-ring"
								/>
							{/if}

							<!-- Chair Silhouette (pulled out when open, slides further on hover; warm tucked chair behind studying student) -->
							{#if seat.orientation === 'left'}
								<g class="chair-part {!isClosed ? 'chair-open-left' : ''}">
									<rect
										x={isClosed ? seat.x + 2 : seat.x - 8}
										y={seat.y + 6}
										width="8"
										height={seat.h - 12}
										rx="4"
										fill={isSelected ? '#EA580C' : isClosed ? '#FED7AA' : '#34D399'}
										stroke={isClosed ? '#FB923C' : '#059669'}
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
										fill={isSelected ? '#EA580C' : isClosed ? '#FED7AA' : '#34D399'}
										stroke={isClosed ? '#FB923C' : '#059669'}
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

							<!-- Tiny Animated Human Studying on Occupied Desks -->
							{#if isClosed}
								{@const look = studentLook(seat.num)}
								{@const cx = seat.x + seat.w / 2}
								{@const cy = seat.y + seat.h / 2}
								<!-- Open notebook or glowing laptop in front of student -->
								{#if look.hasLaptop}
									<rect
										x={seat.orientation === 'right' ? seat.x + 6 : seat.x + seat.w - 19}
										y={cy - 6}
										width="12"
										height="12"
										rx="2"
										fill="#1E293B"
									/>
									<rect
										class="laptop-glow"
										x={seat.orientation === 'right' ? seat.x + 8 : seat.x + seat.w - 17}
										y={cy - 4}
										width="8"
										height="8"
										rx="1"
										fill="#38BDF8"
									/>
								{:else}
									<rect
										x={seat.orientation === 'right' ? seat.x + 6 : seat.x + seat.w - 18}
										y={cy - 5}
										width="11"
										height="10"
										rx="1.5"
										fill="#FFFFFF"
										stroke="#CBD5E1"
										stroke-width="0.8"
									/>
									<line
										x1={seat.orientation === 'right' ? seat.x + 11.5 : seat.x + seat.w - 12.5}
										y1={cy - 4.5}
										x2={seat.orientation === 'right' ? seat.x + 11.5 : seat.x + seat.w - 12.5}
										y2={cy + 4.5}
										stroke="#94A3B8"
										stroke-width="0.8"
									/>
								{/if}

								<!-- Tiny Student Figure (Shoulders + Head + Hair) -->
								<g class="tiny-human {look.delayClass}">
									<ellipse
										cx={seat.orientation === 'right' ? cx + 6 : cx - 6}
										cy={cy + 2}
										rx="7"
										ry="8.5"
										fill={look.hoodie}
									/>
									<circle
										cx={seat.orientation === 'right' ? cx + 5 : cx - 5}
										cy={cy}
										r="5.2"
										fill={look.skin}
										stroke="#FFFFFF"
										stroke-width="0.8"
									/>
									<path
										d={seat.orientation === 'right'
											? `M ${cx + 2} ${cy - 4.2} A 5.2 5.2 0 0 1 ${cx + 9.5} ${cy + 2.5} A 4.8 4.8 0 0 0 ${cx + 2} ${cy - 4.2} Z`
											: `M ${cx - 2} ${cy - 4.2} A 5.2 5.2 0 0 0 ${cx - 9.5} ${cy + 2.5} A 4.8 4.8 0 0 1 ${cx - 2} ${cy - 4.2} Z`}
										fill={look.hair}
									/>
								</g>

								<!-- Compact Seat Number Corner Pill -->
								<rect
									x={seat.x + 2}
									y={seat.y + 2}
									width="15"
									height="9"
									rx="2.5"
									fill="rgba(255,255,255,0.88)"
								/>
								<text
									x={seat.x + 9.5}
									y={seat.y + 8.5}
									text-anchor="middle"
									font-size="6.8"
									font-weight="700"
									font-family="monospace"
									fill="#7C2D12"
								>
									{seat.num}
								</text>
							{:else}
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
							{/if}
						</g>
					{/each}

					<!-- Desk lamps on open seats: 3 phase-shifted groups, warm halos in Night Mode -->
					{#each [0, 1, 2] as phase (phase)}
						<g class="lamp-phase-{phase}" pointer-events="none">
							{#each seats.filter((s) => s.state !== 'occupied' && s.num % 3 === phase) as seat (seat.id)}
								{#if lightingMode === 'night'}
									<circle
										cx={seat.x + seat.w / 2}
										cy={seat.y + seat.h / 2}
										r="24"
										fill="url(#nightLampHalo)"
										opacity={activeZone !== 'all' && seat.zone !== activeZone ? 0.1 : 0.85}
									/>
								{/if}
								<circle
									cx={seat.x + seat.w - 5}
									cy={seat.y + 5}
									r={lightingMode === 'night' ? '2.8' : '2.2'}
									fill="#F59E0B"
									opacity={activeZone !== 'all' && seat.zone !== activeZone ? 0.16 : 1}
								/>
							{/each}
						</g>
					{/each}

					<!-- Walking-In Student Path & Animated Avatar routed along real open aisles -->
					{#if selectedSeatObj}
						{@const walkPath = buildAisleWalkPath(selectedSeatObj)}
						{#key selectedSeatObj.id}
							<path
								d={walkPath}
								fill="none"
								stroke="#EA580C"
								stroke-width="2.6"
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-dasharray="6 6"
								opacity="0.88"
								pointer-events="none"
							>
								<animate attributeName="stroke-dashoffset" from="24" to="0" dur="0.9s" repeatCount="indefinite" />
							</path>
							<g pointer-events="none">
								<circle r="7.5" fill="#EA580C" stroke="#FFFFFF" stroke-width="2">
									<animateMotion dur="1.7s" fill="freeze" path={walkPath} calcMode="linear" />
								</circle>
								<circle r="2.8" fill="#FFDBAC">
									<animateMotion dur="1.7s" fill="freeze" path={walkPath} calcMode="linear" />
								</circle>
							</g>
						{/key}
					{/if}

					<!-- Single daylight band drifting across the hall interior (day mode only) -->
					{#if lightingMode === 'day'}
						<g clip-path="url(#hallInterior)" pointer-events="none">
							<rect class="daylight-sweep" x="-240" y="48" width="240" height="926" fill="url(#daylightGrad)" />
						</g>
					{/if}
				</svg>
			</div>
			<p class="mt-2.5 text-center text-[11px] font-medium" style="color: var(--th-muted);">
				Tiny students occupy booked desks · Toggle <strong>Day Sun / Night Lamps</strong> above · Tap an open desk to watch your avatar walk in.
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
						? 'scale-105 border-2 border-[#EA580C] bg-[#09090B] text-white shadow-lg ring-4 ring-[#EA580C]/20'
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
