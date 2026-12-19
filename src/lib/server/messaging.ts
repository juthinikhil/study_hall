import fs from 'node:fs';
import path from 'node:path';
import makeWASocket, {
	DisconnectReason,
	fetchLatestBaileysVersion,
	useMultiFileAuthState,
	type WASocket
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { formatDisplayPhone, normalizePhone, resolveShifts } from '#lib/data/floorplan';
import { generatePassPng, type PassBookingData } from '#lib/server/barcode';
import { db, getSettingsMap, logMessage } from '#lib/server/db';

const WA_AUTH_DIR = path.resolve(process.cwd(), 'data', 'whatsapp-auth');

export type WaConnectionState = 'disconnected' | 'connecting' | 'qr' | 'pairing' | 'connected';

export interface WaStatusSnapshot {
	state: WaConnectionState;
	qrDataUrl: string | null;
	pairingCode: string | null;
	connectedPhone: string | null;
	connectedName: string | null;
	lastError: string | null;
}

function createSilentLogger(): any {
	const noop = () => {};
	const logger: any = {
		level: 'silent',
		trace: noop,
		debug: noop,
		info: noop,
		warn: noop,
		error: noop,
		fatal: noop,
		child: () => logger
	};
	return logger;
}

let sock: WASocket | null = null;
let waState: WaConnectionState = 'disconnected';
let currentQrDataUrl: string | null = null;
let currentPairingCode: string | null = null;
let connectedPhone: string | null = null;
let connectedName: string | null = null;
let lastError: string | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let connectingPromise: Promise<WaStatusSnapshot> | null = null;
let sessionGeneration = 0;

export function getWhatsAppStatus(): WaStatusSnapshot {
	return {
		state: waState,
		qrDataUrl: currentQrDataUrl,
		pairingCode: currentPairingCode,
		connectedPhone,
		connectedName,
		lastError
	};
}

function ensureAuthDir() {
	if (!fs.existsSync(WA_AUTH_DIR)) {
		fs.mkdirSync(WA_AUTH_DIR, { recursive: true });
	}
}

function clearAuthDir() {
	try {
		if (fs.existsSync(WA_AUTH_DIR)) {
			fs.rmSync(WA_AUTH_DIR, { recursive: true, force: true });
		}
		// Recreate immediately: Baileys may still have in-flight key writes,
		// and its internal writeData has no ENOENT guard (uncaught crash).
		fs.mkdirSync(WA_AUTH_DIR, { recursive: true });
	} catch (e) {
		console.error('[wa] Failed clearing auth dir:', e);
	}
}

function detachSocket(target: WASocket | null) {
	if (!target) return;
	try {
		target.ev.removeAllListeners('creds.update');
		target.ev.removeAllListeners('connection.update');
		target.end(undefined);
	} catch {
		// ignore cleanup errors
	}
}

export async function disconnectWhatsApp(clearAuth = true): Promise<WaStatusSnapshot> {
	sessionGeneration++;
	if (reconnectTimer) {
		clearTimeout(reconnectTimer);
		reconnectTimer = null;
	}
	const oldSock = sock;
	sock = null;
	if (oldSock) {
		try {
			oldSock.ev.removeAllListeners('creds.update');
			oldSock.ev.removeAllListeners('connection.update');
			if (clearAuth) {
				await oldSock.logout().catch(() => {});
			}
			oldSock.end(undefined);
		} catch {
			// ignore close errors
		}
	}
	waState = 'disconnected';
	currentQrDataUrl = null;
	currentPairingCode = null;
	connectedPhone = null;
	connectedName = null;
	lastError = null;
	if (clearAuth) {
		clearAuthDir();
	}
	return getWhatsAppStatus();
}

export async function connectWhatsApp(options?: {
	phoneForPairing?: string;
	resetSession?: boolean;
}): Promise<WaStatusSnapshot> {
	if (options?.resetSession) {
		await disconnectWhatsApp(true);
	}
	if (waState === 'connected' && sock && !options?.phoneForPairing && !options?.resetSession) {
		return getWhatsAppStatus();
	}
	if (connectingPromise && !options?.phoneForPairing && !options?.resetSession) {
		return connectingPromise;
	}

	connectingPromise = (async () => {
		const gen = ++sessionGeneration;
		try {
			ensureAuthDir();
			detachSocket(sock);
			sock = null;

			waState = 'connecting';
			lastError = null;
			currentQrDataUrl = null;
			currentPairingCode = null;

			const { state, saveCreds } = await useMultiFileAuthState(WA_AUTH_DIR);
			const { version } = await fetchLatestBaileysVersion().catch(() => ({
				version: [2, 3000, 1020608414] as [number, number, number]
			}));

			if (gen !== sessionGeneration) return getWhatsAppStatus();

			const socket = makeWASocket({
				version,
				auth: state,
				logger: createSilentLogger(),
				printQRInTerminal: false,
				browser: ['Ubuntu', 'Chrome', '128.0.0'],
				connectTimeoutMs: 20_000,
				qrTimeout: 45_000
			});
			sock = socket;

			socket.ev.on('creds.update', async () => {
				if (gen !== sessionGeneration) return;
				try {
					ensureAuthDir();
					await saveCreds();
				} catch (err: any) {
					if (err?.code !== 'ENOENT') {
						console.error('[wa] saveCreds warning:', err?.message || err);
					}
				}
			});

			socket.ev.on('connection.update', async (update) => {
				if (gen !== sessionGeneration) return;
				const { connection, lastDisconnect, qr } = update;

				if (qr && !options?.phoneForPairing) {
					try {
						currentQrDataUrl = await QRCode.toDataURL(qr, { width: 300, margin: 2 });
						waState = 'qr';
						lastError = null;
					} catch {
						// ignore qr render error
					}
				}

				if (connection === 'open') {
					waState = 'connected';
					currentQrDataUrl = null;
					currentPairingCode = null;
					lastError = null;
					const jid = socket.user?.id ?? '';
					connectedPhone = jid.split(':')[0]?.split('@')[0] ?? null;
					connectedName = socket.user?.name ?? 'Study Hall Booking';
				} else if (connection === 'close') {
					const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
					const isLoggedOut = statusCode === DisconnectReason.loggedOut;
					if (sock === socket) sock = null;
					connectedPhone = null;
					connectedName = null;

					if (isLoggedOut) {
						waState = 'disconnected';
						currentQrDataUrl = null;
						currentPairingCode = null;
						lastError = 'WhatsApp session logged out from phone. Pair again to reconnect.';
						clearAuthDir();
					} else {
						waState = 'disconnected';
						lastError = `Connection closed (${statusCode ?? 'network'}). Retrying...`;
						if (!reconnectTimer && fs.existsSync(path.join(WA_AUTH_DIR, 'creds.json'))) {
							reconnectTimer = setTimeout(() => {
								reconnectTimer = null;
								if (gen === sessionGeneration && fs.existsSync(path.join(WA_AUTH_DIR, 'creds.json'))) {
									connectWhatsApp().catch(() => {});
								}
							}, 4000);
						}
					}
				}
			});

			if (options?.phoneForPairing && !state.creds.registered) {
				const settings = getSettingsMap();
				const digits = normalizePhone(
					options.phoneForPairing,
					settings.default_country_code || '91'
				);
				if (digits.length >= 10) {
					await new Promise((r) => setTimeout(r, 2200));
					if (gen === sessionGeneration && sock === socket) {
						try {
							const code = await socket.requestPairingCode(digits);
							currentPairingCode = code.match(/.{1,4}/g)?.join('-') ?? code;
							waState = 'pairing';
							lastError = null;
						} catch (err: any) {
							lastError = err?.message || 'Could not generate pairing code. Try QR scan instead.';
						}
					}
				}
			} else {
				// Wait up to 6s for QR code or open connection to arrive immediately
				for (let i = 0; i < 20; i++) {
					if (
						gen !== sessionGeneration ||
						currentQrDataUrl ||
						(waState as WaConnectionState) === 'connected' ||
						lastError
					) {
						break;
					}
					await new Promise((r) => setTimeout(r, 300));
				}
			}

			return getWhatsAppStatus();
		} catch (err: any) {
			waState = 'disconnected';
			lastError = err?.message || 'Failed starting WhatsApp client';
			return getWhatsAppStatus();
		} finally {
			connectingPromise = null;
		}
	})();

	return connectingPromise;
}

// Auto-resume existing paired WhatsApp session on server boot
if (fs.existsSync(path.join(WA_AUTH_DIR, 'creds.json'))) {
	connectWhatsApp().catch(() => {});
}

// adapter-node emits this after closing the HTTP server on SIGTERM/SIGINT.
// Without this, the Baileys WebSocket and reconnect timers keep the event
// loop alive and systemd SIGKILLs the service after TimeoutStopSec.
let shuttingDown = false;
process.on('sveltekit:shutdown', () => {
	if (shuttingDown) return;
	shuttingDown = true;
	sessionGeneration++;
	if (reconnectTimer) {
		clearTimeout(reconnectTimer);
		reconnectTimer = null;
	}
	detachSocket(sock);
	sock = null;
	try {
		db.close();
	} catch {
		// already closed
	}
	process.exit(0);
});

async function sendBaileysMessage(
	phone: string,
	text: string,
	imageBuffer?: Buffer
): Promise<{ ok: boolean; detail: string }> {
	if (!sock || waState !== 'connected') {
		return { ok: false, detail: 'Baileys WhatsApp not connected' };
	}
	const digits = normalizePhone(phone);
	const jid = `${digits}@s.whatsapp.net`;
	try {
		if (imageBuffer) {
			await sock.sendMessage(jid, {
				image: imageBuffer,
				caption: text,
				mimetype: 'image/png'
			});
		} else {
			await sock.sendMessage(jid, { text });
		}
		return { ok: true, detail: `Delivered via paired WhatsApp (${connectedPhone ?? 'device'})` };
	} catch (err: any) {
		return { ok: false, detail: err?.message || 'Baileys send error' };
	}
}

async function sendCloudApiText(
	phone: string,
	text: string,
	settings: Record<string, string>
): Promise<{ ok: boolean; detail: string }> {
	const token = settings.whatsapp_cloud_token;
	const phoneId = settings.whatsapp_cloud_phone_id;
	if (!token || !phoneId) {
		return { ok: false, detail: 'Missing Meta Cloud API token or Phone Number ID' };
	}
	try {
		const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				messaging_product: 'whatsapp',
				to: normalizePhone(phone),
				type: 'text',
				text: { body: text }
			})
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			return { ok: false, detail: JSON.stringify(data) };
		}
		return { ok: true, detail: 'Delivered via Meta WhatsApp Cloud API' };
	} catch (err: any) {
		return { ok: false, detail: err?.message || 'Cloud API network error' };
	}
}

async function sendTwilioMessage(
	to: string,
	body: string,
	channel: 'whatsapp' | 'sms',
	settings: Record<string, string>
): Promise<{ ok: boolean; detail: string }> {
	const sid = settings.twilio_sid;
	const token = settings.twilio_token;
	const from =
		channel === 'whatsapp' ? settings.twilio_whatsapp_from : settings.twilio_sms_from;
	if (!sid || !token || !from) {
		return { ok: false, detail: `Missing Twilio credentials or ${channel} sender` };
	}
	const digits = normalizePhone(to);
	const toAddr = channel === 'whatsapp' ? `whatsapp:+${digits}` : `+${digits}`;
	const auth = Buffer.from(`${sid}:${token}`).toString('base64');
	const params = new URLSearchParams({ To: toAddr, From: from, Body: body });
	try {
		const res = await fetch(
			`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
			{
				method: 'POST',
				headers: {
					Authorization: `Basic ${auth}`,
					'Content-Type': 'application/x-www-form-urlencoded'
				},
				body: params.toString()
			}
		);
		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			return { ok: false, detail: data?.message || JSON.stringify(data) };
		}
		return { ok: true, detail: `Delivered via Twilio (${data?.sid ?? 'ok'})` };
	} catch (err: any) {
		return { ok: false, detail: err?.message || 'Twilio network error' };
	}
}

export type AlertStatus = 'sent' | 'simulated' | 'failed';

export interface BookingAlertResult {
	whatsappStatus: AlertStatus;
	smsStatus: AlertStatus;
}

async function sendWhatsAppText(
	normalizedPhone: string,
	text: string,
	meta: { bookingCode?: string; summary: string }
): Promise<{ status: AlertStatus; detail: string }> {
	const settings = getSettingsMap();
	const provider = settings.whatsapp_provider || 'baileys';

	let status: AlertStatus = 'simulated';
	let detail = 'Logged in Outbox (WhatsApp not linked yet — pair in Admin for live delivery)';

	if (provider === 'baileys') {
		if (waState === 'connected') {
			const res = await sendBaileysMessage(normalizedPhone, text);
			status = res.ok ? 'sent' : 'failed';
			detail = res.detail;
		}
	} else if (provider === 'cloud_api') {
		const res = await sendCloudApiText(normalizedPhone, text, settings);
		status = res.ok ? 'sent' : 'failed';
		detail = res.detail;
	} else if (provider === 'twilio') {
		const res = await sendTwilioMessage(normalizedPhone, text, 'whatsapp', settings);
		status = res.ok ? 'sent' : 'failed';
		detail = res.detail;
	}

	logMessage({
		bookingCode: meta.bookingCode,
		channel: 'whatsapp',
		recipient: normalizedPhone,
		provider,
		status,
		summary: meta.summary,
		detail
	});

	return { status, detail };
}

export async function sendSmsAlert(
	phone: string,
	message: string,
	bookingCode = ''
): Promise<{ status: 'sent' | 'simulated' | 'failed'; detail: string }> {
	const settings = getSettingsMap();
	const provider = settings.sms_provider || 'demo';
	const normalized = normalizePhone(phone, settings.default_country_code || '91');
	const local10 = normalized.length > 10 ? normalized.slice(-10) : normalized;

	let status: 'sent' | 'simulated' | 'failed' = 'simulated';
	let detail = 'Logged in Outbox (SMS Simulation Mode)';

	if (provider === 'fast2sms') {
		if (!settings.fast2sms_api_key) {
			status = 'failed';
			detail = 'Missing Fast2SMS API key';
		} else {
			try {
				const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
					method: 'POST',
					headers: {
						authorization: settings.fast2sms_api_key,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						route: 'q',
						message,
						numbers: local10
					})
				});
				const data = await res.json().catch(() => ({}));
				status = res.ok && data?.return ? 'sent' : 'failed';
				detail = JSON.stringify(data);
			} catch (err: any) {
				status = 'failed';
				detail = err?.message || 'Fast2SMS network error';
			}
		}
	} else if (provider === 'twilio') {
		const r = await sendTwilioMessage(normalized, message, 'sms', settings);
		status = r.ok ? 'sent' : 'failed';
		detail = r.detail;
	} else if (provider === 'msg91') {
		if (!settings.msg91_auth_key || !settings.msg91_template_id) {
			status = 'failed';
			detail = 'Missing MSG91 Auth Key or Template ID';
		} else {
			try {
				const res = await fetch('https://control.msg91.com/api/v5/flow/', {
					method: 'POST',
					headers: {
						authkey: settings.msg91_auth_key,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						template_id: settings.msg91_template_id,
						recipients: [{ mobiles: normalized, message, code: bookingCode }]
					})
				});
				const data = await res.json().catch(() => ({}));
				status = res.ok ? 'sent' : 'failed';
				detail = JSON.stringify(data);
			} catch (err: any) {
				status = 'failed';
				detail = err?.message || 'MSG91 error';
			}
		}
	} else if (provider === 'webhook') {
		if (!settings.sms_webhook_url) {
			status = 'failed';
			detail = 'Missing SMS Webhook URL';
		} else {
			try {
				const res = await fetch(settings.sms_webhook_url, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						...(settings.sms_webhook_secret
							? { 'x-webhook-secret': settings.sms_webhook_secret }
							: {})
					},
					body: JSON.stringify({ to: normalized, message, bookingCode })
				});
				status = res.ok ? 'sent' : 'failed';
				detail = `Webhook HTTP ${res.status}`;
			} catch (err: any) {
				status = 'failed';
				detail = err?.message || 'Webhook error';
			}
		}
	}

	logMessage({
		bookingCode,
		channel: 'sms',
		recipient: normalized,
		provider,
		status,
		summary: message.slice(0, 140),
		detail
	});

	return { status, detail };
}

export function buildBookingCaption(booking: PassBookingData): string {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const shiftInfo = resolveShifts(settings.rates_json).find((s) => s.id === booking.shift);
	const shiftLabel = shiftInfo ? `${shiftInfo.label} (${shiftInfo.timing})` : booking.shift;
	return [
		`*${hallName.toUpperCase()} — SEAT PASS CONFIRMED*`,
		``,
		`Pass Code: *${booking.booking_code}*`,
		`Member: ${booking.member_name}`,
		`Seat: *${booking.seat_id}* (${booking.zone_label || 'Main Hall'})`,
		`Shift: ${shiftLabel}`,
		`Plan: ${booking.plan_type.toUpperCase()} · ₹${booking.amount_inr}`,
		`Validity: ${booking.start_date} to ${booking.end_date}`,
		``,
		`Show the attached barcode pass at Reception for instant check-in.`
	].join('\n');
}

export async function dispatchBookingNotifications(booking: PassBookingData): Promise<{
	whatsappStatus: 'sent' | 'simulated' | 'failed';
	smsStatus: 'sent' | 'simulated' | 'failed';
	waMeFallbackUrl: string;
}> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const waProvider = settings.whatsapp_provider || 'baileys';
	const normalizedMember = normalizePhone(
		booking.member_phone,
		settings.default_country_code || '91'
	);
	const caption = buildBookingCaption(booking);
	const smsText = `${hallName}: Seat ${booking.seat_id} confirmed for ${booking.member_name} (${booking.start_date} to ${booking.end_date}). Pass ID: ${booking.booking_code}. Show barcode on WhatsApp at reception.`;

	const passPng = await generatePassPng({ ...booking, hallName: booking.hallName || hallName });

	let whatsappStatus: 'sent' | 'simulated' | 'failed' = 'simulated';
	let waDetail = 'Logged in Outbox (WhatsApp not linked yet — click Link WhatsApp in Admin)';

	if (waProvider === 'baileys') {
		if (waState === 'connected') {
			const res = await sendBaileysMessage(normalizedMember, caption, passPng);
			whatsappStatus = res.ok ? 'sent' : 'failed';
			waDetail = res.detail;
		} else {
			whatsappStatus = 'simulated';
			waDetail = 'WhatsApp Direct Link not paired yet — pass saved & ready in Outbox';
		}
	} else if (waProvider === 'cloud_api') {
		const res = await sendCloudApiText(normalizedMember, caption, settings);
		whatsappStatus = res.ok ? 'sent' : 'failed';
		waDetail = res.detail;
	} else if (waProvider === 'twilio') {
		const res = await sendTwilioMessage(normalizedMember, caption, 'whatsapp', settings);
		whatsappStatus = res.ok ? 'sent' : 'failed';
		waDetail = res.detail;
	}

	logMessage({
		bookingCode: booking.booking_code,
		channel: 'whatsapp',
		recipient: normalizedMember,
		provider: waProvider,
		status: whatsappStatus,
		summary: `Pass ${booking.booking_code} · Seat ${booking.seat_id} (Barcode PNG attached)`,
		detail: waDetail
	});

	const adminPhone = settings.admin_phone
		? normalizePhone(settings.admin_phone, settings.default_country_code || '91')
		: '';
	if (settings.send_admin_copy === 'true' && adminPhone && adminPhone !== normalizedMember) {
		const adminAlert = `[Admin Alert] New Booking ${booking.booking_code}\nMember: ${booking.member_name} (${formatDisplayPhone(normalizedMember)})\nSeat: ${booking.seat_id} · ${booking.shift}\nAmount: ₹${booking.amount_inr} (${booking.start_date} → ${booking.end_date})`;
		if (waProvider === 'baileys' && waState === 'connected') {
			const admRes = await sendBaileysMessage(adminPhone, adminAlert);
			logMessage({
				bookingCode: booking.booking_code,
				channel: 'whatsapp',
				recipient: adminPhone,
				provider: 'baileys-admin',
				status: admRes.ok ? 'sent' : 'failed',
				summary: `Admin Alert: ${booking.seat_id} booked by ${booking.member_name}`,
				detail: admRes.detail
			});
		}
		await sendSmsAlert(adminPhone, adminAlert, booking.booking_code);
	}

	const smsRes = await sendSmsAlert(normalizedMember, smsText, booking.booking_code);

	const waMeFallbackUrl = `https://wa.me/${normalizedMember}?text=${encodeURIComponent(caption)}`;
	return {
		whatsappStatus,
		smsStatus: smsRes.status,
		waMeFallbackUrl
	};
}

async function sendAdminAlertCopy(
	adminText: string,
	booking: PassBookingData,
	normalizedMember: string,
	summary: string
): Promise<void> {
	const settings = getSettingsMap();
	const adminPhone = settings.admin_phone
		? normalizePhone(settings.admin_phone, settings.default_country_code || '91')
		: '';
	if (settings.send_admin_copy !== 'true' || !adminPhone || adminPhone === normalizedMember) {
		return;
	}
	try {
		await sendWhatsAppText(adminPhone, adminText, {
			bookingCode: booking.booking_code,
			summary
		});
		await sendSmsAlert(adminPhone, adminText, booking.booking_code);
	} catch {
		// Admin copy is best-effort; member alert statuses must not be affected.
	}
}

export async function sendCheckinAlert(
	booking: PassBookingData,
	checkedInAt: string
): Promise<BookingAlertResult> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const normalized = normalizePhone(booking.member_phone, settings.default_country_code || '91');
	const shiftInfo = resolveShifts(settings.rates_json).find((s) => s.id === booking.shift);
	const shiftLabel = shiftInfo ? `${shiftInfo.label} (${shiftInfo.timing})` : booking.shift;

	const waText = [
		`*CHECKED IN — ${hallName.toUpperCase()}*`,
		``,
		`Pass: *${booking.booking_code}*`,
		`Member: ${booking.member_name}`,
		`Desk: *${booking.seat_id}* (${booking.zone_label || 'Main Hall'})`,
		`Shift: ${shiftLabel}`,
		`Time: ${checkedInAt}`,
		``,
		`Your desk is ready. Show this pass anytime at reception. Happy studying!`
	].join('\n');
	const smsText = `${hallName}: ${booking.member_name} checked in at ${checkedInAt}, Desk ${booking.seat_id}. Pass ${booking.booking_code}.`;

	let whatsappStatus: AlertStatus = 'failed';
	let smsStatus: AlertStatus = 'failed';
	try {
		const wa = await sendWhatsAppText(normalized, waText, {
			bookingCode: booking.booking_code,
			summary: `Check-in alert · Desk ${booking.seat_id} · ${booking.member_name}`
		});
		whatsappStatus = wa.status;
	} catch {
		whatsappStatus = 'failed';
	}
	try {
		const sms = await sendSmsAlert(normalized, smsText, booking.booking_code);
		smsStatus = sms.status;
	} catch {
		smsStatus = 'failed';
	}

	await sendAdminAlertCopy(
		`[Admin] ${booking.member_name} checked in · Desk ${booking.seat_id} · ${checkedInAt} · Pass ${booking.booking_code}`,
		booking,
		normalized,
		`Admin check-in alert · ${booking.seat_id} · ${booking.member_name}`
	);

	return { whatsappStatus, smsStatus };
}

export async function sendCancellationAlert(
	booking: PassBookingData,
	cancelledBy: string,
	reason?: string
): Promise<BookingAlertResult> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const normalized = normalizePhone(booking.member_phone, settings.default_country_code || '91');
	const today = new Date().toISOString().slice(0, 10);

	const waText = [
		`*BOOKING CANCELLED — ${hallName.toUpperCase()}*`,
		``,
		`Pass *${booking.booking_code}* for Desk *${booking.seat_id}* (${booking.zone_label || 'Main Hall'})`,
		`Member: ${booking.member_name}`,
		`Validity was: ${booking.start_date} to ${booking.end_date}`,
		`Cancelled by ${cancelledBy} on ${today}.`,
		...(reason ? [`Note: ${reason}`] : []),
		``,
		`This pass is no longer valid for entry. For refunds or rebooking, contact reception or book again online.`
	].join('\n');
	const smsText = `${hallName}: Pass ${booking.booking_code} (Desk ${booking.seat_id}, ${booking.start_date} to ${booking.end_date}) was cancelled by admin. Contact reception for refund/rebooking.`;

	let whatsappStatus: AlertStatus = 'failed';
	let smsStatus: AlertStatus = 'failed';
	try {
		const wa = await sendWhatsAppText(normalized, waText, {
			bookingCode: booking.booking_code,
			summary: `Cancellation alert · Desk ${booking.seat_id} · ${booking.member_name}`
		});
		whatsappStatus = wa.status;
	} catch {
		whatsappStatus = 'failed';
	}
	try {
		const sms = await sendSmsAlert(normalized, smsText, booking.booking_code);
		smsStatus = sms.status;
	} catch {
		smsStatus = 'failed';
	}

	await sendAdminAlertCopy(
		`[Admin] Pass ${booking.booking_code} cancelled · ${booking.member_name} · Desk ${booking.seat_id} freed${reason ? ` · ${reason}` : ''}`,
		booking,
		normalized,
		`Admin cancellation alert · ${booking.seat_id} · ${booking.booking_code}`
	);

	return { whatsappStatus, smsStatus };
}

export async function sendSignupWelcome(
	name: string,
	phone: string
): Promise<{ whatsappStatus: string; smsStatus: string }> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const normalized = normalizePhone(phone, settings.default_country_code || '91');
	const welcomeText = [
		`Welcome to *${hallName}*, ${name}!`,
		``,
		`Your member account is active. When you book a seat, you will receive your scannable *Barcode Entry Pass* right here on WhatsApp plus an SMS alert.`,
		``,
		`Hall Timing: 06:00 AM – 10:00 PM (24×7 Owl Pass available)`
	].join('\n');

	let waStatus: 'sent' | 'simulated' | 'failed' = 'simulated';
	let detail = 'Welcome logged (pair WhatsApp in Admin for live delivery)';

	if (settings.whatsapp_provider === 'baileys' && waState === 'connected') {
		const res = await sendBaileysMessage(normalized, welcomeText);
		waStatus = res.ok ? 'sent' : 'failed';
		detail = res.detail;
	} else if (settings.whatsapp_provider === 'cloud_api') {
		const res = await sendCloudApiText(normalized, welcomeText, settings);
		waStatus = res.ok ? 'sent' : 'failed';
		detail = res.detail;
	} else if (settings.whatsapp_provider === 'twilio') {
		const res = await sendTwilioMessage(normalized, welcomeText, 'whatsapp', settings);
		waStatus = res.ok ? 'sent' : 'failed';
		detail = res.detail;
	}

	logMessage({
		channel: 'whatsapp',
		recipient: normalized,
		provider: settings.whatsapp_provider || 'baileys',
		status: waStatus,
		summary: `Welcome message to ${name}`,
		detail
	});

	const smsRes = await sendSmsAlert(
		normalized,
		`Welcome to ${hallName}, ${name}! Your account is ready. Book your seat online to get your WhatsApp barcode pass.`
	);

	return { whatsappStatus: waStatus, smsStatus: smsRes.status };
}

export async function sendWhatsAppAlert(
	phone: string,
	text: string,
	meta?: { bookingCode?: string; summary?: string }
): Promise<{ status: AlertStatus; detail: string }> {
	const settings = getSettingsMap();
	const normalized = normalizePhone(phone, settings.default_country_code || '91');
	return sendWhatsAppText(normalized, text, {
		bookingCode: meta?.bookingCode,
		summary: meta?.summary ?? text.slice(0, 140)
	});
}

export async function sendPasswordOtp(
	phone: string,
	otp: string
): Promise<BookingAlertResult> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const waText = [
		`*${hallName.toUpperCase()} — ADMIN PASSWORD RESET*`,
		``,
		`Your one-time reset code: *${otp}*`,
		`Valid for 10 minutes. Do not share this code with anyone.`,
		``,
		`If you did not request a password reset, please ignore this message.`
	].join('\n');
	const smsText = `${hallName} admin reset code: ${otp}. Valid 10 min. Do not share this code.`;

	let whatsappStatus: AlertStatus = 'failed';
	let smsStatus: AlertStatus = 'failed';
	try {
		const wa = await sendWhatsAppAlert(phone, waText, {
			summary: 'Admin password reset OTP'
		});
		whatsappStatus = wa.status;
	} catch {
		whatsappStatus = 'failed';
	}
	try {
		const sms = await sendSmsAlert(phone, smsText);
		smsStatus = sms.status;
	} catch {
		smsStatus = 'failed';
	}
	return { whatsappStatus, smsStatus };
}

export async function sendExpiryAlert(
	booking: PassBookingData,
	daysLeft: number
): Promise<BookingAlertResult> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const when = daysLeft <= 0 ? 'TODAY' : daysLeft === 1 ? 'TOMORROW' : `in ${daysLeft} days`;
	const shiftInfo = resolveShifts(settings.rates_json).find((s) => s.id === booking.shift);
	const shiftLabel = shiftInfo ? `${shiftInfo.label} (${shiftInfo.timing})` : booking.shift;

	const waText = [
		`*PASS EXPIRING ${when} — ${hallName.toUpperCase()}*`,
		``,
		`Hi ${booking.member_name}, your study desk pass expires on *${booking.end_date}*.`,
		``,
		`Pass: *${booking.booking_code}*`,
		`Desk: *${booking.seat_id}* (${booking.zone_label || 'Main Hall'})`,
		`Shift: ${shiftLabel}`,
		``,
		`Renew now to keep your desk: visit the hall reception or book online before ${booking.end_date}.`
	].join('\n');
	const smsText = `${hallName}: Pass ${booking.booking_code} (Desk ${booking.seat_id}) expires ${booking.end_date} (${when.toLowerCase()}). Renew at reception or online to keep your desk.`;

	let whatsappStatus: AlertStatus = 'failed';
	let smsStatus: AlertStatus = 'failed';
	try {
		const wa = await sendWhatsAppAlert(booking.member_phone, waText, {
			bookingCode: booking.booking_code,
			summary: `Expiry alert (${when}) · Desk ${booking.seat_id} · ${booking.member_name}`
		});
		whatsappStatus = wa.status;
	} catch {
		whatsappStatus = 'failed';
	}
	try {
		const sms = await sendSmsAlert(booking.member_phone, smsText, booking.booking_code);
		smsStatus = sms.status;
	} catch {
		smsStatus = 'failed';
	}
	return { whatsappStatus, smsStatus };
}

export async function sendTransferAlert(
	booking: PassBookingData,
	oldSeatId: string,
	newSeatId: string
): Promise<BookingAlertResult> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const normalized = normalizePhone(booking.member_phone, settings.default_country_code || '91');
	const shiftInfo = resolveShifts(settings.rates_json).find((s) => s.id === booking.shift);
	const shiftLabel = shiftInfo ? `${shiftInfo.label} (${shiftInfo.timing})` : booking.shift;

	const waText = [
		`*SEAT TRANSFERRED — ${hallName.toUpperCase()}*`,
		``,
		`Pass: *${booking.booking_code}*`,
		`Member: ${booking.member_name}`,
		`Desk changed: *${oldSeatId}* → *${newSeatId}* (${booking.zone_label || 'Main Hall'})`,
		`Shift: ${shiftLabel}`,
		`Validity: ${booking.start_date} to ${booking.end_date}`,
		``,
		`Your updated barcode pass is attached. Please use the new desk from your next visit.`
	].join('\n');
	const smsText = `${hallName}: Pass ${booking.booking_code} moved from Desk ${oldSeatId} to ${newSeatId} (${booking.start_date} to ${booking.end_date}). Updated pass sent on WhatsApp.`;

	let whatsappStatus: AlertStatus = 'failed';
	let smsStatus: AlertStatus = 'failed';
	try {
		const provider = settings.whatsapp_provider || 'baileys';
		if (provider === 'baileys' && waState === 'connected') {
			const passPng = await generatePassPng({ ...booking, hallName: booking.hallName || hallName });
			const res = await sendBaileysMessage(normalized, waText, passPng);
			whatsappStatus = res.ok ? 'sent' : 'failed';
			logMessage({
				bookingCode: booking.booking_code,
				channel: 'whatsapp',
				recipient: normalized,
				provider,
				status: whatsappStatus,
				summary: `Transfer alert · ${oldSeatId} → ${newSeatId} · ${booking.member_name} (updated pass attached)`,
				detail: res.detail
			});
		} else {
			const wa = await sendWhatsAppText(normalized, waText, {
				bookingCode: booking.booking_code,
				summary: `Transfer alert · ${oldSeatId} → ${newSeatId} · ${booking.member_name}`
			});
			whatsappStatus = wa.status;
		}
	} catch {
		whatsappStatus = 'failed';
	}
	try {
		const sms = await sendSmsAlert(normalized, smsText, booking.booking_code);
		smsStatus = sms.status;
	} catch {
		smsStatus = 'failed';
	}

	await sendAdminAlertCopy(
		`[Admin] ${booking.member_name} transferred · Desk ${oldSeatId} → ${newSeatId} · Pass ${booking.booking_code}`,
		booking,
		normalized,
		`Admin transfer alert · ${newSeatId} · ${booking.booking_code}`
	);

	return { whatsappStatus, smsStatus };
}

export async function sendWaitlistAlert(entry: {
	member_name: string;
	member_phone: string;
	seat_id: string;
	zone_label: string;
	shift: string;
	start_date: string;
}): Promise<BookingAlertResult> {
	const settings = getSettingsMap();
	const hallName = settings.hall_name || 'Study Hall Booking';
	const normalized = normalizePhone(entry.member_phone, settings.default_country_code || '91');
	const shiftInfo = resolveShifts(settings.rates_json).find((s) => s.id === entry.shift);
	const shiftLabel = shiftInfo ? `${shiftInfo.label} (${shiftInfo.timing})` : entry.shift;

	const waText = [
		`*SEAT AVAILABLE — ${hallName.toUpperCase()}*`,
		``,
		`Hi ${entry.member_name}, good news from the waitlist!`,
		`Desk *${entry.seat_id}* (${entry.zone_label || 'Main Hall'}) is now open for ${shiftLabel} from *${entry.start_date}*.`,
		``,
		`Book online or visit reception to confirm. Seats are allotted first-come, first-served.`
	].join('\n');
	const smsText = `${hallName}: Desk ${entry.seat_id} (${entry.shift}) is available from ${entry.start_date}. Book online or at reception now to claim your waitlist seat.`;

	let whatsappStatus: AlertStatus = 'failed';
	let smsStatus: AlertStatus = 'failed';
	try {
		const wa = await sendWhatsAppText(normalized, waText, {
			summary: `Waitlist alert · Desk ${entry.seat_id} · ${entry.member_name}`
		});
		whatsappStatus = wa.status;
	} catch {
		whatsappStatus = 'failed';
	}
	try {
		const sms = await sendSmsAlert(normalized, smsText);
		smsStatus = sms.status;
	} catch {
		smsStatus = 'failed';
	}
	return { whatsappStatus, smsStatus };
}

export async function sendBroadcastMessage(
	recipients: Array<{ phone: string; name: string }>,
	text: string,
	channels: 'whatsapp' | 'sms' | 'both'
): Promise<{ total: number; whatsappSent: number; smsSent: number; failed: number }> {
	let whatsappSent = 0;
	let smsSent = 0;
	let failed = 0;

	for (const recipient of recipients) {
		const personalized = text.replaceAll('{name}', recipient.name);
		let recipientFailed = false;

		if (channels === 'whatsapp' || channels === 'both') {
			try {
				const wa = await sendWhatsAppAlert(recipient.phone, personalized, {
					summary: `Broadcast · ${recipient.name}`
				});
				if (wa.status === 'failed') {
					recipientFailed = true;
				} else {
					whatsappSent++;
				}
			} catch {
				recipientFailed = true;
			}
		}

		if (channels === 'sms' || channels === 'both') {
			try {
				const sms = await sendSmsAlert(recipient.phone, personalized);
				if (sms.status === 'failed') {
					recipientFailed = true;
				} else {
					smsSent++;
				}
			} catch {
				recipientFailed = true;
			}
		}

		if (recipientFailed) failed++;
	}

	return { total: recipients.length, whatsappSent, smsSent, failed };
}
