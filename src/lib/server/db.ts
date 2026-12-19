import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { addDaysIso, calculatePrice, type PlanType, type ShiftId } from '#lib/data/floorplan';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
	fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'study-hall-booking.db');

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	phone TEXT NOT NULL UNIQUE,
	email TEXT DEFAULT '',
	password_hash TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT 'member',
	whatsapp_verified INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
	token TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	booking_code TEXT NOT NULL UNIQUE,
	user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
	member_name TEXT NOT NULL,
	member_phone TEXT NOT NULL,
	seat_id TEXT NOT NULL,
	shift TEXT NOT NULL,
	plan_type TEXT NOT NULL,
	start_date TEXT NOT NULL,
	end_date TEXT NOT NULL,
	amount_inr INTEGER NOT NULL,
	status TEXT NOT NULL DEFAULT 'confirmed',
	checked_in_at TEXT,
	whatsapp_status TEXT NOT NULL DEFAULT 'pending',
	sms_status TEXT NOT NULL DEFAULT 'pending',
	notes TEXT DEFAULT '',
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bookings_seat_dates ON bookings(seat_id, start_date, end_date, status);
CREATE INDEX IF NOT EXISTS idx_bookings_phone ON bookings(member_phone);
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_admin_role ON users(role) WHERE role = 'admin';

CREATE TABLE IF NOT EXISTS settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS message_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	booking_code TEXT DEFAULT '',
	channel TEXT NOT NULL,
	recipient TEXT NOT NULL,
	provider TEXT NOT NULL,
	status TEXT NOT NULL,
	summary TEXT NOT NULL,
	detail TEXT DEFAULT '',
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS otp_codes (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	phone TEXT NOT NULL,
	code_hash TEXT NOT NULL,
	expires_at TEXT NOT NULL,
	attempts INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_otp_codes_phone ON otp_codes(phone);

CREATE TABLE IF NOT EXISTS seat_invites (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	token TEXT NOT NULL UNIQUE,
	seat_id TEXT NOT NULL,
	shift TEXT NOT NULL,
	plan_type TEXT NOT NULL,
	start_date TEXT NOT NULL,
	end_date TEXT NOT NULL,
	amount_inr INTEGER NOT NULL,
	invitee_name TEXT DEFAULT '',
	invitee_phone TEXT DEFAULT '',
	notes TEXT DEFAULT '',
	status TEXT NOT NULL DEFAULT 'pending',
	booking_code TEXT DEFAULT '',
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_seat_invites_token ON seat_invites(token);

CREATE TABLE IF NOT EXISTS waitlist (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
	member_name TEXT NOT NULL,
	member_phone TEXT NOT NULL,
	zone TEXT NOT NULL DEFAULT 'all',
	seat_id TEXT DEFAULT '',
	shift TEXT NOT NULL,
	plan_type TEXT NOT NULL DEFAULT 'monthly',
	start_date TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'waiting',
	notified_at TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_waitlist_status ON waitlist(status, start_date);

CREATE TABLE IF NOT EXISTS audit_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	admin_id INTEGER,
	admin_name TEXT NOT NULL,
	action TEXT NOT NULL,
	target_type TEXT DEFAULT '',
	target_id TEXT DEFAULT '',
	detail TEXT DEFAULT '',
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
`);

function addColumnIfMissing(table: string, column: string, definition: string): void {
	try {
		db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
	} catch {
		// column already exists
	}
}

addColumnIfMissing('users', 'notes', "TEXT DEFAULT ''");
addColumnIfMissing('bookings', 'expiry_alert_sent_at', 'TEXT');
addColumnIfMissing('bookings', 'payment_status', "TEXT NOT NULL DEFAULT 'paid'");
addColumnIfMissing('bookings', 'payment_mode', "TEXT NOT NULL DEFAULT 'cash'");
addColumnIfMissing('bookings', 'receipt_no', "TEXT DEFAULT ''");

const DEFAULT_SETTINGS: Record<string, string> = {
	hall_name: 'Study Hall Booking',
	hall_address: 'Main Road, Floor 1 · 33\'-9" × 50\'-6" (135 Seats)',
	admin_phone: '',
	default_country_code: '91',
	whatsapp_provider: 'baileys', // baileys | cloud_api | twilio | demo
	whatsapp_cloud_token: '',
	whatsapp_cloud_phone_id: '',
	twilio_sid: '',
	twilio_token: '',
	twilio_whatsapp_from: 'whatsapp:+14155238886',
	twilio_sms_from: '',
	sms_provider: 'demo', // demo | fast2sms | twilio | msg91 | webhook
	fast2sms_api_key: '',
	msg91_auth_key: '',
	msg91_template_id: '',
	sms_webhook_url: '',
	sms_webhook_secret: '',
	send_admin_copy: 'true',
	auto_send_on_signup: 'true',
	demo_seeded: 'false',
	hall_tagline: 'Quiet Focus · 135 Study Desks · Barcode Entry',
	color_profile: 'warm-parchment',
	rates_json: '',
	banner_enabled: 'false',
	banner_text: '',
	bookings_paused: 'false',
	expiry_alerts_auto: 'true',
	expiry_alert_days: '1'
};

const insertSettingStmt = db.prepare(
	'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
);
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
	insertSettingStmt.run(k, v);
}

// Seed realistic sample bookings once on brand new database so the 135-seat map immediately shows live occupancy
const demoSeededRow = db
	.prepare('SELECT value FROM settings WHERE key = ?')
	.get('demo_seeded') as { value: string } | undefined;
const bookingCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get() as { cnt: number };

if (demoSeededRow?.value === 'false' && bookingCountRow.cnt === 0) {
	const today = new Date().toISOString().slice(0, 10);
	const samples: Array<{
		seat: string;
		name: string;
		phone: string;
		shift: ShiftId;
		plan: PlanType;
	}> = [
		{ seat: 'S-002', name: 'Aarav Sharma', phone: '919800000001', shift: 'fullday', plan: 'monthly' },
		{ seat: 'S-005', name: 'Priya Reddy', phone: '919800000002', shift: 'morning', plan: 'monthly' },
		{ seat: 'S-012', name: 'Karthik Rao', phone: '919800000003', shift: '24x7', plan: 'monthly' },
		{ seat: 'S-018', name: 'Sneha Verma', phone: '919800000004', shift: 'fullday', plan: 'weekly' },
		{ seat: 'S-025', name: 'Rohan Nair', phone: '919800000005', shift: 'evening', plan: 'monthly' },
		{ seat: 'S-037', name: 'Ananya Iyer', phone: '919800000006', shift: 'fullday', plan: 'monthly' },
		{ seat: 'S-048', name: 'Vikram Patel', phone: '919800000007', shift: 'morning', plan: 'monthly' },
		{ seat: 'S-058', name: 'Divya Menon', phone: '919800000008', shift: '24x7', plan: 'monthly' },
		{ seat: 'S-071', name: 'Siddharth Joshi', phone: '919800000009', shift: 'fullday', plan: 'monthly' },
		{ seat: 'S-088', name: 'Meera Kulkarni', phone: '919800000010', shift: 'fullday', plan: 'daily' },
		{ seat: 'S-106', name: 'Aditya Deshmukh', phone: '919800000011', shift: 'morning', plan: 'weekly' },
		{ seat: 'S-114', name: 'Neha Choudhary', phone: '919800000012', shift: '24x7', plan: 'monthly' },
		{ seat: 'S-123', name: 'Harsha Vardhan', phone: '919800000013', shift: 'evening', plan: 'daily' },
		{ seat: 'S-130', name: 'Pooja Bhat', phone: '919800000014', shift: 'fullday', plan: 'monthly' }
	];

	const insertBooking = db.prepare(`
		INSERT INTO bookings (booking_code, member_name, member_phone, seat_id, shift, plan_type, start_date, end_date, amount_inr, status, whatsapp_status, sms_status, notes)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'simulated', 'simulated', 'Sample active seat')
	`);

	samples.forEach((s, idx) => {
		const days = s.plan === 'daily' ? 1 : s.plan === 'weekly' ? 7 : 30;
		const code = `SSH-${today.slice(2, 4)}${today.slice(5, 7)}-${String(1010 + idx)}`;
		insertBooking.run(
			code,
			s.name,
			s.phone,
			s.seat,
			s.shift,
			s.plan,
			today,
			addDaysIso(today, days),
			calculatePrice(s.shift, s.plan)
		);
	});
	db.prepare('UPDATE settings SET value = ? WHERE key = ?').run('true', 'demo_seeded');
}

export function getSettingsMap(): Record<string, string> {
	const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
		key: string;
		value: string;
	}>;
	const map: Record<string, string> = {};
	for (const row of rows) {
		map[row.key] = row.value;
	}
	return map;
}

export function setSetting(key: string, value: string): void {
	db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
		key,
		value
	);
}

export function hasAdminAccount(): boolean {
	const row = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get() as {
		cnt: number;
	};
	return row.cnt > 0;
}

export function logMessage(entry: {
	bookingCode?: string;
	channel: 'whatsapp' | 'sms';
	recipient: string;
	provider: string;
	status: 'sent' | 'simulated' | 'failed';
	summary: string;
	detail?: string;
}): void {
	db.prepare(`
		INSERT INTO message_logs (booking_code, channel, recipient, provider, status, summary, detail)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`).run(
		entry.bookingCode ?? '',
		entry.channel,
		entry.recipient,
		entry.provider,
		entry.status,
		entry.summary,
		entry.detail ?? ''
	);
}

export function logAudit(entry: {
	adminId?: number | null;
	adminName: string;
	action: string;
	targetType?: string;
	targetId?: string;
	detail?: string;
}): void {
	db.prepare(`
		INSERT INTO audit_logs (admin_id, admin_name, action, target_type, target_id, detail)
		VALUES (?, ?, ?, ?, ?, ?)
	`).run(
		entry.adminId ?? null,
		entry.adminName,
		entry.action,
		entry.targetType ?? '',
		entry.targetId ?? '',
		entry.detail ?? ''
	);
}
