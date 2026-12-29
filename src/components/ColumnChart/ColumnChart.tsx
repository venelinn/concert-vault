import styles from "./ColumnChart.module.scss"

export type Column = {
  key: string
  label: string
  value: number
  /** Formatted value printed above the column and announced, for example "42 concerts". */
  display: string
  /** Short figure printed above the column, for example "42". */
  short: string
}

type ColumnChartProps = {
  columns: Column[]
  /** Accessible name of the chart. */
  label: string
  /** "vertical" turns the labels under the columns to read bottom-to-top (long labels, many columns). */
  labels?: "horizontal" | "vertical"
}

/** Headroom above the tallest column for its figure, as a share of the plot height. */
const HEADROOM = 14

// Single-series column chart for counts over time (dataviz → time runs left to right, one hue, thin
// recessive baseline, 4px rounded data-ends anchored to a square baseline). Pure SVG, no client JS:
// geometry is set with SVG attributes (percentages), colours with token classes. A hidden list carries
// the same figures for screen readers; mouse users get a native tooltip per column.
export function ColumnChart({ columns, label, labels = "horizontal" }: ColumnChartProps) {
  if (columns.length === 0) return null
  const max = Math.max(1, ...columns.map((c) => c.value))
  const slot = 100 / columns.length
  const width = slot * 0.62
  return (
    <figure className={styles.chart} aria-label={label} data-labels={labels}>
      <svg className={styles.chart__plot} aria-hidden="true">
        {columns.map((c, i) => {
          const height = (c.value / max) * (100 - HEADROOM)
          const x = i * slot + (slot - width) / 2
          const y = 100 - height
          return (
            <g key={c.key} className={styles.chart__group}>
              <rect className={styles.chart__column} x={`${x}%`} y={`${y}%`} width={`${width}%`} height={`${height}%`} rx="4">
                <title>{`${c.label}: ${c.display}`}</title>
              </rect>
              {/* Squares off the baseline end, so only the data-end is rounded. */}
              {c.value > 0 && <rect className={styles.chart__column} x={`${x}%`} y="100%" width={`${width}%`} height="4" transform="translate(0 -4)" />}
              <text className={styles.chart__value} x={`${x + width / 2}%`} y={`${y}%`} dy="-6" textAnchor="middle">
                {c.short}
              </text>
            </g>
          )
        })}
        <line className={styles.chart__baseline} x1="0" x2="100%" y1="100%" y2="100%" />
      </svg>
      <ol className={styles.chart__labels} aria-hidden="true">
        {columns.map((c) => (
          <li key={c.key} className={styles.chart__label}>
            {c.label}
          </li>
        ))}
      </ol>
      <ul className={styles.chart__a11y}>
        {columns.map((c) => (
          <li key={c.key}>{`${c.label}: ${c.display}`}</li>
        ))}
      </ul>
    </figure>
  )
}
