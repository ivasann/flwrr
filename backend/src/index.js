import {journalVault} from "./vault.js";
import { handleEntries } from "./entries.js";
import { handleAuth } from "./auth.js";
import { handleOtp } from "./otp.js";
import { handleKeys } from "./keys.js";
import { handleSync } from "./sync.js";
import { handleBlobsAndBackups } from "./blobs.js";
import { handleBilling, regionalPrice } from "./billing.js";
import { handleAccount } from "./account.js";
import { json } from "./json.js";

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if(path==="/api/journal-vault")return journalVault(request,env);
    if(path==="/api/features"){
      const price=regionalPrice(request);
      const razorpay=!!(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET&&env.RAZORPAY_WEBHOOK_SECRET&&env.DB);
      const dodoKey=env.DODO_PAYMENTS_API_KEY||"";
      const dodoEnv=dodoKey.startsWith("dodo_test_")||dodoKey.startsWith("dodo_live_")||env.DODO_PAYMENTS_ENVIRONMENT==="test_mode"||env.DODO_PAYMENTS_ENVIRONMENT==="live_mode";
      const dodo=!!(dodoKey&&dodoEnv&&env.DODO_PRODUCT_ID&&env.DB);
      const provider=request.cf?.country==="IN"&&price.currency==="inr"&&razorpay?"razorpay":request.cf?.country!=="IN"&&dodo?"dodo":null;
      return json({google:!!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&env.GOOGLE_REDIRECT_URI===new URL(request.url).origin+"/auth/google/callback"),billing:!!provider,razorpay,dodo,polar:false,provider,price});
    }
    if (path.startsWith("/auth/otp/")) return handleOtp(request, env);
    if (path === "/auth" || path.startsWith("/auth/")) return handleAuth(request, env);
    if (path.startsWith("/api/keys/")) return handleKeys(request, env);
    if (path.startsWith("/api/sync/")) return handleSync(request, env);
    if (path.startsWith("/api/blobs/") || path === "/api/backups" || path.startsWith("/api/backups/")) {
      return handleBlobsAndBackups(request, env);
    }
    if (path.startsWith("/api/billing/")) return handleBilling(request, env);
    if (path === "/api/account" || path.startsWith("/api/account/")) return handleAccount(request, env);
    if (path === "/api" || path.startsWith("/api/")) return handleEntries(request, env);
    if (path !== "/health") {
      // Only the development Worker serves the existing static journal alongside auth.
      if (env.ASSETS && (request.method === "GET" || request.method === "HEAD")) {
        return env.ASSETS.fetch(request);
      }
      return json({ error: "not_found" }, 404);
    }
    if (request.method !== "GET") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
    }
    try {
      // Constant read-only query; never return DB metadata or customer records.
      const row = await env.DB.prepare("SELECT 1 AS ok").first();
      if (row?.ok !== 1) throw new Error("Unexpected health result");
      return json({ service: "flwr-api", status: "ok", database: "connected" });
    } catch {
      return json({ service: "flwr-api", status: "unavailable", database: "unavailable" }, 503);
    }
  }
};
