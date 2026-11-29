// Single source of truth for portable column types (research R14, contracts/postgres-export.md).
// Every column in src/lib/db/schema.ts declares one of these; the SQLite DDL, the Postgres schema
// parity test and the SQL export all map through this table.

export type PortableType = "uuid" | "text" | "integer" | "real" | "bool" | "timestamp" | "json"

export const SQLITE_TYPE: Record<PortableType, string> = {
  uuid: "TEXT",
  text: "TEXT",
  integer: "INTEGER",
  real: "REAL",
  bool: "INTEGER",
  timestamp: "TEXT",
  json: "TEXT",
}

export const POSTGRES_TYPE: Record<PortableType, string> = {
  uuid: "uuid",
  text: "text",
  integer: "bigint",
  real: "double precision",
  bool: "boolean",
  timestamp: "timestamptz",
  json: "jsonb",
}
