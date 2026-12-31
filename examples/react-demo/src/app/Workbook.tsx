'use client'

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react'
import { Table, useTable, getPivotRowModel, type TableInstance } from '@zvndev/yable-react'
import { useNarrow } from './gallery/useNarrow'
import { electricity } from './electricity'
import { columns, fmt, sources, sum, original, type Economy } from './power'
import s from './power.module.css'

const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  reset: 'M4 4v6h6M4.4 9A8 8 0 1 1 5 16',
  pivot:
    'M11 3H4a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-7M9 3v18M3 9h6M3 15h6m0-6h4m1 3 7-8m-6 0h6v6',
  sort: 'M8 20V4M4 8l4-4 4 4M16 4v16m-4-4 4 4 4-4',
  move: 'M4 5v14M21 12H8m6-6-6 6 6 6',
  paste: 'M8 5H4v16h16V5h-4M9 3h6v5H9zM8 12h8m-8 4h6',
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

// Use the same columns for the two views. Only source observations go into the pivot.
function Regions({ source }: { source: TableInstance<Economy> }) {
  const narrow = useNarrow()
  const matches = source.getFilteredRowModel().rows.map((r) => r.original)
  const result = getPivotRowModel(source, matches, {
    rowFields: [{ field: 'continent' }],
    columnFields: [],
    valueFields: sources.map((field) => ({ field, aggregation: 'sum' })),
    showGrandTotal: true,
  })
  const summaries = result.rowModel.rows.map((row) => {
    const values = row.original as unknown as Record<string, number>
    const country = String(values._pivotLabel)
    const areas =
      country === 'Grand Total' ? matches : matches.filter((r) => r.continent === country)
    const history = Array.from({ length: 24 }, (_, i) =>
      areas.reduce((sum, r) => sum + (r.history[i] ?? 0), 0),
    )
    return {
      ...areas[0],
      iso: country,
      country,
      history,
      ...Object.fromEntries(sources.map((id) => [id, values['pivot_val_' + id]])),
    }
  })
  const table = useTable<Economy>({
    data: summaries,
    state: narrow
      ? {
          columnSizing: { country: 135, total: 105, history: 108 },
          columnOrder: [
            'country',
            'total',
            'solar',
            'wind',
            'fossil',
            'nuclear',
            'hydro',
            'other',
            'share',
            'history',
          ],
        }
      : {},
    getRowId: (row) => row.iso,
    columns: columns.map((column, i) => ({
      ...column,
      header:
        i === 0
          ? 'Continent'
          : column.id === 'history'
            ? '2000–24'
            : String(column.id === 'share' ? 'Non-fossil' : column.id).replace(/^./, (c) =>
                c.toUpperCase(),
              ),
      ...(i === 0
        ? { cell: ({ row }: { row: { original: Economy } }) => row.original.country }
        : {}),
      editable: false,
      enableSorting: false,
      cellClassName: undefined,
    })),
    enableColumnResizing: false,
  })
  return <Table table={table} ariaLabel="2024 generation by continent in GWh" />
}

// The same cell follows its data through a sort, column move or page change.
function useGridMotion(signature: string) {
  const root = useRef<HTMLDivElement>(null)
  const previous = useRef(new Map<string, { x: number; y: number }>())
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number }>()
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    root.current?.querySelectorAll<HTMLElement>('tbody td').forEach((cell) => {
      const id = cell.closest('tr')?.dataset.rowId + ':' + cell.dataset.columnId
      const rect = { x: cell.offsetLeft, y: cell.offsetTop }
      next.set(id, rect)
      if (!previous.current.size || reduce) return
      const from = previous.current.get(id)
      const dx = from ? from.x - rect.x : 0
      const dy = from ? from.y - rect.y : 10
      if (!dx && !dy) return
      // A crossing column must cover, not blend with, the figures below it.
      const crossing = Math.abs(dx) > cell.offsetWidth * 1.5
      const surface = {
        backgroundColor: crossing ? '#e9f2ff' : '#fff',
        zIndex: crossing ? 3 : 1,
        opacity: 1,
      }
      cell.animate(
        [
          { ...surface, transform: `translate(${dx}px,${dy}px)`, opacity: from ? 1 : 0 },
          { ...surface, transform: 'translate(0,0)' },
        ],
        { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' },
      )
    })
    previous.current = next
  }, [signature])
  return root
}

function Workbook({ reset }: { reset: () => void }) {
  // One undo step per committed edit or pasted range, not per keystroke.
  const [history, setHistory] = useState<Economy[][]>([electricity])
  const [index, setIndex] = useState(0)
  const [message, setMessage] = useState('')
  const data = history[index]
  function move(step: number) {
    setIndex((current) => Math.max(0, Math.min(history.length - 1, current + step)))
    setMessage('')
  }
  const [pivot, setPivot] = useState(false)
  const [action, setAction] = useState('')
  const table = useTable<Economy>({
    data,
    columns,
    getRowId: (r) => r.iso,
    enableColumnReorder: true,
    initialState: { pagination: { pageIndex: 0, pageSize: 8 } },
    onEditCommit: (changes) => {
      const updated = data.map((row) => ({ ...row, ...changes[row.iso] }))
      if (
        !updated.every((row) =>
          sources.every(
            (key) =>
              row[key] === null ||
              (Number.isSafeInteger(row[key]) && row[key]! >= 0 && row[key]! < 100000000),
          ),
        )
      ) {
        setMessage('Enter whole gigawatt-hours between 0 and 99,999,999.')
        return
      }
      setMessage('')
      setAction('paste')
      if (updated.every((row, i) => sources.every((k) => row[k] === data[i][k]))) return
      const next = [...history.slice(0, index + 1), updated].slice(-50)
      setHistory(next)
      setIndex(next.length - 1)
    },
  })
  const { editing, pagination, globalFilter } = table.getState()

  // Yable stages pasted blocks as pending values.
  // Apply the whole block before calculating totals or switching views.
  useEffect(() => {
    if (!editing.activeCell && table.hasPendingChanges()) table.commitAllPending()
  }, [editing, table])

  useEffect(() => {
    const mobile = matchMedia('(max-width:760px)')
    function fit() {
      table.setColumnSizing(mobile.matches ? { country: 138, total: 101, history: 108 } : {})
    }
    fit()
    mobile.addEventListener('change', fit)
    return () => mobile.removeEventListener('change', fit)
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
      setMessage('Paste into a source column, from Fossil through Other.')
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

  const { sorting, columnOrder } = table.getState()
  const sort = sorting[0]
  const view = useGridMotion(
    JSON.stringify([pivot, sorting, columnOrder, pagination.pageIndex, globalFilter]),
  )
  const changed = data.reduce(
    (n, row) => n + sources.filter((k) => original.get(row.iso)?.[k] !== row[k]).length,
    0,
  )
  const filtered = table.getFilteredRowModel().rows
  const total = filtered.reduce((n, r) => n + sum(r.original), 0)
  const difference = total - filtered.reduce((n, r) => n + sum(original.get(r.id)!), 0)
  const moved = columnOrder[1] === 'solar'
  function moveSolar() {
    const order = table
      .getVisibleLeafColumns()
      .map((c) => c.id)
      .filter((id) => id !== 'solar')
    order.splice(moved ? order.indexOf('other') : 1, 0, 'solar')
    table.setColumnOrder(order)
    setAction('move')
  }
  function pasteSolar() {
    const rows = table.getRowModel().rows
    if (!rows.length) return
    table.pasteFromClipboard(
      rows.map((r) => r.original.previousSolar).join('\n'),
      rows[0].id,
      'solar',
    )
    setAction('paste')
  }
  function run(task: string) {
    setMessage('')
    setPivot(task === 'pivot' && !pivot)
    table.setFocusedCell(null)
    table.clearCellSelection()
    setAction(task)
    if (task === 'sort') {
      table.setSorting([{ id: 'solar', desc: sort?.id !== 'solar' || !sort.desc }])
      table.firstPage()
    } else if (task === 'move') moveSolar()
    else if (task === 'paste') pasteSolar()
    requestAnimationFrame(() => {
      const scroller = view.current?.querySelector<HTMLElement>('.yable-main')
      const solar = scroller?.querySelector<HTMLElement>('th[data-column-id="solar"]')
      if (!scroller) return
      const country = scroller.querySelector<HTMLElement>(
        'th[data-column-id="country"]:first-child',
      )
      const offset = country?.offsetWidth ?? 0
      scroller.scrollLeft =
        solar &&
        (task === 'paste' || task === 'sort') &&
        solar.offsetLeft + solar.offsetWidth > scroller.clientWidth
          ? solar.offsetLeft - offset
          : 0
    })
  }
  const hint = pivot
    ? `${count} ${count === 1 ? 'economy' : 'economies'} grouped into ${new Set(filtered.map((r) => r.original.continent)).size} continental totals.`
    : action === 'paste' && changed
      ? `Your edits changed this selection by ${difference > 0 ? '+' : ''}${fmt(difference)} GWh.`
      : action === 'move' && columnOrder.length > 0
        ? 'Drag another heading or move it with Alt and the arrow keys.'
        : sort
          ? `Sorted by ${sort.id === 'share' ? 'non-fossil share' : sort.id}, ${sort.desc ? 'descending' : 'ascending'}.`
          : 'Drag a heading to move it. Select a source cell to edit or paste.'
  return (
    <section className={s.book} aria-label="Interactive electricity data">
      <div className={s.tools}>
        <h2>
          Electricity generation <span>2024 · GWh</span>
        </h2>
        <label className={s.search}>
          <Icon name="search" />
          <input
            type="search"
            aria-label="Find a country"
            placeholder="Find a country"
            value={globalFilter}
            onChange={(e) => {
              table.setGlobalFilter(e.target.value)
              table.firstPage()
            }}
          />
        </label>
        <div className={s.edits}>
          <button
            title="Undo edit"
            aria-label="Undo edit"
            disabled={!index}
            onClick={() => move(-1)}
          >
            <Icon name="undo" />
          </button>
          <button
            title="Redo edit"
            aria-label="Redo edit"
            disabled={index === history.length - 1}
            onClick={() => move(1)}
          >
            <Icon name="redo" />
          </button>
          <button onClick={reset}>
            <Icon name="reset" />
            Reset
          </button>
        </div>
      </div>
      <div className={s.actions}>
        <button onClick={() => run('sort')} data-active={!pivot && sort?.id === 'solar'}>
          <Icon name="sort" />
          Sort by solar
        </button>
        <button onClick={() => run('move')} data-active={!pivot && moved}>
          <Icon name="move" />
          {moved ? 'Move solar back' : 'Move solar first'}
        </button>
        <button
          onClick={() => run('paste')}
          disabled={!count}
          title="Paste last year’s solar figures over this page"
          data-active={!pivot && changed > 0}
        >
          <Icon name="paste" />
          Paste 2023 solar
        </button>
        <button onClick={() => run('pivot')} aria-pressed={pivot} data-active={pivot}>
          <Icon name="pivot" />
          {pivot ? 'Back to countries' : 'Pivot by continent'}
        </button>
        <span className={s.changes} aria-live="polite">
          {changed ? changed + ' edited ' + (changed === 1 ? 'cell' : 'cells') : 'Original data'}
        </span>
      </div>
      <div
        className={s.grid}
        ref={view}
        data-pivot={pivot}
        data-moved={moved}
        onPaste={pivot ? undefined : paste}
        onCopy={(e) => {
          if (pivot || e.target instanceof HTMLInputElement) return
          e.preventDefault()
          e.clipboardData.setData('text/plain', table.copyToClipboard())
        }}
        onKeyDownCapture={keys}
      >
        {!count ? (
          <div className={s.empty}>
            No matches. <button onClick={() => table.setGlobalFilter('')}>Clear search</button>
          </div>
        ) : pivot ? (
          <Regions source={table} />
        ) : (
          <Table table={table} ariaLabel="Electricity generation by country, GWh" />
        )}
      </div>
      <div className={s.bottom}>
        <div className={s.pager}>
          {count > 0 && !pivot && (
            <>
              <button
                aria-label="Previous page"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
              >
                <Icon name="previous" />
              </button>
              {start + 1}–{Math.min(start + pagination.pageSize, count)} of {count}
              <button
                aria-label="Next page"
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
              >
                <Icon name="next" />
              </button>
            </>
          )}
        </div>
        <span aria-live="polite">{message || hint}</span>
        <strong>Total: {fmt(total)} GWh</strong>
      </div>
      <div className={s.source}>
        <span>
          Source:{' '}
          <a href="https://ember-energy.org/data/yearly-electricity-data/">
            Ember, Yearly Electricity Data
          </a>{' '}
          · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        </span>
        <details>
          <summary>How to read this table</summary>
          <p>
            The table covers 194 countries and economies. Figures are in gigawatt-hours, converted
            from TWh. Each trend scales to its own peak. Two dots mean no reported figure. Other is
            the remainder after subtracting reported sources. Non-fossil is the share left after
            fossil generation.
          </p>
          <p>
            Paste 2023 solar replaces this page’s solar values with each economy’s prior year. Or
            select a source cell and paste tab-separated whole numbers. Edits stay in your tab.
            Reset restores the published figures.
          </p>
        </details>
      </div>
    </section>
  )
}
export default function WorkbookDemo() {
  const [key, setKey] = useState(0)
  return <Workbook key={key} reset={() => setKey(key + 1)} />
}
