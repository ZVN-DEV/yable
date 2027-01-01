'use client'

import { useState } from 'react'
import { Table, createColumnHelper, useTable } from '@zvndev/yable-react'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

interface Shipment {
  item: string
  expected: number
  draft: string
  received?: number
  failed?: boolean
}

const cartons: Shipment[] = [
  { item: 'Paper', expected: 24, draft: '22' },
  { item: 'Cover stock', expected: 12, draft: '' },
  { item: 'Envelopes', expected: 8, draft: '' },
  { item: 'Labels', expected: 16, draft: '17', received: 17 },
  { item: 'Mailers', expected: 20, draft: '20', received: 20 },
  { item: 'Tape', expected: 4, draft: '3', received: 3 },
]
const col = createColumnHelper<Shipment>()
const mismatch = (row: Shipment) => row.received !== undefined && row.received !== row.expected

function result({ received, expected }: Shipment) {
  if (received === undefined) return 'Not counted'
  if (received === expected) return 'Matched'
  return `${Math.abs(received - expected)} ${received < expected ? 'short' : 'over'}`
}

export default function Receiving() {
  const [items, setItems] = useState(cartons)
  const [onlyMismatches, setOnlyMismatches] = useState(false)
  const discrepancies = items.filter(mismatch)

  function patch(row: Shipment, change: Partial<Shipment>) {
    setItems((current) =>
      current.map((item) => (item.item === row.item ? { ...item, ...change } : item)),
    )
  }

  function count(row: Shipment) {
    const valid = /^\d{1,4}$/.test(row.draft)
    const invalid = !valid && row.draft !== ''
    const saved = valid && row.received === Number(row.draft)
    const statusId = `count-${row.item.replaceAll(' ', '-')}`
    return (
      <form
        className={s.countForm}
        onSubmit={(event) => {
          event.preventDefault()
          if (!valid || saved) return
          if (row.item === 'Paper' && !row.failed && row.received === undefined) {
            patch(row, { failed: true })
          } else {
            patch(row, { received: Number(row.draft), failed: false })
          }
        }}
      >
        <div className={s.controls} style={{ margin: 0 }}>
          <input
            aria-label={`Cartons received: ${row.item}`}
            aria-invalid={invalid}
            aria-describedby={statusId}
            value={row.draft}
            inputMode="numeric"
            style={{ width: 90, minHeight: 44, fontSize: 16 }}
            onChange={(event) => patch(row, { draft: event.target.value })}
          />
          <button
            className={s.btn}
            style={{ minHeight: 44 }}
            disabled={!valid || saved}
            aria-label={`${row.failed ? 'Retry' : 'Save'} count: ${row.item}`}
          >
            {row.failed ? 'Retry' : saved ? 'Saved' : 'Save'}
          </button>
        </div>
        <span id={statusId} role="status">
          {invalid
            ? 'Enter a whole number from 0 to 9999.'
            : row.failed
              ? 'Connection lost. Retry to save.'
              : saved
                ? `Saved: ${result(row)}`
                : 'Count not saved'}
        </span>
      </form>
    )
  }

  const table = useTable({
    data: onlyMismatches ? discrepancies : items,
    getRowId: (row) => row.item,
    enableSorting: false,
    enableKeyboardNavigation: false,
    columns: [
      col.accessor('item', { header: 'Item', size: 160 }),
      col.accessor('expected', { header: 'Expected cartons', size: 170, align: 'right' }),
      col.display({
        id: 'count',
        header: 'Cartons received',
        size: 330,
        cell: ({ row }) => count(row.original),
      }),
    ],
  })

  return (
    <DemoFrame slug="receiving">
      <div className={s.controls}>
        <button
          className={s.btn}
          aria-pressed={onlyMismatches}
          onClick={() => setOnlyMismatches(!onlyMismatches)}
        >
          Discrepancies only ({discrepancies.length})
        </button>
        <span className={s.statPill}>
          {items.filter((row) => row.received !== undefined).length} of {items.length} counts saved
        </span>
      </div>
      <Table
        table={table}
        ariaLabel="Delivery 804"
        contextMenuItems={false}
        adaptiveLayout={{
          breakpoint: 760,
          primaryColumnId: 'item',
          renderCard: ({ row: { original: row } }) => (
            <div role="gridcell" className={s.delivery}>
              <div>
                <strong>{row.item}</strong> · {row.expected} cartons expected
              </div>
              {count(row)}
            </div>
          ),
        }}
      />
      <p>
        Enter 0 for missing items. The discrepancy list compares saved counts with the delivery
        note.
      </p>
    </DemoFrame>
  )
}
