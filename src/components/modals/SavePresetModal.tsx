export default function SavePresetModal() {
  return (
    <>
<div id="savePresetModal" className="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="savePresetTitle">
  <div className="modal-panel modal-panel-save" tabIndex={-1}>
    <div className="dialog-mark micro"><img src="/assets/logo.svg" alt="" width={24} height={24} />Local collection</div>
    <button className="modal-close" data-close-modal="savePresetModal" aria-label="Close save preset">×</button>
    <h2 id="savePresetTitle">Save current preset</h2>
    <p className="note">Keep a copy in Saved presets on this browser.</p>
    <div id="savePresetSummary" className="save-summary" />
    <label className="cp-field-label" htmlFor="savedPresetName">Preset name</label>
    <input id="savedPresetName" className="cp-input save-name-input" type="text" maxLength={48} placeholder="Preset name" autoComplete="off" />
    <p id="presetError" className="note" role="alert" />
    <div className="modal-actions">
      <button className="btn btn-quiet btn-small" type="button" data-close-modal="savePresetModal">Cancel</button>
      <button id="btnConfirmSavePreset" className="btn btn-primary btn-small" type="button">Save preset</button>
    </div>
  </div>
</div>
    </>
  );
}
