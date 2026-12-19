<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, onMount } from 'svelte';
	import { fly, slide } from 'svelte/transition';
	import CameraScanner from '#lib/components/CameraScanner.svelte';
	import LocalAiGuide from '#lib/components/LocalAiGuide.svelte';
	import AdminPasswordReset from '#lib/components/admin/AdminPasswordReset.svelte';
	import ExpiryPanel from '#lib/components/admin/ExpiryPanel.svelte';
	import InvitesPanel from '#lib/components/admin/InvitesPanel.svelte';
	import LogbookPanel from '#lib/components/admin/LogbookPanel.svelte';
	import MembersPanel from '#lib/components/admin/MembersPanel.svelte';
	import OpsPanel from '#lib/components/admin/OpsPanel.svelte';
	import RatesPanel from '#lib/components/admin/RatesPanel.svelte';
	import WebsitePanel from '#lib/components/admin/WebsitePanel.svelte';
	import { SEATS, SHIFTS, formatDisplayPhone, type ShiftOption } from '#lib/data/floorplan';
	import { THEME_PROFILES, type ThemeProfile } from '#lib/data/themes';
	import { extractBookingCode } from '#lib/scanner/parse';
	import { validateName, validatePassword, validatePhone } from '#lib/validation';
	import {
		AlertCircle,
		BellRing,
		BookOpenCheck,
		CheckCircle2,
		Database,
		IndianRupee,
		Link2,
		Lock,
		Megaphone,
		MessageSquare,
		Palette,
		PhoneCall,
		QrCode,
		RefreshCw,
		ScanBarcode,
		Send,
		Settings,
		ShieldCheck,
		Smartphone,
		Trash2,
		Unlink,
		Users
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// One-Time Setup / Login / Forgot / Re-Signup states
	let setupName = $state('Study Hall Booking Admin');
	let setupPhone = $state('');
	let setupPassword = $state('');
	let setupConfirm = $state('');
	let startWaPairing = $state(true);

	let loginPhone = $state('');
	let loginPassword = $state('');
	let adminAuthTab = $state<'login' | 'forgot' | 'resignup'>('login');
	let resignupCurrentPhone = $state('');
	let resignupCurrentPassword = $state('');
	let resignupName = $state('Study Hall Booking Admin');
	let resignupPhone = $state('');
	let resignupPassword = $state('');
	let resignupConfirm = $state('');
	let authLoading = $state(false);
	let authError = $state('');

	let setupNameCheck = $derived(setupName ? validateName(setupName) : { ok: true, error: undefined });
	let setupPhoneCheck = $derived(
		setupPhone ? validatePhone(setupPhone) : { ok: true, error: undefined }
	);
	let setupPwCheck = $derived(validatePassword(setupPassword));
	let setupPwMatch = $derived(!setupConfirm || setupPassword === setupConfirm);
	let loginPhoneCheck = $derived(
		loginPhone ? validatePhone(loginPhone) : { ok: true, error: undefined }
	);

	// Admin Dashboard state
	type AdminTab = 'invites' | 'wiring' | 'bookings' | 'members' | 'logbook' | 'rates' | 'website' | 'alerts' | 'logs' | 'broadcast' | 'system';
	let activeTab = $state<AdminTab>('invites');
	let loadingDashboard = $state(false);
	let settings = $state<Record<string, string>>({});
	let shifts = $state<ShiftOption[]>(SHIFTS);
	let themeProfiles = $state<ThemeProfile[]>(THEME_PROFILES);
	let expiringBookings = $state<any[]>([]);
	let waStatus = $state<{
		state: string;
		qrDataUrl: string | null;
		pairingCode: string | null;
		connectedPhone: string | null;
		connectedName: string | null;
		lastError: string | null;
	}>({
		state: 'disconnected',
		qrDataUrl: null,
		pairingCode: null,
		connectedPhone: null,
		connectedName: null,
		lastError: null
	});
	let bookings = $state<any[]>([]);
	let logs = $state<any[]>([]);
	let stats = $state({
		totalSeats: 135,
		occupiedToday: 0,
		availableToday: 135,
		totalRevenueInr: 0,
		expiringSoonCount: 0,
		totalMembersCount: 0,
		pendingDuesInr: 0,
		pendingDuesCount: 0,
		waitlistCount: 0
	});

	let waPairPhone = $state('');
	let testPhone = $state('');
	let scanCode = $state('');
	let searchBooking = $state('');
	let actionToast = $state('');
	let actionError = $state('');
	let saving = $state(false);
	let checkingIn = $state(false);
	let sendingExpiry = $state(false);
	let confirmingCancelCode = $state<string | null>(null);
	let cancellingCode = $state<string | null>(null);

	let duesFilter = $state<'all' | 'pending'>('all');
	let paymentEditCode = $state<string | null>(null);
	let payEditStatus = $state<'paid' | 'pending' | 'partial'>('paid');
	let payEditMode = $state<'cash' | 'upi' | 'online' | 'other'>('cash');
	let payEditReceipt = $state('');
	let savingPayment = $state(false);
	let transferCode = $state<string | null>(null);
	let transferSeatId = $state('');
	let transferring = $state(false);
	let renewCode = $state<string | null>(null);
	let renewPlan = $state<'daily' | 'weekly' | 'monthly'>('monthly');
	let renewing = $state(false);

	let pollTimer: ReturnType<typeof setInterval> | null = null;

	let occupancyPct = $derived(
		stats.totalSeats ? Math.round((stats.occupiedToday / stats.totalSeats) * 100) : 0
	);

	function showToast(msg: string) {
		actionToast = msg;
		actionError = '';
		setTimeout(() => {
			if (actionToast === msg) actionToast = '';
		}, 4500);
	}

	async function loadDashboard() {
		if (!data.isAdmin) return;
		loadingDashboard = true;
		try {
			const res = await fetch('/api/admin');
			if (res.ok) {
				const payload = await res.json();
				settings = payload.settings;
				waStatus = payload.waStatus;
				bookings = payload.bookings;
				logs = payload.logs;
				stats = payload.stats;
				shifts = payload.shifts ?? SHIFTS;
				themeProfiles = payload.themeProfiles ?? THEME_PROFILES;
				expiringBookings = payload.expiringBookings ?? [];
				if (!waPairPhone) waPairPhone = settings.admin_phone || '';
				if (!testPhone) testPhone = settings.admin_phone || '';
			}
		} finally {
			loadingDashboard = false;
		}
	}

	async function pollWaStatus() {
		if (!data.isAdmin) return;
		const res = await fetch('/api/admin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'wa_status' })
		});
		if (res.ok) {
			const payload = await res.json();
			waStatus = payload.waStatus;
		}
	}

	onMount(() => {
		const tabParam = page.url.searchParams.get('tab') as AdminTab | null;
		const codeParam = page.url.searchParams.get('code');
		if (
			tabParam &&
			['invites', 'wiring', 'bookings', 'members', 'logbook', 'rates', 'website', 'alerts', 'logs', 'broadcast', 'system'].includes(
				tabParam
			)
		) {
			activeTab = tabParam;
		}
		if (codeParam) {
			scanCode = extractBookingCode(codeParam);
			activeTab = 'bookings';
		}
		if (data.isAdmin) {
			loadDashboard();
			pollTimer = setInterval(() => {
				if (['connecting', 'qr', 'pairing'].includes(waStatus.state)) {
					pollWaStatus();
				}
			}, 3000);
		}
	});

	onDestroy(() => {
		if (pollTimer) clearInterval(pollTimer);
	});

	async function handleSetupAdmin(e: SubmitEvent) {
		e.preventDefault();
		authError = '';
		const nCheck = validateName(setupName);
		if (!nCheck.ok) {
			authError = nCheck.error || 'Invalid admin name.';
			return;
		}
		const pCheck = validatePhone(setupPhone);
		if (!pCheck.ok) {
			authError = pCheck.error || 'Invalid WhatsApp phone number.';
			return;
		}
		if (!setupPwCheck.ok) {
			authError = setupPwCheck.error || 'Password does not meet security rules.';
			return;
		}
		if (setupPassword !== setupConfirm) {
			authError = 'Passwords do not match.';
			return;
		}

		authLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'setup_admin',
					name: nCheck.cleaned,
					phone: pCheck.normalized,
					password: setupPassword,
					startWaPairing
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				authError = payload.error || 'Setup failed';
				return;
			}
			window.location.reload();
		} finally {
			authLoading = false;
		}
	}

	async function handleAdminLogin(e: SubmitEvent) {
		e.preventDefault();
		authError = '';
		const pCheck = validatePhone(loginPhone);
		if (!pCheck.ok) {
			authError = pCheck.error || 'Invalid phone number.';
			return;
		}
		authLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'login',
					phone: pCheck.normalized,
					password: loginPassword
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				authError = payload.error || 'Login failed';
				return;
			}
			if (payload.user?.role !== 'admin') {
				authError = 'This account is a member account, not the hall admin.';
				return;
			}
			window.location.reload();
		} finally {
			authLoading = false;
		}
	}

	async function handleResignupAdmin(e: SubmitEvent) {
		e.preventDefault();
		authError = '';
		const nCheck = validateName(resignupName);
		if (!nCheck.ok) {
			authError = nCheck.error || 'Invalid admin name.';
			return;
		}
		const pCheck = validatePhone(resignupPhone);
		if (!pCheck.ok) {
			authError = pCheck.error || 'Invalid new WhatsApp phone number.';
			return;
		}
		const pwCheck = validatePassword(resignupPassword);
		if (!pwCheck.ok) {
			authError = pwCheck.error || 'New password does not meet security rules.';
			return;
		}
		if (resignupPassword !== resignupConfirm) {
			authError = 'New passwords do not match.';
			return;
		}

		authLoading = true;
		try {
			const res = await fetch('/api/auth', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'resignup_admin',
					currentPhone: resignupCurrentPhone,
					currentPassword: resignupCurrentPassword,
					name: nCheck.cleaned,
					phone: pCheck.normalized,
					password: resignupPassword,
					startWaPairing: false
				})
			});
			const payload = await res.json();
			if (!res.ok) {
				authError = payload.error || 'Admin re-signup failed';
				return;
			}
			window.location.reload();
		} finally {
			authLoading = false;
		}
	}

	async function saveAllSettings() {
		if (settings.admin_phone) {
			const pCheck = validatePhone(settings.admin_phone, settings.default_country_code || '91');
			if (!pCheck.ok) {
				actionError = `Admin Alert Phone: ${pCheck.error}`;
				return;
			}
		}
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'save_settings', settings })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Failed saving settings';
				return;
			}
			settings = payload.settings;
			if (payload.shifts) shifts = payload.shifts;
			await invalidateAll();
			showToast('Settings & theme applied live across the website!');
		} finally {
			saving = false;
		}
	}

	async function saveRates(ratesJson: string) {
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'save_settings', settings: { rates_json: ratesJson } })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Failed updating rates';
				return;
			}
			settings = payload.settings;
			if (payload.shifts) shifts = payload.shifts;
			await invalidateAll();
			showToast('Live shift & plan rates updated across all pages!');
		} finally {
			saving = false;
		}
	}

	async function sendExpiryAlertsNow() {
		sendingExpiry = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'send_expiry_alerts' })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Could not run expiry alerts.';
				return;
			}
			showToast(
				`Expiry alerts processed: ${payload.sentCount} sent, ${payload.skippedCount} already notified.`
			);
			await loadDashboard();
		} catch {
			actionError = 'Network error running expiry alerts.';
		} finally {
			sendingExpiry = false;
		}
	}

	async function requestPairingCode() {
		const pCheck = validatePhone(waPairPhone, settings.default_country_code || '91');
		if (!pCheck.ok) {
			actionError = pCheck.error || 'Enter a valid WhatsApp phone number.';
			return;
		}
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_pair_phone', phone: pCheck.normalized })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Could not start WhatsApp pairing';
				return;
			}
			waStatus = payload.waStatus;
			settings.admin_phone = payload.adminPhone;
			showToast('Pairing code requested! Enter it in WhatsApp → Linked Devices on your phone.');
		} finally {
			saving = false;
		}
	}

	async function requestQrCode() {
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_qr' })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Could not generate WhatsApp QR code.';
				return;
			}
			waStatus = payload.waStatus;
			showToast('QR Code ready — scan with WhatsApp Linked Devices.');
		} catch {
			actionError = 'Network error requesting QR code.';
		} finally {
			saving = false;
		}
	}

	async function disconnectWa() {
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'wa_disconnect' })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Could not disconnect WhatsApp.';
				return;
			}
			waStatus = payload.waStatus;
			showToast('WhatsApp device unlinked.');
		} catch {
			actionError = 'Network error disconnecting WhatsApp.';
		} finally {
			saving = false;
		}
	}

	async function sendTestAlert() {
		const rawPhone = testPhone || settings.admin_phone;
		const pCheck = validatePhone(rawPhone, settings.default_country_code || '91');
		if (!pCheck.ok) {
			actionError = `Test Recipient: ${pCheck.error}`;
			return;
		}
		saving = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'test_alert', phone: pCheck.normalized })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Test alert failed';
				return;
			}
			showToast(`Test Pass ${payload.testCode} dispatched! Check Outbox Logs & your phone.`);
			await loadDashboard();
		} finally {
			saving = false;
		}
	}

	function alertSuffix(n: { whatsappStatus?: string; smsStatus?: string } | undefined): string {
		return n ? ` · WhatsApp: ${n.whatsappStatus} · SMS: ${n.smsStatus}` : '';
	}

	async function handleCheckin(codeToUse?: string) {
		if (checkingIn) return;
		const code = extractBookingCode(codeToUse ?? scanCode);
		if (!code) return;
		scanCode = code;
		checkingIn = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'checkin', bookingCode: code })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Check-in failed';
				return;
			}
			scanCode = '';
			showToast(
				`Checked in Desk ${payload.booking.seat_id} (${payload.booking.member_name})!${alertSuffix(payload.notifications)}`
			);
			await loadDashboard();
		} catch {
			actionError = 'Network error during check-in. Please retry.';
		} finally {
			checkingIn = false;
		}
	}

	async function resendPass(code: string) {
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'resend_pass', bookingCode: code })
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				actionError = payload.error || `Failed to resend pass ${code}.`;
				return;
			}
			showToast(`Re-sent WhatsApp Barcode Pass & SMS for ${code}${alertSuffix(payload.notifications)}`);
			await loadDashboard();
		} catch {
			actionError = `Network error resending pass ${code}.`;
		}
	}

	async function cancelBooking(code: string) {
		if (cancellingCode) return;
		if (confirmingCancelCode !== code) {
			confirmingCancelCode = code;
			return;
		}
		confirmingCancelCode = null;
		cancellingCode = code;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'cancel_booking', bookingCode: code })
			});
			const payload = await res.json();
			if (!res.ok) {
				actionError = payload.error || 'Cancellation failed';
				return;
			}
			showToast(`Cancelled ${code}. Desk is now free.${alertSuffix(payload.notifications)}`);
			await loadDashboard();
		} catch {
			actionError = 'Network error during cancellation. Please retry.';
		} finally {
			cancellingCode = null;
		}
	}

	async function clearDemoBookings() {
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'clear_demo' })
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				actionError = payload.error || 'Could not clear sample bookings.';
				return;
			}
			showToast('Sample bookings cleared.');
			await loadDashboard();
		} catch {
			actionError = 'Network error clearing sample bookings.';
		}
	}

	function openPaymentEdit(b: any) {
		paymentEditCode = b.booking_code;
		payEditStatus = ['paid', 'pending', 'partial'].includes(b.payment_status) ? b.payment_status : 'pending';
		payEditMode = ['cash', 'upi', 'online', 'other'].includes(b.payment_mode) ? b.payment_mode : 'cash';
		payEditReceipt = b.receipt_no || '';
	}

	async function updatePayment(
		code: string,
		paymentStatus: string,
		paymentMode: string,
		receiptNo: string
	) {
		if (savingPayment) return;
		savingPayment = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'update_payment',
					bookingCode: code,
					paymentStatus,
					paymentMode,
					receiptNo
				})
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				actionError = payload.error || `Could not update payment for ${code}.`;
				return;
			}
			paymentEditCode = null;
			showToast(`Payment for ${code} marked ${paymentStatus.toUpperCase()} (${paymentMode.toUpperCase()}).`);
			await loadDashboard();
		} catch {
			actionError = 'Network error updating payment.';
		} finally {
			savingPayment = false;
		}
	}

	function openTransfer(b: any) {
		transferCode = b.booking_code;
		transferSeatId = SEATS.find((s) => s.id !== b.seat_id)?.id ?? '';
		renewCode = null;
	}

	async function confirmTransfer() {
		if (!transferCode || !transferSeatId || transferring) return;
		transferring = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'transfer_seat',
					bookingCode: transferCode,
					newSeatId: transferSeatId
				})
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				actionError = payload.error || `Could not transfer ${transferCode}.`;
				return;
			}
			showToast(`Transferred ${transferCode} to Desk ${transferSeatId}.${alertSuffix(payload.notifications)}`);
			transferCode = null;
			await loadDashboard();
		} catch {
			actionError = 'Network error transferring seat.';
		} finally {
			transferring = false;
		}
	}

	function openRenew(b: any) {
		renewCode = b.booking_code;
		renewPlan = 'monthly';
		transferCode = null;
	}

	async function confirmRenew() {
		if (!renewCode || renewing) return;
		renewing = true;
		actionError = '';
		try {
			const res = await fetch('/api/admin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'renew_booking',
					bookingCode: renewCode,
					planType: renewPlan,
					paymentStatus: 'paid',
					paymentMode: 'cash'
				})
			});
			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				actionError = payload.error || `Could not renew ${renewCode}.`;
				return;
			}
			showToast(
				`Renewed ${renewCode} (${renewPlan}) until ${payload.booking.end_date}.${alertSuffix(payload.notifications)}`
			);
			renewCode = null;
			await loadDashboard();
		} catch {
			actionError = 'Network error renewing booking.';
		} finally {
			renewing = false;
		}
	}

	let transferBooking = $derived(bookings.find((b) => b.booking_code === transferCode));
	let transferSeatOptions = $derived(SEATS.filter((s) => s.id !== transferBooking?.seat_id));

	let filteredBookings = $derived.by(() => {
		let list = bookings;
		if (duesFilter === 'pending') {
			list = list.filter((b) => b.payment_status === 'pending' || b.payment_status === 'partial');
		}
		const q = searchBooking.trim().toLowerCase();
		if (q) {
			list = list.filter((b) =>
				`${b.booking_code} ${b.member_name} ${b.member_phone} ${b.seat_id}`.toLowerCase().includes(q)
			);
		}
		return list;
	});
</script>

<div class="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
	{#if !data.hasAdmin}
		<!-- ONE-TIME OWNER/ADMIN REGISTRATION -->
		<div class="mx-auto max-w-4xl">
			<div class="grid gap-6 lg:grid-cols-12">
				<div class="th-card rounded-3xl border p-6 shadow-sm sm:p-7 lg:col-span-7">
					<div class="inline-flex items-center gap-2 rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-700">
						<ShieldCheck class="h-3.5 w-3.5" />
						<span>ONE-TIME ADMIN REGISTRATION</span>
					</div>
					<h1 class="mt-3 font-serif text-2xl font-bold">
						Register Hall Owner &amp; Wire WhatsApp
					</h1>
					<p class="mt-1 text-xs" style="color: var(--th-muted);">
						Admin registration runs <strong>once only</strong> and locks permanently once created.
					</p>

					<form onsubmit={handleSetupAdmin} class="mt-5 space-y-4">
						<label class="block">
							<span class="mb-1 block text-xs font-bold">Hall Owner / Admin Name *</span>
							<input
								type="text"
								required
								bind:value={setupName}
								class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!setupNameCheck.ok
									? 'border-rose-500'
									: ''}"
							/>
							{#if !setupNameCheck.ok}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> {setupNameCheck.error}
								</span>
							{/if}
						</label>

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Admin WhatsApp Phone Number *</span>
							<input
								type="tel"
								required
								bind:value={setupPhone}
								placeholder="10-digit mobile (starts with 6–9)"
								class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm {!setupPhoneCheck.ok
									? 'border-rose-500'
									: ''}"
							/>
							{#if !setupPhoneCheck.ok}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> {setupPhoneCheck.error}
								</span>
							{/if}
						</label>

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Admin Password *</span>
							<input
								type="password"
								required
								bind:value={setupPassword}
								placeholder="8+ chars, Uppercase, Lowercase & Number"
								class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
							/>
						</label>

						<div class="th-muted-box rounded-2xl border p-3">
							<div class="flex gap-1.5">
								{#each [1, 2, 3, 4] as step}
									<div
										class="h-1.5 flex-1 rounded-full transition {setupPwCheck.score >= step
											? setupPwCheck.score >= 4
												? 'bg-emerald-500'
												: 'bg-amber-500'
											: 'bg-stone-300/60'}"
									></div>
								{/each}
							</div>
							<div class="mt-2 grid grid-cols-2 gap-1 text-[11px]">
								<span class={setupPwCheck.rules.minLength ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ 8+ characters
								</span>
								<span class={setupPwCheck.rules.hasUpper ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ Uppercase (A–Z)
								</span>
								<span class={setupPwCheck.rules.hasLower ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ Lowercase (a–z)
								</span>
								<span class={setupPwCheck.rules.hasDigit ? 'font-semibold text-emerald-600' : 'opacity-60'}>
									✓ Number (0–9)
								</span>
							</div>
						</div>

						<label class="block">
							<span class="mb-1 block text-xs font-bold">Confirm Admin Password *</span>
							<input
								type="password"
								required
								bind:value={setupConfirm}
								placeholder="Re-enter password"
								class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm {!setupPwMatch
									? 'border-rose-500'
									: ''}"
							/>
							{#if !setupPwMatch}
								<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
									<AlertCircle class="h-3 w-3" /> Passwords do not match.
								</span>
							{/if}
						</label>

						<label class="th-muted-box flex cursor-pointer items-center gap-2.5 rounded-2xl border p-3 text-xs font-semibold">
							<input type="checkbox" bind:checked={startWaPairing} class="h-4 w-4 accent-[#0F1F1C]" />
							<span>Immediately generate my 8-digit WhatsApp Pairing Code</span>
						</label>

						{#if authError}
							<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
								{authError}
							</div>
						{/if}

						<button
							type="submit"
							disabled={authLoading}
							class="th-btn-primary w-full rounded-2xl px-4 py-3.5 text-sm font-bold shadow-sm"
						>
							{authLoading ? 'Locking Admin & Initializing WhatsApp...' : 'Complete One-Time Admin Setup'}
						</button>
					</form>
				</div>

				<div
					class="rounded-3xl p-6 sm:p-7 lg:col-span-5"
					style="background-color: var(--th-primary); color: var(--th-primary-ink);"
				>
					<h2 class="font-serif text-xl font-bold" style="color: var(--th-accent);">
						One-Time Registration Security
					</h2>
					<ol class="mt-4 space-y-3 text-xs leading-relaxed opacity-90">
						<li>
							<strong>Single Admin Lock:</strong> Once created, new admin
							registrations are permanently blocked in SQLite. Only this owner account can access
							`/admin`.
						</li>
						<li>
							<strong>Strict Validation:</strong> Mobile numbers must be valid
							10-digit numbers (starting 6–9) and passwords require uppercase, lowercase, and numbers.
						</li>
						<li>
							<strong>Instant WhatsApp Link:</strong> Next screen gives your
							8-digit pairing code (or QR) to connect WhatsApp in 30 seconds.
						</li>
					</ol>
				</div>
			</div>
		</div>
	{:else if !data.isAdmin}
		<!-- ADMIN SIGN IN / FORGOT PASSWORD OTP / VERIFIED RE-SIGNUP -->
		<div class="th-card mx-auto max-w-md rounded-3xl border p-6 shadow-sm sm:p-7">
			<div class="th-muted-box flex gap-1 rounded-2xl border p-1">
				<button
					type="button"
					onclick={() => {
						adminAuthTab = 'login';
						authError = '';
					}}
					class="flex-1 rounded-xl py-2 text-xs font-bold transition {adminAuthTab === 'login'
						? 'th-btn-primary shadow-xs'
						: 'opacity-70'}"
				>
					Sign In
				</button>
				<button
					type="button"
					onclick={() => {
						adminAuthTab = 'forgot';
						authError = '';
					}}
					class="flex-1 rounded-xl py-2 text-xs font-bold transition {adminAuthTab === 'forgot'
						? 'th-btn-primary shadow-xs'
						: 'opacity-70'}"
				>
					Forgot Password
				</button>
				<button
					type="button"
					onclick={() => {
						adminAuthTab = 'resignup';
						authError = '';
					}}
					class="flex-1 rounded-xl py-2 text-xs font-bold transition {adminAuthTab === 'resignup'
						? 'th-btn-primary shadow-xs'
						: 'opacity-70'}"
				>
					Re-Signup
				</button>
			</div>

			{#if adminAuthTab === 'login'}
				<div class="th-muted-box mt-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold">
					<Lock class="h-3.5 w-3.5" style="color: var(--th-accent);" />
					<span>STUDY HALL BOOKING · ADMIN PORTAL</span>
				</div>
				<h1 class="mt-3 font-serif text-2xl font-bold">Admin Console Sign In</h1>
				<p class="mt-1 text-xs" style="color: var(--th-muted);">
					Sign in with the registered Admin mobile number and password.
				</p>

				<form onsubmit={handleAdminLogin} class="mt-5 space-y-4">
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Admin Phone Number</span>
						<input
							type="tel"
							required
							bind:value={loginPhone}
							placeholder="10-digit registered mobile"
							class="th-input w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm {!loginPhoneCheck.ok
								? 'border-rose-500'
								: ''}"
						/>
						{#if !loginPhoneCheck.ok}
							<span class="mt-1 flex items-center gap-1 text-[11px] text-rose-600">
								<AlertCircle class="h-3 w-3" /> {loginPhoneCheck.error}
							</span>
						{/if}
					</label>
					<label class="block">
						<span class="mb-1 block text-xs font-bold">Password</span>
						<input
							type="password"
							required
							bind:value={loginPassword}
							class="th-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
						/>
					</label>
					{#if authError}
						<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
							{authError}
						</div>
					{/if}
					<button
						type="submit"
						disabled={authLoading}
						class="th-btn-primary w-full rounded-2xl px-4 py-3.5 text-sm font-bold"
					>
						{authLoading ? 'Signing in...' : 'Open Admin Console'}
					</button>
					<div class="text-center">
						<button
							type="button"
							onclick={() => (adminAuthTab = 'forgot')}
							class="text-xs font-semibold underline"
							style="color: var(--th-accent);"
						>
							Forgot Admin Password? Reset via WhatsApp &amp; SMS OTP
						</button>
					</div>
				</form>
			{:else if adminAuthTab === 'forgot'}
				<AdminPasswordReset onBack={() => (adminAuthTab = 'login')} />
			{:else}
				<h1 class="mt-4 font-serif text-2xl font-bold">Re-Signup / Transfer Admin</h1>
				<p class="mt-1 text-xs" style="color: var(--th-muted);">
					Verify your current Admin phone &amp; password to re-register the Admin account with a new number or password.
				</p>

				<form onsubmit={handleResignupAdmin} class="mt-4 space-y-3">
					<input
						type="tel"
						required
						bind:value={resignupCurrentPhone}
						placeholder="Current Admin 10-digit phone"
						class="th-input w-full rounded-xl border px-3.5 py-2 font-mono text-xs"
					/>
					<input
						type="password"
						required
						bind:value={resignupCurrentPassword}
						placeholder="Current Admin password"
						class="th-input w-full rounded-xl border px-3.5 py-2 text-xs"
					/>
					<hr style="border-color: var(--th-border);" />
					<input
						type="text"
						required
						bind:value={resignupName}
						placeholder="New Admin Name"
						class="th-input w-full rounded-xl border px-3.5 py-2 text-xs"
					/>
					<input
						type="tel"
						required
						bind:value={resignupPhone}
						placeholder="New Admin 10-digit WhatsApp phone"
						class="th-input w-full rounded-xl border px-3.5 py-2 font-mono text-xs"
					/>
					<input
						type="password"
						required
						bind:value={resignupPassword}
						placeholder="New Password (8+ chars, Upper, Lower, Number)"
						class="th-input w-full rounded-xl border px-3.5 py-2 text-xs"
					/>
					<input
						type="password"
						required
						bind:value={resignupConfirm}
						placeholder="Confirm New Password"
						class="th-input w-full rounded-xl border px-3.5 py-2 text-xs"
					/>
					{#if authError}
						<div class="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700">
							{authError}
						</div>
					{/if}
					<button
						type="submit"
						disabled={authLoading}
						class="th-btn-accent w-full rounded-2xl px-4 py-3 text-sm font-bold"
					>
						{authLoading ? 'Updating Admin...' : 'Re-Signup Admin Account'}
					</button>
				</form>
			{/if}
		</div>
	{:else}
		<!-- AUTHENTICATED ADMIN CONSOLE -->
		<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<div class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--th-accent);">
					{settings.hall_name || 'Study Hall Booking'} · Command Center
				</div>
				<h1 class="font-serif text-2xl font-bold sm:text-3xl">
					Admin, Control &amp; Messaging Console
				</h1>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<span
					class="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold {waStatus.state ===
					'connected'
						? 'bg-emerald-500/15 text-emerald-700'
						: 'bg-amber-500/15 text-amber-700'}"
				>
					<span
						class="h-2 w-2 rounded-full {waStatus.state === 'connected'
							? 'bg-emerald-500'
							: 'bg-amber-500 animate-pulse'}"
					></span>
					WhatsApp: {waStatus.state === 'connected'
						? `Connected (${waStatus.connectedPhone})`
						: waStatus.state.toUpperCase()}
				</span>
				<button
					type="button"
					onclick={loadDashboard}
					class="th-card inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold hover:opacity-85"
				>
					<RefreshCw class="h-3.5 w-3.5 {loadingDashboard ? 'animate-spin' : ''}" />
					<span>Refresh</span>
				</button>
			</div>
		</div>

		{#if actionToast}
			<div transition:slide class="mb-4 rounded-2xl border border-emerald-300/60 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-700">
				{actionToast}
			</div>
		{/if}
		{#if actionError}
			<div transition:slide class="mb-4 rounded-2xl border border-rose-300/60 bg-rose-500/15 px-4 py-3 text-xs font-bold text-rose-700">
				{actionError}
			</div>
		{/if}

		<!-- Hairline KPI Ledger Strip -->
		<div
			class="th-card mb-6 grid grid-cols-2 divide-x divide-y overflow-hidden border lg:grid-cols-6 lg:divide-y-0"
			style="border-color: var(--th-border);"
		>
			<div class="px-5 py-4" style="border-color: var(--th-border);">
				<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Occupied</div>
				<div class="mt-1 font-mono text-2xl font-bold">
					{stats.occupiedToday}<span class="text-xs font-normal opacity-45">/{stats.totalSeats}</span>
				</div>
				<div class="mt-2 h-1 overflow-hidden rounded-full bg-black/10">
					<div class="h-full rounded-full transition-all duration-700" style="width: {occupancyPct}%; background-color: var(--th-accent);"></div>
				</div>
			</div>
			<div class="px-5 py-4" style="border-color: var(--th-border);">
				<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Open Desks</div>
				<div class="mt-1 font-mono text-2xl font-bold text-emerald-600">{stats.availableToday}</div>
			</div>
			<div class="px-5 py-4" style="border-color: var(--th-border);">
				<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Revenue</div>
				<div class="mt-1 font-mono text-2xl font-bold">₹{stats.totalRevenueInr}</div>
			</div>
			<button
				type="button"
				onclick={() => {
					activeTab = 'bookings';
					duesFilter = 'pending';
				}}
				class="px-5 py-4 text-left transition hover:opacity-80"
				style="border-color: var(--th-border);"
			>
				<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Pending Dues</div>
				<div class="mt-1 font-mono text-2xl font-bold text-rose-600">₹{stats.pendingDuesInr}</div>
				<div class="text-[10px] font-semibold" style="color: var(--th-muted);">{stats.pendingDuesCount} unpaid</div>
			</button>
			<button
				type="button"
				onclick={() => (activeTab = 'members')}
				class="px-5 py-4 text-left transition hover:opacity-80"
				style="border-color: var(--th-border);"
			>
				<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Members</div>
				<div class="mt-1 font-mono text-2xl font-bold">{stats.totalMembersCount}</div>
			</button>
			<button
				type="button"
				onclick={() => (activeTab = 'alerts')}
				class="col-span-2 px-5 py-4 text-left transition hover:opacity-80 lg:col-span-1"
				style="border-color: var(--th-border);"
			>
				<div class="font-mono text-[10px] font-bold tracking-wider uppercase" style="color: var(--th-muted);">Expiring</div>
				<div class="mt-1 font-mono text-2xl font-bold" style="color: var(--th-accent);">
					{stats.expiringSoonCount}
				</div>
			</button>
		</div>

		<!-- Split Sidebar Rail + Open Workspace -->
		<div class="flex flex-col gap-6 lg:flex-row lg:items-start">
			<aside class="w-full lg:w-56 lg:shrink-0 lg:sticky lg:top-20">
				<div class="flex flex-wrap gap-1.5 pb-1 lg:flex-col lg:gap-1 lg:pb-0">
					<div class="hidden px-3 pb-1 font-mono text-[10px] font-bold tracking-[0.16em] uppercase lg:block" style="color: var(--th-muted);">
						Operations
					</div>
					<button type="button" onclick={() => (activeTab = 'invites')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'invites' ? 'th-rail-item-active' : ''}">
						<Link2 class="h-4 w-4 shrink-0" />
						<span>Invites &amp; URLs</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'bookings')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'bookings' ? 'th-rail-item-active' : ''}">
						<ScanBarcode class="h-4 w-4 shrink-0" />
						<span>Check-In</span>
						<span class="ml-auto font-mono text-[10px] opacity-65">{bookings.length}</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'members')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'members' ? 'th-rail-item-active' : ''}">
						<Users class="h-4 w-4 shrink-0" />
						<span>Members</span>
						<span class="ml-auto font-mono text-[10px] opacity-65">{stats.totalMembersCount}</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'logbook')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'logbook' ? 'th-rail-item-active' : ''}">
						<BookOpenCheck class="h-4 w-4 shrink-0" />
						<span>Logbook</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'broadcast')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'broadcast' ? 'th-rail-item-active' : ''}">
						<Megaphone class="h-4 w-4 shrink-0" />
						<span>Broadcast &amp; Waitlist</span>
						<span class="ml-auto font-mono text-[10px] opacity-65">{stats.waitlistCount}</span>
					</button>

					<div class="hidden px-3 pt-4 pb-1 font-mono text-[10px] font-bold tracking-[0.16em] uppercase lg:block" style="color: var(--th-muted);">
						System
					</div>
					<button type="button" onclick={() => (activeTab = 'wiring')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'wiring' ? 'th-rail-item-active' : ''}">
						<MessageSquare class="h-4 w-4 shrink-0" />
						<span>WhatsApp &amp; SMS</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'rates')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'rates' ? 'th-rail-item-active' : ''}">
						<IndianRupee class="h-4 w-4 shrink-0" />
						<span>Rates</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'website')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'website' ? 'th-rail-item-active' : ''}">
						<Palette class="h-4 w-4 shrink-0" />
						<span>Site &amp; Theme</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'alerts')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'alerts' ? 'th-rail-item-active' : ''}">
						<BellRing class="h-4 w-4 shrink-0" />
						<span>Expiry Alerts</span>
						<span class="ml-auto font-mono text-[10px] opacity-65">{stats.expiringSoonCount}</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'logs')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'logs' ? 'th-rail-item-active' : ''}">
						<Send class="h-4 w-4 shrink-0" />
						<span>Outbox</span>
						<span class="ml-auto font-mono text-[10px] opacity-65">{logs.length}</span>
					</button>
					<button type="button" onclick={() => (activeTab = 'system')} class="th-rail-item shrink-0 whitespace-nowrap {activeTab === 'system' ? 'th-rail-item-active' : ''}">
						<Database class="h-4 w-4 shrink-0" />
						<span>Backups &amp; Audit</span>
					</button>
				</div>
			</aside>

			<div class="min-w-0 flex-1">

		{#if activeTab === 'invites'}
			<InvitesPanel {shifts} onCreated={loadDashboard} />
		{:else if activeTab === 'wiring'}
			<div class="grid gap-6 lg:grid-cols-12" in:fly={{ y: 8, duration: 220 }}>
				<div class="space-y-6 lg:col-span-6">
					<div class="th-card rounded-3xl border p-6 shadow-2xs">
						<div class="flex items-start justify-between gap-3">
							<div>
								<span class="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 uppercase">
									Recommended · Free Direct Link
								</span>
								<h2 class="mt-2 font-serif text-xl font-bold">
									Link WhatsApp Simply by Phone Number
								</h2>
							</div>
							<PhoneCall class="h-6 w-6" style="color: var(--th-accent);" />
						</div>

						<p class="mt-2 text-xs leading-relaxed" style="color: var(--th-muted);">
							Enter your 10-digit WhatsApp phone number below and click <strong>Get 8-Digit Pairing Code</strong>
							(or scan the QR code). Once linked, every booking automatically sends a Barcode Pass PNG!
						</p>

						<div class="mt-4 space-y-3">
							<label class="block">
								<span class="mb-1 block text-xs font-bold">Study Hall WhatsApp Phone Number</span>
								<div class="flex flex-col gap-2 sm:flex-row">
									<input
										type="tel"
										bind:value={waPairPhone}
										placeholder="10-digit number e.g. 9848012345"
										class="th-input flex-1 rounded-xl border px-3.5 py-2.5 font-mono text-sm"
									/>
									<button
										type="button"
										disabled={saving}
										onclick={requestPairingCode}
										class="th-btn-primary rounded-xl px-4 py-2.5 text-xs font-bold"
									>
										Get 8-Digit Pairing Code
									</button>
								</div>
							</label>

							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									disabled={saving}
									onclick={requestQrCode}
									class="th-muted-box inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold hover:opacity-85"
								>
									<QrCode class="h-4 w-4" style="color: var(--th-accent);" />
									<span>Link via QR Code Instead</span>
								</button>
								{#if waStatus.state === 'connected' || waStatus.state === 'pairing' || waStatus.state === 'qr'}
									<button
										type="button"
										disabled={saving}
										onclick={disconnectWa}
										class="inline-flex items-center gap-1.5 rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-700"
									>
										<Unlink class="h-4 w-4" />
										<span>Unlink Device</span>
									</button>
								{/if}
							</div>
						</div>

						{#if waStatus.state === 'connected'}
							<div class="mt-5 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 p-4">
								<div class="flex items-center gap-2 text-sm font-bold text-emerald-700">
									<CheckCircle2 class="h-5 w-5" />
									<span>WhatsApp Live &amp; Ready!</span>
								</div>
								<p class="mt-1 text-xs text-emerald-700">
									Connected device: <span class="font-mono font-bold">+{waStatus.connectedPhone}</span>
									({waStatus.connectedName}).
								</p>
							</div>
						{:else if waStatus.pairingCode}
							<div class="th-muted-box mt-5 rounded-2xl border-2 p-5 text-center" style="border-color: var(--th-accent);">
								<div class="text-xs font-bold tracking-wider uppercase" style="color: var(--th-accent);">
									Your WhatsApp Pairing Code
								</div>
								<div class="mt-2 font-mono text-3xl font-bold tracking-widest">
									{waStatus.pairingCode}
								</div>
								<ol class="mt-4 space-y-1 text-left text-xs" style="color: var(--th-muted);">
									<li>1. Open <strong>WhatsApp</strong> on your phone.</li>
									<li>2. Tap <strong>Linked Devices → Link a Device</strong>.</li>
									<li>3. Tap <strong>"Link with phone number instead"</strong> at the bottom.</li>
									<li>4. Type <strong class="font-mono">{waStatus.pairingCode}</strong>.</li>
								</ol>
							</div>
						{:else if waStatus.qrDataUrl}
							<div class="th-muted-box mt-5 rounded-2xl border p-5 text-center">
								<img
									src={waStatus.qrDataUrl}
									alt="WhatsApp Link QR Code"
									class="mx-auto h-52 w-52 rounded-2xl border border-stone-200 bg-white p-2"
								/>
								<p class="mt-3 text-xs font-semibold">
									Scan with WhatsApp → Linked Devices → Link a Device
								</p>
							</div>
						{/if}

						{#if waStatus.lastError}
							<div class="mt-3 rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs text-amber-700">
								Status note: {waStatus.lastError}
							</div>
						{/if}
					</div>

					<div class="th-card rounded-3xl border p-6 shadow-2xs">
						<h3 class="font-serif text-lg font-bold">Send Test Barcode Pass &amp; SMS</h3>
						<p class="mt-1 text-xs" style="color: var(--th-muted);">
							Verify your WhatsApp &amp; SMS setup in 5 seconds by sending a sample Desk Pass.
						</p>
						<div class="mt-3 flex flex-col gap-2 sm:flex-row">
							<input
								type="tel"
								bind:value={testPhone}
								placeholder="10-digit test number"
								class="th-input flex-1 rounded-xl border px-3.5 py-2 font-mono text-sm"
							/>
							<button
								type="button"
								disabled={saving}
								onclick={sendTestAlert}
								class="th-btn-accent inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
							>
								<Send class="h-4 w-4" />
								<span>Send Test Pass</span>
							</button>
						</div>
					</div>
				</div>

				<div class="space-y-6 lg:col-span-6">
					<div class="th-card rounded-3xl border p-6 shadow-2xs">
						<div class="flex items-center gap-2">
							<Settings class="h-5 w-5" style="color: var(--th-accent);" />
							<h2 class="font-serif text-xl font-bold">SMS Alert &amp; Cloud API Settings</h2>
						</div>

						<div class="mt-4 space-y-4">
							<div class="grid gap-3 sm:grid-cols-2">
								<label class="block">
									<span class="mb-1 block text-xs font-bold">Admin Alert Phone</span>
									<input
										type="tel"
										bind:value={settings.admin_phone}
										placeholder="919848012345"
										class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs"
									/>
								</label>
								<label class="block">
									<span class="mb-1 block text-xs font-bold">Default Country Code</span>
									<input
										type="text"
										bind:value={settings.default_country_code}
										placeholder="91"
										class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs"
									/>
								</label>
							</div>

							<div class="grid gap-2 sm:grid-cols-2">
								<label class="th-muted-box flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs font-semibold">
									<input
										type="checkbox"
										checked={settings.send_admin_copy === 'true'}
										onchange={(e) =>
											(settings.send_admin_copy = e.currentTarget.checked ? 'true' : 'false')}
										class="h-4 w-4 accent-[#0F1F1C]"
									/>
									<span>Alert Admin on every new booking</span>
								</label>
								<label class="th-muted-box flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs font-semibold">
									<input
										type="checkbox"
										checked={settings.auto_send_on_signup === 'true'}
										onchange={(e) =>
											(settings.auto_send_on_signup = e.currentTarget.checked ? 'true' : 'false')}
										class="h-4 w-4 accent-[#0F1F1C]"
									/>
									<span>Send welcome alert on user signup</span>
								</label>
							</div>

							<label class="block">
								<span class="mb-1 block text-xs font-bold">WhatsApp Delivery Method</span>
								<select
									bind:value={settings.whatsapp_provider}
									class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold"
								>
									<option value="baileys">Direct Linked WhatsApp (Phone Pairing / QR)</option>
									<option value="cloud_api">Meta WhatsApp Cloud API</option>
									<option value="twilio">Twilio WhatsApp API</option>
									<option value="demo">Outbox Simulation Only</option>
								</select>
							</label>

							{#if settings.whatsapp_provider === 'cloud_api'}
								<div class="th-muted-box grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
									<input
										type="text"
										bind:value={settings.whatsapp_cloud_phone_id}
										placeholder="Meta Phone Number ID"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="password"
										bind:value={settings.whatsapp_cloud_token}
										placeholder="Meta Permanent Token"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{/if}

							<label class="block">
								<span class="mb-1 block text-xs font-bold">
									<Smartphone class="mr-1 inline h-3.5 w-3.5" style="color: var(--th-accent);" />
									SMS Alert Gateway
								</span>
								<select
									bind:value={settings.sms_provider}
									class="th-input w-full rounded-xl border px-3 py-2 text-xs font-semibold"
								>
									<option value="demo">Outbox Simulation Mode (Free · Logs all SMS)</option>
									<option value="fast2sms">Fast2SMS (India — Paste API Key)</option>
									<option value="twilio">Twilio SMS</option>
									<option value="msg91">MSG91 Flow API</option>
									<option value="webhook">Custom HTTP SMS Webhook</option>
								</select>
							</label>

							{#if settings.sms_provider === 'fast2sms'}
								<input
									type="password"
									bind:value={settings.fast2sms_api_key}
									placeholder="Paste Fast2SMS Authorization API Key"
									class="th-input w-full rounded-xl border px-3 py-2 font-mono text-xs"
								/>
							{:else if settings.sms_provider === 'twilio' || settings.whatsapp_provider === 'twilio'}
								<div class="th-muted-box grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
									<input
										type="text"
										bind:value={settings.twilio_sid}
										placeholder="Twilio Account SID"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="password"
										bind:value={settings.twilio_token}
										placeholder="Twilio Auth Token"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="text"
										bind:value={settings.twilio_sms_from}
										placeholder="SMS From (+1...)"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="text"
										bind:value={settings.twilio_whatsapp_from}
										placeholder="whatsapp:+14155238886"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{:else if settings.sms_provider === 'msg91'}
								<div class="th-muted-box grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
									<input
										type="password"
										bind:value={settings.msg91_auth_key}
										placeholder="MSG91 Auth Key"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="text"
										bind:value={settings.msg91_template_id}
										placeholder="MSG91 Flow Template ID"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{:else if settings.sms_provider === 'webhook'}
								<div class="th-muted-box grid gap-2 rounded-xl border p-3">
									<input
										type="url"
										bind:value={settings.sms_webhook_url}
										placeholder="https://your-sms-gateway.example/send"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
									<input
										type="password"
										bind:value={settings.sms_webhook_secret}
										placeholder="Optional x-webhook-secret header"
										class="th-input rounded-lg border px-2.5 py-1.5 font-mono text-xs"
									/>
								</div>
							{/if}

							<button
								type="button"
								disabled={saving}
								onclick={saveAllSettings}
								class="th-btn-primary w-full rounded-2xl px-4 py-3 text-sm font-bold"
							>
								{saving ? 'Saving...' : 'Save Messaging Settings'}
							</button>
						</div>
					</div>

					<LocalAiGuide role="admin" />
				</div>
			</div>
		{:else if activeTab === 'bookings'}
			<div class="space-y-5" in:fly={{ y: 8, duration: 220 }}>
				<div class="th-card space-y-4 rounded-3xl border p-4 sm:p-5">
					<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
						<form
							onsubmit={(e) => {
								e.preventDefault();
								handleCheckin();
							}}
							class="flex flex-1 flex-wrap gap-2"
						>
							<input
								type="text"
								bind:value={scanCode}
								placeholder="Scan USB barcode / paste QR JSON / type SSH-2612-1010 & hit Enter..."
								class="th-input min-w-[220px] flex-1 rounded-xl border px-3.5 py-2.5 font-mono text-xs"
							/>
							<button
								type="submit"
								disabled={checkingIn}
								class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
							>
								{checkingIn ? 'Checking In...' : 'Check In'}
							</button>
						</form>

						<div class="flex flex-wrap gap-2">
							<div class="th-muted-box inline-flex rounded-xl border p-0.5">
								<button
									type="button"
									onclick={() => (duesFilter = 'all')}
									class="rounded-lg px-3 py-1.5 text-xs font-bold transition {duesFilter === 'all'
										? 'th-btn-primary shadow-xs'
										: 'opacity-70'}"
								>
									All
								</button>
								<button
									type="button"
									onclick={() => (duesFilter = 'pending')}
									class="rounded-lg px-3 py-1.5 text-xs font-bold transition {duesFilter === 'pending'
										? 'th-btn-primary shadow-xs'
										: 'opacity-70'}"
								>
									Pending Dues
								</button>
							</div>
							<input
								type="search"
								bind:value={searchBooking}
								placeholder="Filter name, phone, seat..."
								class="th-input rounded-xl border px-3 py-2 text-xs"
							/>
							<button
								type="button"
								onclick={clearDemoBookings}
								class="th-muted-box inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold"
							>
								<Trash2 class="h-3.5 w-3.5" />
								<span>Clear Samples</span>
							</button>
						</div>
					</div>

					<CameraScanner oncode={handleCheckin} busy={checkingIn} />
				</div>

				<div class="th-card overflow-x-auto rounded-3xl border">
					<table class="w-full text-left text-xs">
						<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
							<tr>
								<th class="px-4 py-3">Pass ID</th>
								<th class="px-4 py-3">Desk</th>
								<th class="px-4 py-3">Member</th>
								<th class="px-4 py-3">Shift / Dates</th>
								<th class="px-4 py-3">Payment</th>
								<th class="px-4 py-3">Alerts</th>
								<th class="px-4 py-3">Status</th>
								<th class="px-4 py-3 text-right">Actions</th>
							</tr>
						</thead>
						<tbody class="divide-y" style="border-color: var(--th-border);">
							{#each filteredBookings as b}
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
									<td class="px-4 py-3">
										<div class="font-semibold uppercase">{b.shift} · ₹{b.amount_inr}</div>
										<div class="font-mono text-[11px]" style="color: var(--th-muted);">
											{b.start_date} → {b.end_date}
										</div>
									</td>
									<td class="px-4 py-3">
										<span
											class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {b.payment_status === 'paid'
												? 'bg-emerald-500/15 text-emerald-700'
												: b.payment_status === 'partial'
													? 'bg-amber-500/15 text-amber-700'
													: 'bg-rose-500/15 text-rose-700'}"
										>
											{b.payment_status || 'pending'}
										</span>
										<div class="mt-0.5 text-[10px] font-bold uppercase" style="color: var(--th-muted);">
											{(b.payment_mode || '—').toUpperCase()}
										</div>
										{#if b.receipt_no}
											<div class="font-mono text-[10px]" style="color: var(--th-muted);">#{b.receipt_no}</div>
										{/if}
										<div class="mt-1 flex gap-1">
											<button
												type="button"
												disabled={savingPayment}
												onclick={() =>
													updatePayment(
														b.booking_code,
														b.payment_status === 'paid' ? 'pending' : 'paid',
														b.payment_mode || 'cash',
														b.receipt_no || ''
													)}
												class="th-muted-box rounded-lg border px-2 py-0.5 text-[10px] font-bold disabled:opacity-50"
											>
												{b.payment_status === 'paid' ? 'Mark Pending' : 'Mark Paid'}
											</button>
											<button
												type="button"
												onclick={() => openPaymentEdit(b)}
												class="th-muted-box rounded-lg border px-2 py-0.5 text-[10px] font-bold"
											>
												Edit
											</button>
										</div>
									</td>
									<td class="px-4 py-3">
										<div class="text-[11px]">WA: <strong>{b.whatsapp_status}</strong></div>
										<div class="text-[11px]" style="color: var(--th-muted);">SMS: <strong>{b.sms_status}</strong></div>
									</td>
									<td class="px-4 py-3">
										<span
											class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase {b.status ===
											'checked_in'
												? 'bg-emerald-500/15 text-emerald-700'
												: b.status === 'cancelled'
													? 'bg-rose-500/15 text-rose-700'
													: 'bg-amber-500/15 text-amber-700'}"
										>
											{b.status.replace('_', ' ')}
										</span>
									</td>
									<td class="px-4 py-3 text-right">
										<div class="inline-flex flex-wrap justify-end gap-1.5">
											{#if b.status === 'confirmed'}
												<button
													type="button"
													disabled={checkingIn}
													onclick={() => handleCheckin(b.booking_code)}
													class="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
												>
													Check In
												</button>
											{/if}
											<button
												type="button"
												onclick={() => resendPass(b.booking_code)}
												class="th-muted-box rounded-lg border px-2.5 py-1 text-[11px] font-bold"
											>
												Resend WA+SMS
											</button>
											{#if b.status !== 'cancelled'}
												<button
													type="button"
													onclick={() => openTransfer(b)}
													class="th-muted-box rounded-lg border px-2.5 py-1 text-[11px] font-bold"
												>
													Transfer
												</button>
												<button
													type="button"
													onclick={() => openRenew(b)}
													class="th-muted-box rounded-lg border px-2.5 py-1 text-[11px] font-bold"
												>
													Renew
												</button>
												<button
													type="button"
													disabled={cancellingCode === b.booking_code}
													onclick={() => cancelBooking(b.booking_code)}
													class="rounded-lg border px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50 {confirmingCancelCode ===
													b.booking_code
														? 'border-rose-600 bg-rose-600 text-white'
														: 'border-rose-300/60 bg-rose-500/10 text-rose-700'}"
												>
													{cancellingCode === b.booking_code
														? 'Cancelling...'
														: confirmingCancelCode === b.booking_code
															? 'Confirm cancel?'
															: 'Cancel'}
												</button>
											{/if}
										</div>
									</td>
								</tr>
								{#if paymentEditCode === b.booking_code}
									<tr class="th-muted-box">
										<td colspan="8" class="px-4 py-3">
											<div class="flex flex-wrap items-center gap-2">
												<span class="text-[11px] font-bold">Payment · {b.booking_code}</span>
												<select
													bind:value={payEditStatus}
													class="th-input rounded-lg border px-2 py-1 text-xs font-semibold"
												>
													<option value="paid">Paid</option>
													<option value="pending">Pending</option>
													<option value="partial">Partial</option>
												</select>
												<select
													bind:value={payEditMode}
													class="th-input rounded-lg border px-2 py-1 text-xs font-semibold"
												>
													<option value="cash">Cash</option>
													<option value="upi">UPI</option>
													<option value="online">Online</option>
													<option value="other">Other</option>
												</select>
												<input
													type="text"
													maxlength={60}
													bind:value={payEditReceipt}
													placeholder="Receipt No (optional)"
													class="th-input rounded-lg border px-2 py-1 font-mono text-xs"
												/>
												<button
													type="button"
													disabled={savingPayment}
													onclick={() =>
														updatePayment(b.booking_code, payEditStatus, payEditMode, payEditReceipt.trim())}
													class="th-btn-primary rounded-lg px-3 py-1 text-[11px] font-bold disabled:opacity-50"
												>
													{savingPayment ? 'Saving...' : 'Save'}
												</button>
												<button
													type="button"
													onclick={() => (paymentEditCode = null)}
													class="th-muted-box rounded-lg border px-3 py-1 text-[11px] font-bold"
												>
													Cancel
												</button>
											</div>
										</td>
									</tr>
								{/if}
							{/each}
						</tbody>
					</table>
				</div>

				{#if transferCode}
					<div transition:slide class="th-card rounded-2xl border p-4">
						<div class="flex flex-wrap items-center gap-2">
							<span class="text-xs font-bold">
								Transfer {transferCode}
								{#if transferBooking}<span class="font-mono" style="color: var(--th-muted);">(Desk {transferBooking.seat_id})</span>{/if}
								to:
							</span>
							<select
								bind:value={transferSeatId}
								class="th-input rounded-xl border px-3 py-2 font-mono text-xs font-bold"
							>
								{#each transferSeatOptions as s}
									<option value={s.id}>{s.id} · {s.zoneLabel}</option>
								{/each}
							</select>
							<button
								type="button"
								disabled={transferring || !transferSeatId}
								onclick={confirmTransfer}
								class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
							>
								{transferring ? 'Transferring...' : 'Confirm Transfer'}
							</button>
							<button
								type="button"
								onclick={() => (transferCode = null)}
								class="th-muted-box rounded-xl border px-3 py-2 text-xs font-bold"
							>
								Cancel
							</button>
						</div>
					</div>
				{/if}

				{#if renewCode}
					<div transition:slide class="th-card rounded-2xl border p-4">
						<div class="flex flex-wrap items-center gap-2">
							<span class="text-xs font-bold">Renew {renewCode} for:</span>
							<select
								bind:value={renewPlan}
								class="th-input rounded-xl border px-3 py-2 text-xs font-semibold"
							>
								<option value="daily">Daily (1 day)</option>
								<option value="weekly">Weekly (7 days)</option>
								<option value="monthly">Monthly (30 days)</option>
							</select>
							<button
								type="button"
								disabled={renewing}
								onclick={confirmRenew}
								class="th-btn-primary rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
							>
								{renewing ? 'Renewing...' : 'Confirm Renew (Paid · Cash)'}
							</button>
							<button
								type="button"
								onclick={() => (renewCode = null)}
								class="th-muted-box rounded-xl border px-3 py-2 text-xs font-bold"
							>
								Cancel
							</button>
						</div>
					</div>
				{/if}
			</div>
		{:else if activeTab === 'members'}
			<MembersPanel onToast={showToast} onError={(m) => (actionError = m)} />
		{:else if activeTab === 'logbook'}
			<LogbookPanel />
		{:else if activeTab === 'rates'}
			<RatesPanel {shifts} {saving} onSave={saveRates} />
		{:else if activeTab === 'website'}
			<WebsitePanel bind:settings {themeProfiles} {saving} onSave={saveAllSettings} />
		{:else if activeTab === 'alerts'}
			<ExpiryPanel {expiringBookings} sending={sendingExpiry} onSendNow={sendExpiryAlertsNow} />
		{:else if activeTab === 'broadcast'}
			<OpsPanel mode="broadcast" onToast={showToast} onError={(m) => (actionError = m)} onRefresh={loadDashboard} />
		{:else if activeTab === 'system'}
			<OpsPanel mode="system" onToast={showToast} onError={(m) => (actionError = m)} />
		{:else}
			<div class="th-card overflow-x-auto rounded-3xl border" in:fly={{ y: 8, duration: 220 }}>
				<table class="w-full text-left text-xs">
					<thead class="th-muted-box border-b text-[11px] font-bold uppercase" style="color: var(--th-muted);">
						<tr>
							<th class="px-4 py-3">Time</th>
							<th class="px-4 py-3">Channel</th>
							<th class="px-4 py-3">Recipient</th>
							<th class="px-4 py-3">Summary</th>
							<th class="px-4 py-3">Status &amp; Provider Detail</th>
						</tr>
					</thead>
					<tbody class="divide-y" style="border-color: var(--th-border);">
						{#each logs as log}
							<tr>
								<td class="px-4 py-2.5 font-mono text-[11px]" style="color: var(--th-muted);">{log.created_at}</td>
								<td class="px-4 py-2.5 font-bold uppercase">
									<span
										class="rounded px-2 py-0.5 text-[10px] {log.channel === 'whatsapp'
											? 'bg-emerald-500/15 text-emerald-700'
											: 'bg-orange-500/15 text-orange-700'}"
									>
										{log.channel}
									</span>
								</td>
								<td class="px-4 py-2.5 font-mono text-[11px]">{log.recipient}</td>
								<td class="px-4 py-2.5">{log.summary}</td>
								<td class="px-4 py-2.5">
									<span
										class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase {log.status ===
										'sent'
											? 'bg-emerald-500/15 text-emerald-700'
											: log.status === 'failed'
												? 'bg-rose-500/15 text-rose-700'
												: 'bg-amber-500/15 text-amber-700'}"
									>
										{log.status} ({log.provider})
									</span>
									<div class="mt-0.5 text-[11px]" style="color: var(--th-muted);">{log.detail}</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
			</div>
		</div>
	{/if}
</div>
