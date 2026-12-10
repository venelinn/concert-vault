import { getTranslations } from "next-intl/server"
import { getDb } from "@/lib/db/connection"
import { featuredConcertIds, homeShelves } from "@/lib/shelves/home"
import { mostPlayedIds, onThisDayIds, recentlyWatchedIds } from "@/lib/history/shelves"
import { loadDetail, loadSummaries, viewingData } from "@/lib/tv/catalog"
import { apiJson, requireDevice } from "../_lib/respond"

export const dynamic = "force-dynamic"

// GET /home (contracts/tv-api.md): the featured concert and the web home's shelves, My list first.
// Titles come from messages/en.json so they're defined once (research T9).
export async function GET(request: Request) {
  const denied = requireDevice(request)
  if (denied) return denied
  const db = getDb()
  const t = await getTranslations({ locale: "en", namespace: "Home" })
  const viewing = viewingData(db)
  // "Featured tonight": the same few concerts as the web hero; `featured` (the first) for older TV apps.
  const featuredList = (await Promise.all(featuredConcertIds(db).map((id) => loadDetail(db, id, viewing)))).filter((d) => d !== null)
  const featured = featuredList[0] ?? null
  const shelves = homeShelves(db).map((s) => ({
    id: s.id,
    title: t(`shelves.${s.titleKey}`, s.titleValues),
    items: loadSummaries(db, s.items.map((i) => i.id), viewing),
  }))
  // Spec 007: viewing rows after Continue watching and My list.
  const viewingShelves = [
    { id: "recently-watched", title: t("shelves.recentlyWatched"), ids: recentlyWatchedIds(db) },
    { id: "on-this-day", title: t("shelves.onThisDay"), ids: onThisDayIds(db) },
    { id: "most-played", title: t("shelves.mostPlayed"), ids: mostPlayedIds(db) },
  ]
    .map((s) => ({ id: s.id, title: s.title, items: loadSummaries(db, s.ids, viewing) }))
    .filter((s) => s.items.length > 0)
  const at = shelves.findIndex((s) => s.id !== "continue" && s.id !== "my-list")
  shelves.splice(at < 0 ? shelves.length : at, 0, ...viewingShelves)
  return apiJson({ featured, featuredList, shelves: shelves.filter((s) => s.items.length > 0) })
}
