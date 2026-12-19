<h1 align="center">
  <a href="https://madctrl.pages.dev/"><img src="docs/images/banner.png" alt="MADCTRL · Keyboard lighting studio" width="100%"></a>
</h1>

<p align="center">Design RGB lighting for MADLIONS keyboards in your browser.</p>

<p align="center">
  <strong><a href="https://madctrl.pages.dev/">Open lighting studio</a></strong> &nbsp;·&nbsp;
  <a href="#keyboard-support">Keyboard support</a> &nbsp;·&nbsp;
  <a href="#animator">Animator</a> &nbsp;·&nbsp;
  <a href="#windows-playback">Windows playback</a> &nbsp;·&nbsp;
  <a href="https://github.com/azelharts/MADCTRL/releases">Releases</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: light)" srcset="docs/images/studio-light.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/studio-dark.png">
  <img src="docs/images/studio.gif" width="100%" alt="MADCTRL previews Rainbow wave, Plasma and Color shift on a 68-key keyboard as you switch styles in the library.">
</picture>

## Get started

Open [MADCTRL](https://madctrl.pages.dev/) in desktop Chrome or Edge. You can try the editor without a keyboard, an account or any downloads. To run the studio locally, see [Development](#development).

1. Pick one of 346 styles in **Style library**. For a reactive style, type with the studio focused.
2. Try **Color wave** and open **Palette**. Paste hex values, choose **From image** or open a swatch to use **Eyedropper** in supported browsers. Choose **Save preset** to keep a style or editable animation in this browser.
3. To light a supported keyboard, close other keyboard software, plug it in over USB and choose **Connect keyboard**. Select your board in the browser prompt.

**From image** samples up to six colours locally from a PNG, JPEG or WebP (16 MB, 40 megapixels and 12,000 pixels per side). Select a swatch and click the image to replace that colour. You can also focus the image, move with the arrow keys and press Enter. Choose **Apply palette** to keep your changes. Rainbow wave has a fixed spectrum.

Remove a colour with the × on its swatch, including in the image preview. In **Palette**, you can also focus a swatch and press `Delete` or `Backspace`. Keep at least one colour. Increase **Colours** by one to bring back the last colour you removed.

## Keyboard support

| Keyboard or layout | Studio preview | USB lighting | Windows playback |
| --- | :---: | :---: | :---: |
| MAD68 HE V2, V2 RGB, V2 Ultra | Yes | Yes | Yes |
| Other [listed MADLIONS 68-key models](src/engine/boards.ts) with protocol v9 | Yes | Yes | No |
| 61, 68, 84 and 104-key layout previews | Yes | No | No |

The USB chooser lists supported MADLIONS models only. Output requires a recognised device ID and the DuckBread 5 × 15 lighting protocol v9. Changing the preview layout only changes the drawing. Animator uses the 68-key layout.

MADCTRL only writes lighting data. It leaves firmware, key mappings and actuation settings alone. For built-in lighting effects, stop background playback, disconnect in MADCTRL and use the [official driver](https://hub.fgg.com.cn/).

## Choose how to play

| Goal | Control | What happens |
| --- | --- | --- |
| Preview an animation | **Play loop** | Watch the loop in the editor. Your current keyboard lighting continues. |
| Stream an animation over USB | **Play on keyboard** | The Animator tab drives the LEDs until you stop playback or leave the editor. |
| Keep a style or loop running after closing the browser | **Run in background** | The Windows tray app plays a copy. Send it again to include later edits. |
| Keep one colour pattern on the device | **Save to keyboard** | The keyboard stores the current frame as a still image. |

## Animator

Hover over a tool to the left of the timeline or focus it with the keyboard to see what it does. Press `Esc` to dismiss the tip. Choose **?** beside the frame actions for timeline shortcuts. On small screens, the tools sit below the keyboard. Switch between **Timeline** and **Project settings** to arrange frames or change colours, tracks and templates.

Start with one of six templates, scrolling text or a local GIF. The editor samples a GIF into up to 96 frames. **Remove GIF** restores your previous draft.

<details>
<summary>GIF import limits</summary>

Keep files within 32 MB, 96 seconds and 480 source frames. The importer accepts up to 2048 pixels per side and 80 million pixels across all source frames.

</details>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/animator.png">
  <img src="docs/images/animator.gif" width="100%" alt="The Neon tide loop plays across 68 keys while the timeline highlights each of its 16 frames. Editing tools sit to the left.">
</picture>

- **Build a loop.** Paint up to four layers across 96 frames. Select frames and set **Duration** above the ruler. Drag the ruler to seek or drag the frames to reorder them. **Pan** becomes available when the timeline overflows.
- **Make a key react.** Choose **+ Key track**, press a trigger key, then paint its response. Each track plays once per press. Key tracks share an additional 96 frames.
- **Try a chord.** Choose **Test keys**, press several keys together and watch the tracks play over the main loop. Press `Esc` to return to editing.
- **Keep a copy.** The studio keeps one draft and up to 40 presets in this browser. **Export JSON** preserves editable layers and tracks so you can move a project to another browser or site.

| Action | Shortcut |
| --- | --- |
| Select a range of frames | `Shift` + click |
| Toggle a frame or layer in the selection | `Ctrl` + click |
| Duplicate selected frames | `Ctrl` + `D` |
| Copy or paste frames with the timeline focused | `Ctrl` + `C` or `Ctrl` + `V` |
| Undo or redo | `Ctrl` + `Z` or `Ctrl` + `Shift` + `Z` |
| Delete selected frames or layers | `Delete` or `Backspace` with that panel focused |

On macOS, use `Cmd` in place of `Ctrl`.

## Windows playback

To keep a [supported V2 board](#keyboard-support) playing after you close the browser, use the Windows x64 tray app. It includes its own Python runtime.

1. Save `MADCTRL-Tray.exe` from **Download tray app** in the official studio or the assets of a [published release](https://github.com/azelharts/MADCTRL/releases) to a permanent folder. The build is unsigned. Check its SHA-256 against the release checksum before opening it.
2. Quit any older daemon from its tray menu. Double-click the EXE and look for the MADCTRL icon next to the clock. **Start with Windows** defaults to on. You can turn it off in the tray menu. Choose **Licenses** there for the bundled notices.
3. In Style library or Animator, choose **Run in background**. Check the style and frame rate beside the button. Reopening the studio leaves playback in place.

Check the status above **Run in background** for the active tray type and playback state. If the tray is unavailable, choose **Open lighting studio** from its menu. Only one tray can use the local port. The production EXE accepts the official site. For local Vite, use the source ZIP or the [developer build](docs/RELEASE.md#developer-tray).

To remove the app, turn off **Start with Windows**, quit from the tray menu and delete the EXE. Your local settings remain in `%APPDATA%\MAD68Lighting`.

<details>
<summary>Run from the source ZIP for a local or self-hosted studio</summary>

Install Python 3.11 or later on Windows. Choose **Download daemon** on that site and extract the ZIP to a permanent folder. Keep `studio-url.txt` beside the launcher. In the extracted folder, run `python -m pip install -r requirements.txt`, then double-click `start-daemon.vbs`. The official EXE trusts only the official site.

</details>

**Does a light touch trigger an effect?** The focused studio follows registered keystrokes. Outside the studio, lighting follows key travel. Raise **Background trigger** from its 2.0 mm default to require a deeper press, then send the style or loop again.

The tray app listens on `127.0.0.1:8765` and keeps its state in `%APPDATA%\MAD68Lighting`. The studio processes images, GIFs, presets and key activity locally. See the [tray setup notes](background/README.txt) and [security policy](SECURITY.md).

## Development

The studio uses React 19, TypeScript, Vite, Tailwind CSS and GSAP. Install Node.js 24 with npm. From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Open [the local studio](http://127.0.0.1:5173/) in desktop Chrome or Edge. Use the address Vite prints if it chooses another port. Local projects and USB permissions belong to each site. Use **Export JSON** to move a loop between them.

Run `npm run build` to produce the static site in `dist/`. For browser QA, install the [test prerequisites](docs/RELEASE.md#reproduce-the-checks) and run `npm run verify`.

Open a [pull request against staging](CONTRIBUTING.md#pull-request-checklist). The maintainer promotes verified changes to `main` and publishes [releases](https://github.com/azelharts/MADCTRL/releases) to deploy the studio.

[Architecture](docs/ARCHITECTURE.md) · [Design system](docs/DESIGN_SYSTEM.md) · [Roadmap](docs/ROADMAP.md) · [Release checks](docs/RELEASE.md) · [Code of conduct](CODE_OF_CONDUCT.md)

[MIT](LICENSE) © 2026 azelharts · [Support development](https://ko-fi.com/azelharts)

Barlow, Barlow Semi Condensed and IBM Plex Mono use the SIL Open Font License. GSAP uses its standard license.
