import { AnimatorInspector } from './Animator';

export default function RightColumn() {
  return (
    <>
<div className="desk-right">
  <section className="workbench controls" id="workbench">
    <div id="protoWarn" className="warn hidden">
      <strong>Unrecognised firmware protocol.</strong>
      <span id="protoWarnText" />
      <button id="btnRecheckProtocol" type="button" className="btn btn-small">Check protocol again</button>
    </div>
    <div className="tab-panel active" id="tab-styles">
      <div className="panel-head">
        <h2>Style library</h2>
        <div className="panel-head-actions">
          <button id="btnOpenSavePreset" className="btn btn-small" type="button" disabled><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" /></svg>Save preset</button>
        </div>
      </div>
      <div className="style-filters">
        <div className="style-query">
          <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="10" cy="10" r="6.5" /><path d="M15 15l6 6" />
          </svg>
          <input id="styleSearch" type="search" aria-label="Search styles" placeholder="Search styles or families" />
        </div>
        <div className="field">
          <label className="sr-only" htmlFor="styleFamilyBtn">Collection</label>
          <select id="styleFamily" className="native-color-hidden" aria-hidden="true" tabIndex={-1} />
          <button type="button" id="styleFamilyBtn" className="custom-select-btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="collectionMenu">
            <span id="styleFamilyBtnIcon" className="opt-icon" aria-hidden="true" />
            <span id="styleFamilyBtnLabel" className="custom-select-label">All styles</span>
            <svg className="custom-select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          <div id="collectionMenu" className="collection-menu hidden" role="listbox" aria-label="Collections" />
        </div>
      </div>
      <div className="style-list-wrap">
        <div className="style-list-head">
          <span className="micro">Results</span>
          <span id="styleCount" className="micro muted" role="status">(0 of 0)</span>
        </div>
        <select id="styleSelect" className="style-list native-color-hidden" size={14} aria-hidden="true" tabIndex={-1} />
        <div id="styleCustomList" className="style-custom-list" role="listbox" tabIndex={0} aria-label="Style list" />
      </div>
      <p id="styleHint" className="note" />
    </div>
    <div className="tab-panel" id="tab-saved">
      <div className="panel-head">
        <h2>Saved presets</h2>
        <span id="savedMeta" className="micro">0 saved</span>
      </div>
      <div className="saved-filters">
        <input type="search" id="savedSearch" aria-label="Search saved presets" placeholder="Search presets" />
        <select id="savedType" aria-label="Preset type">
          <option value="all">All types</option>
          <option value="styles">Styles</option>
          <option value="animator">Animator</option>
        </select>
      </div>
      <div id="savedPresetList" className="library-list" role="list" />
      <p id="savedHint" role="status" className="note">Saved presets are stored in this browser's local storage.</p>
    </div>
    <AnimatorInspector />
    <div className="workbench-actions" aria-label="Lighting actions">
      <section className="daemon-dock" id="daemonDock" aria-label="Background playback">
        <div><span id="bgStatus">Daemon: idle</span><button type="button" data-subpage="setup">Setup guide</button></div>
        <aside id="bgDirtyNotice" className="pending-background hidden" role="status">
          <div><strong>Background needs an update</strong><p>Run again to keep these changes after closing the tab.</p></div>
          <button id="btnDismissBgNotice" type="button" aria-label="Dismiss notification">×</button>
        </aside>
        <div className="daemon-buttons">
          <button id="btnBackground" className="btn btn-primary" disabled>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4m-2-9V7l5 2.5z"/></svg>
            <span>Run in background</span>
          </button>
          <button id="btnBackgroundStop" className="btn" title="Stop the background daemon">Stop</button>
        </div>
      </section>
    </div>
  </section>
</div>
    </>
  );
}
