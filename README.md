# flwr.

**A space for words.** A minimalist, local-first journal for writing, observing and understanding yourself at your own pace.

[Open flwr](https://flwrr.pages.dev/) · [Update log](https://flwrr.pages.dev/changelog.html) · [Changelog](CHANGELOG.md)

![Illustrated preview of the flwr journal interface](docs/flwr-preview.svg)

*Illustrated interface preview, not a browser screenshot.*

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

## Development

- Cloudflare Workers + D1 (development)
- Google OAuth (in progress)
- Cloud storage and sync (planned)

flwr is proprietary software. All rights reserved.

*Write. Observe. Understand.*
