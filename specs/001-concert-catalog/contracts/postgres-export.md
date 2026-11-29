# Contract: Postgres / Supabase Export (FR-032, research R14)

"Export for Supabase / Postgres" downloads `concert-vault-postgres-YYYY-MM-DD.sql`: a single UTF-8
file that can be run in an empty Postgres 15+ database, for example by pasting it into Supabase's
SQL editor or running `psql -f`.

## File layout

```sql
-- concert-vault Postgres export, format 1, exported 2026-11-29T10:00:00.000Z
-- Artwork files are not included. Local folder: /…/data/artwork (upload to a storage bucket;
-- object name = artwork.cache_key || '-' || size || '.webp').
BEGIN;

-- 1. schema (verbatim from db/postgres/schema.sql)
CREATE TABLE IF NOT EXISTS source ( id uuid PRIMARY KEY, name text NOT NULL, … );
CREATE TABLE IF NOT EXISTS concert ( id uuid PRIMARY KEY, source_id uuid NOT NULL REFERENCES source(id) ON DELETE CASCADE, … );
-- … every table in data-model.md, with its CHECK, UNIQUE and index definitions

-- 2. data, in dependency order:
-- setting, source, artist_lookup, concert, media_file, artwork, duplicate_dismissal
-- (concert.poster_artwork_id / backdrop_artwork_id are set by an UPDATE after the artwork inserts)
INSERT INTO source (id, name, path, added_at, last_synced_at) VALUES
  ('6f1c…', 'Internal', '/Users/me/Music/Concerts', '2026-11-29T08:00:00.000Z', '2026-11-29T09:00:00.000Z'),
  …;
-- at most 500 rows per INSERT statement

COMMIT;
```

## Type mapping (single source: `src/lib/portability/types.ts`)

| data-model.md type | SQLite | Postgres |
|--------------------|--------|----------|
| uuid | TEXT | uuid |
| text | TEXT | text |
| integer | INTEGER | bigint |
| real | REAL | double precision |
| bool | INTEGER 0/1 | boolean (`true`/`false` literals) |
| timestamp | TEXT (ISO 8601 UTC) | timestamptz |
| json | TEXT | jsonb |

## Rules

- Text literals are single-quoted, with `'` doubled. `NULL` is unquoted. Booleans are written as
  `true` or `false`, JSON as `'…'::jsonb`, and timestamps as quoted ISO strings.
- Sync history (`sync_run`, `sync_source`) isn't exported.
- The file is a single transaction, so a failure leaves the target database unchanged.
- `db/postgres/schema.sql` and `src/lib/db/schema.ts` must declare the same tables and columns. A
  unit test enforces this (research R8 and R14).
- The export contains the owner's full local paths (`source.path`) and notes. The download page
  says so, because this file is meant to leave the machine.
