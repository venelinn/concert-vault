"use server"

// "Play in VLC" (FR-069). Watching isn't editing, so this works in production too.

import { getDb } from "@/lib/db/connection"
import { getConcert, listMediaFiles } from "@/lib/db/concerts"
import { getExtra } from "@/lib/db/extras"
import { getSource, isOnline } from "@/lib/db/sources"
import { absoluteTargets, findVlc, openInVlc, playTargets } from "@/lib/play/vlc"
import { err, ok, type Result } from "@/lib/result"

export async function playInVlc(concertId: string): Promise<Result> {
  const db = getDb()
  const concert = getConcert(db, concertId)
  if (!concert) return err("concertNotFound")
  const source = getSource(db, concert.source_id)
  if (!source || !(await isOnline(source.path)) || concert.status === "missing") return err("playOffline")
  const app = await findVlc()
  if (!app) return err("vlcMissing")
  const paths = absoluteTargets(source.path, playTargets(listMediaFiles(db, concertId)))
  if (paths.length === 0) return err("nothingToPlay")
  try {
    await openInVlc(app, paths)
  } catch {
    return err("vlcFailed")
  }
  return ok()
}

/** One of a concert's extras (FR-002 rule 3a) in VLC, on its own. */
export async function playExtraInVlc(extraId: string): Promise<Result> {
  const db = getDb()
  const extra = getExtra(db, extraId)
  const concert = extra ? getConcert(db, extra.concert_id) : undefined
  if (!extra || !concert) return err("concertNotFound")
  const source = getSource(db, concert.source_id)
  if (!source || !(await isOnline(source.path)) || concert.status === "missing") return err("playOffline")
  const app = await findVlc()
  if (!app) return err("vlcMissing")
  const paths = absoluteTargets(source.path, [extra.rel_path])
  if (paths.length === 0) return err("nothingToPlay")
  try {
    await openInVlc(app, paths)
  } catch {
    return err("vlcFailed")
  }
  return ok()
}
