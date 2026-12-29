# Quickstart: checking band members (spec 017)

## Prerequisites

- Settings → Online: online lookups on.
- A catalog with Depeche Mode concerts from before 1995 and after 2022 (or any band whose lineup changed),
  plus at least one solo artist.

## 1. Unit tests

```sh
pnpm test            # includes tests/unit/members-lineup.test.ts and the MusicBrainz/SPARQL parsers
pnpm typecheck && pnpm lint
```

Expected: the M7 cases pass (Wilder 1985 in / 2023 out, Fletcher until 2022-05, rejoined member, year
edges, no date → current, split band + no date → none). The schema parity test passes with `band_member`.

## 2. Fetch (backfill)

```sh
pnpm dev
```

Settings → Online → fetch. Expected: the job's progress mentions bands' members. Afterwards:

```sh
sqlite3 "${CONCERT_VAULT_DATA_DIR:-data}/concert-vault.db" \
  "SELECT l.display_name, count(m.id), sum(m.photo_cache_key IS NOT NULL) FROM artist_lookup l
   LEFT JOIN band_member m USING (artist_key) WHERE l.state='matched' GROUP BY 1 ORDER BY 2 DESC LIMIT 20"
```

Expected: groups have members, and about half or more of the shown members have a photo (SC-001). Solo
artists have 0 rows and `members_checked_at` set. Run the fetch again: it doesn't refetch members (no new
MusicBrainz calls for those bands), and the photos are still there (the cache repair kept them, M9).

## 3. Web

- A Depeche Mode concert from 1986: "In this concert" includes Alan Wilder, and Vince Clarke isn't there.
- One from 2023: Dave Gahan and Martin Gore only.
- A concert with no date: "Members" with the current members.
- Depeche Mode's band page: current members, then former members dimmed with years ("1982–1995").
- A solo artist's concert: no row and no empty heading.
- The credit "Photos: Wikimedia Commons" is under rows that show photos.
- Online lookups off: pages still show the stored members, and the network log shows no calls.

## 4. Backup

Settings → Backup → export, then import into a fresh data directory: the members are back. An older backup
file (without `band_member`) imports fine.

## 5. TV (0.16.0)

`pnpm dev:lan`, then install with the `tv-apk-release` skill (or a local install). Take screenshots of:

- The 1986 Depeche Mode concert screen, scrolled down to "In this concert", with a member focused.
- A member without a photo (initials).
- The Mac stopped (NAS copy after a publish: restart `dev:lan` first, memory): the same row with the same
  photos.

## 6. Friends copy

Settings → Publish (to a local folder): the published concert page shows the row, and `art/<member id>/sm`
exists in the output.
