import fs from 'node:fs';
import path from 'node:path';
import { db } from '#lib/server/db';

export const BACKUP_DIR = path.resolve(process.cwd(), 'data', 'backups');

export interface BackupInfo {
	filename: string;
	sizeBytes: number;
	createdAt: string;
}

const BACKUP_FILENAME_RE = /^study-hall-[0-9TZ_-]+\.db$/;
const MAX_BACKUPS = 14;

function ensureBackupDir(): void {
	if (!fs.existsSync(BACKUP_DIR)) {
		fs.mkdirSync(BACKUP_DIR, { recursive: true });
	}
}

function toBackupInfo(filename: string): BackupInfo {
	const stat = fs.statSync(path.join(BACKUP_DIR, filename));
	return {
		filename,
		sizeBytes: stat.size,
		createdAt: stat.mtime.toISOString()
	};
}

export function createDatabaseBackup(): BackupInfo {
	ensureBackupDir();
	const iso = new Date().toISOString();
	const filename = `study-hall-${iso.slice(0, 10)}-${iso.slice(11, 19).replace(/:/g, '')}.db`;
	const target = path.join(BACKUP_DIR, filename);
	db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);

	const info = toBackupInfo(filename);

	const existing = listBackups();
	for (const old of existing.slice(MAX_BACKUPS)) {
		try {
			fs.unlinkSync(path.join(BACKUP_DIR, old.filename));
		} catch {
			// best-effort retention cleanup
		}
	}

	return info;
}

export function listBackups(): BackupInfo[] {
	if (!fs.existsSync(BACKUP_DIR)) return [];
	return fs
		.readdirSync(BACKUP_DIR)
		.filter((f) => BACKUP_FILENAME_RE.test(f))
		.map(toBackupInfo)
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function resolveBackupPath(filename: string): string | null {
	if (!BACKUP_FILENAME_RE.test(filename)) return null;
	const full = path.resolve(BACKUP_DIR, filename);
	if (path.dirname(full) !== BACKUP_DIR) return null;
	if (!fs.existsSync(full)) return null;
	return full;
}
