<h1 align="center">
  <a href="https://madctrl.pages.dev/"><img src="docs/images/banner.png" alt="MADCTRL · Keyboard lighting studio" width="100%"></a>
</h1>

<p align="center">Design RGB lighting for MADLIONS keyboards in your browser.</p>

<p align="center">
  <strong><a href="https://madctrl.pages.dev/">Open lighting studio</a></strong> &nbsp;·&nbsp;
  <a href="#keyboard-support">Keyboard support</a> &nbsp;·&nbsp;
  <a href="#animator">Animator</a> &nbsp;·&nbsp;
  <a href="#windows-playback">Windows playback</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Release notes</a> &nbsp;·&nbsp;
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
2. Open **Palette** to paste up to six hex colours. Choose **Save preset** to keep a style or editable animation in this browser.
3. To light a supported keyboard, close other keyboard software, plug it in over USB and choose **Connect keyboard**. Select your board in the browser prompt.

## Keyboard support

| Keyboard or layout | Studio preview | USB lighting | Windows playback |
| --- | :---: | :---: | :---: |
| MAD68 HE V2, V2 RGB, V2 Ultra | Yes | Yes | Yes |
| Other [listed 68-key models](src/engine/boards.ts) with protocol v9 | Yes | Yes | No |
| Zifriend TK68 | Yes | No | No |
| 61, 68, 84 and 104-key layout previews | Yes | No | No |

USB output requires a recognised device ID and the DuckBread 5 × 15 lighting protocol v9. Changing the preview layout only changes the drawing. Animator uses the 68-key layout.

MADCTRL only writes lighting data. It leaves firmware, key mappings and actuation settings alone. For built-in lighting effects, stop background playback, disconnect in MADCTRL and use the [official driver](https://hub.fgg.com.cn/).

## Choose how to play

| Goal | Control | What happens |
| --- | --- | --- |
| Preview an animation | **Play loop** | Watch the loop in the editor. Your current keyboard lighting continues. |
| Stream an animation over USB | **Play on keyboard** | The Animator tab drives the LEDs until you stop playback or leave the editor. |
| Keep a style or loop running after closing the browser | **Run in background** | The Windows tray app plays a copy. Send it again to include later edits. |
| Keep one colour pattern on the device | **Save to keyboard** | The keyboard stores the current frame as a still image. |

## Animator

Hover over a tool to the left of the timeline or focus it with the keyboard to see what it does. Press `Esc` to dismiss the tip. On small screens, the tools sit below the keyboard. Switch between **Timeline** and **Project settings** to arrange frames or change colours, tracks and templates.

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

For a [supported V2 board](#keyboard-support), install Python 3.11 or later on Windows.

1. Choose **Download daemon** in the studio. Extract the ZIP to a permanent folder. Keep `studio-url.txt` beside the launcher so the tray app recognises the site.
2. Open a terminal in that folder and run `python -m pip install -r requirements.txt`.
3. Double-click `start-daemon.vbs`. The tray menu lets you turn off **Start with Windows**, which defaults to on.
4. Choose **Run in background** in Style library or Animator. You can now close the browser. Reopening the studio leaves playback in place.

**Does a light touch trigger an effect?** The focused studio follows registered keystrokes. Outside the studio, lighting follows key travel. Raise **Background trigger** from its 2.0 mm default to require a deeper press, then send the style or loop again.

The tray app listens on `127.0.0.1:8765` and keeps its state in `%APPDATA%\MAD68Lighting`. The studio processes GIFs, presets and key activity locally. See the [tray setup notes](background/README.txt) and [security policy](SECURITY.md).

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
