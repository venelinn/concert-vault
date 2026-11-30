"use server"

// Import a JSON backup (FR-030): first a dry run with a summary, then a confirmed replace.

import { existsSync } from "node:fs"
import { revalidatePath } from "next/cache"
import { importCatalog as runImport, type ImportProblem, type ImportSummary } from "@/lib/backup/import"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { err, ok, type Err, type Result } from "@/lib/result"

const MAX_BYTES = 200 * 1024 * 1024

export async function importBackup(formData: FormData): Promise<Result<{ summary: ImportSummary; imported: boolean }> | (Err & { problems: ImportProblem[] })> {
  if (!EDITING_ENABLED) return err("readOnly")
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) return err("noFile")
  if (file.size > MAX_BYTES) return err("backupTooLarge")
  const result = runImport(getDb(), await file.text(), { confirm: formData.get("confirm") === "1", pathExists: (p) => existsSync(p) })
  if (!result.ok) return { ok: false, error: "invalidBackup", problems: result.problems }
  if (result.imported) revalidatePath("/", "layout")
  return ok({ summary: result.summary, imported: result.imported })
}
