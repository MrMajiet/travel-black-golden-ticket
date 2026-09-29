import assert from "node:assert/strict";
import test from "node:test";

// The public read surface is rate limited so one client cannot monopolise the
// API. The health endpoint and the admin/import routes must stay reachable
// regardless of how many public reads a client has made.
//
// Every test file drives the same server from the same IP, and the limiter
// counts per IP. So this file resets the limiter before and after each case,
// otherwise exhausting the budget here would throttle the files that follow.
const baseUrl = process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.API_PORT ?? 5000}`;
const max = Number(process.env.PUBLIC_RATE_LIMIT_MAX ?? 60);

async function resetLimiter() {
  const response = await fetch(`${baseUrl}/api/__test__/public-rate-limit/reset`, {
    method: "POST",
  });
  assert.equal(response.status, 204, "the test-only limiter reset must be available");
}

/** Burn through the public budget and report the codes seen along the way. */
async function exhaustPublicBudget() {
  const codes = [];
  for (let i = 0; i < max + 30; i += 1) {
    codes.push((await fetch(`${baseUrl}/api/standings`)).status);
    if (codes.at(-1) === 429) return codes;
  }
  return codes;
}

test("public reads are rate limited past the configured ceiling", async (t) => {
  await resetLimiter();
  t.after(resetLimiter);
  const codes = await exhaustPublicBudget();
  assert.ok(
    codes.includes(429),
    `expected /api/standings to return 429 after ${max} requests, saw ${[...new Set(codes)]}`,
  );
});

test("an over-limit response tells the client when to retry", async (t) => {
  await resetLimiter();
  t.after(resetLimiter);
  let retryAfter = null;
  for (let i = 0; i < max + 30; i += 1) {
    const response = await fetch(`${baseUrl}/api/standings`);
    if (response.status === 429) {
      retryAfter = response.headers.get("retry-after");
      break;
    }
  }
  assert.ok(retryAfter, "a 429 must carry a Retry-After header");
  assert.ok(Number(retryAfter) > 0, "Retry-After must be a positive number of seconds");
});

test("the health endpoint is not rate limited", async (t) => {
  await resetLimiter();
  t.after(resetLimiter);
  await exhaustPublicBudget();
  for (let i = 0; i < 20; i += 1) {
    const response = await fetch(`${baseUrl}/api/healthz`);
    assert.equal(response.status, 200, "health checks must never be throttled");
  }
});

test("admin routes are not throttled by the public limiter", async (t) => {
  await resetLimiter();
  t.after(resetLimiter);
  await exhaustPublicBudget();
  // Unauthenticated admin calls must still be rejected on their own merits
  // (401), not by the public rate limiter (429).
  for (let i = 0; i < 20; i += 1) {
    const response = await fetch(`${baseUrl}/api/admin/snapshots`);
    assert.equal(response.status, 401, "admin routes must reject anonymous callers, not throttle them");
  }
});
