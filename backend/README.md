# flwr backend — development only

Proprietary flwr development backend. This initial foundation exposes only GET /health and a read-only SELECT 1 check. No accounts, journal APIs, PDF uploads, authentication, payments, or premium access are implemented yet.

## Local development (Node 22+)

From the repository root:

```sh
cd backend
npm install
npm test
npm run db:local
npm run dev
```

In a second terminal:

```sh
curl -i http://127.0.0.1:8787/health
```

Expected HTTP 200 with {"service":"flwr-api","status":"ok","database":"connected"}. Local Wrangler data is separate from the dashboard database. Do not use --remote during local testing.

The migration reproduces the six dashboard-created tables and three indexes. It is idempotent but does not verify or repair differences in existing schemas. Before any future remote migration, compare the actual database schema. No deployment command is provided; deployment requires separate authorization.

Never commit Cloudflare tokens, .dev.vars, .env files, session secrets, or user data. The database ID in wrangler.jsonc identifies the development resource and does not grant access. Authentication will be handled by a managed identity system; never trust client-supplied user IDs. Every future private route must enforce authenticated ownership. PDF storage and server-side entitlement checks are future work. Keep existing frontend local data intact until cloud migration is verified.
