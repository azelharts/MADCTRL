import { EditorStatus } from './EditorTools';

const actions = [
  ['prevStyle', 'Previous style', 'M5 5v14M19 5L9 12l10 7z'],
  ['btnPlayPause', 'Play selected style', 'M7 4v16l12-8z'],
  ['nextStyle', 'Next style', 'M19 5v14M5 5l10 7-10 7z'],
  ['shuffleStyle', 'Random style', 'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3'],
] as const;

export default function Stage() {
  return (
    <section className="stage" data-tour="preview" aria-label="Keyboard preview">
      <div className="stage-head">
        <div className="stage-title">
          <div className="stage-source">
            <span className="signal" aria-hidden="true"><i /><i /><i /><i /><i /></span>
            <span id="streamState">Local preview</span>
            <span id="fpsMeter" />
          </div>
          <div className="title-window">
            <h2 id="nowPlaying" aria-live="polite" aria-atomic="true" />
            <span className="outgoing-title" aria-hidden="true" />
            <i className="title-cursor" aria-hidden="true" />
          </div>
        </div>
        <div className="stage-readout">
          {actions.map(([id, label, path]) => (
            <button key={id} id={id} type="button" className="transport" title={label} aria-label={label}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
            </button>
          ))}
          <button id="btnStop" className="btn btn-small" disabled>Stop</button>
        </div>
      </div>
      <div className="stage-plate">
        <canvas id="dotField" aria-hidden="true" />
        <div className="keyboard-surface">
          <canvas id="preview" width={960} height={330} role="img" aria-label="MAD68 keyboard lighting preview" />
          <div id="paintKeys" className="hidden" role="group" aria-label="Keyboard editor" />
        </div>
      </div>
      <EditorStatus />
      <div id="devicePrompt" className="device-prompt">
        <svg className="plug-drawing" width="44" height="36" viewBox="0 0 44 36" stroke="currentColor" strokeWidth="1.65" fill="none" aria-hidden="true">
          <path d="M0 24h7l5-5h6l5 5v4l-5 5h-6l-5-5H0m19-8 4-4 4 4-4 4M44 8h-5l-4-4h-6l-4 4v4l5 5h5l4-4h5" />
          <path d="m14 13-4-4m10 2V5M30 24v6m6-8 4 4" stroke="var(--hot)" />
        </svg>
        <div className="prompt-copy" role="status">
          <strong id="promptHeading">Preview mode</strong>
          <span id="promptDetail">Connect a keyboard to send lighting.</span>
        </div>
        <div id="layoutPicker">
          <select id="previewLayout" aria-label="Preview layout" defaultValue="68">
            <option value="60">60% · 61 keys</option>
            <option value="68">65% · 68 keys</option>
            <option value="75">75% · 84 keys</option>
            <option value="100">100% · 104 keys</option>
          </select>
        </div>
        <button id="promptConnect" type="button" className="btn btn-small">Connect</button>
      </div>
      <div className="stage-foot">
        <p id="status" className="status" role="status" />
        <span id="saveInfo" className="save-info" aria-live="polite" />
      </div>
    </section>
  );
}
