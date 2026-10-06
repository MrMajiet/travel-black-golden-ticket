import assert from "node:assert/strict";
import test from "node:test";

// Phase 8 invariants: the OpenAPI contract is the source of truth. These tests
// exercise the public contact endpoint, the admin audit history endpoint and
// the stricter settings validation introduced in this phase. They are
// non-destructive: every mutating request is either rejected by validation or
// writes back the value that is already stored.
const baseUrl = process.env.ADMIN_API_URL ?? `http://localhost:${process.env.API_PORT ?? 5000}`;
const password = process.env.ADMIN_PASSWORD ?? "change-me-please";

async function login() {
  const response = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert.equal(response.status, 200, `login should succeed, got ${response.status}`);
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "login should set a session cookie");
  const body = await response.json();
  const csrfToken = typeof body.csrfToken === "string" ? body.csrfToken : null;
  assert.ok(csrfToken, "login should return a CSRF token for authenticated mutations");
  return { cookie: setCookie.split(";")[0], csrfToken };
}

async function json(path, init = {}) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  let body;
  try {
    body = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
}

async function adminJson(session, path, init = {}) {
  const method = init.method ?? "GET";
  return json(path, {
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      cookie: session.cookie,
      ...(method !== "GET" ? { "x-csrf-token": session.csrfToken } : {}),
      ...(init.headers ?? {}),
    },
  });
}

function patch(payload) {
  return { method: "PATCH", body: JSON.stringify(payload) };
}

test("public contact endpoint exposes the canonical contact email", async () => {
  const contact = await json("/api/contact");
  assert.equal(contact.status, 200);
  assert.equal(typeof contact.body.contactEmail, "string");
  assert.ok(contact.body.contactEmail.length > 0, "contact email must not be empty");
  assert.match(contact.body.contactEmail, /@/, "contact email must look like an email address");

  const standings = await json("/api/standings");
  assert.equal(standings.status, 200);
  assert.equal(
    contact.body.contactEmail,
    standings.body.contactEmail,
    "the contact endpoint and the standings board must agree",
  );

  const session = await login();
  const settings = await adminJson(session, "/api/admin/settings");
  assert.equal(settings.status, 200);
  assert.equal(
    contact.body.contactEmail,
    settings.body.contactEmail,
    "the contact endpoint must reflect the configured settings",
  );
});

test("admin audit history requires an authenticated session", async () => {
  const { status } = await json("/api/admin/audit");
  assert.equal(status, 401, "audit history must not be readable without a session");
});

test("admin audit history is newest first and well-formed", async () => {
  const session = await login();
  const { status, body } = await adminJson(session, "/api/admin/audit");
  assert.equal(status, 200);
  assert.ok(Array.isArray(body), "audit history must be an array");

  let previous = Number.POSITIVE_INFINITY;
  for (const entry of body) {
    assert.equal(typeof entry.id, "number");
    assert.ok(entry.id >= 1);
    assert.equal(typeof entry.actor, "string");
    assert.ok(entry.actor.length >= 1, "audit actor must not be empty");
    assert.equal(typeof entry.action, "string");
    assert.ok(entry.action.length >= 1, "audit action must not be empty");
    assert.equal(typeof entry.entityType, "string");
    assert.ok(entry.entityType.length >= 1, "audit entityType must not be empty");
    assert.equal(typeof entry.entityId === "number" || entry.entityId === null, true, "audit entityId must be a number or null");
    assert.equal(typeof entry.before === "object" || entry.before === null, true, "audit before must be an object or null");
    assert.equal(typeof entry.after === "object" || entry.after === null, true, "audit after must be an object or null");
    assert.equal(typeof entry.reason === "string" || entry.reason === null, true, "audit reason must be a string or null");
    const created = Date.parse(entry.createdAt);
    assert.ok(Number.isFinite(created), "audit createdAt must be a valid date");
    assert.ok(created <= previous, "audit history must be ordered newest first");
    previous = created;
  }
});

test("admin audit history honours the limit and rejects values outside the contract", async () => {
  const session = await login();
  const { status, body } = await adminJson(session, "/api/admin/audit?limit=1");
  assert.equal(status, 200);
  assert.ok(Array.isArray(body));
  assert.ok(body.length <= 1, "limit=1 must return at most one entry");

  const { status: belowMin } = await adminJson(session, "/api/admin/audit?limit=0");
  assert.equal(belowMin, 400, "limit below the contract minimum must be rejected");

  const { status: aboveMax } = await adminJson(session, "/api/admin/audit?limit=100000");
  assert.equal(aboveMax, 400, "limit above the contract maximum must be rejected");

  const { status: notANumber } = await adminJson(session, "/api/admin/audit?limit=abc");
  assert.equal(notANumber, 400, "a non-numeric limit must be rejected");
});

test("the competition window must close strictly after it opens", async () => {
  const session = await login();
  const settings = await adminJson(session, "/api/admin/settings");
  assert.equal(settings.status, 200);
  const { opensAt, closesAt } = settings.body;
  assert.ok(opensAt, "settings must expose opensAt");
  assert.ok(closesAt, "settings must expose closesAt");

  const equal = await adminJson(session, "/api/admin/settings", patch({ opensAt, closesAt: opensAt }));
  assert.equal(equal.status, 400, "a window that closes when it opens must be rejected");

  const inverted = await adminJson(session, "/api/admin/settings", patch({ opensAt: closesAt, closesAt: opensAt }));
  assert.equal(inverted.status, 400, "a window that closes before it opens must be rejected");
});

test("settings mutation returns the full canonical settings", async () => {
  const session = await login();
  const before = await adminJson(session, "/api/admin/settings");
  assert.equal(before.status, 200);

  const { status, body } = await adminJson(session, "/api/admin/settings", patch({ routeKm: before.body.routeKm }));
  assert.equal(status, 200);
  for (const field of ["routeKm", "packKm", "opensAt", "closesAt", "cadence", "updatedLabel", "contactEmail", "legendBody"]) {
    assert.ok(Object.prototype.hasOwnProperty.call(body, field), `canonical settings must include ${field}`);
  }
  assert.equal(body.routeKm, before.body.routeKm);

  const contact = await json("/api/contact");
  assert.equal(contact.body.contactEmail, body.contactEmail, "public contact must track the canonical settings");
});

test("settings mutation rejects values outside the schema constraints", async () => {
  const session = await login();

  const badEmail = await adminJson(session, "/api/admin/settings", patch({ contactEmail: "not-an-email" }));
  assert.equal(badEmail.status, 400, "an invalid contact email must be rejected");

  const badRoute = await adminJson(session, "/api/admin/settings", patch({ routeKm: 0 }));
  assert.equal(badRoute.status, 400, "route distance below the minimum must be rejected");

  const emptyCadence = await adminJson(session, "/api/admin/settings", patch({ cadence: "" }));
  assert.equal(emptyCadence.status, 400, "an empty cadence label must be rejected");
});

test("preview rejects negative roster values", async () => {
  const session = await login();
  const { status } = await adminJson(session, "/api/admin/preview", {
    method: "POST",
    body: JSON.stringify({ entries: [{ consultant: "Contract Check", company: "Contract Check Travel", value: -5 }] }),
  });
  assert.equal(status, 400, "negative booking values must be rejected by the contract");
});
