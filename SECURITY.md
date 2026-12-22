# Security Policy

## Supported versions
Only the latest release receives security fixes.

## Reporting a vulnerability
Please **do not** open a public issue. Use GitHub's private reporting:
**Security → Report a vulnerability** on this repository. You will get a reply
within 7 days.

## Design
- Runs offline; no remote content is loaded.
- Electron renderer uses `contextIsolation`, no Node integration, and a narrow
  preload API. Pages are served from a custom `app://` protocol restricted to the
  app folder.
- Exports never overwrite existing files.
