import { defineConfig } from 'astro/config';

// The deploy workflow sets BASE_PATH because a Pages project site lives under /<repo>/.
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://siiick-brain.github.io',
  base: process.env.BASE_PATH ?? '/',
  output: 'static',
  trailingSlash: 'ignore',
  build: { inlineStylesheets: 'always' },
});
