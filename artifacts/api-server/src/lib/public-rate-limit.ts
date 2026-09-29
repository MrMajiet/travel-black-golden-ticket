import type { NextFunction, Request, RequestHandler, Response } from "express";
import { isProduction } from "./config";

// ---------------------------------------------------------------------------
// Public read rate limiting
// ---------------------------------------------------------------------------
//
// The admin login limiter is database-backed, because losing that state would
// let an attacker reset their attempt count by waiting for a restart. The
// public standings endpoint is different: it is a cheap, cacheable read, and
// forgetting the counters on restart costs nothing. So this uses an in-memory
// sliding window, which avoids a database write per request.
//
// Trade-off: with several API replicas behind a load balancer the limit is per
// replica rather than global. That is acceptable here, where the goal is to
// stop casual scraping and runaway loops rather than to enforce a hard quota.
// Set PUBLIC_RATE_LIMIT_MAX=0 to disable entirely.

const WINDOW_MS = 60_000;
const DEFAULT_MAX = 60;

function limitForRequests(): number {
  const raw = process.env.PUBLIC_RATE_LIMIT_MAX;
  if (raw !== undefined) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
  }
  return DEFAULT_MAX;
}

/** client IP -> monotonically increasing request timestamps within the window. */
const hits = new Map<string, number[]>();

/** Drop entries nobody has touched recently so the map cannot grow unbounded. */
function sweep(now: number): void {
  if (hits.size < 1024) return;
  for (const [ip, stamps] of hits) {
    const kept = stamps.filter((at) => now - at < WINDOW_MS);
    if (kept.length === 0) hits.delete(ip);
    else hits.set(ip, kept);
  }
}

/**
 * Allow a reasonable number of reads per client per minute, and shed the rest
 * with 429 rather than letting one client monopolise the API.
 */
export function publicReadLimiter(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const max = limitForRequests();
  if (max === 0) {
    next();
    return;
  }

  const now = Date.now();
  const ip = req.ip || req.socket.remoteAddress || "unknown";

  const recent = (hits.get(ip) ?? []).filter((at) => now - at < WINDOW_MS);

  if (recent.length >= max) {
    sweep(now);
    const retryAfter = Math.max(1, Math.ceil((WINDOW_MS - (now - recent[0])) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({
      error: "Too many requests. Please slow down and try again shortly.",
    });
    return;
  }

  recent.push(now);
  hits.set(ip, recent);
  if (recent.length === max) sweep(now);

  next();
}

/** Test-only: forget all recorded hits. */
export function resetPublicReadLimiter(): void {
  hits.clear();
}

/**
 * Test-only reset endpoint. Only mounted when NODE_ENV is not production, so it
 * can never be used to evade the limit on a real deployment. The test suite
 * calls this between cases so one case's exhausted budget does not throttle
 * the tests that follow.
 */
export function publicRateLimitResetHandler(): RequestHandler | undefined {
  if (isProduction()) return undefined;
  return (_req: Request, res: Response) => {
    resetPublicReadLimiter();
    res.status(204).end();
  };
}
