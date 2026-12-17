# Security Policy

## Supported versions

Security fixes are applied to the latest release on the default branch.

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Instead, report it
privately using GitHub's [private vulnerability reporting](../../security/advisories/new)
or contact the maintainer through [Ko-fi](https://ko-fi.com/azelharts).

Include:

- A description of the issue and its impact
- Steps to reproduce
- Affected browser, OS and daemon version
- Any relevant logs, with personal information removed

You can expect an acknowledgement within a few days.

## Scope and design notes

MADCTRL is designed to run locally:

- The web app talks to the keyboard only through the browser's WebHID API.
- The optional background daemon listens only on `127.0.0.1:8765`.
- No accounts, analytics, telemetry or cloud services are used.
- The driver only sends lighting commands and a lighting flash-save command. It
  never flashes firmware or changes performance, keymap or actuation settings.

Reports about leaked secrets, unsafe file handling in the daemon, or ways a
web page could make the daemon run unintended commands are in scope.
