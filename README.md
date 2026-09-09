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

## Environment variables

| Variable         | Where        | Purpose                                              |
| ---------------- | ------------ | ---------------------------------------------------- |
| `DATABASE_URL`   | `.env`       | PostgreSQL connection string (required)              |
| `PORT`           | `.env`       | API server port (default `5000`)                     |
| `ADMIN_PASSWORD` | `.env`       | Admin desk login password (required)                 |
| `SESSION_SECRET` | `.env`       | Signs the admin session cookie                       |
| `API_PORT`       | shell        | Web dev server proxy target for `/api` (default `5000`) |
| `BASE_PATH`      | shell        | Web app base path (default `/`)                      |

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/travel-black-golden-ticket` — React/Vite public board and `/admin` publishing desk.
- `artifacts/api-server/src/lib/competition.ts` — distance calculations, pack grouping, seed data, and public response shaping.
- `artifacts/api-server/src/lib/admin-auth.ts` — signed httpOnly admin session cookie and login rate limiting.
- `lib/db/src/schema/` — Drizzle tables for settings, prizes, snapshots, and entries.
- `lib/api-spec/openapi.yaml` — source of truth for generated API hooks and server validation schemas.
- `artifacts/api-server/test/public-standings.test.mjs` — regression test that ensures public JSON never includes booking values.

## Architecture decisions

- Public standings are hand-shaped field by field so the raw booking value column cannot cross the API boundary.
- Snapshot positions are frozen at publish time, while current route settings only affect displayed distances.
- The admin session is a signed, short-lived httpOnly cookie backed by the secure `ADMIN_PASSWORD` and `SESSION_SECRET` secrets.
- The included roster and five snapshots are placeholder seed data for review.

## Product

The public page shows the live field as a distance-based race, including the podium, countdown, grouped packs, movement history, search, expandable race detail, prizes, terms, and contact information. The private admin desk supports password login, roster preview, dropped-consultant confirmation, publish, settings, prizes, terms, snapshot history, and revert.

## User preferences

The public experience must never show booking values, even in serialized API data. Keep the page dark and on-brand, use UK English, and avoid em dashes and emojis.

## Gotchas

- Run `pnpm --filter @workspace/api-spec run codegen` after changing the OpenAPI contract.
- Run `pnpm --filter @workspace/db run push` after changing Drizzle schema.
- The workspace currently uses Zod 3, so OpenAPI integer and email formats are represented as numbers and strings in the generated validator to keep codegen compatible.