import { createDatabaseBackup, listBackups } from '#lib/server/backup';
import { getSettingsMap } from '#lib/server/db';
import { runExpirySweep } from '#lib/server/expiry';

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
