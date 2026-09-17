import assert from "node:assert/strict";
import test from "node:test";

// Phase 6 invariants: publishing/snapshots/reverts hardening.
// These tests are non-destructive: they read the live board, assert the
// exactly-one-live snapshot invariant and the revert reason gate, and never
// create or mutate snapshots.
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

async function adminJson(session, path, init = {}) {
  const method = init.method ?? "GET";
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      cookie: session.cookie,
      ...(method !== "GET" ? { "x-csrf-token": session.csrfToken } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let body;
  try {
    body = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
}

function post(payload) {
  return { method: "POST", body: JSON.stringify(payload) };
}

test("exactly one live snapshot with source provenance", async () => {
  const session = await login();
  const { status, body } = await adminJson(session, "/api/admin/snapshots");
  assert.equal(status, 200);
  const snapshots = body;
  assert.ok(snapshots.length > 0, "expected at least one historical snapshot");

  const live = snapshots.filter((snapshot) => snapshot.isLive === true);
  assert.equal(live.length, 1, "exactly one snapshot may be live, got " + live.length);

  for (const snapshot of snapshots) {
    assert.equal(typeof snapshot.importId === "number" || snapshot.importId === null, true, "snapshot importId provenance missing");
    assert.equal(typeof snapshot.restoredFromSnapshotId === "number" || snapshot.restoredFromSnapshotId === null, true, "snapshot revert provenance missing");
    assert.equal(typeof snapshot.createdBy === "string", true, "snapshot creator missing");
  }
});

test("reverting requires a reason of at least 12 characters", async () => {
  const session = await login();
  const { status: listStatus, body } = await adminJson(session, "/api/admin/snapshots");
  assert.equal(listStatus, 200);
  const snapshots = body;
  const target = snapshots.find((snapshot) => snapshot.isLive !== true && Number(snapshot.entryCount) > 0);
  assert.ok(target, "expected a non-live snapshot with entries to test the revert gate against");
  const targetId = Number(target.id);

  const { status: noReason } = await adminJson(session, `/api/admin/revert/${targetId}`, post({}));
  assert.equal(noReason, 400, "revert without a reason must be rejected");

  const { status: shortReason } = await adminJson(session, `/api/admin/revert/${targetId}`, post({ reason: "too short" }));
  assert.equal(shortReason, 400, "revert with a short reason must be rejected");
});

test("reverting a live snapshot is rejected", async () => {
  const session = await login();
  const { status: listStatus, body } = await adminJson(session, "/api/admin/snapshots");
  assert.equal(listStatus, 200);
  const snapshots = body;
  const live = snapshots.find((snapshot) => snapshot.isLive === true);
  assert.ok(live, "expected a live snapshot");

  const { status, body: errorBody } = await adminJson(session, `/api/admin/revert/${Number(live.id)}`, post({ reason: "Checking that reverting the live snapshot is rejected." }));
  assert.equal(status, 400);
  assert.match(typeof errorBody === "string" ? errorBody : JSON.stringify(errorBody), /already live/);
});
