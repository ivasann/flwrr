# flwr.

**A space for words.** A minimalist, local-first journal for writing, observing and understanding yourself at your own pace.

[Open flwr](https://flwrr.pages.dev/) · [Update log](https://flwrr.pages.dev/changelog.html) · [Changelog](CHANGELOG.md)

![Illustrated preview of the flwr journal interface](docs/flwr-preview.svg)

*Illustrated interface preview, not a browser screenshot.*

## Writing and storage

The journal supports search, pinning, favourites, reordering, focus mode, themes, PDF reading and annotations. Guest entries stay in this browser. On the development Worker, Google sign-in opens a separate journal for each account. Edits save locally first. Pending changes persist across restarts and retry on reconnection. Resolve conflicts before discarding any copies.

PDFs and annotations stay on the device. Passages you explicitly save as journal entries can sync with your account. Signing out can leave data on the device. Use separate browser profiles on shared computers and export a full backup before clearing site storage. Offline use requires a successful initial load. Some external assets may need connectivity on first use.

## Development

The public Pages link serves static files. Use the [development Worker](backend/README.md) for same-origin authentication, journal APIs and D1. The Pages workflow deploys on qualifying main pushes or manual dispatch.

Run from the repository root with Node 22+, Python, Playwright and Chromium installed.

```sh
npm --prefix backend test
node --test tests/*.test.mjs
python -m unittest discover -s tests -v
```

Set CHROMIUM_PATH if using a system Chromium executable.

flwr is proprietary software. All rights reserved.
