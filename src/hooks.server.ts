import { getSettingsMap } from '#lib/server/db';
import { runExpirySweep } from '#lib/server/expiry';

const SWEEP_INTERVAL_MS = 30 * 60_000;
const BOOT_SWEEP_DELAY_MS = 15_000;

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

// globalThis guard keeps a single timer alive across Vite HMR module reloads
const g = globalThis as typeof globalThis & {
	__studyHallExpiryTimer?: ReturnType<typeof setInterval>;
};

if (!g.__studyHallExpiryTimer) {
	g.__studyHallExpiryTimer = setInterval(() => void sweep(), SWEEP_INTERVAL_MS);
	setTimeout(() => void sweep(), BOOT_SWEEP_DELAY_MS);
}
