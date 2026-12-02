# Contract: the `picks` Netlify form (spec 004)

## Static skeleton (detection only)

`scripts/publish.ts` writes `publish/out/__forms.html` after the build. It is never linked or shown:

```html
<!doctype html><meta charset="utf-8"><title>forms</title>
<form name="picks" data-netlify="true" netlify-honeypot="bot-field" hidden>
  <input name="bot-field"><input name="subject"><input name="name"><input name="total">
  <textarea name="note"></textarea><textarea name="picks"></textarea>
</form>
```

Every field the page sends MUST be declared here; Netlify drops undeclared fields.

## Submission

- `POST /__forms.html` on the site's own origin (same-origin; the browser re-sends the site's Basic
  credentials).
- `Content-Type: application/x-www-form-urlencoded`; body = `URLSearchParams` of the fields in
  data-model.md, with `form-name=picks`.
- Success: HTTP 2xx → thank-you, clear picks. Anything else (network error, 4xx/5xx) → error, keep
  everything (spec US1-6).

## What a submission must never contain

Local paths, source/drive names, media file names, notes from the catalog, keys/tokens. Titles and
links come only from the published copy (already sanitized), and the skeleton is covered by the
publish privacy scan.

## Owner email

Netlify → Forms → Submission notifications → Email notification for form `picks` → owner's address.
Subject from `subject`; the body shows `name`, `total`, `note`, `picks` (Netlify's fixed plain layout).
