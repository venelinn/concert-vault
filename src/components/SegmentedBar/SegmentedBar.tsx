import styles from "./SegmentedBar.module.scss"

export type Segment = {
  key: string
  label: string
  value: number
  /** Chart colour slot (1–4). Fixed per entity, so a part keeps its colour when others are absent. */
  tone: 1 | 2 | 3 | 4
  /** Shown in the legend, for example "120 · 30%". */
  display: string
  /** Printed on the block when it is wide enough, for example "30%". */
  share: string
}

type SegmentedBarProps = {
  segments: Segment[]
  /** Accessible summary of the whole split. */
  label: string
}

/** Share (0–100) below which the figure isn't printed on the block. */
const MIN_PRINTED_SHARE = 9

// Tall segmented bar (dataviz → part-to-whole at a glance): one block per part, its share printed on it
// where it fits, a 2px surface gap between blocks (the stroke) and a legend that names the parts.
// SVG geometry uses attributes, not inline styles; colours come from tokens via classes.
export function SegmentedBar({ segments, label }: SegmentedBarProps) {
  const total = segments.reduce((sum, s) => sum + s.value, 0)
  if (total === 0) return null
  const widths = segments.map((s) => (s.value / total) * 100)
  const blocks = segments.map((s, i) => ({ ...s, width: widths[i], x: widths.slice(0, i).reduce((sum, w) => sum + w, 0) }))
  return (
    <figure className={styles.split}>
      <svg className={styles.split__bar} role="img" aria-label={label}>
        {blocks.map((b) => (
          <g key={b.key} className={styles[`split__block--${b.tone}`]}>
            <rect className={styles.split__rect} x={`${b.x}%`} width={`${b.width}%`} height="100%" rx="4">
              <title>{`${b.label}: ${b.display}`}</title>
            </rect>
            {b.width >= MIN_PRINTED_SHARE && (
              <text className={styles.split__share} x={`${b.x + b.width / 2}%`} y="50%" dominantBaseline="central" textAnchor="middle" aria-hidden="true">
                {b.share}
              </text>
            )}
          </g>
        ))}
      </svg>
      <ul className={styles.split__legend}>
        {segments.map((s) => (
          <li key={s.key} className={styles.split__item}>
            <span className={`${styles.split__swatch} ${styles[`split__block--${s.tone}`]}`} aria-hidden="true" />
            <span className={styles.split__name}>{s.label}</span>
            <span className={styles.split__figure}>{s.display}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
