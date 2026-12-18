<div align="center">

# flwr.

**A little more room for thought.**

A quiet, local-first journal for writing, reflecting and finding clarity.

[Open flwr](https://flwrr.pages.dev/) · [What's new](https://flwrr.pages.dev/changelog.html) · [Release history](CHANGELOG.md)

![Illustrated preview of the flwr journal interface](docs/flwr-preview.svg)

<sub>Illustrated product preview, not a browser screenshot.</sub>

</div>

## A space for words

flwr brings writing, reflection and focus into a single, understated workspace. The interface is designed to feel personal without getting in the way of the words.

### Available in the public beta

- **Journal** — create, search, pin, favourite and reorder entries.
- **Make it yours** — Japanese Ink and Moonstone palettes, typography, entry aesthetics and subtle motion.
- **Living Ink** — expressive typing, custom carets and graphite-inspired annotations.
- **Focus** — a dedicated writing experience with fewer distractions.
- **PDF library** — import and read PDFs, save passages, and resume your reading position. Files and reading data are stored in the browser's IndexedDB.
- **Take your words with you** — JSON backup and restore, plus Markdown export.

PDF imports currently support files up to 60 MB; password-protected PDFs are not supported. Keep the original PDF files as a separate backup.

## Local-first, by design

The current public beta stores journal entries in your browser. Local profiles are not authenticated accounts or password protection. Export a backup before clearing browser data or moving devices. People with access to your browser may be able to access your entries.

### Keeping your journal safe

- Use JSON backup and restore when moving your journal to another browser or device.
- Keep a separate copy of your backup before clearing site data, resetting your browser or reinstalling it.
- Use Markdown export when you want a portable, readable copy of your writing rather than a journal restore file.
- Treat exported journals as private documents and store them somewhere you trust.

The public beta does not synchronize entries between devices automatically. A backup is the recommended way to transfer your journal until account-based synchronization is released.

## Under the hood

| Layer | Technology |
| --- | --- |
| Interface | HTML, CSS and JavaScript |
| Local storage | Browser storage |
| Public hosting | Cloudflare Pages |
| Development backend | Cloudflare Workers and D1 |
| Deployment | GitHub Actions |

## In development

The [integration preview](https://github.com/ivasann/flwrr/pull/4) brings together Google OAuth, account-scoped journal APIs, a durable offline synchronization queue and conflict recovery alongside the existing PDF reader. PDF files and annotations remain on the device.

These changes are not released to the public Pages site. Live authentication and cross-device acceptance testing are still required before release.

## Development verification

See [backend setup and release gates](backend/README.md). With Node 22+, Python, Playwright and Chromium installed, run:

```sh
npm --prefix backend ci
npm --prefix backend test
node --test tests/*.test.mjs
python -m unittest discover -s tests -v
```

These automated tests do not replace real Google sign-in and cross-device acceptance checks.

## Run locally

```sh
git clone https://github.com/ivasann/flwrr.git
cd flwrr
python -m http.server 8000 --directory frontend
```

Open [localhost:8000](http://localhost:8000). This serves the static frontend; authenticated features require the development Worker.

## Project layout

```text
frontend/                 Journal, themes and release history
.github/workflows/        Cloudflare Pages deployment
docs/flwr-preview.svg     Illustrated product preview
CHANGELOG.md              Version history
```

See the [changelog](CHANGELOG.md) for the public release history.

---

<div align="center">

*Write. Observe. Understand.*

flwr is proprietary software. All rights reserved.

</div>
