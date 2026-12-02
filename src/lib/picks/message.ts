// The submission a friend sends (spec 004, contracts/picks-form.md, data-model.md "Submission").

import { formatSize, MAX_NAME, MAX_NOTE, totalBytes, type Pick } from "./picks.ts"

export const FORM_NAME = "picks"
/** The hidden static form Netlify detects; the page posts to its path. */
export const FORM_PATH = "/__forms.html"

export type PicksSubmission = { name: string; note: string; picks: Pick[]; hrefFor: (id: string) => string | null }

/** Numbered, one pick per block: "1. Title (Size)" with its link on the next line. */
export function listText(picks: Pick[], hrefFor: (id: string) => string | null): string {
  return picks
    .map((p, i) => {
      const size = formatSize(p.bytes)
      const link = hrefFor(p.id)
      return `${i + 1}. ${p.title}${p.bytes > 0 ? ` (${size})` : ""}${link ? `\n${link}` : ""}`
    })
    .join("\n\n")
}

const concerts = (n: number) => `${n} concert${n === 1 ? "" : "s"}`

/** Name is required (1–60 after trimming), note ≤ 1,000, at least one pick. */
export function validate(name: string, note: string, count: number): "name" | "note" | "empty" | null {
  const n = name.trim()
  if (n.length === 0 || n.length > MAX_NAME) return "name"
  if (note.length > MAX_NOTE) return "note"
  if (count === 0) return "empty"
  return null
}

/** The urlencoded fields (every one declared in the static form skeleton). Netlify's email lists
 *  the fields in skeleton order and uses `subject` as the email's subject line. */
export function formFields({ name, note, picks, hrefFor }: PicksSubmission): Record<string, string> {
  const who = name.trim()
  const total = `${concerts(picks.length)} · ${formatSize(totalBytes(picks))}`
  return {
    "form-name": FORM_NAME,
    "bot-field": "",
    subject: `🎸 ${who} picked ${total}`,
    name: who,
    total,
    note: note.trim() || "—",
    picks: listText(picks, hrefFor),
  }
}

/** The skeleton `scripts/publish.ts` writes into the published output so Netlify registers the form. */
export function formSkeleton(): string {
  return [
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>forms</title>`,
    `<form name="${FORM_NAME}" method="POST" data-netlify="true" netlify-honeypot="bot-field" hidden>`,
    `<input name="bot-field"><input name="subject"><input name="name"><input name="total">`,
    `<textarea name="note"></textarea><textarea name="picks"></textarea>`,
    `</form>`,
    "",
  ].join("\n")
}
