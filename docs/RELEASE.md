# MADCTRL release checks

Keep the studio and its Windows tray package together. The tray app, source archive and browser client must agree on supported features and the deployment origin.

## Reproduce the checks

Use Node 24, npm and Python 3.11 or later. The tests run against a production build. Use installed Chrome on Windows or install the Playwright Chromium build on Linux.

```sh
npm ci
npx playwright install --with-deps chromium
npm run verify
```

On Windows with Chrome installed, skip the browser installation line. Set `PW_CHANNEL=msedge` to exercise installed Edge. The browser runner reserves `127.0.0.1:4381`. Run one suite at a time. Its network fixture handles tray requests and uses virtual keyboard reports. It does not control a physical board.

| Command | Coverage |
| --- | --- |
| `npm run typecheck` | Strict checking of the full application, WebHID controller, tests and build configuration. |
| `npm test` | Timeline edits, frame budgets, format compatibility, reactive mixing, palette, routes, board adapter, packaged files and daemon response handling. |
| `npm run test:daemon` | Python rendering, timing and project validation. Windows also exercises isolated state, depth and an HTTP handoff on a temporary local port. |
| `npm run build` | Production HTML entry points, static assets, hosting headers and fallback page. |
| `npm run test:e2e` | Playwright against the current `dist/`. Includes keyboard and touch gestures, accessibility checks, persistence, layout stability, device simulation and downloads. |

The GitHub Actions workflow checks JavaScript and Python syntax, audits production dependencies and runs the full suite on Ubuntu. A separate Windows job covers the tray app. Examine failing traces under `test-results/` or the CI report. Keep screenshots and traces private if a test uses real user files. Automated accessibility checks cover part of WCAG. Check keyboard-only use, focus order, zoom and a screen reader on each release.

## Prepare the package

1. Run `npm run package:daemon` after changing a bundled file. The script emits reproducible source ZIPs in `background/` and `public/background/`. Keep both in sync. Each contains seven files without settings or user projects.
2. With `MADCTRL_STUDIO_URL` unset, run `npm run verify`, `python -m py_compile background/mad68d.py background/render.py scripts/package_tray.py`, `node --check public/ascii.js`, `npm audit --omit=dev` and `git diff --check`. Review production dependencies and licences. Confirm the Windows and Linux CI checks on the release revision.
3. On Windows x64, build with CPython 3.12 in a clean virtual environment. The Windows CI job performs the same packaging and offline diagnostic.

```powershell
$builder = Join-Path $env:TEMP 'madctrl-tray-builder'
py -3.12 -m venv $builder
$python = Join-Path $builder 'Scripts\python.exe'
& $python -m pip install --only-binary=:all: -r scripts/tray-requirements.txt
& $python scripts/package_tray.py
Get-FileHash artifacts/windows/MADCTRL-Tray.exe -Algorithm SHA256
```

4. Compare the hash with `artifacts/windows/MADCTRL-Tray.exe.sha256`. Keep both files outside Git. The unsigned EXE includes the official studio origin, runtime, licence notices and tray icon. Its `--check` diagnostic runs without opening the HTTP service, registering startup or connecting hardware. The package must fit the [Pages asset size limit](https://developers.cloudflare.com/pages/platform/limits/).
5. Build for production as shown below. Use an HTTPS preview and check the header and setup guide download the same binary. Some local HTTP environments intercept executable downloads. Test a separate local build with the source ZIP. The download button adds the configured HTTPS origin or the current page origin to `studio-url.txt`. With no configured origin the direct ZIP is for local development.
6. Archive the verified build and matching downloads. Record the revision, package checksum, browser versions, board model and QA result. Omit device serials and user drafts.

## Developer tray

For local work, use the source ZIP from the development site or build a separate executable with `& $python scripts/package_tray.py --dev` in the prepared environment. The latter writes `artifacts/windows-dev/MADCTRL-Tray-Dev.exe`. Keep this build off public releases. It trusts the official studio and the exact HTTP origins `127.0.0.1:5173` and `localhost:5173`. Only run trusted local projects on that port while using this build.

Quit the current tray, copy the chosen EXE to a permanent folder and launch it. If startup is enabled, the app updates the existing per-user startup entry to that path. Check `http://127.0.0.1:8765/status` for `runtime` and `development`. Confirm the studio shows **EXE (dev) · Idle** before starting a local session. To return to the official build, quit the developer tray and launch the release EXE.

## Promotion and release notes

1. Contributors target `staging` with a pull request. Resolve review conversations and pass `verify` and `windows-daemon` on the current base. The owner can bypass the staging PR gate. Neither branch allows deletion or force pushes.
2. Review the diff from `main` to `staging`. The owner can fast-forward `main` to the verified staging revision or merge a promotion PR from this repository's `staging`. Only the owner can update `main`. After a direct fix on `main`, bring that fix back into `staging` before the next promotion.
3. After both jobs pass on `main`, the draft job generates GitHub notes and lists the latest 30 commits. It uses the package version or increments the patch of the last stable release when the package version has not advanced. For a larger version change, bump the package and lockfile together before promotion.
4. Review [the release draft](https://github.com/azelharts/MADCTRL/releases). Add highlights above the generated marker. Verified owner pushes to main refresh unedited highlights from [the changelog](../CHANGELOG.md) and preserve custom highlights. The draft job verifies the Windows artifact and attaches both the EXE and checksum. Check both assets against the release revision.
5. Complete the checks below before publishing. Only the owner publishes a stable release. The production job checks that the tag matches the current verified tip of `main`, verifies the published EXE against its checksum, builds that exact revision and uploads the studio and the same binary to Cloudflare Pages. Missing assets or a mismatched checksum stop the deployment. Drafts, prereleases and branch pushes cannot deploy production. Release tags beginning with `v` are protected against updates and deletion.

## Cloudflare Pages configuration

The production site is [madctrl.pages.dev](https://madctrl.pages.dev/). Cloudflare Pages serves `dist/` through Direct Upload. The production environment accepts release tags matching `v*`. Store `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in its GitHub Actions secrets. Limit the API token to the project account with Cloudflare Pages Edit permission. Use a dedicated token and keep the local Wrangler login on the developer machine.

Reproduce the production build in PowerShell with the EXE in `artifacts/windows/`. Builds without it or for another domain offer the source ZIP.

```powershell
$env:MADCTRL_STUDIO_URL = 'https://madctrl.pages.dev'
npm run build
Remove-Item Env:MADCTRL_STUDIO_URL
```

Inspect `dist/_headers`, `dist/404.html`, `dist/robots.txt`, `dist/sitemap.xml`, `dist/background/MADCTRL-Tray.exe` and the daemon ZIP. Run the browser suite against the default build for local-origin checks. After publication, verify the deployment workflow and the URLs below. The workflow checks the live revision and compares the Windows download byte for byte with the published release.

If the Pages token is absent, the production job waits about six minutes for a manual upload. From an authenticated workstation, download the `pages-<attempt>` artifact from that release run into an empty folder. Confirm `revision.txt` equals the release commit and the verified tip of `main`. Verify the EXE checksum against the release. Use `npx --yes wrangler@4.175.0 pages deploy <folder> --project-name madctrl --branch main --commit-hash <commit>`. Keep the local OAuth login on the workstation. If verification times out, rerun the production job while the tag still matches `main`.

When changing origins, export editable animations first. Browser storage stays with the original origin. Download and extract a fresh daemon package from the new site so the tray link and allowed origin match. See [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) and [static response headers](https://developers.cloudflare.com/pages/configuration/headers/).

## Hosting checks

- Fetch [robots.txt](https://madctrl.pages.dev/robots.txt) and [sitemap.xml](https://madctrl.pages.dev/sitemap.xml) after the first release. Confirm all listed canonical URLs return HTTP 200 without redirects. Submit the sitemap to a verified Google Search Console property. Check the root and Animator with URL Inspection. Keep browser-local saved presets and error pages out of the index.

- Serve `dist/` over HTTPS. Preserve route directories including `presets/` for legacy links. Return the built `404.html` with a 404 status for unknown pages.
- Confirm that the host applies `dist/_headers`. Hosts without this convention need equivalent settings at the HTTP layer. Keep the CSP response header, especially `frame-ancestors`, which is unavailable in a meta policy. The generated HTML also includes a policy for hosts with limited header support. Test workers, image sampling, the screen eyedropper, cancellation, GIF import, local fonts and local daemon playback after any policy change.
- Revalidate HTML and the direct daemon download on each visit. Hashed JS and CSS assets may use long-lived caching. Keep the previous hashed assets available during rollout so open tabs can still load the download chunk.
- Check direct loads, reload, Back and Forward on all routes. Check both themes at 390, 820, 1024 and 1440 pixels. Confirm the unknown-route recovery link works. Verify that the tray opens the intended origin after installation.

## Real-device sign-off

Use a supported protocol v9 board with a known lighting state and close competing lighting apps. Obtain the owner's approval before overwriting persistent lighting. The automated checks never replace this step.

1. Start a style in Chrome and Edge. Switch styles and hide the tab. Confirm playback resumes without changing a manual pause. Unplug, reconnect and check that opening the studio leaves existing playback alone.
2. Check the LED blend on a transition. Test a chord and the spacebar in the focused studio. In another application, compare light touches and full presses against Background trigger. Record any model-specific travel differences.
3. Create two key tracks, change a duration, duplicate and drag a selection, then undo. Test keys should play the project without changing it. Compare the screen with direct USB playback.
4. On a Windows x64 machine without Python, quit any older daemon and launch the EXE from a permanent folder. Send the project to the background, close the browser, reopen the studio and restart the tray app. Check the chosen origin, handoff, Stop, and recovery after a disconnect. Verify the user can disable startup.
5. On an approved test board, save a still frame and reconnect. Check reset separately. Confirm an unsupported protocol remains read-only and other brands are absent from the chooser.

## Rollback

If lighting behaves unexpectedly, stop playback in the tray and disconnect the studio. Preserve a JSON export of the current project before downgrading. Restore the previous static build together with its matching tray app and source archive. Revalidate cached HTML and downloads. Quit the current tray app before starting the previous version. Keep the original site origin so browser drafts remain accessible. Recheck opening the studio, direct play, Stop and the tray link before resuming rollout.
