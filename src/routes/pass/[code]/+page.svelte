<script lang="ts">
	import { formatDisplayPhone } from '#lib/data/floorplan';
	import { ArrowLeft, CheckCircle2, Download, Printer } from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="mx-auto max-w-3xl px-4 py-8 sm:px-6">
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
		<a
			href="/book"
			class="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F1F1C] hover:underline"
		>
			<ArrowLeft class="h-4 w-4" />
			<span>Back to Seat Booking</span>
		</a>
		<div class="flex gap-2">
			<a
				href={`/api/pass/${data.booking.booking_code}`}
				download={`${data.booking.booking_code}-pass.png`}
				class="inline-flex items-center gap-1.5 rounded-xl bg-[#142622] px-4 py-2 text-xs font-bold text-white hover:bg-[#1F3A34]"
			>
				<Download class="h-4 w-4" />
				<span>Download PNG</span>
			</a>
			<button
				type="button"
				onclick={() => window.print()}
				class="inline-flex items-center gap-1.5 rounded-xl border border-[#DDD5C7] bg-white px-4 py-2 text-xs font-bold hover:bg-[#EFE9DE]"
			>
				<Printer class="h-4 w-4" />
				<span>Print Pass</span>
			</button>
		</div>
	</div>

	<div class="overflow-hidden rounded-3xl border border-[#DFD6C7] bg-white shadow-lg">
		<div class="bg-[#142622] px-6 py-5 text-[#FAF8F5] sm:flex sm:items-center sm:justify-between">
			<div>
				<div class="text-xs font-bold tracking-widest text-[#E8B490] uppercase">
					Swaroop Study Hall · Digital Entry Pass
				</div>
				<h1 class="mt-1 font-serif text-2xl font-bold">{data.booking.member_name}</h1>
				<div class="mt-0.5 font-mono text-xs text-[#D5CBB8]">
					{formatDisplayPhone(data.booking.member_phone)}
				</div>
			</div>
			<div class="mt-4 rounded-2xl bg-[#C86D3B] px-5 py-3 text-center sm:mt-0">
				<div class="text-[10px] font-bold tracking-wider text-orange-100 uppercase">Reserved Seat</div>
				<div class="font-mono text-2xl font-bold text-white">{data.booking.seat_id}</div>
			</div>
		</div>

		<div class="grid gap-4 p-6 sm:grid-cols-2">
			<div>
				<div class="text-[11px] font-bold tracking-wide text-[#6B6459] uppercase">Hall Zone</div>
				<div class="mt-0.5 text-sm font-bold">{data.zoneLabel}</div>
			</div>
			<div>
				<div class="text-[11px] font-bold tracking-wide text-[#6B6459] uppercase">Shift &amp; Plan</div>
				<div class="mt-0.5 text-sm font-bold">
					{data.shiftLabel} · {data.booking.plan_type.toUpperCase()} (₹{data.booking.amount_inr})
				</div>
			</div>
			<div>
				<div class="text-[11px] font-bold tracking-wide text-[#6B6459] uppercase">Valid Dates</div>
				<div class="mt-0.5 font-mono text-sm font-bold text-emerald-700">
					{data.booking.start_date} → {data.booking.end_date}
				</div>
			</div>
			<div>
				<div class="text-[11px] font-bold tracking-wide text-[#6B6459] uppercase">Entry Status</div>
				<div class="mt-0.5 inline-flex items-center gap-1.5 text-sm font-bold capitalize">
					<CheckCircle2 class="h-4 w-4 text-emerald-600" />
					<span>{data.booking.status.replace('_', ' ')}</span>
				</div>
			</div>
		</div>

		<div class="border-t border-dashed border-[#D5CBB8] bg-[#FAF8F5] px-6 py-5 text-center">
			<div class="mx-auto inline-block rounded-xl border border-[#E2DACD] bg-white px-6 py-4">
				{@html data.barcodeSvg}
			</div>
			<p class="mt-3 text-xs text-[#6B6459]">
				Present this barcode at Swaroop Study Hall Reception (12'-9" × 12'-0") for instant scan &amp;
				check-in.
			</p>
		</div>
	</div>
</div>
