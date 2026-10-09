# Travel Black · Golden Ticket

Travel Black's cinematic public leaderboard for its twelve-month consultant competition, with a secure admin desk for monthly publishing.

## Prerequisites

- Node.js 20.11+ (imports `import.meta.dirname`) and pnpm
- PostgreSQL

## One-time setup

```powershell
pnpm install
Copy-Item .env.example .env   # then edit .env with your Postgres URL and admin password
```

Optionally push the schema into your database:

```powershell
pnpm --filter @workspace/db run push   # requires DATABASE_URL in the env
```

## Run locally (two dev servers)

```powershell
pnpm dev:api    # API server → http://localhost:5000 (reads .env)
pnpm dev:web    # Vite frontend → http://localhost:3000, /api proxied to :5000
```

The public page is at `http://localhost:3000` and the admin desk at
`http://localhost:3000/admin`.

## Other commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run test` — run the API test suite (see below)

## Tests

The API tests are **integration tests**: they drive a real server over HTTP and
publish, revert and delete real rows. Running them against a database you care
about will overwrite the live board — this is how the published standings were
once destroyed by a routine test run.

So `pnpm --filter @workspace/api-server run test` is self-contained. It creates a
throwaway `travel_black_test` database, pushes the schema, seeds the placeholder
fixtures, starts the API against that database on a spare port, runs the suite,
and tears everything down again. Your development database is never referenced.

It needs the Postgres container running (`docker compose up -d db`). Override
`ADMIN_DATABASE_URL` if your server is not the default
`postgres://postgres:postgres@localhost:5432/postgres`, `TEST_DB_NAME` to change
the throwaway database name, or `TEST_API_PORT` to change the port.

The runner refuses to run if the test database and the admin database resolve to
the same URL, or if the test database name does not contain `test`. In CI it uses
`TEST_PSQL_MODE=psql` against a service container instead of `docker exec`.

CI runs typecheck, the test suite and a full build on every push and pull
request (`.github/workflows/ci.yml`).

## Placeholder data (development fixtures)

Placeholder consultants, booking values, snapshots and prizes exist **only** as an
explicit, opt-in development fixture. Production startup never seeds them.

```powershell
# Insert 5 placeholder snapshots + 60 placeholder entries + 3 placeholder prizes
# (refuses in NODE_ENV=production and refuses when the database already has snapshots)
pnpm --filter @workspace/scripts seed:placeholder

# Safely remove all seed-created snapshots and their entries (createdBy = 'seed').
# Prizes have no provenance, so they are left untouched for you to review/delete.
pnpm --filter @workspace/scripts seed:clear
```

If your database still contains placeholder rows from an older build, run
`seed:clear` to unpublish them. The public board then shows the "standings not
published yet" empty state until a real roster is published from the admin desk.

## Admin-editable content

Everything below is edited in the admin desk and served to the public page from
the database via `GET /api/standings`, `/api/prizes` and `/api/terms`:

- Competition opening and closing dates (`opensAt` / `closesAt`) — shown in the
  hero countdown band, e.g. "Race opens 1 September 2026 · Race closes 31 August 2027".
- Route and pack distances (`routeKm` / `packKm`) — shape the distance and pack
  columns on the leaderboard.
- Update cadence and the visible update label (`cadenceLabel` / `updatedLabel`).
- Contact email (`contactEmail`) — rendered as the "Questions about the race?"
  link in the footer (replaces any previously hardcoded address).
- Legend copy (`legendBody`) — rendered as the "How to read this board" band
  above the field, preserving its paragraph breaks.
- Prizes and public terms — rendered verbatim on the public page.

After an admin save the affected React Query keys are invalidated, so the board
and the admin form both refetch and show the saved value.

## Fixed brand copy

Some text is intentionally static because no admin field backs it. Keep it
consistent with the settings data when the competition dates change:

- Hero tagline: "A journey measured in kilometres, ambition and the places you
  take your clients next."
- Section headings and labels (LIVE STANDINGS, The Field, Prizes, Terms,
  CONSULTANT COMPETITION, etc.).
- Footer brand blurb: "Travel Black creates considered journeys for clients who
  expect the rare and remarkable."

## Environment variables

| Variable         | Where        | Purpose                                              |
| ---------------- | ------------ | ---------------------------------------------------- |
| `DATABASE_URL`   | `.env`       | PostgreSQL connection string (required)              |
| `PORT`           | `.env`       | API server port (default `5000`)                     |
| `ADMIN_PASSWORD` | `.env`       | Admin desk login password (required)                 |
| `SESSION_SECRET` | `.env`       | Signs the admin session cookie                       |
| `API_PORT`       | shell        | Web dev server proxy target for `/api` (default `5000`) |
| `BASE_PATH`      | shell        | Web app base path (default `/`)                      |
| `CORS_ORIGINS`   | `.env`       | Explicit allowed origins, comma separated. Required in production if the site and API are on different domains; must not contain `*` |
| `TRUST_PROXY`    | `.env`       | Number of reverse-proxy hops to trust (set to `1` behind a load balancer) |
| `PUBLIC_RATE_LIMIT_MAX` | `.env`   | Public reads per minute per IP (default `60`, `0` disables) |
| `ADMIN_RATE_LIMIT_MAX` | `.env`   | Failed admin logins allowed per window (default `5`) |
| `ADMIN_RATE_LIMIT_WINDOW_MS` | `.env` | Login limit window in ms (default 15 minutes in production) |

## Deploying

The repository ships a Render Blueprint (`render.yaml`) that provisions a
Postgres database and a Docker web service from this Dockerfile. It works on
any Docker host that can run Postgres and a container; the notes below use
Render because it is free to start.

### Render (Blueprint)

1. Push this repository to GitHub. Render reads `render.yaml` from the branch.
2. In the Render Dashboard choose **New > Blueprint**, connect the repository,
   and apply. Render creates the database and the web service.
3. When prompted, set `ADMIN_PASSWORD` (the admin desk login). Render generates
   `SESSION_SECRET` automatically.
4. On deploy, the container entrypoint runs `drizzle-kit push` to create or
   update the schema, then starts the API, which serves the web app from the
   same origin.

Free-tier caveats that matter for a twelve-month competition:

- Free Render Postgres **expires 30 days after creation** (with a 14-day grace
  period before deletion). Upgrade it to a paid plan, or point `DATABASE_URL` at
  a free database that does not expire (for example Neon or Supabase), before it
  lapses. The competition history cannot be reconstructed from the code.
- Free web services spin down after 15 minutes idle and take about a minute to
  wake on the next request.
- The service is served over HTTPS on its `onrender.com` domain, which the
  `Secure` admin cookie requires.

### Build

The `Dockerfile` is a multi-stage production build: it compiles the API and the
web bundle, then ships only the built output on `node:24-alpine` with
`NODE_ENV=production`.

```bash
docker build -t travel-black .
docker run -p 5000:5000 --env-file .env travel-black
```

The API serves the built single-page app from the same origin, so the public
site and the API can share one domain with no CORS configuration. That is the
simplest arrangement and the one to prefer.

### HTTPS is required, not optional

In production the session cookie is issued with the `Secure` attribute, so
**the admin desk will not work over plain HTTP**. Serve the site over HTTPS
whether or not you terminate TLS at the platform, and make sure it redirects
`http://` to `https://`.

Set `TRUST_PROXY=1` if a reverse proxy or load balancer sits in front of the
API, so client IP addresses are read correctly for rate limiting.

### Database

- Do **not** expose the Postgres port publicly. The bundled `docker-compose.yml`
  publishes `5432` because local development needs it; remove that `ports`
  mapping for any internet-facing deployment.
- Take regular backups. This database holds the competition history and it
  cannot be reconstructed from the application code:

  ```bash
  docker exec <db-container> pg_dump -U <user> <db> > backup-$(date +%F).sql
  ```

  Schedule it daily and copy the file somewhere the host cannot lose.
- Apply schema changes with `pnpm --filter @workspace/db run push`. The Drizzle
  schema files are the source of truth and there are no generated migration
  files. Every column added so far is nullable, so pushing onto a populated
  database is safe.

### Production configuration

The API refuses to start in production unless these are set to real values, and
rejects known placeholder strings:

- `ADMIN_PASSWORD` - at least 8 characters, not a placeholder
- `SESSION_SECRET` - at least 32 characters (`openssl rand -base64 48`)

### Verifying a deployment

```bash
curl -fsS https://your-domain/api/healthz   # {"status":"ok"}
curl -fsS https://your-domain/api/standings # the public board
```

Then sign in at `/admin`, confirm the session cookie is `Secure`, and try one
harmless authenticated read. That is the quickest way to catch a missing HTTPS
setup or an unset secret.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/travel-black-golden-ticket` — React/Vite public board and `/admin` publishing desk.
- `artifacts/api-server/src/lib/competition.ts` — distance calculations, pack grouping, settings bootstrap, and public response shaping.
- `artifacts/api-server/src/lib/admin-auth.ts` — signed httpOnly admin session cookie and login rate limiting.
- `lib/db/src/schema/` — Drizzle tables for settings, prizes, snapshots, and entries.
- [`docs/SCHEMA.md`](docs/SCHEMA.md) - database diagram and a plain-English guide to every table.
- `artifacts/api-server/scripts/test-db.mjs` - isolated test harness: throwaway database, fixtures, server, teardown.
- `lib/api-spec/openapi.yaml` — source of truth for generated API hooks and server validation schemas.
- `artifacts/api-server/test/public-standings.test.mjs` — regression test that ensures public JSON never includes booking values.

## Architecture decisions

- Public standings are hand-shaped field by field so the raw booking value column cannot cross the API boundary.
- Snapshot positions are frozen at publish time, while current route settings only affect displayed distances.
- The admin session is a signed, short-lived httpOnly cookie backed by the secure `ADMIN_PASSWORD` and `SESSION_SECRET` secrets.
- Production startup never inserts consultants, booking values, snapshots or prizes. The only write it performs is a settings-row bootstrap when the row is missing.
- Placeholder standings/prizes exist only as an explicit, opt-in development fixture.

## Product

The public page shows the live field as a distance-based race, including the podium, countdown, grouped packs, movement history, search, expandable race detail, prizes, terms, and contact information. The private admin desk supports password login, roster preview, dropped-consultant confirmation, publish, settings, prizes, terms, snapshot history, and revert.

## User preferences

The public experience must never show booking values, even in serialized API data. Keep the page dark and on-brand, use UK English, and avoid em dashes and emojis.

## Gotchas

- Run `pnpm --filter @workspace/api-spec run codegen` after changing the OpenAPI contract.
- Run `pnpm --filter @workspace/db run push` after changing Drizzle schema.
- The workspace currently uses Zod 3, so OpenAPI integer and email formats are represented as numbers and strings in the generated validator to keep codegen compatible.
- Never point the test suite at a real database. It publishes and reverts real rows. `pnpm --filter @workspace/api-server run test` is already isolated, so use it rather than invoking `node --test` directly.
- Publishing a snapshot prunes the oldest ones beyond the retention limit, and deleting a snapshot **cascades to its entries**. Publishing repeatedly against a board you want to keep can therefore destroy its history. This is why backups matter.
- The board's "last updated" date comes from the live snapshot's `published_at`, not from the `settings.updated_label` column. `updated_label` is only a fallback for the empty state.
- The admin session cookie is `Secure` in production, so the admin desk will not work over plain HTTP.
- A bare `router.use(middleware)` inside a router mounted without a path also runs for **every** request reaching that router, not just its own routes. Scope middleware to specific paths when routers share a parent.