import { createColumnHelper, type HeaderContext } from '@zvndev/yable-react'
import s from './shop.module.css'

function album(
  title: string,
  artist: string,
  genre: string,
  format: string,
  price: number,
  sold: number,
  week: number[],
) {
  return { id: title, title, artist, genre, format, price, sold, week }
}

export const records = [
  album('After Hours', 'Luna Park', 'Electronic', 'Vinyl', 32, 148, [3, 9, 6, 10, 7, 12, 15]),
  album('Peach Season', 'The Sundials', 'Indie', 'CD', 16, 96, [12, 13, 8, 11, 5, 7, 3]),
  album('Blue in Bloom', 'Ezra Lane', 'Jazz', 'Vinyl', 28, 213, [5, 3, 11, 8, 14, 11, 16]),
  album('Soft Focus', 'Mila Rae', 'Soul', 'Cassette', 12, 84, [4, 7, 5, 13, 12, 17, 15]),
  album('High Desert', 'Dust Radio', 'Rock', 'Vinyl', 26, 127, [15, 10, 11, 6, 8, 3, 6]),
  album('Night Swim', 'Nori Ito', 'Electronic', 'CD', 18, 169, [3, 6, 5, 3, 9, 8, 14]),
  album('Slow Motion', 'Vera Grey', 'Soul', 'Vinyl', 34, 236, [7, 11, 4, 6, 11, 10, 15]),
  album('Cut Flowers', 'Lemon Hill', 'Indie', 'Cassette', 14, 65, [12, 6, 8, 10, 6, 8, 4]),
  album('Little Fires', 'Side Street', 'Rock', 'CD', 15, 188, [4, 3, 6, 9, 7, 14, 12]),
  album('On the Corner', 'Willow Trio', 'Jazz', 'Cassette', 11, 51, [6, 3, 9, 5, 4, 6, 3]),
  album('Sunroom', 'Cadence', 'Soul', 'CD', 17, 109, [9, 10, 8, 7, 5, 9, 4]),
  album('Northbound', 'Day Job', 'Indie', 'Vinyl', 29, 177, [3, 4, 6, 3, 7, 11, 14]),
  album('Low Tide', 'Film Club', 'Electronic', 'Cassette', 12, 110, [6, 7, 5, 14, 11, 8, 10]),
  album('In Transit', 'Luna Park', 'Electronic', 'Vinyl', 30, 94, [7, 12, 10, 7, 11, 4, 3]),
  album('Quiet Hours', 'Ezra Lane', 'Jazz', 'CD', 16, 133, [4, 7, 9, 7, 14, 11, 15]),
  album('Stone Fruit', 'Mila Rae', 'Soul', 'Vinyl', 28, 165, [5, 3, 6, 5, 11, 15, 13]),
  album('Chasing Light', 'Dust Radio', 'Rock', 'Cassette', 13, 83, [9, 12, 8, 6, 3, 6, 4]),
  album('Big Sky', 'Lemon Hill', 'Indie', 'CD', 15, 158, [2, 4, 8, 4, 7, 13, 11]),
].map((record, index) => ({ ...record, cover: index }))

export type RecordSale = (typeof records)[number]

const covers = [
  <g key="moon">
    <rect width="48" height="48" fill="#231d44" />
    <circle cx="28" cy="20" r="15" fill="#fa717d" />
    <path d="M0 32 20 18 37 33 48 26V48H0" fill="#8961fc" />
    <path d="M0 44 28 27 48 38V48H0" fill="#110e26" />
  </g>,
  <g key="flower">
    <rect width="48" height="48" fill="#ff9360" />
    {Array.from({ length: 9 }, (_, i) => (
      <ellipse
        key={i}
        cx="24"
        cy="13"
        rx="6"
        ry="11"
        fill="#ffeed0"
        transform={`rotate(${i * 40} 24 24)`}
      />
    ))}
    <circle cx="24" cy="24" r="8" fill="#381f17" />
  </g>,
  <g key="blue">
    <rect width="48" height="48" fill="#153db5" />
    {Array.from({ length: 6 }, (_, i) => (
      <ellipse
        key={i}
        cx="24"
        cy="24"
        rx={5 + i * 2.6}
        ry="24"
        fill="none"
        stroke="#b3f8ff"
        strokeWidth="1.8"
        transform={`rotate(${i * 15} 24 24)`}
      />
    ))}
  </g>,
  <g key="pink">
    <rect width="48" height="48" fill="#ffb9dc" />
    {[0, 1, 2, 3].map((i) => (
      <path
        key={i}
        d="M24 24Q3 24 4 4Q24 3 24 24"
        transform={`rotate(${90 * i} 24 24)`}
        fill="#e92f63"
      />
    ))}
    <circle cx="24" cy="24" r="6" fill="#ffdc55" />
  </g>,
  <g key="rock">
    <rect width="48" height="48" fill="#ffcb45" />
    <circle cx="23" cy="20" r="15" fill="#ff562b" />
    <path d="m0 35 10-12 6 6 17-15 15 18v16H0" fill="#272724" />
    <path d="m0 43 23-11 10 5 15-8v19H0" fill="#bf582e" />
  </g>,
  <g key="green">
    <rect width="48" height="48" fill="#023c3a" />
    {Array.from({ length: 7 }, (_, i) => (
      <path
        key={i}
        d="M-4 26C16 24 20 6 52 5"
        transform={`translate(0 ${i * 5})`}
        stroke="#60eacf"
        strokeWidth="2"
        fill="none"
      />
    ))}
  </g>,
]

export function Sleeve({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={s.cover}
      style={{ filter: `hue-rotate(${Math.floor(index / 6) * 85}deg)` }}
    >
      {covers[index % covers.length]}
    </svg>
  )
}

function Week({ values }: { values: number[] }) {
  const points = values.map((n, i) => `${2 + i * 15},${32 - n * 1.7}`).join(' ')
  return (
    <svg
      viewBox="0 0 94 34"
      width="94"
      height="34"
      role="img"
      aria-label={'Previous week, units per day: ' + values.join(', ')}
      style={{ color: values[6] > values[0] ? '#078666' : '#d44b59' }}
    >
      <polygon points={'2,34 ' + points + ' 92,34'} fill="currentColor" opacity=".09" />
      <polyline
        points={points}
        stroke="currentColor"
        fill="none"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})
export const money = (value: number) => usd.format(value)
function heading(label: string) {
  return function ColumnTitle<Value>({ column, table }: HeaderContext<RecordSale, Value>) {
    return (
      <button
        type="button"
        className={s.heading}
        title="Sort with Enter or move with Alt + left or right"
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

const col = createColumnHelper<RecordSale>()
const text = { editable: true, editConfig: { type: 'text' as const } }
const numeric = { editable: true, align: 'right' as const, editConfig: { type: 'number' as const } }
export const columns = [
  col.accessor('title', {
    ...text,
    header: heading('Album'),
    size: 214,
    cell: (c) => (
      <span className={s.album}>
        <Sleeve index={c.row.original.cover} />
        <span>
          {c.getValue()}
          <small>{c.row.original.artist}</small>
        </span>
      </span>
    ),
  }),
  col.accessor('artist', { ...text, header: heading('Artist'), size: 146 }),
  col.accessor('genre', {
    editable: false,
    header: heading('Genre'),
    size: 129,
    cell: (c) => (
      <span className={s.genre} data-genre={c.getValue()}>
        {c.getValue()}
      </span>
    ),
  }),
  col.accessor('format', { editable: false, header: heading('Format'), size: 116 }),
  col.accessor('price', {
    ...numeric,
    header: heading('Price'),
    size: 99,
    cell: (c) => money(c.getValue()),
  }),
  col.accessor('sold', { ...numeric, header: heading('Sold'), size: 98 }),
  col.accessor((r) => r.price * r.sold, {
    id: 'revenue',
    header: heading('Revenue'),
    editable: false,
    size: 127,
    align: 'right',
    cell: (c) => <strong>{money(c.getValue())}</strong>,
  }),
  col.accessor('week', {
    header: 'Last week',
    size: 134,
    editable: false,
    enableSorting: false,
    enableGlobalFilter: false,
    cell: (c) => <Week values={c.getValue()} />,
  }),
]
