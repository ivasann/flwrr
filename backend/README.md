# flwr development Worker

The Worker serves the frontend and handles Google OAuth, session verification, logout, account-scoped journal CRUD and database health. Journal updates use versions and deletion markers to protect offline changes. PDFs remain in browser storage.

## Local setup

From backend with Node 22+ installed, run the following commands.

```sh
npm ci
npm test
npm run db:local
npm run dev -- --ip 127.0.0.1 --port 8787
```

For local Google login, register http://127.0.0.1:8787/auth/google/callback as a development redirect. Set GOOGLE_REDIRECT_URI to that URL alongside GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the ignored .dev.vars file before starting Wrangler. Open http://127.0.0.1:8787/ using that exact origin. Missing OAuth configuration can produce a 503 from /auth/me even when /health succeeds.

## Development release checks

- Run the repository tests and use `npx wrangler deploy --dry-run` to validate the bundle.
- Verify the flwr-api-dev Worker, flwr-dev D1 binding, registered callback and both Google secrets in the development account. Keep secrets out of source control.
- Compare the remote schema and migration history with migrations/ before applying pending changes. Migration 0003 adds columns and must not be replayed on an already upgraded database.
- After a development deployment, check /health, Google sign-in, account switching, offline reload and reconnection with test accounts. Avoid logging cookies, OAuth responses or entry contents.
