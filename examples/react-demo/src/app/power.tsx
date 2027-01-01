import { createColumnHelper, type HeaderContext } from '@zvndev/yable-react'
import { electricity } from './electricity'
import s from './power.module.css'

export type Economy = Record<Source, number | null> & {
  iso: string
  country: string
  continent: string
  history: (number | null)[]
  previousSolar: number
  fossil: number
}
export const sources = ['fossil', 'nuclear', 'hydro', 'wind', 'solar', 'other'] as const
export type Source = (typeof sources)[number]
export const labels = {
  fossil: 'Fossil',
  nuclear: 'Nuclear',
  hydro: 'Hydro',
  wind: 'Wind',
  solar: 'Solar',
  other: 'Other',
}
export const original = new Map(electricity.map((row) => [row.iso, row]))
export const sum = (row: Economy) => sources.reduce((total, id) => total + (row[id] ?? 0), 0)
const number = new Intl.NumberFormat('en-US')
export const fmt = (n: number | null) => (n === null ? '..' : number.format(n))
export const share = (row: Economy) => (sum(row) ? 100 * (1 - row.fossil / sum(row)) : null)
function Trend({ row }: { row: Economy }) {
  const totals = [...row.history, sum(row)]
  const max = Math.max(1, ...totals.map((n) => n ?? 0))
  return (
    <svg
      width="108"
      height="28"
      viewBox="0 0 108 28"
      className={s.trend}
      role="img"
      aria-label={'Annual generation, 2000 to 2024 in GWh: ' + totals.map(fmt).join('; ')}
    >
      {totals.map((n, i) =>
        n === null ? null : (
          <rect
            key={i}
            x={i * 4.35}
            y={27 - (25 * n) / max}
            width="3.1"
            height={(25 * n) / max}
            fill="currentColor"
          />
        ),
      )}
    </svg>
  )
}
export function Share({ value }: { value: number | null }) {
  if (value === null) return 'n/a'
  return (
    <span className={s.share}>
      <span>
        <i style={{ width: value + '%' }} />
      </span>
      {value.toFixed(1)}%
    </span>
  )
}
function heading(label: string) {
  return function ColumnTitle<Value>({ column, table }: HeaderContext<Economy, Value>) {
    return (
      <button
        type="button"
        className={s.heading}
        title="Press Enter to sort. Use Alt + Left or Right to move this column."
        aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
        onKeyDown={(event) => {
          if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
          event.preventDefault()
          const order = table.getVisibleLeafColumns().map((item) => item.id)
          const index = order.indexOf(column.id)
          const next = index + (event.key === 'ArrowLeft' ? -1 : 1)
          if (next < 0 || next >= order.length) return
          order.splice(index, 1)
          order.splice(next, 0, column.id)
          table.setColumnOrder(order)
        }}
      >
        {label}
      </button>
    )
  }
}

const col = createColumnHelper<Economy>()
const right = { align: 'right' as const, editable: false }
export const columns = [
  col.accessor('country', {
    header: heading('Country'),
    size: 184,
    editable: false,
    cell: ({ row }) => (
      <span className={s.country} title={row.original.country}>
        <small>{row.original.iso}</small>
        {row.original.country}
      </span>
    ),
  }),
  col.accessor(sum, {
    ...right,
    id: 'total',
    header: heading('Total'),
    size: 118,
    cell: (c) => <strong>{fmt(c.getValue())}</strong>,
    cellClassName: (c) => (c.getValue() !== sum(original.get(c.row.id)!) ? s.edited : ''),
  }),
  col.accessor('history', {
    header: '2000–2024',
    size: 134,
    enableSorting: false,
    enableGlobalFilter: false,
    editable: false,
    cell: (c) => <Trend row={c.row.original} />,
  }),
  ...sources.map((source) =>
    col.accessor<(row: Economy) => number | null, number | null>((row) => row[source], {
      id: source,
      header: heading(labels[source]),
      size: source === 'fossil' ? 111 : 99,
      align: 'right',
      editable: true,
      editConfig: { type: 'number', parse: (text) => Number(String(text).replaceAll(',', '')) },
      cell: (c) => fmt(c.getValue()),
      cellClassName: (c) => (original.get(c.row.id)?.[source] !== c.getValue() ? s.edited : ''),
    }),
  ),
  col.accessor(share, {
    ...right,
    id: 'share',
    header: heading('Non-fossil'),
    size: 151,
    cell: (c) => <Share value={c.getValue()} />,
  }),
]
