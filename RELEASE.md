# FLWR Pages release 26

Deploy only `frontend/` to the `flwrr` Cloudflare Pages project. Run `python build-pages.py` after editing `pages-router.js` or imported backend code. Verify with `node check-pages.mjs` and `npm test --prefix backend`. Do not deploy `backend/wrangler.jsonc` to production; it targets development.

## Production database

The documented pre-payment baseline contains seven application tables: `users`, `oauth_attempts`, `sessions`, `account_deletions`, `journal_vaults`, `entitlements`, and `webhook_events`. For the current Razorpay rollout, apply only `0007_razorpay_orders.sql` to the independently verified `flwr-production` D1 database. That creates the eighth application table and the Pages Worker health check requires those eight tables. `0008_dodo_payments.sql` is additive and committed for Dodo, but keep it unapplied in production until Dodo test-mode checkout, signed webhook, deduplication, and refund handling have passed. Before enabling Dodo with `DODO_PAYMENTS_ENABLED=true`, apply `0008_dodo_payments.sql`; at that point the health check also requires the ninth table. Do not replay migrations `0001`–`0006`, drop or rebuild tables, or point production at `flwr-dev`. Both payment tables reference existing `users(id)`; they do not rewrite entitlements or customer records.

## Payment configuration

India uses Razorpay for a one-time ₹299 lifetime purchase. Keep automatic capture enabled. Required Pages variable: `RAZORPAY_PAYMENTS_ENABLED=true` only after Razorpay test-mode checkout/webhook/refund tests pass; keep it unset/false until then. Required Pages secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Webhook: `https://flwr.space/api/billing/webhooks/razorpay`. Enable `payment.captured` and `refund.processed`.

International checkout uses the existing Dodo product ID and API key, with a USD 12 one-time product. Configure Adaptive Currency in Dodo Dashboard (Settings → Pricing) for local-currency display and conversion. Do not send `billing_currency` from FLWR; Dodo applies the customer's billing country. Required Pages secret: `DODO_PAYMENTS_WEBHOOK_KEY` (separate from the API key). Required variables: `DODO_PAYMENTS_API_KEY`, `DODO_PRODUCT_ID`, `DODO_PAYMENTS_ENABLED`, and `DODO_PAYMENTS_ENVIRONMENT` (`test_mode` or `live_mode`) only for legacy unprefixed API keys. Prefixes `dodo_test_` and `dodo_live_` select the matching host automatically. Test and live API keys and webhook signing keys are distinct. Checkout remains disabled unless `DODO_PAYMENTS_ENABLED=true`; keep it unset/false until Dodo test-mode checkout/webhook/refund tests pass. Keep Razorpay checkout disabled with `RAZORPAY_PAYMENTS_ENABLED` unset/false until its test-mode checks also pass.

Dodo webhook: `https://flwr.space/api/billing/webhooks/dodo`; subscribe to `payment.succeeded`, `payment.failed`, `payment.cancelled`, and `refund.succeeded`. Only verified succeeded payments grant premium. Only full refunds revoke Dodo-sourced premium. Existing Polar webhook processing remains for historical payments; Polar checkout is no longer offered; the legacy Polar webhook endpoint remains only to process historical events. An already-active entitlement from another provider is not overwritten by Razorpay or Dodo events.

## Verification and activation

Use Dodo test API credentials and a test webhook secret against a non-production test environment first. Use Razorpay test key ID, key secret, and webhook secret in a test environment first. Verify captured payment, duplicate webhook, full refund, and entitlement preservation. Do not set live Dodo mode / enable production checkout until those tests pass. No live transaction should be used as a test. Dodo test and live credentials are distinct.

Production database schema rollout and Pages deployment are separate actions. After applying `0007`, verify `/api/health`; it should report `database: connected`. The Dodo table is checked only after `DODO_PAYMENTS_ENABLED=true`. Verify `/api/features` after the Pages Worker deployment. No unrelated auth, vault, encryption, or sync modules should be changed.
