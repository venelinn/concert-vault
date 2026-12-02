import { getTranslations } from "next-intl/server"
import { PickButton, pickTitle } from "@/components/PickButton"
import { getDb } from "@/lib/db/connection"
import { stmt } from "@/lib/db/statements"
import { HomeView } from "./home-view"

// Published copy: the same Home as locally, rendered once at build time, with "Add to my picks"
// on the posters (spec 004) instead of Play and My list.
export default async function PublishedHomePage() {
  const t = await getTranslations("Common")
  const sizes = new Map((stmt(getDb(), "SELECT id, total_bytes FROM concert").all() as { id: string; total_bytes: number }[]).map((r) => [r.id, r.total_bytes]))
  return <HomeView shelfAction={(item) => <PickButton concertId={item.id} title={pickTitle(item, t("unknownArtist"))} bytes={sizes.get(item.id) ?? 0} appearance="compact" />} />
}
