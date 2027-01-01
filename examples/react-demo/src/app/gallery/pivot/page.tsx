'use client'

import { useNarrow } from '../useNarrow'
import { useMemo, useState } from 'react'
import {
  useTable,
  Table,
  createColumnHelper,
  getPivotRowModel,
  generatePivotColumnDefs,
  type CellContext,
} from '@zvndev/yable-react'
import { history } from '../history'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

const fuels = [
  'Fossil',
  'Nuclear',
  'Hydro',
  'Wind',
  'Solar',
  'Bioenergy',
  'Other renewables',
  'Total',
]
type Reading = { country: string; year: number; value: number }
const col = createColumnHelper<Reading>()
const columns = col.columns([
  col.accessor('country', {}),
  col.accessor('year', {}),
  col.accessor('value', {}),
])
const config: Parameters<typeof getPivotRowModel>[2] = {
  rowFields: [{ field: 'country', label: 'Country' }],
  columnFields: [{ field: 'year' }],
  valueFields: [{ field: 'value', aggregation: 'sum' }],
}
type Result = Record<string, unknown>
export default function AnnualOutput() {
  const narrow = useNarrow()
  const [fuel, setFuel] = useState('Solar')
  const [end, setEnd] = useState(2024)
  const data = useMemo(
    () =>
      history.flatMap(([, country, , year, ...values]) => {
        const value = values[fuels.indexOf(fuel)]
        return value == null || year > end || year < end - 4 ? [] : [{ country, year, value }]
      }),
    [fuel, end],
  )
  const source = useTable({ data, columns })
  const pivot = useMemo(() => {
    const result = getPivotRowModel(source, data, config)
    const defs = generatePivotColumnDefs<Result>(config, result.columns).map((def) => ({
      ...def,
      size: def.id === '_pivotLabel' ? 212 : 119,
      align: def.id === '_pivotLabel' ? ('left' as const) : ('right' as const),
      cell: (c: CellContext<Result, unknown>) => {
        const value = c.getValue()
        return typeof value === 'number' ? value.toLocaleString('en-US') : String(value ?? '..')
      },
    }))
    return { columns: defs, data: result.rowModel.rows.map((r) => r.original as unknown as Result) }
  }, [source, data])
  const table = useTable({
    ...pivot,
    state: narrow
      ? {
          columnOrder: [
            '_pivotLabel',
            ...Array.from({ length: 5 }, (_, i) => 'pivot_' + (end - i) + '_value'),
          ],
          columnSizing: Object.fromEntries(
            pivot.columns.map((def) => [def.id, def.id === '_pivotLabel' ? 141 : 103]),
          ),
        }
      : {},
    initialState: { sorting: [{ id: 'pivot_2024_value', desc: true }] },
  })
  const count = table.getFilteredRowModel().rows.length
  return (
    <DemoFrame slug="pivot">
      <div className={s.controls}>
        <label>
          Source{' '}
          <select
            value={fuel}
            onChange={(e) => {
              setFuel(e.target.value)
              table.firstPage()
            }}
          >
            {fuels.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Years{' '}
          <select
            value={end}
            onChange={(e) => {
              setEnd(+e.target.value)
              table.firstPage()
              table.setSorting([{ id: 'pivot_' + e.target.value + '_value', desc: true }])
            }}
          >
            {[2024, 2019, 2014, 2009, 2004].map((y) => (
              <option value={y} key={y}>
                {y - 4}–{y}
              </option>
            ))}
          </select>
        </label>
        <input
          type="search"
          placeholder="Search by country"
          aria-label="Find a country"
          value={table.getState().globalFilter}
          onChange={(e) => {
            table.setGlobalFilter(e.target.value)
            table.firstPage()
          }}
        />
        <span className={s.statPill}>
          {count} {count === 1 ? 'economy' : 'economies'}
        </span>
      </div>
      <Table table={table} ariaLabel="Five years of generation" />
      <div className={s.controls}>
        <button
          className={s.btn}
          disabled={!table.getCanPreviousPage()}
          onClick={() => table.previousPage()}
        >
          Previous
        </button>
        <button
          className={s.btn}
          disabled={!table.getCanNextPage()}
          onClick={() => table.nextPage()}
        >
          Next
        </button>
        <span className={s.statPill}>
          Page {count ? table.getState().pagination.pageIndex + 1 : 0} of {table.getPageCount()}.
          Two dots mark missing data.
        </span>
      </div>
    </DemoFrame>
  )
}
