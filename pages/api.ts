const DEFAULT_API_BASE = 'https://juthi.tailf4e26d.ts.net:10000';
const LS_API_BASE = 'studyhall_api_base';
const LS_AUTH_TOKEN = 'studyhall_auth_token';

export function getApiBase(): string {
	if (typeof window === 'undefined') return DEFAULT_API_BASE;
	const param = new URLSearchParams(window.location.search).get('api')?.trim();
	if (param && /^https?:\/\//i.test(param)) {
		const clean = param.replace(/\/+$/, '');
		localStorage.setItem(LS_API_BASE, clean);
		return clean;
	}
	const saved = localStorage.getItem(LS_API_BASE)?.trim();
	if (saved && /^https?:\/\//i.test(saved)) return saved.replace(/\/+$/, '');
	return DEFAULT_API_BASE;
}

export function setApiBase(url: string): string {
	const clean = url.trim().replace(/\/+$/, '');
	if (clean) {
		localStorage.setItem(LS_API_BASE, clean);
	} else {
		localStorage.removeItem(LS_API_BASE);
	}
	return getApiBase();
}

export function getAuthToken(): string {
	if (typeof window === 'undefined') return '';
	return localStorage.getItem(LS_AUTH_TOKEN) || '';
}

export function setAuthToken(token: string | null | undefined): void {
	if (typeof window === 'undefined') return;
	if (token) {
		localStorage.setItem(LS_AUTH_TOKEN, token);
	} else {
		localStorage.removeItem(LS_AUTH_TOKEN);
	}
}

export function apiUrl(path: string, withAuthQuery = false): string {
	const base = getApiBase();
	const full = path.startsWith('http') ? path : `${base}${path.startsWith('/') ? '' : '/'}${path}`;
	if (!withAuthQuery) return full;
	const token = getAuthToken();
	if (!token) return full;
	const sep = full.includes('?') ? '&' : '?';
	return `${full}${sep}auth=${encodeURIComponent(token)}`;
}

let proxyInstalled = false;

export function installFetchProxy(): void {
	if (proxyInstalled || typeof window === 'undefined') return;
	proxyInstalled = true;

	const nativeFetch = window.fetch.bind(window);
	window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
		const rawUrl =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.pathname + input.search
					: input.url;

		const isRelativeApi =
			rawUrl.startsWith('/api/') ||
			(rawUrl.startsWith(window.location.origin + '/api/') &&
				window.location.origin !== getApiBase());

		if (isRelativeApi) {
			const relPath = rawUrl.startsWith(window.location.origin)
				? rawUrl.slice(window.location.origin.length)
				: rawUrl;
			const target = apiUrl(relPath);
			const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
			const token = getAuthToken();
			if (token && !headers.has('Authorization')) {
				headers.set('Authorization', `Bearer ${token}`);
			}
			return nativeFetch(target, { ...init, headers });
		}

		return nativeFetch(input, init);
	};

	// Route <a href="/api/..."> downloads (CSV logbook, SQLite backup, Pass PNG) to live API with ?auth=
	document.addEventListener(
		'click',
		(e) => {
			const target = e.target as HTMLElement | null;
			const anchor = target?.closest('a[href^="/api/"]') as HTMLAnchorElement | null;
			if (!anchor) return;
			const href = anchor.getAttribute('href');
			if (!href) return;
			e.preventDefault();
			window.open(apiUrl(href, true), '_blank', 'noopener');
		},
		true
	);
}
