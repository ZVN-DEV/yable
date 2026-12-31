'use client'

import { useNarrow } from '../useNarrow'
import { useTable, Table, createColumnHelper } from '@zvndev/yable-react'
import { history } from '../history'
import { DemoFrame } from '../_chrome'
import s from '../gallery.module.css'

const fuels = ['Fossil', 'Nuclear', 'Hydro', 'Wind', 'Solar', 'Bioenergy', 'Other renewables']
const readings = history.flatMap(([iso, country, continent, year, ...values]) =>
  fuels.flatMap((fuel, i) => {
    const value = values[i]
    return value === null
      ? []
      : [
          {
            iso,
            country,
            continent,
            year,
            fuel,
            value,
            share: values[7] ? (100 * value) / values[7] : null,
          },
        ]
  }),
)
const col = createColumnHelper<(typeof readings)[number]>()
const columns = [
  col.accessor('country', { header: 'Country', size: 210 }),
  col.accessor('year', { header: 'Year', size: 90 }),
  col.accessor('fuel', { header: 'Source', size: 175 }),
  col.accessor('value', {
    header: 'GWh',
    size: 140,
    align: 'right',
    cell: (c) => c.getValue().toLocaleString('en-US'),
  }),
  col.accessor('share', {
    header: 'Share of total',
    size: 145,
    align: 'right',
    cell: ({ row }) => (row.original.share === null ? 'n/a' : row.original.share.toFixed(2) + '%'),
  }),
  col.accessor('continent', { header: 'Continent', size: 156 }),
]
export default function Archive() {
  const narrow = useNarrow()
  const table = useTable({
    state: narrow
      ? {
          columnSizing: { country: 119, year: 64, value: 93, fuel: 102 },
          columnOrder: ['country', 'year', 'value', 'fuel', 'share', 'continent'],
        }
      : {},
    data: readings,
    columns,
    enableVirtualization: true,
    rowHeight: 40,
    overscan: 8,
  })
  const state = table.getState()
  return (
    <DemoFrame slug="virtualized">
      <div className={s.controls}>
        <input
          type="search"
          placeholder="Search country or year"
          aria-label="Search readings"
          value={state.globalFilter}
          onChange={(e) => table.setGlobalFilter(e.target.value)}
        />
        <label>
          Source
          <select
            value={String(table.getColumn('fuel')?.getFilterValue() ?? '')}
            onChange={(e) => table.getColumn('fuel')?.setFilterValue(e.target.value || undefined)}
          >
            <option value="">All sources</option>
            {fuels.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <span className={s.statPill} aria-live="polite">
          <b>{table.getRowModel().rows.length.toLocaleString('en-US')}</b> of{' '}
          {readings.length.toLocaleString('en-US')} readings
        </span>
      </div>
      <Table table={table} ariaLabel="Generation archive" stickyHeader />
      <p>2000 to 2024. Missing readings are omitted. Zero is a reported value.</p>
    </DemoFrame>
  )
}
