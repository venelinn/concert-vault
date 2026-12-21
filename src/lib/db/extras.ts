// A concert's extras (FR-002 rule 3a): the media in its "Extras" / "Bonus" folders. Stored apart from
// `media_file` so nothing about the show itself (length, quality, playback, chapters, duplicates) counts
// them; they are listed and played on their own.

import { randomUUID } from "node:crypto"
import type { MediaFileRow } from "./concerts.ts"
import type { Db } from "./connection.ts"
import { stmt } from "./statements.ts"
import type { FileQuality } from "../scan/quality.ts"
import { naturalCompare } from "../play/vlc.ts"
import { trackTitle } from "../setlist.ts"

export type ExtraFile = { rel_path: string; format: string; bytes: number; duration_seconds: number | null; quality?: FileQuality }

/** The concert's extras become exactly [files]; one already known keeps its id (so links stay valid). */
export function replaceExtras(db: Db, concertId: string, files: ExtraFile[]): void {
  const have = new Map((stmt(db, "SELECT id, rel_path FROM concert_extra WHERE concert_id = ?").all(concertId) as { id: string; rel_path: string }[]).map((r) => [r.rel_path, r.id]))
  const wanted = new Set(files.map((f) => f.rel_path))
  for (const [rel, id] of have) if (!wanted.has(rel)) stmt(db, "DELETE FROM concert_extra WHERE id = ?").run(id)
  const upsert = stmt(
    db,
    `INSERT INTO concert_extra (id, concert_id, rel_path, format, bytes, duration_seconds, width, height, video_codec,
       video_bit_depth, frame_rate, hdr, audio_codec, audio_profile, audio_channels, sample_rate, bit_depth, bitrate, lossless, chapters)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (concert_id, rel_path) DO UPDATE SET format = excluded.format, bytes = excluded.bytes,
       duration_seconds = excluded.duration_seconds, width = excluded.width, height = excluded.height,
       video_codec = excluded.video_codec, video_bit_depth = excluded.video_bit_depth, frame_rate = excluded.frame_rate,
       hdr = excluded.hdr, audio_codec = excluded.audio_codec, audio_profile = excluded.audio_profile,
       audio_channels = excluded.audio_channels, sample_rate = excluded.sample_rate, bit_depth = excluded.bit_depth,
       bitrate = excluded.bitrate, lossless = excluded.lossless, chapters = excluded.chapters`,
  )
  for (const f of files) {
    const q = f.quality
    upsert.run(
      have.get(f.rel_path) ?? randomUUID(), concertId, f.rel_path, f.format, f.bytes, f.duration_seconds,
      q?.width ?? null, q?.height ?? null, q?.videoCodec ?? null, q?.videoBitDepth ?? null, q?.frameRate ?? null,
      q?.hdr ?? null, q?.audioCodec ?? null, q?.audioProfile ?? null, q?.audioChannels ?? null, q?.sampleRate ?? null,
      q?.bitDepth ?? null, q?.bitrate ?? null, q?.lossless ? 1 : 0, q?.chapters?.length ? JSON.stringify(q.chapters) : null,
    )
  }
}

/** The concert's extras in name order ("01 …", "02 …"); the same shape as its media files. */
export function listExtras(db: Db, concertId: string): MediaFileRow[] {
  const rows = stmt(db, "SELECT * FROM concert_extra WHERE concert_id = ?").all(concertId) as MediaFileRow[]
  return rows.sort((a, b) => naturalCompare(a.rel_path, b.rel_path))
}

/** One extra with its concert (for playing it). */
export function getExtra(db: Db, id: string): MediaFileRow | undefined {
  return stmt(db, "SELECT * FROM concert_extra WHERE id = ?").get(id) as MediaFileRow | undefined
}

/** An extra's display name: its file name without the number in front or the extension ("02. Like A Prayer.mkv" → "Like A Prayer"). */
export function extraName(relPath: string): string {
  return trackTitle(relPath) || relPath.slice(relPath.lastIndexOf("/") + 1)
}

/**
 * Concerts made from what are now another concert's extras (scanned before rule 3a): missing, and every
 * file of theirs is an extra of a present concert of the same source. Read-only: the caller decides.
 */
export function absorbedExtraConcerts(db: Db, sourceId?: string): { id: string; ownerId: string }[] {
  return (stmt(
    db,
    `SELECT c.id AS id, MIN(e.concert_id) AS ownerId
       FROM concert c
       JOIN media_file m ON m.concert_id = c.id
       LEFT JOIN concert_extra e ON e.rel_path = m.rel_path
       LEFT JOIN concert o ON o.id = e.concert_id AND o.source_id = c.source_id AND o.status = 'present'
      WHERE c.status = 'missing' AND (? IS NULL OR c.source_id = ?)
      GROUP BY c.id
     HAVING COUNT(m.id) > 0 AND COUNT(m.id) = COUNT(o.id)`,
  ).all(sourceId ?? null, sourceId ?? null) as { id: string; ownerId: string }[]).map((r) => ({ id: r.id, ownerId: r.ownerId }))
}
