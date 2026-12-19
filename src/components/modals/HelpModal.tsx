import { portableTray } from '../../daemonDownload';

export default function HelpModal() {
  return (
    <>
<div id="helpModal" className="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="helpTitle">
  <div className="modal-panel" tabIndex={-1}>
    <div className="dialog-mark micro"><img src="/assets/logo.svg" alt="" width={24} height={24} />Resources</div>
    <button className="modal-close" data-close-modal="helpModal" aria-label="Close FAQ">×</button>
    <h2 id="helpTitle">FAQ &amp; setup</h2>
    <input id="faqSearch" type="search" aria-label="Search questions" placeholder="Search setup, shortcuts, playback?" />
    <p id="faqEmpty" className="note" role="status" hidden>No matching questions. Try a shorter search.</p>
    <div id="faqPane" className="modal-pane active">
      <details open><summary>How do I install and set up the background daemon?</summary>
        <ol>
          {portableTray ? <>
            <li>Choose <strong>Download tray app</strong> in the header and keep the EXE in a permanent folder on Windows x64.</li>
            <li>Quit the previous version, then double-click <code>MADCTRL-Tray.exe</code>. You don’t need to install Python.</li>
          </> : <>
            <li>Choose <strong>Download daemon</strong> on the same site you plan to use. Extract the ZIP to a permanent folder and keep <code>studio-url.txt</code> beside the launcher.</li>
            <li>Open a terminal there and use Python 3.11 or later to run <code>python -m pip install -r requirements.txt</code>.</li>
            <li>Double-click <code>start-daemon.vbs</code>. Look for the MADCTRL icon next to the clock.</li>
          </>}
          <li>MADCTRL enables <strong>Start with Windows</strong> by default. You can turn it off in the tray menu.</li>
          <li>Pick a style or an Animator loop and press <strong>Run in background</strong>.</li>
        </ol>
      </details>
      <details><summary>How do I remove a palette colour?</summary>
        <p>Hover over a swatch or focus it and choose ×. On a touch screen the button stays visible. In Palette, you can also press Delete or Backspace on a focused swatch. Keep at least one colour. Increase <strong>Colours</strong> by one to restore the most recent removal.</p>
      </details>
      <details><summary>Can I sample colours from a picture or my screen?</summary>
        <p>Try <strong>Color wave</strong> with <strong>Palette → From image</strong>. Choose a PNG, JPEG or WebP up to 16 MB, 40 megapixels and 12,000 pixels per side. Pick a swatch and click the picture to change that colour before applying. The image stays on your device.</p>
        <p>Open a palette swatch and choose <strong>Eyedropper</strong> to pick a colour from your screen. If your browser lacks this control, enter a hex value or sample the image preview.</p>
      </details>
      <details><summary>What happens to my loop when I import a GIF?</summary>
        <p>Import GIF converts a local animation into up to 96 editable frames. Remove GIF restores your previous draft. Supported files are up to 32 MB, 96 seconds, 2048 pixels per side, 480 source frames and 80 million pixels across all frames.</p>
      </details>
      <details><summary>Why can the FPS be lower than my target?</summary>
        <p>The target is a requested rate. USB transfer time and computer load affect the result. The preview also depends on display refresh rate. Older daemon versions stop at 60 fps. Exit the tray app and start the updated download to use higher rates.</p>
      </details>
      <details><summary>Why is my keyboard missing from the chooser?</summary>
        <p>Only supported MADLIONS keyboards appear. You can try different layouts, create animations and export JSON without connecting a keyboard.</p>
      </details>
      <details><summary>How do I make an animation react to typing?</summary>
        <p>In Animator choose <strong>+ Key track</strong> and press a key. Paint its timeline, then choose <strong>Test keys</strong>. Each press plays that track once. Try multiple keys together. Press Esc to return to editing. Turn on <strong>Typing preset</strong> to cover other keys.</p>
      </details>
      <details><summary>Can I ignore light touches?</summary>
        <p>The focused studio uses registered key presses. Raise <strong>Background trigger</strong> for deeper presses outside the studio and in the daemon. Run in background again to send the new value. Your keyboard actuation stays unchanged.</p>
      </details>
      <details><summary>How do I reuse colours?</summary>
        <p>Open Palette, choose Copy palette and switch styles. Choose Paste, press Ctrl or Cmd + V and confirm with Enter. You can also enter up to six hex colours such as #FF6332, #23E8F9.</p>
      </details>
      <details><summary>How do I make a scrolling message?</summary>
        <p>Open Animator, choose a brush colour and expand Scrolling text. Type up to 18 characters, select Create and press Play loop. Use Save preset to keep a copy.</p>
      </details>
      <details><summary>How do I move frames or change the timing?</summary>
        <p>Drag the time ruler to preview a frame. Drag a frame to the orange line to move it, or use the arrow buttons. Pan lets you scroll when the frames extend past the visible strip. Press Esc to cancel a drag.</p>
        <p>Set Duration above the ruler in steps of 10 ms, from 50 to 1000 ms. Mixed means selected frames have different durations. Type a value and press Enter to make them match. Apply to all affects only the current track.</p>
      </details>
      <details><summary>Can I edit several frames or layers together?</summary>
        <p>Shift + click selects a frame range. Ctrl or Cmd + D duplicates it. Ctrl or Cmd + click toggles individual frames or layers. With a layer button focused, Backspace or Delete removes the selected layers. One layer always remains. Use Ctrl or Cmd + Z to undo.</p>
        <p>With the timeline focused, use the arrow keys to navigate, Ctrl or Cmd + A to select all and Delete to remove frames. Undo with Ctrl or Cmd + Z. Add Shift to redo.</p>
      </details>
      <details><summary>Why does my custom animation stop after I close the browser?</summary>
        <p>Play on keyboard streams from this tab. Choose <strong>Run in background</strong> in Animator for playback after closing the browser. This requires the updated Windows daemon and a MAD68 HE V2, RGB or Ultra. Run again to send later edits.</p>
      </details>
      <details><summary>What is the difference between Save to keyboard and Run in background?</summary>
        <p><strong>Save to keyboard</strong> writes to the keyboard's own memory and stays after replugging. <strong>Run in background</strong> hands the style or loop to the desktop tray daemon, which streams frames while the PC is on.</p>
      </details>
      <details><summary>Why is my keyboard not detected?</summary>
        <p>Close the official FGG hub or other keyboard software so nothing else is holding the device, use Chrome or Edge, and connect over USB. If a protocol warning appears, this driver expects firmware protocol v9.</p>
      </details>
      <details><summary>How do I return to the default static lighting?</summary>
        <p>Press <strong>Reset lighting</strong> in the Keyboard panel — it stops animations, restores default controls and applies/saves the default static white preset.</p>
      </details>
      <details><summary>What does the ? button beside a setting do?</summary>
        <p>Hover or keyboard-focus any small <strong>?</strong> button next to a label to see what that slider or option changes.</p>
      </details>
    </div>
  </div>
</div>
    </>
  );
}
