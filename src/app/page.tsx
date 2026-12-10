import { redirect } from "next/navigation"
import { myListAction } from "@/components/MyListButton"
import { PlayButton } from "@/components/PlayButton"
import { measureBackdropsInUse } from "@/lib/artwork/backdrop-check"
import { getDb } from "@/lib/db/connection"
import { EDITING_ENABLED } from "@/lib/edit-mode"
import { sourceCount } from "@/lib/db/queries"
import { listIdSet } from "@/lib/db/watchlist"
import { HomeView } from "./home-view"

export const dynamic = "force-dynamic"

export default function HomePage() {
  const db = getDb()
  if (sourceCount(db) === 0) redirect("/settings/sources")
  // Measure backdrops not measured yet in the background, so tomorrow's "Featured tonight" is picked with them.
  if (EDITING_ENABLED) void measureBackdropsInUse(db).catch(() => 0)
  return <HomeView play={(id, available) => <PlayButton concertId={id} available={available} />} shelfAction={myListAction([...listIdSet(db)])} />
}
