# Data Model: Friend Picks (spec 004)

Nothing new in the Mac catalog database. Two shapes exist outside it.

## Pick (friend's browser, `localStorage["cv-picks-v1"]`)

```json
{ "v": 1, "picks": [{ "id": "<concert uuid>", "title": "Band — Show (1997)", "bytes": 41023455232, "added": "2026-12-02T20:15:00Z" }] }
```

| Field | Rule |
|---|---|
| `id` | concert id from the published copy; unique within the list (adding again is a no-op) |
| `title` | as shown when picked (kept so a pick still reads well if the concert leaves a newer copy) |
| `bytes` | concert total size at pick time; `0` if unknown (shown as "—") |
| `added` | ISO time; list order = newest first |
| list | max 100 picks; unknown `v` or broken JSON → treated as empty (never throws) |

A pick whose `id` is not in the current published copy is shown as "no longer available" (remove
only) and is left out of the submission.

## Submission (Netlify form `picks`, see contracts/picks-form.md)

| Field | Content | Rule |
|---|---|---|
| `form-name` | `picks` | fixed |
| `subject` | "🎸 Ana picked 2 concerts · 1.9 GB" | Netlify uses it as the email subject |
| `name` | friend's name | required, trimmed, 1–60 chars |
| `total` | "2 concerts · 1.9 GB" | count + total size |
| `note` | free text, "—" if empty | optional, ≤ 1,000 chars |
| `picks` | numbered: `1. Title (Size)` with the link on the next line, a blank line between picks | built by `src/lib/picks/message.ts` |
| `bot-field` | honeypot | must be empty |

Netlify's email is plain (its layout can't be styled); fields appear in skeleton order.

State after a successful send: the stored list is cleared; name is remembered for next time
(`localStorage["cv-picks-name"]`), the note is not.
