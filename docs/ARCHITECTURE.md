# Architecture

## Layers

```text
React shell (src/components, App.tsx)
        │ stable IDs, classes and data-* hooks
        ▼
Engine controller (src/engine/index.ts)
  ├── WebHID transport + protocol v9
  ├── 346-style library and JS renderers
  ├── persistence (localStorage, saved presets)
  ├── background daemon HTTP client (127.0.0.1:8765)
  └── preview canvas renderer
        │ HTTP / local Windows tray app
        ▼
Python daemon (background/mad68d.py + render.py)
  ├── Win32 raw HID via ctypes (overlapped I/O)
  ├── local HTTP API /status /config /stop /quit
  ├── tray UI (pystray) + Start with Windows
  └── renderer mirroring the JS lighting styles
```

## Why the React shell is static

The studio arrived as a large imperative controller bound to element IDs (`#preview`, `#styleSelect`, `#btnConnect`, and others). The React migration deliberately keeps that controller as `engine/index.ts` behind `initMadctrlEngine()`, while the JSX shell is split into typed components. This kept the WebHID timing, 346 renderers and background handoff intact during the framework change.

Rules that follow from this:

1. Element IDs, data attributes and state classes are a contract between `src/components/**` and `src/engine/index.ts`. Change both in one commit.
2. React state should not compete with the controller for high-frequency lighting state. Frame updates stay in the controller; new UI can use React state for purely presentational concerns.
3. The entire engine runs under strict TypeScript checking. `studioElements.ts` describes the controls the shell must mount. `styleLibrary.ts` builds the style catalogue and defaults. `keyGeometry.ts` maps physical keys and paths. `colour.ts` converts and blends colours. `preferences.ts` checks stored values and restores compatible presets.
4. GSAP is an npm dependency imported by the engine. New component-level animation can adopt `@gsap/react`'s `useGSAP` hook.

## Local preview and physical output

A new browser opens Style library. The canvas-only clock in `src/engine/previewClock.ts` schedules animation frames at the selected rate, bounded by the display. It suspends on pause, hidden documents, guides, other modes and device connection. Reduced motion starts paused. The clock has no dependency on HID, the stream worker or the daemon.

Local style previews use the library renderer. Reactive previews listen for key positions on the focused studio. The canvas draws key travel for concurrent key presses and resets them on blur or visibility loss. Text fields are excluded from page key feedback. The display and physical RGB stream use separate 300 ms blends with the same easing. The renderer retains its raw previous frame for smoothing. The local style uses a separate `browseFrame`. Search and collection changes filter the list. Only a selection changes the current style.

A local-only session starts connected playback with Play or a style selection. Reconnecting reads the device without taking over a running daemon. Browsing tabs also leaves background playback alone. Device actions still require a supported connection and write permission. The daemon's preview-only loop is independent of disconnected browsing.

### Keyboard surface and Animator

`src/engine/layout.ts` supplies the shared key rows for the studio and Setup drawing. The renderer passes the current RGB frame and brightness to `src/engine/dotField.ts`. A resize observer builds a monochrome pixel grid. Each pixel samples the style at its own coordinates and shares the LED clock. Reactive and painted frames use distance-weighted projection. Fractional radial twists blend across the negative X axis and soften near the moving origin in the dot grid, browser LED renderer and daemon.

The React timeline shell in `Timeline.tsx` separates playback and frame timing controls. `frameGestures.ts` manages pointer capture, seeking, panning, the insertion marker and edge scrolling. A cancelled gesture leaves the project untouched. `timeline.ts` plans index changes before the engine commits a single undo step across all layers and durations. `palette.ts` validates both pasted and generated hex values.

`ImagePalette.tsx` keeps file selection, preview and colour refinement inside a native dialog. A short-lived worker checks the file size and dimensions before decoding. It returns a preview up to 960 pixels per side and up to six colours from a 128 × 128 sample. Deleting a preview swatch only changes the pending colours. Applying commits the colours to the current style. In the studio, removing a swatch keeps the other active colours in order and places the removed value in the first inactive slot. Closing discards the preview, terminates pending work and leaves the style untouched. The browser never uploads the file. The swatch popover offers the native EyeDropper API on supported secure origins. It ignores cancelled and stale results.

`src/engine/animator.ts` owns the timeline, per-key editing, undo history and local preview. Play on keyboard explicitly requests the existing device stream via `beginStream('animator')`. Leaving Animator stops its direct loop stream. Entering Animator keeps an existing style stream running independently of the canvas. The loop has its own brightness control. A hidden document suspends local drawing and resumes playback on return unless the user paused it. The HID scheduler carries fractional timer drift forward. Both USB senders support a target up to 90 fps and report actual throughput separately. Run in background checks the `animator-v1` capability before sending a snapshot of flattened frames. Each frame is a 225-byte base64 RGB buffer. Python validates the entire snapshot before changing playback. It uses the loop timing and blend flag without applying library smoothing or sharpness. Keyboard flash does not run loops.

## Lighting data flow

- **Browser streaming:** `renderCurrentFrame()` produces a 75-slot RGB buffer (one frame per 9 HID reports, each report carries up to 9 RGB triples). A worker timer drives ticks; the main thread paces to target FPS.
- **Lighting memory** uses LightInfo (`0x07 0x41`) to activate per-key RGB for a still frame or restore static white on Reset lighting. Saving captures the visible frame before releasing a background preview.
- **Reactive typing** uses registered keydown events while the page has focus. Outside the focused studio and in the daemon, GET_KEYBOARD_VALUE `0x02 / 0x96 / 0x17` reads key travel. Subtract the resting calibration and compare against `lightingDepth` (20–400 in hundredths of a millimetre, default 200). Release 15 units below threshold. This is independent of the actuation point. Reactive handoff requires `lighting-depth-v1`.
- **Custom key timelines** in `keyTracks.ts` and `background/render.py` mix single-play clips over the main loop. Each trigger has its own clock. A new press restarts just that clip. Black is transparent and simultaneous hits combine by maximum RGB channel. Custom triggers take priority over the optional typing preset.
- **Track storage** uses an optional `tracks` object keyed by valid keyboard slots. Each entry stores the blend flag, a duration per frame and consecutive 225-byte RGB frames encoded as base64. Single-layer tracks share a 96-frame budget separate from the main loop. The daemon requires `key-tracks-v1` for these clips.
- **Style library handoff:** stop browser stream → settle in-flight reports → daemon `/stop` (waits for worker to release HID) → daemon `/config` → web app enters preview-only loop with no HID writes.
- **Background dirty state:** if a daemon has been running and the look changes, the footer shows a reminder and the Run in background button glows until the new config is sent or dismissed.

`src/engine/boards.ts` maps known vendor and product IDs to a layout, protocol, packet encoder and background support. Unknown models are excluded from selection. A failed version check can be retried. Only protocol v9 permits writes. A different layout requires its own geometry and LED mapping.

`outputBlend.ts` tracks the last completed calibrated RGB write. A new stream interpolates from that frame after applying gains and brightness. The daemon receives an optional transient `transitionFrom` array of 225 bytes or `false` for reduced motion. On release it returns its last frame. The handoff frame stays out of the saved configuration. Explicit saves skip this transition.

## Protocol summary

The WebHID chooser uses the registered MADLIONS product IDs on vendor 0x373B with usage page 0xFF60 and usage 0x61. The controller checks the allowlist again before opening a device, including devices granted to an older version of the site. Local layout previews need no USB permission. A disconnect stops the stream, cancels pending requests and exposes the reconnect prompt. Previously authorised devices can return without automatic playback. `previewLayouts.ts` projects the 68-key lighting samples onto other layouts by nearest centre. The 75-slot RGB buffer and Animator geometry remain unchanged.

Animator loop files may carry a `reaction` object alongside the original frames or layers. The browser and daemon validate the pattern, hex colour, 150 to 1500 ms decay, 5 to 150 percent intensity and 0 to 100 percent base brightness. The engine composites transient pulses after flattening and interpolating the loop. Optional `reaction.triggers` contains unique source slots from the physical layout. Other slots can still receive light from a wave. The daemon must advertise `animator-timing-v1` for selected triggers or per-frame timing. Only the effect configuration is saved. A daemon must advertise `animator-reactive-v1` before receiving such loops.

| Command | Packet | Notes |
| --- | --- | --- |
| Version | `01` | Reply `[01, hi, lo]`, expects v9 |
| Get LightInfo | `08 41` | effect, speed, rgb, brightness (max 210) |
| Set LightInfo | `07 41 effect 00 speed r g b bright` | effect 1 = per-key |
| Set per-key RGB | `07 42 row col count r g b ...` | linear over 15x5, 9 triples max |
| Get per-key RGB | `08 45 row col count` | read stored frame |
| Key telemetry | `02 96 17 00 00 off_hi off_lo count` | u16be per slot at byte 8 |
| Save to flash | `03 96 12` | explicit Save/Reset only |

## Persistence

- Browser: `mad68-prefs-v1` in localStorage (theme, palette, style overrides, active and last studio tabs, controls).
- The collection under `madctrl-saved-v1` holds 40 local snapshots. `savedLibrary.ts` handles filtering, renaming, removal and selection. Older embedded presets migrate only after a successful storage write. Legacy onboard effects remain as archived references with their colour, speed, brightness and a link to the official driver. They cannot trigger device writes.
- Animator saves one draft under `madctrl-loop-v1`. The shared decoder in `loops.ts` accepts original version 1 byte arrays and version 2 base64 layers. The limit is four layers. It checks the name, blend flag, default frame duration and optional matching `durations` array (50 to 1000 ms in 10 ms steps) and 1 to 96 frames of 225 RGB bytes each. Unused slots stay zero. Brightness is a studio output setting outside the file.
- GIF import in `gif.ts` uses the browser's ImageDecoder. It maps pixels across the actual key widths, composites transparency over black, and preserves supported GIF delays. Unsupported timing or extra frames are resampled. A separate `madctrl-loop-v1-source` record associates the previous draft with the converted loop for removal across reloads. Inputs are bounded to 32 MiB, 2048 pixels per side, 480 source frames, 80 million decoded pixels and 96 seconds. The editable loop is limited to 96 frames.
- Daemon: `%APPDATA%/MAD68Lighting/background.json`, `settings.json`, `daemon.log`. The tray reads the packaged `studio-url.txt` beside the launcher. HTTP requests cannot set its destination.
- Schema reads coerce and clamp stored values.

## Rendering invariants

- Frame smoothing is a one-frame blend in both JS and Python: `prev` stays the raw previous frame. Storing the smoothed output caused exponential attenuation and frozen animations at high smoothing.
- Sharpness/low-cut is applied after smoothing in both renderers.
- Background reactive styles keep a black base; there is no ambient background.

## Known technical debt

1. The controller still handles USB scheduling, rendering and parts of the UI. Split those responsibilities into smaller modules while preserving report order and playback timing.
2. `src/index.css` holds the legacy design-system component layer inside Tailwind's `@layer components`. New UI should use Tailwind utilities and `@theme` tokens; migrate old classes incrementally.
3. UI state lives mostly in DOM elements. Moving to explicit controllers or React state can be done per feature.
4. Playwright uses simulated device reports. Physical keyboards still need separate release checks.

## Routing and 404

`src/routes.ts` recognises `/styles`, `/animator`, `/saved`, `/setup` and `/privacy`. The root opens Style library. The compatibility entry `/presets` replaces itself with `/styles` while retaining query and fragment. History navigation keeps one engine and canvas mounted. Adjustment links use `#palette`, `#device` or `#calibration`. Vite emits a static HTML entry for each route and the recovery document `404.html`. Unknown paths render `NotFound.tsx`.

The build uses `pageInfo` to generate per-route descriptions, canonical URLs, an HTML introduction and crawlable links. The sitemap lists the root, Animator, setup and privacy pages. Style aliases point to the root. Saved presets and 404 responses use `noindex`. Navigation updates metadata in place. The release workflow builds for the production origin and deploys the verified tag to Cloudflare Pages.

## LED colour balance

MAD68 LEDs are not colour-balanced from the factory, so the driver applies a default wire-output channel gain of `r=1.0, g=0.60, b=0.70` (OpenMAD documents the expected range as roughly 1.0/0.6/0.7; its eye-tuned 0.23/0.27 turned white pink on V2 Ultra boards) before sending frames. Both the browser engine and `background/mad68d.py` use the same defaults; prefs/config carry `gainsVersion: 3` and legacy neutral `{1,1,1}` and the old `{1,0.23,0.27}` prefs/configs are migrated once to the balanced defaults while explicit calibrated values are preserved.

## Background handoff restore

The Windows x64 release uses `scripts/package_tray.py` to bundle the Python runtime, tray icon and official origin in one executable. In a frozen build, the startup command uses the permanent EXE path. The daemon binds its loopback port before restoring playback so a second instance leaves the active stream alone.

The default executable accepts only the production studio. A separate `--dev` build embeds a marker at packaging time to allow the two local Vite origins on port 5173. The public release directory excludes this binary. The HTTP status response reports the runtime and development flag without disclosing local paths. The browser checks status before handing off a style or loop, so an unreachable tray leaves the current stream alone.

The typed client in `backgroundClient.ts` validates daemon state, snapshots and trigger depth. Browser requests use the origin in the packaged `studio-url.txt`. With a source checkout and no address file, the daemon recognises local development and preview ports. Studio downloads and release settings are documented in [RELEASE.md](RELEASE.md).

When the browser takes over local lighting (`stopDaemonForLocalWrites`), the engine records the last daemon config and a `bgNeedsRestore` flag. If the tab is then closed or navigated away while the browser stream overrides the daemon, `pagehide`/`beforeunload` sends the remembered config back to the daemon (`POST /config` with keepalive and a beacon fallback) so the keyboard resumes the previous background style instead of freezing on the last browser frame. Explicit Stop clears the remembered config.
