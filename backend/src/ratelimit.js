// D1-backed fixed-window rate limiter. Fails closed (429) when limit is exceeded.
export async function checkRateLimit(db, bucketKey, maxHits, windowSec, nowSec = Math.floor(Date.now() / 1000)) {
  if (!db) return { allowed: true, remaining: maxHits, retryAfter: 0 };
  const windowStart = Math.floor(nowSec / windowSec) * windowSec;
  const row = await db.prepare(
    `INSERT INTO rate_limits (bucket_key, window_start, count)
     VALUES (?, ?, 1)
     ON CONFLICT(bucket_key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
       window_start = excluded.window_start
     RETURNING count, window_start`
  ).bind(bucketKey, windowStart).first();
  const count = Number(row?.count ?? 1);
  const resetAt = windowStart + windowSec;
  const retryAfter = Math.max(1, resetAt - nowSec);
  return {
    allowed: count <= maxHits,
    remaining: Math.max(0, maxHits - count),
    retryAfter
  };
}
