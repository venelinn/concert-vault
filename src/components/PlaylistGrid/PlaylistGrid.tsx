import Link from "next/link"
import { useTranslations } from "next-intl"
import { PlaylistCover } from "@/components/PlaylistCover"
import type { PlaylistCardView } from "@/lib/playlists/view"
import styles from "./PlaylistGrid.module.scss"

/** "2h 10m" / "45m" from seconds. */
export function usePlaylistLength() {
  const t = useTranslations("Playlists")
  return (seconds: number) => {
    const minutes = Math.round(seconds / 60)
    const hours = Math.floor(minutes / 60)
    return hours > 0 ? t("lengthHours", { hours, minutes: minutes % 60 }) : t("lengthMinutes", { minutes })
  }
}

// The Playlists page (spec 011 US4): a card per playlist, YouTube style (cover, name, count · length).
export function PlaylistGrid({ playlists }: { playlists: PlaylistCardView[] }) {
  const t = useTranslations("Playlists")
  const length = usePlaylistLength()
  return (
    <ul className={styles.grid}>
      {playlists.map((p) => (
        <li key={p.id} className={styles.grid__item}>
          <Link href={`/playlists/${p.id}`} className={styles.grid__link}>
            <PlaylistCover covers={p.covers} />
            <span className={styles.grid__name}>{p.auto ? t("mostPlayed") : p.name}</span>
            <span className={styles.grid__meta}>
              {p.auto ? t("auto") : t("count", { count: p.count })}
              {p.seconds > 0 && ` · ${length(p.seconds)}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
