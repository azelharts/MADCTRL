# Contributing to MADCTRL

Thanks for taking the time to improve MADCTRL! Bug reports, keyboard protocol
findings, style ideas and pull requests are all welcome.

## Before you start

- Search existing issues and pull requests first.
- For larger changes or new hardware support, open an issue to discuss the
  approach before writing code.
- Only test hardware-affecting changes on a keyboard you own (or are authorized
  to use). Lighting writes are reversible, but never attach firmware flashing
  or performance-setting code to this project.

## Development setup

Use Node.js 24 and npm for the React studio. Install Python 3.11 or later for the
test suite and the optional Windows tray app.

```sh
npm ci
npm run dev
```

Open [the studio](http://127.0.0.1:5173/) in Chrome or Edge. You can work in
preview mode without a device. To test USB lighting, close other keyboard
software before connecting a supported MADLIONS board.

Follow the [Windows playback instructions](README.md#windows-playback) to test
the packaged daemon. For changes to the tray app, run `npm run package:daemon`
and include both updated archives. Run `npm run build` for a static build in
`dist/`.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/components/` | React interface, guides and editing controls |
| `src/engine/` | Lighting, WebHID, editor, rendering and storage |
| `public/` | Fonts, icons, ASCII animation and downloadable archive |
| `background/` | Windows tray app and lighting renderer |
| `tests/` | TypeScript, Python and Playwright checks |

## Pull request checklist

Fork the repository and branch from `staging`. Choose `azelharts/MADCTRL:staging` as the base of your pull request. Resolve review threads and wait for the web and Windows checks. Only the maintainer promotes changes from `staging` to `main`.

- [ ] The change is focused and described clearly.
- [ ] `npm run verify` passes using the [local QA setup](docs/RELEASE.md), and `python -m py_compile background/mad68d.py background/render.py` passes.
- [ ] Verify affected flows with no console errors. Include device and browser details for hardware changes.
- [ ] `npm audit --omit=dev` remains clean after dependency changes.
- [ ] No credentials, personal paths, or local-only files are included.
- [ ] New third-party assets have a compatible license and are credited.

## Style guidelines

- Match the existing design system (CSS variables, square geometry, orange accent).
- Check keyboard focus, labels and reduced motion.
- Preserve the rule that MADCTRL only changes lighting.
- Keep the production site deployable as static files.

## Reporting bugs

Include these details in the bug report template.

- MADLIONS model and USB PID (`0x....`)
- Firmware protocol version shown in the app
- Browser, OS and daemon version
- Steps to reproduce and what you expected to happen
- Console or `%APPDATA%\MAD68Lighting\daemon.log` output if relevant

## Commit messages

Follow [Conventional Commits](https://www.conventionalcommits.org/).

```text
feat: add saved preset modal
fix: keep live preview running after background handoff
docs: clean up README wording
refactor: split studio shell into components
```

Use `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `build` or `ci`.
Start the summary with a verb and put extra context in the body.
