# FLWR Pages release 25
Deploy only frontend/ to the flwrr Pages project. Run python build-pages.py after editing pages-router.js or its imported backend code. Test with node check-pages.mjs and run node --test tests/*.test.js from backend/. Do not deploy backend/wrangler.jsonc to production. It targets development.

The production DB binding uses flwr-production. Its seven application tables were initialized from the relevant schema sections, including sessions.created_at. Do not replay the development migrations. Routes are limited to authentication, encrypted journal vaults, gated billing and health. The other backend modules are not exposed.

Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as production secrets. Direct Google OAuth returns to https://flwr.space/auth/google/callback. Only flwr.space serves authenticated API calls. Guest journals on www remain local to www. Check /api/health and /api/features after deployment.

Manual encrypted journal sync merges entries for signed-in accounts only. Cloud envelopes have a 1.5 MB limit. Deleted entries can return. No PDF upload or passphrase recovery. Use a separate test account for cross-device verification.

Polar requires verified product, benefit and organization IDs, access token and webhook secret. Leave BILLING_ENABLED unset until checkout, entitlement and refund tests are complete. No live transaction was tested.
