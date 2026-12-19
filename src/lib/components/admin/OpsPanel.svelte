<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import {
		BellRing,
		Database,
		Download,
		Megaphone,
		RefreshCw,
		ScrollText,
		Send,
		Trash2
	} from '@lucide/svelte';

	let {
		mode,
		onToast,
		onError,
		onRefresh
	}: {
		mode: 'broadcast' | 'system';
		onToast: (msg: string) => void;
		onError: (msg: string) => void;
		onRefresh?: () => Promise<void>;
	} = $props();

	interface WaitlistEntry {
		id: number;
		member_name: string;
		member_phone: string;
		zone: string;
		seat_id: string;
		shift: string;
		plan_type: string;
		start_date: string;
		status: string;
		notified_at: string | null;
		created_at: string;
	}

	interface BackupInfo {
		filename: string;
		sizeBytes: number;
		createdAt: string;
	}

	interface AuditLog {
		id: number;
		admin_name: string;
		action: string;
		target_type: string;
		target_id: string;
		detail: string;
		created_at: string;
	}

	// Broadcast state
	let message = $state('');
	let channel = $state<'whatsapp' | 'sms' | 'both'>('both');
	let shiftFilter = $state<'all' | 'morning' | 'evening' | 'fullday' | '24x7'>('all');
	let broadcasting = $state(false);
	let broadcastResult = $state<{
		total: number;
		whatsappSent: number;
		smsSent: number;
		failed: number;
	} | null>(null);

	// Waitlist state
	let waitlist = $state<WaitlistEntry[]>([]);
	let loadingWaitlist = $state(false);
	let waitlistBusyId = $state<number | null>(null);

	// System state
	let backups = $state<BackupInfo[]>([]);
	let auditLogs = $state<AuditLog[]>([]);
	let loadingSystem = $state(false);
	let creatingBackup = $state(false);

	let messageLength = $derived(message.trim().length);
	let canBroadcast = $derived(messageLength >= 5 && messageLength <= 600 && !broadcasting);

	function formatSize(bytes: number): string {
		return bytes >= 1024 * 1024
			? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
			: `${Math.max(1, Math.round(bytes / 1024))} KB`;
	}

	async function loadWaitlist() {
		loadingWaitlist = true;
		try {
			const res = await fetch('/api/admin/waitlist');
			if (res.ok) {
				const payload = await res.json();
				waitlist = payload.entries ?? [];
			}
		} finally {
			loadingWaitlist = false;
		}
	}

	async function loadSystem() {
		loadingSystem = true;
		try {
			const [backupsRes, auditRes] = await Promise.all([
				fetch('/api/admin/backups'),
				fetch('/api/admin/audit')
			]);
			if (backupsRes.ok) {
				const payload = await backupsRes.json();
				backups = payload.backups ?? [];
			}
			if (auditRes.ok) {
				const payload = await auditRes.json();
				auditLogs = payload.logs ?? [];
			}
		} finally {
			loadingSystem = false;
		}
	}

	onMount(() => {
		if (mode === 'broadcast') loadWaitlist();
		else loadSystem();
	});

	async function sendBroadcast() {
		if (!canBroadcast) return;
		broadcasting = true;
		broadcastResult = null;
		onError('');
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'broadcast',
					message: message.trim(),
					channel,
					shift: shiftFilter
				})
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				onError(payload.error || 'Broadcast failed.');
				return;
			}
			broadcastResult = payload.result;
			onToast(
				`Broadcast sent to ${payload.result.total} members (WA: ${payload.result.whatsappSent}, SMS: ${payload.result.smsSent}, failed: ${payload.result.failed}).`
			);
			message = '';
			if (onRefresh) await onRefresh();
		} catch {
			onError('Network error sending broadcast.');
		} finally {
			broadcasting = false;
		}
	}

	async function waitlistAction(entry: WaitlistEntry, action: 'notify' | 'remove') {
		if (waitlistBusyId) return;
		waitlistBusyId = entry.id;
		onError('');
		try {
			const res = await fetch('/api/admin/waitlist', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action, id: entry.id })
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				onError(payload.error || `Could not ${action} waitlist entry.`);
				return;
			}
			onToast(
				action === 'notify'
					? `Notified ${entry.member_name} — Desk ${payload.seatId} is open!`
					: `Removed ${entry.member_name} from the waitlist.`
			);
			await loadWaitlist();
			if (onRefresh) await onRefresh();
		} catch {
			onError('Network error updating waitlist.');
		} finally {
			waitlistBusyId = null;
		}
	}

	async function createBackupNow() {
		creatingBackup = true;
		onError('');
		try {
			const res = await fetch('/api/admin/backups', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'create_backup' })
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				onError(payload.error || 'Could not create backup.');
				return;
			}
			backups = payload.backups ?? [];
			onToast(`Backup created: ${payload.backup.filename} (${formatSize(payload.backup.sizeBytes)}).`);
			if (onRefresh) await onRefresh();
		} catch {
			onError('Network error creating backup.');
		} finally {
			creatingBackup = false;
		}
	}
</script>

<div class="space-y-6" in:fly={{ y: 8, duration: 220 }}>
	{#if mode === 'broadcast'}
		<!-- Broadcast Announcement -->
		<div class="th-card rounded-3xl border p-5 shadow-2xs sm:p-6">
			<div class="flex items-center gap-2">
				<Megaphone class="h-5 w-5" style="color: var(--th-accent);" />
				<div>
					<h2 class="font-serif text-lg font-bold">Broadcast Announcement</h2>
					<div class="text-[11px]" style="color: var(--th-muted);">
						Send one message to all active members via WhatsApp &amp; SMS. Use {'{name}'} to personalize.
					</div>
				</div>
			</div>

			<div class="mt-4 space-y-3">
				<label class="block">
					<span class="mb-1 flex items-center justify-between text-xs font-bold">
						<span>Announcement Message *</span>
						<span
							class="font-mono text-[11px] font-semibold {messageLength > 600
								? 'text-rose-600'
								: ''}"
							style={messageLength <= 600 ? 'color: var(--th-muted);' : ''}
						>
							{messageLength}/600
						</span>
					</span>
					<textarea
						bind:value={message}
						maxlength={600}
						rows={4}
						placeholder="e.g. Dear {name}, the hall will remain closed on Sunday for maintenance. Sorry for the inconvenience!"
						class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
					></textarea>
					{#if messageLength > 0 && messageLength < 5}
						<span class="mt-1 block text-[11px] text-rose-600">Message must be at least 5 characters.</span>
					{/if}
				</label>

				<div class="grid gap-3 sm:grid-cols-2">
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Channel</span>
						<select bind:value={channel} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold">
							<option value="both">WhatsApp + SMS (Both)</option>
							<option value="whatsapp">WhatsApp Only</option>
							<option value="sms">SMS Only</option>
						</select>
					</label>
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Shift Filter</span>
						<select bind:value={shiftFilter} class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold">
							<option value="all">All Active Members</option>
							<option value="morning">Morning Shift</option>
							<option value="evening">Evening Shift</option>
							<option value="fullday">Full Day</option>
							<option value="24x7">24x7</option>
						</select>
					</label>
				</div>

				<button
					type="button"
					disabled={!canBroadcast}
					onclick={sendBroadcast}
					class="th-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-xs font-bold shadow-sm disabled:opacity-50"
				>
					<Send class="h-4 w-4" />
					<span>{broadcasting ? 'Broadcasting...' : 'Send Broadcast'}</span>
				</button>

				{#if broadcastResult}
					<div class="th-muted-box grid grid-cols-2 gap-3 rounded-2xl border p-4 sm:grid-cols-4">
						<div>
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Recipients</div>
							<div class="font-mono text-xl font-bold">{broadcastResult.total}</div>
						</div>
						<div>
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">WA Sent</div>
							<div class="font-mono text-xl font-bold text-emerald-600">{broadcastResult.whatsappSent}</div>
						</div>
						<div>
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">SMS Sent</div>
							<div class="font-mono text-xl font-bold text-emerald-600">{broadcastResult.smsSent}</div>
						</div>
						<div>
							<div class="font-mono text-[10px] font-bold uppercase" style="color: var(--th-muted);">Failed</div>
							<div class="font-mono text-xl font-bold {broadcastResult.failed ? 'text-rose-600' : ''}">{broadcastResult.failed}</div>
						</div>
					</div>
				{/if}
			</div>
		</div>

		<!-- Waitlist Queue -->
		<div class="th-card rounded-3xl border p-5 shadow-2xs sm:p-6">
			<div class="flex items-center justify-between gap-3">
				<div class="flex items-center gap-2">
					<BellRing class="h-5 w-5" style="color: var(--th-accent);" />
					<div>
						<h2 class="font-serif text-lg font-bold">Waitlist Queue</h2>
						<div class="text-[11px]" style="color: var(--th-muted);">
							Members waiting for a desk. Notify them the moment a matching desk opens.
						</div>
					</div>
				</div>
				<button
					type="button"
					onclick={loadWaitlist}
					class="th-muted-box inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold"
				>
					<RefreshCw class="h-3.5 w-3.5 {loadingWaitlist ? 'animate-spin' : ''}" />
				</button>
			</div>

			<div class="mt-4 overflow-x-auto rounded-2xl border" style="border-color: var(--th-border);">
				<table class="w-full text-left text-xs">
					<thead class="th-muted-box border-b text-[10px] font-bold uppercase" style="border-color: var(--th-border); color: var(--th-muted);">
						<tr>
							<th class="px-4 py-2.5">Member</th>
							<th class="px-4 py-2.5">Seat / Zone</th>
							<th class="px-4 py-2.5">Shift</th>
							<th class="px-4 py-2.5">Start Date</th>
							<th class="px-4 py-2.5">Status</th>
							<th class="px-4 py-2.5">Notified At</th>
							<th class="px-4 py-2.5 text-right">Actions</th>
						</tr>
					</thead>
					<tbody class="divide-y" style="border-color: var(--th-border);">
						{#each waitlist as w (w.id)}
							<tr class="transition-colors hover:bg-black/3">
								<td class="px-4 py-2.5">
									<div class="font-bold">{w.member_name}</div>
									<div class="font-mono text-[11px]" style="color: var(--th-muted);">
										{formatDisplayPhone(w.member_phone)}
									</div>
								</td>
								<td class="px-4 py-2.5">
									{#if w.seat_id}
										<span class="font-mono font-bold" style="color: var(--th-accent);">{w.seat_id}</span>
									{:else}
										<span class="font-semibold uppercase">{w.zone === 'all' ? 'Any Zone' : w.zone}</span>
									{/if}
								</td>
								<td class="px-4 py-2.5 font-semibold uppercase">{w.shift} · {w.plan_type}</td>
								<td class="px-4 py-2.5 font-mono text-[11px]">{w.start_date}</td>
								<td class="px-4 py-2.5">
									<span
										class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {w.status === 'notified'
											? 'bg-emerald-500/15 text-emerald-700'
											: w.status === 'removed'
												? 'bg-rose-500/15 text-rose-700'
												: 'bg-amber-500/15 text-amber-700'}"
									>
										{w.status}
									</span>
								</td>
								<td class="px-4 py-2.5 font-mono text-[11px]">{w.notified_at ?? '—'}</td>
								<td class="px-4 py-2.5 text-right">
									{#if w.status !== 'removed'}
										<div class="inline-flex gap-1.5">
											{#if w.status === 'waiting'}
												<button
													type="button"
													disabled={waitlistBusyId === w.id}
													onclick={() => waitlistAction(w, 'notify')}
													class="th-btn-primary rounded-lg px-2.5 py-1 text-[10px] font-bold disabled:opacity-50"
												>
													Notify Now
												</button>
											{/if}
											<button
												type="button"
												disabled={waitlistBusyId === w.id}
												onclick={() => waitlistAction(w, 'remove')}
												class="inline-flex items-center gap-1 rounded-lg border border-rose-300/60 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-700 disabled:opacity-50"
											>
												<Trash2 class="h-3 w-3" /> Remove
											</button>
										</div>
									{/if}
								</td>
							</tr>
						{:else}
							<tr>
								<td colspan="7" class="px-4 py-8 text-center text-xs" style="color: var(--th-muted);">
									No waitlist entries yet. Members join the queue when their preferred desk is full.
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{:else}
		<!-- SQLite Backups -->
		<div class="th-card rounded-3xl border p-5 shadow-2xs sm:p-6">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<div class="flex items-center gap-2">
					<Database class="h-5 w-5" style="color: var(--th-accent);" />
					<div>
						<h2 class="font-serif text-lg font-bold">SQLite Backups</h2>
						<div class="text-[11px]" style="color: var(--th-muted);">
							Daily automatic snapshots of the booking database. Latest 14 kept.
						</div>
					</div>
				</div>
				<div class="flex gap-2">
					<button
						type="button"
						onclick={loadSystem}
						class="th-muted-box inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold"
					>
						<RefreshCw class="h-3.5 w-3.5 {loadingSystem ? 'animate-spin' : ''}" />
					</button>
					<button
						type="button"
						disabled={creatingBackup}
						onclick={createBackupNow}
						class="th-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50"
					>
						<Database class="h-3.5 w-3.5" />
						<span>{creatingBackup ? 'Creating...' : 'Create Backup Now'}</span>
					</button>
				</div>
			</div>

			<div class="mt-4 overflow-x-auto rounded-2xl border" style="border-color: var(--th-border);">
				<table class="w-full text-left text-xs">
					<thead class="th-muted-box border-b text-[10px] font-bold uppercase" style="border-color: var(--th-border); color: var(--th-muted);">
						<tr>
							<th class="px-4 py-2.5">Filename</th>
							<th class="px-4 py-2.5">Size</th>
							<th class="px-4 py-2.5">Created At</th>
							<th class="px-4 py-2.5 text-right">Download</th>
						</tr>
					</thead>
					<tbody class="divide-y" style="border-color: var(--th-border);">
						{#each backups as b (b.filename)}
							<tr class="transition-colors hover:bg-black/3">
								<td class="px-4 py-2.5 font-mono font-bold">{b.filename}</td>
								<td class="px-4 py-2.5 font-mono">{formatSize(b.sizeBytes)}</td>
								<td class="px-4 py-2.5 font-mono text-[11px]">{b.createdAt.slice(0, 19).replace('T', ' ')}</td>
								<td class="px-4 py-2.5 text-right">
									<a
										href={`/api/admin/backups?download=${encodeURIComponent(b.filename)}`}
										download={b.filename}
										class="th-muted-box inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10px] font-bold"
									>
										<Download class="h-3 w-3" /> Download
									</a>
								</td>
							</tr>
						{:else}
							<tr>
								<td colspan="4" class="px-4 py-8 text-center text-xs" style="color: var(--th-muted);">
									No backups yet. Create your first snapshot above.
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>

		<!-- Admin Audit Trail -->
		<div class="th-card rounded-3xl border p-5 shadow-2xs sm:p-6">
			<div class="flex items-center gap-2">
				<ScrollText class="h-5 w-5" style="color: var(--th-accent);" />
				<div>
					<h2 class="font-serif text-lg font-bold">Admin Audit Trail</h2>
					<div class="text-[11px]" style="color: var(--th-muted);">
						Every admin action is recorded here — latest 150 entries.
					</div>
				</div>
			</div>

			<div class="mt-4 overflow-x-auto rounded-2xl border" style="border-color: var(--th-border);">
				<table class="w-full text-left text-xs">
					<thead class="th-muted-box border-b text-[10px] font-bold uppercase" style="border-color: var(--th-border); color: var(--th-muted);">
						<tr>
							<th class="px-4 py-2.5">Timestamp</th>
							<th class="px-4 py-2.5">Admin</th>
							<th class="px-4 py-2.5">Action</th>
							<th class="px-4 py-2.5">Target</th>
							<th class="px-4 py-2.5">Detail</th>
						</tr>
					</thead>
					<tbody class="divide-y" style="border-color: var(--th-border);">
						{#each auditLogs as log (log.id)}
							<tr class="transition-colors hover:bg-black/3">
								<td class="px-4 py-2.5 font-mono text-[11px]" style="color: var(--th-muted);">{log.created_at}</td>
								<td class="px-4 py-2.5 font-bold">{log.admin_name}</td>
								<td class="px-4 py-2.5">
									<span class="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-700 uppercase">
										{log.action.replaceAll('_', ' ')}
									</span>
								</td>
								<td class="px-4 py-2.5 font-mono text-[11px]">
									{log.target_type}{log.target_id ? ` · ${log.target_id}` : ''}
								</td>
								<td class="px-4 py-2.5 text-[11px]" style="color: var(--th-muted);">{log.detail || '—'}</td>
							</tr>
						{:else}
							<tr>
								<td colspan="5" class="px-4 py-8 text-center text-xs" style="color: var(--th-muted);">
									No admin actions recorded yet.
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
</div>
