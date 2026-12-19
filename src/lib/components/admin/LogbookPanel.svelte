<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { BookOpenCheck, Download, RefreshCw, Search } from '@lucide/svelte';

	interface LogbookEntry {
		id: number;
		booking_code: string;
		member_name: string;
		member_phone: string;
		member_email: string;
		member_notes: string;
		seat_id: string;
		zone_label: string;
		shift: string;
		plan_type: string;
		start_date: string;
		end_date: string;
		amount_inr: number;
		status: string;
		payment_status: string;
		payment_mode: string;
		receipt_no: string | null;
		checked_in_at: string | null;
		whatsapp_status: string;
		sms_status: string;
		expiry_alert_sent_at: string | null;
		created_at: string;
	}

	let entries = $state<LogbookEntry[]>([]);
	let loading = $state(false);
	let q = $state('');
	let status = $state('all');
	let paymentStatus = $state('all');

	async function loadLogbook() {
		loading = true;
		try {
			const params = new URLSearchParams();
			if (q.trim()) params.set('q', q.trim());
			if (status !== 'all') params.set('status', status);
			if (paymentStatus !== 'all') params.set('paymentStatus', paymentStatus);
			const res = await fetch(`/api/admin/logbook?${params.toString()}`);
			if (res.ok) {
				const payload = await res.json();
				entries = payload.entries ?? [];
			}
		} finally {
			loading = false;
		}
	}

	onMount(loadLogbook);

	let csvHref = $derived.by(() => {
		const params = new URLSearchParams({ format: 'csv' });
		if (q.trim()) params.set('q', q.trim());
		if (status !== 'all') params.set('status', status);
		if (paymentStatus !== 'all') params.set('paymentStatus', paymentStatus);
		return `/api/admin/logbook?${params.toString()}`;
	});
</script>

<div class="space-y-5" in:fly={{ y: 8, duration: 240 }}>
	<div class="th-card flex flex-col gap-3 rounded-3xl border p-4 sm:flex-row sm:items-center sm:justify-between">
		<div class="flex items-center gap-2">
			<BookOpenCheck class="h-5 w-5" style="color: var(--th-accent);" />
			<div>
				<div class="font-serif text-lg font-bold">Hall Attendance &amp; Member Logbook</div>
				<div class="text-[11px]" style="color: var(--th-muted);">
					Complete register of seat passes, check-in timestamps, member notes, and alert statuses.
				</div>
			</div>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<div class="relative">
				<Search class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
				<input
					type="search"
					bind:value={q}
					oninput={() => loadLogbook()}
					placeholder="Filter logbook..."
					class="th-input rounded-xl border py-2 pr-3 pl-8 text-xs"
				/>
			</div>
			<select
				bind:value={status}
				onchange={() => loadLogbook()}
				class="th-input rounded-xl border px-3 py-2 text-xs font-semibold"
			>
				<option value="all">All Statuses</option>
				<option value="confirmed">Confirmed</option>
				<option value="checked_in">Checked In</option>
				<option value="cancelled">Cancelled</option>
			</select>
			<select
				bind:value={paymentStatus}
				onchange={() => loadLogbook()}
				class="th-input rounded-xl border px-3 py-2 text-xs font-semibold"
			>
				<option value="all">All Payments</option>
				<option value="paid">Paid</option>
				<option value="pending">Pending</option>
				<option value="partial">Partial</option>
			</select>
			<button
				type="button"
				onclick={loadLogbook}
				class="th-muted-box inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold"
			>
				<RefreshCw class="h-3.5 w-3.5 {loading ? 'animate-spin' : ''}" />
			</button>
			<a
				href={csvHref}
				class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
			>
				<Download class="h-3.5 w-3.5" />
				<span>Export CSV</span>
			</a>
		</div>
	</div>

	<div class="th-card overflow-x-auto rounded-3xl border">
		<table class="w-full text-left text-xs">
			<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
				<tr>
					<th class="px-4 py-3">Pass &amp; Booked</th>
					<th class="px-4 py-3">Member &amp; Notes</th>
					<th class="px-4 py-3">Desk / Zone</th>
					<th class="px-4 py-3">Shift &amp; Validity</th>
					<th class="px-4 py-3">Payment</th>
					<th class="px-4 py-3">Check-In Time</th>
					<th class="px-4 py-3">Expiry Alert</th>
					<th class="px-4 py-3">Status</th>
				</tr>
			</thead>
			<tbody class="divide-y" style="border-color: var(--th-border);">
				{#each entries as e (e.id)}
					<tr class="transition-colors hover:bg-black/3">
						<td class="px-4 py-3 font-mono">
							<a href={`/pass/${e.booking_code}`} class="font-bold underline">{e.booking_code}</a>
							<div class="text-[10px]" style="color: var(--th-muted);">{e.created_at.slice(0, 16)}</div>
						</td>
						<td class="px-4 py-3">
							<div class="font-bold">{e.member_name}</div>
							<div class="font-mono text-[11px]" style="color: var(--th-muted);">
								{formatDisplayPhone(e.member_phone)}
							</div>
							{#if e.member_notes}
								<div class="text-[10px] italic" style="color: var(--th-accent);">{e.member_notes}</div>
							{/if}
						</td>
						<td class="px-4 py-3">
							<div class="font-mono font-bold" style="color: var(--th-accent);">{e.seat_id}</div>
							<div class="text-[11px]" style="color: var(--th-muted);">{e.zone_label}</div>
						</td>
						<td class="px-4 py-3">
							<div class="font-semibold uppercase">{e.shift} · {e.plan_type} · ₹{e.amount_inr}</div>
							<div class="font-mono text-[11px]" style="color: var(--th-muted);">
								{e.start_date} → {e.end_date}
							</div>
						</td>
						<td class="px-4 py-3">
							<span
								class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {e.payment_status === 'paid'
									? 'bg-emerald-500/15 text-emerald-700'
									: e.payment_status === 'partial'
										? 'bg-amber-500/15 text-amber-700'
										: 'bg-rose-500/15 text-rose-700'}"
							>
								{e.payment_status || 'pending'}
							</span>
							<div class="mt-0.5 text-[10px] font-bold uppercase" style="color: var(--th-muted);">
								{(e.payment_mode || '—').toUpperCase()}
							</div>
							{#if e.receipt_no}
								<div class="font-mono text-[10px]" style="color: var(--th-muted);">#{e.receipt_no}</div>
							{/if}
						</td>
						<td class="px-4 py-3 font-mono text-[11px]">
							{e.checked_in_at ?? '—'}
						</td>
						<td class="px-4 py-3 font-mono text-[11px]">
							{e.expiry_alert_sent_at ? `Sent (${e.expiry_alert_sent_at.slice(0, 10)})` : 'Pending'}
						</td>
						<td class="px-4 py-3">
							<span
								class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {e.status === 'checked_in'
									? 'bg-emerald-500/15 text-emerald-700'
									: e.status === 'cancelled'
										? 'bg-rose-500/15 text-rose-700'
										: 'bg-amber-500/15 text-amber-700'}"
							>
								{e.status.replace('_', ' ')}
							</span>
						</td>
					</tr>
				{:else}
					<tr>
						<td colspan="8" class="px-4 py-8 text-center text-xs" style="color: var(--th-muted);">
							No logbook entries found.
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
