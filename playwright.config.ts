import { defineConfig } from '@playwright/test';

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:3199';

export default defineConfig({
	testDir: './tests',
	timeout: 30_000,
	retries: 0,
	use: {
		baseURL,
		headless: true,
		viewport: { width: 1280, height: 800 }
	},
	webServer: process.env.BASE_URL
		? undefined
		: {
				command: 'node build/index.js',
				port: 3199,
				env: {
					PORT: '3199',
					HOST: '127.0.0.1'
				},
				reuseExistingServer: true
			}
});
