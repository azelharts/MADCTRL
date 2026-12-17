---
name: figcraft-design-parity
description: Build or update FigCraft/Figma screens that must mirror a live web app 1:1. Use when converting real app UI into design files, when hand-positioned FigCraft frames look close but spacing/hierarchy is off, or when a design must match real DOM structure, CSS/Tailwind box model, breakpoints, themes, icons, sliders and prototype states.
---

# FigCraft Design Parity (live DOM → auto layout)

The only reliable way to make a FigCraft file match a real app is to measure the real app and translate its DOM tree + computed CSS into nested auto-layout frames. Do NOT hand-place flat coordinates or approximate components by eye.

## Workflow

1. **Read the source of truth first**
   - Real app CSS/JSX (layout rules, Tailwind utilities, component structure).
   - Real assets: logo SVG geometry, key layout arrays, icon paths, copy.
   - Required states: disconnected/connected, dark/light, desktop/tablet/mobile, menu drawers, guides, modals, tutorial.
2. **Capture the live DOM with computed CSS**
   - Start the dev server and headless Chrome with `--remote-debugging-port`.
   - Use CDP (`Runtime.evaluate` + `getComputedStyle` + `getBoundingClientRect`) to recursively record:
     - tag, id, class list, direct `#text` nodes with Range rects;
     - width/height/x/y, display, flex direction/wrap, rowGap/colGap, padding, margin, grid columns/rows, justify/align;
     - font family/size/weight/style, line-height, letter-spacing, transform, color, background, opacity;
     - border sides/colors/widths, radius, overflow, position, z-index;
     - input `type`, `value`, `checked`, `placeholder`.
   - Capture every breakpoint and state separately (the CSS layout differs). Hide dev-only overlays (tutorial) after the first run has loaded. Keep full-page height on tablet/mobile if the CSS scrolls (fix bugs like unbounded flex lists first).
3. **Convert DOM → nested auto-layout FigCraft frames**
   - One FigCraft frame per HTML element, named `tag#id.class` or a semantic name (`Workbench`, `Palette Box`, `Calibration`, `Nav / Setup guide`, `Tool / …`).
   - Map computed padding → FigCraft `padding [t,r,b,l]`.
   - Map flex row/column → `layout: horizontal|vertical`, `mainAlign`/`crossAlign`, CSS gap.
   - For normal (`min`) flow, use `gap: 0` and insert spacer frames equal to each measured child gap. NEVER use min-gap + spacer + auto gap: the gap is counted twice and drifts children (clips Ko-fi etc).
   - For `space-between`/`center`/`end` flows, use `mainAlign` and the CSS gap.
   - For wrapped flex rows and CSS grids, group children into measured rows (use vertical-overlap detection, not equal y — centered children have different y). Emit a vertical stack of horizontal row frames; for a 2-column + footer grid like `.desk`, emit a horizontal `desk-grid-row` + footer.
   - Stacked breakpoints (tablet/mobile `.desk`) become vertical flow, not side-by-side.
   - Fixed-position drawers/scrims become absolute overlay children of the root frame; skip off-canvas fixed rails on non-menu screens.
   - Closed `<details>` keeps only its `<summary>`. Clip/omit children completely outside scroll containers.
   - Text:
     - Direct `#text` nodes become text layers; text-only inline/block elements collapse into one text layer, but `<button>/<a>/<select>/<textarea>` stay frames.
     - Map computed font family/weight/size, px line-height, px letter-spacing, text-align, text-transform → `textCase`, opacity.
     - Block buttons centre their label: set `layout: horizontal`, `mainAlign: center`, `crossAlign: center`.
     - `.help-dot` (grid place-items center) must use center/center.
   - Frames must ALWAYS set `fills: []` when computed background is transparent. FigCraft frame wrappers default to white otherwise.
   - Borders: full uniform border → `stroke` + `strokeWeight`; single-side borders → absolute 1px line children.
   - Special widgets:
     - `canvas` → recreate key layout/keycap visual with the real layout data.
     - `input[type=range]` → recessed track (`#17161b`, 7px, dark border), accent fill to value %, glass keycap thumb: 17×22, radius 3, vertical linear gradient (`#666a73 → #4a4d55 → #30323a → #1f2126 → #fb460d`), dark outer stroke, white top glass highlight rect, accent bottom glass shade, disabled opacity.
     - `select`/`input`/`textarea` → styled frame + value/placeholder text.
     - SVG-only icon buttons (`#btnMenu`, `#themeToggle`, `#btnPlayPause`, `#btnConnect`, download) → add explicit vector icon nodes; play is filled, menu is three lines, theme is sun in dark mode, plug/download use stroke paths.
     - Pseudos: active tab orange square (5×5 at x0 y19), orange `+` on calibration title, ASCII gradient mask on doc pages.
4. **Integrate into the generator, then rebuild**
   - Keep any generated design files and compressed DOM snapshots outside the app repository.
   - Make page deletion dynamic (read existing page ids from the `.figcraft` zip) because ids change every save.
   - After `figcraft-cli run`, run a separate `wire_prototype.py` that patches interactions/flows directly into `document.json`: connection Smart Animate 320ms, theme Smart Animate 260ms, drawers Move In/Out 280/240ms, guides Dissolve 220ms, sidebar tabs/tools, palette→colour picker, Save current→modal, modal close/backdrop, tutorial skip.
   - Recreate real FigCraft components/variants with MCP `component.create` + `component.combineVariants` (Primary/Secondary buttons dark+light; Connection switch State×Theme; Palette Picker; Colour Picker overlay; Daemon card; Calibration Open; Style row; Disabled slider).
5. **Verify with rendered screenshots — always**
   - Screenshot every new/changed frame at desktop, dark and light, tablet and mobile, plus overlays/modals.
   - Check: text clipping/truncation, centered labels and `?` help dots, icon button centering, hamburger visible, Ko-fi/sidebar bottom not clipped, sliders glass thumb + accent fill, borders, padding rhythm, canvas keyboard, ASCII scale/gradient.
   - Export updated preview PNGs and update docs.

## Classic failures to avoid

- Flat absolute layers with random x/y instead of nested auto layout frames → spacing feels off.
- Using min-gap + spacer while auto gap is still on → cumulative drift and clipped bottom controls.
- Treating flex-wrap or multi-row CSS grid as one horizontal row → actions/columns overflow or vanish.
- Treating tablet/mobile grid rows as side-by-side columns → workbench disappears.
- Forgetting `fills: []` → white rectangles behind tabs/buttons/icons.
- Capture regex bug: `/\s+/` inside a JS template literal becomes `/s+/`, deleting every letter “s”. Write `\\s+` in the template or use a function.
- Skipping SVG nodes loses hamburger/play/theme/download icons; add explicit vectors.
- Forgetting direct text nodes in mixed content (`button` + `span.tab-count`) loses labels.
- Not fixing CSS responsive bugs (unbounded style list making tablet/mobile 12,000px tall) before capturing.
- Claiming done without screenshots of every breakpoint/theme.

## MADCTRL source files

- Use `public/assets/logo.svg` and `src/engine/layout.ts` for the logo and physical keyboard.
- Use the running React app, `docs/DESIGN_SYSTEM.md` and `docs/images/` to check component states.
- Capture screens from the current build when a design artifact is requested.
