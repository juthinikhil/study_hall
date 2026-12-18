<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import { fly, slide } from 'svelte/transition';
	import TinyWalkers from '#lib/components/TinyWalkers.svelte';
	import TinyPuppy from '#lib/components/TinyPuppy.svelte';
	import {
		BookOpen,
		LayoutGrid,
		LogOut,
		Megaphone,
		Menu,
		ShieldCheck,
		Ticket,
		UserCheck,
		X
	} from '@lucide/svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	let mobileMenuOpen = $state(false);

	let pathname = $derived(page.url.pathname);
	let activeTheme = $derived(data.theme || 'warm-parchment');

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
	<title>{data.hallName} — {data.hallTagline}</title>
</svelte:head>

<div
	data-theme={activeTheme}
	class="flex min-h-screen flex-col transition-colors duration-500"
	style="background-color: var(--th-bg); color: var(--th-ink);"
>
	{#if data.banner?.enabled && data.banner.text}
		<div
			transition:slide={{ duration: 220 }}
			class="px-4 py-2 text-center text-xs font-bold tracking-wide"
			style="background-color: var(--th-accent); color: var(--th-accent-ink);"
		>
			<span class="inline-flex items-center gap-2">
				<Megaphone class="h-3.5 w-3.5 shrink-0" />
				<span>{data.banner.text}</span>
			</span>
		</div>
	{/if}

	<header
		class="sticky top-0 z-40 border-b backdrop-blur-xl transition-colors duration-300"
		style="background-color: var(--th-header); border-color: var(--th-border);"
	>
		<div class="mx-auto flex max-w-[1440px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
			<a href="/" class="group flex items-center gap-3">
				<div
					class="relative flex h-10 w-10 items-center justify-center rounded-xl shadow-sm ring-1 ring-black/10 transition-transform duration-200 group-hover:scale-105"
					style="background-color: var(--th-primary); color: var(--th-primary-ink);"
				>
					<BookOpen class="h-5 w-5" />
					<span
						class="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-white transition-transform duration-200 group-hover:scale-110"
						style="background-color: var(--th-accent);"
					></span>
				</div>
				<div>
					<div class="font-serif text-lg font-bold tracking-tight sm:text-xl">
						{data.hallName}
					</div>
					<div
						class="hidden text-[10px] font-semibold tracking-widest uppercase sm:block"
						style="color: var(--th-muted);"
					>
						{data.hallTagline}
					</div>
				</div>
			</a>

			<!-- Desktop Nav -->
			<nav class="hidden items-center gap-1.5 md:flex">
				<a
					href="/"
					class="rounded-xl px-3.5 py-2 text-sm font-semibold transition {pathname === '/'
						? 'th-muted-box border'
						: 'opacity-80 hover:opacity-100'}"
				>
					Home
				</a>
				{#if data.hasAdmin}
					<a
						href="/book"
						class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {pathname ===
						'/book'
							? 'th-muted-box border font-bold'
							: 'opacity-85 hover:opacity-100'}"
					>
						<LayoutGrid class="h-4 w-4" style="color: var(--th-accent);" />
						<span>Book a Seat</span>
					</a>
					<a
						href="/"
						class="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition {pathname ===
							'/' ||
						pathname === '/user' ||
						pathname === '/signup'
							? 'th-muted-box border font-bold'
							: 'opacity-85 hover:opacity-100'}"
					>
						{#if data.user && data.user.role !== 'admin'}
							<Ticket class="h-4 w-4" style="color: var(--th-accent);" />
							<span>My Passes ({data.user.name.split(' ')[0]})</span>
						{:else}
							<UserCheck class="h-4 w-4" style="color: var(--th-accent);" />
							<span>Sign Up / Login</span>
						{/if}
					</a>
				{/if}
				{#if data.user?.role === 'admin'}
					<a
						href="/admin"
						class="th-btn-primary ml-1 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold shadow-sm"
					>
						<ShieldCheck class="h-4 w-4" />
						<span>Admin Console</span>
					</a>
				{/if}
				{#if data.user}
					<button
						onclick={handleLogout}
						class="th-muted-box ml-1 inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition hover:opacity-80"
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
				class="th-card inline-flex h-10 w-10 items-center justify-center rounded-xl border md:hidden"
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
			<div
				transition:slide={{ duration: 200 }}
				class="th-card border-t px-4 py-3 md:hidden"
			>
				<div class="flex flex-col gap-1.5">
					<a
						href="/"
						onclick={() => (mobileMenuOpen = false)}
						class="rounded-xl px-3 py-2.5 text-sm font-semibold hover:opacity-80"
					>
						Home
					</a>
					<a
						href="/book"
						onclick={() => (mobileMenuOpen = false)}
						class="th-muted-box rounded-xl border px-3 py-2.5 text-sm font-bold"
						style="color: var(--th-accent);"
					>
						Book a Seat (135-Desk Hall Map)
					</a>
					<a
						href="/user"
						onclick={() => (mobileMenuOpen = false)}
						class="rounded-xl px-3 py-2.5 text-sm font-semibold hover:opacity-80"
					>
						{data.user && data.user.role !== 'admin'
							? `My Passes (${data.user.name})`
							: 'User Portal (Sign Up / Login)'}
					</a>
					{#if !data.hasAdmin || data.user?.role === 'admin'}
						<a
							href="/admin"
							onclick={() => (mobileMenuOpen = false)}
							class="th-btn-primary rounded-xl px-3 py-2.5 text-sm font-semibold"
						>
							{data.hasAdmin ? 'Admin Console' : 'One-Time Setup'}
						</a>
					{/if}
					{#if data.user}
						<button
							onclick={handleLogout}
							class="th-muted-box rounded-xl border px-3 py-2 text-left text-sm font-semibold"
						>
							Sign Out ({data.user.name})
						</button>
					{/if}
				</div>
			</div>
		{/if}
	</header>

	<main class="flex-1">
		{#key pathname}
			<div in:fly={{ y: 10, duration: 240, delay: 30 }}>
				{@render children()}
			</div>
		{/key}
	</main>

	<TinyWalkers />
	<TinyPuppy />

	<footer
		class="th-card border-t py-7 text-xs"
		style="color: var(--th-muted);"
	>
		<div
			class="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8"
		>
			<div>
				<span class="font-bold" style="color: var(--th-ink);">{data.hallName}</span> · {data.hallAddress}
			</div>
			<div class="flex flex-wrap items-center gap-5 font-medium">
				<a href="/" class="hover:underline">{data.hasAdmin ? 'Sign Up / Login' : 'Setup'}</a>
				{#if data.hasAdmin && data.user && data.user.role !== 'admin'}
					<a href="/book" class="hover:underline">Book a Seat</a>
					<a href="/user" class="hover:underline">My Passes</a>
				{/if}
				{#if data.hasAdmin}
					<a href="/admin" class="opacity-60 hover:opacity-100 hover:underline">Owner</a>
				{/if}
			</div>
		</div>
	</footer>
</div>
