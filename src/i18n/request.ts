import { getRequestConfig } from "next-intl/server"
import messages from "../../messages/en.json"

// Single-locale mode: no locale routing, all copy from messages/en.json (frontend-rules → Text & Translations).
// `now` and `timeZone` are fixed per request and passed to the client provider, so relative times
// ("synced 2 minutes ago") render identically on the server and in the browser (no hydration mismatch).
export default getRequestConfig(async () => ({
  locale: "en",
  messages,
  now: new Date(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
}))
