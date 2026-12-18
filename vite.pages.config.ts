import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
	root: path.resolve(import.meta.dirname, 'pages'),
	base: '/study_hall/',
	plugins: [tailwindcss(), svelte()],
	resolve: {
		alias: {
			'#lib': path.resolve(import.meta.dirname, 'src/lib')
		}
	},
	build: {
		outDir: path.resolve(import.meta.dirname, 'dist-pages'),
		emptyOutDir: true
	}
});
