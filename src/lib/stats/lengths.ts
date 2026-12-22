// Stats → "How long the concerts are": concert recordings (not documentaries or clips) by running time.

import type { Db } from "../db/connection.ts"

/** Upper limits in minutes; the last bucket is open. */
export const LENGTH_LIMITS = [30, 60, 90, 120, 180] as const
export type LengthBucket = { key: string; count: number }

export function lengthBuckets(db: Db): LengthBucket[] {
  const counts = new Array<number>(LENGTH_LIMITS.length + 1).fill(0)
  const rows = db.prepare("SELECT duration_seconds AS s FROM concert WHERE content_type IS NULL AND duration_seconds > 0").all() as { s: number }[]
  for (const { s } of rows) {
    const i = LENGTH_LIMITS.findIndex((limit) => s / 60 < limit)
    counts[i === -1 ? LENGTH_LIMITS.length : i]++
  }
  return counts.map((count, i) => ({ key: `b${i}`, count }))
}
