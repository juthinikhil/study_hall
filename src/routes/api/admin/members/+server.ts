import crypto from 'node:crypto';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getUserFromCookies, hashPassword } from '#lib/server/auth';
import { db, getSettingsMap } from '#lib/server/db';
import { sendSignupWelcome } from '#lib/server/messaging';
import { validateName, validatePassword, validatePhone } from '#lib/validation';

function requireAdmin(cookies: Parameters<RequestHandler>[0]['cookies']) {
	const user = getUserFromCookies(cookies);
	if (!user || user.role !== 'admin') return null;
	return user;
}

function validateEmail(email: string): boolean {
	return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export const GET: RequestHandler = async ({ url, cookies }) => {
	if (!requireAdmin(cookies)) {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const today = new Date().toISOString().slice(0, 10);
	const q = (url.searchParams.get('q') || '').trim();
	const like = `%${q}%`;

	const members = db
		.prepare(
			`SELECT u.id, u.name, u.phone, u.email, u.role, u.notes, u.created_at,
			        (SELECT COUNT(*) FROM bookings b
			          WHERE b.user_id = u.id OR b.member_phone = u.phone) AS booking_count,
			        (SELECT COALESCE(SUM(b.amount_inr), 0) FROM bookings b
			          WHERE (b.user_id = u.id OR b.member_phone = u.phone) AND b.status != 'cancelled') AS total_spent_inr,
			        (SELECT b.seat_id FROM bookings b
			          WHERE (b.user_id = u.id OR b.member_phone = u.phone) AND b.status != 'cancelled'
			            AND b.start_date <= ? AND b.end_date >= ?
			          ORDER BY b.end_date DESC LIMIT 1) AS active_seat,
			        (SELECT b.end_date FROM bookings b
			          WHERE (b.user_id = u.id OR b.member_phone = u.phone) AND b.status != 'cancelled'
			            AND b.start_date <= ? AND b.end_date >= ?
			          ORDER BY b.end_date DESC LIMIT 1) AS active_end_date
			 FROM users u
			 WHERE u.role = 'member' AND (u.name LIKE ? OR u.phone LIKE ? OR u.email LIKE ?)
			 ORDER BY u.id DESC`
		)
		.all(today, today, today, today, like, like, like);

	return json({ members });
};

export const POST: RequestHandler = async ({ request, cookies }) => {
	if (!requireAdmin(cookies)) {
		return json({ error: 'Admin authorization required' }, { status: 403 });
	}

	const body = await request.json().catch(() => null);
	if (!body) return json({ error: 'Invalid JSON' }, { status: 400 });

	const action = String(body.action || '');
	const settings = getSettingsMap();
	const country = settings.default_country_code || '91';

	if (action === 'create_member') {
		const nameCheck = validateName(String(body.name || ''));
		if (!nameCheck.ok) return json({ error: nameCheck.error }, { status: 400 });

		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const email = String(body.email || '').trim();
		if (!validateEmail(email)) {
			return json({ error: 'Enter a valid email address or leave email blank.' }, { status: 400 });
		}

		const notes = String(body.notes || '').trim().slice(0, 500);

		let password = String(body.password || '');
		let passwordSet = true;
		let generatedPassword: string | null = null;
		if (!password) {
			// Walk-in members may not choose a password yet; admin can share or reset it later
			password = `${crypto.randomBytes(9).toString('hex')}Aa1`;
			generatedPassword = password;
			passwordSet = false;
		} else {
			const pwCheck = validatePassword(password);
			if (!pwCheck.ok) return json({ error: pwCheck.error }, { status: 400 });
		}

		const exists = db.prepare('SELECT id FROM users WHERE phone = ?').get(phoneCheck.normalized);
		if (exists) {
			return json(
				{ error: 'An account with this phone number already exists. Edit that member instead.' },
				{ status: 409 }
			);
		}

		const info = db
			.prepare(
				'INSERT INTO users (name, phone, email, password_hash, role, notes) VALUES (?, ?, ?, ?, ?, ?)'
			)
			.run(nameCheck.cleaned, phoneCheck.normalized, email, hashPassword(password), 'member', notes);
		const memberId = Number(info.lastInsertRowid);

		const sendWelcome =
			body.sendWelcome === undefined
				? settings.auto_send_on_signup === 'true'
				: Boolean(body.sendWelcome);
		let welcome = { whatsappStatus: 'skipped', smsStatus: 'skipped' };
		if (sendWelcome) {
			welcome = await sendSignupWelcome(nameCheck.cleaned, phoneCheck.normalized);
		}

		const member = db.prepare('SELECT id, name, phone, email, role, notes, created_at FROM users WHERE id = ?').get(memberId);
		return json(
			{
				ok: true,
				member,
				passwordSet,
				...(generatedPassword ? { generatedPassword } : {}),
				welcome
			},
			{ status: 201 }
		);
	}

	if (action === 'update_member') {
		const id = Number(body.id);
		if (!Number.isInteger(id) || id <= 0) {
			return json({ error: 'Valid member ID is required.' }, { status: 400 });
		}
		const existing = db
			.prepare("SELECT id FROM users WHERE id = ? AND role = 'member'")
			.get(id);
		if (!existing) return json({ error: 'Member not found.' }, { status: 404 });

		const nameCheck = validateName(String(body.name || ''));
		if (!nameCheck.ok) return json({ error: nameCheck.error }, { status: 400 });

		const phoneCheck = validatePhone(String(body.phone || ''), country);
		if (!phoneCheck.ok) return json({ error: phoneCheck.error }, { status: 400 });

		const email = String(body.email || '').trim();
		if (!validateEmail(email)) {
			return json({ error: 'Enter a valid email address or leave email blank.' }, { status: 400 });
		}

		const notes = String(body.notes || '').trim().slice(0, 500);

		const conflict = db
			.prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
			.get(phoneCheck.normalized, id);
		if (conflict) {
			return json({ error: 'That phone number belongs to another account.' }, { status: 409 });
		}

		db.prepare('UPDATE users SET name = ?, phone = ?, email = ?, notes = ? WHERE id = ?').run(
			nameCheck.cleaned,
			phoneCheck.normalized,
			email,
			notes,
			id
		);
		const member = db.prepare('SELECT id, name, phone, email, role, notes, created_at FROM users WHERE id = ?').get(id);
		return json({ ok: true, member });
	}

	if (action === 'reset_member_password') {
		const id = Number(body.id);
		if (!Number.isInteger(id) || id <= 0) {
			return json({ error: 'Valid member ID is required.' }, { status: 400 });
		}
		const existing = db
			.prepare("SELECT id FROM users WHERE id = ? AND role = 'member'")
			.get(id);
		if (!existing) return json({ error: 'Member not found.' }, { status: 404 });

		const pwCheck = validatePassword(String(body.password || ''));
		if (!pwCheck.ok) return json({ error: pwCheck.error }, { status: 400 });

		db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
			hashPassword(String(body.password)),
			id
		);
		db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
		return json({ ok: true });
	}

	return json({ error: 'Unknown member action' }, { status: 400 });
};
