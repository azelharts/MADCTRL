import { useEffect, useRef } from 'react';

const tools = [
  ['select', 'Select', 'Click or drag to select keys. Switch to Brush or Gradient to paint.', 'M4 3l15 9-7 1.5L9 20z M13 14l5 6'],
  ['brush', 'Brush', 'Drag to paint, or use the arrow keys and Space.', 'M8 14L18 3q3-2 3 1L11 16M9 14c-6-2-3 5-7 6 8 2 12-3 7-6z'],
  ['gradient', 'Gradient', 'Drag across keys or choose two endpoints.', 'M3 5h18v14H3z M6 6v12m3-12v12m4-12v12m5-12v12'],
  ['erase', 'Eraser', 'Drag to erase and reveal the layers below.', 'M9 19l-6-6L14 2l7 7-10 10H9z M7 9l7 7m-4 3h11'],
  ['test', 'Test keys', 'Try your loop and key tracks. Esc returns to editing.', 'M2 5h20v14H2z M5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M8 15h8'],
] as const;

export function EditorTools() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !bar.current?.getClientRects().length) return;
      bar.current.dataset.dismissed = 'true';
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, []);

  function resetTip() {
    if (bar.current) delete bar.current.dataset.dismissed;
  }

  return (
    <div id="editorBar" hidden ref={bar} role="group" aria-label="Editing tools">
      {tools.map(([id, name, hint, path]) => (
        <div className="editor-tool" key={id} onPointerEnter={resetTip} onFocus={resetTip}>
          <button type="button" id={id === 'test' ? 'testReaction' : id + 'Keys'}
            aria-pressed={id === 'select'} aria-controls="paintKeys" aria-describedby={id + 'Tip'}>
            <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
            <span>{name}</span>
          </button>
          <span className="tool-tip" id={id + 'Tip'} role="tooltip">
            <strong aria-hidden="true">{name}</strong>{hint}
          </span>
        </div>
      ))}
    </div>
  );
}

export function EditorStatus() {
  return (
    <div className="editor-help">
      <span className="micro" id="testSignal" hidden>Test mode · edits locked</span>
      <span id="paintHint" role="status" />
      <button type="button" id="deselectKeys" hidden>Deselect</button>
      <button type="button" id="cancelPick" hidden>Cancel</button>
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
