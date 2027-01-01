'use client'

import { useState } from 'react'
import { Table, createColumnHelper, useTable } from '@zvndev/yable-react'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

const results = ['Applied', 'Rejected'] as const
type Result = (typeof results)[number]
interface Entry {
  time: string
  order: string
  actor: string
  field: string
  before: string
  requested: string
  result: Result
}

const events: Entry[] = [
  {
    time: '2026-12-31 13:42',
    order: '4815',
    actor: 'Lee',
    field: 'Owner',
    before: 'Unassigned',
    requested: 'Lee',
    result: 'Applied',
  },
  {
    time: '2026-12-31 00:03',
    order: '4813',
    actor: 'Ben',
    field: 'Status',
    before: 'Held',
    requested: 'Approved',
    result: 'Applied',
  },
  {
    time: '2026-12-30 23:59',
    order: '4813',
    actor: 'Ben',
    field: 'Status',
    before: 'Held',
    requested: 'Approved',
    result: 'Rejected',
  },
  {
    time: '2026-12-30 23:51',
    order: '4812',
    actor: 'Ada',
    field: 'Status',
    before: 'Held',
    requested: 'Approved',
    result: 'Applied',
  },
  {
    time: '2026-12-30 14:10',
    order: '4813',
    actor: 'Lee',
    field: 'Owner',
    before: 'Lee',
    requested: 'Ben',
    result: 'Applied',
  },
  {
    time: '2026-12-29 11:24',
    order: '4814',
    actor: 'Ada',
    field: 'Status',
    before: 'Held',
    requested: 'Approved',
    result: 'Rejected',
  },
]

const col = createColumnHelper<Entry>()
const columns = [
  col.accessor('time', { header: 'Time (UTC)', size: 190 }),
  col.accessor('order', { header: 'Order', size: 110 }),
  col.accessor('actor', { header: 'Actor', size: 100 }),
  col.accessor('field', { header: 'Field', size: 110 }),
  col.accessor('before', { header: 'Before', size: 140 }),
  col.accessor('requested', { header: 'Requested', size: 145 }),
  col.accessor('result', { header: 'Result', size: 126 }),
]

export default function AuditLog() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState<Result | ''>('')
  const [actor, setActor] = useState(true)
  const invalid = Boolean(from && to && from > to)
  const data = events.filter((event) => {
    const day = event.time.slice(0, 10)
    return (!from || day >= from) && (!to || day <= to) && (!status || event.result === status)
  })
  const table = useTable({
    data,
    columns,
    getRowId: (row) => row.time,
    state: { columnVisibility: { actor } },
    enableCellEditing: false,
    enableRowSelection: false,
    enableFillHandle: false,
    enableClipboard: false,
  })

  function download() {
    const csv = table.exportData({
      format: 'csv',
      allRows: true,
      columns: table.getVisibleLeafColumns().map((column) => column.id),
    })
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'order-changes.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <DemoFrame slug="audit-log">
      <div className={s.controls}>
        <label>
          From <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          Through <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <select
          aria-label="Result"
          value={status}
          onChange={(event) =>
            setStatus(results.find((result) => result === event.target.value) ?? '')
          }
        >
          <option value="">All results</option>
          {results.map((result) => (
            <option key={result}>{result}</option>
          ))}
        </select>
        <button className={s.btn} aria-pressed={actor} onClick={() => setActor(!actor)}>
          Show actor
        </button>
        <button className={s.btn} disabled={!data.length} onClick={download}>
          Export CSV ({data.length} {data.length === 1 ? 'row' : 'rows'})
        </button>
      </div>
      {invalid && <div role="alert">The end date must be on or after the start date.</div>}
      <Table
        table={table}
        contextMenuItems={false}
        ariaLabel="Order audit log"
        adaptiveLayout={{
          breakpoint: 720,
          primaryColumnId: 'time',
          secondaryColumnIds: ['order', 'result', 'field', 'before', 'requested', 'actor'],
        }}
      />
      <p>
        Both dates include the full day in UTC. Rejected requests leave the previous value
        unchanged. The CSV includes only visible columns.
      </p>
    </DemoFrame>
  )
}
