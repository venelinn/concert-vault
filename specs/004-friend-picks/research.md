# Research: Friend Picks (spec 004)

Sources: Netlify docs (forms setup, troubleshooting, notifications, spam filters, request chain),
Netlify pricing changelog 2026-04-14; read 2026-12-02.

## F1 — How the form reaches Netlify (static export + JS form)

**Decision**: a hidden static skeleton `publish/out/__forms.html` written by `scripts/publish.ts`
after the build (like `_headers`): `<form name="picks" data-netlify="true"
netlify-honeypot="bot-field" hidden>` with every field declared (contract). The `/picks` page
submits with `fetch("/__forms.html", { method: "POST", headers: { "Content-Type":
"application/x-www-form-urlencoded" }, body: URLSearchParams })` including `form-name=picks`.

**Rationale**: Netlify detects forms by parsing deployed HTML; JS-rendered forms aren't seen, so the
docs require a static form with the same field names. Posting to the skeleton's own path is what the
docs recommend for Next.js; JSON bodies are not supported.

**Alternatives**: a skeleton in `public/` (would also ship with the Mac dev app); a Netlify
Function (more code, a function to maintain).

## F2 — Form detection, CLI deploys, `skip_processing`, and the password edge function

**Decision**: enable "Form detection" once in the Netlify UI (Forms). Verify on a **draft deploy**
(`netlify deploy --dir=publish/out` without `--prod`) that (a) the form "picks" is detected with
`skip_processing = true`, and (b) a submission from a logged-in browser arrives. If (a) fails, drop
`skip_processing` (it only skips pretty URLs/snippets, which this site doesn't need either way). If
(b) fails, let `auth.ts` pass `POST /__forms.html` straight to `context.next()` only when the body
has `form-name=picks` (the honeypot + Akismet still filter), and record it here.

**Rationale**: the docs don't say whether CLI `--dir` deploys or `skip_processing` affect detection,
or whether an edge function in front of `/*` affects form handling. Our edge function returns
`context.next()` for authorized requests, so the request continues down the chain; the browser
re-sends the cached Basic credentials on same-origin `fetch`. Only a real deploy proves it, so it is
task one.

**Alternatives**: Netlify's own site password (Pro feature; would replace the edge function).

## F3 — Where picks are kept

**Decision**: `localStorage["cv-picks-v1"]` = JSON `{ v: 1, picks: [{ id, title, bytes, added }] }`;
read through `useSyncExternalStore` (server snapshot = empty list, so static HTML renders "0" and
hydrates); the `storage` event keeps several tabs in sync. Every read/write in try/catch; if storage
is unavailable, picks live in memory with a notice (spec edge case).

**Rationale**: survives closing the tab (spec FR-002); per-device by design; no cookies sent.

**Alternatives**: `sessionStorage` (lost on tab close; rejected by the owner's needs), IndexedDB
(overkill).

## F4 — Sizes on the published copy (FR-008)

**Decision**: `concert.total_bytes` is kept by `sanitizeDatabase` (only per-file sizes are zeroed);
add `totalBytes` to `PublishedItem` and pass the real value to the concert page (today `0`). Shown
rounded (e.g. "38.2 GB") with the existing size formatter.

## F5 — Spam, limits, cost

- Honeypot `bot-field` (silently rejected) + Netlify's built-in Akismet filter (spam goes to the
  Spam list, not email). The site password is the first gate.
- Limits enforced in the page: name ≤ 60, note ≤ 1,000, ≤ 100 picks (the list text stays well under
  Netlify's 8 MB request cap).
- Cost: form submissions are free and unlimited on Netlify's credit-based plans (changelog
  2026-04-14); legacy plans count submissions per month, far above "occasional".

## F6 — Email to the owner

**Decision**: Netlify UI → Forms → Submission notifications → Email, to the owner's address (a
non-team address must confirm once). The email lists every field, so the submission carries a
ready-to-read `list` field (one line per concert: "Band — Show (Year) · 12.4 GB · <link>") plus
`count` and `total`. No `email` field (friends aren't asked for theirs; replies go via chat).
