import { handleEntries } from "./entries.js";
import { handleAuth } from "./auth.js";
import { json } from "./json.js";

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/auth" || path.startsWith("/auth/")) return handleAuth(request, env);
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
