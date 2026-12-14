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


## Manual acceptance test: journal synchronization

Run this on the development Worker only, using disposable journal entries and two separate browser profiles (A and B). Use the same dedicated Google test account in both profiles, and a different test account for isolation checks. Do not use a private journal as test data. Keep an existing backup before testing offline or conflict recovery.

Record the tested commit, deployment URL, browser/version, date, and pass/fail for each case. A passing automated test suite does not substitute for live OAuth and cross-device verification.

| Case | Procedure | Expected result |
| --- | --- | --- |
| Sign-in and persistence | Sign in on A, create a uniquely titled test entry, wait for the Synced indicator, then reload. | The same title and body remain available. |
| Second device | Sign in on B with the same test account and load the journal. | The entry created on A appears without a manual import. |
| Offline queue | After a successful online load, set A offline using browser developer tools. Edit the test entry, reload while offline, then reconnect. Reload B after A reports Synced. | A retains its unsent edit after reload; B receives the edit after reconnection. |
| Concurrent edits | Open the same disposable entry on both profiles. Disconnect A, edit it on A, edit and sync a different version on B, then reconnect A. | Both versions remain recoverable; one edit does not silently overwrite the other. |
| Account separation | Create a separate guest test entry, then sign in with a different test account in a separate profile. Check both account journals. | Guest entries are not automatically uploaded; neither account receives the other account's entries. |
| Deletion | Delete a disposable synced entry on A, wait for sync, reload B, and check A again. | The entry is absent in both profiles and does not reappear after reload. |
| PDF locality | Import and annotate a disposable PDF on A. Open the same account on B. | The PDF and its annotations are not copied to B; an excerpt deliberately saved as a journal entry can sync. |
| Private API caching | While signed in, inspect Cache Storage in developer tools and the response headers for journal requests; repeat after signing out. | The service worker does not store private API or auth responses. Signed-out journal requests return 401. |

If a case fails, preserve unsynced test entries and capture only a redacted description of the failure. Do not paste journal bodies, authentication headers, cookies, tokens or OAuth callback parameters into an issue. Retest on the development deployment after fixing the cause.

**Release gate:** keep the integration pull request in draft until all live acceptance checks have passed, automated tests have been rerun against the intended release commit, and merge approval has been given. Remove disposable test entries from the development account after verification. Do not clear browser storage while unsynced changes are pending.
