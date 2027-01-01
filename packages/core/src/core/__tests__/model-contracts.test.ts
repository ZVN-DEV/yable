import { expect, it, vi } from 'vitest'
import { createTable } from '../table'
import type { Table, TableOptions } from '../../types'

interface Item {
  name: string
  children?: Item[]
}
const data: Item[] = [
  { name: 'Parent', children: [{ name: 'Zed' }, { name: 'Al', children: [{ name: 'Sam' }] }] },
  { name: 'Other' },
]
const base: TableOptions<Item> = {
  data,
  columns: [{ accessorKey: 'name' }],
  getSubRows: (r) => r.children,
}
it('indexes descendants independently of expansion, preserving sibling order and filter ancestry', () => {
  const t = createTable(base)
  expect(t.getCoreRowModel().flatRows).toHaveLength(5)
  expect(t.getRow('0.1.0', true).getParentRow()?.original.name).toBe('Al')
  t.setExpanded(true)
  t.setSorting([{ id: 'name', desc: false }])
  expect(t.getRowModel().rows.map((r) => r.original.name)).toEqual([
    'Other',
    'Parent',
    'Al',
    'Sam',
    'Zed',
  ])
  t.setGlobalFilter('sam')
  expect(t.getRowModel().rows.map((r) => r.original.name)).toEqual(['Parent', 'Al', 'Sam'])
  expect(t.getCoreRowModel().rows[0]?.subRows).toHaveLength(2)
})
it('can keep expanded descendants with a paginated parent, including selection rules', () => {
  const t = createTable({
    ...base,
    paginateExpandedRows: false,
    enableRowSelection: (r) => r.original.name !== 'Zed',
    initialState: { expanded: true, pagination: { pageIndex: 0, pageSize: 1 } },
  })
  expect(t.getPageCount()).toBe(2)
  expect(t.getRowModel().rows).toHaveLength(4)
  t.getRow('0').toggleSelected()
  expect(t.getState().rowSelection).toEqual({ '0': true, '0.1': true, '0.1.0': true })
  t.nextPage()
  expect(t.getRowModel().rows.map((r) => r.original.name)).toEqual(['Other'])
})
it('respects a lazy factory per pipeline stage, its replacement and manual bypass', () => {
  const factory = vi.fn((t: Table<Item>) => () => ({
    ...t.getPreSortedRowModel(),
    rows: [...t.getPreSortedRowModel().rows].reverse(),
  }))
  const t = createTable({ ...base, getSortedRowModel: factory })
  expect(factory).not.toHaveBeenCalled()
  expect(t.getRowModel().rows[0]?.id).toBe('1')
  t.getRowModel()
  expect(factory).toHaveBeenCalledOnce()
  t.setOptions((o) => ({ ...o, manualSorting: true }))
  expect(t.getRowModel().rows[0]?.id).toBe('0')
  t.setOptions((o) => ({
    ...o,
    manualSorting: false,
    getSortedRowModel: undefined,
    getCoreRowModel: () => () => ({ rows: [], flatRows: [], rowsById: {} }),
  }))
  expect(t.getRowModel().rows).toHaveLength(0)
})
it('resets the page after a client data change unless the app opts out', () => {
  const t = createTable(base)
  t.setPageSize(1)
  t.nextPage()
  t.setOptions((o) => ({ ...o, data: [...data] }))
  expect(t.getState().pagination.pageIndex).toBe(0)
  t.nextPage()
  t.setOptions((o) => ({ ...o, autoResetPageIndex: false, data: [...data] }))
  expect(t.getState().pagination.pageIndex).toBe(1)
})
it('reads each built-in key at most once per sort and handles inversion and fixed missing placement', () => {
  const read = vi.fn((r: { n?: number }) => r.n)
  const rows = [{ n: -0.4 }, {}, { n: -3 }, { n: 4 }, { n: 1.25 }, { n: 1.1 }]
  const t = createTable({
    data: rows,
    columns: [{ id: 'n', accessorFn: read, sortUndefined: 'last', invertSorting: true }],
  })
  t.setSorting([{ id: 'n', desc: false }])
  expect(t.getRowModel().rows.map((r) => r.original.n)).toEqual([4, 1.25, 1.1, -0.4, -3, undefined])
  expect(read).toHaveBeenCalledTimes(rows.length)
})
