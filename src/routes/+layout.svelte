<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import { BookOpen, ShieldCheck, Ticket, UserCheck, Menu, X, LogOut, LayoutGrid } from '@lucide/svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	let mobileMenuOpen = $state(false);

	let pathname = $derived(page.url.pathname);

	async function handleLogout() {
		await fetch('/api/auth', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'logout' })
		});
		window.location.href = '/';
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="flex min-h-screen flex-col bg-[#F7F6F2] text-[#0F1F1C]">
	<header
		class="sticky top-0 z-40 border-b border-stone-200/80 bg-white/85 backdrop-blur-xl supports-[backdrop-filter]:bg-white/75"
	>
		<div class="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
			<a href="/" class="group flex items-center gap-3">
				<div
					class="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0F1F1C] to-[#1E3B34] text-white shadow-sm ring-1 ring-black/5 transition-transform group-hover:scale-105"
				>
					<BookOpen class="h-5 w-5 text-[#F0A97A]" />
				</div>
				<div>
					<div class="font-serif text-lg font-bold tracking-tight text-[#0F1F1C] sm:text-xl">
						{data.hallName}
					</div>
					<div class="hidden text-[10px] font-semibold tracking-widest text-stone-500 uppercase sm:block">
						135 Study Desks · 33'-9" × 50'-6" · Barcode Entry
					</div>
				</div>
			</a>

			<!-- Desktop Nav -->
			<nav class="hidden items-center gap-1.5 md:flex">
				<a
					href="/"
					class="rounded-xl px-3.5 py-2 text-sm font-semibold transition {pathname === '/'
						? 'bg-stone-100 text-[#0F1F1C]'
						: 'text-stone-600 hover:bg-stone-100/70 hover:text-[#0F1F1C]'}"
				>
					Home
				</a>
				<a
					href="/book"
					class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {pathname ===
					'/book'
						? 'bg-[#C86D3B]/12 text-[#A75123]'
						: 'text-stone-700 hover:bg-stone-100/70 hover:text-[#0F1F1C]'}"
				>
					<LayoutGrid class="h-4 w-4 text-[#C86D3B]" />
					<span>Book a Seat</span>
				</a>
				<a
					href="/user"
					class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {pathname ===
						'/user' || pathname === '/signup'
						? 'bg-stone-100 text-[#0F1F1C]'
						: 'text-stone-700 hover:bg-stone-100/70 hover:text-[#0F1F1C]'}"
				>
					{#if data.user && data.user.role !== 'admin'}
						<Ticket class="h-4 w-4 text-[#C86D3B]" />
						<span>My Passes ({data.user.name.split(' ')[0]})</span>
					{:else}
						<UserCheck class="h-4 w-4 text-[#C86D3B]" />
						<span>User Portal</span>
					{/if}
				</a>
				<a
					href="/admin"
					class="ml-1 inline-flex items-center gap-1.5 rounded-xl bg-[#0F1F1C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B3530]"
				>
					<ShieldCheck class="h-4 w-4 text-[#F0A97A]" />
					<span>{data.hasAdmin ? 'Admin Console' : 'Admin Setup'}</span>
				</a>
				{#if data.user}
					<button
						onclick={handleLogout}
						class="ml-1 inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-600 transition hover:bg-stone-100"
						title="Sign out"
					>
						<LogOut class="h-3.5 w-3.5" />
						<span class="hidden lg:inline">Sign Out</span>
					</button>
				{/if}
			</nav>

			<!-- Mobile Menu Toggle -->
			<button
				type="button"
				onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
				class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-[#0F1F1C] md:hidden"
				aria-label="Toggle Menu"
			>
				{#if mobileMenuOpen}
					<X class="h-5 w-5" />
				{:else}
					<Menu class="h-5 w-5" />
				{/if}
			</button>
		</div>

		{#if mobileMenuOpen}
			<div class="border-t border-stone-200 bg-white px-4 py-3 md:hidden">
				<div class="flex flex-col gap-1.5">
					<a
						href="/"
						onclick={() => (mobileMenuOpen = false)}
						class="rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-stone-100"
					>
						Home
					</a>
					<a
						href="/book"
						onclick={() => (mobileMenuOpen = false)}
						class="rounded-xl bg-[#C86D3B]/10 px-3 py-2.5 text-sm font-bold text-[#A75123]"
					>
						Book a Seat (135-Desk Hall Map)
					</a>
					<a
						href="/user"
						onclick={() => (mobileMenuOpen = false)}
						class="rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-stone-100"
					>
						{data.user && data.user.role !== 'admin'
							? `My Passes (${data.user.name})`
							: 'User Portal (Sign Up / Login)'}
					</a>
					<a
						href="/admin"
						onclick={() => (mobileMenuOpen = false)}
						class="rounded-xl bg-[#0F1F1C] px-3 py-2.5 text-sm font-semibold text-white"
					>
						{data.hasAdmin ? 'Admin Console & WhatsApp' : 'One-Time Admin Setup'}
					</a>
					{#if data.user}
						<button
							onclick={handleLogout}
							class="rounded-xl border border-stone-200 px-3 py-2 text-left text-sm font-semibold text-stone-600"
						>
							Sign Out ({data.user.name})
						</button>
					{/if}
				</div>
			</div>
		{/if}
	</header>

	<main class="flex-1">
		{@render children()}
	</main>

	<footer class="border-t border-stone-200/80 bg-white py-7 text-xs text-stone-500">
		<div
			class="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8"
		>
			<div>
				<span class="font-bold text-[#0F1F1C]">{data.hallName}</span> · {data.hallAddress}
			</div>
			<div class="flex flex-wrap items-center gap-5 font-medium">
				<a href="/" class="hover:text-[#0F1F1C]">Home</a>
				<a href="/book" class="hover:text-[#0F1F1C]">Book a Seat</a>
				<a href="/signup" class="hover:text-[#0F1F1C]">Member Passes</a>
				<a href="/admin" class="hover:text-[#0F1F1C]">Admin &amp; WhatsApp</a>
			</div>
		</div>
	</footer>
</div>
