import { expect, test } from '@playwright/test';

test.describe('Swaroop Study Hall E2E', () => {
	test('Homepage renders hero, shift plans, and separate navigation links', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { name: /Focused Silence/i })).toBeVisible();
		await expect(page.getByRole('link', { name: /Open 135-Seat Booking Map/i })).toBeVisible();
		await expect(page.getByRole('link', { name: /Book a Seat/i })).toBeVisible();
		await expect(page.getByRole('link', { name: /User Portal/i })).toBeVisible();
	});

	test('Booking map renders 135 Study Hall desks only and animates on selection', async ({ page }) => {
		await page.goto('/book');

		const desks = page.locator('svg[aria-label*="135-Desk"] g[role="button"]');
		await expect(desks).toHaveCount(135);

		// Verify no reception/waiting zone exists
		await expect(page.locator('select[aria-label="Filter by zone"] option[value="zone-e"]')).toHaveCount(0);

		// Select first available desk (S-001) and verify selection animation class + checkout update
		const firstDesk = page.locator('g[aria-label^="Desk S-001,"]');
		await firstDesk.click();
		await expect(firstDesk).toHaveClass(/seat-node-selected/);
		await expect(page.getByRole('heading', { name: 'Desk S-001' })).toBeVisible();
	});

	test('Strict validation rejects dummy phone, weak password, and past dates', async ({ request }) => {
		const badPhone = await request.post('/api/bookings', {
			data: {
				seatId: 'S-001',
				shift: 'fullday',
				planType: 'monthly',
				memberName: 'Test Student',
				memberPhone: '9999999999'
			}
		});
		expect(badPhone.status()).toBe(400);

		const badPw = await request.post('/api/auth', {
			data: {
				action: 'signup',
				name: 'Test Student',
				phone: '9848012345',
				password: 'weak'
			}
		});
		expect(badPw.status()).toBe(400);

		const badDate = await request.post('/api/bookings', {
			data: {
				seatId: 'S-001',
				shift: 'fullday',
				planType: 'monthly',
				startDate: '2020-01-01',
				memberName: 'Test Student',
				memberPhone: '9848012345'
			}
		});
		expect(badDate.status()).toBe(400);
	});

	test('Booking creates Barcode Entry Pass PNG and renders pass page', async ({ request, page }) => {
		const res = await request.post('/api/bookings', {
			data: {
				seatId: 'S-003',
				shift: 'fullday',
				planType: 'monthly',
				memberName: 'Playwright Aspirant',
				memberPhone: '9848012345'
			}
		});
		expect(res.status()).toBe(201);
		const payload = await res.json();
		const code = payload.booking.booking_code;

		const pngRes = await request.get(`/api/pass/${code}`);
		expect(pngRes.status()).toBe(200);
		expect(pngRes.headers()['content-type']).toContain('image/png');

		await page.goto(`/pass/${code}`);
		await expect(page.getByText('Playwright Aspirant')).toBeVisible();
		await expect(page.getByText('S-003')).toBeVisible();
	});

	test('User Portal and Admin Console render cleanly', async ({ page }) => {
		await page.goto('/user');
		await expect(page.getByRole('heading', { name: /Create Your Study Hall Account/i })).toBeVisible();

		await page.goto('/admin');
		await expect(page.locator('h1')).toBeVisible();
	});
});
