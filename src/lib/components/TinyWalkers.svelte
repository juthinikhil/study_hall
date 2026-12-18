<script lang="ts">
	import { onMount } from 'svelte';

	interface Walker {
		id: number;
		x: number;
		y: number;
		vx: number;
		vy: number;
		targetX: number;
		targetY: number;
		facing: 1 | -1;
		jacket: string;
		pants: string;
		hair: string;
		skin: string;
		following: boolean;
		stepPhase: number;
	}

	// Bold flat-vector palette inspired by @deekaymotion characters
	const JACKETS = ['#FF5A36', '#2F6BFF', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];
	const PANTS = ['#1E293B', '#0F172A', '#334155', '#1E1B4B', '#18181B', '#27272A'];
	const HAIRS = ['#111827', '#27272A', '#451A03', '#1E293B', '#3B0764', '#0C0A09'];
	const SKINS = ['#FFE0BD', '#F1C27D', '#E0AC69', '#C68642', '#FFD6A5', '#F1C27D'];

	let walkers = $state<Walker[]>([]);
	let mouseX = -9999;
	let mouseY = -9999;
	let activeMouse = false;
	let rafId = 0;

	function randomTarget(w: number, h: number) {
		return {
			x: 40 + Math.random() * Math.max(200, w - 80),
			y: 90 + Math.random() * Math.max(200, h - 180)
		};
	}

	onMount(() => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const w = window.innerWidth;
		const h = window.innerHeight;
		const count = w < 640 ? 3 : 5;

		walkers = Array.from({ length: count }, (_, id) => {
			const start = randomTarget(w, h);
			const next = randomTarget(w, h);
			return {
				id,
				x: start.x,
				y: start.y,
				vx: 0,
				vy: 0,
				targetX: next.x,
				targetY: next.y,
				facing: next.x >= start.x ? 1 : -1,
				jacket: JACKETS[id % JACKETS.length],
				pants: PANTS[id % PANTS.length],
				hair: HAIRS[id % HAIRS.length],
				skin: SKINS[id % SKINS.length],
				following: false,
				stepPhase: Math.random() * Math.PI * 2
			};
		});

		const onMove = (e: MouseEvent) => {
			mouseX = e.clientX;
			mouseY = e.clientY;
			activeMouse = true;
		};
		const onLeave = () => {
			activeMouse = false;
		};

		window.addEventListener('mousemove', onMove, { passive: true });
		window.addEventListener('mouseleave', onLeave);

		let last = performance.now();
		const tick = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const vw = window.innerWidth;
			const vh = window.innerHeight;

			for (const wk of walkers) {
				let tx = wk.targetX;
				let ty = wk.targetY;
				let speed = 42;
				let isFollowing = false;

				if (activeMouse) {
					const dxm = mouseX - wk.x;
					const dym = mouseY - wk.y;
					const distM = Math.hypot(dxm, dym);
					if (distM < 220) {
						isFollowing = true;
						if (distM > 32) {
							tx = mouseX;
							ty = mouseY;
							speed = 96;
						} else {
							tx = wk.x;
							ty = wk.y;
							speed = 0;
						}
					}
				}

				wk.following = isFollowing;

				const dx = tx - wk.x;
				const dy = ty - wk.y;
				const dist = Math.hypot(dx, dy);

				if (!isFollowing && dist < 16) {
					const next = randomTarget(vw, vh);
					wk.targetX = next.x;
					wk.targetY = next.y;
				}

				if (dist > 2 && speed > 0) {
					const desiredVx = (dx / dist) * speed;
					const desiredVy = (dy / dist) * speed;
					wk.vx += (desiredVx - wk.vx) * 0.085;
					wk.vy += (desiredVy - wk.vy) * 0.085;
					wk.x += wk.vx * dt;
					wk.y += wk.vy * dt;
					if (Math.abs(wk.vx) > 2) wk.facing = wk.vx >= 0 ? 1 : -1;
					wk.stepPhase += dt * (isFollowing ? 15 : 9);
				} else {
					wk.vx *= 0.84;
					wk.vy *= 0.84;
				}
			}

			walkers = walkers;
			rafId = requestAnimationFrame(tick);
		};

		rafId = requestAnimationFrame(tick);

		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseleave', onLeave);
		};
	});
</script>

<div class="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden="true">
	{#each walkers as wk (wk.id)}
		{@const swing = Math.sin(wk.stepPhase)}
		{@const bounce = Math.abs(swing) * (wk.following ? 3.2 : 1.9)}
		{@const stretchY = 1 + Math.abs(swing) * 0.055}
		{@const stretchX = 1 / Math.sqrt(stretchY)}
		{@const lean = wk.following ? 7 : 2.5}
		<div
			class="absolute top-0 left-0 will-change-transform"
			style="transform: translate3d({wk.x - 16}px, {wk.y - 30}px, 0);"
		>
			<!-- DeeKayMotion-inspired flat-vector pill character -->
			<svg width="32" height="38" viewBox="0 0 32 38" class="overflow-visible">
				<!-- Soft elliptical shadow reacting to bounce -->
				<ellipse cx="16" cy="34.5" rx={7.5 - bounce * 0.45} ry="2.2" fill="rgba(9,9,11,0.16)" />
				<g
					transform="translate(16, {24 - bounce}) scale({wk.facing * stretchX}, {stretchY}) rotate({lean}) translate(-16, -24)"
				>
					<!-- Back rubber-hose arm -->
					<path
						d="M 13 18 Q {10 - swing * 3.2} 22 {11 - swing * 5} 26"
						fill="none"
						stroke="#09090B"
						stroke-width="2.6"
						stroke-linecap="round"
					/>
					<!-- Back leg + rounded shoe -->
					<path
						d="M 14.5 25 L {14.5 - swing * 4.5} 32.5"
						fill="none"
						stroke={wk.pants}
						stroke-width="3.4"
						stroke-linecap="round"
					/>
					<circle cx={15.2 - swing * 4.5} cy="33" r="1.8" fill="#09090B" />
					<!-- Front leg + rounded shoe -->
					<path
						d="M 17.5 25 L {17.5 + swing * 4.5} 32.5"
						fill="none"
						stroke={wk.pants}
						stroke-width="3.4"
						stroke-linecap="round"
					/>
					<circle cx={18.2 + swing * 4.5} cy="33" r="1.8" fill="#09090B" />
					<!-- Oversized bold capsule jacket torso -->
					<rect
						x="10.5"
						y="14"
						width="11"
						height="12"
						rx="5.5"
						fill={wk.jacket}
						stroke="#09090B"
						stroke-width="1.6"
					/>
					<!-- Tiny flat backpack/collar highlight -->
					<line x1="13" y1="17" x2="19" y2="17" stroke="rgba(255,255,255,0.4)" stroke-width="1.4" stroke-linecap="round" />
					<!-- Front swinging arm -->
					<path
						d="M 19 18 Q {22 + swing * 3.4} 22 {21 + swing * 5.2} 26"
						fill="none"
						stroke="#09090B"
						stroke-width="2.6"
						stroke-linecap="round"
					/>
					<!-- Minimal rounded head with bold ink outline -->
					<circle cx="16" cy="9.2" r="5.6" fill={wk.skin} stroke="#09090B" stroke-width="1.6" />
					<!-- Flat graphic hair swoosh -->
					<path
						d="M 10.6 8.4 C 10.4 3.2, 20.6 2.8, 21.4 7.8 C 19.2 6.2, 13.6 6.4, 10.6 8.4 Z"
						fill={wk.hair}
						stroke="#09090B"
						stroke-width="1.1"
						stroke-linejoin="round"
					/>
					<!-- Iconic minimal dot eyes -->
					<circle cx="17.8" cy="9.8" r="1" fill="#09090B" />
					<circle cx="14.5" cy="9.8" r="0.9" fill="#09090B" />
					<!-- Tiny rosy cheek -->
					<circle cx="19.2" cy="11.2" r="1.1" fill="#FF7B54" opacity="0.55" />
				</g>
				{#if wk.following}
					<circle cx="24.5" cy="4.5" r="2.5" fill="#FF5A36" stroke="#09090B" stroke-width="1" />
				{/if}
			</svg>
		</div>
	{/each}
</div>
