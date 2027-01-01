'use client'

import { useState } from 'react'
import { createTable, type ColumnFiltersState } from '@zvndev/yable-core'
import {
  Table,
  createColumnHelper,
  useServerGroups,
  useSavedViews,
  useTable,
  type ServerGroupPage,
  type ServerGroupRow,
  type ServerGroupFetchArgs,
} from '@zvndev/yable-react'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

function bill(
  id: string,
  customer: string,
  vendor: string,
  ordered: number,
  billed: number,
  reason = '',
) {
  return { id, customer, vendor, ordered, billed, variance: billed - ordered, reason }
}
const invoices = [
  bill('INV-904', 'Quarry Press', 'Mill Paper', 840, 960, 'Rush delivery'),
  bill('INV-905', 'Quarry Press', 'Mill Paper', 540, 540),
  bill('INV-906', 'Quarry Press', 'Cove Bindery', 750, 710, 'Volume credit'),
  bill('INV-907', 'Quarry Press', 'Cove Bindery', 480, 480),
  bill('INV-908', 'Oriole Studio', 'Mill Paper', 630, 690, 'Extra stock'),
  bill('INV-909', 'Oriole Studio', 'Mill Paper', 740, 740),
  bill('INV-910', 'Oriole Studio', 'Bay Logistics', 420, 450, 'Weekend pickup'),
]
type Invoice = (typeof invoices)[number]
type Line = ServerGroupRow<Invoice>
const col = createColumnHelper<Line>()
const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const measures = ['ordered', 'billed', 'variance'] as const
const groupBy = ['customer', 'vendor'] as const

// The simulated server uses the same scope for branch requests and raw invoice exports.
function matching(customer: string, differences: boolean) {
  return invoices.filter(
    (row) => (!customer || row.customer === customer) && (!differences || row.variance !== 0),
  )
}

async function fetchData({
  path,
  columnFilters,
  signal,
}: ServerGroupFetchArgs): Promise<ServerGroupPage<Invoice>> {
  const customer = columnFilters?.find((filter) => filter.id === 'customer')?.value
  const differences = columnFilters?.some(
    (filter) => filter.id === 'variance' && filter.value === 'nonzero',
  )
  const rows = matching(String(customer ?? ''), Boolean(differences)).filter((row) =>
    path.every((key, index) => row[groupBy[index]] === key),
  )
  signal.throwIfAborted()
  const dimension = groupBy[path.length]
  const summarize = (items: Invoice[]) => ({
    ...Object.fromEntries(
      measures.map((key) => [key, items.reduce((sum, row) => sum + row[key], 0)]),
    ),
    count: items.length,
  })
  return {
    items: dimension
      ? Array.from(new Set(rows.map((row) => row[dimension])), (key) => ({
          kind: 'group',
          key,
          label: key,
          summary: summarize(rows.filter((row) => row[dimension] === key)),
        }))
      : rows.map((data) => ({ kind: 'row', id: data.id, data })),
    totals: {
      scope: path.length ? 'group' : 'query',
      values: summarize(rows),
    },
  }
}

function download(data: Invoice[]) {
  const source = createTable({
    data,
    columns: (['id', ...groupBy, ...measures, 'reason'] as const).map((key) => ({
      accessorKey: key,
      header: key,
    })),
  })
  const csv = source.exportData({ format: 'csv', allRows: true })
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'invoices.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Invoices() {
  const [message, setMessage] = useState('')
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const customer = String(columnFilters.find((filter) => filter.id === 'customer')?.value ?? '')
  const differences = columnFilters.some(
    (filter) => filter.id === 'variance' && filter.value === 'nonzero',
  )
  function filterBy(id: string, value: string) {
    setMessage('')
    setColumnFilters([...columnFilters.filter((filter) => filter.id !== id), { id, value }])
  }
  const results = matching(customer, differences)
  const groups = useServerGroups({
    query: {
      groupBy,
      measures: measures.map((columnId) => ({ columnId, aggregate: 'sum' })),
      columnFilters,
    },
    fetchData,
  })
  const table = useTable({
    data: groups.rows,
    getRowId: (row) => row.rowId,
    manualGrouping: true,
    manualPagination: true,
    manualFiltering: true,
    state: { columnFilters },
    onColumnFiltersChange: setColumnFilters,
    enableSorting: false,
    enableKeyboardNavigation: false,
    columns: [
      col.display({
        id: 'customer',
        header: 'Customer / vendor',
        size: 228,
        cell: ({ row: { original: line } }) => {
          if (line.kind === 'row') return <span style={{ paddingLeft: 40 }}>{line.id}</span>
          const { expanded } = groups.branch(line.path)
          return (
            <button
              style={{
                marginLeft: line.path.length === 2 ? 20 : 0,
                minHeight: 36,
                fontWeight: 550,
              }}
              aria-expanded={expanded}
              aria-label={line.path.join(' / ')}
              onClick={() => void groups.toggle(line.path)}
            >
              <span aria-hidden="true">{expanded ? '▾' : '▸'}</span> {line.label}
            </button>
          )
        },
      }),
      ...measures.map((key) =>
        col.display({
          id: key,
          header: { ordered: 'Ordered', billed: 'Billed', variance: 'Variance' }[key],
          align: 'right',
          size: 128,
          cell: ({ row: { original: line } }) => {
            if (line.kind === 'row') return money.format(line.data[key])
            const total = groups.branch(line.path).totals?.values[key] ?? line.summary?.[key]
            return typeof total === 'number' ? <strong>{money.format(total)}</strong> : '—'
          },
        }),
      ),
      col.display({
        id: 'reason',
        header: 'Reason',
        size: 190,
        cell: ({ row: { original: line } }) => {
          if (line.kind === 'row') return line.data.reason || 'Matches order'
          const count = line.summary?.count
          return typeof count === 'number' ? count + (count === 1 ? ' invoice' : ' invoices') : null
        },
      }),
    ],
  })
  const variance = groups.branch().totals?.values.variance
  const { saveView, applyView } = useSavedViews({
    table,
    key: 'yable.gallery.invoices',
    includeFilters: true,
  })
  return (
    <DemoFrame slug="invoices">
      <div className={s.controls}>
        <select
          aria-label="Customer"
          value={customer}
          onChange={(event) => filterBy('customer', event.target.value)}
        >
          <option value="">All customers</option>
          {Array.from(new Set(invoices.map((row) => row.customer)), (name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <button
          className={s.btn}
          aria-pressed={differences}
          onClick={() => filterBy('variance', differences ? 'all' : 'nonzero')}
        >
          Differences only
        </button>
        <button
          className={s.btn}
          onClick={() =>
            setMessage(
              saveView('Invoices')
                ? 'View saved in this browser.'
                : 'Could not save this view. Check browser storage.',
            )
          }
        >
          Save view
        </button>
        <button
          className={s.btn}
          onClick={() =>
            setMessage(applyView('Invoices') ? 'Saved view restored.' : 'Save a view first.')
          }
        >
          Restore view
        </button>
        <button className={s.btn} onClick={() => download(results)}>
          Export {results.length} invoices (CSV)
        </button>
        <span role="status" className={s.statPill}>
          {typeof variance === 'number' ? (
            <>
              Net variance: <b>{money.format(variance)}</b>
            </>
          ) : (
            'Loading totals…'
          )}
        </span>
      </div>
      {message && (
        <div role="status" className={s.controls}>
          {message}
        </div>
      )}
      <Table
        table={table}
        contextMenuItems={false}
        ariaLabel="Invoice reconciliation"
        adaptiveLayout={{
          breakpoint: 700,
          primaryColumnId: 'customer',
          secondaryColumnIds: ['variance', 'reason', 'ordered', 'billed'],
        }}
      />
      <p>
        Expand a subtotal to see its vendors or invoices. The CSV includes all matching invoices,
        even in collapsed groups.
      </p>
    </DemoFrame>
  )
}
