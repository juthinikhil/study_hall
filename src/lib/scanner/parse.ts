/**
 * Extracts a Study Hall pass code from any scanned payload:
 * QR JSON ({"hall":..., "code":"SSH-..."}), pass URLs (/pass/SSH-...),
 * Code128 text, or a bare SSH code.
 */
export function extractBookingCode(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return '';
	if (trimmed.startsWith('{')) {
		try {
			const parsed = JSON.parse(trimmed) as { code?: unknown };
			if (typeof parsed.code === 'string' && parsed.code.trim()) {
				return parsed.code.trim().toUpperCase();
			}
		} catch {
			// fall through to regex
		}
	}
	const match = trimmed.toUpperCase().match(/SSH-(?:TEST-)?\d{4}-\d{4}/);
	if (match) return match[0];
	return trimmed.toUpperCase();
}
