import { DepthControl } from './EditorTools';
import { templates, LAYER_LIMIT, reactions } from '../../engine/loops';

const colours = ['#ff6332', '#ffce47', '#59ee86', '#23e8f9', '#5575ff', '#bc59ff', '#ff4eaf', '#ffffff'];

export function AnimatorInspector() {
  return (
    <div className="tab-panel" id="tab-animator">
      <div className="panel-head"><h2>Animator</h2><button className="btn btn-small" id="saveLoopPreset" type="button">Save preset</button></div>
      <div className="template-actions">
        <select id="loopTemplate" aria-label="Start with an animation preset" defaultValue="">
          <option value="" disabled>Choose a template</option>
          {templates.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <button type="button" id="newLoop" className="btn btn-small">New loop</button>
      </div>
      <details className="scroll-text">
        <summary>Scrolling text</summary>
        <label htmlFor="loopText">Message in brush colour (18 characters)</label>
        <div className="tool-row">
          <input id="loopText" type="text" maxLength={18} defaultValue="I LOVE YOU" />
          <button id="makeText" type="button">Create</button>
        </div>
        <p className="note" id="textNotice" role="status">Use A-Z, numbers, spaces, !, ? or -.</p>
      </details>
      <label className="animation-name">Animation name
        <input id="animationName" type="text" maxLength={40} autoComplete="off" />
      </label>
      <section className="tracks-panel" aria-labelledby="tracksTitle">
        <div className="tool-heading">
          <h3 id="tracksTitle">Tracks</h3>
          <div className="tool-row"><button id="addKeyTrack" type="button" aria-pressed="false">+ Key track</button></div>
        </div>
        <div id="keyTracks" role="group" aria-label="Choose a timeline" />
        <div className="tracks-foot">
          <span id="trackStats" className="micro" />
          <button id="removeKeyTrack" type="button" hidden>Delete track</button>
        </div>
        <p id="trackHint" className="note">Add a key track to draw a custom animation that plays once each time you press that key.</p>
      </section>
      <section className="reaction-tools" aria-labelledby="reactionTitle">
        <div className="tool-heading">
          <h3 id="reactionTitle">Typing preset</h3>
          <button id="enableReaction" type="button" role="switch" aria-checked="false" aria-labelledby="reactionTitle" aria-controls="reactionControls"><i /></button>
        </div>
        <div id="reactionControls" hidden>
          <div className="reaction-effect">
            <select id="reactionKernel" defaultValue="ripple" aria-label="Typing effect">
              {Object.entries(reactions).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
            </select>
            <input type="color" id="reactionColour" defaultValue="#ff6332" aria-label="Typing colour" />
          </div>
          <div className="timing-tools">
            {([['duration', 'Decay', 150, 1500, 50], ['intensity', 'Intensity', 5, 150, 1],
              ['base', 'Loop brightness', 0, 100, 1]] as const).map(([key, label, min, max, step]) => (
              <div key={key}>
                <label htmlFor={'reaction-' + key}>{label}<output id={'reaction-' + key + '-value'} /></label>
                <input id={'reaction-' + key} type="range" min={min} max={max} step={step} />
              </div>
            ))}
          </div>
          <div className="tool-row trigger-tools">
            <button type="button" id="useTriggers" disabled>Use selection</button>
            <button type="button" id="allTriggers">All keys</button>
          </div>
          <p className="note" id="triggerHint" />
          <div className="tool-row">
            <button type="button" id="sampleReaction">Send pulse</button>
          </div>
        </div>
        <p className="note" id="reactionHint">Optionally add a built-in response for keys without a custom track.</p>
      </section>
      <section className="paint-tools">
        <div className="tool-heading">
          <h3>Colour</h3>
          <label className="brush-colour">
            <input type="color" id="brush" defaultValue="#23e8f9" aria-label="Custom brush colour" />
            <span id="brushCode" />
          </label>
        </div>
        <div id="gradientOptions" hidden>
          <span id="gradientRamp" />
          <label>End colour <input type="color" id="gradientEnd" defaultValue="#bc59ff" /></label>
        </div>
        <div className="paint-colours">
          {colours.map(value => (
            <button key={value} type="button" style={{ backgroundColor: value }}
              aria-label={'Paint with ' + value} data-brush={value} />
          ))}
        </div>
        <div className="tool-row">
          <button type="button" id="fillKeys">Fill frame</button>
          <button type="button" id="clearKeys">Clear</button>
        </div>
      </section>
      <section className="layer-tools">
        <div className="tool-heading">
          <h3>Layers <span className="micro" id="layerCount" /></h3>
          <div className="tool-row">
            <button id="addLayer" type="button" title={'Add up to ' + LAYER_LIMIT + ' layers'}>+ Layer</button>
            <button id="removeLayer" type="button">Remove</button>
          </div>
        </div>
        <div id="loopLayers" role="group" aria-label="Paint layers" />
        <p className="note">Ctrl or Cmd + click selects layers together. Delete removes focused layers. Undo restores them.</p>
      </section>
      <section className="timing-tools">
        <DepthControl id="loopDepth" />
        <label htmlFor="loopBrightness">Brightness <output id="loopGain" /></label>
        <input id="loopBrightness" type="range" min="0" max="100" />
        <label className="fade-frames"><input type="checkbox" id="fadeFrames" /> Blend between frames</label>
      </section>
      <div className="animation-files">
        <div className="tool-heading"><span id="draftState" className="micro" role="status">Local draft</span><span className="micro">Files</span></div>
        <div id="gifSource" hidden>
          <span id="gifName" />
          <button type="button" id="removeGif" title="Restore the draft from before import">Remove GIF</button>
        </div>
        <div className="tool-row">
          <button type="button" id="importGif" title="Map a GIF to up to 96 editable frames">Import GIF</button>
          <button type="button" id="cancelGif" hidden>Cancel</button>
          <input type="file" id="gifFile" accept=".gif,image/gif" hidden />
          <button type="button" id="openLoop">Open JSON</button>
          <input type="file" id="loopFile" accept=".json,application/json" hidden />
          <button type="button" id="exportLoop">Export JSON</button>
        </div>
        <p className="note">GIFs up to 32 MB and 96 seconds. Converted locally to at most 96 editable frames.</p>
        <p className="note" id="fileNotice" role="status" />
        <button className="btn" type="button" id="sendLoop" disabled>Play on keyboard</button>
        <p className="note" id="loopHint" role="status" />
      </div>
    </div>
  );
}
