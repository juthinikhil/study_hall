import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			csrf: {
				trustedOrigins: [
					'https://juthinikhil.github.io',
					'http://localhost:5173',
					'http://127.0.0.1:5173',
					'http://localhost:4173',
					'http://127.0.0.1:4173'
				]
			},
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({
				out: 'build'
			})
		})
	]
});
