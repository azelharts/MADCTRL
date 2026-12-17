import Timeline, { EditorPaneSwitch } from './Timeline';
import { DepthControl, EditorTools } from './EditorTools';
import Stage from './Stage.tsx';

const sections = [
  ['controls', 'Controls'],
  ['palette', 'Palette'],
  ['calibration', 'Calibration'],
  ['device', 'Keyboard'],
] as const;

export default function LeftColumn() {
  return (
<div className="desk-left">
  <Stage />
  <EditorPaneSwitch />
  <div className="animation-bench">
    <EditorTools />
    <Timeline />
  </div>
  <div className="adjustments">
    <div className="adjustment-nav" role="group" aria-label="Adjustments">
      {sections.map(([id, name]) => (
        <button type="button" key={id} data-section={id} aria-controls={'settings-' + id}
          aria-pressed={id === 'controls'}>
          {name}
          {id === 'palette' && <span id="paletteSample" aria-hidden="true" />}
        </button>
      ))}
    </div>
  <section className="playback-panel" id="settings-controls" data-tour="controls">
    <div className="bench-top">
      <div className="field field-brightness">
        <label htmlFor="brightness" data-help="Master output brightness. 100% uses the keyboard's maximum safe brightness (210).">Brightness <span id="brightnessVal">100%</span></label>
        <input id="brightness" type="range" min={0} max={100} step={1} defaultValue={100} />
      </div>
      <div className="field field-fps">
        <label htmlFor="fps" data-help="Target output rate. The measured rate depends on USB throughput and load. The local preview also follows your display refresh rate.">Target FPS <span id="fpsVal">60 fps</span></label>
        <input id="fps" type="range" min={15} max={90} step={5} defaultValue={60} />
      </div>
      <div className="field field-smooth">
        <label htmlFor="smoothing" data-help="Blends each frame with the previous one to soften fast motion. 0% keeps the original crisp animation.">Frame smoothing <span id="smoothingVal">0%</span></label>
        <input id="smoothing" type="range" min={0} max={90} step={5} defaultValue={0} />
      </div>
    </div>
    <div id="styleControls" className="context-controls hidden">
      <div className="micro section-title">Style controls</div>
      <label className="checkbox-line">
        <input id="keepStylePreset" type="checkbox" />
        <span>Keep settings when switching styles</span>
      </label>
      <div className="row-2" id="styleParamRow">
        <div className="field" id="playSpeedField">
          <label htmlFor="styleSpeed" data-help="Playback speed for the selected style. Each style starts with its own recommended speed."><span id="playSpeedLabel">Speed</span> <span id="styleSpeedVal">1.0×</span></label>
          <input id="styleSpeed" type="range" min="0.1" max={3} step="0.1" defaultValue={1} />
        </div>
        <div className="field" id="sharpField">
          <label htmlFor="sharpness" data-help="Boosts contrast and turns pixels darker than the cutoff completely off, making shapes on the keycaps clearer.">Sharpness <span id="sharpnessVal">35</span></label>
          <input id="sharpness" type="range" min={0} max={100} step={1} defaultValue={35} />
        </div>
      </div>
      <div className="field hidden" id="animDirectionField">
        <label htmlFor="animDirection" data-help="Direction of travel or rotation for animations that support a direction.">Direction</label>
        <select id="animDirection">
          <option value="lr">Left → right / clockwise</option>
          <option value="rl">Right → left / counter-clockwise</option>
          <option value="tb">Top → bottom</option>
          <option value="bt">Bottom → top</option>
        </select>
      </div>
      <div className="row-2 hidden" id="reactiveFields">
        <div className="field">
          <label htmlFor="typingDuration" data-help="How long a reactive press effect takes to play and fade completely away.">Effect duration <span id="typingDurationVal">0.65 s</span></label>
          <input id="typingDuration" type="range" min="0.15" max="1.5" step="0.05" defaultValue="0.65" />
        </div>
        <div className="field">
          <label htmlFor="typingIntensity" data-help="Brightness of the reactive press effect over the keyboard.">Effect intensity <span id="typingIntensityVal">100%</span></label>
          <input id="typingIntensity" type="range" min={20} max={150} step={5} defaultValue={100} />
        </div>
        <DepthControl id="styleDepth" />
        <p id="typingInfo" className="note">Type on your keyboard to see this effect. Keys stay dark between presses.</p>
      </div>
    </div>
  </section>
  <div className="palette-box hidden" id="settings-palette" data-tour="palette">
    <div className="palette-head">
      <span id="paletteStyleName" className="micro" />
      <div className="palette-controls">
        <div className="field field-inline">
          <label htmlFor="paletteCount" data-help="Number of palette colours used by the selected style. One colour gives monochrome.">Colours</label>
          <select id="paletteCount">
            <option value={1}>1 · mono</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
            <option value={4}>4</option>
            <option value={5}>5</option>
            <option value={6}>6</option>
          </select>
        </div>
        <div className="palette-actions">
          <button id="copyPalette" type="button" className="btn btn-quiet btn-small" title="Copy active hex colours">Copy palette</button>
          <button id="pastePalette" type="button" className="btn btn-quiet btn-small" aria-controls="pasteBox" aria-expanded="false">Paste</button>
          <button id="btnPaletteReset" className="btn btn-quiet btn-small" title="Restore this style's default palette">Style default</button>
        </div>
      </div>
    </div>
    <div id="pasteBox" hidden>
      <label htmlFor="paletteInput">Paste 1–6 hex colours, separated by commas or spaces</label>
      <div className="tool-row">
        <input id="paletteInput" type="text" placeholder="#FF6332, #23E8F9" maxLength={160} spellCheck="false" autoComplete="off" />
        <button id="applyPalette" type="button">Apply</button>
        <button id="cancelPalette" type="button">Cancel</button>
      </div>
      <p role="status" id="pasteMessage" className="note" />
    </div>
    <div className="palette-grid" id="paletteGrid">
      <div className="pal-item" data-pal={0}>
        <input id="pal0" type="color" className="native-color-hidden" defaultValue="#ff2d95" aria-label="Palette colour 1" />
        <button type="button" className="pal-swatch" data-color-target="pal0" aria-label="Edit palette colour 1"><span className="swatch-chip" /></button>
        <input id="palhex0" className="pal-hex" type="text" defaultValue="#ff2d95" maxLength={7} spellCheck="false" aria-label="Palette colour 1 hex" />
      </div>
      <div className="pal-item" data-pal={1}>
        <input id="pal1" type="color" className="native-color-hidden" defaultValue="#8e5cf7" aria-label="Palette colour 2" />
        <button type="button" className="pal-swatch" data-color-target="pal1" aria-label="Edit palette colour 2"><span className="swatch-chip" /></button>
        <input id="palhex1" className="pal-hex" type="text" defaultValue="#8e5cf7" maxLength={7} spellCheck="false" aria-label="Palette colour 2 hex" />
      </div>
      <div className="pal-item" data-pal={2}>
        <input id="pal2" type="color" className="native-color-hidden" defaultValue="#32ade6" aria-label="Palette colour 3" />
        <button type="button" className="pal-swatch" data-color-target="pal2" aria-label="Edit palette colour 3"><span className="swatch-chip" /></button>
        <input id="palhex2" className="pal-hex" type="text" defaultValue="#32ade6" maxLength={7} spellCheck="false" aria-label="Palette colour 3 hex" />
      </div>
      <div className="pal-item" data-pal={3}>
        <input id="pal3" type="color" className="native-color-hidden" defaultValue="#22d3ee" aria-label="Palette colour 4" />
        <button type="button" className="pal-swatch" data-color-target="pal3" aria-label="Edit palette colour 4"><span className="swatch-chip" /></button>
        <input id="palhex3" className="pal-hex" type="text" defaultValue="#22d3ee" maxLength={7} spellCheck="false" aria-label="Palette colour 4 hex" />
      </div>
      <div className="pal-item" data-pal={4}>
        <input id="pal4" type="color" className="native-color-hidden" defaultValue="#30d158" aria-label="Palette colour 5" />
        <button type="button" className="pal-swatch" data-color-target="pal4" aria-label="Edit palette colour 5"><span className="swatch-chip" /></button>
        <input id="palhex4" className="pal-hex" type="text" defaultValue="#30d158" maxLength={7} spellCheck="false" aria-label="Palette colour 5 hex" />
      </div>
      <div className="pal-item" data-pal={5}>
        <input id="pal5" type="color" className="native-color-hidden" defaultValue="#ffd60a" aria-label="Palette colour 6" />
        <button type="button" className="pal-swatch" data-color-target="pal5" aria-label="Edit palette colour 6"><span className="swatch-chip" /></button>
        <input id="palhex5" className="pal-hex" type="text" defaultValue="#ffd60a" maxLength={7} spellCheck="false" aria-label="Palette colour 6 hex" />
      </div>
    </div>
    <p className="note">Colours are saved per style. Rainbow wave uses a fixed spectrum.</p>
  </div>
  <section className="calib-panel hidden" id="settings-calibration">
    <div className="calib-body">
      <p className="note">Channel gain adjusts the physical LEDs on a connected keyboard. Default balance is red 1.00, green 0.60 and blue 0.70.</p>
      <div className="row-3">
        <div className="field"><label htmlFor="gainR" data-help="Red channel gain applied before sending. Default 1.00 (factory balance).">Red <span id="gainRVal">1.00</span></label>
          <input id="gainR" type="range" min={0} max={1} step="0.01" defaultValue={1} /></div>
        <div className="field"><label htmlFor="gainG" data-help="Green channel gain applied before sending. Factory-balanced default 0.60; adjust if green LEDs still overwhelm the other colours.">Green <span id="gainGVal">0.60</span></label>
          <input id="gainG" type="range" min={0} max={1} step="0.01" defaultValue={0.6} /></div>
        <div className="field"><label htmlFor="gainB" data-help="Blue channel gain applied before sending. Factory-balanced default 0.70; adjust if blue LEDs still overwhelm the other colours.">Blue <span id="gainBVal">0.70</span></label>
          <input id="gainB" type="range" min={0} max={1} step="0.01" defaultValue={0.7} /></div>
      </div>
      <button id="btnGainReset" className="btn btn-small btn-quiet">Reset to defaults</button>
    </div>
  </section>
  <section className="hidden" id="settings-device" data-tour="cards">
    <h3>Keyboard memory</h3>
    <p className="note">Save the current frame to the keyboard. Reset lighting replaces it with static white. For built-in effects, disconnect here and open the <a href="https://hub.fgg.com.cn/" target="_blank" rel="noopener noreferrer">official FGG driver ↗</a>.</p>
    <div className="device-actions">
      <button id="btnSave" className="btn" disabled>Save to keyboard</button>
      <button id="btnReset" className="btn btn-quiet" disabled>Reset lighting</button>
    </div>
  </section>
  </div>
</div>
  );
}
