<div align="center">

# flwr.

**A little more room for thought.**

A quiet space to write, reflect, and read.

[Open flwr](https://flwr.space/) · [Changelog](CHANGELOG.md) · [Report a bug](https://github.com/ivasann/flwrr/issues)

![flwr journal preview](docs/flwr-preview.svg)

</div>

## About

flwr is a personal journal and PDF reading space built around a simple idea: your thoughts deserve room to breathe.

It brings everyday writing, reading, and reflection into one calm workspace—without turning your journal into another noisy productivity dashboard.

## What you can do

- **Write and organise** — create, search, pin, and organise journal entries.
- **Make it yours** — choose from custom themes and entry styles.
- **Stay focused** — use focus mode for distraction-free writing.
- **Read with intention** — open PDFs and save meaningful passages.
- **Keep a copy** — export and restore your journal with a JSON backup.
- **Take your words elsewhere** — export entries as Markdown.

## Product principles

- **Quiet by design.** The interface should support the thought, not compete with it.
- **Personal by nature.** A journal should feel like your own space.
- **Portable writing.** Your words should not be trapped in a single format.
- **Thoughtful software.** Prefer useful details and reliable behaviour over feature clutter.

## Getting started

### Run the frontend locally

From the repository root:

```sh
python -m http.server 8000 --directory frontend
```

Then open [http://localhost:8000](http://localhost:8000).

This starts the frontend only. Features that depend on the Cloudflare backend require the development environment and its configured services.

## Data and backups

Use the in-app JSON export to keep a backup of your journal. Store original PDF files separately; an exported journal backup should not be treated as a backup of those source documents.

Review the app's current data and sync behaviour before relying on it as your only copy of important writing.

## Project links

- **Live app:** [flwr.space](https://flwr.space/)
- **Development API:** [flwr API dev](https://flwr-api-dev.rishivasanth01.workers.dev/)
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)
- **Issues and feedback:** [GitHub Issues](https://github.com/ivasann/flwrr/issues)

---

<div align="center">

*Write. Observe. Understand.*

</div>
