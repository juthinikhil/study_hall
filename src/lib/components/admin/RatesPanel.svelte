<script lang="ts">
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { SHIFTS, type ShiftId, type ShiftOption } from '#lib/data/floorplan';
	import { IndianRupee, RotateCcw, Save } from '@lucide/svelte';

	let {
		shifts,
		saving = false,
		onSave
	}: {
		shifts: ShiftOption[];
		saving?: boolean;
		onSave: (ratesJson: string) => Promise<void>;
	} = $props();

	type RateDraft = Record<ShiftId, { dailyInr: number; weeklyInr: number; monthlyInr: number }>;

	function toDraft(list: ShiftOption[]): RateDraft {
		const map = {} as RateDraft;
		for (const s of SHIFTS) {
			const live = list.find((x) => x.id === s.id) ?? s;
			map[s.id] = {
				dailyInr: live.dailyInr,
				weeklyInr: live.weeklyInr,
				monthlyInr: live.monthlyInr
			};
		}
		return map;
	}

	let draft = $state<RateDraft>(untrack(() => toDraft(shifts)));
	let localError = $state('');

	$effect(() => {
		draft = toDraft(shifts);
	});

	function resetDefaults() {
		draft = toDraft(SHIFTS);
		localError = '';
	}

	async function submitRates(e: SubmitEvent) {
		e.preventDefault();
		localError = '';
		for (const s of SHIFTS) {
			const r = draft[s.id];
			if (
				!Number.isFinite(r.dailyInr) ||
				!Number.isFinite(r.weeklyInr) ||
				!Number.isFinite(r.monthlyInr) ||
				r.dailyInr < 10 ||
				r.weeklyInr < 10 ||
				r.monthlyInr < 10
			) {
				localError = `All rates for ${s.label} must be at least ₹10.`;
				return;
			}
		}
		await onSave(JSON.stringify(draft));
	}
</script>

<div class="th-card rounded-3xl border p-6 shadow-2xs" in:fly={{ y: 8, duration: 240 }}>
	<div class="flex flex-wrap items-start justify-between gap-3 border-b pb-4" style="border-color: var(--th-border);">
		<div>
			<div class="font-mono text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
				Live Shift &amp; Plan Pricing
			</div>
			<h2 class="mt-0.5 font-serif text-xl font-bold">Desk Pass Rates (₹ INR)</h2>
			<p class="mt-1 text-xs" style="color: var(--th-muted);">
				Updates here apply immediately across the Homepage estimator, `/book` checkout, and API validation.
			</p>
		</div>
		<button
			type="button"
			onclick={resetDefaults}
			class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold hover:opacity-85"
		>
			<RotateCcw class="h-3.5 w-3.5" />
			<span>Reset Defaults</span>
		</button>
	</div>

	<form onsubmit={submitRates} class="mt-5 space-y-4">
		<div class="grid gap-3 md:grid-cols-2">
			{#each SHIFTS as s}
				<div class="th-muted-box rounded-2xl border p-4">
					<div class="flex items-center justify-between gap-2">
						<div>
							<div class="text-sm font-bold">{s.label}</div>
							<div class="font-mono text-[11px]" style="color: var(--th-muted);">{s.timing}</div>
						</div>
						<IndianRupee class="h-4 w-4" style="color: var(--th-accent);" />
					</div>

					<div class="mt-3 grid grid-cols-3 gap-2">
						<label class="block">
							<span class="mb-1 block font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">
								Daily (1d)
							</span>
							<input
								type="number"
								min="10"
								max="50000"
								required
								bind:value={draft[s.id].dailyInr}
								class="th-input w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold"
							/>
						</label>
						<label class="block">
							<span class="mb-1 block font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">
								Weekly (7d)
							</span>
							<input
								type="number"
								min="10"
								max="100000"
								required
								bind:value={draft[s.id].weeklyInr}
								class="th-input w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold"
							/>
						</label>
						<label class="block">
							<span class="mb-1 block font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">
								Monthly (30d)
							</span>
							<input
								type="number"
								min="10"
								max="250000"
								required
								bind:value={draft[s.id].monthlyInr}
								class="th-input w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold"
							/>
						</label>
					</div>
				</div>
			{/each}
		</div>

		{#if localError}
			<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700">
				{localError}
			</div>
		{/if}

		<div class="flex justify-end">
			<button
				type="submit"
				disabled={saving}
				class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold shadow-sm disabled:opacity-50"
			>
				<Save class="h-4 w-4" />
				<span>{saving ? 'Saving Rates...' : 'Save & Publish Rates'}</span>
			</button>
		</div>
	</form>
</div>
