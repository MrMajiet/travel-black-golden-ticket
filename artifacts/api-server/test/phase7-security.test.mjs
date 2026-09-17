import assert from "node:assert/strict";
import test from "node:test";

// Phase 7 security invariants: restricted CORS, CSRF protection on
// cookie-authenticated mutations and secure session cookie flags. The
// adversarial login rate-limit lives in zz-rate-limit.test.mjs so it runs
// after every test that needs to log in (it temporarily blocks the client IP).
const baseUrl = process.env.ADMIN_API_URL ?? `http://localhost:${process.env.API_PORT ?? 5000}`;
const password = process.env.ADMIN_PASSWORD ?? "change-me-please";
const trustedOrigin = String(process.env.ADMIN_TESTING_ORIGIN ?? "http://localhost:3000");

async function jsonRequest(path, init = {}) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  let body;
  try {
    body = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body, headers: response.headers };
}

test("CORS does not reflect untrusted origins", async () => {
  const { status, headers } = await jsonRequest("/api/healthz", {
    headers: { origin: "https://evil.example" },
  });
  assert.equal(status, 200);
  assert.equal(headers.get("access-control-allow-origin"), null, "untrusted origin must not be reflected");
});

test("CORS allows explicitly trusted origins with credentials", async () => {
  const { status, headers } = await jsonRequest("/api/healthz", {
    headers: { origin: trustedOrigin },
  });
  assert.equal(status, 200);
  const allowOrigin = headers.get("access-control-allow-origin");
  assert.equal(allowOrigin, trustedOrigin, "trusted origin should be allowed");
  assert.equal(headers.get("access-control-allow-credentials"), "true", "credentials must be allowed for the admin cookie");
});

test("session cookie is httpOnly with an appropriate SameSite policy", async () => {
  const response = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert.equal(response.status, 200, "login should succeed");
  const cookie = response.headers.get("set-cookie") ?? "";
  assert.match(cookie, /HttpOnly/i, "session cookie must be httpOnly");
  assert.match(cookie, /SameSite=lax/i, "session cookie must use SameSite=lax");
  assert.match(cookie, /Path=\//i, "session cookie must have a path");
});

test("authenticated mutations are rejected without a CSRF token", async () => {
  const loginResponse = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const loginBody = await loginResponse.json();
  assert.equal(loginResponse.status, 200);
  const cookie = loginResponse.headers.get("set-cookie")?.split(";")[0] ?? "";
  const csrfToken = loginBody.csrfToken;
  assert.ok(csrfToken, "login must return a CSRF token");

  const missing = await jsonRequest("/api/admin/logout", {
    method: "POST",
    headers: { cookie },
  });
  assert.equal(missing.status, 403, "mutation without a CSRF token must be rejected");

  const tampered = await jsonRequest("/api/admin/logout", {
    method: "POST",
    headers: { cookie, "x-csrf-token": `${csrfToken}zzz` },
  });
  assert.equal(tampered.status, 403, "tampered CSRF token must be rejected");

  const valid = await jsonRequest("/api/admin/logout", {
    method: "POST",
    headers: { cookie, "x-csrf-token": csrfToken },
  });
  assert.equal(valid.status, 204, "mutation with the correct CSRF token must succeed");
});

test("the CSRF token is bound to the session", async () => {
  const loginResponse = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const loginBody = await loginResponse.json();
  const cookie = loginResponse.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert.equal(loginResponse.status, 200);

  const session = await jsonRequest("/api/admin/session", { headers: { cookie } });
  assert.equal(session.status, 200);
  assert.equal(session.body.authenticated, true);
  assert.equal(session.body.csrfToken, loginBody.csrfToken, "session endpoint must return the same CSRF token");

  const loggedOut = await jsonRequest("/api/admin/logout", {
    method: "POST",
    headers: { cookie, "x-csrf-token": loginBody.csrfToken },
  });
  assert.equal(loggedOut.status, 204);

  const withoutSession = await jsonRequest("/api/admin/logout", {
    method: "POST",
    headers: { "x-csrf-token": loginBody.csrfToken },
  });
  assert.equal(withoutSession.status, 401, "requests without a session cookie must not authenticate");
});