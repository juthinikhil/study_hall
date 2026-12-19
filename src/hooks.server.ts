import type { RequestEvent } from '@sveltejs/kit';
import { runWithAuthToken } from '#lib/server/auth';
import { createDatabaseBackup, listBackups } from '#lib/server/backup';
import { getSettingsMap } from '#lib/server/db';
import { runExpirySweep } from '#lib/server/expiry';

const ALLOWED_ORIGINS = new Set([
	'https://juthinikhil.github.io',
	'http://localhost:5173',
	'http://127.0.0.1:5173',
	'http://localhost:4173',
	'http://127.0.0.1:4173'
]);

function applyCors(headers: Headers, origin: string | null) {
	if (origin && ALLOWED_ORIGINS.has(origin)) {
		headers.set('Access-Control-Allow-Origin', origin);
		headers.set('Vary', 'Origin');
		headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
		headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
		headers.set('Access-Control-Expose-Headers', 'Retry-After, Content-Disposition');
	}
}

export async function handle({
	event,
	resolve
}: {
	event: RequestEvent;
	resolve: (event: RequestEvent) => Promise<Response>;
}): Promise<Response> {
	const isApi = event.url.pathname.startsWith('/api/');
	const origin = event.request.headers.get('origin');

	if (isApi && event.request.method === 'OPTIONS') {
		const headers = new Headers();
		applyCors(headers, origin);
		return new Response(null, { status: 204, headers });
	}

	let bearerToken: string | null = null;
	const authHeader = event.request.headers.get('authorization');
	if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
		bearerToken = authHeader.slice(7).trim() || null;
	} else if (isApi && event.request.method === 'GET') {
		const qToken = event.url.searchParams.get('auth')?.trim();
		if (qToken) bearerToken = qToken;
	}

	const response = await runWithAuthToken(bearerToken, () => resolve(event));

	if (isApi) {
		applyCors(response.headers, origin);
	}
	return response;
};

const SWEEP_INTERVAL_MS = 30 * 60_000;
const BOOT_SWEEP_DELAY_MS = 15_000;
const BACKUP_INTERVAL_MS = 6 * 60 * 60_000;
const BOOT_BACKUP_DELAY_MS = 30_000;

async function sweep(): Promise<void> {
	try {
		if (getSettingsMap().expiry_alerts_auto !== 'true') return;
		const res = await runExpirySweep();
		if (res.sentCount > 0) {
			console.log(`[expiry] sweep sent ${res.sentCount} alert(s), skipped ${res.skippedCount}`);
		}
	} catch (err) {
		console.error('[expiry] sweep failed:', err);
	}
}

function backup(): void {
	try {
		const todayPrefix = `study-hall-${new Date().toISOString().slice(0, 10)}-`;
		if (listBackups().some((b) => b.filename.startsWith(todayPrefix))) return;
		const info = createDatabaseBackup();
		console.log(`[backup] created daily backup ${info.filename} (${info.sizeBytes} bytes)`);
	} catch (err) {
		console.error('[backup] daily backup failed:', err);
	}
}

// globalThis guard keeps a single timer alive across Vite HMR module reloads
const g = globalThis as typeof globalThis & {
	__studyHallExpiryTimer?: ReturnType<typeof setInterval>;
	__studyHallBackupTimer?: ReturnType<typeof setInterval>;
};

if (!g.__studyHallExpiryTimer) {
	g.__studyHallExpiryTimer = setInterval(() => void sweep(), SWEEP_INTERVAL_MS);
	setTimeout(() => void sweep(), BOOT_SWEEP_DELAY_MS);
}

if (!g.__studyHallBackupTimer) {
	g.__studyHallBackupTimer = setInterval(backup, BACKUP_INTERVAL_MS);
	setTimeout(backup, BOOT_BACKUP_DELAY_MS);
}
