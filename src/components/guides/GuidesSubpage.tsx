import { daemonPath, downloadDaemon, portableTray, sourcePath } from '../../daemonDownload';
import GuideDrawing from './GuideDrawing';

export default function GuidesSubpage() {
  return (
    <>
<section id="subpageView" className="subpage-view hidden" aria-live="polite">
  <div className="subpage-topbar">
    <button id="btnBackStudio" className="btn btn-quiet btn-small" type="button" data-subpage="studio">← Back to studio</button>
    <div className="subpage-nav" role="group" aria-label="Guides">
      <button type="button" className="subpage-tab" data-subpage="setup">Setup guide</button>
      <button type="button" className="subpage-tab" data-subpage="privacy">Privacy policy</button>
    </div>
  </div>
  <div id="subpage-setup" className="subpage-doc hidden">
    <section className="doc-hero">
      <div>
        <div className="micro">Setup guide</div>
        <h1>Set up your keyboard</h1>
        <p>Preview lighting in your browser. Connect a supported MADLIONS board to send the lights to your keys.</p>
      </div>
      <GuideDrawing page="setup" />
    </section>
    <section className="doc-section">
      <h2>Connect over USB</h2>
      <p>Try 60%, 65%, 75% and full-size layouts in local preview. The preview selector changes the drawing only. Animator uses the 68-key layout. Connecting a recognised keyboard selects its profile.</p>
      <p>The browser chooser lists supported MADLIONS keyboards only. Unplugging a keyboard during playback returns the studio to local preview.</p>
      <div className="doc-grid">
        <div className="doc-card">
          <h3>What you need</h3>
          <p>Chrome or Edge on desktop, the keyboard connected over USB, and the official FGG hub or other keyboard software closed so nothing else is holding the USB interface.</p>
        </div>
        <div className="doc-card">
          <h3>Start the studio</h3>
          <p>Open the <button type="button" className="link-btn" data-subpage="studio">lighting studio</button>, select <strong>Connect keyboard</strong>, and pick your board in the browser dialog. The header shows the connected model.</p>
        </div>
      </div>
    </section>
    <section className="doc-section">
      <h2>Choose how to light the keys</h2>
      <ul>
        <li><strong>Style library (346)</strong> — curated animations, generated styles and 24 reactive typing effects. They stream from the browser in real time.</li>
        <li><strong>Reactive typing</strong> keeps the keyboard dark until a key is pressed, then plays a cross/ripple/firework effect around that key and fades completely away.</li>
        <li><strong>Animator</strong> lets you paint your own loop. Start with a template, scrolling text or <strong>Import GIF</strong>. Import a GIF up to 32 MB and 96 seconds. The editor maps it to up to 96 frames. <strong>Remove GIF</strong> restores the draft you had before import.</li>
        <li><strong>Select</strong> marks keys without painting. Switch to <strong>Brush</strong> to paint or <strong>Gradient</strong> to blend two colours. Drag across keys or choose the two endpoints. Shift + click selects a range of frames.</li>
        <li>Drag the ruler to preview a frame. If the frames extend past the visible strip, turn on <strong>Pan</strong> to scroll. Drag selected frames to reorder them or use the arrow buttons. Ctrl or Cmd + D duplicates the selection. Set <strong>Duration</strong> above the ruler from 50 to 1000 ms in steps of 10.</li>
        <li>To animate a press, choose <strong>+ Key track</strong> and press or click A. Paint a few frames on any keys. Repeat with S. Choose <strong>Test keys</strong> and type A and S together to see both tracks over the main loop. Press Esc to return to editing.</li>
        <li>The main loop has up to 96 frames and four layers. Key tracks share another 96 frames. Each plays once per press. Black reveals the main loop. Turn on <strong>Typing preset</strong> for other keys.</li>
        <li>Choose <strong>Color wave</strong>, then open <strong>Palette</strong>. Paste up to six hex colours or choose <strong>From image</strong>. Select a swatch and click the preview to refine it, then choose <strong>Apply palette</strong>. Choose the × on a swatch to remove it. The last colour stays. To sample your screen, open a palette swatch and choose <strong>Eyedropper</strong> where available.</li>
        <li>Opening Animator keeps your current style playing on the device. <strong>Play on keyboard</strong> replaces it with the loop. Leaving Animator stops this stream. The editor saves one local draft. Use Save preset for your collection or Export JSON to keep a file.</li>
      </ul>
    </section>
    <section className="doc-section">
      <h2>Keep the lights running</h2>
      <div className="doc-grid">
        <div className="doc-card">
          <h3>Keyboard memory</h3>
          <p><strong>Save to keyboard</strong> stores the current frame as a still image. For built-in effects, stop background playback, disconnect in MADCTRL and open the <a href="https://hub.fgg.com.cn/" target="_blank" rel="noopener noreferrer">official FGG driver</a>.</p>
        </div>
        <div className="doc-card">
          <h3>Desktop playback</h3>
          <p><strong>Run in background</strong> hands the selected style to the desktop tray app. The Windows daemon can play a style or a copy of your Animator loop after you close the browser. Run again to send later edits.</p>
        </div>
      </div>
    </section>
    <section className="doc-section">
      <h2>Install the Windows tray app</h2>
      <ol>
        {portableTray ? <>
          <li><a href={daemonPath} download>Download MADCTRL-Tray.exe</a> for Windows x64. Save it in a permanent folder. The app includes Python.</li>
          <li>This build is unsigned. Compare its SHA-256 with the checksum on <a href="https://github.com/azelharts/MADCTRL/releases" target="_blank" rel="noopener noreferrer">GitHub Releases</a>.</li>
          <li>Quit any older tray app, then double-click <code>MADCTRL-Tray.exe</code>. Look for the MADCTRL icon next to the clock.</li>
        </> : <>
          <li><a href={sourcePath} onClick={downloadDaemon} download>Download the daemon ZIP</a> and extract it to a permanent folder. Keep <code>studio-url.txt</code> beside the launcher so the tray opens and accepts requests from this studio.</li>
          <li>Install <strong>Python 3.11 or later</strong>, open a terminal in that folder and run <code>python -m pip install -r requirements.txt</code>.</li>
          <li>Double-click <code>start-daemon.vbs</code>. A MADCTRL tray icon appears next to the clock.</li>
        </>}
        <li><strong>Start with Windows is enabled by default</strong> on first launch. You can turn it off in the tray menu. Your last sent style also resumes at login.</li>
        <li>From Style library or Animator, press <strong>Run in background</strong>. The status shows the measured FPS and target. The local API is <code>http://127.0.0.1:8765/status</code>.</li>
      </ol>
      {portableTray && <p>Prefer to run the source? <a href={sourcePath} onClick={downloadDaemon} download>Download the Python source ZIP</a> and follow the included README.</p>}
    </section>
    <section className="doc-section doc-faq">
      <h2>Common questions</h2>
      <details open>
        <summary>Why does my custom animation stop after I close the browser?</summary>
        <p>Play on keyboard uses the open tab. For playback after closing it, use Run in background with the latest Windows daemon on MAD68 HE V2, RGB or Ultra. Quit the old tray app before starting the new version.</p>
      </details>
      <details>
        <summary>Which tray app is running?</summary>
        <p>Look above <strong>Run in background</strong>. EXE is the Windows release, EXE (dev) is the developer build and Python is the source version. Idle means the tray is ready for a style. Older versions may only show Tray.</p>
        <p>If the tray is unavailable, choose <strong>Open lighting studio</strong> in its menu. The release EXE accepts the official site. For a local site, use its own source ZIP or a developer build. Quit the current tray before switching versions.</p>
      </details>
      <details>
        <summary>Why does a light touch trigger a colour?</summary>
        <p>When the studio has focus, reactive lighting follows registered key presses. Outside the studio and in the daemon, the background trigger measures key travel separately. Raise it to require a deeper press, then select Run in background again. This only affects lighting.</p>
      </details>
      <details>
        <summary>Why is my keyboard not detected?</summary>
        <p>Close the official hub and other lighting software, connect over USB, and use Chrome or Edge. Only DuckBread-based MADLIONS boards using the 5×15 layout and protocol v9 are supported right now. If the protocol warning appears, your firmware is not on v9.</p>
      </details>
      <details>
        <summary>Which keyboards are supported?</summary>
        <p>MADCTRL supports selected 68-key MADLIONS models with lighting protocol v9. Background playback is available for MAD68 HE V2, V2 RGB and V2 Ultra. MAD60 and other layouts are preview only.</p>
      </details>
      <details>
        <summary>Does MADCTRL flash firmware or change performance settings?</summary>
        <p>No. It only sends lighting commands and a flash-save command for lighting. Keymap, actuation, polling rate and firmware are untouched.</p>
      </details>
      <details>
        <summary>How do I reset to default lighting?</summary>
        <p>Press <strong>Reset lighting</strong> in the Keyboard panel. It stops animations, resets controls and applies plus saves the default static white preset.</p>
      </details>
      <details>
        <summary>Where is my data stored?</summary>
        <p>Entirely on your PC — preferences in browser localStorage and the last background style or animation in <code>%APPDATA%\\MAD68Lighting</code>. See the <button type="button" className="link-btn" data-subpage="privacy">privacy page</button>.</p>
      </details>
    </section>
    <pre className="ascii-art doc-ascii" data-ascii-text="SETUP" data-ascii-sx={3} data-ascii-sy={5} data-ascii-ratio="0.045" aria-hidden="true" />
  </div>
  <div id="subpage-privacy" className="subpage-doc hidden">
    <section className="doc-hero">
      <div>
        <div className="micro">Privacy policy &middot; 16 December 2026</div>
        <h1>Your data stays local</h1>
        <p>Lighting, animation drafts and device settings stay on your computer. No account or cloud sync is required.</p>
      </div>
      <GuideDrawing page="privacy" />
    </section>
    <section className="doc-section">
      <div className="doc-grid">
        <div className="doc-card">
          <h2>No data collection</h2>
          <p>MADCTRL does not include analytics, tracking pixels, fingerprinting, advertising SDKs, or sign-in. Nothing about your keyboard usage is uploaded anywhere.</p>
        </div>
        <div className="doc-card">
          <h2>Keyboard connection</h2>
          <p>WebHID sends lighting directly to supported boards. The focused studio uses registered key presses to show key movement and reactive lighting. Outside the studio, reactive playback on supported devices uses local key travel readings. The daemon uses the same readings. MADCTRL saves your chosen triggers and animations without keeping a typing history or uploading key reports.</p>
        </div>
        <div className="doc-card">
          <h2>Browser storage</h2>
          <p>Your theme, presets, style settings and Animator draft are saved in your browser's <code>localStorage</code> so the app remembers them between visits. After importing a GIF, a copy of the previous draft lets you restore it. The original GIF and palette images stay on your computer. When you use Eyedropper, the browser shares only the colour you select. Clearing site data removes local drafts and preferences.</p>
        </div>
        <div className="doc-card">
          <h2>Background daemon</h2>
          <p>The optional daemon listens only on <code>127.0.0.1:8765</code>. It stores the last sent style or flattened animation frames and the autostart preference in <code>%APPDATA%\\MAD68Lighting</code> and writes a local log file there.</p>
        </div>
        <div className="doc-card">
          <h2>Hosting &amp; external links</h2>
          <p>When hosted on Cloudflare Pages, Cloudflare may process standard request logs (IP address, user agent) to serve the site. Ko-fi links open an external site governed by Ko-fi's own privacy policy.</p>
        </div>
        <div className="doc-card">
          <h2>Contact</h2>
          <p>Questions or feedback? Reach out through <a href="https://ko-fi.com/azelharts" target="_blank" rel="noopener noreferrer">ko-fi.com/azelharts</a>.</p>
        </div>
      </div>
    </section>
    <pre className="ascii-art doc-ascii" data-ascii-text="PRIVACY" data-ascii-sx={3} data-ascii-sy={5} data-ascii-ratio="0.045" aria-hidden="true" />
  </div>
</section>
    </>
  );
}
