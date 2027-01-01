'use client'

import { useState } from 'react'
import { Table, TableToolbar, createColumnHelper, useTable } from '@zvndev/yable-react'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

interface Order {
  id: string
  customer: string
  value: number
  owner: string
  hold?: string
  approved?: boolean
  failure?: string
}

const orders: Order[] = [
  { id: '4812', customer: 'Pine Street Books', value: 1720, owner: 'Ada' },
  { id: '4813', customer: 'Quarry Press', value: 4250, owner: 'Ben' },
  { id: '4814', customer: 'Daybreak Editions', value: 990, owner: '', hold: 'Payment pending' },
  { id: '4815', customer: 'Oriole Studio', value: 2350, owner: '' },
  { id: '4816', customer: 'Ferry Books', value: 620, owner: 'Lee' },
  { id: '4817', customer: 'North Pier Print', value: 3120, owner: 'Ben', hold: 'Address missing' },
  { id: '4818', customer: 'Canal Editions', value: 780, owner: 'Ada' },
  { id: '4819', customer: 'Harbor House', value: 1850, owner: '' },
  { id: '4820', customer: 'Seabird Press', value: 830, owner: 'Lee' },
  { id: '4821', customer: 'Elm Street Books', value: 1450, owner: 'Ada' },
]

function eligible(order: Order) {
  return Boolean(order.owner && !order.hold && !order.approved)
}

const pageSize = 5
const col = createColumnHelper<Order>()
const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

export default function Orders() {
  const [data, setData] = useState(orders)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All orders')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [report, setReport] = useState('')

  // Simulate a paged endpoint: only the current page is passed to the grid.
  const matches = data.filter((order) => {
    if (filter === 'Ready' && !eligible(order)) return false
    if (filter === 'Blocked' && (eligible(order) || order.approved)) return false
    if (filter === 'Approved' && !order.approved) return false
    return [order.id, order.customer, order.owner].some((value) =>
      value.toLowerCase().includes(query.trim().toLowerCase()),
    )
  })
  const pages = Math.max(1, Math.ceil(matches.length / pageSize))
  const current = Math.min(page, pages - 1)
  const rows = matches.slice(current * pageSize, (current + 1) * pageSize)
  const ready = rows.filter(eligible)
  const pending = data.filter((order) => selected[order.id] && eligible(order))

  function assign(id: string, owner: string) {
    setData(data.map((order) => (order.id === id ? { ...order, owner } : order)))
    if (!owner) setSelected({ ...selected, [id]: false })
    setReport('')
  }

  function approve() {
    const failures: Record<string, boolean> = {}
    setData(
      data.map((order) => {
        if (!selected[order.id] || !eligible(order)) return order
        if (order.id === '4813' && !order.failure) {
          failures[order.id] = true
          return { ...order, failure: 'Payment check timed out' }
        }
        return { ...order, approved: true, failure: undefined }
      }),
    )
    setSelected(failures)
    const failed = Object.keys(failures)
    setReport(
      `${pending.length - failed.length} approved.${failed.length ? ' Order 4813: payment check timed out. Approve again to retry.' : ''}`,
    )
  }

  const table = useTable({
    data: rows,
    getRowId: (row) => row.id,
    enableSorting: false,
    enableKeyboardNavigation: false,
    manualFiltering: true,
    manualPagination: true,
    enableRowSelection: (row) => eligible(row.original),
    state: { globalFilter: query, rowSelection: selected },
    initialState: { columnPinning: { left: ['id'], right: [] } },
    onGlobalFilterChange: (updater) => {
      setQuery(updater)
      setPage(0)
      setSelected({})
    },
    onRowSelectionChange: setSelected,
    columns: [
      col.accessor('id', {
        header: 'Order',
        size: 112,
        cell: ({ row }) => (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              aria-label={`Select order ${row.id}`}
              checked={row.getIsSelected()}
              disabled={!row.getCanSelect()}
              onChange={(event) => row.toggleSelected(event.target.checked)}
            />
            {row.id}
          </label>
        ),
      }),
      col.accessor(
        (order) =>
          order.approved
            ? 'Approved'
            : order.hold || order.failure || (order.owner ? 'Ready' : 'Needs owner'),
        {
          id: 'status',
          header: 'Approval',
          size: 228,
          cell: (ctx) =>
            ctx.row.original.failure ? <strong>{ctx.getValue()}</strong> : ctx.getValue(),
        },
      ),
      col.accessor('owner', {
        header: 'Owner',
        size: 168,
        cell: ({ row }) => (
          <select
            aria-label={`Owner for ${row.id}`}
            value={row.original.owner}
            disabled={row.original.approved}
            className={s.btn}
            onChange={(event) => assign(row.id, event.target.value)}
          >
            <option value="">Unassigned</option>
            {['Ada', 'Ben', 'Lee'].map((owner) => (
              <option key={owner}>{owner}</option>
            ))}
          </select>
        ),
      }),
      col.accessor('customer', { header: 'Customer', size: 210 }),
      col.accessor('value', {
        header: 'Total',
        size: 118,
        align: 'right',
        cell: (ctx) => money.format(ctx.getValue()),
      }),
    ],
  })

  return (
    <DemoFrame slug="orders">
      <TableToolbar table={table} searchPlaceholder="Order, customer or owner">
        <div className={s.controls} style={{ margin: 0 }}>
          <select
            aria-label="Approval status"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value)
              setPage(0)
              setSelected({})
            }}
          >
            {['All orders', 'Ready', 'Blocked', 'Approved'].map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
          <button
            className={s.btn}
            disabled={!ready.length}
            onClick={() =>
              setSelected({
                ...selected,
                ...Object.fromEntries(ready.map((order) => [order.id, true])),
              })
            }
          >
            Select ready on page
          </button>
          <button className={s.btn} disabled={!pending.length} onClick={approve}>
            Approve selected ({pending.length})
          </button>
        </div>
      </TableToolbar>
      <div className={s.controls}>
        <span role="status">{report || 'Changing filters clears selection.'}</span>
        {pending.length > 0 && (
          <>
            <span>Selected across pages: {pending.map((order) => order.id).join(', ')}</span>
            <button className={s.btn} onClick={() => setSelected({})}>
              Clear selection
            </button>
          </>
        )}
      </div>
      <Table
        table={table}
        contextMenuItems={false}
        ariaLabel="Order exceptions"
        adaptiveLayout={{
          breakpoint: 660,
          primaryColumnId: 'id',
          secondaryColumnIds: ['customer', 'status', 'owner', 'value'],
        }}
      />
      <div className={s.controls}>
        <button className={s.btn} disabled={!current} onClick={() => setPage(current - 1)}>
          Previous page
        </button>
        <button
          className={s.btn}
          disabled={current + 1 >= pages}
          onClick={() => setPage(current + 1)}
        >
          Next page
        </button>
        <span className={s.statPill}>
          {matches.length} orders · Page {current + 1} of {pages}
        </span>
      </div>
    </DemoFrame>
  )
}
