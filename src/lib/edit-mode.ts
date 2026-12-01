// Editing a concert (notes, corrections, "Fix details & artwork", "Find cover & info",
// "Save to folder", remove) is only available while running `pnpm dev`. A production build
// (`pnpm build && pnpm start`) shows concerts read-only, and the server actions refuse edits.
// Next.js inlines NODE_ENV at build time, on the server and in the browser.
// Not gated: owner viewing data (My list, playback progress) — watching isn't editing the catalog
// (constitution 3.1.0, spec 002 research T12).

export const EDITING_ENABLED = process.env.NODE_ENV !== "production"
