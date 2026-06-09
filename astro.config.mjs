// astro.config.mjs — STACK Kanban on Astro 5 + Tailwind v4, deployed to Cloudflare Pages.
//
// We ship a fully static site. Cloudflare Pages serves `dist/` as static
// assets — no Node runtime needed in production. (If we ever need
// server-rendered routes, add `@astrojs/cloudflare` and flip to
// `output: 'server'`.)
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://kanbanboardfree.xyz',
  output: 'static',
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/app'),
      changefreq: 'weekly',
      priority: 0.7,
      lastmod: new Date('2026-06-07'),
    }),
  ],
  build: {
    assets: 'kbf',
    inlineStylesheets: 'auto',
  },
  vite: {
    cssMinify: 'esbuild',
    plugins: [tailwindcss()],
    server: { host: true },
    resolve: {
      alias: {
        '~': '/src',
      },
    },
  },
  server: { host: true, port: 4321 },
  devToolbar: { enabled: false },
  trailingSlash: 'ignore',
});
