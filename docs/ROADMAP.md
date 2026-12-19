# Roadmap and pre-public plan

## Goal

Open source MADCTRL as a reliable local lighting tool for MADLIONS keyboards, with clear docs, a reproducible design system and a workflow that can be reused on future projects.

## Phase 0: public readiness (next)

- [x] Enable local style preview, filters, shuffle and browser preset saving before connecting hardware.
- [x] Add bookmarkable routes, stable stage layout and a shared local preset collection.
- [x] Support layered Animator snapshots and Windows background playback.
- [x] Import local GIFs, sample the physical key layout and resample timing to the editor limit.
- [x] Blend calibrated RGB output across style changes and browser/daemon handoffs.
- [x] Verify Hall effect lighting triggers and background playback on a physical keyboard.
- [ ] Verify the 300 ms LED transition and frame save on a physical board.
- [x] Add per-key Animator editing, local loop playback, JSON exchange and explicit browser streaming.
- [ ] Verify Animator timing, stop and reconnect on a physical board. Test the packaged tray icon on Windows.
- [ ] Run a real-hardware QA pass on MAD68 HE V2 Ultra: connect, custom trigger chords, saved presets, still-frame save, background handoff, reconnect, daemon restart.
- [x] Cover editing, palette parsing, protocol adapters and daemon rendering with Node and Python tests. Exercise the production build with Playwright and virtual WebHID.
- [x] Add GitHub Actions checks on Linux and Windows. Confirm the first hosted run before release.
- [x] Add frame dragging, ruler navigation, pan, numeric duration and Ctrl or Cmd + D.
- [x] Enable strict type checking in the controller. Extract the style library, key geometry, colour helpers, DOM access and stored preferences.
- [ ] Separate the remaining renderer and USB scheduling code.
- [x] Fit Animator into a stationary workspace and offer separate timeline and settings views on narrow screens.
- [ ] Move remaining legacy component classes in `src/index.css` to Tailwind utilities where they are not toggled by the engine.
- [x] Update README, contributing instructions and issue and PR templates for the React studio.
- [ ] Review the security policy and code of conduct before publication.
- [x] Prepare draft notes and release assets from verified owner pushes to main.
- [ ] Publish the first stable release after the deployment and device checks.
- [x] Deploy [MADCTRL](https://madctrl.pages.dev/) to Cloudflare Pages and use the same origin for Windows playback.
- [ ] Verify repository license and third-party notices (fonts, GSAP).
- [x] Open the source repository to public contributions through staging.

## Phase 1: platform polish

- [ ] Plan the community preset gallery. Keep the current release static and local. Start with a curated, versioned JSON catalogue if needed. Direct community publishing needs persistent storage, a submission API, validation, moderation and abuse reporting. Decide on attribution, licences and privacy before accepting submissions.
- [ ] Typed engine modules and unit tests for protocol + renderers.
- [ ] Component-level tests and accessibility audit (keyboard, screen reader labels, contrast).
- [ ] Saved preset import/export JSON.
- [ ] Redesign keycap preview drawing into pure renderer module with snapshot tests.
- [ ] Optional PWA install manifest and offline shell.
- [x] Package a Windows x64 tray executable with its own runtime and document removal.
- [ ] Sign the executable and validate upgrades on a clean Windows installation.
- [x] Extract palettes locally from images and sample screen colours on supported browsers.

## Phase 2: MADLIONS models and lighting modes

- [x] Separate current board profiles, HID discovery, RGB report encoding and daemon eligibility in `src/engine/boards.ts`.
- [x] Add local 61, 68, 84 and 104-key preview drawings and support reactive layers on Animator loops.
- [x] Limit USB discovery to listed MADLIONS models. Keep other brands out of scope.
- [ ] Generalise Animator frame storage and the daemon to new LED counts before enabling native editing on larger layouts.
- [ ] Add per-model adapters for other matrix sizes. Map key geometry, LED order, transport and background support for each model.
- [ ] Verify the USB identity, lighting protocol and LED order of each candidate MAD60 variant on hardware before enabling writes.
- [ ] Multi-device switching UI.
- [x] Add selected typing triggers, two-colour gradients, per-frame duration and frame copy and paste.
- [ ] More reactive typing kernels.
- [x] Move built-in effects to the official driver and preserve existing local entries as an archive.
- [x] Add per-key timelines, a separate typing test, scoped layer deletion and palette paste.
- [ ] Verify background travel thresholds and units on each supported board against registered keystrokes.

## Phase 3: workflow for other projects

Use the [product workflow](WORKFLOW.md) for planning, design reviews and release checks. Keep the running studio, design tokens and documentation in sync.

## Release checklist

Follow [RELEASE.md](RELEASE.md) for clean installation, hosting configuration, browser automation, hardware verification and rollback.

- [ ] `npm run typecheck`, `npm run build`, `npm test`, `npm audit --omit=dev`
- [ ] `python -m py_compile background/mad68d.py background/render.py`
- [ ] Browser smoke: connect, 346 styles preview, per-key tracks, saved preset modal/apply, background preview, guides, mobile layout
- [ ] Daemon zip rebuilt and tested from a clean folder
- [x] README and studio screenshots match the current UI
- [ ] No secrets, local paths or user-specific files tracked
