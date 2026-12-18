<script lang="ts">
	import { fly } from 'svelte/transition';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { BellRing, Clock, Send } from '@lucide/svelte';

	let {
		expiringBookings,
		sending = false,
		onSendNow
	}: {
		expiringBookings: any[];
		sending?: boolean;
		onSendNow: () => Promise<void>;
	} = $props();
</script>

<div class="space-y-5" in:fly={{ y: 8, duration: 240 }}>
	<div class="th-card flex flex-col gap-3 rounded-3xl border p-5 sm:flex-row sm:items-center sm:justify-between">
		<div class="flex items-start gap-3">
			<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-700">
				<BellRing class="h-5 w-5" />
			</div>
			<div>
				<h2 class="font-serif text-xl font-bold">Pass Time Expiry Alerts</h2>
				<p class="mt-0.5 text-xs" style="color: var(--th-muted);">
					Automated background checks run every 30 minutes and send WhatsApp &amp; SMS reminders once per expiring pass.
				</p>
			</div>
		</div>

		<button
			type="button"
			disabled={sending}
			onclick={onSendNow}
			class="th-btn-accent inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold shadow-xs disabled:opacity-50"
		>
			<Send class="h-4 w-4" />
			<span>{sending ? 'Dispatching Alerts...' : 'Run Expiry Alerts Now'}</span>
		</button>
	</div>

	<div class="th-card overflow-x-auto rounded-3xl border">
		<table class="w-full text-left text-xs">
			<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
				<tr>
					<th class="px-4 py-3">Pass ID</th>
					<th class="px-4 py-3">Desk</th>
					<th class="px-4 py-3">Member</th>
					<th class="px-4 py-3">End Date</th>
					<th class="px-4 py-3">Expiry Alert Status</th>
				</tr>
			</thead>
			<tbody class="divide-y" style="border-color: var(--th-border);">
				{#each expiringBookings as b (b.booking_code)}
					<tr class="hover:bg-black/3">
						<td class="px-4 py-3 font-mono font-bold">
							<a href={`/pass/${b.booking_code}`} class="underline">{b.booking_code}</a>
						</td>
						<td class="px-4 py-3 font-mono font-bold" style="color: var(--th-accent);">{b.seat_id}</td>
						<td class="px-4 py-3">
							<div class="font-bold">{b.member_name}</div>
							<div class="font-mono text-[11px]" style="color: var(--th-muted);">
								{formatDisplayPhone(b.member_phone)}
							</div>
						</td>
						<td class="px-4 py-3 font-mono font-bold text-amber-700">
							<span class="inline-flex items-center gap-1">
								<Clock class="h-3.5 w-3.5" />
								{b.end_date}
							</span>
						</td>
						<td class="px-4 py-3">
							{#if b.expiry_alert_sent_at}
								<span class="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
									Sent ({b.expiry_alert_sent_at})
								</span>
							{:else}
								<span class="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-700">
									Queued / Pending
								</span>
							{/if}
						</td>
					</tr>
				{:else}
					<tr>
						<td colspan="5" class="px-4 py-8 text-center text-xs" style="color: var(--th-muted);">
							No passes are expiring within the configured alert window.
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
