# Concert Vault

A private, local-first catalog of your downloaded concerts — Netflix-style posters, band info,
quality badges, search, sort, notes — for one person, on one machine. Your media files are only
read, never changed (see `.specify/memory/constitution.md`).

## Requirements

- Node.js ≥ 22.18 and pnpm (`corepack enable`)
- Optional: `ffmpeg`/`ffprobe` on the `PATH` (video quality and frame posters), e.g. `brew install ffmpeg`

## Run it

```bash
pnpm install
pnpm build && pnpm start      # http://localhost:3000  (or `pnpm dev` while developing)
```

Add your folders under **Sources**, press **Sync**, and the catalog fills in. Everything stays on
your machine:

| What | Where |
| --- | --- |
| Catalog database (SQLite) | `./data/concert-vault.db` |
| Artwork cache (WebP) | `./data/artwork/` |
| Change the location | `CONCERT_VAULT_DATA_DIR=/path/to/dir` |

## Online artwork & band info (opt-in)

Off by default. In **Settings** you can turn on online lookups: covers from TMDb (with your own
free TMDb key) and MusicBrainz / Cover Art Archive, band info from TheAudioDB and Wikipedia. Only
the artist name, show title and year are sent — never paths, file names or notes. A different
TheAudioDB key can be set with `THEAUDIODB_API_KEY`. Wrong match? Open the concert →
**Fix details & artwork** (identify the cover or band, pick or upload artwork, refresh from files,
rename an artist everywhere).

Kodi/Jellyfin `.nfo` files and posters can be written next to your media only if you turn that on
per source (or press **Save to folder**); the app never overwrites files it didn't create.

## Publish a read-only copy to Netlify (optional)

Browse your collection on your phone or share it — without exposing your Mac. The site is a
static snapshot behind a password; your Mac stays the only source of truth.

**Published:** concerts (titles, dates, venues, quality badges, plots), covers and band images,
band info, your notes. **Never published:** folder paths, drive/source names, file names and
file details, sync history, your TMDb key.

First time:

```bash
pnpm publish:site --set-password
```

`netlify-cli` runs on demand via `pnpm dlx`. It asks you to log in to Netlify and to create or
link a site (free tier is fine), then asks for the visitor password. Only the password's SHA-256
is stored, as the site variable `PUBLISH_PASSWORD_HASH`; the edge function in
`netlify/edge-functions/auth.ts` checks it on every request, so pages, data and images all need it.

Afterwards, update the site with `pnpm publish:site` or **Settings → Publish now**.
`pnpm publish:site --no-deploy` only builds into `publish/out/` so you can look first. Every run
scans the output for your source paths, source names and media file names, and refuses to
deploy if it finds any.

## Development

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm fixture          # synthetic test library (see specs/001-concert-catalog/quickstart.md)
```

Specs, plan and tasks: `specs/001-concert-catalog/`. Next.js telemetry is disabled in all scripts.
