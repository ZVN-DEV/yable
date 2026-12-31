'use client'

import { useNarrow } from '../useNarrow'
import { useMemo, useState } from 'react'
import { Table, useTable, createColumnHelper } from '@zvndev/yable-react'
import { FormulaEngine } from '@zvndev/yable-core'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

const lines = [
  { item: 'Cover stock, 300 gsm', rate: 0.42, fixed: 0 },
  { item: 'Text stock, 32 pages', rate: 1.65, fixed: 0 },
  { item: 'Four-color offset', rate: 0.76, fixed: 425 },
  { item: 'Matte laminate', rate: 0.23, fixed: 95 },
  { item: 'Saddle stitching', rate: 0.18, fixed: 60 },
  { item: 'Proof and preflight', rate: 0, fixed: 185 },
  { item: 'Packing and delivery', rate: 0.11, fixed: 120 },
]
type Line = (typeof lines)[number] & { copies: number; amount: number }
const col = createColumnHelper<Line>()
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const inputs = {
  size: 155,
  align: 'right' as const,
  editable: true,
  editConfig: { type: 'number' as const },
}
const columns = [
  col.accessor('item', { header: 'Production step', size: 224, enableSorting: false }),
  col.accessor('rate', {
    ...inputs,
    header: 'Per copy',
    enableSorting: false,
    cell: (c) => money.format(c.getValue()),
    cellClassName: (c) => (lines[c.row.index].rate === c.getValue() ? '' : s.changed),
  }),
  col.accessor('fixed', {
    ...inputs,
    header: 'Setup',
    cell: (c) => money.format(c.getValue()),
    cellClassName: (c) => (lines[c.row.index].fixed === c.getValue() ? '' : s.changed),
  }),
  col.accessor('copies', { header: 'Copies', align: 'right', size: 100 }),
  col.accessor('amount', {
    header: 'Cost',
    enableSorting: false,
    size: 140,
    align: 'right',
    cell: (c) => <strong>{money.format(c.getValue())}</strong>,
  }),
]
function Estimate() {
  const narrow = useNarrow()
  const [rates, setRates] = useState(lines)
  const [copies, setCopies] = useState(1000)
  const [error, setError] = useState('')
  const inputs = useMemo(
    () => rates.map((line) => ({ ...line, copies, amount: 0 })),
    [rates, copies],
  )
  const source = useTable({ data: inputs, columns })
  const data = useMemo(() => {
    const engine = new FormulaEngine(source)
    return inputs.map((row, i) => {
      engine.setFormula(String(i), 'amount', `=B${i + 1}*D${i + 1}+C${i + 1}`)
      return { ...row, amount: Number(engine.getComputedValue(String(i), 'amount')) }
    })
  }, [source, inputs])
  const table = useTable({
    data,
    columns,
    state: narrow
      ? {
          columnSizing: { item: 143, rate: 91, amount: 116, fixed: 90 },
          columnOrder: ['item', 'rate', 'amount', 'fixed', 'copies'],
        }
      : {},
    enableSorting: false,
    onEditCommit: (changes) => {
      const updated = rates.map((item, i) => ({ ...item, ...changes[i] }))
      if (updated.some((line) => line.rate < 0 || line.fixed < 0)) {
        setError('Enter $0 or more for each rate and setup fee.')
        return
      }
      setError('')
      setRates(updated)
    },
  })
  const total = data.reduce((n, line) => n + line.amount, 0)
  return (
    <DemoFrame slug="spreadsheet">
      <div className={s.controls}>
        <label>
          Print run{' '}
          <select value={copies} onChange={(e) => setCopies(Number(e.target.value))}>
            {[250, 500, 1000, 2500, 5000, 10000].map((count) => (
              <option value={count} key={count}>
                {count.toLocaleString('en-US')} copies
              </option>
            ))}
          </select>
        </label>
        <button
          className={s.btn}
          onClick={() => {
            setCopies(1000)
            setRates(lines)
            setError('')
          }}
        >
          Reset prices
        </button>
        <span className={s.statPill} aria-live="polite">
          <b>{money.format(total)}</b> total · {money.format(total / copies)} per copy
        </span>
      </div>
      <Table table={table} ariaLabel="Catalog printing estimate in US dollars" />
      <p>
        {error ||
          'Edit a rate under Per copy or a fee under Setup. Each line costs the rate times the number of copies, plus the setup fee.'}
      </p>
    </DemoFrame>
  )
}
export default Estimate
