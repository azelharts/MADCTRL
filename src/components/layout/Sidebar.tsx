import SwitchDiagram from './SwitchDiagram.tsx';

const navigationIcons = {
  animator: 'M3 4h18v16H3z M3 8h18M3 16h18M8 4v4M16 4v4M8 16v4M16 16v4M11 10v4l3-2z',
  styles: 'M2 12h4l3-8 5 16 3-8h5',
  saved: 'M6 3h12v18l-6-4-6 4z',
  setup: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  privacy: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M9 12l2 2 4-5',
};

function NavigationIcon({ name }: { name: keyof typeof navigationIcons }) {
  return (
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      <path d={navigationIcons[name]} />
    </svg>
  );
}

export default function Sidebar() {
  return (
    <>
<div id="railBackdrop" className="rail-backdrop hidden" />
<aside className="rail" id="rail">
  <div className="rail-block">
    <div className="micro">Lighting modes</div>
    <nav className="tabs" role="tablist" aria-label="Lighting modes" aria-orientation="vertical" data-tour="modes">
      <button className="tab active" data-tab="styles" role="tab"><NavigationIcon name="styles" />Style library<span className="tab-count">346</span></button>
      <button className="tab" data-tab="animator" role="tab"><NavigationIcon name="animator" />Animator</button>
      <button className="tab" data-tab="saved" role="tab"><NavigationIcon name="saved" />Saved presets<span className="tab-count" id="savedCount">0</span></button>
    </nav>
  </div>
  <div className="rail-block rail-guides">
    <div className="micro">Guides</div>
    <nav className="tabs" aria-label="Guides">
      <button className="tab" type="button" data-subpage="setup"><NavigationIcon name="setup" />Setup guide</button>
      <button className="tab" type="button" data-subpage="privacy"><NavigationIcon name="privacy" />Privacy policy</button>
    </nav>
  </div>
  <SwitchDiagram />
  <div className="rail-tools" data-tour="help">
    <div className="micro">Resources</div>
    <button id="btnTour" className="side-tool" type="button">Interactive tutorial</button>
    <button id="btnHelp" className="side-tool" type="button">FAQ &amp; setup</button>
    <button id="btnFeedback" className="side-tool" type="button">Send feedback</button>
    <a className="kofi-btn" href="https://ko-fi.com/azelharts" target="_blank" rel="noopener noreferrer">
      <span>Support on Ko-fi</span><span aria-hidden="true">↗</span>
    </a>
  </div>
</aside>
    </>
  );
}
