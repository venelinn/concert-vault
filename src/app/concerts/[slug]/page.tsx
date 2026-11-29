import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"
import { formatConcertDate } from "@/lib/format-date"
import { ConcertFiles } from "@/components/ConcertFiles"
import { ConcertHero } from "@/components/ConcertHero"
import { AboutBand, type BandView } from "@/components/AboutBand"
import { ConcertActions } from "@/components/ConcertActions"
import { Poster } from "@/components/ui/Poster"
import { Shelf } from "@/components/ui/Shelf"
import { existingCachePath } from "@/lib/artwork/process"
import { artistLogo, postersFor, resolveConcertArt, toView, type ArtworkRow, type ArtworkView } from "@/lib/artwork/repo"
import { concertHref, concertSlug, parseConcertParam, slugify, stripArtistPrefix } from "@/lib/slug"
import { getSettings } from "@/lib/db/settings"
import { stmt } from "@/lib/db/statements"
import type { Db } from "@/lib/db/connection"
import { effective, getConcert, listMediaFiles } from "@/lib/db/concerts"
import { getDb } from "@/lib/db/connection"
import { parseQuality } from "@/lib/db/queries"
import { getSource, isOnline } from "@/lib/db/sources"
import { qualityBadges } from "@/lib/scan/quality"
import styles from "./page.module.scss"

export const dynamic = "force-dynamic"

type ConcertPageProps = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** Resolves a readable slug ("…-374cb2ea") or an old full-UUID link to a concert. */
function load(param: string) {
  const parsed = parseConcertParam(param)
  if (!parsed) return null
  const db = getDb()
  if ("uuid" in parsed) {
    const concert = getConcert(db, parsed.uuid)
    return concert ? { db, concert } : null
  }
  const matches = stmt(db, "SELECT id FROM concert WHERE id LIKE ? LIMIT 2").all(`${parsed.prefix}%`) as { id: string }[]
  if (matches.length !== 1) return null
  const concert = getConcert(db, matches[0].id)
  return concert ? { db, concert } : null
}

function canonicalSlug(concert: NonNullable<ReturnType<typeof load>>["concert"]): string {
  const e = effective(concert)
  return concertSlug({ id: concert.id, artist: e.artist, title: concert.title, venue: e.venue, date: e.date })
}

/** Only shows an image whose cached file exists — never a broken-image icon. */
function cached(view: ArtworkView | null): ArtworkView | null {
  return view && existingCachePath(view.id, "sm") ? view : null
}

export async function generateMetadata({ params }: ConcertPageProps): Promise<Metadata> {
  const loaded = load((await params).slug)
  if (!loaded) return {}
  const t = await getTranslations("Common")
  const format = await getFormatter()
  const e = effective(loaded.concert)
  const show = stripArtistPrefix(loaded.concert.title, e.artist) ?? e.venue
  return { title: [e.artist ?? t("unknownArtist"), show, formatConcertDate(format, e.date)].filter(Boolean).join(" · ") }
}

/** Only a plain query string from our own catalog is accepted as the way back. */
function backHref(back: string | string[] | undefined): string {
  const value = typeof back === "string" ? back : ""
  return /^[\w=&%.+\-]*$/.test(value) && value ? `/catalog?${value}` : "/catalog"
}

function bandFor(db: Db, artistKey: string | null, fallbackName: string | null): BandView | null {
  if (!artistKey) return null
  const row = stmt(db, "SELECT * FROM artist_lookup WHERE artist_key = ? AND state = 'matched'").get(artistKey) as
    | { display_name: string; biography: string | null; bio_source: string | null; genre: string | null; origin_place: string | null; formed_year: number | null; website: string | null }
    | undefined
  if (!row || (!row.biography && !row.genre)) return null
  const photo = stmt(db, "SELECT * FROM artwork WHERE artist_key = ? AND role = 'poster' ORDER BY CASE origin WHEN 'manual' THEN 0 ELSE 1 END LIMIT 1").get(artistKey) as ArtworkRow | undefined
  return {
    name: fallbackName ?? row.display_name,
    biography: row.biography,
    bioSource: row.bio_source,
    genre: row.genre,
    origin: row.origin_place,
    formedYear: row.formed_year,
    website: row.website,
    photo: photo ? cached(toView(photo)) : null,
  }
}

function moreFromBand(db: Db, concertId: string, artistKey: string | null) {
  if (!artistKey) return []
  return stmt(
    db,
    `SELECT id, COALESCE(artist_override, scanned_artist) AS artist, COALESCE(date_override, scanned_date) AS date,
            COALESCE(venue_override, scanned_venue) AS venue, title, artist_key
     FROM concert WHERE artist_key = ? AND id <> ? ORDER BY sort_date DESC LIMIT 30`,
  ).all(artistKey, concertId) as { id: string; artist: string | null; date: string | null; venue: string | null; title: string | null; artist_key: string | null }[]
}

export default async function ConcertPage({ params, searchParams }: ConcertPageProps) {
  const { slug } = await params
  const query = await searchParams
  const loaded = load(slug)
  if (!loaded) notFound()
  const { db, concert } = loaded
  // Old UUID links and renamed concerts land on the current readable URL.
  const canonical = canonicalSlug(concert)
  if (decodeURIComponent(slug) !== canonical) {
    const back = typeof query.back === "string" ? `?back=${encodeURIComponent(query.back)}` : ""
    permanentRedirect(`/concerts/${canonical}${back}`)
  }
  const e = effective(concert)
  const source = getSource(db, concert.source_id)
  const { backdrop } = resolveConcertArt(db, concert)
  const online = getSettings(db).online_artwork
  const band = bandFor(db, concert.artist_key, e.artist)
  const others = moreFromBand(db, concert.id, concert.artist_key)
  const otherPosters = postersFor(db, others.map((o) => o.id))
  const t = await getTranslations("Concert")
  const format = await getFormatter()

  return (
    <div className={styles.concert}>
      <ConcertHero
        artist={e.artist}
        date={e.date}
        venue={e.venue}
        city={e.city}
        format={concert.format}
        mediaType={concert.media_type}
        durationSeconds={concert.duration_seconds}
        totalBytes={concert.total_bytes}
        sourceName={source?.name ?? ""}
        sourceOnline={source ? await isOnline(source.path) : false}
        missing={concert.status === "missing"}
        artistKey={concert.artist_key}
        backdrop={cached(backdrop)}
        backHref={backHref(query.back)}
        badges={qualityBadges(parseQuality(concert.quality))}
        title={stripArtistPrefix(concert.title, e.artist)}
        plot={concert.plot}
        logo={cached(artistLogo(db, concert.artist_key))}
        actions={<ConcertActions concertId={concert.id} onlineEnabled={online} />}
      />
      <div className={styles.concert__body}>
        {others.length > 0 && (
          <Shelf
            id="more-from-band"
            title={t("moreFrom", { artist: e.artist ?? "" })}
            seeAllHref={e.artist ? `/artists/${slugify(e.artist)}` : undefined}
            items={others.map((o) => ({
              key: o.id,
              node: (
                <Poster
                  href={concertHref({ id: o.id, artist: o.artist, title: o.title, venue: o.venue, date: o.date })}
                  label={[o.artist, formatConcertDate(format, o.date), stripArtistPrefix(o.title, o.artist) ?? o.venue].filter(Boolean).join(", ")}
                  artwork={otherPosters.get(o.id) ?? null}
                  generated={{ artist: o.artist ?? "", date: formatConcertDate(format, o.date, "short"), venue: stripArtistPrefix(o.title, o.artist) ?? o.venue, paletteKey: o.artist_key }}
                  caption={formatConcertDate(format, o.date, "short") ?? undefined}
                />
              ),
            }))}
          />
        )}
        {band && <AboutBand band={band} />}
        <ConcertFiles files={listMediaFiles(db, concert.id)} />
      </div>
    </div>
  )
}
