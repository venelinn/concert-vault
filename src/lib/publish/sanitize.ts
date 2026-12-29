// Read-only web copy (FR-058–FR-062, research R19): strips everything private from a *copy* of the
// catalog database before the static site is built from it. Never run against the real database.

import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import type { Db } from "../db/connection.ts"
import { recomputeDerived } from "../db/concerts.ts"
import { trackTitle } from "../setlist.ts"

/**
 * Removes local paths, source/drive names, media file lists, sync history, sidecar records,
 * duplicate dismissals (they hold paths) and the TMDb key. Notes are kept (owner's choice).
 */
export function sanitizeDatabase(db: Db): void {
  db.exec("BEGIN")
  try {
    // Spec 018: home videos (weddings, school shows) never leave the Mac, not even their names.
    db.exec("DELETE FROM concert WHERE content_type = 'home'")
    // A file's name can also sit in a concert's text fields (a scan with nothing better uses the file
    // name as title or venue, e.g. "50 years.the.crickets.mkv"): replace it with its cleaned title.
    const changed = scrubFileNames(db)
    for (const id of changed) recomputeDerived(db, id)

    // Media files: keep only what the setlist needs (song title, duration, chapters). Paths,
    // file names, sizes and technical details are dropped.
    const files = db.prepare("SELECT id, concert_id, rel_path FROM media_file ORDER BY concert_id, rel_path").all() as { id: string; concert_id: string; rel_path: string }[]
    const update = db.prepare(
      `UPDATE media_file SET rel_path = ?, format = '', bytes = 0, width = NULL, height = NULL, video_codec = NULL, video_bit_depth = NULL,
         frame_rate = NULL, hdr = NULL, audio_codec = NULL, audio_profile = NULL, audio_channels = NULL, sample_rate = NULL,
         bit_depth = NULL, bitrate = NULL, lossless = 0 WHERE id = ?`,
    )
    let n = 0
    let last = ""
    for (const f of files) {
      n = f.concert_id === last ? n + 1 : 1
      last = f.concert_id
      // Keeps the "01." ordering and the cleaned title; never the original name.
      update.run(`${String(n).padStart(3, "0")}. ${trackTitle(f.rel_path)}`, f.id)
    }
    db.exec(`
      DELETE FROM sidecar_file;
      DELETE FROM duplicate_dismissal;
      DELETE FROM watchlist_entry;
      DELETE FROM playlist_item;
      DELETE FROM playlist;
      DELETE FROM tmdb_facts;
      DELETE FROM song_list;
      DELETE FROM chapter_review;
      DELETE FROM viewing_removal;
      DELETE FROM nas_device;
      DELETE FROM concert_join;
      DELETE FROM playback_progress;
      DELETE FROM watch_session_song;
      DELETE FROM watch_session;
      DELETE FROM sync_source;
      DELETE FROM sync_run;
      UPDATE source SET path = '/published/' || id, name = 'Library ' || substr(id, 1, 8);
      UPDATE concert SET rel_path = id;
      UPDATE artwork SET source_ref = origin || ':' || id;
      DELETE FROM setting WHERE key IN ('tmdb_api_key', 'fanart_api_key', 'tv_access', 'nas_publish', 'nas_sync_folder');
    `)
    db.exec("COMMIT")
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
  db.exec("VACUUM")
}

const TEXT_FIELDS = ["title", "scanned_artist", "artist_override", "scanned_venue", "venue_override", "scanned_city", "city_override"] as const

/** Replaces media file names (with extension) inside concerts' text fields; returns the concerts changed. */
export function scrubFileNames(db: Db): string[] {
  const files = db.prepare("SELECT concert_id, rel_path FROM media_file").all() as { concert_id: string; rel_path: string }[]
  const byConcert = new Map<string, { name: string; clean: string }[]>()
  for (const f of files) {
    const name = path.posix.basename(f.rel_path)
    const clean = trackTitle(f.rel_path).replace(/[._]+/g, " ").replace(/\s+/g, " ").trim()
    byConcert.set(f.concert_id, [...(byConcert.get(f.concert_id) ?? []), { name, clean }])
  }
  const changed: string[] = []
  for (const [id, names] of byConcert) {
    const row = db.prepare(`SELECT ${TEXT_FIELDS.join(", ")} FROM concert WHERE id = ?`).get(id) as Record<(typeof TEXT_FIELDS)[number], string | null> | undefined
    if (!row) continue
    const next: Partial<Record<(typeof TEXT_FIELDS)[number], string | null>> = {}
    for (const field of TEXT_FIELDS) {
      const value = row[field]
      if (!value) continue
      let out = value
      for (const { name, clean } of names) if (name.length >= 8) out = out.split(name).join(clean)
      if (out !== value) next[field] = out.trim() || null
    }
    const keys = Object.keys(next) as (typeof TEXT_FIELDS)[number][]
    if (keys.length === 0) continue
    db.prepare(`UPDATE concert SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => next[k] ?? null), id)
    changed.push(id)
  }
  return changed
}

/**
 * Values that must never appear in the published files (paths, source names, media file names).
 * `ownCopy` is the app's own text (messages/en.json): a source name that is plain wording there
 * ("DVD Rips" vs the About page's "DVD rips") is skipped, since sanitizeDatabase renames every
 * source before the build, so the name can only reach the pages as that wording. Paths and file
 * names are always checked.
 */
export function privateNeedles(db: Db, ownCopy = ""): string[] {
  const sources = db.prepare("SELECT path, name FROM source").all() as { path: string; name: string }[]
  const files = db.prepare("SELECT rel_path FROM media_file").all() as { rel_path: string }[]
  const copy = ownCopy.toLowerCase()
  const needles = new Set<string>()
  for (const s of sources) {
    needles.add(s.path)
    const name = s.name.trim()
    if (name.length >= 3 && !copy.includes(name.toLowerCase())) needles.add(name)
  }
  // A media file's own name (with extension) is distinctive; folder names often equal show titles.
  for (const f of files) {
    const base = path.posix.basename(f.rel_path)
    if (base.length >= 8) needles.add(base)
  }
  return [...needles]
}

const TEXT_EXT = new Set([".html", ".txt", ".json", ".js", ".css", ".xml", ".rsc", ".webmanifest", ""])

async function* textFiles(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== "art") yield* textFiles(full)
    } else if (TEXT_EXT.has(path.extname(entry.name))) yield full
  }
}

/** Every published text file that contains a private value (empty = clean). */
export async function privacyScan(dir: string, needles: string[]): Promise<{ file: string; needle: string }[]> {
  const hits: { file: string; needle: string }[] = []
  const lowered = needles.map((n) => n.toLowerCase()).filter(Boolean)
  for await (const file of textFiles(dir)) {
    const text = (await readFile(file, "utf8")).toLowerCase()
    // JSON/RSC payloads escape "/" and quotes, so check the escaped form too.
    for (const n of lowered) {
      const escaped = JSON.stringify(n).slice(1, -1)
      if (text.includes(n) || text.includes(escaped) || text.includes(escaped.replaceAll("/", "\\/"))) hits.push({ file: path.relative(dir, file), needle: n })
    }
  }
  return hits
}

/** Artwork ids (and sizes) referenced by the built pages: `/art/<uuid>/<sm|lg>`. */
export async function referencedArtwork(dir: string): Promise<Set<string>> {
  const refs = new Set<string>()
  const re = /\/art\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(sm|lg)/g
  for await (const file of textFiles(dir)) {
    const text = await readFile(file, "utf8")
    for (const m of text.matchAll(re)) refs.add(`${m[1]}/${m[2]}`)
  }
  return refs
}
