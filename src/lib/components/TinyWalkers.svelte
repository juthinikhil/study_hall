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
		hoodie: string;
		hair: string;
		skin: string;
		following: boolean;
		stepPhase: number;
	}

	const HOODIES = ['#EA580C', '#2563EB', '#059669', '#7C3AED', '#DC2626', '#0891B2'];
	const HAIRS = ['#1C1917', '#3F2718', '#0F172A', '#57321A', '#292524', '#1E293B'];
	const SKINS = ['#FFDBAC', '#F1C27D', '#E0AC69', '#C68642', '#F1C27D', '#FFDBAC'];

	let walkers = $state<Walker[]>([]);
	let mouseX = -9999;
	let mouseY = -9999;
	let activeMouse = false;
	let rafId = 0;

	function randomTarget(w: number, h: number) {
		return {
			x: 40 + Math.random() * Math.max(200, w - 80),
			y: 80 + Math.random() * Math.max(200, h - 120)
		};
	}

	onMount(() => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const w = window.innerWidth;
		const h = window.innerHeight;
		const count = w < 640 ? 3 : 6;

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
				hoodie: HOODIES[id % HOODIES.length],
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
				let speed = 38;
				let isFollowing = false;

				if (activeMouse) {
					const dxm = mouseX - wk.x;
					const dym = mouseY - wk.y;
					const distM = Math.hypot(dxm, dym);
					if (distM < 210) {
						isFollowing = true;
						if (distM > 28) {
							tx = mouseX;
							ty = mouseY;
							speed = 88;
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
					wk.vx += (desiredVx - wk.vx) * 0.08;
					wk.vy += (desiredVy - wk.vy) * 0.08;
					wk.x += wk.vx * dt;
					wk.y += wk.vy * dt;
					if (Math.abs(wk.vx) > 2) wk.facing = wk.vx >= 0 ? 1 : -1;
					wk.stepPhase += dt * (isFollowing ? 14 : 8);
				} else {
					wk.vx *= 0.85;
					wk.vy *= 0.85;
				}
			}

			// Trigger fine-grained Svelte 5 update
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
		{@const bob = Math.abs(Math.sin(wk.stepPhase)) * (wk.following ? 2.5 : 1.5)}
		<div
			class="absolute top-0 left-0 will-change-transform"
			style="transform: translate3d({wk.x - 10}px, {wk.y - 16}px, 0);"
		>
			<svg width="20" height="26" viewBox="0 0 20 26" class="overflow-visible">
				<!-- Soft ground shadow -->
				<ellipse cx="10" cy="23" rx="5.5" ry="2" fill="rgba(0,0,0,0.14)" />
				<g transform="translate(10, {12 - bob}) scale({wk.facing}, 1) translate(-10, -12)">
					<!-- Tiny walking legs -->
					<rect x="7" y="17" width="2.4" height="5.5" rx="1.2" fill="#334155" transform="rotate({Math.sin(wk.stepPhase) * 20} 8.2 17)" />
					<rect x="10.6" y="17" width="2.4" height="5.5" rx="1.2" fill="#334155" transform="rotate({-Math.sin(wk.stepPhase) * 20} 11.8 17)" />
					<!-- Hoodie torso -->
					<rect x="5" y="10.5" width="10" height="8" rx="4" fill={wk.hoodie} />
					<!-- Head -->
					<circle cx="10" cy="6.8" r="4.8" fill={wk.skin} stroke="rgba(255,255,255,0.8)" stroke-width="0.6" />
					<!-- Hair cap -->
					<path d="M 5.4 6.2 A 4.8 4.8 0 0 1 14.6 6.2 C 14 3.2 6 3.2 5.4 6.2 Z" fill={wk.hair} />
					<!-- Cute eyes -->
					<circle cx="11.6" cy="7.2" r="0.7" fill="#0F172A" />
					<circle cx="8.9" cy="7.2" r="0.7" fill="#0F172A" />
				</g>
				{#if wk.following}
					<!-- Tiny curious heart/sparkle dot when following mouse -->
					<circle cx="15" cy="1.5" r="2" fill="#EA580C" opacity="0.9" />
				{/if}
			</svg>
		</div>
	{/each}
</div>
