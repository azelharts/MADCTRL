export const pages = {
  styles: 'Style library',
  animator: 'Animator',
  saved: 'Saved presets',
  setup: 'Setup guide',
  privacy: 'Privacy policy',
} as const;

export type Page = keyof typeof pages;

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
  document.title = pages[page] + ' | MADCTRL';
}
