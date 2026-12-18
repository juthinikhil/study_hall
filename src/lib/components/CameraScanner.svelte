<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { Camera, ScanBarcode, Upload, X } from '@lucide/svelte';
	import { decodeFromCanvasOrBitmap, loadImageFromFile } from '#lib/scanner/decode';
	import { extractBookingCode } from '#lib/scanner/parse';

	interface Props {
		oncode: (code: string) => void | Promise<void>;
		busy?: boolean;
	}

	let { oncode, busy = false }: Props = $props();

	let cameraOpen = $state(false);
	let startingCamera = $state(false);
	let decodingPhoto = $state(false);
	let note = $state('');
	let error = $state('');
	let videoEl: HTMLVideoElement | null = $state(null);
	let captureInput: HTMLInputElement | null = $state(null);
	let uploadInput: HTMLInputElement | null = $state(null);

	let mediaStream: MediaStream | null = null;
	let scanTimer: ReturnType<typeof setInterval> | null = null;
	let frameBusy = false;

	function stopLiveCamera() {
		if (scanTimer) {
			clearInterval(scanTimer);
			scanTimer = null;
		}
		if (mediaStream) {
			for (const track of mediaStream.getTracks()) track.stop();
			mediaStream = null;
		}
		if (videoEl) videoEl.srcObject = null;
		cameraOpen = false;
		frameBusy = false;
	}

	async function startLiveCamera() {
		if (cameraOpen) {
			stopLiveCamera();
			return;
		}
		note = '';
		error = '';

		if (!navigator.mediaDevices?.getUserMedia) {
			note = window.isSecureContext
				? 'Camera API is unavailable on this device. Use "Phone Camera Photo" or "Upload Pass PNG" instead.'
				: 'Live camera needs HTTPS or localhost. On LAN HTTP, use "Phone Camera Photo" — it opens your phone camera directly and works here.';
			return;
		}

		startingCamera = true;
		try {
			mediaStream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: 'environment' }
			});
			cameraOpen = true;
			await tick();
			if (videoEl) {
				videoEl.srcObject = mediaStream;
				await videoEl.play();
			}
			note = 'Point the camera at the pass QR or barcode…';
			scanTimer = setInterval(async () => {
				if (!videoEl || videoEl.readyState < 2 || frameBusy || busy) return;
				frameBusy = true;
				try {
					const raw = await decodeFromCanvasOrBitmap(videoEl);
					const code = raw ? extractBookingCode(raw) : '';
					if (code) {
						stopLiveCamera();
						note = `Scanned ${code}`;
						await oncode(code);
					}
				} catch {
					// transient frame decode errors are expected mid-stream
				} finally {
					frameBusy = false;
				}
			}, 400);
		} catch (err: any) {
			stopLiveCamera();
			error =
				err?.name === 'NotAllowedError'
					? 'Camera permission denied. Allow camera access, or use "Phone Camera Photo" / "Upload Pass PNG".'
					: 'Could not open the camera. Use "Phone Camera Photo" or "Upload Pass PNG" instead.';
		} finally {
			startingCamera = false;
		}
	}

	async function handleImageFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		note = '';
		error = '';
		decodingPhoto = true;
		try {
			const image = await loadImageFromFile(file);
			const raw = await decodeFromCanvasOrBitmap(image);
			if ('close' in image && typeof image.close === 'function') image.close();
			const code = raw ? extractBookingCode(raw) : '';
			if (code) {
				note = `Detected ${code} from photo`;
				await oncode(code);
			} else {
				error = 'No pass QR or barcode found in that photo. Hold the pass steady, fill the frame, and retry — or type the Pass Code.';
			}
		} catch {
			error = 'Could not read that image. Try the original Pass PNG, or type the Pass Code.';
		} finally {
			decodingPhoto = false;
		}
	}

	onDestroy(stopLiveCamera);
</script>

<div class="flex flex-col gap-3">
	<div class="flex flex-wrap gap-2">
		<button
			type="button"
			onclick={startLiveCamera}
			disabled={busy || startingCamera}
			class="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition disabled:opacity-50 {cameraOpen
				? 'bg-red-600 text-white hover:bg-red-700'
				: 'bg-[var(--th-accent,#C86D3B)] text-white hover:opacity-90'}"
		>
			{#if cameraOpen}
				<X class="h-4 w-4" />
				<span>Stop Camera</span>
			{:else}
				<ScanBarcode class="h-4 w-4" />
				<span>{startingCamera ? 'Opening Camera…' : 'Live Camera'}</span>
			{/if}
		</button>

		<button
			type="button"
			onclick={() => captureInput?.click()}
			disabled={busy || decodingPhoto}
			class="inline-flex items-center gap-2 rounded-xl border border-[var(--th-border,#e7e5e4)] bg-[var(--th-surface,#ffffff)] px-4 py-2.5 text-xs font-bold text-[var(--th-ink,#0F1F1C)] transition hover:bg-[var(--th-bg,#F7F6F2)] disabled:opacity-50"
		>
			<Camera class="h-4 w-4 text-[var(--th-accent,#C86D3B)]" />
			<span>{decodingPhoto ? 'Reading Photo…' : 'Phone Camera Photo'}</span>
		</button>

		<button
			type="button"
			onclick={() => uploadInput?.click()}
			disabled={busy || decodingPhoto}
			class="inline-flex items-center gap-2 rounded-xl border border-[var(--th-border,#e7e5e4)] bg-[var(--th-surface,#ffffff)] px-4 py-2.5 text-xs font-bold text-[var(--th-ink,#0F1F1C)] transition hover:bg-[var(--th-bg,#F7F6F2)] disabled:opacity-50"
		>
			<Upload class="h-4 w-4 text-[var(--th-accent,#C86D3B)]" />
			<span>Upload Pass PNG</span>
		</button>
	</div>

	<input
		bind:this={captureInput}
		type="file"
		accept="image/*"
		capture="environment"
		class="hidden"
		onchange={handleImageFile}
	/>
	<input
		bind:this={uploadInput}
		type="file"
		accept="image/*"
		class="hidden"
		onchange={handleImageFile}
	/>

	{#if cameraOpen}
		<div
			class="relative overflow-hidden rounded-2xl border border-[var(--th-border,#e7e5e4)] bg-black"
		>
			<video bind:this={videoEl} autoplay playsinline muted class="block max-h-72 w-full object-cover"></video>
			<div class="pointer-events-none absolute inset-6 rounded-xl border-2 border-[var(--th-accent,#C86D3B)]/80"></div>
			<div class="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55 px-3 py-1.5 text-center text-[11px] font-semibold text-white">
				Hold the pass QR / barcode inside the frame
			</div>
		</div>
	{/if}

	{#if note}
		<p class="text-xs font-semibold text-[var(--th-muted,#78716c)]">{note}</p>
	{/if}
	{#if error}
		<p class="text-xs font-semibold text-red-600">{error}</p>
	{/if}
</div>
