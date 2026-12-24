# FLWR Pages release 27

Deploy only `frontend/` to the `flwrr` Cloudflare Pages project. Run `python build-pages.py` after editing `pages-router.js` or imported backend code. Verify with `node check-pages.mjs` and `npm test --prefix backend`. Do not deploy `backend/wrangler.jsonc` to production; it targets development.

## Production database

The documented pre-payment baseline contains seven application tables: `users`, `oauth_attempts`, `sessions`, `account_deletions`, `journal_vaults`, `entitlements`, and `webhook_events`. For the Razorpay rollout, apply only `0007_razorpay_orders.sql` to the independently verified `flwr-production` D1 database. That creates the eighth application table, and the Pages Worker health check requires those eight tables. Do not replay migrations `0001`–`0006`, drop or rebuild tables, or point production at `flwr-dev`. `razorpay_orders` references existing `users(id)`; it does not rewrite entitlements or customer records.

Dodo Payments needs no payment table. Its checkout session, payment verification and refund status are read from the Dodo API, so no `0008` migration exists and none should be created for this release.

## Payment configuration

India uses Razorpay for a one-time ₹299 lifetime purchase. Keep automatic capture enabled. Required Pages secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Checkout is offered as soon as those three secrets and the `DB` binding are present; there is no separate enable flag. Webhook: `https://flwr.space/api/billing/webhooks/razorpay`. Enable `payment.captured` and `refund.processed`.

Razorpay flow: `POST /api/billing/checkout` creates the order server-side with the price from `regionalPrice` and records it in `razorpay_orders` for the authenticated user. After Checkout, `POST /api/billing/verify` checks the payment signature, fetches the payment from Razorpay, and grants premium only when the order, amount, currency and `captured` status all match. Duplicate confirmations are rejected through the `webhook_events` key `razorpay:verify:<payment_id>`. The webhook is the recovery and refund path: `payment.captured` grants, `refund.processed` revokes only when the payment is fully refunded.

International checkout uses Dodo Payments for a one-time USD 12 product. Required Pages secrets: `DODO_PAYMENTS_API_KEY`, `DODO_PRODUCT_ID`, `DODO_PAYMENTS_WEBHOOK_KEY` (the Standard Webhooks signing secret, distinct from the API key). The API host follows the key prefix: `dodo_test_` uses `test.dodopayments.com`, `dodo_live_` uses `live.dodopayments.com`; an unprefixed key must declare `DODO_PAYMENTS_ENVIRONMENT` (`test_mode` or `live_mode`). An ambiguous Dodo configuration fails closed: `/api/features` reports `dodo: false` and every Dodo route returns 503. Checkout sends `billing_currency: "USD"`, a single-item `product_cart`, and `metadata.flwr_user_id` / `metadata.flwr_product_id`; it never sends `flwr_order_id`.

When the customer returns from checkout the page calls `POST /api/billing/dodo/confirm` with the `payment_id` from the return URL; the Worker fetches `GET /payments/{payment_id}` from Dodo and requires: status `succeeded`, `refund_status` not `full`, currency `USD`, `total_amount - tax = 1200`, no discounts, matching `flwr_user_id` and `flwr_product_id` metadata, and one cart line of quantity 1 with no addons. Duplicate confirmations are rejected through the `webhook_events` key `dodo:confirm:<payment_id>`.

Dodo webhook: `https://flwr.space/api/billing/webhooks/dodo`; subscribe to `payment.succeeded` and `refund.succeeded`. The webhook is verified with the Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`, five-minute tolerance) and is only a trigger: the Worker re-reads the payment from Dodo before changing anything, records the `webhook-id` in `webhook_events` (`dodo:<webhook-id>`), grants only a fully verified succeeded payment, and revokes only when Dodo reports `refund_status: "full"`. `GET /api/billing/entitlement` repeats the same refund check on every read, so a missed webhook is reconciled on the customer's next request. Existing Polar entitlements are preserved; no Polar checkout, webhook or pricing code is deployed.

## Verification and activation

Use Dodo test API credentials and a Razorpay test key ID, key secret and webhook secret in the isolated payment test environment first. Verify captured payment, duplicate confirmation, full refund, and entitlement preservation. Do not set live Dodo keys or live Razorpay keys in a test environment. No live transaction should be used as a test. Dodo test and live credentials are distinct.

Production database schema rollout and Pages deployment are separate actions. After applying `0007`, verify `/api/health`; it should report `database: connected`. Verify `/api/features` after the Pages Worker deployment: `razorpay` and `dodo` report whether their secrets are present, `provider` reflects the visitor's country, and `entitlement` reports that entitlement checks are available to any signed-in account regardless of provider. No unrelated auth, vault, encryption, or sync modules should be changed.
