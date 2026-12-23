# FLWR Pages release 25
Deploy only frontend/ to the flwrr Pages project. Run python build-pages.py after editing pages-router.js or its imported backend code. Test with node check-pages.mjs and run node --test tests/*.test.js from backend/. Do not deploy backend/wrangler.jsonc to production. It targets development.

The production Pages project is expected to expose its D1 database through the `DB` binding. The currently documented production baseline is seven application tables: `users`, `oauth_attempts`, `sessions`, `account_deletions`, `journal_vaults`, `entitlements`, and `webhook_events`. These were initialized from the relevant schema sections, including `sessions.created_at`.

Migration `0007_razorpay_orders.sql` is a separate, additive extension. After it is applied to the independently verified production database, the expected application schema contains those seven tables plus `razorpay_orders` (eight tables total), with index `idx_razorpay_orders_user`. The generated Pages Worker health check now requires that post-migration eight-table schema. Until the actual Pages production binding, remote schema, and migration history have been inspected and approval is given, treat the live database as unverified and do not apply this migration. Do not replay migrations `0001`–`0006` or point production at the development `flwr-dev` database.

Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as production secrets. Direct Google OAuth returns to https://flwr.space/auth/google/callback. Only flwr.space serves authenticated API calls. Guest journals on www remain local to www. Check /api/health and /api/features after deployment.

Manual encrypted journal sync merges entries for signed-in accounts only. Cloud envelopes have a 1.5 MB limit. Deleted entries can return. No PDF upload or passphrase recovery. Use a separate test account for cross-device verification.

Polar requires verified product, benefit and organization IDs, access token and webhook secret. Leave BILLING_ENABLED unset until checkout, entitlement and refund tests are complete. No live transaction was tested.
