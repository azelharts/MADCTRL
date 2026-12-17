import Header from './layout/Header.tsx';
import Sidebar from './layout/Sidebar.tsx';
import LeftColumn from './studio/LeftColumn.tsx';
import RightColumn from './studio/RightColumn.tsx';
import GuidesSubpage from './guides/GuidesSubpage.tsx';
import StudioFooter from './layout/StudioFooter.tsx';
import ColorPickerPopover from './modals/ColorPickerPopover.tsx';
import SavePresetModal from './modals/SavePresetModal.tsx';
import HelpModal from './modals/HelpModal.tsx';
import FeedbackModal from './modals/FeedbackModal.tsx';
import TourOverlay from './tour/TourOverlay.tsx';

/**
 * Static studio DOM shell. Native IDs/classes are preserved so the imperative
 * WebHID/rendering controller (engine) can bind to them after mount.
 */
export default function StudioShell() {
  return (
    <div>
      <a className="skip-link" href="#workbench">Skip to controls</a>
      <h1 className="sr-only">MADCTRL — local WebHID lighting driver for MADLIONS keyboards</h1>
      <noscript>
        MADCTRL needs JavaScript and WebHID to control your keyboard. Open it in Chrome or Edge with JavaScript enabled.
      </noscript>
      <Header />
      <div className="frame">
        <Sidebar />
        <main className="desk" id="desk">
          <LeftColumn />
          <RightColumn />
          <GuidesSubpage />
          <StudioFooter />
        </main>
      </div>
      <aside id="studioNotice" className="studio-notice" hidden>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8m-4-4v4M6 10h3l2-4 3 8 2-4h2" />
        </svg>
        <div role="status" aria-live="polite" aria-atomic="true"><strong id="noticeTitle" /><p id="noticeMessage" /></div>
        <button type="button" id="closeNotice" aria-label="Dismiss status">×</button>
      </aside>
      <ColorPickerPopover />
      <SavePresetModal />
      <HelpModal />
      <FeedbackModal />
      <TourOverlay />
    </div>
  );
}
