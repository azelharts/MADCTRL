import { useState } from 'react';
import { LIMIT } from '../../engine/loops';

/** Switch between the two editing panes when there is no room for a side panel. */
export function EditorPaneSwitch() {
  const [settings, setSettings] = useState(false);
  return (
    <div className="editor-panes" role="group" aria-label="Animator panels">
      <button type="button" id="showTimeline" aria-pressed={!settings} aria-controls="timeline"
        onClick={() => setSettings(false)}>Timeline</button>
      <button type="button" id="showInspector" aria-pressed={settings} aria-controls="workbench"
        onClick={() => setSettings(true)}>Project settings</button>
    </div>
  );
}

function FrameTiming() {
  return (
    <div className="frame-timing">
      <label htmlFor="frameDuration">Duration</label>
      <div className="duration-stepper">
        <button id="shortenFrame" type="button" aria-label="Shorten by 10 milliseconds">−</button>
        <input type="number" id="frameDuration" aria-label="Selected frame duration in milliseconds"
          aria-describedby="timingNotice" min={50} max={1000} step={10} inputMode="numeric" />
        <span aria-hidden="true">ms</span>
        <button id="lengthenFrame" type="button" aria-label="Lengthen by 10 milliseconds">+</button>
      </div>
      <button id="applyDuration" type="button" title="Use this duration for every frame in this track">Apply to all</button>
    </div>
  );
}

function PlaybackControls() {
  return (
    <div className="tool-row">
      <button type="button" id="undoLoop" disabled>Undo</button>
      <button type="button" id="redoLoop" disabled>Redo</button>
      <button type="button" id="previewLoop" aria-pressed="false">
        <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d="M5 3v14l11-7z" /><path d="M4 3h4v14H4zm8 0h4v14h-4z" />
        </svg>
        <span>Play loop</span>
      </button>
    </div>
  );
}

export default function Timeline() {
  return (
    <section id="timeline" className="hidden" aria-label="Animation timeline">
      <div className="timeline-controls">
        <div className="tool-heading">
          <h3><span id="timelineTitle">Main loop</span> <span id="framePosition" /></h3>
          <PlaybackControls />
        </div>
        <div className="timeline-meta">
          <div className="timing-info">
            <span className="micro" id="sequenceStats" />
            <span className="micro" id="frameLimit">{LIMIT} frames max</span>
          </div>
          <button id="selectFrames" type="button" aria-pressed="false">Select multiple</button>
        </div>
        <div className="timeline-options">
          <FrameTiming />
          <button id="panFrames" type="button" disabled aria-pressed="false" title="All frames fit in the timeline">
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M2 10h16M6 6l-4 4 4 4m8-8 4 4-4 4"/>
            </svg>
            Pan
          </button>
        </div>
      </div>
      <p role="status" className="note" id="timingNotice" />
      <div id="frames" aria-label="Animation frames" aria-describedby="frameHint" role="group" />
      <div className="tool-row frame-actions">
        <button type="button" id="addFrame">+ Frame</button>
        <button type="button" id="copyFrame" aria-keyshortcuts="Control+D Meta+D" title="Duplicate selected frames (Ctrl or Cmd + D)">Duplicate</button>
        <button type="button" id="removeFrame">Delete</button>
        <button type="button" id="timelineHelp" aria-label="Timeline shortcuts" popoverTarget="frameHint">
          <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="10" cy="10" r="8" /><path d="M7.5 8a2.5 2.5 0 1 1 4 2l-1.5 1v1M10 13v1.5" />
          </svg>
        </button>
        <button type="button" id="moveEarlier" aria-label="Move selected frames earlier" title="Move earlier">←</button>
        <button type="button" id="moveLater" aria-label="Move selected frames later" title="Move later">→</button>
      </div>
      <div id="frameHint" popover="auto" role="note" aria-label="Timeline shortcuts">
        <strong>Timeline shortcuts</strong>
        <dl>
          <dt>Preview</dt><dd>Drag the time ruler</dd>
          <dt>Reorder</dt><dd>Drag frames</dd>
          <dt>Select a range</dt><dd>Shift + click</dd>
          <dt>Duplicate</dt><dd>Ctrl or Cmd + D</dd>
          <dt>Undo</dt><dd>Ctrl or Cmd + Z</dd>
        </dl>
      </div>
    </section>
  );
}
