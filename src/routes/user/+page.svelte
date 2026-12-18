<script lang="ts">
	import SignupPage from '../signup/+page.svelte';
	import type { PageProps } from './$types';

	let props: PageProps = $props();
</script>

<SignupPage {...props as any} />
