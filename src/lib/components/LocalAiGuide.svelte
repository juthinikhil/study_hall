<script lang="ts">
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
					'How do I re-signup admin with a new phone?'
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
			modelName = data.model || 'qwen3:4b';
		} catch {
			answer = 'Local assistant unavailable right now. Follow the numbered steps on this page.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="rounded-3xl border border-stone-200 bg-white p-5 shadow-2xs">
	<div class="flex items-center justify-between gap-2">
		<div class="flex items-center gap-2">
			<div class="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F1F1C] text-[#F0A97A]">
				<Bot class="h-4 w-4" />
			</div>
			<div>
				<div class="text-xs font-bold text-[#0F1F1C]">Instant Setup &amp; Hall Guide</div>
				<div class="text-[10px] font-medium text-stone-500">
					Powered by local Ubuntu AI (qwen3:4b · zero cloud tokens)
				</div>
			</div>
		</div>
		<Sparkles class="h-4 w-4 text-[#C86D3B]" />
	</div>

	<div class="mt-3 flex flex-wrap gap-1.5">
		{#each quickPrompts as qp}
			<button
				type="button"
				onclick={() => ask(qp)}
				class="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-stone-700 transition hover:border-[#C86D3B] hover:bg-orange-50/50"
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
				? 'Ask about WhatsApp QR, pairing, SMS...'
				: 'Ask about desks, shifts, barcode pass...'}
			class="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs focus:border-[#C86D3B] focus:bg-white focus:outline-none"
		/>
		<button
			type="submit"
			disabled={loading}
			class="inline-flex items-center gap-1 rounded-xl bg-[#0F1F1C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1B3530] disabled:opacity-50"
		>
			<Send class="h-3.5 w-3.5" />
			<span>{loading ? '...' : 'Ask'}</span>
		</button>
	</form>

	{#if answer}
		<div class="mt-3 rounded-2xl border border-stone-200 bg-stone-50 p-3.5 text-xs leading-relaxed text-[#0F1F1C] whitespace-pre-line">
			{answer}
			{#if modelName}
				<div class="mt-2 font-mono text-[10px] text-stone-400">Model: {modelName}</div>
			{/if}
		</div>
	{/if}
</div>
