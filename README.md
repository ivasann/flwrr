# flwr.

**A space for words.** A minimalist, local-first journal for writing, observing and understanding yourself at your own pace.

[Open flwr](https://flwrr.pages.dev/) · [Update log](https://flwrr.pages.dev/changelog.html) · [Changelog](CHANGELOG.md)

![Illustrated preview of the flwr journal interface](docs/flwr-preview.svg)

*Illustrated interface preview, not a browser screenshot.*

## Between the Lines — v0.2.0

- A quiet typography-led welcome screen with animated graphite underlining and optional local profiles.
- Japanese Ink and Moonstone themes, custom entry appearances and subtle motion preferences.
- Create, search, pin, favourite, rename, reorder, duplicate and export journal entries.
- Coloured graphite annotations, custom carets, focus mode and an activity garden.
- Local JSON backup and restore, Markdown export and an in-app release history.

## Your journal, on your device

Entries use browser localStorage. Local profiles are not authenticated accounts or password protection. There is no cloud sync, and the app is not guaranteed to work fully offline. Anyone with access to this browser may access its entries. Export a backup before clearing browser storage or moving devices. External fonts and styling resources may require an internet connection.

## Run locally

Requires Python 3 for the simple development server; there is no application backend or build step.

```sh
git clone https://github.com/ivasann/flwrr.git
cd flwrr
python -m http.server 8000 --directory frontend
````

Open http://localhost:8000, or forward port 8000 in GitHub Codespaces.

## Structure

```text
frontend/
  index.html              Journal and welcome screen
  changelog.html          Public release history
  manifest.webmanifest    Web app metadata
  icons/                  App icons
.github/workflows/        Cloudflare Pages deployment
docs/flwr-preview.svg      Illustrated product preview
CHANGELOG.md              Version history
````

## Development and deployment

Develop on a non-production branch and verify journal persistence, keyboard navigation, mobile layout and backup/restore before merging. The main branch deploys the frontend to Cloudflare Pages via GitHub Actions. See [release history](CHANGELOG.md) for changes.

Public beta. Browser-level regression testing remains ongoing.

## Development

- Cloudflare Workers + D1 (development)
- Google OAuth (in progress)
- Cloud storage and sync (planned)

flwr is proprietary software. All rights reserved.

*Write. Observe. Understand.*
