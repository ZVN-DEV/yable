'use client'
import { useNarrow } from '../useNarrow'
import { useState } from 'react'
import { Table, useTable, createColumnHelper, type CellContext } from '@zvndev/yable-react'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

function bill(
  ref: string,
  carrier: string,
  route: string,
  quote: number,
  billed: number,
  reason: string,
) {
  return { ref, carrier, route, quote, billed, variance: billed - quote, reason }
}
const bills = [
  bill('BOL 3316', 'Eastline', 'Newark to Boston', 710, 790, 'Liftgate'),
  bill('BOL 3321', 'Eastline', 'Newark to Boston', 735, 735, ''),
  bill('BOL 3328', 'Eastline', 'Newark to Boston', 680, 680, ''),
  bill('BOL 3335', 'Eastline', 'Queens to Albany', 590, 565, 'Weight credit'),
  bill('BOL 3320', 'Huron Cartage', 'Buffalo to Albany', 865, 865, ''),
  bill('BOL 3322', 'Huron Cartage', 'Buffalo to Albany', 880, 1050, 'Detention, 2 h'),
  bill('BOL 3330', 'Huron Cartage', 'Buffalo to Albany', 905, 905, ''),
  bill('BOL 3337', 'Huron Cartage', 'Queens to Albany', 605, 655, 'Reweigh'),
  bill('BOL 3319', 'Union Freight', 'Newark to Boston', 720, 720, ''),
  bill('BOL 3324', 'Union Freight', 'Queens to Albany', 565, 565, ''),
  bill('BOL 3327', 'Union Freight', 'Hartford to Boston', 495, 445, 'Consolidated'),
  bill('BOL 3331', 'Union Freight', 'Hartford to Boston', 480, 525, 'Inside delivery'),
  bill('BOL 3334', 'Union Freight', 'Hartford to Boston', 540, 540, ''),
]
type Bill = (typeof bills)[number]
const col = createColumnHelper<Bill>()
const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const money = (c: CellContext<Bill, number>) => usd.format(c.getValue())
const cost = {
  align: 'right' as const,
  aggregationFn: 'sum' as const,
  size: 113,
  cell: money,
  aggregatedCell: (c: CellContext<Bill, number>) => <strong>{money(c)}</strong>,
}
const columns = [
  col.accessor('carrier', { header: 'Carrier', size: 200 }),
  col.accessor('route', { header: 'Route', size: 210 }),
  col.accessor('ref', { header: 'Waybill', size: 122 }),
  col.accessor('quote', { header: 'Quoted', ...cost }),
  col.accessor('billed', { header: 'Invoiced', ...cost }),
  col.accessor('variance', { header: 'Variance', ...cost, enableSorting: false }),
  col.accessor('reason', { header: 'Adjustment', size: 156 }),
]
export default function Freight() {
  const narrow = useNarrow()
  const [group, setGroup] = useState('carrier')
  const secondary = group === 'carrier' ? 'route' : 'carrier'
  const [onlyChanges, setOnlyChanges] = useState(false)
  const rows = onlyChanges ? bills.filter((b) => b.variance) : bills
  const table = useTable({
    data: rows,
    columns,
    getRowId: (r) => r.ref,
    state: {
      grouping: [group],
      columnOrder: narrow
        ? [group, 'variance', 'ref', secondary, 'reason', 'quote', 'billed']
        : [group, secondary, 'ref', 'quote', 'billed', 'variance', 'reason'],
      columnSizing: narrow ? { [group]: 174, variance: 90, ref: 88 } : {},
    },
    initialState: {
      expanded: true,
      pagination: { pageIndex: 0, pageSize: 32 },
    },
  })
  return (
    <DemoFrame slug="grouping">
      <div className={s.controls}>
        <label>
          Group by
          <select
            value={group}
            onChange={(e) => {
              const key = e.target.value
              setGroup(key)
              table.setExpanded(true)
            }}
          >
            <option value="carrier">Carrier</option>
            <option value="route">Route</option>
          </select>
        </label>
        <button
          className={s.btn}
          aria-pressed={onlyChanges}
          onClick={() => setOnlyChanges(!onlyChanges)}
        >
          {onlyChanges ? 'Show all bills' : 'Only adjustments'}
        </button>
        <button
          className={s.btn}
          onClick={() => table.setExpanded(table.getState().expanded === true ? {} : true)}
        >
          {table.getState().expanded === true ? 'Collapse all' : 'Expand all'}
        </button>
        <span className={s.statPill}>
          {rows.length} bills ·{' '}
          <b>{usd.format(rows.reduce((n, b) => n + b.variance, 0))} over quote</b>
        </span>
      </div>
      <Table table={table} ariaLabel="Freight bills in US dollars" />
    </DemoFrame>
  )
}
