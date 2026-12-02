import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { exportCatalogJson } from "../../src/lib/backup/export.ts"
import { EXPORTED_TABLES } from "../../src/lib/backup/format.ts"
import { openDatabase } from "../../src/lib/db/connection.ts"
import { CODE_TTL_MS, currentPairingCode, hashToken, listDevices, newPairingCode, pair, removeDevice, verifyToken } from "../../src/lib/tv/auth.ts"

const fresh = () => openDatabase(path.join(mkdtempSync(path.join(tmpdir(), "cv-auth-")), "t.db"))
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0")

test("a code pairs once; the token works and is stored only as a hash", () => {
  const db = fresh()
  const { code } = newPairingCode()
  const r = pair(db, code, "Chromecast downstairs")
  assert.ok(r.ok)
  assert.equal(pair(db, code, "Again").ok, false) // single use
  assert.ok(verifyToken(db, r.token))
  const dump = JSON.stringify(db.prepare("SELECT * FROM paired_device").all())
  assert.ok(!dump.includes(r.token))
  assert.ok(dump.includes(hashToken(r.token)))
  assert.equal(verifyToken(db, "x".repeat(43)), null)
})

test("expired code is refused", () => {
  const db = fresh()
  const now = Date.now()
  const { code } = newPairingCode(now)
  assert.deepEqual(pair(db, code, "TV", now + CODE_TTL_MS + 1), { ok: false, error: "codeInvalid" })
})

test("five wrong attempts lock the code, even the right one afterwards", () => {
  const db = fresh()
  const { code } = newPairingCode()
  for (let i = 0; i < 4; i++) assert.deepEqual(pair(db, wrong(code), "TV"), { ok: false, error: "codeInvalid" })
  assert.deepEqual(pair(db, wrong(code), "TV"), { ok: false, error: "tooManyAttempts" })
  assert.deepEqual(pair(db, code, "TV"), { ok: false, error: "tooManyAttempts" })
  assert.equal(currentPairingCode(), null)
})

test("bad requests: code format and device name length", () => {
  const db = fresh()
  const { code } = newPairingCode()
  assert.deepEqual(pair(db, "12345", "TV"), { ok: false, error: "invalidRequest" })
  assert.deepEqual(pair(db, code, "  "), { ok: false, error: "invalidRequest" })
  assert.deepEqual(pair(db, code, "x".repeat(61)), { ok: false, error: "invalidRequest" })
  assert.ok(pair(db, code, "TV").ok) // invalid requests don't count as attempts
})

test("removing a device revokes its token; devices are never in a backup", () => {
  const db = fresh()
  const r = pair(db, newPairingCode().code, "Living room")
  assert.ok(r.ok)
  assert.equal(listDevices(db)[0].name, "Living room")
  assert.ok(!(EXPORTED_TABLES as readonly string[]).includes("paired_device"))
  assert.ok(!exportCatalogJson(db, "2026-01-01T00:00:00.000Z").includes("Living room"))
  assert.equal(removeDevice(db, r.deviceId), true)
  assert.equal(verifyToken(db, r.token), null)
})
