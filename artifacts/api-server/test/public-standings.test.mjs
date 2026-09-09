import assert from "node:assert/strict";
import test from "node:test";

test("public standings never serialise booking values", async () => {
  const baseUrl = process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.API_PORT ?? 5000}`;
  const response = await fetch(`${baseUrl}/api/standings`);
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.doesNotMatch(body, /"value"\s*:/i);
  assert.doesNotMatch(body, /1842500|1798000|1602300|1204750|1168400|921600|884200|640900|612500|438100|361400|287900/);
});