# Study Hall Booking — Project & Ubuntu Server Handoff

Use this document to continue development, testing, or operations directly on the Ubuntu server (`192.168.31.174`) with `agy`, `qwen`, or `srv`.

---

## 1. Environments & URLs

- **GitHub Repository**: `https://github.com/juthinikhil/study_hall` (branch: `main`)
- **GitHub Pages (Static Multi-Page SPA)**: `https://juthinikhil.github.io/study_hall/`
  - Built from `pages/` via `vite.pages.config.ts` (`base: '/study_hall/'`) and `.github/workflows/pages.yml`.
  - Uses `#home`, `#book`, `#user`, `#admin` hash routes with `localStorage` persistence + `wa.me` / `sms:` triggers.
- **Ubuntu Production / Dev Server**: `http://192.168.31.174:3100`
  - **Project Directory**: `/home/juthi/projects/study-hall-booking`
  - **Systemd Service**: `study-hall-booking.service` (`HOST=0.0.0.0`, `PORT=3100`, `NODE_ENV=production`)
  - **Runtime**: Node `v22.22.1` (`/usr/bin/node`) using built-in `node:sqlite` (`DatabaseSync`)
  - **SQLite Database**: `/home/juthi/projects/study-hall-booking/data/study-hall-booking.db`
  - **WhatsApp Session Dir**: `/home/juthi/projects/study-hall-booking/data/whatsapp-auth/`
  - **Local AI (Ollama)**: `http://127.0.0.1:11434/api/chat` using `qwen3:4b-instruct-16k`
- **Windows Local Copy**: `C:\Users\juthi\.gemini\antigravity\scratch\study-hall-booking`

---

## 2. Tech Stack

- **Framework**: SvelteKit 3 (`@sveltejs/kit ^3.2.0`), Svelte 5 (`^5.57.3`, Runes mode), Tailwind CSS v4 (`^4.3.5`)
- **Adapter**: `@sveltejs/adapter-node` (`build/index.js`)
- **Key Packages**:
  - `@whiskeysockets/baileys` (WhatsApp Web QR & 8-digit phone pairing)
  - `bwip-js` (`bwip-js/node` for Code128 barcodes) + `qrcode` + `@resvg/resvg-wasm` (1000×540 Digital Entry Pass PNG)
  - `@lucide/svelte` (icons)
  - `@playwright/test` (E2E test suite in `tests/e2e.spec.ts`)
- **Subpath Imports**: `package.json` and `tsconfig.json` map `#lib/*` → `./src/lib/*`.

---

## 3. Architecture & File Map

### Core Data & Validation
- `src/lib/data/floorplan.ts`:
  - **135 Study Hall Desks (`S-001`–`S-135`)** strictly inside the Study Hall (`33'-9" × 50'-6" · PAX-135`, excluding reception/waiting/lift/toilets):
    - `wing-a`: Left Window (`22` desks)
    - `pod-b`: Quiet North (`36` desks — 3 double-columns × 6 rows)
    - `wing-c`: Right Window (`20` desks)
    - `pod-d`: Focus South (`57` desks — Pod 1: `20` desks, Pod 2: `19` desks, Pod 3: `18` desks)
  - Shifts & Pricing: `morning` (`06:00–14:00`, ₹60/day, ₹800/mo), `evening` (`14:00–22:00`, ₹60/day, ₹800/mo), `fullday` (`06:00–22:00`, ₹100/day, ₹1400/mo), `24x7` (₹140/day, ₹1800/mo), plus `weekly` plans.
- `src/lib/validation.ts`:
  - `validatePhone`: 10-digit Indian mobile (`6–9` start) or 11–15 digit E.164; rejects dummy repeated/sequential numbers.
  - `validatePassword`: 8+ chars, 1 uppercase, 1 lowercase, 1 digit.
  - `validateName`: 2–60 chars, letters/spaces/dots/hyphens.
  - `validateStartDate`: Today up to +90 days.

### Backend (`src/lib/server/` & `src/routes/api/`)
- `src/lib/server/db.ts`: Initializes SQLite schema (`users`, `sessions`, `bookings`, `settings`, `message_logs`), enforces single-admin partial unique index (`idx_single_admin_role ON users(role) WHERE role = 'admin'`), seeds 14 sample bookings on initial boot.
- `src/lib/server/auth.ts`: `scrypt` password hashing + `study_hall_session` `HttpOnly` cookie.
- `src/lib/server/barcode.ts`: `generateBarcodeSvg`, `generateBarcodePngBuffer`, `generatePassPng` (uses system DejaVu/Segoe fonts + `resvg-wasm`).
- `src/lib/server/messaging.ts`: Baileys WhatsApp socket manager (with `sessionGeneration` guard, QR + 8-digit pairing code, `ensureAuthDir` in `saveCreds`), Meta Cloud API, Twilio, Fast2SMS, MSG91, Webhook, and Outbox simulation fallback.
- `src/lib/server/ai.ts`: Calls local Ollama `qwen3:4b-instruct-16k` for `/api/ai-help`.
- API Routes:
  - `GET /api/seats?date=YYYY-MM-DD&shift=...`
  - `GET/POST /api/bookings`
  - `GET /api/pass/[code]` (PNG pass or `?format=barcode`)
  - `GET/POST /api/auth` (`login`, `signup`, `logout`, `setup_admin`, `resignup_admin`)
  - `GET/POST /api/admin` (`save_settings`, `wa_pair_phone`, `wa_qr`, `wa_status`, `wa_disconnect`, `test_alert`, `checkin`, `cancel_booking`, `resend_pass`, `clear_demo`)
  - `POST /api/ai-help`

### Frontend (`src/routes/` & `src/lib/components/`)
- `src/routes/+page.svelte`: Homepage with live occupancy bar, interactive Shift/Plan Pass Estimator, and animated laser-sweep Digital Entry Pass preview.
- `src/routes/book/+page.svelte`: Dedicated booking workspace with `FloorPlan.svelte` (moving-chair open animations, shuttered closed-desk hatch, `seatPop` + `seatRingPulse` selection animation, Grid/Blueprint toggle, zoom controls).
- `src/routes/user/+page.svelte` & `src/routes/signup/+page.svelte`: Member sign-up/login, password strength meter, My Passes, and `LocalAiGuide.svelte`.
- `src/routes/admin/+page.svelte`: One-time Admin setup, Admin sign-in & verified Admin Re-Signup, WhatsApp QR/Pairing setup, SMS gateway config, Reception barcode check-in, and Outbox logs.
- `src/routes/pass/[code]/+page.svelte`: Printable pass page with inline Code128 SVG.

---

## 4. Common Ubuntu Server Commands

```bash
# Check service status & live logs
systemctl status study-hall-booking.service
journalctl -u study-hall-booking.service -f

# Restart app after changes
sudo systemctl restart study-hall-booking.service

# Quick API health checks
curl -s http://127.0.0.1:3100/api/seats | head -c 200
curl -s http://127.0.0.1:11434/api/tags | head -c 200

# Pull latest from GitHub (note: Ubuntu may not have npm installed globally; build locally or install npm if building on Ubuntu)
cd /home/juthi/projects/study-hall-booking
git status
```

> **Note on Ubuntu Node/npm**: `/usr/bin/node` (`v22.22.1`) is installed on Ubuntu, while `npm` was not installed globally at last check. Production `node_modules/` (pure JS + WASM) is already present in `/home/juthi/projects/study-hall-booking/node_modules`. If you want to run `npm run build` or `npx playwright test` directly on Ubuntu, install `npm` (`sudo apt update && sudo apt install -y npm`) or use `nvm`.
