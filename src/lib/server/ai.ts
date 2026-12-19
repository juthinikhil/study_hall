const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434/api/chat';
const LOCAL_MODEL = process.env.LOCAL_AI_MODEL || 'qwen3.5:4b';

const SYSTEM_PROMPT = `You are the Study Hall Booking Assistant running locally on the Ubuntu server.
Keep answers concise (3-5 bullet points), clear, and actionable.
Facts about Study Hall Booking:
- 135 Study Desks (PAX-135, 33'-9" x 50'-6") across Wing A (Left Window, 22 desks), Pod B (Quiet North, 36 desks), Wing C (Right Window, 20 desks), and Pod D (Focus South, 57 desks).
- Shifts: Morning (06:00 AM - 02:00 PM, ₹60/day, ₹800/mo), Evening (02:00 PM - 10:00 PM, ₹60/day, ₹800/mo), Full Day (06:00 AM - 10:00 PM, ₹100/day, ₹1400/mo), 24x7 Owl Pass (₹140/day, ₹1800/mo).
- Booking (/book): Pick date, shift, plan, tap any green/amber desk (#1-#135), enter Name + valid 10-digit WhatsApp number -> receives Digital Barcode Entry Pass PNG on WhatsApp & SMS alert.
- User Portal (/ or /user or /signup): Register or sign in with 10-digit mobile + strong password (8+ chars, uppercase, lowercase, number) to view/download all passes.
- Admin Console (/admin): Link WhatsApp in 30 seconds by entering the hall's 10-digit WhatsApp number and clicking "Get 8-Digit Pairing Code" or "Link via QR Code" -> scan in WhatsApp > Linked Devices. Supports Fast2SMS, Twilio, MSG91, or Webhook for SMS.`;

export async function askLocalGuide(
	question: string,
	role: 'user' | 'admin' = 'user'
): Promise<{ answer: string; model: string; source: 'ollama' | 'fallback' }> {
	const cleaned = question.trim().slice(0, 500);
	if (!cleaned) {
		return {
			answer: 'Ask me anything about booking a desk, WhatsApp QR/pairing setup, SMS alerts, or pass check-in.',
			model: LOCAL_MODEL,
			source: 'fallback'
		};
	}

	try {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), 25_000);

		const res = await fetch(OLLAMA_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			signal: controller.signal,
			body: JSON.stringify({
				model: LOCAL_MODEL,
				stream: false,
				think: false,
				options: { temperature: 0.2, num_predict: 260 },
				messages: [
					{ role: 'system', content: SYSTEM_PROMPT },
					{
						role: 'user',
						content: `[Context: ${role === 'admin' ? 'Admin Console' : 'Member / Booking Page'}] ${cleaned}`
					}
				]
			})
		});
		clearTimeout(timeout);

		if (res.ok) {
			const data = await res.json();
			const content = String(data?.message?.content || '').trim();
			if (content) {
				return { answer: content, model: LOCAL_MODEL, source: 'ollama' };
			}
		}
	} catch {
		// Fall back gracefully if Ollama is busy or unreachable
	}

	const fallback =
		role === 'admin'
			? 'To wire WhatsApp: 1) Enter your 10-digit WhatsApp number in Admin Console. 2) Click "Link via QR Code" or "Get 8-Digit Pairing Code". 3) Open WhatsApp on your phone → Linked Devices → Link a Device. 4) Click "Send Test Pass" to verify.'
			: 'To book a desk: 1) Open /book and pick your Start Date & Shift. 2) Tap any green desk (#1–#135). 3) Enter your Full Name and 10-digit WhatsApp number to receive your Barcode Entry Pass PNG.';

	return { answer: fallback, model: 'static-guide', source: 'fallback' };
}
