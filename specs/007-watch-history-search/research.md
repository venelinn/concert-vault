# Research: Watch history, stats and smarter TV search

## R1 — Measuring a viewing on the TV

- **Decision**: a `SessionTracker` fed by the player's existing 250 ms clock. Each tick, if playing and
  on the same file, add the position delta when it is between 0 and 2× the wall-clock delta (so seeks and
  scrubs add nothing, pauses add nothing). A song counts as reached after 30 s played inside it, or when
  playback crosses its end. The session ends when the player screen closes or playback ends; it is stored
  only if ≥ 30 s were played. `finished` = the 90% watched rule already used for progress.
- **Rationale**: position deltas are exact, cheap and independent of wall clock skew; the clock already
  exists, so no new timers.
- **Alternatives**: wall-clock time while `isPlaying` (counts buffering stalls); Media3
  `PlaybackStatsListener` (gives play time but not songs, and per-item stats complicate multi-file
  concerts).

## R2 — Getting viewings to the Mac

- **Decision**: one local `files/sessions.json` on the TV holds every own viewing (newest 500), each with a
  random UUID and a `delivered` flag.
  - **NAS mode**: undelivered viewings are written into the existing viewing file as changes of kind
    `session` (format stays **1**; older Macs skip unknown kinds per contract). `at` = the viewing's end.
    They are marked delivered when `manifest.merged[deviceId]` ≥ their `at`.
  - **Paired mode**: `POST /api/tv/v1/sessions` with up to 50 viewings; the Mac answers with the ids it
    holds; those become delivered. Retried after each playback and at app start.
  - The Mac stores by id with `INSERT OR IGNORE`, so a viewing delivered twice is stored once (FR-003).
- **Rationale**: reuses both existing paths; idempotent by id rather than by time.
- **Alternatives**: a separate `sessions/` folder on the NAS (more files and cleanup rules); bumping the
  viewing file format to 2 (breaks the running Mac until updated).

## R3 — Storage on the Mac

- **Decision**: `watch_session` (one row per viewing, with copies of artist/title/date so history
  survives a concert's removal) and `watch_session_song` (songs reached, with `song_key`). No foreign key
  to `concert` (history outlives it); index on `concert_id`, `started_at`. Both in `EXPORTED_TABLES` and
  `OPTIONAL_TABLES` of backups, wiped in `sanitize.ts`, never in the TV snapshot as rows.
- The snapshot and `GET /index` carry two derived fields per concert: `playCount` and `lastPlayedAt`
  (across all TVs), so "Most played" and "Recently watched" include other TVs.
- **Alternatives**: extending `playback_progress` (one row per concert, can't hold history).

## R4 — Song key (one song across concerts)

- **Decision**: NFKD, remove combining marks, lower case; `&` → `and`; drop a trailing bracketed or dashed
  suffix when it is one of *live, intro, outro, acoustic, unplugged, edit, version, remix, instrumental,
  extended, short* ("reprise" stays: it is a different performance worth keeping apart); remove quotes/apostrophes; other
  punctuation → space; collapse spaces; non-Latin letters are kept. A name is **not a song** when empty
  after normalising, generic (the `GENERIC` pattern of `src/lib/setlist.ts`), or one of: intro, outro,
  encore, interlude, credits, applause, break, interview, soundcheck, tuning, end credits, opening.
- Shared vectors in `tests/fixtures/song-keys.json` are asserted by both the Node and the JVM tests.
- **Alternatives**: phonetic keys (merge different songs); MusicBrainz work ids (needs network).

## R5 — Search on the TV

- **Decision**: build a `CatalogIndex` in memory once per catalog version: entries of kind artist, song,
  venue, city, year, each with display label, normalised tokens and the concerts (for songs: concert, file
  index, start, end). Matching per query: normalise, split into tokens; the last token matches as a
  prefix, others as whole tokens; a token may also match with edit distance ≤ ⌊len/5⌋ (min 1 from 4
  letters, Damerau–Levenshtein with early exit, only against tokens of similar length bucketed by first
  letter **or** second letter so a first-letter typo still matches). Score = match quality (exact 3, prefix
  2, fuzzy 1) per token + kind weight (artist > song > venue > city > year) + log(concert count). Top 12,
  grouped by kind. Debounce 150 ms; computed on `Dispatchers.Default`.
- Results for free text (Enter) keep today's rule (all words must occur) but use the same normaliser.
- **Paired mode**: `GET /api/tv/v1/index` returns the compact index source (concerts with dates, places,
  songs) with an `ETag`; the TV caches it in `files/index.json`.
- **Alternatives**: SQLite FTS on the TV (heavy for a JSON-backed app, no typo tolerance); a server
  suggestion endpoint (fails with the Mac off).

## R6 — Voice search

- **Decision**: a mic button (shown only when `RecognizerIntent.ACTION_RECOGNIZE_SPEECH` resolves) launches
  the system recogniser with `LANGUAGE_MODEL_FREE_FORM`; the first result fills the query. Manifest needs a
  `<queries>` entry for the intent (package visibility). No `RECORD_AUDIO` permission: the system app
  listens, only after the press.
- **Alternatives**: `SpeechRecognizer` in-app (needs the mic permission and our own listening UI).
- **Risk**: verify on the Chromecast that the intent resolves (Google app); if not, the button stays hidden.

## R7 — Continue watching on the Google TV home screen

- **Decision**: `androidx.tvprovider` `WatchNextProgram` of type `WATCH_NEXT_TYPE_CONTINUE`, internal
  provider id = concert id, with title, artist (description), poster, duration, last position, last engaged
  time and an intent URI `concertvault://play/<concertId>`. Updated on each progress report (pause, every
  15 s is too often: only on pause/leave), removed when finished, cleared or the concert is gone, all
  removed when the setting is switched off. Posters: the app copies the poster into `files/watchnext/` and
  serves it read-only through its own `ArtProvider` (`content://app.concertvault.tv.art/<file>`), so the
  launcher can read it in both modes (paired art needs the bearer token).
- **Risk**: Google TV must show Watch Next items from a sideloaded app. **First task is a spike on the
  real TV**; if the row ignores them, the setting is hidden and the in-app row covers User Story 5.
- **Outcome (2026-12-09, during implementation)**: already tested on this Chromecast in spec 003
  (`phase0-results.md`, Phase 10, 2026-12-01): the launcher logs `SetWatchNextVerification: Watch next
  verification data is empty` and never shows entries from a directly installed app. **Dropped**: no
  Watch Next, no deep link, no `tvprovider`; FR-014/FR-015 and SC-006 are not delivered. The app's own
  Home "Continue watching" rail and the new "Recently watched" row cover the need.
- **Alternatives**: Engage SDK (requires Play distribution and allow-listing).

## R8 — Next/previous song on the standard remote

- **Decision**: on a clean picture (no controls, no setlist), a **short press** of Right/Left (released
  before the first key repeat, no repeat events) jumps to the next/previous song; **holding** scrubs as
  today. Concerts without songs keep today's behaviour. With controls showing nothing changes. Media keys
  keep working.
- **Rationale**: one press (SC-007), no new gesture to learn, scrub is still one hold away.
- **Alternatives**: Up/Down (Down already opens the setlist); double press (slower, timing-sensitive).
- **Superseded (2026-12-16, TV 0.5.23)**: the owner asked for a short press to jump **10 s** back/on instead
  (right away, with a "−10 s" / "+10 s" hint that adds up over quick presses), on every concert. Songs stay
  one step away with the previous/next buttons, the remote's media keys and the setlist. Holding still scrubs.

## R9 — Song versions playback

- **Decision**: a `VersionsPlayer` screen builds one Media3 playlist of clipped `MediaItem`s
  (`ClippingConfiguration` start/end = song start/next song start or file end), oldest first, with the
  existing data source factory. It shows the concert's artist/date/venue as each version starts. Each item
  played ≥ 30 s is recorded as a viewing of its concert with that song.
- **Alternatives**: reusing `PlayerScreen` with an end watcher (concert-centric state, setlist and
  progress would be wrong for clips).

## R10 — Constitution amendment (3.5.0 → 3.6.0, MINOR)

Principle I, paired-devices and home-file-shares exceptions: viewing data becomes "watch list, playback
progress, watched marks and watch history". Add: "A TV MAY place the owner's paused concerts (title,
artist, artwork, position) in its own system home-screen row, and MAY use the TV's system speech
recogniser for search, only after the owner presses the microphone button; no catalog data is passed to
it." Done as the first implementation task with the Sync Impact Report.

## R11 — Stats on the Mac

- **Decision**: SQL aggregates over `watch_session` with time bucketing done in JS in the Mac's local time
  zone (weeks start Monday). Tops by count and by time; "Started, not finished": concerts whose latest
  viewing is unfinished and `playback_progress` still exists. Share seen = distinct concert ids still in
  the catalog / catalog size. Year page at `/settings/stats/year/[year]`. Clearing history: a server
  action without the edit-mode gate (owner viewing data, constitution 3.1.0), with a confirm dialog.
- Viewings with `started_at` more than a day in the future are ignored in stats (TV clock wrong).
