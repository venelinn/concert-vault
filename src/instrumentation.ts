// Next.js calls register() once when the server starts (dev and production). The TV snapshot publish loop
// (spec 003) runs in the Node.js runtime only.

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const [{ startPublishLoop }, { getDb }] = await Promise.all([import("@/lib/tvsync/loop"), import("@/lib/db/connection")])
  startPublishLoop(getDb)
  console.log("TV catalog publish loop started (every 60 s while publishing is on)")
}
