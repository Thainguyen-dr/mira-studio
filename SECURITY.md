# Security Policy

_Mira Studio · © 2026 Đỗ Quốc Thái Nguyên_

## Supported versions
Only the latest release receives security fixes.

## Reporting a vulnerability
Please **do not** open a public issue. Use GitHub's private reporting:
**Security → Report a vulnerability** on this repository. You will get a reply
within 7 days.

## Design
- AI models are verified: the Stable Diffusion and object removal files downloaded on first use are checked against
  SHA-256 hashes built into the app; a mismatch is deleted and never loaded.
- The generative AI runs in separate helper processes (`mira-gen`, `mira-erase`) that only read the model folder and
  temporary images, and talk to the app over stdin/stdout (no network, no ports).
- Document windows (license, privacy…) run with JavaScript disabled; external links open in your browser.
- Runs offline; no remote content is loaded.
- Electron renderer uses `contextIsolation`, no Node integration, and a narrow
  preload API. Pages are served from a custom `app://` protocol restricted to the
  app folder.
- Exports never overwrite existing files.
