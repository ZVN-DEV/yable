'use client'

import { useEffect, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import {
  Table,
  useTable,
  getPivotRowModel,
  generatePivotColumnDefs,
  type CellContext,
  type TableInstance,
} from '@zvndev/yable-react'
import { columns, money, records, type RecordSale } from './records'
import s from './shop.module.css'

const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  reset: 'M4 4v6h6M4.4 9A8 8 0 1 1 5 16',
  pivot:
    'M11 3H4a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-7M9 3v18M3 9h6M3 15h6m0-6h4m1 3 7-8m-6 0h6v6',
  grid: 'M3 4h18v16H3zM3 9h18M3 14.5h18M9 9v11',
  previous: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  undo: 'M4 10h10a6 6 0 0 1 0 12M9 5l-5 5 5 5',
  redo: 'M20 10H10a6 6 0 0 0 0 12M15 5l5 5-5 5',
}
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.9"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

function Pivot({ source, units }: { source: TableInstance<RecordSale>; units: boolean }) {
  const config: Parameters<typeof getPivotRowModel>[2] = {
    rowFields: [{ field: 'genre', label: 'Genre' }],
    columnFields: [{ field: 'format' }],
    valueFields: [{ field: units ? 'sold' : 'revenue', aggregation: 'sum' }],
    showGrandTotal: true,
  }
  const matched = source.getFilteredRowModel().rows.map((row) => row.original)
  const result = getPivotRowModel(source, matched, config)
  type Summary = Record<string, unknown>
  const data = result.rowModel.rows.map((row) => row.original as unknown as Summary)
  const defs = generatePivotColumnDefs<Summary>(config, result.columns).map((def) => {
    const label = def.id === '_pivotLabel'
    return {
      ...def,
      size: label ? 92 : 72,
      enableSorting: false,
      align: label ? ('left' as const) : ('right' as const),
      cell: (ctx: CellContext<Summary, unknown>) => {
        const value = ctx.getValue()
        return label
          ? String(value)
          : value == null
            ? '·'
            : units
              ? String(value)
              : money(Number(value))
      },
    }
  })
  const summary = useTable({ data, columns: defs, enableColumnResizing: false })
  return (
    <div
      className={s.pivot}
      onKeyDownCapture={(event) => {
        if (event.key === 'Tab') event.stopPropagation()
      }}
    >
      <Table
        table={summary}
        ariaLabel={units ? 'Units by genre and format' : 'Revenue by genre and format'}
      />
    </div>
  )
}

function validSale(record: RecordSale) {
  return (
    record.title.trim() &&
    record.artist.trim() &&
    Number.isSafeInteger(record.sold) &&
    record.sold >= 0 &&
    record.sold < 1000000 &&
    Number.isFinite(record.price) &&
    record.price >= 0 &&
    record.price < 1000000
  )
}

function Shop({ reset }: { reset: () => void }) {
  // One undo step per committed edit or pasted range, not per keystroke.
  const [history, setHistory] = useState([records])
  const [index, setIndex] = useState(0)
  const [message, setMessage] = useState('')
  const data = history[index]
  function move(step: number) {
    setIndex((current) => Math.max(0, Math.min(history.length - 1, current + step)))
    setMessage('')
  }
  const [pivot, setPivot] = useState(false)
  const [units, setUnits] = useState(false)
  const table = useTable<RecordSale>({
    data,
    columns,
    getRowId: (r) => r.id,
    enableColumnReorder: true,
    initialState: { pagination: { pageIndex: 0, pageSize: 6 } },
    onEditCommit: (changes) => {
      const updated = data.map((row) => ({ ...row, ...changes[row.id] }))
      if (!updated.every(validSale)) {
        setMessage(
          'Keep the album and artist names. Enter a price or whole number sold from 0 to 999,999.',
        )
        return
      }
      setMessage('')
      const next = [...history.slice(0, index + 1), updated].slice(-50)
      setHistory(next)
      setIndex(next.length - 1)
    },
  })
  const { editing, pagination, globalFilter } = table.getState()

  // Yable stages pasted blocks as pending values.
  // Apply the whole block before calculating revenue or switching views.
  useEffect(() => {
    if (!editing.activeCell && table.hasPendingChanges()) table.commitAllPending()
  }, [editing, table])

  useEffect(() => {
    const compact = window.matchMedia('(max-width: 760px)')
    const arrange = () => {
      table.setColumnSizing(compact.matches ? { title: 181, sold: 78, price: 87 } : {})
      table.setColumnOrder(
        compact.matches
          ? ['title', 'sold', 'price', 'revenue', 'genre', 'format', 'artist', 'week']
          : [],
      )
    }
    arrange()
    compact.addEventListener('change', arrange)
    return () => compact.removeEventListener('change', arrange)
  }, [table])

  function paste(event: ClipboardEvent<HTMLDivElement>) {
    const text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    if (!text) return
    const active = table.getState().editing.activeCell
    const range = table.getCellSelectionRange()
    const focus =
      range &&
      (range.start.columnIndex !== range.end.columnIndex ||
        range.start.rowIndex !== range.end.rowIndex)
        ? {
            rowIndex: Math.min(range.start.rowIndex, range.end.rowIndex),
            columnIndex: Math.min(range.start.columnIndex, range.end.columnIndex),
          }
        : table.getFocusedCell()
    const rowId = active?.rowId ?? (focus && table.getRowModel().rows[focus.rowIndex]?.id)
    const columnId =
      active?.columnId ?? (focus && table.getVisibleLeafColumns()[focus.columnIndex]?.id)
    if (!rowId || !columnId) return
    event.preventDefault()
    if (!table.getColumn(columnId)?.columnDef.editable) {
      setMessage('Paste into Album, Artist, Price or Sold.')
      return
    }
    table.cancelEdit()
    table.pasteFromClipboard(text, rowId, columnId)
  }

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('th')) {
      if (event.key === 'Tab' || !event.altKey) event.stopPropagation()
      return
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === 'z' &&
      !editing.activeCell
    ) {
      event.preventDefault()
      move(event.shiftKey ? 1 : -1)
    }
    if (event.key === 'Escape') table.discardAllPending()
    // Let Tab leave the spreadsheet. Arrow keys navigate its cells.
    if (event.key === 'Tab') event.stopPropagation()
  }

  const count = table.getFilteredRowModel().rows.length
  useEffect(() => {
    if (count > 0 && pagination.pageIndex >= table.getPageCount()) table.lastPage()
  }, [count, pagination.pageIndex, table])
  const start = pagination.pageIndex * pagination.pageSize
  const total = table
    .getFilteredRowModel()
    .rows.reduce((sum, row) => sum + row.original.sold * row.original.price, 0)
  return (
    <section aria-label="Interactive record shop" className={s.shop}>
      <div className={s.toolbar}>
        <h2>
          <span className={s.disc} aria-hidden="true" />
          Record sales
        </h2>
        <span className={s.sample}>Sample data</span>
        <label className={s.search}>
          <Icon name="search" />
          <input
            type="search"
            placeholder="Search records"
            aria-label="Search records"
            value={globalFilter}
            onChange={(e) => {
              table.setGlobalFilter(e.currentTarget.value)
              table.firstPage()
            }}
          />
        </label>
        <div className={s.switch}>
          <button aria-pressed={!pivot} onClick={() => setPivot(false)}>
            <Icon name="grid" />
            Table
          </button>
          <button aria-pressed={pivot} onClick={() => setPivot(true)}>
            <Icon name="pivot" />
            Pivot
          </button>
        </div>
        <button
          title="Reset sample data and layout"
          aria-label="Reset sample data and layout"
          onClick={reset}
          className={s.reset}
        >
          <Icon name="reset" />
        </button>
      </div>
      {count === 0 ? (
        <div className={s.empty}>
          No records found. <button onClick={() => table.setGlobalFilter('')}>Clear search</button>
        </div>
      ) : pivot ? (
        <>
          <div className={s.summary}>
            <select
              aria-label="Summarize by"
              value={units ? 'sold' : 'revenue'}
              onChange={(e) => setUnits(e.target.value === 'sold')}
            >
              <option value="revenue">Revenue</option>
              <option value="sold">Units sold</option>
            </select>{' '}
            by genre and format
          </div>
          <Pivot source={table} units={units} />
        </>
      ) : (
        <div
          onPaste={paste}
          onCopy={(event) => {
            if (event.target instanceof HTMLInputElement) return
            event.preventDefault()
            event.clipboardData.setData('text/plain', table.copyToClipboard())
          }}
          onKeyDownCapture={keys}
        >
          <Table table={table} ariaLabel="Sample record sales" />
        </div>
      )}
      {message && (
        <div className={s.notice} role="status">
          {message}
        </div>
      )}
      <div className={s.bottom}>
        {!pivot && (
          <div className={s.history}>
            <button
              aria-label="Undo edit"
              title="Undo edit"
              disabled={index === 0}
              onClick={() => move(-1)}
            >
              <Icon name="undo" />
            </button>
            <button
              aria-label="Redo edit"
              title="Redo edit"
              disabled={index === history.length - 1}
              onClick={() => move(1)}
            >
              <Icon name="redo" />
            </button>
          </div>
        )}
        <span aria-live="polite">
          Revenue <strong>{money(total)}</strong>
        </span>
        {!pivot && count > 0 && (
          <div className={s.pager}>
            {start + 1}–{Math.min(start + pagination.pageSize, count)} of {count}
            <button
              aria-label="Previous page"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
            >
              <Icon name="previous" />
            </button>
            <button
              aria-label="Next page"
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
            >
              <Icon name="next" />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

export function RecordShop() {
  const [version, setVersion] = useState(0)
  return <Shop key={version} reset={() => setVersion(version + 1)} />
}
