const tools = [
  ['select', 'Select', 'M4 3l15 9-7 1.5L9 20z M13 14l5 6'],
  ['brush', 'Brush', 'M8 14L18 3q3-2 3 1L11 16M9 14c-6-2-3 5-7 6 8 2 12-3 7-6z'],
  ['gradient', 'Gradient', 'M3 5h18v14H3z M6 6v12m3-12v12m4-12v12m5-12v12'],
  ['erase', 'Eraser', 'M9 19l-6-6L14 2l7 7-10 10H9z M7 9l7 7m-4 3h11'],
] as const;

export function EditorTools() {
  return (
    <div id="editorBar" hidden>
      <div className="editor-row">
        <div className="tool-row paint-modes" role="group" aria-label="Editing tool">
          {tools.map(([id, name, path]) => (
            <button type="button" id={id + 'Keys'} key={id} aria-pressed={id === 'select'} title={name}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
              {name}
            </button>
          ))}
        </div>
        <span className="micro" id="testSignal" hidden>Test mode · edits locked</span>
        <button type="button" id="testReaction" aria-pressed="false" aria-controls="paintKeys">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <rect x="2" y="5" width="20" height="14" rx="2" /><path d="M5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M8 15h8" />
          </svg>
          <span>Test keys</span>
        </button>
      </div>
      <div className="editor-help">
        <span id="paintHint" role="status" />
        <button type="button" id="deselectKeys" hidden>Deselect</button>
        <button type="button" id="cancelPick" hidden>Cancel</button>
      </div>
    </div>
  );
}

export function DepthControl({ id }: { id: 'styleDepth' | 'loopDepth' }) {
  return (
    <div className="field depth-control">
      <label htmlFor={id}>Background trigger <output id={id + 'Value'}>2.0 mm</output></label>
      <input type="range" id={id} min={20} max={400} step={10} defaultValue={200} />
      <p className="note">The focused studio follows registered keystrokes. Increase travel to ignore light touches outside the studio. The daemon always uses this depth. Run again after changes.</p>
    </div>
  );
}
