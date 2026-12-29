import { useTranslations } from "next-intl"
import { Section } from "@/components/ui/Section"
import { cx } from "@/lib/cx"
import type { MembersRowData, MemberView } from "@/lib/members/view"
import styles from "./MembersRow.module.scss"

type MembersRowProps = {
  id: string
  title: string
  members: MemberView[]
  /** Members left out of the row ("and N more", FR-010). */
  more: number
  /** Former members on the band page: dimmed, with their years. */
  dimmed?: boolean
  /** Show the photo credit under this row (off when another row below already carries it). */
  credit?: boolean
}

// A band's members as round photos with name and instruments (spec 017 FR-009): "In this concert" on a
// concert page, current and former members on the band page.
export function MembersRow({ id, title, members, more, dimmed = false, credit = true }: MembersRowProps) {
  const t = useTranslations("Band.members")
  if (members.length === 0) return null
  const withPhoto = credit && members.some((m) => m.photo)
  return (
    <Section id={id} title={title}>
      <div className={styles.members} data-dimmed={String(dimmed)}>
        <ul className={styles.members__list}>
          {members.map((m) => (
            <li key={m.id} className={styles.members__item}>
              <span className={cx(styles.members__photo, styles[`members__photo--tone-${m.tone}`])} aria-hidden="true">
                {m.photo ? (
                  <>
                    <img className={styles.members__placeholder} src={m.photo.placeholder} alt="" />
                    <img className={styles.members__image} src={`/art/${m.photo.id}/sm?v=${m.photo.version}`} alt="" width={240} height={240} loading="lazy" decoding="async" />
                  </>
                ) : (
                  <span className={styles.members__initials}>{m.initials}</span>
                )}
              </span>
              <span className={styles.members__name}>{m.name}</span>
              {m.roles.length > 0 && <span className={styles.members__roles}>{m.roles.join(", ")}</span>}
              {m.years && <span className={styles.members__years}>{m.years}</span>}
            </li>
          ))}
          {more > 0 && <li className={styles.members__more}>{t("more", { count: more })}</li>}
        </ul>
        {withPhoto && <p className={styles.members__credit}>{t("credit")}</p>}
      </div>
    </Section>
  )
}

/** A concert's row (FR-007): "In this concert" for the lineup on its date, "Members" for the current ones. */
export function ConcertMembers({ data }: { data: (MembersRowData & { kind: "lineup" | "current" }) | null }) {
  const t = useTranslations("Band.members")
  if (!data) return null
  return <MembersRow id="members" title={t(data.kind === "lineup" ? "inThisConcert" : "members")} members={data.list} more={data.more} />
}

/** The band page (FR-008): current members, then former ones, dimmed, with their years. */
export function BandMembers({ data }: { data: { current: MembersRowData; former: MembersRowData } | null }) {
  const t = useTranslations("Band.members")
  if (!data) return null
  const onlyCurrent = data.former.list.length === 0
  return (
    <>
      <MembersRow id="members-current" title={t(onlyCurrent ? "members" : "current")} members={data.current.list} more={data.current.more} credit={onlyCurrent || !data.former.list.some((m) => m.photo)} />
      <MembersRow id="members-former" title={t("former")} members={data.former.list} more={data.former.more} dimmed />
    </>
  )
}
