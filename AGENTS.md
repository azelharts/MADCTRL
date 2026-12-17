# AGENTS.md — MADCTRL

Repository guidance for AI coding agents and maintainers.

## Read first

1. `.claude/skills/madctrl-conventions/SKILL.md` — project architecture, styling,
   protocol, security and testing rules (mandatory).
2. Companion skills in `.claude/skills/`:
   - `vercel-react-best-practices`
   - `vercel-composition-patterns`
   - `vercel-react-view-transitions`
   - `web-design-guidelines`
   - `writing-guidelines`
   - `security-and-hardening`
   - `frontend-a11y`

## Quick rules

- Stack: React 19 + Vite 6 + TypeScript (strict) + Tailwind CSS v4 + GSAP via npm.
- The React/Vite app lives at the repository root (`src/`, `public/`, `vite.config.ts`). Build the static site into `dist/`.
- Keep DOM IDs/classes used by `src/engine/index.ts` stable; update engine and shell together.
- Lighting commands only — never add firmware flashing or performance/keymap writes.
- Validate all untrusted input (WebHID reports, daemon HTTP JSON, localStorage).
- Daemon listens on `127.0.0.1:8765` only; no secrets in repo; external links `noopener noreferrer`.
- Design artifacts (FigCraft/Figma) must mirror real assets and layout: exact `public/assets/logo.svg` geometry, `LAYOUT_ROWS` key layout, Dark + Light themes, Desktop/Tablet/Mobile + Menu states, Setup/Privacy pages, real prototype transitions, visual screenshot verification. See the Design artifact parity section in `.claude/skills/madctrl-conventions/SKILL.md`.
- Keep docs in `docs/` (ARCHITECTURE, DESIGN_SYSTEM, ROADMAP, WORKFLOW, RELEASE) in sync with code. Use a graphical README banner and a 1920×1080 GIF of the studio. Avoid em dashes in the README.
- Before committing, run `npm run verify` (includes `npm run typecheck` and `npm run build`), `node --check public/ascii.js`, `python -m py_compile background/mad68d.py background/render.py` and `npm audit --omit=dev`. See `docs/RELEASE.md` for prerequisites.
- Use Conventional Commits for every commit: `feat:`, `fix:`, `docs:`, `refactor:`, `style:`, `test:`, `chore:`, `build:`, `ci:`. Prefer a short imperative summary after the prefix. Do not add AI co-author lines to commits.

## Run locally

```bash
npm ci
npm run dev          # React studio at http://127.0.0.1:5173
```

Daemon source and scripts live in `background/`.

- For FigCraft/Figma parity work follow `.claude/skills/figcraft-design-parity/SKILL.md` (live DOM/CSS capture → nested auto-layout frames → prototype wiring → screenshot verification). Do not hand-place flat coordinates.
