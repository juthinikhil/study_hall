import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getUserFromCookies } from '#lib/server/auth';
import { db } from '#lib/server/db';

export const GET: RequestHandler = async ({ cookies }) => {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150').all();
	return json({ logs });
};
