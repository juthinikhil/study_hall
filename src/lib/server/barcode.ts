import fs from 'node:fs';
import path from 'node:path';
import bwipjs from 'bwip-js/node';
import QRCode from 'qrcode';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { formatDisplayPhone, resolveShifts, type ShiftId } from '#lib/data/floorplan';
import { getSettingsMap } from '#lib/server/db';

export interface PassBookingData {
	booking_code: string;
	member_name: string;
	member_phone: string;
	seat_id: string;
	zone_label?: string;
	shift: ShiftId;
	plan_type: string;
	start_date: string;
	end_date: string;
	amount_inr: number;
	status: string;
	hallName?: string;
}

let wasmReady: Promise<void> | null = null;
let cachedFontBuffers: Uint8Array[] | null = null;

function ensureWasm(): Promise<void> {
	if (!wasmReady) {
		const wasmPath = path.resolve(
			process.cwd(),
			'node_modules/@resvg/resvg-wasm/index_bg.wasm'
		);
		const wasmBytes = fs.readFileSync(wasmPath);
		wasmReady = initWasm(wasmBytes);
	}
	return wasmReady;
}

function getFontBuffers(): Uint8Array[] {
	if (cachedFontBuffers) return cachedFontBuffers;
	const candidates = [
		// Ubuntu DejaVu
		'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
		'/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
		'/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
		// Windows fallback
		'C:/Windows/Fonts/segoeui.ttf',
		'C:/Windows/Fonts/segoeuib.ttf',
		'C:/Windows/Fonts/consola.ttf'
	];
	const bufs: Uint8Array[] = [];
	for (const p of candidates) {
		try {
			if (fs.existsSync(p)) {
				bufs.push(fs.readFileSync(p));
			}
		} catch {
			// ignore unreadable font
		}
	}
	cachedFontBuffers = bufs;
	return bufs;
}

function escapeXml(str: string): string {
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export function generateBarcodeSvg(code: string): string {
	return bwipjs.toSVG({
		bcid: 'code128',
		text: code,
		scale: 3,
		height: 12,
		includetext: true,
		textxalign: 'center',
		textsize: 11,
		textcolor: '142622',
		barcolor: '142622'
	});
}

export async function generateBarcodePngBuffer(code: string): Promise<Buffer> {
	return bwipjs.toBuffer({
		bcid: 'code128',
		text: code,
		scale: 4,
		height: 14,
		includetext: true,
		textxalign: 'center',
		textsize: 11,
		paddingwidth: 10,
		paddingheight: 6,
		backgroundcolor: 'FFFFFF',
		barcolor: '142622',
		textcolor: '142622'
	});
}

export async function generatePassPng(booking: PassBookingData): Promise<Buffer> {
	try {
		await ensureWasm();

		const settings = getSettingsMap();
		const hallName = (booking.hallName || settings.hall_name || 'STUDY HALL BOOKING').toUpperCase();

		const barcodePng = await generateBarcodePngBuffer(booking.booking_code);
		const barcodeDataUri = `data:image/png;base64,${barcodePng.toString('base64')}`;

		const qrPayload = JSON.stringify({
			hall: hallName,
			code: booking.booking_code,
			seat: booking.seat_id,
			phone: booking.member_phone,
			valid: `${booking.start_date}..${booking.end_date}`
		});
		const qrDataUri = await QRCode.toDataURL(qrPayload, {
			margin: 1,
			width: 180,
			color: { dark: '#142622', light: '#FAF8F5' }
		});

		const shiftInfo = resolveShifts(settings.rates_json).find((s) => s.id === booking.shift);
		const shiftLabel = shiftInfo ? `${shiftInfo.label} (${shiftInfo.timing})` : booking.shift;
		const phoneDisplay = formatDisplayPhone(booking.member_phone);

		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="540" viewBox="0 0 1000 540">
  <defs>
    <linearGradient id="hdr" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#142622"/>
      <stop offset="100%" stop-color="#1F3B34"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="540" rx="28" fill="#FAF8F5"/>
  <rect x="16" y="16" width="968" height="508" rx="22" fill="#FFFFFF" stroke="#E2DACD" stroke-width="2"/>
  <rect x="16" y="16" width="968" height="118" rx="22" fill="url(#hdr)"/>
  <rect x="16" y="106" width="968" height="28" fill="url(#hdr)"/>

  <text x="52" y="64" font-size="30" font-weight="700" fill="#FAF8F5" font-family="DejaVu Sans, Segoe UI, sans-serif">${escapeXml(hallName)}</text>
  <text x="52" y="96" font-size="16" fill="#D5CBB8" font-family="DejaVu Sans, Segoe UI, sans-serif">Digital Entry &amp; Seat Pass · 33'-9" × 50'-6" · PAX-135</text>

  <rect x="740" y="42" width="212" height="56" rx="14" fill="#C86D3B"/>
  <text x="846" y="66" text-anchor="middle" font-size="13" font-weight="700" fill="#FFF7ED" font-family="DejaVu Sans, Segoe UI, sans-serif">RESERVED SEAT</text>
  <text x="846" y="90" text-anchor="middle" font-size="22" font-weight="700" fill="#FFFFFF" font-family="DejaVu Sans Mono, Consolas, monospace">${escapeXml(booking.seat_id)}</text>

  <!-- Member & Booking details -->
  <text x="52" y="176" font-size="13" font-weight="700" fill="#7A7367" font-family="DejaVu Sans, Segoe UI, sans-serif">MEMBER NAME</text>
  <text x="52" y="204" font-size="24" font-weight="700" fill="#142622" font-family="DejaVu Sans, Segoe UI, sans-serif">${escapeXml(booking.member_name.slice(0, 28))}</text>

  <text x="410" y="176" font-size="13" font-weight="700" fill="#7A7367" font-family="DejaVu Sans, Segoe UI, sans-serif">WHATSAPP / MOBILE</text>
  <text x="410" y="204" font-size="20" font-weight="700" fill="#142622" font-family="DejaVu Sans Mono, Consolas, monospace">${escapeXml(phoneDisplay)}</text>

  <text x="52" y="252" font-size="13" font-weight="700" fill="#7A7367" font-family="DejaVu Sans, Segoe UI, sans-serif">SHIFT &amp; PLAN</text>
  <text x="52" y="278" font-size="18" font-weight="700" fill="#142622" font-family="DejaVu Sans, Segoe UI, sans-serif">${escapeXml(shiftLabel)}</text>
  <text x="52" y="302" font-size="15" fill="#5A554C" font-family="DejaVu Sans, Segoe UI, sans-serif">${escapeXml(booking.plan_type.toUpperCase())} PASS · ₹${booking.amount_inr} · ${escapeXml(booking.zone_label || 'Main Hall')}</text>

  <text x="410" y="252" font-size="13" font-weight="700" fill="#7A7367" font-family="DejaVu Sans, Segoe UI, sans-serif">VALIDITY</text>
  <text x="410" y="278" font-size="19" font-weight="700" fill="#15803D" font-family="DejaVu Sans Mono, Consolas, monospace">${escapeXml(booking.start_date)} → ${escapeXml(booking.end_date)}</text>
  <text x="410" y="302" font-size="15" fill="#5A554C" font-family="DejaVu Sans, Segoe UI, sans-serif">Pass ID: ${escapeXml(booking.booking_code)}</text>

  <!-- QR Box -->
  <rect x="760" y="156" width="190" height="190" rx="16" fill="#FAF8F5" stroke="#E2DACD" stroke-width="2"/>
  <image x="772" y="168" width="166" height="166" href="${qrDataUri}"/>

  <!-- Dashed Divider -->
  <line x1="48" y1="364" x2="952" y2="364" stroke="#D5CBB8" stroke-width="2" stroke-dasharray="8 8"/>

  <!-- Barcode area -->
  <rect x="48" y="384" width="690" height="114" rx="14" fill="#FAF8F5" stroke="#E2DACD" stroke-width="1.5"/>
  <image x="74" y="394" width="638" height="94" preserveAspectRatio="xMidYMid meet" href="${barcodeDataUri}"/>

  <rect x="760" y="384" width="190" height="114" rx="14" fill="#142622"/>
  <text x="855" y="428" text-anchor="middle" font-size="13" font-weight="700" fill="#D5CBB8" font-family="DejaVu Sans, Segoe UI, sans-serif">GATE CHECK-IN</text>
  <text x="855" y="454" text-anchor="middle" font-size="17" font-weight="700" fill="#FFFFFF" font-family="DejaVu Sans, Segoe UI, sans-serif">${escapeXml(booking.status.toUpperCase())}</text>
  <text x="855" y="478" text-anchor="middle" font-size="12" fill="#E8B490" font-family="DejaVu Sans, Segoe UI, sans-serif">Scan at Reception</text>
</svg>`;

		const resvg = new Resvg(svg, {
			font: {
				fontBuffers: getFontBuffers(),
				defaultFontFamily: 'DejaVu Sans'
			}
		});
		const rendered = resvg.render();
		return Buffer.from(rendered.asPng());
	} catch (err) {
		console.error('[barcode] Pass render fallback to bwip-js:', err);
		return generateBarcodePngBuffer(booking.booking_code);
	}
}
