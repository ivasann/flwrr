# FLWR Premium

The public journal and its PDF reader, exports and restore tools remain free. The editor can switch between light and dark mode and disable writing animations without a license. The portable review copy simulates an unlock in memory and never calls the payment endpoint. Only deploy the project sources.

## One-time purchase

Premium is a single lifetime purchase, never a subscription. India pays ₹299 through Razorpay; every other country pays $12 through Dodo Payments. `regionalPrice` in `backend/src/billing.js` is the only source of the price, and the Worker never trusts a client-supplied amount or currency. The pricing dialog sends the quote it displayed in `X-Flwr-Price`; a mismatch is rejected with `price_changed` (409) so the customer always sees the amount that will be charged.

| Cloudflare Pages setting | Purpose |
| --- | --- |
| RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET | Razorpay order creation and payment lookup |
| RAZORPAY_WEBHOOK_SECRET | Verifies the `x-razorpay-signature` webhook header |
| DODO_PAYMENTS_API_KEY | Dodo checkout session creation and payment lookup |
| DODO_PRODUCT_ID | The single Dodo lifetime product |
| DODO_PAYMENTS_WEBHOOK_KEY (optional for checkout) | Separate Dodo signing secret; required only when registering the Dodo webhook for event-driven grants/refunds |

Keep secrets in Pages. Do not put values in client code, chat, Git or screenshots. Razorpay checkout requires all three Razorpay settings. Dodo checkout and return-page payment verification use the existing `DODO_PAYMENTS_API_KEY` and `DODO_PRODUCT_ID`; `DODO_PAYMENTS_WEBHOOK_KEY` is a separate, optional signing secret required only if you register the Dodo webhook. Without that webhook secret, the webhook route is unavailable, but checkout/confirmation still work and a full Dodo refund is reconciled on the next authenticated entitlement check. The product referenced by `DODO_PRODUCT_ID` must be a one-time product priced at USD 12. Dodo only honors `billing_currency` as a fixed override when Adaptive Currency is enabled; otherwise its product price or the billing country determines the currency. The Worker rejects non-USD payments, discounts, multiple cart lines, quantities other than one, and add-ons. Configure the product itself accordingly and verify it in Dodo test mode before enabling live checkout. `dodo_test_` API keys select the Dodo test host, `dodo_live_` keys the live host, and an unprefixed key requires `DODO_PAYMENTS_ENVIRONMENT` to be explicitly set to `test_mode` or `live_mode`.

## Entitlement

`entitlements` holds one row per account and feature (`user_id`, `feature`, `source`, `payment_reference`, `status`, `granted_at`, `expires_at`). `GET /api/billing/entitlement` returns `premium: true` only when the row is `active` and not expired, and the request must carry the same `X-Flwr-Account` as the signed-in session. Premium is granted only by the Worker after it has verified the payment with the provider; a redirect from checkout never grants anything by itself. An already active entitlement from another provider is never overwritten.

Razorpay orders are stored in `razorpay_orders` with the server amount and the owning user. Dodo has no local payment table: the Worker reads the payment from the Dodo API during confirmation, on every Dodo webhook, and again when checking an existing entitlement. A full refund revokes access from the webhook, and the entitlement check reconciles a missed webhook on the customer's next request.

The entitlement check is available to every signed-in account as soon as authentication and the database are configured (`entitlement` in `/api/features`); it does not depend on which payment provider is configured for the visitor's country.

## Checks before selling

Run `npm test --prefix backend` and `node check-pages.mjs`. Confirm a real checkout against the configured product in the isolated payment test environment and verify restoration and revocation before advertising paid access. The included tests use fixtures and do not charge a card.

## Bundle selection

Pricing opens from the welcome header and Appearance & motion. The current offer grants all six writing bundles under one license. Each preset updates the palette, seven appearance settings, two entry action settings and three writing settings together. Selecting a preset leaves light and dark mode, writing animation accessibility preferences, layout, pencil colors and journal data alone. Editing a preset's values changes the selection to Custom.

The pricing link records the chosen starting bundle for this tab. When the user returns to that tab and verifies a key, FLWR applies the chosen preset. A customer can also switch bundles in Settings at any time. The separate review build simulates the order summary and unlock without contacting a payment service.
