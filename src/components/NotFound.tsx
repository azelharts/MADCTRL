import DaemonLink from './layout/DaemonLink';
import { useEffect, useState } from 'react';

const MOON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z" />
  </svg>
);
const SUN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8" />
  </svg>
);

function initialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem('mad68-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch (_) { /* storage may be unavailable */ }
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export default function NotFound({ path }: { path: string }) {
  const [theme, setTheme] = useState<'dark' | 'light'>(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.add('doc-html');
    document.body.classList.add('doc-page');
    try { localStorage.setItem('mad68-theme', theme); } catch (_) { /* noop */ }
    return () => {
      document.documentElement.classList.remove('doc-html');
      document.body.classList.remove('doc-page');
    };
  }, [theme]);

  useEffect(() => {
    document.title = 'Page not found | MADCTRL';
    window.MadAscii?.mountAll();
  }, []);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  const shownPath = path.length > 68 ? path.slice(0, 65) + '…' : path;

  return (
    <div className="notfound-page">
      <header className="masthead">
        <div className="masthead-inner">
          <a className="brand-home" href="/" aria-label="MADCTRL home">
            <img src="/assets/logo.svg" alt="" width={22} height={22} aria-hidden="true" />
            <span className="brand-word">MADCTRL</span>
          </a>
          <div className="mast-actions">
            <DaemonLink />
            <button
              className="icon-btn"
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label="Switch theme"
            >
              {theme === 'dark' ? SUN : MOON}
            </button>
          </div>
        </div>
      </header>
      <main className="notfound-main">
        <pre
          className="notfound-ascii ascii-art"
          data-ascii-text="404"
          data-ascii-sx="2"
          data-ascii-sy="3"
          data-ascii-ratio="0.06"
          aria-hidden="true"
        />
        <div className="lost-route">
          <div className="micro">Error 404</div>
          <h1 className="notfound-title">Page not found</h1>
          <p className="notfound-sub">There is no page at <code>{shownPath}</code>.</p>
          <a className="btn btn-primary" href="/">&larr; Back to studio</a>
        </div>
      </main>
      <footer className="colophon notfound-colophon">
        <span>Lighting studio</span>
        <span>WebHID &nbsp; / &nbsp; Chrome &amp; Edge</span>
      </footer>
    </div>
  );
}
