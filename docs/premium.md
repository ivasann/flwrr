# FLWR Premium

The public journal and its PDF reader, exports and restore tools remain free. The editor can switch between light and dark mode and disable writing animations without a license. The portable review copy simulates an unlock in memory and never calls the payment endpoint. Only deploy the project sources.

## Polar setup

Use a one-time product with a license key benefit. This flow validates keys without registering device activations. It expects a reusable Polar checkout link for the same product.

| Cloudflare Pages setting | Value |
| --- | --- |
| POLAR_CHECKOUT_URL | Public HTTPS checkout link under polar.sh/buy/ |
| POLAR_ORGANIZATION_ID | Polar organization ID |
| POLAR_BENEFIT_ID | ID of the license key benefit for Premium |
| POLAR_ACCESS_TOKEN | Encrypted secret with the license_keys:write scope |
| FLWR_COOKIE_KEY | Encrypted secret containing a separate random 32-byte key encoded as base64 |

Keep secrets in Pages. Do not put values in client code, chat, Git or screenshots. A missing configuration keeps checkout hidden.

The Pages Function handles GET, POST and DELETE at /api/premium.json. The static file with the same path is a free-only fallback for a plain file server. Run Pages from the repository root so it includes the functions directory.

After checkout, the buyer enters the key in Settings. The server sends only the license verification fields to Polar. It verifies the organization, benefit, granted status and expiration. A secure HttpOnly cookie holds the encrypted key for up to one year. The verification result is reused for at most 24 hours or until earlier expiry. Removing Premium clears the browser cookie. It does not cancel or refund the purchase. Chrome profiles shared between people also share the unlock.

The appearance controls are local client features. The payment endpoint protects license verification. Never authorize access to server data based on a client theme, flag or CSS class. Reopening offline may temporarily revert cosmetics to the free defaults until the next successful verification. Stored preferences are preserved.

## Checks before selling

Run the browser suite with Python unittest discovery and the endpoint tests with Node's test runner. Confirm a real checkout against the configured product and verify restoration and revocation before advertising paid access. The included tests use fixtures and do not charge a card.

## Bundle selection

Pricing opens from the welcome header and Appearance & motion. The current offer grants all six writing bundles under one license. Each preset updates the palette, seven appearance settings, two entry action settings and three writing settings together. Selecting a preset leaves light and dark mode, writing animation accessibility preferences, layout, pencil colors and journal data alone. Editing a preset's values changes the selection to Custom.

The pricing link records the chosen starting bundle for this tab. When the user returns to that tab and verifies a key, FLWR applies the chosen preset. A customer can also switch bundles in Settings at any time. The separate review build simulates the order summary and unlock without contacting a payment service.
