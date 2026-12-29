// Joining concerts into one (FR-024b). The join is kept as a rule (concert_join) that every sync and
// "Refresh from files" applies (src/lib/scan/joins.ts); joining also moves what the owner did with the
// member over to the concert, then removes the member. Its files keep their ids, so a resume point in
// one of them still finds its place. Files and folders on disk are never touched.

import { randomUUID } from "node:crypto"
import { nowIso, type Db } from "./connection.ts"
import { getConcert, recomputeDerived, type ConcertRow } from "./concerts.ts"
import { stmt } from "./statements.ts"
import type { JoinRule } from "../scan/joins.ts"

export type JoinRole = "part" | "extra"

export type JoinedMember = { relPath: string; kind: "folder" | "file"; role: JoinRole }

/** The join rules of one source, for the scanner. */
export function joinRules(db: Db, sourceId: string): JoinRule[] {
  return (
    stmt(
      db,
      `SELECT c.rel_path AS concertRelPath, j.member_rel_path AS memberRelPath, j.role AS role
         FROM concert_join j JOIN concert c ON c.id = j.concert_id
        WHERE j.source_id = ? ORDER BY j.joined_at`,
    ).all(sourceId) as JoinRule[]
  )
}

/** What has been joined into this concert, oldest first. */
export function joinedMembers(db: Db, concertId: string): JoinedMember[] {
  return stmt(db, "SELECT member_rel_path AS relPath, member_kind AS kind, role FROM concert_join WHERE concert_id = ? ORDER BY joined_at").all(
    concertId,
  ) as JoinedMember[]
}

/** Concerts that can be joined into this one: on disk, in the same source, by the same artist. */
export function joinCandidates(db: Db, concertId: string): { id: string; relPath: string; title: string | null; date: string | null }[] {
  const c = getConcert(db, concertId)
  if (!c) return []
  return stmt(
    db,
    `SELECT id, rel_path AS relPath, title, COALESCE(date_override, scanned_date) AS date FROM concert
      WHERE source_id = ? AND artist_key = ? AND id <> ? AND status = 'present'
      ORDER BY (match_id IS NOT NULL AND match_id = ?) DESC, rel_path`,
  ).all(c.source_id, c.artist_key, c.id, c.match_id) as { id: string; relPath: string; title: string | null; date: string | null }[]
}

export type JoinError = "concertNotFound" | "notSameSource" | "sameConcert" | "notPresent"

/**
 * Joins [memberId] into [concertId] as more of the show or as its extras. Run in a transaction, then
 * refresh the concert from its files so its length, quality and extras are read again.
 */
export function joinConcert(db: Db, concertId: string, memberId: string, role: JoinRole, now = nowIso()): JoinError | null {
  const main = getConcert(db, concertId)
  const member = getConcert(db, memberId)
  if (!main || !member) return "concertNotFound"
  if (main.id === member.id) return "sameConcert"
  if (main.source_id !== member.source_id) return "notSameSource"
  if (main.status !== "present" || member.status !== "present") return "notPresent"

  // What was joined into the member now belongs to the concert (one level deep, always).
  stmt(db, "UPDATE concert_join SET concert_id = ? WHERE concert_id = ?").run(main.id, member.id)
  stmt(
    db,
    `INSERT INTO concert_join (id, concert_id, source_id, member_rel_path, member_kind, role, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (source_id, member_rel_path) DO UPDATE SET concert_id = excluded.concert_id, member_kind = excluded.member_kind, role = excluded.role`,
  ).run(randomUUID(), main.id, main.source_id, member.rel_path, member.kind, role, now)

  // Its files: as parts they stay media files (same ids); as extras the refresh lists them under extras.
  if (role === "part") stmt(db, "UPDATE OR IGNORE media_file SET concert_id = ? WHERE concert_id = ?").run(main.id, member.id)
  stmt(db, "UPDATE OR IGNORE concert_extra SET concert_id = ? WHERE concert_id = ?").run(main.id, member.id)

  // As a part, the member is the same show: its corrections and choices fill in what the concert doesn't
  // have yet. An extra is other content (a film on the second disc): its match and pictures stay out.
  if (role === "part") takeOverDetails(db, main, member)

  // Viewing data: one row per concert where the table allows only one (the concert's own wins).
  // An extra's resume point, flags, show link and series answers were about it, not the concert: they go.
  const moved = role === "part"
    ? ["watchlist_entry", "playback_progress", "viewing_removal", "chapter_review", "show_episode", "concert_series", "missing_ignore"]
    : ["watchlist_entry"]
  for (const table of moved) {
    stmt(db, `UPDATE OR IGNORE ${table} SET concert_id = ? WHERE concert_id = ?`).run(main.id, member.id)
  }
  stmt(db, "UPDATE watch_session SET concert_id = ? WHERE concert_id = ?").run(main.id, member.id)
  // A playlist that holds both keeps the first.
  stmt(
    db,
    `DELETE FROM playlist_item WHERE concert_id = ? AND playlist_id IN (SELECT playlist_id FROM playlist_item WHERE concert_id = ?)`,
  ).run(member.id, main.id)
  stmt(db, "UPDATE playlist_item SET concert_id = ? WHERE concert_id = ?").run(main.id, member.id)
  for (const row of stmt(db, "SELECT id, concert_ids FROM collection_order WHERE concert_ids LIKE ?").all(`%${member.id}%`) as { id: string; concert_ids: string }[]) {
    const ids = (JSON.parse(row.concert_ids) as string[]).map((id) => (id === member.id ? main.id : id))
    stmt(db, "UPDATE collection_order SET concert_ids = ? WHERE id = ?").run(JSON.stringify([...new Set(ids)]), row.id)
  }

  stmt(db, "DELETE FROM concert WHERE id = ?").run(member.id)
  recomputeDerived(db, main.id)
  return null
}

/**
 * Takes a member out of the concert again. The caller refreshes the concert and syncs the member's
 * path so it comes back as a concert of its own (a fresh one: what moved over on joining stays).
 */
export function splitJoin(db: Db, concertId: string, memberRelPath: string): JoinedMember | null {
  const row = stmt(db, "SELECT member_rel_path AS relPath, member_kind AS kind, role FROM concert_join WHERE concert_id = ? AND member_rel_path = ?").get(
    concertId,
    memberRelPath,
  ) as JoinedMember | undefined
  if (!row) return null
  stmt(db, "DELETE FROM concert_join WHERE concert_id = ? AND member_rel_path = ?").run(concertId, memberRelPath)
  // The member's files leave the concert now; the refresh would drop them too.
  const prefix = row.kind === "folder" ? `${memberRelPath}/` : null
  const theirs = (p: string) => (prefix ? p.startsWith(prefix) : p === memberRelPath)
  for (const table of ["media_file", "concert_extra"]) {
    for (const f of stmt(db, `SELECT id, rel_path FROM ${table} WHERE concert_id = ?`).all(concertId) as { id: string; rel_path: string }[]) {
      if (theirs(f.rel_path)) stmt(db, `DELETE FROM ${table} WHERE id = ?`).run(f.id)
    }
  }
  return row
}

/** A joined part's corrections, notes, pinned match and pictures, where the concert has none. */
function takeOverDetails(db: Db, main: ConcertRow, member: ConcertRow): void {
  stmt(
    db,
    `UPDATE concert SET
       artist_override = COALESCE(artist_override, (SELECT artist_override FROM concert WHERE id = @m)),
       date_override = COALESCE(date_override, (SELECT date_override FROM concert WHERE id = @m)),
       venue_override = COALESCE(venue_override, (SELECT venue_override FROM concert WHERE id = @m)),
       city_override = COALESCE(city_override, (SELECT city_override FROM concert WHERE id = @m)),
       performers = COALESCE(performers, (SELECT performers FROM concert WHERE id = @m)),
       notes = CASE WHEN notes = '' THEN (SELECT notes FROM concert WHERE id = @m)
                    WHEN (SELECT notes FROM concert WHERE id = @m) = '' THEN notes
                    ELSE notes || char(10) || char(10) || (SELECT notes FROM concert WHERE id = @m) END
     WHERE id = @c`,
  ).run({ c: main.id, m: member.id })
  if (!main.match_pinned && member.match_pinned) {
    stmt(
      db,
      `UPDATE concert SET match_provider = (SELECT match_provider FROM concert WHERE id = @m), match_id = (SELECT match_id FROM concert WHERE id = @m), match_pinned = 1
       WHERE id = @c`,
    ).run({ c: main.id, m: member.id })
  }
  for (const col of ["poster_artwork_id", "backdrop_artwork_id"] as const) {
    const art = member[col]
    if (main[col] || !art) continue
    // The concert may already hold the same picture (both matched the same film): use that one.
    const same = stmt(
      db,
      `SELECT mine.id FROM artwork mine JOIN artwork theirs ON theirs.id = ?
        WHERE mine.concert_id = ? AND mine.origin = theirs.origin AND mine.source_ref IS theirs.source_ref AND mine.role = theirs.role`,
    ).get(art, main.id) as { id: string } | undefined
    if (!same) stmt(db, "UPDATE artwork SET concert_id = ? WHERE id = ?").run(main.id, art)
    stmt(db, `UPDATE concert SET ${col} = ? WHERE id = ?`).run(same?.id ?? art, main.id)
  }
}
