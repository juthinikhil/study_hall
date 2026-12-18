<script lang="ts">
	import { fly } from 'svelte/transition';
	import type { ThemeProfile } from '#lib/data/themes';
	import { BellRing, Check, Globe, Megaphone, Palette, PauseCircle, Save } from '@lucide/svelte';

	let {
		settings = $bindable(),
		themeProfiles,
		saving = false,
		onSave
	}: {
		settings: Record<string, string>;
		themeProfiles: ThemeProfile[];
		saving?: boolean;
		onSave: () => Promise<void>;
	} = $props();
</script>

<div class="space-y-6" in:fly={{ y: 8, duration: 240 }}>
	<!-- Site-Wide Color Profile Selector -->
	<div class="th-card rounded-3xl border p-6 shadow-2xs">
		<div class="flex items-center gap-2">
			<Palette class="h-5 w-5" style="color: var(--th-accent);" />
			<div>
				<h2 class="font-serif text-xl font-bold">Site-Wide Color Profile Theme</h2>
				<p class="text-xs" style="color: var(--th-muted);">
					Applies across every page (Home, Seat Map, Member Portal, Admin Console, and Entry Pass).
				</p>
			</div>
		</div>

		<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			{#each themeProfiles as tp}
				{@const active = (settings.color_profile || 'warm-parchment') === tp.id}
				<button
					type="button"
					onclick={() => (settings.color_profile = tp.id)}
					class="th-muted-box relative rounded-2xl border p-4 text-left transition-all {active
						? 'ring-2 shadow-md'
						: 'hover:opacity-90'}"
					style={active ? `border-color: var(--th-accent); --tw-ring-color: var(--th-accent);` : ''}
				>
					<div class="flex items-center justify-between">
						<div class="flex items-center gap-1.5">
							{#each tp.swatches as sw}
								<span class="h-5 w-5 rounded-full border border-black/15" style="background-color: {sw};"></span>
							{/each}
						</div>
						{#if active}
							<span class="inline-flex h-5 w-5 items-center justify-center rounded-full text-white" style="background-color: var(--th-accent);">
								<Check class="h-3 w-3" />
							</span>
						{/if}
					</div>
					<div class="mt-3 text-sm font-bold">{tp.label}</div>
					<div class="mt-0.5 text-[11px] leading-snug" style="color: var(--th-muted);">
						{tp.description}
					</div>
				</button>
			{/each}
		</div>
	</div>

	<!-- Hall Identity, Banner, Bookings Pause & Expiry Policy -->
	<div class="th-card rounded-3xl border p-6 shadow-2xs">
		<div class="flex items-center gap-2 border-b pb-4" style="border-color: var(--th-border);">
			<Globe class="h-5 w-5" style="color: var(--th-accent);" />
			<h2 class="font-serif text-xl font-bold">Website Controls &amp; Hall Branding</h2>
		</div>

		<div class="mt-5 grid gap-4 sm:grid-cols-2">
			<label class="block">
				<span class="mb-1 block text-xs font-bold">Website / Study Hall Name</span>
				<input
					type="text"
					bind:value={settings.hall_name}
					placeholder="Study Hall Booking"
					class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm font-semibold"
				/>
			</label>
			<label class="block">
				<span class="mb-1 block text-xs font-bold">Header Tagline</span>
				<input
					type="text"
					bind:value={settings.hall_tagline}
					placeholder="135 Study Desks · 33'-9&quot; × 50'-6&quot; · Barcode Entry"
					class="th-input w-full rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
				/>
			</label>
			<label class="block sm:col-span-2">
				<span class="mb-1 block text-xs font-bold">Hall Address &amp; Footer Specs</span>
				<input
					type="text"
					bind:value={settings.hall_address}
					class="th-input w-full rounded-xl border px-3.5 py-2.5 text-xs"
				/>
			</label>
		</div>

		<div class="mt-5 grid gap-4 lg:grid-cols-2">
			<div class="th-muted-box rounded-2xl border p-4 space-y-3">
				<label class="flex cursor-pointer items-center justify-between gap-3">
					<span class="inline-flex items-center gap-2 text-xs font-bold">
						<Megaphone class="h-4 w-4" style="color: var(--th-accent);" />
						<span>Show Site-Wide Announcement Banner</span>
					</span>
					<input
						type="checkbox"
						checked={settings.banner_enabled === 'true'}
						onchange={(e) => (settings.banner_enabled = e.currentTarget.checked ? 'true' : 'false')}
						class="h-4 w-4 accent-[#0F1F1C]"
					/>
				</label>
				<input
					type="text"
					bind:value={settings.banner_text}
					placeholder="e.g. Exam season silent hours active · 24×7 Owl Pass seats open!"
					class="th-input w-full rounded-xl border px-3 py-2 text-xs"
				/>
			</div>

			<div class="th-muted-box rounded-2xl border p-4 space-y-3">
				<label class="flex cursor-pointer items-center justify-between gap-3">
					<span class="inline-flex items-center gap-2 text-xs font-bold">
						<PauseCircle class="h-4 w-4 text-rose-600" />
						<span>Pause New Public Online Bookings</span>
					</span>
					<input
						type="checkbox"
						checked={settings.bookings_paused === 'true'}
						onchange={(e) => (settings.bookings_paused = e.currentTarget.checked ? 'true' : 'false')}
						class="h-4 w-4 accent-rose-600"
					/>
				</label>
				<p class="text-[11px]" style="color: var(--th-muted);">
					When paused, `/book` shows a maintenance/full-hall notice while Reception check-ins and Member Passes stay active.
				</p>
			</div>
		</div>

		<div class="th-muted-box mt-4 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
			<label class="flex cursor-pointer items-center gap-2.5 text-xs font-bold">
				<input
					type="checkbox"
					checked={settings.expiry_alerts_auto !== 'false'}
					onchange={(e) => (settings.expiry_alerts_auto = e.currentTarget.checked ? 'true' : 'false')}
					class="h-4 w-4 accent-[#0F1F1C]"
				/>
				<BellRing class="h-4 w-4" style="color: var(--th-accent);" />
				<span>Auto-send WhatsApp &amp; SMS Expiry Alerts before pass end date</span>
			</label>
			<label class="flex items-center gap-2 text-xs font-semibold">
				<span>Alert window:</span>
				<select
					bind:value={settings.expiry_alert_days}
					class="th-input rounded-xl border px-2.5 py-1.5 font-mono text-xs font-bold"
				>
					<option value="0">Same day (today)</option>
					<option value="1">1 day before (recommended)</option>
					<option value="2">2 days before</option>
					<option value="3">3 days before</option>
				</select>
			</label>
		</div>

		<div class="mt-5 flex justify-end">
			<button
				type="button"
				disabled={saving}
				onclick={onSave}
				class="th-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold shadow-sm disabled:opacity-50"
			>
				<Save class="h-4 w-4" />
				<span>{saving ? 'Applying Changes...' : 'Save Website & Theme Settings'}</span>
			</button>
		</div>
	</div>
</div>
