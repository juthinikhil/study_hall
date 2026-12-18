export type DecodableSource = HTMLCanvasElement | HTMLVideoElement | HTMLImageElement | ImageBitmap;

const MAX_DIMENSION = 1280;

function sourceSize(source: DecodableSource): { width: number; height: number } {
	if (source instanceof HTMLVideoElement) {
		return { width: source.videoWidth, height: source.videoHeight };
	}
	if (source instanceof HTMLImageElement) {
		return { width: source.naturalWidth, height: source.naturalHeight };
	}
	return { width: source.width, height: source.height };
}

function drawToCanvas(source: DecodableSource, maxDim = MAX_DIMENSION): HTMLCanvasElement | null {
	const { width, height } = sourceSize(source);
	if (!width || !height) return null;
	const scale = Math.min(1, maxDim / Math.max(width, height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;
	ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
	return canvas;
}

function rotateCanvas90(canvas: HTMLCanvasElement): HTMLCanvasElement {
	const rotated = document.createElement('canvas');
	rotated.width = canvas.height;
	rotated.height = canvas.width;
	const ctx = rotated.getContext('2d', { willReadFrequently: true });
	if (!ctx) return canvas;
	ctx.translate(rotated.width / 2, rotated.height / 2);
	ctx.rotate(Math.PI / 2);
	ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
	return rotated;
}

async function detectNative(canvas: HTMLCanvasElement): Promise<string | null> {
	const Detector = (window as any).BarcodeDetector;
	if (!Detector) return null;
	try {
		const detector = new Detector({ formats: ['qr_code', 'code_128', 'ean_13'] });
		const codes = await detector.detect(canvas);
		for (const item of codes) {
			const raw = String(item?.rawValue || '').trim();
			if (raw) return raw;
		}
	} catch {
		// native detector unavailable/failed — fall through to pure-JS decoders
	}
	return null;
}

async function detectJsQr(canvas: HTMLCanvasElement): Promise<string | null> {
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;
	const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
	const { default: jsQR } = await import('jsqr');
	const result = jsQR(imageData.data, imageData.width, imageData.height, {
		inversionAttempts: 'attemptBoth'
	});
	return result?.data?.trim() || null;
}

let zxingPromise: Promise<typeof import('@zxing/library')> | null = null;
function getZxing() {
	if (!zxingPromise) zxingPromise = import('@zxing/library');
	return zxingPromise;
}

async function detectZxing(canvas: HTMLCanvasElement): Promise<string | null> {
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;
	const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);

	const luminances = new Uint8ClampedArray(width * height);
	for (let i = 0, p = 0; i < data.length; i += 4, p++) {
		luminances[p] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
	}

	const {
		MultiFormatReader,
		BarcodeFormat,
		DecodeHintType,
		RGBLuminanceSource,
		HybridBinarizer,
		BinaryBitmap
	} = await getZxing();

	const hints = new Map();
	hints.set(DecodeHintType.POSSIBLE_FORMATS, [
		BarcodeFormat.QR_CODE,
		BarcodeFormat.CODE_128,
		BarcodeFormat.EAN_13
	]);
	hints.set(DecodeHintType.TRY_HARDER, true);
	const reader = new MultiFormatReader();
	reader.setHints(hints);

	try {
		const source = new RGBLuminanceSource(luminances, width, height);
		const bitmap = new BinaryBitmap(new HybridBinarizer(source));
		const result = reader.decode(bitmap);
		const text = result?.getText()?.trim();
		if (text) return text;
	} catch {
		// NotFoundException — no code in this orientation
	}
	return null;
}

/**
 * Decodes a QR / Code128 / EAN-13 payload from a canvas, video frame, or image.
 * Pipeline: native BarcodeDetector (when present) → jsQR → ZXing (0° and 90°).
 * Never fails just because BarcodeDetector is missing.
 */
export async function decodeFromCanvasOrBitmap(source: DecodableSource): Promise<string | null> {
	const canvas = drawToCanvas(source);
	if (!canvas) return null;

	const native = await detectNative(canvas);
	if (native) return native;

	const qr = await detectJsQr(canvas);
	if (qr) return qr;

	const zxing = await detectZxing(canvas);
	if (zxing) return zxing;

	// Portrait phone photos often hold the landscape pass barcode vertically
	const rotated = rotateCanvas90(canvas);
	const zxingRotated = await detectZxing(rotated);
	if (zxingRotated) return zxingRotated;

	return null;
}

export async function loadImageFromFile(file: File): Promise<ImageBitmap | HTMLImageElement> {
	if (typeof createImageBitmap === 'function') {
		try {
			return await createImageBitmap(file);
		} catch {
			// fall back to <img> decoding below
		}
	}
	const url = URL.createObjectURL(file);
	try {
		const img = new Image();
		img.src = url;
		await img.decode();
		return img;
	} finally {
		URL.revokeObjectURL(url);
	}
}
