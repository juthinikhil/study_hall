<script lang="ts">
	import { slide } from 'svelte/transition';
	import { Bot, Send, Sparkles } from '@lucide/svelte';

	let { role = 'user' }: { role?: 'user' | 'admin' } = $props();

	let question = $state('');
	let answer = $state('');
	let modelName = $state('');
	let loading = $state(false);

	const quickPrompts = $derived(
		role === 'admin'
			? [
					'How do I scan the WhatsApp QR code?',
					'How do I set up Fast2SMS alerts?',
					'How do I change rates or color themes?'
				]
			: [
					'How do I book a desk and get my barcode?',
					'What are the shift timings and monthly fees?',
					'How do I check in at reception?'
				]
	);

	async function ask(q?: string) {
		const text = (q ?? question).trim();
		if (!text) return;
		if (q) question = q;
		loading = true;
		try {
			const res = await fetch('/api/ai-help', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ question: text, role })
			});
			const data = await res.json();
			answer = data.answer || 'No response received.';
			modelName = data.model || 'qwen3.5:4b';
		} catch {
			answer = 'Local assistant unavailable right now. Follow the numbered steps on this page.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="th-card rounded-3xl border p-5 shadow-2xs">
	<div class="flex items-center justify-between gap-2">
		<div class="flex items-center gap-2">
			<div
				class="flex h-8 w-8 items-center justify-center rounded-xl"
				style="background-color: var(--th-primary); color: var(--th-primary-ink);"
			>
				<Bot class="h-4 w-4" />
			</div>
			<div>
				<div class="text-xs font-bold">Instant Setup &amp; Hall Guide</div>
				<div class="text-[10px] font-medium" style="color: var(--th-muted);">
					Powered by local Ubuntu AI (qwen3.5:4b · zero cloud tokens)
				</div>
			</div>
		</div>
		<Sparkles class="h-4 w-4" style="color: var(--th-accent);" />
	</div>

	<div class="mt-3 flex flex-wrap gap-1.5">
		{#each quickPrompts as qp}
			<button
				type="button"
				onclick={() => ask(qp)}
				class="th-muted-box rounded-full border px-2.5 py-1 text-[11px] font-medium transition hover:opacity-85"
			>
				{qp}
			</button>
		{/each}
	</div>

	<form
		onsubmit={(e) => {
			e.preventDefault();
			ask();
		}}
		class="mt-3 flex gap-2"
	>
		<input
			type="text"
			bind:value={question}
			placeholder={role === 'admin'
				? 'Ask about WhatsApp QR, pairing, rates, themes...'
				: 'Ask about desks, shifts, barcode pass...'}
			class="th-input flex-1 rounded-xl border px-3 py-2 text-xs"
		/>
		<button
			type="submit"
			disabled={loading}
			class="th-btn-primary inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50"
		>
			<Send class="h-3.5 w-3.5" />
			<span>{loading ? '...' : 'Ask'}</span>
		</button>
	</form>

	{#if answer}
		<div
			transition:slide={{ duration: 200 }}
			class="th-muted-box mt-3 rounded-2xl border p-3.5 text-xs leading-relaxed whitespace-pre-line"
		>
			{answer}
			{#if modelName}
				<div class="mt-2 font-mono text-[10px] opacity-60">Model: {modelName}</div>
			{/if}
		</div>
	{/if}
</div>
