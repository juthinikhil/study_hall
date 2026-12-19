import '../src/routes/layout.css';
import { mount } from 'svelte';
import { installFetchProxy } from './api';
import App from './App.svelte';

installFetchProxy();

mount(App, {
	target: document.getElementById('app')!
});
