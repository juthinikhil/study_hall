import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { askLocalGuide } from '#lib/server/ai';
import { checkRateLimit } from '#lib/server/ratelimit';

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	let ip = 'unknown';
	try {
		ip = getClientAddress() || 'unknown';
	} catch {
		// adapter may not expose a client address
	}

	const limit = checkRateLimit('ai:' + ip, 12, 60_000);
	if (!limit.ok) {
		return json(
			{ error: `Too many requests. Please wait ${limit.retryAfterSec}s and try again.` },
			{ status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
		);
	}

	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON' }, { status: 400 });

	const question = String(body.question || '');
	const role = body.role === 'admin' ? 'admin' : 'user';
	const result = await askLocalGuide(question, role);
	return json(result);
};
