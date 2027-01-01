'use client'

import { useRef, useState } from 'react'
import { parseClipboardText } from '@zvndev/yable-core'
import { Table, createColumnHelper, useTable } from '@zvndev/yable-react'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

const initial = [
  { item: 'Paper', actual: 4800, February: 5200, March: 6100, budget: 15000 },
  { item: 'Printing', actual: 3200, February: 3700, March: 4100, budget: 12000 },
  { item: 'Binding', actual: 1650, February: 1800, March: 2000, budget: 5400 },
  { item: 'Packing', actual: 780, February: 850, March: 920, budget: 2700 },
  { item: 'Delivery', actual: 1190, February: 1250, March: 1370, budget: 3900 },
]
type Line = (typeof initial)[number]
const months = ['February', 'March'] as const
type Month = (typeof months)[number]
const col = createColumnHelper<Line>()
const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const forecast = (row: Line) => row.actual + row.February + row.March
const variance = (row: Line) => forecast(row) - row.budget

function changes(before: Line[], after: Line[]) {
  return after.flatMap((row, i) =>
    months.flatMap((month) =>
      before[i][month] === row[month]
        ? []
        : [
            `${row.item}, ${month}: ${money.format(before[i][month])} → ${money.format(row[month])}`,
          ],
    ),
  )
}

export default function Budget() {
  const [saved, setSaved] = useState(initial)
  const [history, setHistory] = useState([initial])
  const [message, setMessage] = useState('')
  const [paste, setPaste] = useState<Line[] | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const data = history[history.length - 1]
  const review = paste ? changes(data, paste) : changes(saved, data)

  function update(index: number, month: Month, text: string, preview: boolean) {
    const cells = parseClipboardText(text.replace(/\r\n?/g, '\n'), {
      delimiter: '\t',
      rowDelimiter: '\n',
    })
    const start = months.indexOf(month)
    if (
      !cells.length ||
      cells.some((row) => row.length !== cells[0].length) ||
      index + cells.length > data.length ||
      start + cells[0].length > months.length
    ) {
      setMessage('Choose a rectangular range that fits within February and March.')
      return
    }
    const next = data.map((row) => ({ ...row }))
    for (const [y, row] of cells.entries()) {
      for (const [x, value] of row.entries()) {
        if (!/^\d{1,7}$/.test(value.trim())) {
          setMessage(
            `${next[index + y].item}, ${months[start + x]}: enter whole dollars from 0 to 9999999 without commas.`,
          )
          return
        }
        next[index + y][months[start + x]] = Number(value)
      }
    }
    setMessage('')
    if (!changes(data, next).length) return
    if (preview) {
      setPaste(next)
      dialog.current?.showModal()
    } else {
      setHistory([...history, next])
    }
  }

  const table = useTable({
    data,
    getRowId: (row) => row.item,
    enableSorting: false,
    enableKeyboardNavigation: false,
    initialState: { columnPinning: { left: ['item'], right: [] } },
    columns: [
      col.accessor('item', { header: 'Cost', size: 105 }),
      ...months.map((month) =>
        col.accessor(month, {
          header: month,
          size: 124,
          align: 'right',
          cellClassName: (ctx) => (saved[ctx.row.index][month] === ctx.getValue() ? '' : s.changed),
          cell: ({ row, getValue }) => (
            <input
              key={getValue()}
              inputMode="numeric"
              aria-label={`${row.id} ${month}`}
              defaultValue={getValue()}
              className={s.btn}
              style={{
                width: '100%',
                textAlign: 'right',
                paddingInline: 6,
                fontVariantNumeric: 'tabular-nums',
              }}
              onFocus={(event) => event.currentTarget.select()}
              onPaste={(event) => {
                event.preventDefault()
                event.currentTarget.value = String(getValue())
                update(row.index, month, event.clipboardData.getData('text/plain'), true)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') event.currentTarget.value = String(getValue())
                if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
              }}
              onBlur={(event) => {
                const value = event.currentTarget.value
                if (value === String(getValue())) return
                event.currentTarget.value = String(getValue())
                update(row.index, month, value, false)
              }}
            />
          ),
        }),
      ),
      col.accessor('actual', {
        header: 'Jan actual',
        size: 130,
        align: 'right',
        cell: (ctx) => money.format(ctx.getValue()),
      }),
      col.accessor('budget', {
        header: 'Q1 budget',
        size: 136,
        align: 'right',
        cell: (ctx) => money.format(ctx.getValue()),
      }),
      col.accessor(forecast, {
        id: 'forecast',
        header: 'Q1 forecast',
        size: 140,
        align: 'right',
        cell: (ctx) => money.format(ctx.getValue()),
      }),
      col.accessor(variance, {
        id: 'variance',
        header: 'Variance',
        size: 134,
        align: 'right',
        cell: (ctx) => <strong>{money.format(ctx.getValue())}</strong>,
      }),
    ],
  })

  const total = data.reduce((sum, row) => sum + forecast(row), 0)
  const difference = data.reduce((sum, row) => sum + variance(row), 0)
  return (
    <DemoFrame slug="budget">
      <div className={s.controls}>
        <button
          className={s.btn}
          disabled={history.length === 1}
          onClick={() => {
            setHistory(history.slice(0, -1))
            setMessage('Last edit undone.')
          }}
        >
          Undo
        </button>
        <button
          className={s.btn}
          disabled={!review.length}
          onClick={() => dialog.current?.showModal()}
        >
          Review changes ({review.length})
        </button>
        <span className={s.statPill}>
          <b>{money.format(total)}</b> forecast ·{' '}
          {difference === 0
            ? 'On budget'
            : `${money.format(Math.abs(difference))} ${difference > 0 ? 'over' : 'under'} budget`}
        </span>
      </div>
      <Table table={table} contextMenuItems={false} ariaLabel="Quarterly operating expenses" />
      <p role="status">
        {message ||
          'Tab to the next month. Press Escape to cancel an edit. Saves last until you reload.'}
      </p>
      <dialog
        ref={dialog}
        aria-labelledby="review-title"
        onClose={() => setPaste(null)}
        style={{ margin: 'auto', padding: 24, maxWidth: '92vw', lineHeight: 1.7 }}
      >
        <strong id="review-title">{paste ? 'Preview paste' : 'Review forecast changes'}</strong>
        <ul>
          {review.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
        <div className={s.controls} style={{ margin: '16px 0 0' }}>
          <button className={s.btn} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button
            className={s.btn}
            onClick={() => {
              if (paste) {
                setHistory([...history, paste])
                setMessage('Paste applied. Undo reverses the whole range.')
              } else {
                setSaved(data)
                setHistory([data])
                setMessage('Forecast saved for this session.')
              }
              dialog.current?.close()
            }}
          >
            {paste ? 'Apply paste' : 'Save forecast'}
          </button>
        </div>
      </dialog>
    </DemoFrame>
  )
}
