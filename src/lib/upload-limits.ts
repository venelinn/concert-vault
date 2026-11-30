// Upload limits. Server actions accept at most UPLOAD_BODY_LIMIT per request (next.config.ts); an image
// must leave room for the rest of the form, so it is checked against MAX_IMAGE_BYTES in the browser
// (before sending, so the user gets our message rather than Next's) and again on the server.

export const UPLOAD_BODY_LIMIT = "4mb"
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024 - 64 * 1024
