import fs from 'node:fs';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getUserFromCookies } from '#lib/server/auth';
import { createDatabaseBackup, listBackups, resolveBackupPath } from '#lib/server/backup';
import { logAudit } from '#lib/server/db';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const download = (url.searchParams.get('download') || '').trim();
	if (download) {
		const filePath = resolveBackupPath(download);
		if (!filePath) {
			return json({ error: 'Backup not found' }, { status: 404 });
		}
		const bytes = fs.readFileSync(filePath);
		return new Response(bytes, {
			headers: {
				'Content-Type': 'application/octet-stream',
				'Content-Disposition': `attachment; filename="${download}"`
			}
		});
	}

	return json({ backups: listBackups() });
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON' }, { status: 400 });

	const action = String(body.action || '');
	if (action === 'create_backup') {
		const backup = createDatabaseBackup();
		logAudit({
			adminId: user.id,
			adminName: user.name,
			action: 'create_backup',
			targetType: 'backup',
			targetId: backup.filename,
			detail: `${backup.sizeBytes} bytes`
		});
		return json({ backup, backups: listBackups() }, { status: 201 });
	}

	return json({ error: 'Unknown backups action' }, { status: 400 });
};
