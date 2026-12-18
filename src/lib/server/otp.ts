import crypto from 'node:crypto';
import { db } from '#lib/server/db';
import { sendPasswordOtp } from '#lib/server/messaging';

const OTP_TTL_MS = 10 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_ATTEMPTS = 5;

interface OtpRow {
	id: number;
	phone: string;
	code_hash: string;
	expires_at: string;
	attempts: number;
	created_at: string;
}

function hashOtp(otp: string): string {
	return crypto.createHash('sha256').update(otp).digest('hex');
}

function sqliteUtcToMs(sqliteUtc: string): number {
	return Date.parse(`${sqliteUtc.replace(' ', 'T')}Z`);
}

export async function createAndSendAdminOtp(phone: string): Promise<{
	ok: boolean;
	error?: string;
	whatsappStatus?: string;
	smsStatus?: string;
}> {
	const latest = db
		.prepare('SELECT created_at FROM otp_codes WHERE phone = ? ORDER BY id DESC LIMIT 1')
		.get(phone) as { created_at: string } | undefined;
	if (latest) {
		const elapsed = Date.now() - sqliteUtcToMs(latest.created_at);
		if (elapsed < RESEND_COOLDOWN_MS) {
			const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
			return { ok: false, error: `Please wait ${waitSec}s before requesting a new code.` };
		}
	}

	const otp = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
	db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(phone);
	db.prepare('INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES (?, ?, ?)').run(
		phone,
		hashOtp(otp),
		new Date(Date.now() + OTP_TTL_MS).toISOString()
	);

	const res = await sendPasswordOtp(phone, otp);
	if (res.whatsappStatus === 'simulated' && res.smsStatus === 'simulated') {
		console.log(`[otp] Admin reset code for ${phone}: ${otp} (simulated delivery — see Outbox logs)`);
	}
	return { ok: true, whatsappStatus: res.whatsappStatus, smsStatus: res.smsStatus };
}

export function verifyAndConsumeAdminOtp(
	phone: string,
	otp: string
): { ok: boolean; error?: string } {
	const row = db
		.prepare('SELECT * FROM otp_codes WHERE phone = ? ORDER BY id DESC LIMIT 1')
		.get(phone) as OtpRow | undefined;
	if (!row) {
		return { ok: false, error: 'No active reset code. Please request a new OTP.' };
	}
	if (new Date(row.expires_at).getTime() < Date.now()) {
		db.prepare('DELETE FROM otp_codes WHERE id = ?').run(row.id);
		return { ok: false, error: 'Reset code has expired. Please request a new OTP.' };
	}
	if (row.attempts >= MAX_ATTEMPTS) {
		db.prepare('DELETE FROM otp_codes WHERE id = ?').run(row.id);
		return { ok: false, error: 'Too many incorrect attempts. Please request a new OTP.' };
	}

	const expected = Buffer.from(row.code_hash, 'hex');
	const actual = Buffer.from(hashOtp(otp.trim()), 'hex');
	if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
		db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
		const left = MAX_ATTEMPTS - (row.attempts + 1);
		return {
			ok: false,
			error:
				left > 0
					? `Incorrect reset code. ${left} attempt${left === 1 ? '' : 's'} left.`
					: 'Too many incorrect attempts. Please request a new OTP.'
		};
	}

	db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(phone);
	return { ok: true };
}
