// The submission a friend sends (spec 004, contracts/picks-form.md, data-model.md "Submission").

import { formatSize, MAX_NAME, MAX_NOTE, totalBytes, type Pick } from "./picks.ts"

export const FORM_NAME = "picks"
/** The hidden static form Netlify detects; the page posts to its path. */
export const FORM_PATH = "/__forms.html"

export type PicksSubmission = { name: string; note: string; picks: Pick[]; hrefFor: (id: string) => string | null }

/** One line per pick: "Title · Size · link". */
export function listText(picks: Pick[], hrefFor: (id: string) => string | null): string {
  return picks.map((p) => [p.title, formatSize(p.bytes), hrefFor(p.id)].filter(Boolean).join(" · ")).join("\n")
}

/** Name is required (1–60 after trimming), note ≤ 1,000, at least one pick. */
export function validate(name: string, note: string, count: number): "name" | "note" | "empty" | null {
  const n = name.trim()
  if (n.length === 0 || n.length > MAX_NAME) return "name"
  if (note.length > MAX_NOTE) return "note"
  if (count === 0) return "empty"
  return null
}

/** The urlencoded fields (every one declared in the static form skeleton). */
export function formFields({ name, note, picks, hrefFor }: PicksSubmission): Record<string, string> {
  return {
    "form-name": FORM_NAME,
    "bot-field": "",
    name: name.trim(),
    note: note.trim(),
    count: String(picks.length),
    total: formatSize(totalBytes(picks)),
    list: listText(picks, hrefFor),
    ids: picks.map((p) => p.id).join(","),
  }
}

/** The skeleton `scripts/publish.ts` writes into the published output so Netlify registers the form. */
export function formSkeleton(): string {
  return [
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>forms</title>`,
    `<form name="${FORM_NAME}" method="POST" data-netlify="true" netlify-honeypot="bot-field" hidden>`,
    `<input name="bot-field"><input name="name"><textarea name="note"></textarea>`,
    `<input name="count"><input name="total"><textarea name="list"></textarea><input name="ids">`,
    `</form>`,
    "",
  ].join("\n")
}
