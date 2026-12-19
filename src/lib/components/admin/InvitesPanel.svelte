<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import {
		PLANS,
		SEATS,
		SHIFTS,
		ZONES,
		addDaysIso,
		calculatePrice,
		formatDisplayPhone,
		type PlanType,
		type ShiftId,
		type ShiftOption
	} from '#lib/data/floorplan';
	import { validateName, validatePhone } from '#lib/validation';
	import {
		Check,
		Copy,
		ExternalLink,
		Link2,
		MessageSquare,
		Send,
		UserPlus,
		XCircle
	} from '@lucide/svelte';

	let {
		shifts = SHIFTS,
		onCreated
	}: {
		shifts?: ShiftOption[];
		onCreated?: () => Promise<void>;
	} = $props();

	let subTab = $state<'invite' | 'ongoing'>('invite');
	let invites = $state<any[]>([]);
	let loading = $state(false);
	let busy = $state(false);
	let errorMsg = $state('');
	let successMsg = $state('');
	let copiedKey = $state('');

	// Shareable URLs
	let origin = $state('');
	let publicUrl = $derived(origin ? `${origin}/` : '/');
	let bookingUrl = $derived(origin ? `${origin}/book` : '/book');
	let adminUrl = $derived(origin ? `${origin}/admin` : '/admin');

	// Invite Form
	let zoneFilter = $state('all');
	let invSeatId = $state('S-001');
	let invShift = $state<ShiftId>('fullday');
	let invPlan = $state<PlanType>('monthly');
	let invStartDate = $state(new Date().toISOString().slice(0, 10));
	let invName = $state('');
	let invPhone = $state('');
	let invNotes = $state('');
	let invSendNow = $state(true);
	let lastCreatedInvite = $state<{ inviteUrl: string; waMeUrl: string; token: string; seatId: string } | null>(null);

	// Ongoing / Existing Member Form
	let oldName = $state('');
	let oldPhone = $state('');
	let oldSeatId = $state('S-001');
	let oldShift = $state<ShiftId>('fullday');
	let oldPlan = $state<PlanType>('monthly');
	let oldStartDate = $state(new Date().toISOString().slice(0, 10));
	let oldEndDate = $state(addDaysIso(new Date().toISOString().slice(0, 10), 30));
	let oldAmount = $state(String(calculatePrice('fullday', 'monthly')));
	let oldNotes = $state('Ongoing member');
	let oldSendPass = $state(true);
	let oldPaymentStatus = $state<'paid' | 'pending' | 'partial'>('paid');
	let oldPaymentMode = $state<'cash' | 'upi' | 'online' | 'other'>('cash');
	let oldReceiptNo = $state('');

	let filteredSeats = $derived(
		zoneFilter === 'all' ? SEATS : SEATS.filter((s) => s.zone === zoneFilter)
	);

	let invPrice = $derived(calculatePrice(invShift, invPlan, shifts));

	async function loadInvites() {
		loading = true;
		try {
			const res = await fetch('/api/admin/invites');
			if (res.ok) {
				const payload = await res.json();
				invites = payload.invites ?? [];
			}
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		origin = window.location.origin;
		loadInvites();
	});

	async function copyText(key: string, text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copiedKey = key;
			setTimeout(() => {
				if (copiedKey === key) copiedKey = '';
			}, 2200);
		} catch {
			// fallback ignored
		}
	}

	async function createInvite(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		successMsg = '';
		lastCreatedInvite = null;

		if (invName.trim()) {
			const nCheck = validateName(invName);
			if (!nCheck.ok) {
				errorMsg = nCheck.error || 'Invalid joinee name.';
				return;
			}
		}
		if (invPhone.trim()) {
			const pCheck = validatePhone(invPhone);
			if (!pCheck.ok) {
				errorMsg = pCheck.error || 'Invalid phone number.';
				return;
			}
		}

		busy = true;
		try {
			const res = await fetch('/api/admin/invites', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'create_invite',
					seatId: invSeatId,
					shift: invShift,
					planType: invPlan,
					startDate: invStartDate,
					inviteeName: invName.trim(),
					inviteePhone: invPhone.trim(),
					notes: invNotes.trim(),
					amountInr: invPrice,
					sendNow: invSendNow
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				errorMsg = payload.error || 'Could not create invite link.';
				return;
			}
			lastCreatedInvite = {
				inviteUrl: payload.inviteUrl,
				waMeUrl: payload.waMeUrl,
				token: payload.invite.token,
				seatId: payload.invite.seat_id
			};
			successMsg = `Invite link ready for Desk ${payload.invite.seat_id}! Share it with your joinee.`;
			invName = '';
			invPhone = '';
			invNotes = '';
			await loadInvites();
		} catch {
			errorMsg = 'Network error creating invite.';
		} finally {
			busy = false;
		}
	}

	async function revokeInvite(token: string) {
		errorMsg = '';
		successMsg = '';
		try {
			const res = await fetch('/api/admin/invites', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'revoke_invite', token })
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				errorMsg = payload.error || `Could not revoke invite ${token}.`;
				return;
			}
			successMsg = `Revoked invite ${token}.`;
			await loadInvites();
		} catch {
			errorMsg = 'Network error revoking invite.';
		}
	}

	async function saveOngoingMember(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		successMsg = '';

		const nCheck = validateName(oldName);
		if (!nCheck.ok) {
			errorMsg = nCheck.error || 'Enter a valid member name.';
			return;
		}
		const pCheck = validatePhone(oldPhone);
		if (!pCheck.ok) {
			errorMsg = pCheck.error || 'Enter a valid mobile number.';
			return;
		}

		busy = true;
		try {
			const res = await fetch('/api/admin/invites', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'onboard_existing',
					memberName: nCheck.cleaned,
					memberPhone: pCheck.normalized,
					seatId: oldSeatId,
					shift: oldShift,
					planType: oldPlan,
					startDate: oldStartDate,
					endDate: oldEndDate,
					amountInr: Number(oldAmount),
					notes: oldNotes.trim(),
					sendPassNow: oldSendPass,
					paymentStatus: oldPaymentStatus,
					paymentMode: oldPaymentMode,
					receiptNo: oldReceiptNo.trim()
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				errorMsg = payload.error || 'Could not add ongoing member.';
				return;
			}
			successMsg = `Added ongoing member ${payload.booking.member_name} on Desk ${payload.booking.seat_id} (Pass ${payload.booking.booking_code})!`;
			oldName = '';
			oldPhone = '';
			if (onCreated) await onCreated();
		} catch {
			errorMsg = 'Network error saving ongoing member.';
		} finally {
			busy = false;
		}
	}
</script>

<div class="space-y-6" in:fly={{ y: 8, duration: 220 }}>
	<!-- Shareable URLs Strip -->
	<div class="grid gap-3 md:grid-cols-3">
		{#each [
			{ key: 'public', label: 'Public User Sign-Up URL', hint: 'Share with joinees', url: publicUrl },
			{ key: 'book', label: 'Direct 135-Desk Map URL', hint: 'Self-service booking', url: bookingUrl },
			{ key: 'admin', label: 'Private Admin Console URL', hint: 'Bookmark for owner only', url: adminUrl }
		] as link}
			<div class="th-card flex flex-col justify-between rounded-2xl border p-4 shadow-2xs">
				<div>
					<div class="text-[10px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
						{link.hint}
					</div>
					<div class="mt-0.5 text-xs font-bold">{link.label}</div>
					<div class="mt-1.5 truncate font-mono text-[11px]" style="color: var(--th-muted);">
						{link.url}
					</div>
				</div>
				<div class="mt-3 flex items-center gap-2">
					<button
						type="button"
						onclick={() => copyText(link.key, link.url)}
						class="th-muted-box inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition hover:opacity-80"
					>
						{#if copiedKey === link.key}
							<Check class="h-3.5 w-3.5 text-emerald-600" />
							<span>Copied</span>
						{:else}
							<Copy class="h-3.5 w-3.5" />
							<span>Copy URL</span>
						{/if}
					</button>
					<a
						href={link.url}
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center gap-1 text-[11px] font-semibold opacity-75 hover:opacity-100"
					>
						<ExternalLink class="h-3 w-3" />
						<span>Open</span>
					</a>
				</div>
			</div>
		{/each}
	</div>

	<!-- Mode Switcher: New Joinee Invite vs Old/Ongoing Student -->
	<div class="th-card rounded-3xl border p-5 shadow-2xs sm:p-6">
		<div class="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between" style="border-color: var(--th-border);">
			<div class="th-muted-box inline-flex rounded-2xl border p-1">
				<button
					type="button"
					onclick={() => {
						subTab = 'invite';
						errorMsg = '';
					}}
					class="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition {subTab === 'invite'
						? 'th-btn-primary shadow-xs'
						: 'opacity-70 hover:opacity-100'}"
				>
					<Link2 class="h-3.5 w-3.5" />
					<span>New Joinee Seat Invite</span>
				</button>
				<button
					type="button"
					onclick={() => {
						subTab = 'ongoing';
						errorMsg = '';
					}}
					class="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition {subTab === 'ongoing'
						? 'th-btn-primary shadow-xs'
						: 'opacity-70 hover:opacity-100'}"
				>
					<UserPlus class="h-3.5 w-3.5" />
					<span>Add Old / Ongoing Member</span>
				</button>
			</div>
			<span class="text-xs" style="color: var(--th-muted);">
				{subTab === 'invite'
					? 'Pick a desk & generate a personal sign-up link for a new joinee.'
					: 'Directly record an existing student (supports past start dates).'}
			</span>
		</div>

		{#if errorMsg}
			<div class="mt-4 rounded-xl border border-rose-300/60 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-700">
				{errorMsg}
			</div>
		{/if}
		{#if successMsg}
			<div class="mt-4 rounded-xl border border-emerald-300/60 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700">
				{successMsg}
			</div>
		{/if}

		{#if subTab === 'invite'}
			<form onsubmit={createInvite} class="mt-5 grid gap-4 md:grid-cols-2">
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Filter Zone</span>
					<select bind:value={zoneFilter} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold">
						{#each ZONES as z}
							<option value={z.id}>{z.label}</option>
						{/each}
					</select>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Select Desk *</span>
					<select bind:value={invSeatId} class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold">
						{#each filteredSeats as s}
							<option value={s.id}>{s.id} · {s.zoneLabel}</option>
						{/each}
					</select>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Shift</span>
					<select bind:value={invShift} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold">
						{#each shifts as sh}
							<option value={sh.id}>{sh.label} ({sh.timing})</option>
						{/each}
					</select>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Plan &amp; Start Date</span>
					<div class="flex gap-2">
						<select bind:value={invPlan} class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold">
							{#each PLANS as pl}
								<option value={pl.id}>{pl.label}</option>
							{/each}
						</select>
						<input
							type="date"
							bind:value={invStartDate}
							class="th-input rounded-xl border px-3 py-2 text-xs font-semibold"
						/>
					</div>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Prospective Student Name (Optional)</span>
					<input
						type="text"
						bind:value={invName}
						placeholder="e.g. Rohan Kumar"
						class="th-input w-full rounded-xl border px-3 py-2 text-xs"
					/>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">WhatsApp Number (Optional)</span>
					<input
						type="tel"
						bind:value={invPhone}
						placeholder="10-digit mobile for direct send"
						class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs"
					/>
				</label>

				<div class="flex flex-col justify-between gap-3 md:col-span-2 sm:flex-row sm:items-center">
					<label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
						<input type="checkbox" bind:checked={invSendNow} class="h-4 w-4 accent-[#0F1F1C]" />
						<span>Send SMS invite automatically if phone is entered</span>
					</label>
					<button
						type="submit"
						disabled={busy}
						class="th-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-xs font-bold shadow-sm"
					>
						<Send class="h-4 w-4" />
						<span>{busy ? 'Generating...' : `Generate Sign-Up Link (₹${invPrice})`}</span>
					</button>
				</div>
			</form>

			{#if lastCreatedInvite}
				<div class="th-muted-box mt-5 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
					<div class="min-w-0">
						<div class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--th-accent);">
							Invite Created · Desk {lastCreatedInvite.seatId}
						</div>
						<div class="mt-1 truncate font-mono text-xs font-bold">{lastCreatedInvite.inviteUrl}</div>
					</div>
					<div class="flex shrink-0 flex-wrap gap-2">
						<button
							type="button"
							onclick={() => copyText('last', lastCreatedInvite!.inviteUrl)}
							class="th-card inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold"
						>
							{#if copiedKey === 'last'}<Check class="h-3.5 w-3.5 text-emerald-600" />{:else}<Copy class="h-3.5 w-3.5" />{/if}
							<span>{copiedKey === 'last' ? 'Copied' : 'Copy Link'}</span>
						</button>
						<a
							href={lastCreatedInvite.waMeUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
						>
							<MessageSquare class="h-3.5 w-3.5" />
							<span>Send via WhatsApp</span>
						</a>
					</div>
				</div>
			{/if}

			<!-- Recent Invites Table -->
			<div class="mt-6">
				<div class="mb-2 flex items-center justify-between">
					<h3 class="text-xs font-bold uppercase tracking-wider" style="color: var(--th-muted);">
						Generated Invite Links ({invites.length})
					</h3>
					{#if loading}<span class="text-[11px]" style="color: var(--th-muted);">Loading...</span>{/if}
				</div>
				{#if invites.length === 0}
					<div class="th-muted-box rounded-2xl border border-dashed p-6 text-center text-xs" style="color: var(--th-muted);">
						No invite links generated yet. Select a desk above to send one to a new joinee.
					</div>
				{:else}
					<div class="overflow-x-auto rounded-2xl border" style="border-color: var(--th-border);">
						<table class="w-full text-left text-xs">
							<thead class="th-muted-box border-b text-[10px] font-bold uppercase" style="border-color: var(--th-border); color: var(--th-muted);">
								<tr>
									<th class="px-4 py-2.5">Token</th>
									<th class="px-4 py-2.5">Desk</th>
									<th class="px-4 py-2.5">Joinee</th>
									<th class="px-4 py-2.5">Dates</th>
									<th class="px-4 py-2.5">Status</th>
									<th class="px-4 py-2.5 text-right">Actions</th>
								</tr>
							</thead>
							<tbody class="divide-y" style="border-color: var(--th-border);">
								{#each invites as inv}
									<tr>
										<td class="px-4 py-2.5 font-mono font-bold">{inv.token}</td>
										<td class="px-4 py-2.5 font-mono font-bold" style="color: var(--th-accent);">{inv.seat_id}</td>
										<td class="px-4 py-2.5">
											<div class="font-semibold">{inv.invitee_name || 'Anyone with link'}</div>
											{#if inv.invitee_phone}
												<div class="font-mono text-[10px]" style="color: var(--th-muted);">{formatDisplayPhone(inv.invitee_phone)}</div>
											{/if}
										</td>
										<td class="px-4 py-2.5 font-mono text-[11px]">{inv.start_date} → {inv.end_date}</td>
										<td class="px-4 py-2.5">
											<span
												class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {inv.status === 'claimed'
													? 'bg-emerald-500/15 text-emerald-700'
													: inv.status === 'revoked'
														? 'bg-rose-500/15 text-rose-700'
														: 'bg-amber-500/15 text-amber-700'}"
											>
												{inv.status}
											</span>
										</td>
										<td class="px-4 py-2.5 text-right">
											{#if inv.status === 'pending'}
												<div class="inline-flex gap-1.5">
													<button
														type="button"
														onclick={() => copyText(inv.token, `${origin}/?invite=${inv.token}`)}
														class="th-muted-box rounded-lg border px-2 py-1 text-[10px] font-bold"
													>
														{copiedKey === inv.token ? 'Copied' : 'Copy'}
													</button>
													<button
														type="button"
														onclick={() => revokeInvite(inv.token)}
														class="inline-flex items-center gap-1 rounded-lg border border-rose-300/60 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-700"
													>
														<XCircle class="h-3 w-3" /> Revoke
													</button>
												</div>
											{:else if inv.booking_code}
												<a href={`/pass/${inv.booking_code}`} class="font-mono text-[11px] font-bold underline">
													{inv.booking_code}
												</a>
											{/if}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</div>
		{:else}
			<!-- OLD / ONGOING MEMBER DIRECT ENTRY -->
			<form onsubmit={saveOngoingMember} class="mt-5 grid gap-4 md:grid-cols-2">
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Member Full Name *</span>
					<input
						type="text"
						required
						bind:value={oldName}
						placeholder="e.g. Suresh Reddy"
						class="th-input w-full rounded-xl border px-3 py-2 text-sm"
					/>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">WhatsApp Mobile Number *</span>
					<input
						type="tel"
						required
						bind:value={oldPhone}
						placeholder="10-digit mobile"
						class="th-input w-full rounded-xl border px-3 py-2 font-mono text-sm"
					/>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Assigned Study Desk *</span>
					<select bind:value={oldSeatId} class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold">
						{#each SEATS as s}
							<option value={s.id}>{s.id} · {s.zoneLabel}</option>
						{/each}
					</select>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Shift &amp; Plan</span>
					<div class="flex gap-2">
						<select
							bind:value={oldShift}
							onchange={() => (oldAmount = String(calculatePrice(oldShift, oldPlan, shifts)))}
							class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold"
						>
							{#each shifts as sh}
								<option value={sh.id}>{sh.label}</option>
							{/each}
						</select>
						<select
							bind:value={oldPlan}
							onchange={() => {
								const days = oldPlan === 'daily' ? 1 : oldPlan === 'weekly' ? 7 : 30;
								oldEndDate = addDaysIso(oldStartDate, days);
								oldAmount = String(calculatePrice(oldShift, oldPlan, shifts));
							}}
							class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold"
						>
							{#each PLANS as pl}
								<option value={pl.id}>{pl.label}</option>
							{/each}
						</select>
					</div>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Start Date (Past dates allowed) *</span>
					<input
						type="date"
						required
						bind:value={oldStartDate}
						onchange={() => {
							const days = oldPlan === 'daily' ? 1 : oldPlan === 'weekly' ? 7 : 30;
							if (oldStartDate) oldEndDate = addDaysIso(oldStartDate, days);
						}}
						class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold"
					/>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Valid Until (End Date) *</span>
					<input type="date" required bind:value={oldEndDate} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold" />
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Amount Paid (₹)</span>
					<input type="number" min="0" bind:value={oldAmount} class="th-input w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold" />
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Notes</span>
					<input type="text" bind:value={oldNotes} placeholder="e.g. Paid cash · Renewed from Nov" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Payment Status &amp; Mode</span>
					<div class="flex gap-2">
						<select bind:value={oldPaymentStatus} class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold">
							<option value="paid">Paid</option>
							<option value="pending">Pending</option>
							<option value="partial">Partial</option>
						</select>
						<select bind:value={oldPaymentMode} class="th-input flex-1 rounded-xl border px-3 py-2 text-xs font-semibold">
							<option value="cash">Cash</option>
							<option value="upi">UPI</option>
							<option value="online">Online</option>
							<option value="other">Other</option>
						</select>
					</div>
				</label>

				<label class="block">
					<span class="mb-1 block text-xs font-bold">Receipt No (Optional)</span>
					<input
						type="text"
						maxlength={60}
						bind:value={oldReceiptNo}
						placeholder="e.g. RCPT-2026-0142"
						class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs"
					/>
				</label>

				<div class="flex flex-col justify-between gap-3 md:col-span-2 sm:flex-row sm:items-center">
					<label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
						<input type="checkbox" bind:checked={oldSendPass} class="h-4 w-4 accent-[#0F1F1C]" />
						<span>Send Barcode Pass PNG on WhatsApp &amp; SMS immediately</span>
					</label>
					<button
						type="submit"
						disabled={busy}
						class="th-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-xs font-bold shadow-sm"
					>
						<UserPlus class="h-4 w-4" />
						<span>{busy ? 'Saving...' : 'Save Ongoing Member & Issue Pass'}</span>
					</button>
				</div>
			</form>
		{/if}
	</div>
</div>
