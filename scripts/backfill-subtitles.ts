// One-off (2026-12-24): marks the concerts whose main video has subtitles the TV can show (the TV's "CC"
// label), for files scanned before the scan recorded it. New scans fill `quality.subtitles` themselves.
// Read-only on media: ffprobe reads the container header. Usage: node scripts/backfill-subtitles.ts

import { execFile } from "node:child_process"
import path from "node:path"
import { promisify } from "node:util"
import { openDatabase } from "../src/lib/db/connection.ts"
import { SUBTITLE_CODECS } from "../src/lib/scan/quality.ts"

const run = promisify(execFile)
const db = openDatabase(path.join(process.env.CONCERT_VAULT_DATA ?? "data", "concert-vault.db"))

type Row = { id: string; quality: string; source_path: string; rel_path: string }
const rows = db
  .prepare(
    `SELECT c.id, c.quality, s.path AS source_path, m.rel_path
     FROM concert c JOIN source s ON s.id = c.source_id
     JOIN media_file m ON m.id = (SELECT id FROM media_file WHERE concert_id = c.id ORDER BY bytes DESC LIMIT 1)
     WHERE c.media_type = 'video' AND c.status = 'present' AND c.quality IS NOT NULL
       AND json_extract(c.quality, '$.subtitles') IS NULL`,
  )
  .all() as Row[]

const update = db.prepare("UPDATE concert SET quality = json_set(quality, '$.subtitles', json(?)) WHERE id = ?")
let withSubs = 0
let failed = 0
for (const [i, r] of rows.entries()) {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "s", "-show_entries", "stream=codec_name", "-of", "csv=p=0", path.join(r.source_path, r.rel_path)], { timeout: 30_000 })
    const has = stdout.split("\n").some((c) => SUBTITLE_CODECS.has(c.trim()))
    update.run(has ? "true" : "false", r.id)
    if (has) withSubs++
  } catch {
    failed++
  }
  if ((i + 1) % 50 === 0) console.log(`${i + 1}/${rows.length} · ${withSubs} with subtitles · ${failed} unreadable`)
}
console.log(`Done: ${rows.length} concerts, ${withSubs} with subtitles, ${failed} unreadable (offline or missing).`)
