import DaemonLink from './DaemonLink';

export default function Header() {
  return (
    <>
<header className="masthead">
  <div className="masthead-inner">
    <button id="btnMenu" className="icon-btn menu-btn" type="button" aria-label="Open navigation menu" aria-expanded="false" aria-controls="rail">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
    </button>
    <div className="brand">
      <img src="/assets/logo.svg" alt="" width="24" height="24" className="h-6 w-6 shrink-0" aria-hidden="true" />
      <span className="brand-word">MADCTRL</span>
    </div>
    <div className="device-info">
      <span id="brandModel">Preview mode</span>
      <span id="connHint">Disconnected</span>
    </div>
    <div className="mast-actions">
      <DaemonLink />
      <button id="themeToggle" className="icon-btn" type="button" title="Switch theme" aria-label="Switch theme" />
      <button id="btnConnect" className="connection-switch" aria-describedby="connHint" type="button" aria-pressed="false" title="Connect keyboard" data-tour="connect">
        <span className="conn-indicator" aria-hidden="true" />
        <span className="conn-copy">
          <span id="devicePill" className="conn-state">Connect keyboard</span>
        </span>
        <svg className="conn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true"><path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0z" /><path d="M12 17v5" /></svg>
      </button>
    </div>
  </div>
</header>
    </>
  );
}
