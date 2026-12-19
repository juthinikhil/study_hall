import { expect, test } from '@playwright/test';

test.describe('Study Hall Booking E2E', () => {
	test('Homepage renders auth portal and /book redirects guests to /', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('button', { name: /User Sign Up/i })).toBeVisible();
		await expect(page.getByRole('button', { name: /User Login/i })).toBeVisible();

		await page.goto('/book');
		await expect(page).toHaveURL(/\/$/);
	});

	test('Seats API returns exactly 135 Study Hall desks only', async ({ request }) => {
		const res = await request.get('/api/seats');
		expect(res.status()).toBe(200);
		const payload = await res.json();
		expect(payload.total).toBe(135);
		expect(payload.seats).toHaveLength(135);
		expect(payload.seats.some((s: { zone: string }) => s.zone === 'zone-e')).toBe(false);
	});

	test('Unauthenticated booking, pass & waitlist endpoints return 401', async ({ request }) => {
		const booking = await request.post('/api/bookings', {
			data: {
				seatId: 'S-003',
				shift: 'fullday',
				planType: 'monthly',
				memberName: 'Playwright Aspirant',
				memberPhone: '9848012345'
			}
		});
		expect(booking.status()).toBe(401);

		const pass = await request.get('/api/pass/SSH-2612-6593');
		expect(pass.status()).toBe(401);

		const lookup = await request.get('/api/bookings?code=SSH-2612-6593');
		expect(lookup.status()).toBe(401);

		const waitlist = await request.get('/api/waitlist');
		expect(waitlist.status()).toBe(401);
	});

	test('Admin-only endpoints reject unauthenticated requests with 403', async ({ request }) => {
		for (const path of ['/api/admin/backups', '/api/admin/audit', '/api/admin/waitlist']) {
			const res = await request.get(path);
			expect(res.status()).toBe(403);
		}
	});

	test('User Portal and Admin Console render cleanly', async ({ page }) => {
		await page.goto('/user');
		await expect(page.getByRole('heading', { name: /Create Your Study Hall Account/i })).toBeVisible();

		await page.goto('/signup');
		await expect(page.getByRole('heading', { name: /Create Your Study Hall Account/i })).toBeVisible();

		await page.goto('/admin');
		await expect(page.locator('h1')).toBeVisible();
	});
});
