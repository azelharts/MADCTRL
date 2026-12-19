# Product and design workflow

Use the running studio as the reference for layouts, interactions and screenshots.

## 1. Product brief

For every feature write a short brief in `docs/prd/<feature>.md`:

- Problem and user outcome
- Constraints (WebHID only, lighting only, protocol v9, browser support)
- Acceptance criteria
- Out of scope

## 2. Research and plan

- Inspect current code, protocol notes and similar tools.
- For visual redesigns, review a relevant Awwwards project and a Codrops implementation. Check each idea against lighting accuracy, readability and reduced motion.
- List risks: HID contention, daemon timing, localStorage schema changes.
- Choose the smallest vertical slice that can be tested on hardware.

## 3. Design the interface

- Check the running studio in both themes at desktop, tablet and phone widths.
- Use variables for colour, type, spacing and radius from `docs/DESIGN_SYSTEM.md`.
- Build or update components, never detach tokens into raw hex values.
- Keep component names aligned with code names (Button, IconButton, ConnectionSwitch, SidebarTab, SidebarCard, Slider, Toggle, Modal, KeycapPreview).

## 4. Design handoff to code

| Design unit | Code target |
| --- | --- |
| Colour/type/spacing variables | `@theme` tokens in `src/index.css` |
| Button, toggle, slider variants | `.btn*`, range input and switch rules in `src/studio.css` over `src/index.css` |
| Shell layout | `src/components/layout/*` |
| Studio panels | `src/components/studio/*` and `src/studio.css` |
| Routes and static entries | `src/routes.ts` and `vite.config.ts` |
| Library, menus and overlays | `src/engine/savedLibrary.ts`, `choices.ts`, `tour.ts` and `src/workspace.css` |
| Local playback | `src/engine/previewClock.ts` and the canvas in `Stage.tsx` |
| Reactive dots | `src/engine/dotField.ts` and `src/studio.css` |
| Animator | `src/components/studio/Animator.tsx`, `src/engine/animator.ts` and `src/animator.css` |
| Image palette | `ImagePalette.tsx`, `imagePalette.worker.ts` and the palette controls in `LeftColumn.tsx` |
| Timeline | `Timeline.tsx`, `timeline.ts` for edits, `frameGestures.ts` for drag, seek and pan |
| Guide illustrations and recovery page | `GuideDrawing.tsx`, `NotFound.tsx` and `src/guides.css` |
| Modals | `src/components/modals/*` |
| Engine-controlled behaviour | `src/engine/index.ts` behind `initMadctrlEngine()` |

Rules:
1. Map every new visual unit before writing code. Reuse an existing component or Tailwind token first.
2. Add new Tailwind utilities for new layout; keep engine-toggled classes stable.
3. Record any new DOM id or state class in the component and engine in the same change.
4. Add types to `src/types/` when a shape crosses component or engine boundaries.

Open `/presets` and check that `/styles` replaces it without changing the device. Check legacy entries in Saved presets and confirm that they offer no Apply action. Verify that saved styles apply in place, Back and Forward restore the correct tab and reconnecting leaves desktop playback unchanged. Check loop handoff and restart with a supported keyboard.

Run `npm run package:daemon` after changing the files bundled with the Windows tray app. When the brand changes, render the PNG assets and transparent tray icon from `public/assets/logo.svg`. Include `tray.png` beside `mad68d.py` in the daemon ZIP. Verify that both ZIP copies under `background/` and `public/background/` are identical and match the source files.

Download through the header and Setup guide and check the packaged `studio-url.txt`. With no canonical domain, in-app downloads use the current origin. Set `MADCTRL_STUDIO_URL` to the HTTPS production origin at build time to cover direct ZIP links as well. Verify Open lighting studio after extracting the complete archive.

Switch two live styles during a stream. Check that the previous RGB frame blends into the next, the connection and daemon buttons keep their geometry, and pressing a slider interrupts its movement. Import a GIF with variable frame timing, edit the length of a range and remove the GIF after reloading. Try opening the template picker while the timeline scrolls. Verify that a running style continues under Animator, that Space and Ctrl+C respond together in Test keys, and that copying frames only intercepts shortcuts in the timeline. Compare measured output with a 90 fps target. Repeat with reduced motion.

## 5. Implementation slices

Check physical disconnect during streaming and read-only reconnect. Verify an unlisted USB device is ignored without opening a handle or sending reports. Add tracks for A and S, try chords in Test keys, and verify Delete cannot edit while testing. In edit mode try layer deletion, undo, hex palette paste, saved presets and JSON reload. Hide and restore the browser tab during both play and pause. Check the background travel threshold, reactive daemon playback and the update prompt with a previous daemon.

Keep PRs small (roughly 150 to 500 lines):
scaffold -> layout -> component -> behaviour -> tests -> docs.

## 6. Review gates

Use `npm run verify` and the [release checklist](RELEASE.md). A clean checkout needs `npm ci` and a Playwright-compatible Chromium browser. Browser tests serve the build on a separate loopback port and simulate WebHID and tray responses.

Before merge:
- TypeScript strict check passes
- Build passes
- npm audit clean
- Python daemon compiles. Check both the origin-specific source ZIP and the portable Windows x64 build with `--check`.
- Browser fake-WebHID regression passes
- Security checklist from `madctrl-conventions` checked (input validation, no innerHTML with user data, localhost daemon only)
- Accessibility check (labels, focus, reduced motion)

## 7. Commit and release

- Conventional Commits only (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `ci`).
- Update `docs/` when architecture, tokens or workflows change.
- Contributions target `staging`. Promote the verified revision to `main` as the owner. Check the EXE and its SHA-256 in the automatically prepared draft and publish a stable semantic version to deploy. Follow [Release checks](RELEASE.md).

## 8. Reuse on future projects

1. Start from the same docs skeleton: ARCHITECTURE, DESIGN_SYSTEM, ROADMAP, WORKFLOW.
2. Install only the needed skills: Vercel React best practices/composition, security hardening, frontend accessibility, writing guidelines.
3. Define the UI tokens and primary interaction before building the screens.
4. Keep an explicit DOM or API contract between design-driven UI and imperative logic.
5. Use the same release checklist and conventional commits from day one.
