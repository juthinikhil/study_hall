<script lang="ts">
	import { onMount } from 'svelte';
	import { fly, slide } from 'svelte/transition';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { Edit3, KeyRound, Plus, RefreshCw, Search, Ticket, UserPlus, X } from '@lucide/svelte';

	let {
		onToast,
		onError
	}: {
		onToast: (msg: string) => void;
		onError: (msg: string) => void;
	} = $props();

	interface MemberRow {
		id: number;
		name: string;
		phone: string;
		email: string;
		role: string;
		notes: string;
		whatsapp_verified: number;
		created_at: string;
		booking_count: number;
		active_seat: string | null;
		active_end_date: string | null;
		total_spent_inr: number;
		last_booking_at: string | null;
	}

	let members = $state<MemberRow[]>([]);
	let loading = $state(false);
	let query = $state('');
	let showCreate = $state(false);

	let newName = $state('');
	let newPhone = $state('');
	let newEmail = $state('');
	let newPassword = $state('');
	let newNotes = $state('');
	let sendWelcome = $state(true);
	let creating = $state(false);
	let createdTempPw = $state('');

	let editingMember = $state<MemberRow | null>(null);
	let editName = $state('');
	let editPhone = $state('');
	let editEmail = $state('');
	let editNotes = $state('');
	let editPassword = $state('');
	let updating = $state(false);

	async function loadMembers() {
		loading = true;
		try {
			const res = await fetch('/api/admin/members');
			if (res.ok) {
				const payload = await res.json();
				members = payload.members ?? [];
			}
		} finally {
			loading = false;
		}
	}

	onMount(loadMembers);

	async function handleCreateMember(e: SubmitEvent) {
		e.preventDefault();
		creating = true;
		createdTempPw = '';
		onError('');
		try {
			const res = await fetch('/api/admin/members', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'create_member',
					name: newName,
					phone: newPhone,
					email: newEmail,
					password: newPassword,
					notes: newNotes,
					sendWelcome
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				onError(payload.error || 'Could not create member account.');
				return;
			}
			if (payload.generatedPassword) {
				createdTempPw = payload.generatedPassword;
			}
			onToast(`Registered member ${payload.member.name} (${formatDisplayPhone(payload.member.phone)}).`);
			newName = '';
			newPhone = '';
			newEmail = '';
			newPassword = '';
			newNotes = '';
			await loadMembers();
		} catch {
			onError('Network error registering member.');
		} finally {
			creating = false;
		}
	}

	function startEdit(m: MemberRow) {
		editingMember = m;
		editName = m.name;
		editPhone = m.phone;
		editEmail = m.email || '';
		editNotes = m.notes || '';
		editPassword = '';
	}

	async function saveEdit(e: SubmitEvent) {
		e.preventDefault();
		if (!editingMember) return;
		updating = true;
		onError('');
		try {
			const res = await fetch('/api/admin/members', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'update_member',
					id: editingMember.id,
					name: editName,
					phone: editPhone,
					email: editEmail,
					notes: editNotes
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				onError(payload.error || 'Update failed.');
				return;
			}
			if (editPassword.trim()) {
				const pwRes = await fetch('/api/admin/members', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						action: 'reset_member_password',
						id: editingMember.id,
						password: editPassword.trim()
					})
				});
				const pwPayload = await pwRes.json();
				if (!pwRes.ok) {
					onError(pwPayload.error || 'Details saved, but password reset failed.');
					await loadMembers();
					return;
				}
			}
			onToast(`Updated details for ${editName}.`);
			editingMember = null;
			await loadMembers();
		} catch {
			onError('Network error updating member.');
		} finally {
			updating = false;
		}
	}

	let filtered = $derived(
		query.trim()
			? members.filter((m) =>
					`${m.name} ${m.phone} ${m.email} ${m.notes} ${m.active_seat ?? ''}`
						.toLowerCase()
						.includes(query.trim().toLowerCase())
				)
			: members
	);
</script>

<div class="space-y-5" in:fly={{ y: 8, duration: 240 }}>
	<!-- Top Toolbar + Walk-In Sign Up Toggle -->
	<div class="th-card flex flex-col gap-3 rounded-3xl border p-4 sm:flex-row sm:items-center sm:justify-between">
		<div class="relative flex-1">
			<Search class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 opacity-50" />
			<input
				type="search"
				bind:value={query}
				placeholder="Search registered members by name, phone, seat, or notes..."
				class="th-input w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-xs"
			/>
		</div>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				onclick={loadMembers}
				class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold"
			>
				<RefreshCw class="h-3.5 w-3.5 {loading ? 'animate-spin' : ''}" />
				<span>Refresh</span>
			</button>
			<button
				type="button"
				onclick={() => (showCreate = !showCreate)}
				class="th-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-xs"
			>
				{#if showCreate}
					<X class="h-3.5 w-3.5" />
					<span>Close Form</span>
				{:else}
					<UserPlus class="h-3.5 w-3.5" />
					<span>Register / Sign Up Member</span>
				{/if}
			</button>
		</div>
	</div>

	{#if createdTempPw}
		<div class="rounded-2xl border border-emerald-300 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-700" transition:slide>
			Auto-generated member password (share with member): <span class="font-mono font-bold select-all">{createdTempPw}</span>
		</div>
	{/if}

	{#if showCreate}
		<form onsubmit={handleCreateMember} class="th-card rounded-3xl border p-6 shadow-sm" transition:slide>
			<div class="flex items-center gap-2 font-serif text-lg font-bold">
				<Plus class="h-5 w-5" style="color: var(--th-accent);" />
				<span>Admin Member Sign-Up (Walk-In / Existing Member)</span>
			</div>
			<p class="mt-1 text-xs" style="color: var(--th-muted);">
				Create an account for walk-in or existing study hall members. Leave password blank to auto-generate a secure password.
			</p>

			<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Full Name *</span>
					<input type="text" required bind:value={newName} placeholder="Member full name" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>
				<label class="block">
					<span class="mb-1 block text-xs font-bold">WhatsApp Mobile *</span>
					<input type="tel" required bind:value={newPhone} placeholder="10-digit mobile" class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
				</label>
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Email (Optional)</span>
					<input type="email" bind:value={newEmail} placeholder="member@example.com" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Password (Optional)</span>
					<input type="text" bind:value={newPassword} placeholder="Leave blank to auto-generate" class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
				</label>
				<label class="block sm:col-span-2">
					<span class="mb-1 block text-xs font-bold">ID / Locker / Admin Notes</span>
					<input type="text" bind:value={newNotes} placeholder="e.g. Preparing for UPSC · Paid cash · Locker #12" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>
			</div>

			<div class="mt-4 flex flex-wrap items-center justify-between gap-3">
				<label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
					<input type="checkbox" bind:checked={sendWelcome} class="h-4 w-4 accent-[#0F1F1C]" />
					<span>Send WhatsApp &amp; SMS Welcome message</span>
				</label>
				<button type="submit" disabled={creating} class="th-btn-primary rounded-xl px-5 py-2.5 text-xs font-bold disabled:opacity-50">
					{creating ? 'Registering...' : 'Create Member Account'}
				</button>
			</div>
		</form>
	{/if}

	{#if editingMember}
		<form onsubmit={saveEdit} class="th-card rounded-3xl border p-6 shadow-sm" transition:slide>
			<div class="flex items-center justify-between">
				<div class="font-serif text-lg font-bold">Edit Member: {editingMember.name}</div>
				<button type="button" onclick={() => (editingMember = null)} class="text-xs underline" style="color: var(--th-muted);">Cancel</button>
			</div>
			<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Full Name *</span>
					<input type="text" required bind:value={editName} class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Mobile Number *</span>
					<input type="tel" required bind:value={editPhone} class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs" />
				</label>
				<label class="block">
					<span class="mb-1 block text-xs font-bold">Email</span>
					<input type="email" bind:value={editEmail} class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>
				<label class="block sm:col-span-2">
					<span class="mb-1 block text-xs font-bold">Admin Notes</span>
					<input type="text" bind:value={editNotes} class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>
				<label class="block">
					<span class="mb-1 inline-flex items-center gap-1 text-xs font-bold">
						<KeyRound class="h-3 w-3" /> Reset Password (Optional)
					</span>
					<input type="text" bind:value={editPassword} placeholder="Leave blank to keep current" class="th-input w-full rounded-xl border px-3 py-2 text-xs" />
				</label>
			</div>
			<div class="mt-4 flex justify-end gap-2">
				<button type="submit" disabled={updating} class="th-btn-primary rounded-xl px-5 py-2.5 text-xs font-bold disabled:opacity-50">
					{updating ? 'Saving...' : 'Save Member Details'}
				</button>
			</div>
		</form>
	{/if}

	<!-- Registered Members Directory -->
	<div class="th-card overflow-x-auto rounded-3xl border">
		<table class="w-full text-left text-xs">
			<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
				<tr>
					<th class="px-4 py-3">Member</th>
					<th class="px-4 py-3">Contact &amp; Notes</th>
					<th class="px-4 py-3">Current Desk</th>
					<th class="px-4 py-3">Bookings &amp; Spend</th>
					<th class="px-4 py-3">Joined</th>
					<th class="px-4 py-3 text-right">Actions</th>
				</tr>
			</thead>
			<tbody class="divide-y" style="border-color: var(--th-border);">
				{#each filtered as m (m.id)}
					<tr class="transition-colors hover:bg-black/3">
						<td class="px-4 py-3">
							<div class="font-bold">{m.name}</div>
							<span class="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase {m.role === 'admin' ? 'bg-amber-500/20 text-amber-700' : 'bg-emerald-500/15 text-emerald-700'}">
								{m.role}
							</span>
						</td>
						<td class="px-4 py-3">
							<div class="font-mono font-semibold">{formatDisplayPhone(m.phone)}</div>
							{#if m.email}
								<div class="text-[11px]" style="color: var(--th-muted);">{m.email}</div>
							{/if}
							{#if m.notes}
								<div class="mt-0.5 text-[11px] italic" style="color: var(--th-accent);">{m.notes}</div>
							{/if}
						</td>
						<td class="px-4 py-3 font-mono">
							{#if m.active_seat}
								<span class="font-bold" style="color: var(--th-accent);">{m.active_seat}</span>
								<div class="text-[10px]" style="color: var(--th-muted);">until {m.active_end_date}</div>
							{:else}
								<span style="color: var(--th-muted);">No active pass</span>
							{/if}
						</td>
						<td class="px-4 py-3 font-mono">
							<div class="font-bold">{m.booking_count} passes</div>
							<div class="text-[11px]" style="color: var(--th-muted);">₹{m.total_spent_inr}</div>
						</td>
						<td class="px-4 py-3 font-mono text-[11px]" style="color: var(--th-muted);">
							{m.created_at.slice(0, 10)}
						</td>
						<td class="px-4 py-3 text-right">
							<div class="inline-flex gap-1.5">
								<button
									type="button"
									onclick={() => startEdit(m)}
									class="th-muted-box inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold"
								>
									<Edit3 class="h-3 w-3" />
									<span>Edit</span>
								</button>
								<a
									href="/book"
									class="th-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold"
								>
									<Ticket class="h-3 w-3" />
									<span>Book</span>
								</a>
							</div>
						</td>
					</tr>
				{:else}
					<tr>
						<td colspan="6" class="px-4 py-8 text-center text-xs" style="color: var(--th-muted);">
							No registered members match your search.
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
