/**
 * Isolated test harness.
 *
 * The API test suite is a set of integration tests: it drives a *running* server
 * over HTTP and publishes, reverts and deletes real rows. Pointed at a real
 * database it will happily overwrite the live board, which is how the published
 * standings were once destroyed by a routine test run.
 *
 * This script makes that impossible. On every run it:
 *
 *   1. drops and recreates a throwaway database
 *   2. pushes the Drizzle schema into it
 *   3. seeds the placeholder fixtures (the suite asserts against them)
 *   4. starts the API against *that* database on a spare port
 *   5. runs the tests
 *   6. tears the server and database down again, including on failure
 *
 * Usage:  pnpm --filter @workspace/api-server test
 *         pnpm test            (from the repo root)
 *
 * The live development database is never referenced. If TEST_DATABASE_URL or
 * ADMIN_DATABASE_URL points at anything, that value is used only to reach the
 * *server* so we can create the throwaway database; it is never the database the
 * API under test talks to.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(API_DIR, "..", "..");

/** Database the *server* (postgres) runs in, from the normal dev environment. */
const ADMIN_DATABASE_URL =
  process.env.ADMIN_DATABASE_URL ??
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  "postgres://postgres:postgres@localhost:5432/postgres";

/** The throwaway database. The distinctive name is itself a safety signal. */
const TEST_DB_NAME = process.env.TEST_DB_NAME ?? "travel_black_test";
const TEST_PORT = Number(process.env.TEST_API_PORT ?? 5199);

/** Derive the throwaway URL from the admin URL so credentials stay consistent. */
function testDatabaseUrl() {
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = `/${TEST_DB_NAME}`;
  return url.toString();
}

const TEST_DATABASE_URL = testDatabaseUrl();

// A hard stop: if we ever resolve the same URL for both, something is badly
// misconfigured and we must not proceed to publish against it.
if (TEST_DATABASE_URL === ADMIN_DATABASE_URL) {
  console.error(
    "[test-db] Refusing to run: the test database and the admin database are the same.\n" +
      `[test-db]   admin: ${ADMIN_DATABASE_URL}\n` +
      `[test-db]   test:  ${TEST_DATABASE_URL}`,
  );
  process.exit(1);
}

if (!/test/i.test(new URL(TEST_DATABASE_URL).pathname)) {
  console.error(
    `[test-db] Refusing to run: the test database name must contain "test". Got: ${TEST_DATABASE_URL}`,
  );
  process.exit(1);
}

const children = [];
let cleanedUp = false;

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
    ...opts,
  });
}

/**
 * How to reach the Postgres server for administrative statements (creating and
 * dropping the throwaway database).
 *
 *   "docker" - run psql inside the compose database container. The default for
 *              local development, where no host psql client is required.
 *   "psql"   - run the psql client on PATH. Used in CI, where the database is a
 *              service container rather than a compose service.
 */
const PSQL_MODE = process.env.TEST_PSQL_MODE ?? "docker";
const DB_CONTAINER = process.env.DB_CONTAINER ?? "travel-black-golden-ticket-db-1";

function psql(sql, { database = "postgres", quiet = true } = {}) {
  const url = new URL(ADMIN_DATABASE_URL);
  const databaseName = database || url.pathname.slice(1);

  // -t -A makes psql emit bare, unaligned tuples, so callers can compare a
  // scalar result directly instead of parsing a padded table.
  const flags = ["-v", "ON_ERROR_STOP=1", "-t", "-A", ...(quiet ? ["-q"] : [])];

  if (PSQL_MODE === "psql") {
    // `database` selects which database to connect to. Creating and dropping
    // the throwaway database must happen on the maintenance database, never on
    // the database being created or dropped.
    const target = new URL(url.toString());
    target.pathname = `/${database}`;
    return spawnSync("psql", [target.toString(), ...flags], {
      input: sql,
      encoding: "utf8",
      windowsHide: true,
    });
  }

  return spawnSync(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", ...flags, "-U", url.username, "-d", databaseName],
    { input: sql, encoding: "utf8", windowsHide: true },
  );
}

/** Run a statement, failing loudly if psql reports an error. */
function psqlOrThrow(sql, label, opts) {
  const result = psql(sql, opts);
  if (result.error) {
    const hint =
      PSQL_MODE === "psql"
        ? "\npsql was not found on PATH. Use the default TEST_PSQL_MODE=docker locally, " +
          "or install the PostgreSQL client (e.g. `apt-get install postgresql-client`)."
        : `\nIs the database container running? Check: docker ps  (looked for "${DB_CONTAINER}")`;
    throw new Error(`${label} failed: ${result.error.message}${hint}`);
  }
  if (result.status !== 0) {
    const detail = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim();
    throw new Error(`${label} failed (exit ${result.status}).\n${detail}`);
  }
  return result;
}

/** Wait until the throwaway database accepts connections. */
async function waitForDatabase(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const probe = psql("SELECT 1;", { database: TEST_DB_NAME });
    if (probe.status === 0) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The test database never became reachable.");
}

async function isPortFree(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(true));
    setTimeout(() => {
      socket.destroy();
      resolve(true);
    }, 1000);
  });
}

function startApi() {
  const child = spawn(
    "node",
    ["--enable-source-maps", "./dist/index.mjs"],
    {
      cwd: API_DIR,
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: TEST_DATABASE_URL,
        PORT: String(TEST_PORT),
        // A known test-only password, so the suite can authenticate.
        ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? "test-admin-password",
        SESSION_SECRET: process.env.SESSION_SECRET ?? "test-session-secret-at-least-32-characters-long",
        CORS_ORIGINS: [
          "http://localhost:3000",
          "http://127.0.0.1:3000",
          `http://localhost:${TEST_PORT}`,
          `http://127.0.0.1:${TEST_PORT}`,
        ].join(","),
        // Keep the login window short so the rate-limit test, which waits for
        // the window to lapse and retry, finishes quickly and stays repeatable.
        // Still long enough that the ordinary test files, which log in
        // repeatedly, never trip the limit between calls.
        ADMIN_RATE_LIMIT_MAX: "50",
        ADMIN_RATE_LIMIT_WINDOW_MS: "2000",
        // Low so the public rate-limit test does not need 60+ round trips.
        PUBLIC_RATE_LIMIT_MAX: "10",
      },
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    },
  );
  children.push(child);
  if (process.env.DEBUG_LIMIT) {
    child.stdout?.on("data", (c) => process.stderr.write(c));
    child.stderr?.on("data", (c) => process.stderr.write(c));
  }
  return child;
}

function waitForApi(child, timeoutMs = 60_000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    let output = "";
    const onData = (chunk) => {
      output += String(chunk);
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);

    const poll = async () => {
      const alive = child.exitCode === null;
      if (!alive) {
        reject(new Error(`The API exited before becoming ready (code ${child.exitCode}).\n${output}`));
        return;
      }
      try {
        const res = await fetch(`http://127.0.0.1:${TEST_PORT}/api/healthz`);
        if (res.ok) {
          resolve();
          return;
        }
      } catch {
        // not up yet
      }
      if (Date.now() > deadline) {
        reject(new Error(`The API did not become ready within ${timeoutMs}ms.\n${output}`));
        return;
      }
      setTimeout(poll, 250);
    };
    poll();
  });
}

async function cleanup() {
  if (cleanedUp) return;
  cleanedUp = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill();
    }
  }
  console.log("[test-db] Dropping the throwaway database...");
  psqlOrThrow(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE);`, "Cleanup: dropping the test database");
}

async function main() {
  if (!(await isPortFree(TEST_PORT))) {
    throw new Error(
      `Port ${TEST_PORT} is already in use. Set TEST_API_PORT to a free port and retry.`,
    );
  }

  const distEntry = path.join(API_DIR, "dist", "index.mjs");
  // Always rebuild. Skipping the build when dist/ happens to exist means the
  // suite can silently test a stale build, which is how a source change appears
  // to have no effect.
  console.log("[test-db] Building the API...");
  const build = run("pnpm", ["--filter", "@workspace/api-server", "run", "build"]);
  if (build.status !== 0) throw new Error("The API build failed.");
  if (!existsSync(distEntry)) {
    throw new Error("The build finished but did not produce dist/index.mjs");
  }

  console.log(`[test-db] Recreating ${TEST_DB_NAME}...`);
  // Terminate any lingering connections so a previous crashed run cannot block
  // the drop, then drop and recreate. Each step is checked so a silent failure
  // can never leave stale data behind for the fixtures to land on top of.
  psql(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
     WHERE datname = '${TEST_DB_NAME}' AND pid <> pg_backend_pid();`,
  );
  psqlOrThrow(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE);`, "Dropping the old test database");
  psqlOrThrow(`CREATE DATABASE "${TEST_DB_NAME}";`, "Creating the test database");

  // Wait until the new database is reachable, then prove it is empty, so a
  // failed drop can never let fixtures be applied on top of stale data.
  await waitForDatabase();
  const leftovers = psqlOrThrow(
    "SELECT count(*) FROM pg_tables WHERE schemaname='public';",
    "Checking the test database is empty",
    { database: TEST_DB_NAME },
  );
  if ((leftovers.stdout ?? "").trim() !== "0") {
    throw new Error(
      `The test database ${TEST_DB_NAME} is not empty after recreation. Refusing to continue.`,
    );
  }

  console.log("[test-db] Pushing the schema...");
  let push = run(
    "pnpm",
    ["--filter", "@workspace/db", "run", "push-force"],
    { env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL } },
  );
  if (push.status !== 0) {
    console.log("[test-db] Schema push failed; waiting and retrying once...");
    await waitForDatabase();
    push = run(
      "pnpm",
      ["--filter", "@workspace/db", "run", "push-force"],
      { env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL } },
    );
  }
  if (push.status !== 0) throw new Error("Pushing the schema into the test database failed.");

  console.log("[test-db] Seeding placeholder fixtures...");
  const seed = run("pnpm", ["--filter", "@workspace/scripts", "run", "seed:placeholder"], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL, SEED_PLACEHOLDER: "true", NODE_ENV: "test" },
  });
  if (seed.status !== 0) throw new Error("Seeding the test database failed.");

  console.log(`[test-db] Starting the API on port ${TEST_PORT}...`);
  const api = startApi();
  await waitForApi(api);
  console.log("[test-db] API ready. Running the test suite...\n");

  const testFiles = [
    "test/public-standings.test.mjs",
    "test/phase6-publishing.test.mjs",
    "test/phase8-contract.test.mjs",
    "test/phase7-security.test.mjs",
    "test/zz-rate-limit.test.mjs",
    "test/zz-public-rate-limit.test.mjs",
  ];

  const result = spawnSync(
    "node",
    ["--test", "--test-concurrency=1", ...testFiles],
    {
      cwd: API_DIR,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...process.env,
        DATABASE_URL: TEST_DATABASE_URL,
        PUBLIC_API_URL: `http://127.0.0.1:${TEST_PORT}`,
        ADMIN_API_URL: `http://127.0.0.1:${TEST_PORT}`,
        API_PORT: String(TEST_PORT),
        ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? "test-admin-password",
        SESSION_SECRET: process.env.SESSION_SECRET ?? "test-session-secret-at-least-32-characters-long",
        CORS_ORIGINS: [
          "http://localhost:3000",
          "http://127.0.0.1:3000",
          `http://localhost:${TEST_PORT}`,
          `http://127.0.0.1:${TEST_PORT}`,
        ].join(","),
        ADMIN_RATE_LIMIT_MAX: "50",
        ADMIN_RATE_LIMIT_WINDOW_MS: "2000",
        // Low so the public rate-limit test does not need 60+ round trips.
        PUBLIC_RATE_LIMIT_MAX: "10",
      },
    },
  );

  await cleanup();
  process.exitCode = result.status ?? 1;
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    await cleanup();
    process.exit(130);
  });
}

process.on("uncaughtException", async (err) => {
  console.error(err);
  await cleanup();
  process.exit(1);
});

process.on("unhandledRejection", async (err) => {
  console.error(err);
  await cleanup();
  process.exit(1);
});

main().catch(async (err) => {
  console.error(`[test-db] ${err.message ?? err}`);
  await cleanup();
  process.exit(1);
});
