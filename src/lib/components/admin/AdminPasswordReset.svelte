<script lang="ts">
	import { fly } from 'svelte/transition';
	import { validatePassword, validatePhone } from '#lib/validation';
	import { AlertCircle, CheckCircle2, KeyRound, MessageSquare, ShieldCheck } from '@lucide/svelte';

	let { onBack }: { onBack?: () => void } = $props();

	let step = $state<'request' | 'verify'>('request');
	let phone = $state('');
	let otp = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let loading = $state(false);
	let errorMsg = $state('');
	let infoMsg = $state('');

	let phoneCheck = $derived(phone ? validatePhone(phone) : { ok: true, error: undefined });
	let pwCheck = $derived(validatePassword(newPassword));
	let pwMatch = $derived(!confirmPassword || newPassword === confirmPassword);

	async function requestOtp(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		infoMsg = '';
		const pCheck = validatePhone(phone);
		if (!pCheck.ok) {
			errorMsg = pCheck.error || 'Enter your registered Admin phone number.';
			return;
		}
		loading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'request_admin_otp', phone: pCheck.normalized })
			});
			const payload = await res.json();
			if (!res.ok) {
				errorMsg = payload.error || 'Could not send OTP.';
				return;
			}
			step = 'verify';
			infoMsg = `6-digit OTP dispatched to ${payload.maskedPhone || 'Admin phone'} (WhatsApp: ${payload.whatsappStatus} · SMS: ${payload.smsStatus}).`;
		} catch {
			errorMsg = 'Network error requesting OTP.';
		} finally {
			loading = false;
		}
	}

	async function resetPassword(e: SubmitEvent) {
		e.preventDefault();
		errorMsg = '';
		const pCheck = validatePhone(phone);
		if (!pCheck.ok) {
			errorMsg = pCheck.error || 'Invalid Admin phone.';
			return;
		}
		if (!/^\d{6}$/.test(otp.trim())) {
			errorMsg = 'Enter the 6-digit OTP code.';
			return;
		}
		if (!pwCheck.ok) {
			errorMsg = pwCheck.error || 'New password does not meet security rules.';
			return;
		}
		if (newPassword !== confirmPassword) {
			errorMsg = 'Passwords do not match.';
			return;
		}

		loading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'reset_admin_password',
					phone: pCheck.normalized,
					otp: otp.trim(),
					newPassword
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				errorMsg = payload.error || 'OTP verification failed.';
				return;
			}
			window.location.reload();
		} catch {
			errorMsg = 'Network error resetting password.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="mt-4 space-y-4" in:fly={{ y: 8, duration: 220 }}>
	<div class="flex items-center justify-between">
		<div class="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold" style="border-color: var(--th-border); background: var(--th-surface-muted);">
			<KeyRound class="h-3.5 w-3.5" style="color: var(--th-accent);" />
			<span>ADMIN PASSWORD RECOVERY</span>
		</div>
		{#if onBack}
			<button type="button" onclick={onBack} class="text-xs font-semibold underline" style="color: var(--th-muted);">
				Back to Sign In
			</button>
		{/if}
	</div>

	<p class="text-xs" style="color: var(--th-muted);">
		Enter the registered Admin mobile number to receive a 6-digit recovery OTP via WhatsApp &amp; SMS (valid 10 minutes).
	</p>

	{#if infoMsg}
		<div class="flex items-start gap-2 rounded-xl border border-emerald-300/60 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
			<MessageSquare class="mt-0.5 h-4 w-4 shrink-0" />
			<span>{infoMsg}</span>
		</div>
	{/if}

	{#if errorMsg}
		<div class="flex items-start gap-2 rounded-xl border border-rose-300/60 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
			<AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
			<span>{errorMsg}</span>
		</div>
	{/if}

	{#if step === 'request'}
		<form onsubmit={requestOtp} class="space-y-4">
			<label class="block">
				<span class="mb-1 block text-xs font-bold">Registered Admin Mobile Number *</span>
				<input
					type="tel"
					required
					bind:value={phone}
					placeholder="10-digit Admin mobile"
					class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm"
				/>
				{#if !phoneCheck.ok}
					<span class="mt-1 block text-[11px] text-rose-600">{phoneCheck.error}</span>
				{/if}
			</label>

			<button
				type="submit"
				disabled={loading}
				class="th-btn-accent flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold shadow-sm disabled:opacity-60"
			>
				<MessageSquare class="h-4 w-4" />
				<span>{loading ? 'Sending OTP...' : 'Send 6-Digit OTP via WhatsApp & SMS'}</span>
			</button>
		</form>
	{:else}
		<form onsubmit={resetPassword} class="space-y-3.5">
			<label class="block">
				<span class="mb-1 block text-xs font-bold">6-Digit Recovery OTP *</span>
				<input
					type="text"
					inputmode="numeric"
					maxlength="6"
					required
					bind:value={otp}
					placeholder="e.g. 482910"
					class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-base tracking-[0.25em]"
				/>
			</label>

			<label class="block">
				<span class="mb-1 block text-xs font-bold">New Admin Password *</span>
				<input
					type="password"
					required
					bind:value={newPassword}
					placeholder="8+ chars, Uppercase, Lowercase & Number"
					class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
				/>
			</label>

			<div class="th-muted-box rounded-2xl border p-3">
				<div class="flex gap-1.5">
					{#each [1, 2, 3, 4] as s}
						<div
							class="h-1.5 flex-1 rounded-full transition {pwCheck.score >= s
								? pwCheck.score >= 4
									? 'bg-emerald-500'
									: 'bg-amber-500'
								: 'bg-stone-300/60'}"
						></div>
					{/each}
				</div>
				<div class="mt-2 grid grid-cols-2 gap-1 text-[11px]">
					<span class={pwCheck.rules.minLength ? 'font-semibold text-emerald-600' : 'opacity-60'}>✓ 8+ chars</span>
					<span class={pwCheck.rules.hasUpper ? 'font-semibold text-emerald-600' : 'opacity-60'}>✓ Uppercase</span>
					<span class={pwCheck.rules.hasLower ? 'font-semibold text-emerald-600' : 'opacity-60'}>✓ Lowercase</span>
					<span class={pwCheck.rules.hasDigit ? 'font-semibold text-emerald-600' : 'opacity-60'}>✓ Number</span>
				</div>
			</div>

			<label class="block">
				<span class="mb-1 block text-xs font-bold">Confirm New Password *</span>
				<input
					type="password"
					required
					bind:value={confirmPassword}
					placeholder="Re-enter password"
					class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!pwMatch ? 'border-rose-500' : ''}"
				/>
			</label>

			<div class="flex gap-2">
				<button
					type="button"
					onclick={() => {
						step = 'request';
						errorMsg = '';
					}}
					class="th-muted-box rounded-2xl border px-4 py-3 text-xs font-bold"
				>
					Resend OTP
				</button>
				<button
					type="submit"
					disabled={loading}
					class="th-btn-primary flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold disabled:opacity-60"
				>
					<ShieldCheck class="h-4 w-4" />
					<span>{loading ? 'Resetting...' : 'Verify OTP & Set Password'}</span>
				</button>
			</div>
		</form>
	{/if}
</div>
