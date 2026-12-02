import { redirect } from "next/navigation"
import { myListAction } from "@/components/MyListButton"
import { PlayButton } from "@/components/PlayButton"
import { getDb } from "@/lib/db/connection"
import { sourceCount } from "@/lib/db/queries"
import { listIdSet } from "@/lib/db/watchlist"
import { HomeView } from "./home-view"

export const dynamic = "force-dynamic"

export default function HomePage() {
  const db = getDb()
  if (sourceCount(db) === 0) redirect("/settings/sources")
  return <HomeView play={(id, available) => <PlayButton concertId={id} available={available} />} shelfAction={myListAction([...listIdSet(db)])} />
}
