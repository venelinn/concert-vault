"use client"

import { Check, EyeOff, RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useId, useTransition } from "react"
import { choosePreferred, markNotDuplicates, restoreGroup } from "@/actions/duplicates"
import { Button } from "@/components/ui/Button"
import { Heading } from "@/components/ui/Heading"
import { Poster, type PosterArtwork } from "@/components/ui/Poster"
import { compareCopies, type Fact } from "@/lib/duplicates/compare"
import type { DuplicateMember, DuplicateGroup as Group } from "@/lib/duplicates/queries"
import { formatConcertDate } from "@/lib/format-date"
import { concertHref, stripArtistPrefix } from "@/lib/slug"
import styles from "./DuplicateGroup.module.scss"

type DuplicateGroupProps = {
  group: Group
  posters: Record<string, PosterArtwork>
  editable: boolean
}

/** "Folder/Sub/file.mkv" → the last part. */
function splitPath(relPath: string): { name: string } {
  return { name: relPath.slice(relPath.lastIndexOf("/") + 1) }
}

// One duplicate group (contracts/ui-screens.md "Duplicates"): the copies as rows of a table, so picture,
// sound, length and size line up and can be compared; the better value where copies differ is marked.
export function DuplicateGroup({ group, posters, editable }: DuplicateGroupProps) {
  const t = useTranslations("Duplicates")
  const tQuality = useTranslations("Quality")
  const tCommon = useTranslations("Common")
  const format = useFormatter()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const headingId = useId()
  const act = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      await fn()
      router.refresh()
    })
  const artist = group.artist ?? tCommon("unknownArtist")
  const showOf = (m: DuplicateMember) => stripArtistPrefix(m.title, m.artist) ?? m.venue
  const show = group.members.map(showOf).find(Boolean) ?? null
  // Compared on the show alone: a bonus disc beside it doesn't make a copy "longer" or "bigger".
  const { better, suggested } = compareCopies(group.members.map((m) => ({ ...m, totalBytes: m.show.bytes, durationSeconds: m.show.seconds })))
  const anyPreferred = group.members.some((m) => m.isPreferred)

  const duration = (seconds: number) => {
    const minutes = Math.round(seconds / 60)
    return minutes >= 60 ? t("hours", { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t("minutes", { minutes })
  }
  const gigabytes = (bytes: number) => format.number(bytes / 1e9, { style: "unit", unit: "gigabyte", maximumFractionDigits: 1 })

  const value = (m: DuplicateMember, fact: Fact): string => {
    const q = m.quality
    // The exact resolution ("Full HD", not the "HD" tier): it is what tells two copies apart.
    if (fact === "picture") return q?.resolution ?? t("unknown")
    if (fact === "sound") {
      const parts = [q?.channels, q?.atmos ? tQuality("atmos") : q?.dtsx ? tQuality("dtsx") : null, q?.lossless ? t("lossless") : null].filter(Boolean)
      return parts.length ? parts.join(" · ") : t("unknown")
    }
    if (fact === "length") return m.show.seconds ? duration(m.show.seconds) : t("unknown")
    return gigabytes(m.show.bytes)
  }
  const facts: Fact[] = ["picture", "sound", "length", "size"]

  return (
    <article className={styles.group} aria-labelledby={headingId}>
      <header className={styles.group__header}>
        <div className={styles.group__title}>
          <Heading as="h2" size="h4" id={headingId}>
            {artist} · {formatConcertDate(format, group.date)}
          </Heading>
          <p className={styles.group__meta}>{[show, t("copies", { count: group.members.length })].filter(Boolean).join(" · ")}</p>
        </div>
        {editable &&
          (group.dismissed ? (
            <Button icon={RotateCcw} label={t("restore")} size="sm" variant="ghost" disabled={pending} onClick={() => act(() => restoreGroup(group.dupKey))} />
          ) : (
            <Button icon={EyeOff} label={t("notDuplicates")} size="sm" variant="ghost" disabled={pending} onClick={() => act(() => markNotDuplicates(group.dupKey))} />
          ))}
      </header>

      <div className={styles.group__body}>
        <table className={styles.group__table}>
          <caption className={styles.group__caption}>{t("caption", { show: show ?? artist })}</caption>
          <thead>
            <tr>
              <th scope="col">{t("copy")}</th>
              {facts.map((f) => (
                <th key={f} scope="col">
                  {t(f)}
                </th>
              ))}
              {editable && (
                <th scope="col">
                  <span className={styles.group__caption}>{t("preferred")}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {group.members.map((m) => {
              const { name } = splitPath(m.relPath)
              const isSuggested = !anyPreferred && suggested === m.id
              return (
                <tr key={m.id} className={styles.group__row} data-preferred={String(m.isPreferred)}>
                  <th scope="row" className={styles.group__copy}>
                    <div className={styles.group__thumb}>
                      <Poster
                        href={concertHref({
                          id: m.id,
                          artist: m.artist,
                          title: m.title,
                          venue: m.venue,
                          date: m.date,
                        })}
                        label={[artist, showOf(m), m.sourceName].filter(Boolean).join(", ")}
                        artwork={posters[m.id] ?? null}
                        generated={{
                          artist,
                          date: formatConcertDate(format, m.date, "short"),
                          venue: showOf(m),
                          paletteKey: m.artistKey,
                        }}
                        badges={{ missing: m.status === "missing" }}
                      />
                    </div>
                    <div className={styles.group__name}>
                      <span className={styles.group__file}>{name}</span>
                      <span className={styles.group__folder}>{[m.sourceName, m.format].join(" · ")}</span>
                      {m.show.extras.count > 0 && (
                        <span className={styles.group__folder}>
                          {t("extras", { count: m.show.extras.count, length: duration(m.show.extras.seconds), size: gigabytes(m.show.extras.bytes) })}
                        </span>
                      )}
                      <span className={styles.group__path}>{editable ? m.fullPath : m.relPath}</span>
                      {(m.isPreferred || isSuggested || m.status === "missing") && (
                        <span className={styles.group__tags}>
                          {m.isPreferred && (
                            <span className={styles.group__tag} data-tone="preferred">
                              {t("preferred")}
                            </span>
                          )}
                          {isSuggested && (
                            <span className={styles.group__tag} data-tone="suggested">
                              {t("suggested")}
                            </span>
                          )}
                          {m.status === "missing" && (
                            <span className={styles.group__tag} data-tone="missing">
                              {t("filesMissing")}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </th>
                  {facts.map((f) => {
                    const isBetter = better.get(m.id)?.has(f) ?? false
                    return (
                      <td key={f} className={styles.group__fact} data-label={t(f)} data-better={String(isBetter)}>
                        <span className={styles.group__value}>
                          {isBetter && <Check aria-hidden="true" className={styles.group__icon} />}
                          {value(m, f)}
                          {isBetter && <span className={styles.group__caption}> ({t("better")})</span>}
                        </span>
                      </td>
                    )
                  })}
                  {editable && (
                    <td className={styles.group__action}>
                      <Button
                        icon={m.isPreferred ? Check : undefined}
                        label={m.isPreferred ? t("preferred") : t("markPreferred")}
                        size="sm"
                        variant={m.isPreferred ? "primary" : "secondary"}
                        aria-pressed={m.isPreferred}
                        disabled={pending}
                        onClick={() =>
                          act(() =>
                            choosePreferred({
                              dupKey: group.dupKey,
                              concertId: m.isPreferred ? null : m.id,
                            }),
                          )
                        }
                      />
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.group__legend}>{suggested || [...better.values()].some((s) => s.size) ? t("legend") : t("noDifference")}</p>
    </article>
  )
}
