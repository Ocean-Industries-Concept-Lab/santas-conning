import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
  preprocess: vitePreprocess(),
  compilerOptions: {
    // OpenBridge buttons are real buttons inside their shadow DOM, so the a11y checks for plain elements do not apply
    warningFilter: w => !(w.code.startsWith('a11y_') && /<obc-/.test(w.frame ?? ''))
  }
};
