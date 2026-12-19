interface RateBucket {
	hits: number[];
	windowMs: number;
}

interface RateLimitState {
	buckets: Map<string, RateBucket>;
	pruneTimer: ReturnType<typeof setInterval> | null;
}

// Survive Vite HMR module reloads so limits and the prune timer are not reset/duplicated.
const globalStore = globalThis as unknown as { __studyHallRateLimit?: RateLimitState };
const state: RateLimitState = (globalStore.__studyHallRateLimit ??= {
	buckets: new Map(),
	pruneTimer: null
});

const PRUNE_INTERVAL_MS = 10 * 60 * 1000;

if (!state.pruneTimer) {
	state.pruneTimer = setInterval(() => {
		const now = Date.now();
		for (const [key, bucket] of state.buckets) {
			bucket.hits = bucket.hits.filter((t) => now - t < bucket.windowMs);
			if (bucket.hits.length === 0) {
				state.buckets.delete(key);
			}
		}
	}, PRUNE_INTERVAL_MS);
	state.pruneTimer.unref?.();
}

export function checkRateLimit(
	key: string,
	maxRequests: number,
	windowMs: number
): { ok: boolean; retryAfterSec: number; remaining: number } {
	const now = Date.now();
	const bucket = state.buckets.get(key) ?? { hits: [], windowMs };
	bucket.windowMs = windowMs;
	bucket.hits = bucket.hits.filter((t) => now - t < windowMs);

	if (bucket.hits.length >= maxRequests) {
		state.buckets.set(key, bucket);
		const oldest = bucket.hits[0];
		const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
		return { ok: false, retryAfterSec, remaining: 0 };
	}

	bucket.hits.push(now);
	state.buckets.set(key, bucket);
	return { ok: true, retryAfterSec: 0, remaining: maxRequests - bucket.hits.length };
}
