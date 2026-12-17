export const pages = {
  styles: 'Style library',
  animator: 'Animator',
  saved: 'Saved presets',
  setup: 'Setup guide',
  privacy: 'Privacy policy',
} as const;

export type Page = keyof typeof pages;

export const pageInfo = {
  styles: {
    path: '/',
    title: 'MADCTRL | RGB lighting for MADLIONS keyboards',
    description: 'Preview 346 RGB styles, create reactive lighting and control supported MADLIONS keyboards over WebHID. Try the studio without a keyboard or an account.',
  },
  animator: {
    path: '/animator/',
    title: 'Keyboard RGB animator | MADCTRL',
    description: 'Paint per-key lighting, import a GIF and build loops of up to 96 frames. Add custom typing effects and preview them on a 68-key keyboard.',
  },
  saved: {
    path: '/saved/',
    title: 'Saved presets | MADCTRL',
    description: 'Manage lighting styles and editable animations saved in this browser.',
  },
  setup: {
    path: '/setup/',
    title: 'Connect a MADLIONS keyboard and set up Windows playback | MADCTRL',
    description: 'Connect a compatible keyboard over USB in Chrome or Edge, troubleshoot WebHID and set up the optional Windows tray app.',
  },
  privacy: {
    path: '/privacy/',
    title: 'Privacy and local data storage | MADCTRL',
    description: 'Find out how MADCTRL handles keyboard access, local presets, GIF files and the Windows tray app. Learn how to clear your data.',
  },
} as const;

export function readRoute(path = location.pathname): Page | null {
  if (path === '/' || path === '/index.html') return 'styles';
  const slug = /^\/([a-z]+)(?:\/index\.html|\/)?$/.exec(path)?.[1];
  if (slug === 'presets') return 'styles';
  return slug && Object.hasOwn(pages, slug) ? slug as Page : null;
}

export function visit(page: Page, push = true) {
  if (/^\/presets(?:\/index\.html|\/)?$/.test(location.pathname)) {
    history.replaceState(null, '', '/styles' + location.search + location.hash);
  }
  if (push && readRoute() !== page) history.pushState(null, '', '/' + page);
  const info = pageInfo[page];
  document.title = info.title;
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = new URL(info.path, canonical.href).href;
  for (const [selector, value] of [
    ['name="description"', info.description],
    ['name="robots"', page === 'saved' ? 'noindex, follow' : 'index, follow'],
    ['property="og:title"', info.title],
    ['property="og:description"', info.description],
    ['property="og:url"', canonical?.href],
  ]) {
    if (value) document.querySelector('meta[' + selector + ']')?.setAttribute('content', value);
  }
}
