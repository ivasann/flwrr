<div align="center">

# flwr.

**A little more room for thought.**

A calm, local-first space to write, reflect, read and find clarity.

[Visit flwr.space](https://flwr.space/) · [Changelog](CHANGELOG.md) · [Report a bug](https://github.com/ivasann/flwrr/issues)

![Illustrated preview of the flwr journal interface](docs/flwr-preview.svg)

<sub>Illustrated product preview, not a browser screenshot.</sub>

</div>

## About

flwr is a deliberately quiet writing workspace. It brings a journal, a focused editor and a PDF reading space together without turning reflection into another productivity dashboard.

## What it includes

- **Journal** — write, search, pin, favourite and reorder entries.
- **Personalisation** — Japanese Ink and Moonstone themes, entry aesthetics, typography and subtle motion.
- **Living Ink** — expressive typing, custom carets and graphite-inspired annotations.
- **Focus mode** — a more spacious, distraction-reduced writing experience.
- **PDF library** — import and read PDFs, save passages and resume reading progress.
- **Portable writing** — JSON backup and restore, plus Markdown export.

PDF imports currently support files up to 60 MB. Password-protected PDFs are not supported.

## Your writing and your data

The journal is local-first. Entries and PDF reading data are stored in the browser, using IndexedDB. Local profiles are not authenticated accounts and are not password protection.

- Export a JSON backup regularly, especially before clearing browser data or changing devices.
- Keep original PDFs separately; a journal backup is not a copy of your PDF library.
- Markdown export creates a readable copy of your writing; JSON is the format for restoring a journal.
- The public app does not automatically synchronize journal entries between devices.

Never assume that data stored in one browser is backed up elsewhere.

## Platform and architecture

| Area | Technology |
| --- | --- |
| Frontend | HTML, CSS and JavaScript |
| Browser data | IndexedDB |
| Hosting and edge runtime | Cloudflare Pages and Workers |
| Account data | Cloudflare D1 |
| Authentication | Google OAuth |
| Payments | Razorpay (India) and Dodo Payments (international) |
| CI | GitHub Actions |

The repository contains account, journal-vault and billing Worker code alongside the local-first frontend. Payment availability depends on the environment's server-side configuration and provider verification; the presence of integration code does not by itself mean a checkout is live or production-tested.

## Environments

- **Production:** [https://flwr.space](https://flwr.space)
- **Development preview:** [flwr-api-dev](https://flwr-api-dev.rishivasanth01.workers.dev/)

The development preview is separate from production. Do not use it to infer production account, database or payment status. Test changes in the development environment before considering a production release.

## Run locally

Serve the static frontend from the repository root:

```sh
python -m http.server 8000 --directory frontend
```

Then open [http://localhost:8000](http://localhost:8000).

The command above runs the static frontend only. Worker-backed authentication, account APIs and billing require the configured Cloudflare Worker environment and its server-side bindings. Do not put API keys, OAuth client secrets or payment secrets in frontend files or commit them to Git.

For the Worker test suite:

```sh
cd backend
npm install
npm test
```

## Repository layout

```text
frontend/                 Journal UI and Cloudflare Pages assets/Worker
backend/                  Worker development configuration and tests
backend/migrations/       D1 schema migrations
.github/workflows/        CI and deployment workflows
docs/                     Project documentation and preview artwork
CHANGELOG.md              Public release history
```

## Contributing and bug reports

Bug reports and focused improvements are welcome. Please include the environment (production or development preview), browser, steps to reproduce and any relevant console or Worker error message. Remove personal journal content, tokens, cookies and other secrets before sharing logs.

flwr is proprietary software. All rights reserved.

---

<div align="center">

*Write. Observe. Understand.*

</div>
