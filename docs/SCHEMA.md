# Database schema

PostgreSQL, defined with Drizzle ORM in [`lib/db/src/schema/`](../lib/db/src/schema/).

After changing a schema file, apply it to your local database:

```bash
pnpm --filter @workspace/db run push
```

The schema TypeScript files are the source of truth. There are no generated migration
files, so `push` diffs your database against them and adds whatever is missing. All columns
added by recent work are nullable, so pushing onto a populated database is safe.

## How the data flows

Data moves one way through three separate stages:

```
imports  ->  import_rows  ->  snapshots  ->  entries
(upload)     (raw lines)      (a month)     (the board)
```

`import_rows` is your review copy. `entries` is the public board. **The public site only
ever reads `entries`**, and `entries` rows only exist once a snapshot is published, so
half-validated CSV data can never reach the public site.

## Diagram

```mermaid
erDiagram
    agencies    ||--o{ consultants : "employs"
    agencies    ||--o{ entries     : "appears as company"
    agencies    ||--o{ import_rows : "matched on import"
    consultants ||--o{ entries     : "competes as"
    consultants ||--o{ import_rows : "matched on import"
    competitions ||--o{ imports    : "receives"
    competitions o|--o| snapshots  : "current live"
    imports     ||--o{ import_rows : "contains"
    imports     o|--o| snapshots   : "produced"
    snapshots   ||--o{ entries     : "freezes into"

    agencies {
        int    id    PK
        text   name  UK
        text   slug  UK
        bool   active
    }
    consultants {
        int    id         PK
        text   name
        int    agency_id  FK
        text   email
        bool   active
    }
    competitions {
        int    id                     PK
        text   name
        text   slug                   UK
        ts     opens_at
        ts     closes_at
        int    current_live_snapshot_id FK
    }
    settings {
        int    id          PK
        int    route_km
        int    pack_km
        ts     opens_at
        ts     closes_at
        text   updated_label
        jsonb  terms
    }
    prizes {
        int    id           PK
        text   rank_label
        text   tier_label
        text   title
        bool   is_draft
    }
    imports {
        int    id                    PK
        int    competition_id         FK
        text   source_filename
        text   reporting_period
        date   cutoff_date
        date   coverage_start
        text   status
        int    row_count
        int    error_count
        int    published_snapshot_id FK
    }
    import_rows {
        int    id               PK
        int    import_id        FK
        int    consultant_id    FK
        int    agency_id        FK
        text   consultant
        text   company
        numeric value
        date   booking_date
        int    source_row_number
        text   validation_status
        text   validation_error
        bool   rejected
        jsonb  aggregation
    }
    snapshots {
        int    id                        PK
        text   label
        date   cutoff_date
        ts     published_at
        bool   is_live
        int    import_id
        int    restored_from_snapshot_id
    }
    entries {
        int    id             PK
        int    snapshot_id    FK
        int    consultant_id  FK
        int    agency_id      FK
        text   consultant
        text   company
        numeric value
        int    position
    }
    admin_audit_logs {
        int    id          PK
        text   actor
        text   action
        text   entity_type
        int    entity_id
        jsonb  before
        jsonb  after
        text   reason
    }
    login_attempts {
        int    id        PK
        text   ip
        ts     failed_at
    }
```

## The tables

### `agencies`
The travel companies. Each has a unique `name` and `slug`.

### `consultants`
The salespeople. Each belongs to one agency. There is a unique constraint on
**(`agency_id`, `name`)** — the same person name may exist under two different agencies,
but not twice under one. This pairing is the key imports match on.

### `competitions`
The contest itself. Holds the open and close dates and points at whichever snapshot is
currently live.

### `settings`
A single row (`id` is fixed to 1). Site configuration: the length of the road, the size of
a position grouping, the legend copy, and the legal terms.

### `prizes`
What consultants can win. Labels and descriptions only — prizes are not linked to entries
by ID, so they can be edited without touching standings.

### `imports`
One row per uploaded CSV. Records when it arrived, its row and error counts, its status
(`pending_review` then `published`), and the `cutoff_date` / `coverage_start` derived from
the booking dates in the file.

### `import_rows`
One row per **raw line** in the uploaded file, with `source_row_number` tracing back to
that line. This is the audit trail, including lines you rejected. Never shown publicly.
The `aggregation` JSONB records what a roster row collapsed into:

```json
{ "lineCount": 12, "earliestDate": "2026-09-01", "latestDate": "2026-09-22" }
```

### `snapshots`
A published month, frozen and immutable. One is flagged `is_live` — that is the public
board. `cutoff_date` is the data-derived boundary (the last booking date in the file).

### `entries`
The actual leaderboard. One row per consultant per published month, holding `position`,
`value`, and a denormalised copy of the name. This is the only table the public site reads.

### `admin_audit_logs`
Every admin action, with the before and after state of the data and a reason where one is
required. There is no user table, so this records *that* an action happened, not who typed
the password.

### `login_attempts`
Failed sign-in attempts by IP, counted to rate-limit password guessing. Rows are pruned.

## Things worth knowing

**`entries.consultant` and `entries.company` are deliberate duplicates** of the names in
`consultants` and `agencies`. This pins the exact wording shown when a month was
published, so a later rename cannot rewrite history. The trade-off: correcting a name in
`consultants` will not update entries that already exist.

**Deleting a snapshot deletes its entries** (`ON DELETE CASCADE`). This is what makes
pruning old months work, and it is why publishing enough months to trigger retention
prunes the oldest ones. Be aware of this before publishing repeatedly against a board you
care about.

**`consultants` and `agencies` have no `ON DELETE` rule**, so Postgres refuses to delete a
roster record that entries still reference. That is a deliberate guard, but it means
removing a consultant or agency needs a migration strategy rather than a plain `DELETE`.

**`snapshots.import_id` and `restored_from_snapshot_id` are plain integers, not foreign
keys.** They record provenance — which upload produced this snapshot, and which snapshot a
revert came from — but the database will not stop those references going stale if a record
is deleted.

**`settings.updated_label` is only a fallback.** When a live snapshot exists, the board
dates itself from that snapshot's `published_at`.
