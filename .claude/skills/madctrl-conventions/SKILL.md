---
name: madctrl-conventions
description: Project-specific architecture, styling, security and testing rules for MADCTRL (React/Vite/TypeScript/Tailwind studio + Python background daemon). Use before editing any React app, daemon, style, or protocol code in this repository.
---

# MADCTRL engineering conventions

Apply these rules together with:
- `vercel-react-best-practices` (component/performance rules)
- `vercel-composition-patterns` (component API/state composition)
- `security-and-hardening` (input/output, secrets, local network boundaries)
- `frontend-a11y` (keyboard/focus/semantics)
- `web-design-guidelines` (visual consistency)

## Stack

- React 19 + Vite 6 + TypeScript (`strict: true`) in repository root
- Tailwind CSS v4 via `@tailwindcss/vite` (CSS-first: `@theme` tokens in `src/index.css`)
- GSAP 3 installed from npm (`import gsap from 'gsap'`)
- Python 3.11+ daemon in `background/` (stdlib + pystray/Pillow)
- Vite emits the static site, route directories, 404 page and response headers in `dist/`.

## React architecture

```text
src/
  main.tsx, App.tsx
  components/layout    Header, Sidebar, StudioFooter
  components/studio    LeftColumn, RightColumn
  components/guides    GuidesSubpage
  components/modals    ColorPickerPopover, SavePresetModal, HelpModal, FeedbackModal
  components/tour      TourOverlay
  hooks/useMadctrlEngine.ts
  engine/index.ts      imperative WebHID + 346-style renderer + controller
  index.css            Tailwind entry, @theme tokens, @layer components
  types/               shared domain types
```

Rules:
1. **Keep the DOM contract stable.** `engine/index.ts` binds to the IDs/classes rendered by `StudioShell` and child components. Renaming an `id`, `data-*` attribute or state class (`.hidden`, `.active`, `.is-dirty`, etc.) requires updating the engine in the same change.
2. **Do not define components inside components.** Split by feature under `components/<area>/`; keep components focused; use composition instead of boolean prop proliferation.
3. **Prefer static/hoisted JSX** and stable module-level constants. Avoid re-rendering the shell unnecessarily; the engine owns high-frequency frame updates.
4. **One initialization boundary.** Engine initialization lives only in `useMadctrlEngine` (guarded by a ref); never call `initMadctrlEngine()` from components or tests.
5. **Typed boundaries.** New React/TS code must be strictly typed. Keep the controller and DOM helpers under strict checking. Validate external values at the boundary.
6. **No `dangerouslySetInnerHTML` / `innerHTML` with dynamic or user data.** Use `textContent`/React children; the engine may use fixed icon SVG strings only.
7. **Imports:** direct relative imports (no barrel files); keep heavy engine/ASCII initialization out of the initial React render path where possible.

## Styling (Tailwind + design system)

- Documentation lives in `docs/` (ARCHITECTURE, DESIGN_SYSTEM, ROADMAP, WORKFLOW, RELEASE). Update the relevant doc with any architecture, token, workflow or roadmap change. Use a graphical README banner and a 1920×1080 GIF of the studio. Avoid em dashes in the README.
- Tailwind utilities are the default for **new** layout/UI; tokens come from `@theme inline` in `src/index.css`.
- Legacy design-system classes live in `@layer components` and are shared with the controller. Do not delete/rename them without updating engine selectors.
- Preserve the design language: square geometry, orange `#fb460d` accent, IBM Plex Mono micro-labels, dark default theme, light/dark variables on `[data-theme]`.
- Keep responsive behavior at `1140px` (drawer/tablet) and `680px` (mobile).
- Respect `prefers-reduced-motion` for GSAP animations and CSS pulses.
- All interactive controls need accessible labels, visible focus styles and disabled states while disconnected.

## Design artifact parity (FigCraft / Figma / UI mockups)

When generating or editing design files, read the source of truth first and match it exactly:
0. **Template structure:** mirror the OpenSesh Brand Design System template pages: `Core` (Brand + Variables), `Assets` (logo, ASCII art, keyboard asset, icons), `Guidelines` (usage, layout, colour, motion, states) and `Design System` (components in dark and light), then `App Screens`. Do not invent a generic cover/foundations layout.
1. **Brand:** use the geometry from `public/assets/logo.svg` (orange tile, dark keycap, cream waveform M, orange LED bar). Never substitute a letter glyph or generic M tile.
2. **Keyboard preview:** use `LAYOUT_ROWS` from `src/engine/layout.ts` (MAD68 widths and labels), dark keycap tops, cream/white legends, dual legends (shift top-left, base bottom-right), colored transparent side skirts. No uniform placeholder key grid.
3. **Themes:** every app screen needs Dark and Light states using the tokens in `docs/DESIGN_SYSTEM.md`. Dark is default; light uses `#f7f5ef` background, `#efede6` field, `#141314` ink and `#fb460d` accent.
4. **Breakpoints:** include Desktop 1440, Tablet 820 and Mobile 390, plus Menu drawer states.
5. **Required pages/states:** Disconnected (settings dimmed, header switch and banner both accent outline), Connected, Setup guide and Privacy policy with the app sidebar still present and active Guide item, Resources group pinned at the bottom above Ko-fi, theme toggles. Setup/Privacy ASCII background must use the 5x7 ASCII font from `public/ascii.js`, not plain text. Spacebar key must always exist. Do not ship a prototype with only one state.
6. **Prototype:** wire real transitions (Smart Animate for state changes, Move In/Out for drawers, Dissolve for guide pages) and at least one flow per breakpoint/theme.
7. **Verify:** render or screenshot every new screen and inspect before reporting done. Check text centering, clipping, overflow and actual assets.
8. **Tools:** prefer the FigCraft MCP tools for edits, prototype wiring and screenshots; keep generated files outside the source repository.

## Protocol / engine rules

- Only lighting commands. Never add firmware flashing, keymap, actuation or performance-setting writes.
- Supported devices: VID `0x373B`, 5×15 DuckBread boards, protocol v9; validate before writing.
- Serialize lighting actions through `enqueueAction`; stop/await background daemon before local HID writes; settle in-flight sends before mode writes.
- Frame smoothing must stay one-frame blend matching browser/daemon (`prev` = raw previous frame).
- Background daemon binds to `127.0.0.1:8765` only; never expose it on `0.0.0.0`.
- Saved presets and prefs: validate/coerce parsed localStorage values; never trust stored data shapes.
- Do not mention third-party projects in user-facing copy or docs.

## Security checklist (every change)

- No secrets/tokens in source, logs or URLs; `.env*` is ignored.
- Validate all external input (WebHID reports, HTTP JSON, localStorage, URL/data attributes).
- `fetch` to the daemon only at `http://127.0.0.1:8765`; keep CORS/PNA headers minimal.
- External links use `target="_blank" rel="noopener noreferrer"`.
- Run `npm audit` (root) after dependency changes; keep lockfiles committed.
- Do not weaken CSP/headers in `_headers` without approval.

## Testing before commit

```bash
npm run verify
node --check public/ascii.js
python -m py_compile background/mad68d.py background/render.py
npm audit --omit=dev
```

Manual/browser checks (Chrome/Edge):
- Connect/disconnect + reconnect auto-resume; disabled controls before connect.
- All 346 styles preview, Animator tracks and timelines work, no console errors.
- Pause/play, Stop, Reset, Save to keyboard.
- Save preset modal → Saved presets apply → Run in background → live preview continues → Stop background.
- Setup/Privacy guides subpage, modal close buttons, theme toggle, 404 theme.
- Mobile 390px and tablet 820px: no horizontal overflow; drawer works.

## Git & commits

- Use **Conventional Commits** for every commit (`feat:`, `fix:`, `docs:`, `refactor:`, `style:`, `test:`, `chore:`, `build:`, `ci:`) with a short imperative summary.
- Keep commits focused; avoid mixing unrelated refactors, docs and behaviour changes.
- Never push without an explicit user instruction.
- Do not add AI co-author lines to commits (user preference).


### FigCraft parity workflow (see figcraft-design-parity skill)
When updating FigCraft screens, capture the running DOM and computed styles, convert the layout to nested auto-layout frames, wire the interactions and check screenshots for each breakpoint and theme. See the project parity skill for the full process.
