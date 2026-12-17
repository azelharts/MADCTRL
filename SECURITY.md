# Security Policy

## Supported versions

The maintainer ships fixes in the latest stable release. Check [published versions](https://github.com/azelharts/MADCTRL/releases) before reporting a bug.

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Instead, report it
privately using GitHub's [private vulnerability reporting](https://github.com/azelharts/MADCTRL/security/advisories/new)
or contact the maintainer through [Ko-fi](https://ko-fi.com/azelharts).

Include the following information.

- A description of the issue and its impact
- Steps to reproduce
- Affected browser, OS and daemon version
- Any relevant logs, with personal information removed

You can expect an acknowledgement within a few days.

## Scope and design notes

MADCTRL processes keyboard data locally.

- The web app talks to the keyboard only through the browser's WebHID API.
- The optional background daemon listens only on `127.0.0.1:8765`.
- Cloudflare Pages serves the web app. MADCTRL requires no user account and keeps keyboard data, presets and imported GIFs on your device.
- The driver only sends lighting commands and a lighting flash-save command. It
  never flashes firmware or changes performance, keymap or actuation settings.

Reports about leaked secrets, unsafe file handling in the daemon, or ways a
web page could make the daemon run unintended commands are in scope.
