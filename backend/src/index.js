// flwr development API. No private data routes until authentication is ready.
function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    }
  });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path !== "/health") return json({ error: "not_found" }, 404);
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
