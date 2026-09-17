import assert from "node:assert/strict";
import test from "node:test";

// Adversarial login rate limit (DB-backed, survives restarts and multiple
// replicas). This file is named to sort after every other test file because
// reaching the limit temporarily blocks the client IP. The test clears the
// bucket again before it finishes so repeated runs stay deterministic.
const baseUrl = process.env.ADMIN_API_URL ?? `http://localhost:${process.env.API_PORT ?? 5000}`;
const password = process.env.ADMIN_PASSWORD ?? "change-me-please";
const rateLimitMax = Number(process.env.ADMIN_RATE_LIMIT_MAX ?? 5);
const windowMs = Number(process.env.ADMIN_RATE_LIMIT_WINDOW_MS ?? 5000);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function attemptLogin(value) {
  const response = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: value }),
  });
  return response.status;
}

async function resetBucket() {
  for (let tries = 0; tries < 3; tries += 1) {
    const status = await attemptLogin(password);
    if (status === 200) return;
    if (status !== 429) assert.fail(`unexpected login status while resetting: ${status}`);
    await wait(windowMs + 1000);
  }
  assert.fail("could not clear a residual rate-limit block");
}

test("repeated failed logins are rate limited (DB-backed)", async () => {
  await resetBucket();

  for (let index = 0; index < rateLimitMax; index += 1) {
    const status = await attemptLogin("wrong-password");
    assert.equal(status, 401, `failed attempt ${index + 1} should return 401`);
  }

  const blocked = await attemptLogin(password);
  assert.equal(blocked, 429, "the correct password must still be blocked after the limit");

  await wait(windowMs + 1000);
  const recovered = await attemptLogin(password);
  assert.equal(recovered, 200, "login must recover once the rate-limit window passes");
});
