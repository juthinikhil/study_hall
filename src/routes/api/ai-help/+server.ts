import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { askLocalGuide } from '#lib/server/ai';

export const POST: RequestHandler = async ({ request }) => {
	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON' }, { status: 400 });

	const question = String(body.question || '');
	const role = body.role === 'admin' ? 'admin' : 'user';
	const result = await askLocalGuide(question, role);
	return json(result);
};
