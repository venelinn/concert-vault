// Small prepared-statement cache per connection.

import type { StatementSync } from "node:sqlite"
import type { Db } from "./connection.ts"

const cache = new WeakMap<Db, Map<string, StatementSync>>()

export function stmt(db: Db, sql: string): StatementSync {
  let perDb = cache.get(db)
  if (!perDb) {
    perDb = new Map()
    cache.set(db, perDb)
  }
  let s = perDb.get(sql)
  if (!s) {
    s = db.prepare(sql)
    perDb.set(sql, s)
  }
  return s
}
