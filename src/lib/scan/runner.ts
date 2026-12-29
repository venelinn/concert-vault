// Sync runner (research R4, FR-008–FR-010): one run at a time, sources one after another,
// offline sources skipped without changes, missing-marking only after a complete walk.

import { trackTitle } from "../setlist.ts"
import { randomUUID } from "node:crypto"
import path from "node:path"
import { nowIso, transaction, type Db } from "../db/connection.ts"
import { applySourceType, getSource, isOnline, listSources, markSynced, type SourceRow } from "../db/sources.ts"
import { stmt } from "../db/statements.ts"
import { parseName, type ParsedName, stripDiscMarker } from "../parse/name.ts"
import { normalizeText } from "../search/normalize.ts"
import { resolveKnownArtists } from "./known-artists.ts"
import { resolveDetails } from "./details.ts"
import { markMissing, upsertConcert } from "./merge.ts"
import { replaceExtras, type ExtraFile } from "../db/extras.ts"
import { adoptAllMoved } from "./moved.ts"
import { episodeTitle } from "../shows/episodes.ts"
import { episodeDefaults, ensureShow, linkScannedEpisode, pruneEmptyShows, setShowPlotFromNfo } from "../shows/repo.ts"
import { artistKey } from "../duplicates/keys.ts"
import { VARIOUS_ARTISTS } from "../various.ts"
import { recognize, type Candidate } from "./recognize.ts"
import { foldJoins } from "./joins.ts"
import { joinRules } from "../db/joins.ts"
import { createLimiter } from "./limit.ts"
import { extensionOf, VIDEO_EXTENSIONS } from "./media-types.ts"
import { readConcertMedia, type TagInfo } from "./tags.ts"
import { readFile } from "node:fs/promises"
import { parseNfo, parseShowNfo, type NfoInfo } from "./nfo.ts"
import { TITLE_SQL, recomputeDerived } from "../db/concerts.ts"
import { walkSource, type Skipped } from "./walk.ts"
import { measureBackdropsInUse } from "../artwork/backdrop-check.ts"

// Small batches so progress shows quickly; few concurrent reads so external HDDs don't thrash.
const BATCH_SIZE = 25
const READ_CONCURRENCY = 4
const KEEP_RUNS = 20

/**
 * Spec 018: in a Home videos folder each video is its own item. A folder that was one item until now
 * hands its row (details, pictures, viewing data) to its longest video, which is the main film; the
 * other videos come in as new items.
 */
export function adoptFoldersAsFiles(db: Db, sourceId: string, candidatePaths: string[]): number {
  const wanted = new Set(candidatePaths)
  const taken = new Set((stmt(db, "SELECT rel_path FROM concert WHERE source_id = ?").all(sourceId) as { rel_path: string }[]).map((r) => r.rel_path))
  let moved = 0
  const folders = stmt(db, "SELECT id, rel_path FROM concert WHERE source_id = ? AND kind = 'folder' AND status = 'present'").all(sourceId) as { id: string; rel_path: string }[]
  for (const f of folders) {
    if (wanted.has(f.rel_path)) continue
    const main = (stmt(db, "SELECT rel_path FROM media_file WHERE concert_id = ? ORDER BY duration_seconds DESC, bytes DESC").all(f.id) as { rel_path: string }[])
      .find((m) => wanted.has(m.rel_path) && !taken.has(m.rel_path))
    if (!main) continue
    stmt(db, "UPDATE concert SET rel_path = ?, kind = 'file' WHERE id = ?").run(main.rel_path, f.id)
    taken.add(main.rel_path)
    moved++
  }
  return moved
}

export type SyncSourceState = "pending" | "running" | "done" | "offline" | "failed" | "interrupted"
export type SyncRunState = "running" | "done" | "failed" | "interrupted"

export type SyncSourceStatus = {
  sourceId: string | null
  name: string
  state: SyncSourceState
  /** Concerts recognized in the folder; null while folders are still being scanned. */
  total: number | null
  /** Folder being scanned (total null) or concert being read; null when idle. */
  current: string | null
  found: number
  added: number
  updated: number
  missing: number
  skipped: Skipped[]
}

export type SyncStatus = {
  runId: string
  state: SyncRunState
  scope: "all" | "source"
  startedAt: string
  finishedAt: string | null
  sources: SyncSourceStatus[]
  /** Newest concerts added by this run ("Just added"). */
  recent: { id: string; artist: string | null; title: string | null; date: string | null; venue: string | null; sourceName: string }[]
}

/** Called after each concert is merged (US6 attaches the artwork step here). */
export type AfterMergeHook = (args: {
  db: Db
  concertId: string
  source: SourceRow
  candidate: Candidate
  tags: TagInfo
}) => Promise<void>

type RunnerState = { runId: string; controller: AbortController } | null
const globalRunner = globalThis as unknown as {
  __cvSyncRunner?: RunnerState
  __cvSyncRecovered?: boolean
  __cvAfterMerge?: AfterMergeHook
}

export function setAfterMergeHook(hook: AfterMergeHook | undefined): void {
  globalRunner.__cvAfterMerge = hook
}

/** Marks runs left `running` by a previous process as interrupted (once per process). */
export function recoverInterrupted(db: Db): void {
  if (globalRunner.__cvSyncRecovered) return
  globalRunner.__cvSyncRecovered = true
  const now = nowIso()
  stmt(db, "UPDATE sync_source SET state = 'interrupted' WHERE state IN ('pending', 'running')").run()
  stmt(db, "UPDATE sync_run SET state = 'interrupted', finished_at = ? WHERE state = 'running'").run(now)
}

/** Stops the running sync after the current batch; nothing is marked missing (FR-009). */
export function cancelSync(): boolean {
  const runner = globalRunner.__cvSyncRunner
  if (!runner) return false
  runner.controller.abort()
  return true
}

export function isSyncRunning(): boolean {
  return Boolean(globalRunner.__cvSyncRunner)
}

type Counters = { found: number; added: number; updated: number; missing: number }

function saveProgress(db: Db, syncSourceId: string, c: Counters): void {
  stmt(db, "UPDATE sync_source SET found = ?, added = ?, updated = ?, missing = ? WHERE id = ?").run(
    c.found,
    c.added,
    c.updated,
    c.missing,
    syncSourceId,
  )
}

function setSourceState(db: Db, syncSourceId: string, state: SyncSourceState, skipped?: Skipped[]): void {
  if (skipped) {
    stmt(db, "UPDATE sync_source SET state = ?, skipped = ? WHERE id = ?").run(state, JSON.stringify(skipped), syncSourceId)
  } else {
    stmt(db, "UPDATE sync_source SET state = ? WHERE id = ?").run(state, syncSourceId)
  }
}

/**
 * Details parsed from names, most specific first, each step only filling what is still unknown:
 * the concert's own name → its single media file (an "Artist/" folder holding one loose show) →
 * enclosing folders, nearest first ("Show [2016]/EXTRAS") → for folders with several files, the
 * folder's own name as the artist ("Tina Turner/").
 */
/**
 * An episode's band (spec 013): the "<Artist> - <Title>" part, or its subject when that's an artist the
 * library knows ("Metallica"), else Various Artists so it never counts as a missing band.
 */
function episodeName(candidate: Candidate, known: ReadonlySet<string>): ParsedName {
  const e = candidate.episode!
  const subjectKey = e.subject ? artistKey(e.subject) : null
  const artist = e.artist ?? (subjectKey && known.has(subjectKey) ? e.subject : VARIOUS_ARTISTS)
  return { artist, date: null, venue: null, city: null }
}

/** Artist keys the library has, for naming episodes. */
function knownArtists(db: Db): Set<string> {
  return new Set((stmt(db, "SELECT DISTINCT artist_key FROM concert WHERE artist_key IS NOT NULL").all() as { artist_key: string }[]).map((r) => r.artist_key))
}

/**
 * Finder shows a "/" typed in a file or folder name ("AC/DC") as ":" at the file-system level, so the
 * names the scan reads say "AC:DC". A ":" can't be typed in Finder, so every one is a "/".
 */
const finderName = (text: string | null) => (text === null ? null : text.replace(/:/g, "/"))

export function nameFor(candidate: Candidate, known: ReadonlySet<string> = new Set(), home = false): ParsedName {
  const result = namesFrom(candidate, known)
  // Spec 018: a home video nothing could be read from ("8 Happy Years.m4v", "sesia.m2ts") is named after
  // its file, so it has a name to click and fix.
  if (home && !result.artist && !result.venue) result.artist = trackTitle(candidate.name) || null
  return { ...result, artist: finderName(result.artist), venue: finderName(result.venue), city: finderName(result.city) }
}

function namesFrom(candidate: Candidate, known: ReadonlySet<string>): ParsedName {
  if (candidate.episode) return episodeName(candidate, known)
  const result: ParsedName = { ...parseName(candidate.name, candidate.kind === "file") }
  const fill = (p: ParsedName) => {
    result.artist ??= p.artist
    result.date ??= p.date
    result.venue ??= p.venue
    result.city ??= p.city
  }
  if (candidate.kind === "folder" && candidate.mediaFiles.length === 1) {
    fill(parseName(candidate.mediaFiles[0].name, true))
  }
  const ancestors = candidate.relPath.split("/").slice(0, -1).reverse()
  // "David Gilmour/David Gilmour Live at the Circus Maximus BD2": a name that starts with its parent
  // folder's name belongs to that artist; the rest is the show (disc markers dropped).
  const parent = ancestors[0]
  if (parent && !/\s[-–—]\s/.test(parent)) {
    const own = stripDiscMarker(candidate.kind === "file" ? candidate.name.replace(/\.[^.]+$/, "") : candidate.name)
    const p = normalizeText(parent)
    const n = normalizeText(own)
    if (p.length >= 3 && n.startsWith(`${p} `) && (!result.artist || normalizeText(result.artist).startsWith(p))) {
      const rest = own.slice(parent.trim().length).replace(/^[\s:._-]+/, "").trim()
      result.artist = parent.trim()
      if (rest && (!result.venue || normalizeText(result.venue).startsWith(p))) result.venue = rest
    }
  }
  // A loose file inside an "Artist - Collection" folder (e.g. "Pink Floyd - The Early Years/
  // 3_DRAMATIS.ATION_1969.mkv") belongs to that artist; the file's own "artist" is really a title.
  if (candidate.kind === "file" && result.artist) {
    const owner = ancestors.filter((a) => /\s[-–—]\s/.test(a)).map((a) => parseName(a)).find((p) => p.artist)
    if (owner?.artist && !normalizeText(result.artist).includes(normalizeText(owner.artist))) {
      result.venue = result.venue ?? result.artist
      result.artist = owner.artist
    }
  }
  for (const folder of ancestors) {
    if (result.artist && result.date) break
    fill(parseName(folder))
  }
  // Only folders holding several files are treated as an artist folder ("Tina Turner/"); a lone
  // undated folder like "untitled bootleg" stays Unknown.
  if (!result.artist && candidate.kind === "folder" && candidate.mediaFiles.length >= 2) result.artist = candidate.name.trim() || null
  return result
}

export function isFileName(title: string | null | undefined): boolean {
  const t = title?.trim() ?? ""
  return t.includes(".") && VIDEO_EXTENSIONS.has(extensionOf(t))
}

/** First Kodi/Jellyfin NFO that parses (movie.nfo preferred). Scene NFOs are ignored. */
async function readNfo(sourcePath: string, candidate: Candidate): Promise<NfoInfo | null> {
  const ordered = [...candidate.nfoFiles].sort((a, b) => Number(b.name.toLowerCase() === "movie.nfo") - Number(a.name.toLowerCase() === "movie.nfo"))
  for (const f of ordered) {
    if (f.size > 512 * 1024) continue
    try {
      const info = parseNfo(await readFile(path.join(sourcePath, f.relPath), "utf8"))
      // A title that is just a file name ("8 Happy Years.m4v", written before the video had a name;
      // "Intro.mp4" in the NFO an "Intro.m4v" shares) says nothing: the name read from the file is better.
      // Nor does one that only repeats the artist (an NFO written when that was all there was to say).
      if (info) return isFileName(info.title) || (info.title && info.title.trim() === info.artist?.trim()) ? { ...info, title: null } : info
    } catch {
      // unreadable: ignore
    }
  }
  return null
}

/** Stores NFO title/plot and a pinned TMDb match, unless the owner already pinned another match. */
function applyNfo(db: Db, concertId: string, nfo: NfoInfo): void {
  stmt(
    db,
    `UPDATE concert SET title = COALESCE(?, title), plot = COALESCE(?, plot),
       match_provider = CASE WHEN ? IS NOT NULL AND match_pinned = 0 THEN 'tmdb' ELSE match_provider END,
       match_id = CASE WHEN ? IS NOT NULL AND match_pinned = 0 THEN ? ELSE match_id END,
       match_pinned = CASE WHEN ? IS NOT NULL THEN 1 ELSE match_pinned END
     WHERE id = ?`,
  ).run(nfo.title, nfo.plot, nfo.tmdbId, nfo.tmdbId, nfo.tmdbId, nfo.tmdbId, concertId)
  recomputeDerived(db, concertId)
}

/** Syncs one source into the catalog. Exported for tests. */
export async function syncOneSource(
  db: Db,
  source: SourceRow,
  syncSourceId: string,
  signal: AbortSignal = new AbortController().signal,
): Promise<SyncSourceState> {
  if (!(await isOnline(source.path))) {
    setSourceState(db, syncSourceId, "offline")
    return "offline"
  }
  setSourceState(db, syncSourceId, "running")

  // "What's being read right now", throttled to a few writes per second.
  let lastCurrentWrite = 0
  const setCurrent = (value: string | null, force = false) => {
    const now = Date.now()
    if (!force && now - lastCurrentWrite < 250) return
    lastCurrentWrite = now
    stmt(db, "UPDATE sync_source SET current = ? WHERE id = ?").run(value, syncSourceId)
  }

  const walk = await walkSource(source.path, { signal, onDir: (dir) => setCurrent(dir || ".") })
  const limit = createLimiter(READ_CONCURRENCY)
  // FR-024b: parts and discs the owner joined into one concert are folded into it.
  const candidates = foldJoins(recognize(walk.root, { eachFile: source.home_videos === 1 }), joinRules(db, source.id))
  if (walk.complete && source.home_videos === 1) transaction(db, () => adoptFoldersAsFiles(db, source.id, candidates.map((c) => c.relPath)))
  stmt(db, "UPDATE sync_source SET total = ? WHERE id = ?").run(candidates.length, syncSourceId)
  const counters: Counters = { found: 0, added: 0, updated: 0, missing: 0 }
  const seen = new Set<string>()
  const hook = globalRunner.__cvAfterMerge
  const known = knownArtists(db)
  // Spec 013: each show folder's tvshow.nfo, read once (what the show is about).
  const showNfos = new Map<string, Promise<string | null>>()
  const showPlot = (folder: string) => {
    let p = showNfos.get(folder)
    if (!p) {
      p = readFile(path.join(source.path, folder, "tvshow.nfo"), "utf8").then((t) => parseShowNfo(t)?.plot ?? null, () => null)
      showNfos.set(folder, p)
    }
    return p
  }

  for (let start = 0; start < candidates.length; start += BATCH_SIZE) {
    if (signal.aborted) break
    const batch = candidates.slice(start, start + BATCH_SIZE)
    // Read tags/durations outside the transaction (async I/O), then write the batch atomically.
    const prepared = await Promise.all(
      batch.map(async (candidate) => {
        const abs = candidate.mediaFiles.map((f) => path.join(source.path, f.relPath))
        const { tags, durations, qualities } = await readConcertMedia(abs, (task) =>
          limit(() => {
            setCurrent(candidate.relPath)
            return task()
          }),
        )
        const nfo = candidate.nfoFiles.length > 0 ? await readNfo(source.path, candidate) : null
        const folderPlot = candidate.episode ? await showPlot(candidate.relPath.split("/").slice(0, -1).join("/")) : null
        const extras = await readExtras(source.path, candidate, limit)
        return { candidate, tags, nfo, folderPlot, extras, ...resolveDetails(candidate, nameFor(candidate, known, source.home_videos === 1), tags, durations, qualities, nfo) }
      }),
    )
    const merged = transaction(db, () =>
      prepared.map((p) => {
        const result = upsertConcert(db, source.id, p.candidate.relPath, p.fields, p.files)
        replaceExtras(db, result.id, p.extras)
        if (p.nfo) applyNfo(db, result.id, p.nfo)
        const ep = p.candidate.episode
        if (ep) {
          // Spec 013: the episode joins its show (the folder it's in).
          const folder = p.candidate.relPath.split("/").slice(0, -1).join("/")
          const showId = ensureShow(db, source.id, folder, ep.show)
          linkScannedEpisode(db, result.id, showId, ep.season, ep.episode)
          episodeDefaults(db, result.id, episodeTitle(ep))
          if (p.folderPlot) setShowPlotFromNfo(db, showId, p.folderPlot)
        }
        seen.add(p.candidate.relPath)
        counters.found++
        if (result.outcome === "added") counters.added++
        if (result.outcome === "updated") counters.updated++
        return { ...p, id: result.id }
      }),
    )
    saveProgress(db, syncSourceId, counters)
    if (hook) {
      for (const m of merged) {
        try {
          await hook({ db, concertId: m.id, source, candidate: m.candidate, tags: m.tags })
        } catch {
          // Artwork problems never fail a sync.
        }
      }
    }
  }

  const complete = walk.complete && !signal.aborted
  if (complete) {
    counters.missing = transaction(db, () => markMissing(db, source.id, seen))
    applySourceType(db, source.id)
    resolveKnownArtists(db, source.id)
    saveProgress(db, syncSourceId, counters)
    markSynced(db, source.id)
    // Grade new and changed backdrops with their measurements (spec 009); failures don't fail the sync.
    await measureBackdropsInUse(db).catch(() => 0)
  }
  setCurrent(null, true)
  const state: SyncSourceState = complete ? "done" : "interrupted"
  setSourceState(db, syncSourceId, state, walk.skipped)
  return state
}

/** Re-syncs a single recognized concert (used by "Refresh from files", FR-047). */
export async function syncCandidate(db: Db, sourceId: string, candidate: Candidate): Promise<void> {
  const source = getSource(db, sourceId)
  if (!source) return
  const abs = candidate.mediaFiles.map((f) => path.join(source.path, f.relPath))
  const limit = createLimiter(READ_CONCURRENCY)
  const { tags, durations, qualities } = await readConcertMedia(abs, limit)
  const nfo = candidate.nfoFiles.length > 0 ? await readNfo(source.path, candidate) : null
  const { fields, files } = resolveDetails(candidate, nameFor(candidate, knownArtists(db), source.home_videos === 1), tags, durations, qualities, nfo)
  const extras = await readExtras(source.path, candidate, limit)
  const result = transaction(db, () => {
    const r = upsertConcert(db, source.id, candidate.relPath, fields, files)
    replaceExtras(db, r.id, extras)
    return r
  })
  if (nfo) applyNfo(db, result.id, nfo)
  const hook = globalRunner.__cvAfterMerge
  if (hook) await hook({ db, concertId: result.id, source, candidate, tags }).catch(() => undefined)
}

/** Rule 3a: the concert's extras with their lengths and picture/sound details (never their tags). */
async function readExtras(root: string, candidate: Candidate, limit: Parameters<typeof readConcertMedia>[1]): Promise<ExtraFile[]> {
  const extras = candidate.extraFiles ?? []
  if (extras.length === 0) return []
  const { durations, qualities } = await readConcertMedia(extras.map((f) => path.join(root, f.relPath)), limit)
  return extras.map((f, i) => ({
    rel_path: f.relPath,
    format: (f.name.match(/\.([^.]+)$/)?.[1] ?? "").toUpperCase(),
    bytes: f.size,
    duration_seconds: durations[i] ?? null,
    quality: qualities[i],
  }))
}

function pruneRuns(db: Db): void {
  stmt(
    db,
    `DELETE FROM sync_run WHERE id NOT IN (SELECT id FROM sync_run ORDER BY started_at DESC LIMIT ${KEEP_RUNS})`,
  ).run()
}

export type StartResult = { ok: true; runId: string; done: Promise<void> } | { ok: false; error: "syncRunning" | "noSources" | "sourceNotFound" }

/** Starts a sync of all sources, or of one (FR-008). Returns immediately; `done` settles when it ends. */
export function startSync(db: Db, sourceId?: string): StartResult {
  recoverInterrupted(db)
  if (globalRunner.__cvSyncRunner) return { ok: false, error: "syncRunning" }

  let sources: SourceRow[]
  if (sourceId) {
    const one = getSource(db, sourceId)
    if (!one) return { ok: false, error: "sourceNotFound" }
    sources = [one]
  } else {
    sources = listSources(db)
  }
  if (sources.length === 0) return { ok: false, error: "noSources" }

  const runId = randomUUID()
  const controller = new AbortController()
  globalRunner.__cvSyncRunner = { runId, controller }

  const rows = sources.map((s) => ({ source: s, rowId: randomUUID() }))
  transaction(db, () => {
    stmt(db, "INSERT INTO sync_run (id, scope, started_at, state) VALUES (?, ?, ?, 'running')").run(
      runId,
      sourceId ? "source" : "all",
      nowIso(),
    )
    const insert = stmt(db, "INSERT INTO sync_source (id, run_id, source_id, source_name, state) VALUES (?, ?, ?, ?, 'pending')")
    for (const r of rows) insert.run(r.rowId, runId, r.source.id, r.source.name)
  })

  const done = (async () => {
    let failed: string | null = null
    for (const r of rows) {
      if (controller.signal.aborted) {
        setSourceState(db, r.rowId, "interrupted")
        continue
      }
      try {
        await syncOneSource(db, r.source, r.rowId, controller.signal)
      } catch (error) {
        failed = error instanceof Error ? error.message : String(error)
        setSourceState(db, r.rowId, "failed")
      }
    }
    // Concerts that went missing because their files moved elsewhere are adopted by the new place.
    if (!controller.signal.aborted) {
      try {
        const moved = transaction(db, () => {
          const n = adoptAllMoved(db)
          pruneEmptyShows(db)
          return n
        })
        if (moved > 0) console.info(`[sync] ${moved} moved concert(s) adopted by their new place`)
      } catch (error) {
        console.warn(`[sync] moved concerts: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    const state: SyncRunState = controller.signal.aborted ? "interrupted" : failed ? "failed" : "done"
    stmt(db, "UPDATE sync_run SET state = ?, finished_at = ?, error = ? WHERE id = ?").run(state, nowIso(), failed, runId)
    pruneRuns(db)
    globalRunner.__cvSyncRunner = null
  })()

  return { ok: true, runId, done }
}

/** Status of the latest run (contracts/server-interface.md "Syncing"). */
export function getLatestSyncStatus(db: Db): SyncStatus | null {
  recoverInterrupted(db)
  const run = stmt(db, "SELECT * FROM sync_run ORDER BY started_at DESC LIMIT 1").get() as
    | { id: string; scope: "all" | "source"; started_at: string; finished_at: string | null; state: SyncRunState }
    | undefined
  if (!run) return null
  const rows = stmt(db, "SELECT * FROM sync_source WHERE run_id = ? ORDER BY rowid").all(run.id) as {
    source_id: string | null
    source_name: string
    state: SyncSourceState
    total: number | null
    current: string | null
    found: number
    added: number
    updated: number
    missing: number
    skipped: string
  }[]
  return {
    runId: run.id,
    state: run.state,
    scope: run.scope,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    sources: rows.map((r) => ({
      sourceId: r.source_id,
      name: r.source_name,
      state: r.state,
      total: r.total,
      current: r.current,
      found: r.found,
      added: r.added,
      updated: r.updated,
      missing: r.missing,
      skipped: JSON.parse(r.skipped) as Skipped[],
    })),
    recent: stmt(
      db,
      `SELECT c.id, COALESCE(c.artist_override, c.scanned_artist) AS artist, ${TITLE_SQL} AS title,
              COALESCE(c.date_override, c.scanned_date) AS date,
              NULLIF(COALESCE(c.venue_override, c.scanned_venue), '') AS venue, s.name AS sourceName
       FROM concert c JOIN source s ON s.id = c.source_id
       WHERE c.added_at >= ? ORDER BY c.added_at DESC, c.rowid DESC LIMIT 8`,
    )
      .all(run.started_at)
      // node:sqlite rows have a null prototype; React only passes plain objects to client components.
      .map((r) => ({ ...r }) as SyncStatus["recent"][number]),
  }
}
