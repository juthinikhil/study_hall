import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { db } from '#lib/server/db';

const SESSION_COOKIE = 'study_hall_session';
const SESSION_DAYS = 30;
const authTokenStorage = new AsyncLocalStorage<string | null>();

export function runWithAuthToken<T>(token: string | null, fn: () => T): T {
	return authTokenStorage.run(token, fn);
}

export function getActiveAuthToken(): string | null {
	return authTokenStorage.getStore() ?? null;
}

export interface AuthUser {
	id: number;
	name: string;
	phone: string;
	email: string;
	role: 'member' | 'admin';
	whatsapp_verified: number;
}

export function hashPassword(password: string): string {
	const salt = crypto.randomBytes(16).toString('hex');
	const derived = crypto.scryptSync(password, salt, 64).toString('hex');
	return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
	const [salt, keyHex] = storedHash.split(':');
	if (!salt || !keyHex) return false;
	const derived = crypto.scryptSync(password, salt, 64);
	const keyBuf = Buffer.from(keyHex, 'hex');
	if (derived.length !== keyBuf.length) return false;
	return crypto.timingSafeEqual(derived, keyBuf);
}

export function createSession(userId: number, cookies: Cookies): string {
	const token = crypto.randomBytes(32).toString('hex');
	const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
	db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
		token,
		userId,
		expires
	);
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: false, // Allows HTTP on local LAN 192.168.31.174 as well as HTTPS reverse proxies
		maxAge: SESSION_DAYS * 86400
	});
	return token;
}

export function clearSession(cookies: Cookies): void {
	const cookieToken = cookies.get(SESSION_COOKIE);
	const bearerToken = getActiveAuthToken();
	if (cookieToken) {
		db.prepare('DELETE FROM sessions WHERE token = ?').run(cookieToken);
		cookies.delete(SESSION_COOKIE, { path: '/' });
	}
	if (bearerToken && bearerToken !== cookieToken) {
		db.prepare('DELETE FROM sessions WHERE token = ?').run(bearerToken);
	}
}

export function getUserFromCookies(cookies: Cookies): AuthUser | null {
	const token = cookies.get(SESSION_COOKIE) || getActiveAuthToken();
	if (!token) return null;
	const row = db
		.prepare(
			`SELECT u.id, u.name, u.phone, u.email, u.role, u.whatsapp_verified, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
		)
		.get(token) as (AuthUser & { expires_at: string }) | undefined;

	if (!row) return null;
	if (new Date(row.expires_at).getTime() < Date.now()) {
		db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
		return null;
	}
	return {
		id: row.id,
		name: row.name,
		phone: row.phone,
		email: row.email,
		role: row.role,
		whatsapp_verified: row.whatsapp_verified
	};
}
