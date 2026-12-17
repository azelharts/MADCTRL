# MADCTRL Design System

The keyboard is the primary work surface. Use a continuous deck between the sidebar and library, a dark physical keyboard in both themes and orange for actions and state. Reserve multicolour graphics for real palette and LED data.

Keep the title, dot field and keyboard in the same position across Style library, Animator and Saved presets. Place the editing tools and their hints below the keyboard so picking a trigger, changing tools and testing a project preserve the canvas position.

## Brand

### Logo

- The isometric mark shares its perspective with the sidebar switch. A white waveform sits on a dark keycap with a bright orange base.
- Files: `public/assets/logo.svg` (source), `logo.png`, `favicon-32.png`, `apple-touch-icon.png`, `og-image.png`.
- The Windows tray loads `background/tray.png`, a transparent 64px render of the same SVG.
- Clear space: keep at least half the mark width around it. Minimum size: 16px favicon, 24px navbar, 64px app/tray context.

### GitHub README

Use the sidebar switch illustration and orange dot field for the wide MADCTRL banner. Record the studio preview at 1920×1080 in preview mode. Keep still frames for both themes in `docs/images/` for readers who prefer reduced motion.

### Voice

- Short, direct, active. Say what the control does and what happens next.
- No hype words, no em dashes, no chatbot filler.
- Technical facts stay exact: 346 styles, protocol v9, 127.0.0.1:8765.

## Tokens

The shared tokens live in `src/index.css`. `src/studio.css` defines the studio layout, interaction colours and responsive rules.

| Token | Light | Dark | Tailwind token |
| --- | --- | --- | --- |
| Background | `#eeede8` | `#101113` | `--color-bg` (`--bg`) |
| Field surface | `#ffffff` | `#18191b` | `--color-field` (`--field-bg`) |
| Action | `#ff6332` | `#ff6332` | `--action` |
| Accent text | `#b93406` | `#ff8051` | `--hot` |
| Foreground | `#101113` | `#eeeeee` | `--color-fg` |
| Secondary text | `#38373a` | `#c9c7c5` | `--color-fg-2` |
| Muted text | `#5a5d63` | `#aaacb2` | `--color-muted` |
| Rule | `#11121524` | `#343537` | `--color-rule` |
| Rule strong | `#11121547` | `#505256` | `--color-rule-strong` |
| Accent | `#fb460d` | `#fb460d` | `--color-accent` |

Typography:

- Display/UI: **Barlow** 400 to 700.
- Keycap legends: **Barlow Semi Condensed** 500 to 700.
- Labels/data: **IBM Plex Mono** 400/500.
- Tailwind tokens: `--font-sans`, `--font-mono`, `--font-condensed`.

## Layout and controls

- At desktop widths use a 216 to 260px navigation rail, a flexible canvas and a 335 to 470px library. Both columns scroll independently. Keep the mode indicator aligned with the whole row.
- Up to 1140px the rail opens as a drawer. At 980px and below the order is keyboard, browser, adjustments and footer. Keep the keyboard visible during edits when viewport height allows. The compact header uses an icon for the daemon download.
- Header actions include theme, download and connection. Show device identity and connection state when space permits. The primary action uses dark ink on orange.
- Stage shows the current selection, playback state, previous, play/pause, next and shuffle. The canvas retains the real layout and a dark chassis. Side walls carry the RGB colour, with consistent bevel widths on longer keys.
- Controls groups the adjustments for the current effect. Palette edits style colours. Calibration adjusts output gains on a connected board. Keyboard contains Save to keyboard and Reset lighting. Run in background sits at the bottom of the inspector for styles and loops. Keep its icon and label centred as one group.
- The library presents default colour strips, names and kinds. Search and collection filters preserve the active style. Save preset stores the look locally. Keyboard memory saves a still frame and links to the official driver for built-in effects. Paste accepts one to six hex colours. The palette selector keeps the mono label readable and wraps the copy and reset actions as needed.
- Use 6px corners on actions and 10px on dialogs. Use labelled range controls with tick marks, numeric values and contextual help.
- Give the selected frames a numeric Duration control above the time ruler. Show mixed values explicitly. Use orange for the current tick and insertion line. Dragging the ruler seeks, Pan moves the viewport and dragging a card moves the selected frames together. Turn off and disable Pan whenever all frames fit, including after edits and resizes. Keep arrow buttons available for moving frames without dragging.
- Animator pairs a paintable keyboard and frame strip with a brush, timing controls and file actions. Use orange to identify the selected frame. Keep local preview, direct streaming and daemon playback distinct. Show layer count, frame selection, duration and frame limit.
- Guides replace the workspace. The logo, rail and header remain. Use the same isometric projection for the Setup keyboard and Privacy lock. Preserve the 5x7 glyphs generated by `public/ascii.js` on guides and the recovery page.

## Motion

- Place the connection prompt below the keyboard so a disconnected board leaves the preview and timeline usable. Show the model and its preview-only limitation together. Put unsent changes beside Run in background and confirm desktop playback with a dismissible notification once the daemon reports it is running.
- Animator opens in Select. Pair icons with tool names, keep the current action next to the keyboard and show the trigger separately from selected keys. Use Brush to paint, Gradient to drag or pick endpoints, and Eraser to clear. Frame widths reflect duration and labels show milliseconds.
- Keep Main loop, per-key tracks and the optional Typing preset distinct. Show the remaining frame budget for the current timeline. Test keys plays all tracks with destructive actions disabled. In edit mode, Delete and Backspace act on the focused layer or frame group. Background trigger is a shared lighting preference.

- Slide the sidebar selection over 380ms. Keep the keyboard in place. Reserve scrollbar space and a fixed title area. Stagger changed controls by 28ms over a 320ms reveal. Blend displayed key and dot intensity for 300ms on a style change. A paused preview uses a straight line and the word Paused.
- Replace the title along a moving orange cursor in 410ms. Only the current title enters the live region. Ease the slider fill and thumb together over 360ms on programmatic changes. Direct input takes over immediately.
- Keep the connection and background controls in place during short device writes. The disconnected colour treatment is reserved for unavailable actions.
- Never transform the guide scroll container or ancestors of the fixed watermark. Reveal only the foreground children.
- Monochrome dots follow the active effect at individual pixel coordinates. The pointer never drives the field. Palette strips loop while hovered.
- Saved presets uses borderless rows with a palette strip or keyboard thumbnail. Menus use the shared choice controls. Archived onboard effects show a link to the official driver in place of Apply.
- Honour reduced motion, including pseudo-elements. Start local playback paused with an explicit Play button. The tutorial opens from Resources.

## Animator layouts

Keep the canvas size and position consistent across the three lighting tabs at standard desktop and tablet sizes. Limit its width on short screens to keep the controls within reach. The timeline adapts to the space below the toolbar. The inspector scrolls independently. On narrow screens, use Timeline and Project settings to share the space below the keyboard. Keep Save preset available in both views. Allow the active panel to scroll when zoom or extra messages reduce the available space.

Use the running app and the screenshots in `docs/images/` to verify both themes. Update the screenshots when the studio changes.
