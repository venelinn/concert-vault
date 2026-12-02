# Quickstart: validate Friend Picks (spec 004)

## Prerequisites

- The repo is linked to the Netlify site and a site password is set (`pnpm publish:site --set-password`).
- Netlify UI: Forms → **Enable form detection** (once). Forms → Submission notifications → add an
  email notification for form `picks` to the owner's address (confirm it once if asked).

## 1. Unit checks

`pnpm test`: `tests/unit/picks.test.ts` passes (add/remove/dedupe/limit, broken storage → empty,
message lines and totals).

## 2. Draft deploy (research F2)

1. `pnpm publish:site --no-deploy`, then `pnpm dlx netlify-cli@latest deploy --dir=publish/out`
   (draft, not production). Check that `publish/out/__forms.html` exists and the privacy check passed.
2. In Netlify → Forms, the form **picks** is listed for the draft deploy. If not: see research F2
   (`skip_processing`).
3. Open the draft URL, enter the password, pick 3 concerts (poster and concert page), close the tab,
   reopen: 3 picks, counter 3.
4. On `/picks`: remove one, try Send without a name (refused), enter a name and a note, Send →
   thank-you, counter 0.
5. Netlify → Forms → picks shows the submission; the owner's email arrives with name, note,
   `count` 2, total size and two lines with working links. If the submission never arrives, see
   research F2 (edge function).

## 3. Mac app unaffected

`pnpm dev`: no picks buttons or My picks link in the owner's UI; My list still works.

## 4. Production

`pnpm publish:site` and repeat step 2.3–2.5 once on the production URL.
