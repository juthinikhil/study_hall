<script lang="ts">
	import { onMount } from 'svelte';

	type PuppyMood = 'walking' | 'sleeping' | 'eating';

	let x = $state(120);
	let facing = $state<1 | -1>(1);
	let mood = $state<PuppyMood>('walking');
	let stepPhase = $state(0);
	let bowlX = $state(240);
	let rafId = 0;

	onMount(() => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		x = Math.min(window.innerWidth * 0.25, 220);
		bowlX = Math.max(90, Math.min(window.innerWidth - 110, window.innerWidth * 0.62));

		// Autonomous cozy puppy routine: walk -> eat -> nap -> repeat
		let phaseTimer: ReturnType<typeof setTimeout>;
		const scheduleNext = () => {
			if (mood === 'walking') {
				const nextMood: PuppyMood = Math.random() < 0.5 ? 'eating' : 'sleeping';
				if (nextMood === 'eating') {
					bowlX = Math.max(90, Math.min(window.innerWidth - 110, x + facing * 120));
				}
				mood = nextMood;
				phaseTimer = setTimeout(scheduleNext, nextMood === 'eating' ? 5200 : 6800);
			} else {
				mood = 'walking';
				phaseTimer = setTimeout(scheduleNext, 8500);
			}
		};
		phaseTimer = setTimeout(scheduleNext, 6500);

		let last = performance.now();
		const tick = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const maxW = Math.max(160, window.innerWidth - 48);

			if (mood === 'walking') {
				x += facing * 46 * dt;
				if (x > maxW) {
					x = maxW;
					facing = -1;
				} else if (x < 24) {
					x = 24;
					facing = 1;
				}
				stepPhase += dt * 13;
			} else if (mood === 'eating') {
				const dx = bowlX - 18 - x;
				if (Math.abs(dx) > 4) {
					facing = dx >= 0 ? 1 : -1;
					x += Math.sign(dx) * 62 * dt;
					stepPhase += dt * 16;
				} else {
					facing = 1;
					stepPhase += dt * 9;
				}
			} else {
				stepPhase += dt * 2.2;
			}

			rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);

		return () => {
			clearTimeout(phaseTimer);
			cancelAnimationFrame(rafId);
		};
	});
</script>

<!-- Cozy Autonomous Puppy Strip along Lower Edge -->
<div class="pointer-events-none fixed right-0 bottom-0 left-0 z-30 h-11 overflow-hidden" aria-hidden="true">
	<!-- Food Bowl appears automatically during eating time -->
	{#if mood === 'eating'}
		<div
			class="absolute bottom-1 will-change-transform transition-opacity duration-300"
			style="transform: translate3d({bowlX}px, 0, 0);"
		>
			<svg width="26" height="16" viewBox="0 0 26 16">
				<!-- Kibble dots -->
				<circle cx="9" cy="6" r="2.2" fill="#92400E" />
				<circle cx="13" cy="5" r="2.4" fill="#78350F" />
				<circle cx="17" cy="6" r="2.2" fill="#92400E" />
				<!-- Ceramic bowl -->
				<path d="M 3 7 L 23 7 L 20.5 14 L 5.5 14 Z" fill="#EF4444" stroke="#09090B" stroke-width="1.3" stroke-linejoin="round" />
			</svg>
		</div>
	{/if}

	<!-- Tiny Puppy -->
	<div
		class="absolute bottom-1 left-0 will-change-transform"
		style="transform: translate3d({x}px, 0, 0);"
	>
		{#if mood === 'sleeping'}
			<!-- Sleeping curled puppy + floating z z Z -->
			<svg width="38" height="30" viewBox="0 0 38 30" class="overflow-visible">
				<text x="20" y={8 - (Math.sin(stepPhase) + 1) * 3} font-size="7" font-weight="800" fill="#6366F1" opacity={0.6 + Math.sin(stepPhase) * 0.3}>z</text>
				<text x="27" y={3 - (Math.cos(stepPhase) + 1) * 3} font-size="9" font-weight="800" fill="#6366F1" opacity={0.45 + Math.cos(stepPhase) * 0.35}>Z</text>
				<!-- Soft rug -->
				<ellipse cx="16" cy="26" rx="14" ry="3.5" fill="rgba(234,88,12,0.18)" />
				<!-- Curled body -->
				<ellipse cx="16" cy="22.5" rx="10" ry="5.5" fill="#F59E0B" stroke="#09090B" stroke-width="1.4" />
				<circle cx="21" cy="20.5" r="4.8" fill="#FBBF24" stroke="#09090B" stroke-width="1.4" />
				<ellipse cx="22.5" cy="18.5" rx="2.2" ry="3.2" fill="#92400E" stroke="#09090B" stroke-width="1" />
				<!-- Closed sleepy eye -->
				<path d="M 22 20.5 Q 23.5 21.8 25 20.5" fill="none" stroke="#09090B" stroke-width="1.2" stroke-linecap="round" />
			</svg>
		{:else}
			{@const legSwing = Math.sin(stepPhase)}
			{@const tailWag = Math.sin(stepPhase * 1.8) * 18}
			{@const headDip = mood === 'eating' ? Math.abs(Math.sin(stepPhase)) * 5 + 3 : 0}
			<svg width="36" height="28" viewBox="0 0 36 28" class="overflow-visible">
				<ellipse cx="18" cy="25" rx="10" ry="2.2" fill="rgba(9,9,11,0.15)" />
				<g transform="translate(18, 15) scale({facing}, 1) translate(-18, -15)">
					<!-- Wagging tail -->
					<path
						d="M 8 15 Q 3 11 4 7"
						fill="none"
						stroke="#92400E"
						stroke-width="2.6"
						stroke-linecap="round"
						transform="rotate({tailWag} 8 15)"
					/>
					<!-- Tiny trotting legs -->
					<line x1="11" y1="19" x2={11 - legSwing * 3.5} y2="24" stroke="#09090B" stroke-width="2.5" stroke-linecap="round" />
					<line x1="15" y1="19" x2={15 + legSwing * 3.5} y2="24" stroke="#09090B" stroke-width="2.5" stroke-linecap="round" />
					<line x1="21" y1="19" x2={21 - legSwing * 3.5} y2="24" stroke="#09090B" stroke-width="2.5" stroke-linecap="round" />
					<line x1="24" y1="19" x2={24 + legSwing * 3.5} y2="24" stroke="#09090B" stroke-width="2.5" stroke-linecap="round" />
					<!-- Rounded flat-vector body -->
					<rect x="8" y="12.5" width="17" height="8" rx="4" fill="#F59E0B" stroke="#09090B" stroke-width="1.4" />
					<!-- Head (dips down happily when eating!) -->
					<g transform="translate(0, {headDip})">
						<circle cx="25" cy="11.5" r="5.5" fill="#FBBF24" stroke="#09090B" stroke-width="1.4" />
						<!-- Floppy ear -->
						<ellipse cx="22.5" cy="11.5" rx="2.4" ry="4" fill="#92400E" stroke="#09090B" stroke-width="1.1" transform="rotate(14 22.5 11.5)" />
						<!-- Eye & boop nose -->
						<circle cx="26.8" cy="10.4" r="1" fill="#09090B" />
						<circle cx="30" cy="12" r="1.2" fill="#09090B" />
						<!-- Red collar -->
						<rect x="20" y="15.2" width="6" height="2" rx="1" fill="#EF4444" />
					</g>
				</g>
				{#if mood === 'eating'}
					<circle cx="29" cy="4" r="1.8" fill="#EF4444" opacity="0.85" />
				{/if}
			</svg>
		{/if}
	</div>
</div>
