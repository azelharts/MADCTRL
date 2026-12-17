import { defineConfig, loadEnv } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { pages } from './src/routes';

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

export default defineConfig(({ mode }) => {
  const site = loadEnv(mode, process.cwd(), 'MADCTRL_').MADCTRL_STUDIO_URL;
  const url = site ? new URL(site) : null;
  if (url && (url.protocol !== 'https:' || url.href !== url.origin + '/' || !/^[a-z0-9.-]+$/i.test(url.hostname))) {
    throw new Error('MADCTRL_STUDIO_URL must be the HTTPS origin of the production studio.');
  }
  return {
    define: { 'import.meta.env.MADCTRL_STUDIO_URL': JSON.stringify(url?.origin || '') },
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
        for (const route of [...Object.keys(pages), 'presets']) {
          this.emitFile({ type: 'asset', fileName: route + '/index.html', source: html.source });
        }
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
