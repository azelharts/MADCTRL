import { defineConfig, loadEnv } from 'vite';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { pageInfo, pages, type Page } from './src/routes';

function renderPage(template: string, origin: string, page: Page) {
  const { title, description, path } = pageInfo[page];
  const canonical = origin + path;
  const head = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<meta name="robots" content="${page === 'saved' ? 'noindex' : 'index'}, follow">`,
    `<link rel="canonical" href="${canonical}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:image" content="${origin}/assets/og-image.png">`,
    `<meta property="og:url" content="${canonical}">`,
  ].join('\n  ');
  const intro = `<div id="root"><main class="studio-intro"><h1>${title}</h1><p>${description}</p>
    <noscript>Enable JavaScript to use the lighting controls.</noscript>
    <nav><a href="/">Style library</a> · <a href="/animator/">Animator</a> · <a href="/setup/">Setup guide</a> · <a href="/privacy/">Privacy policy</a></nav>
  </main></div>`;
  return template.replace('<title>MADCTRL</title>', head).replace('<div id="root"></div>', intro);
}

const policy = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "worker-src 'self' blob:",
  "connect-src 'self' http://127.0.0.1:8765", "base-uri 'none'", "object-src 'none'",
  "form-action 'none'",
].join('; ');

const headers = {
  'Content-Security-Policy': policy + "; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), hid=(self)',
};

export default defineConfig(({ mode, command }) => {
  const site = loadEnv(mode, process.cwd(), 'MADCTRL_').MADCTRL_STUDIO_URL;
  const url = site ? new URL(site) : null;
  if (url && (url.protocol !== 'https:' || url.href !== url.origin + '/' || !/^[a-z0-9.-]+$/i.test(url.hostname))) {
    throw new Error('MADCTRL_STUDIO_URL must be the HTTPS origin of the production studio.');
  }
  // The portable executable trusts only its embedded production origin.
  const tray = join(process.cwd(), 'artifacts/windows/MADCTRL-Tray.exe');
  const includeTray = command === 'build' && url?.origin === 'https://madctrl.pages.dev' && existsSync(tray);
  return {
    define: {
      'import.meta.env.MADCTRL_STUDIO_URL': JSON.stringify(url?.origin || ''),
      'import.meta.env.MADCTRL_PORTABLE_TRAY': JSON.stringify(includeTray),
    },
    preview: { headers },
    plugins: [react(), tailwindcss(), {
      name: 'studio-response-policy',
      apply: 'build',
      transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
          { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
        ];
      },
      generateBundle() {
        const lines = Object.entries(headers).map(([key, value]) => '  ' + key + ': ' + value);
        this.emitFile({ type: 'asset', fileName: '_headers', source: ['/*', ...lines, ''].join('\n') });
      },
    }, {
      name: 'studio-daemon-origin',
      apply: 'build',
      writeBundle({ dir }) {
        if (!url) return;
        const path = join(dir!, 'background', 'MADCTRL-Background-Daemon.zip');
        if (includeTray) copyFileSync(tray, join(dir!, 'background', 'MADCTRL-Tray.exe'));
        const files = unzipSync(readFileSync(path));
        files['studio-url.txt'] = strToU8(url.href);
        writeFileSync(path, zipSync(files));
      },
    }, {
      name: 'studio-deep-links',
      enforce: 'post',
      generateBundle(_, bundle) {
        const html = bundle['index.html'];
        if (html?.type !== 'asset') this.error('Missing studio HTML');
        const origin = url?.origin ?? 'https://madctrl.pages.dev';
        const template = String(html.source);
        html.source = renderPage(template, origin, 'styles');
        for (const route of Object.keys(pages) as Page[]) {
          this.emitFile({ type: 'asset', fileName: route + '/index.html', source: renderPage(template, origin, route) });
        }
        this.emitFile({ type: 'asset', fileName: 'presets/index.html', source: html.source });
        const urls = (Object.keys(pages) as Page[]).filter(page => page !== 'saved')
          .map(page => `  <url><loc>${origin}${pageInfo[page].path}</loc></url>`);
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', '',
        ].join('\n') });
        this.emitFile({ type: 'asset', fileName: 'robots.txt',
          source: `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n` });
      },
    }],
    server: { host: '127.0.0.1', port: 5173 },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: ['index.html', '404.html'],
        output: { manualChunks: { react: ['react', 'react-dom/client'], motion: ['gsap'] } },
      },
    },
  };
});
