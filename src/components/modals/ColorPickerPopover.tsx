export default function ColorPickerPopover() {
  return (
    <>
<div id="colorPicker" className="color-picker-popover hidden" role="dialog" aria-label="Choose colour">
  <div className="cp-head">
    <span className="micro">Choose colour</span>
    <button id="btnEyeDropper" hidden type="button" aria-label="Eyedropper, pick a colour from the screen">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="m8 5 7 7M10 7l4-4a2.1 2.1 0 0 1 3 3l-4 4M9 6 3 12l-1 6 6-1 6-6M4 13h8" />
      </svg>Eyedropper
    </button>
    <button id="cpClose" className="cp-close" type="button" aria-label="Close colour picker">×</button>
  </div>
  <div className="cp-layout">
    <div id="cpSv" className="cp-sv" role="slider" tabIndex={0} aria-label="Saturation and brightness"
      aria-valuenow={0} aria-description="Left and right change saturation. Up and down change brightness.">
      <div id="cpSvCursor" className="cp-sv-cursor" />
    </div>
    <div className="cp-side">
      <div id="cpPreview" className="cp-preview" aria-hidden="true" />
      <div className="cp-field">
        <label className="cp-field-label" htmlFor="cpHue">Hue <span id="cpHueVal">0°</span></label>
        <input id="cpHue" type="range" min={0} max={360} step={1} defaultValue={0} />
      </div>
      <div className="cp-field">
        <label className="cp-field-label" htmlFor="cpHex">Hex</label>
        <input id="cpHex" className="cp-input cp-hex" type="text" maxLength={7} defaultValue="#ff2d95" spellCheck="false" autoComplete="off" />
      </div>
      <div className="cp-rgb">
        <div><label htmlFor="cpR">R</label><input id="cpR" className="cp-input" type="number" min={0} max={255} defaultValue={255} /></div>
        <div><label htmlFor="cpG">G</label><input id="cpG" className="cp-input" type="number" min={0} max={255} defaultValue={45} /></div>
        <div><label htmlFor="cpB">B</label><input id="cpB" className="cp-input" type="number" min={0} max={255} defaultValue={149} /></div>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
