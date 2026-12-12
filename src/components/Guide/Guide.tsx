import { Library, ListMusic, ShieldCheck, Tv, type LucideIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import type { ReactNode } from "react"
import { Heading } from "@/components/ui/Heading"
import { cx } from "@/lib/cx"
import styles from "./Guide.module.scss"

const REPO_URL = "https://github.com/venelinn/concert-vault"
const RELEASES_URL = `${REPO_URL}/releases`

type Shot = { src: string; width: number; height: number }
type Step = { key: string; shot?: Shot }
type Part = { key: string; steps: Step[] }

// Order of the guide; the words live in messages/en.json → "Guide". Screens are a sample library.
const PARTS: Part[] = [
  {
    key: "mac",
    steps: [
      { key: "install" },
      { key: "sources", shot: { src: "/guide-img/mac-add-source.jpg", width: 1600, height: 1000 } },
      { key: "sync", shot: { src: "/guide-img/mac-sources-synced.jpg", width: 1600, height: 1000 } },
      { key: "browse", shot: { src: "/guide-img/mac-catalog.jpg", width: 1600, height: 1000 } },
    ],
  },
  {
    key: "publish",
    steps: [{ key: "folder" }, { key: "switch", shot: { src: "/guide-img/mac-settings-tv.jpg", width: 1467, height: 1600 } }],
  },
  { key: "tv", steps: [{ key: "install" }, { key: "connect" }] },
  { key: "watch", steps: [{ key: "remote", shot: { src: "/guide-img/tv-now.jpg", width: 1600, height: 900 } }] },
]

// "What you get" cards in the introduction, before any setup step.
const PERKS: { key: string; icon: LucideIcon }[] = [
  { key: "catalog", icon: Library },
  { key: "details", icon: ListMusic },
  { key: "tv", icon: Tv },
  { key: "private", icon: ShieldCheck },
]

const FLOW = ["mac", "nas", "tv"] as const
const FIXES = ["login", "nothing", "share", "drive", "new"] as const

// The setup guide on the published site: how a friend gets from a Mac and a NAS to concerts on the TV.
export function Guide() {
  const t = useTranslations("Guide")
  const tags = {
    ui: (chunks: ReactNode) => <span className={styles.guide__ui}>{chunks}</span>,
    code: (chunks: ReactNode) => <code className={styles.guide__code}>{chunks}</code>,
    b: (chunks: ReactNode) => <strong>{chunks}</strong>,
    repo: (chunks: ReactNode) => <a href={REPO_URL} className={styles.guide__link}>{chunks}</a>,
    releases: (chunks: ReactNode) => <a href={RELEASES_URL} className={styles.guide__link}>{chunks}</a>,
  }
  const rich = (key: string) => t.rich(key, tags)
  // Paragraphs and list items are keyed objects ("a", "b", …) so each can carry rich text.
  const keys = (key: string) => (t.has(key) ? Object.keys(t.raw(key) as Record<string, string>) : [])

  return (
    <article className={styles.guide}>
      <header className={styles.guide__intro}>
        <span className={styles.guide__badge}>{t("badge")}</span>
        <Heading as="h1" size="hero">{t("heading")}</Heading>
        <p className={styles.guide__lead}>{t("lead")}</p>
      </header>

      <section className={styles.guide__about} aria-labelledby="guide-about">
        <div className={styles.guide__text}>
          <Heading as="h2" size="h2" id="guide-about">{t("about.title")}</Heading>
          {keys("about.body").map((k) => <p key={k}>{rich(`about.body.${k}`)}</p>)}
          <p className={styles.guide__goal}>{rich("about.goal")}</p>
        </div>
        <ul className={styles.guide__perks} aria-label={t("about.perksLabel")}>
          {PERKS.map(({ key, icon: Icon }) => (
            <li key={key} className={styles.guide__perk}>
              <Icon className={styles.guide__icon} aria-hidden="true" />
              <strong>{t(`about.perks.${key}.title`)}</strong>
              <span className={styles.guide__muted}>{t(`about.perks.${key}.text`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.guide__about} aria-labelledby="guide-flow">
        <div className={styles.guide__text}>
          <Heading as="h2" size="h2" id="guide-flow">{t("flowLabel")}</Heading>
          <p className={styles.guide__muted}>{t("flowLead")}</p>
        </div>
        <ol className={styles.guide__flow}>
          {FLOW.map((key, i) => (
            <li key={key} className={styles.guide__node}>
              <span className={styles.guide__step}>{i + 1}</span>
              <Heading as="h3" size="h4">{t(`flow.${key}.title`)}</Heading>
              <p className={styles.guide__muted}>{t(`flow.${key}.text`)}</p>
              <span className={styles.guide__tag}>{t(`flow.${key}.tag`)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="guide-needs">
        <Heading as="h2" size="h3" id="guide-needs" isHidden>{t("needsLabel")}</Heading>
        <ul className={styles.guide__needs}>
          {FLOW.map((key) => (
            <li key={key} className={styles.guide__need}>
              <strong>{t(`needs.${key}.title`)}</strong>
              <span className={styles.guide__muted}>{t(`needs.${key}.text`)}</span>
            </li>
          ))}
        </ul>
      </section>

      {PARTS.map((part, n) => {
        const base = `parts.${part.key}`
        return (
          <section key={part.key} className={styles.guide__part} aria-labelledby={`guide-${part.key}`}>
            <header className={styles.guide__head}>
              <span className={styles.guide__num} aria-hidden="true">{n + 1}</span>
              <div>
                <Heading as="h2" size="h1" id={`guide-${part.key}`}>{t(`${base}.title`)}</Heading>
                <p className={styles.guide__muted}>{t(`${base}.meta`)}</p>
              </div>
            </header>
            {part.steps.map((step) => {
              const s = `${base}.steps.${step.key}`
              const side = step.shot || t.has(`${s}.aside`)
              return (
                <div key={step.key} className={styles.guide__row} data-solo={String(!side)}>
                  <div className={styles.guide__text}>
                    <Heading as="h3" size="h3">{t(`${s}.title`)}</Heading>
                    {keys(`${s}.body`).map((k) => <p key={k}>{rich(`${s}.body.${k}`)}</p>)}
                    {t.has(`${s}.code`) && <pre className={styles.guide__pre}><code>{t(`${s}.code`)}</code></pre>}
                    {keys(`${s}.after`).map((k) => <p key={k}>{rich(`${s}.after.${k}`)}</p>)}
                    {keys(`${s}.list`).length > 0 && (
                      <ol className={styles.guide__list}>{keys(`${s}.list`).map((k) => <li key={k}>{rich(`${s}.list.${k}`)}</li>)}</ol>
                    )}
                    {keys(`${s}.bullets`).length > 0 && (
                      <ul className={cx(styles.guide__list, styles["guide__list--bullets"])}>{keys(`${s}.bullets`).map((k) => <li key={k}>{rich(`${s}.bullets.${k}`)}</li>)}</ul>
                    )}
                    {t.has(`${s}.note`) && <p className={styles.guide__note}>{rich(`${s}.note`)}</p>}
                  </div>
                  {step.shot ? (
                    <figure className={styles.guide__shot}>
                      <img src={step.shot.src} width={step.shot.width} height={step.shot.height} alt={t(`${s}.alt`)} loading="lazy" decoding="async" />
                      <figcaption>{t(`${s}.caption`)}</figcaption>
                    </figure>
                  ) : (
                    side && <p className={styles.guide__aside}>{rich(`${s}.aside`)}</p>
                  )}
                </div>
              )
            })}
          </section>
        )
      })}

      <section className={styles.guide__part} aria-labelledby="guide-fix">
        <Heading as="h2" size="h1" id="guide-fix">{t("fixTitle")}</Heading>
        <dl className={styles.guide__fixes}>
          {FIXES.map((key) => (
            <div key={key} className={styles.guide__fix}>
              <dt>{t(`fix.${key}.msg`)}</dt>
              <dd className={styles.guide__muted}>{rich(`fix.${key}.what`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className={styles.guide__footer}>
        <p>{rich("next")}</p>
        <p>{rich("repo")}</p>
        <p className={styles.guide__muted}>{t("sample")}</p>
      </footer>
    </article>
  )
}
