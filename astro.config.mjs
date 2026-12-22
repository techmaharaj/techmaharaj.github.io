import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://techmaharaj.in',
  output: 'static',
  integrations: [sitemap({ filter: (page) => !page.includes('/404') })],
  image: {
    // The headshot is fetched from Google Drive at build time and served from the site, resized.
    domains: ['drive.google.com', 'lh3.googleusercontent.com'],
  },
});
