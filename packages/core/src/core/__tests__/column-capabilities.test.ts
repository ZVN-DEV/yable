import { expect, it, vi } from 'vitest'
import { createTable } from '../table'

const data = [
  { label: 'Alpha', amount: 1 },
  { label: 'Beta', amount: 2 },
]

it('makes disabled column actions inert even when called directly', () => {
  const table = createTable({
    data,
    columns: [{ accessorKey: 'label' }],
    enableFilters: false,
    enableHiding: false,
    enableSorting: false,
    enableColumnPinning: false,
    enableColumnResizing: false,
    enableGrouping: false,
  })
  const col = table.getColumn('label')!
  table.setColumnSizing({ label: 271 })
  const before = table.getState()
  col.toggleSorting(true, true)
  col.setFilterValue('Alpha')
  col.toggleGrouping()
  col.toggleVisibility(false)
  col.pin('left')
  col.resetSize()
  expect(table.getState()).toEqual(before)
  expect(col.getCanMultiSort()).toBe(false)
})

it('cycles descending first and respects custom multi-sort gestures and limits', () => {
  const table = createTable({
    data,
    columns: [{ accessorKey: 'label', sortDescFirst: true }, { accessorKey: 'amount' }],
    isMultiSortEvent: (e) => e === 'multi',
    maxMultiSortColCount: 2,
  })
  const label = table.getColumn('label')!
  expect(label.getNextSortingOrder()).toBe('desc')
  label.toggleSorting()
  expect(label.getNextSortingOrder()).toBe('asc')
  label.toggleSorting()
  label.toggleSorting()
  expect(label.getIsSorted()).toBe(false)
  label.toggleSorting()
  const amount = table.getColumn('amount')!
  amount.getToggleSortingHandler()!('multi')
  expect(table.getState().sorting).toEqual([
    { id: 'label', desc: true },
    { id: 'amount', desc: false },
  ])
  table.setOptions((o) => ({ ...o, enableMultiSort: false }))
  amount.toggleSorting(true, true)
  expect(table.getState().sorting).toEqual([{ id: 'amount', desc: true }])
})

it('applies only eligible global and column filters to rows and facets', () => {
  const table = createTable({
    data,
    columns: [
      { accessorKey: 'label', enableColumnFilter: false },
      { accessorKey: 'amount', enableGlobalFilter: false },
    ],
    globalFilterFn: 'equalsString',
  })
  table.setColumnFilters([{ id: 'label', value: 'Alpha' }])
  const amount = table.getColumn('amount')!
  for (const [query, expected] of [
    ['beta', [2]],
    ['be', []],
    ['2', []],
  ] as const) {
    table.setGlobalFilter(query)
    expect(table.getFilteredRowModel().rows.map((r) => r.original.amount)).toEqual(expected)
    expect([...amount.getFacetedUniqueValues().keys()]).toEqual(expected)
  }
  table.setOptions((o) => ({ ...o, enableGlobalFilter: false }))
  expect([...amount.getFacetedUniqueValues().keys()]).toEqual([1, 2])
})

it('memoizes facet results independently of its own filter and bounds inference', () => {
  const read = vi.fn((r: (typeof data)[number]) => r.amount)
  const table = createTable({
    data,
    columns: [{ accessorKey: 'label' }, { id: 'amount', accessorFn: read }],
  })
  const amount = table.getColumn('amount')!
  expect(amount.getFacetedUniqueValues(1).size).toBe(1)
  expect(read).toHaveBeenCalledTimes(1)
  const all = amount.getFacetedUniqueValues()
  expect(all.size).toBe(2)
  const range = amount.getFacetedMinMaxValues()
  amount.setFilterValue('1')
  expect(amount.getFacetedUniqueValues()).toBe(all)
  expect(amount.getFacetedMinMaxValues()).toBe(range)
  table.getColumn('label')!.setFilterValue('Beta')
  expect(amount.getFacetedMinMaxValues()).toEqual([2, 2])
})

it('uses all three facet factories and refreshes changed providers', () => {
  const unique = vi.fn(() => () => new Map([['custom', 1]]))
  const table = createTable({
    data,
    columns: [{ accessorKey: 'label' }],
    getFacetedRowModel: (t) => () => t.getCoreRowModel(),
    getFacetedUniqueValues: unique,
    getFacetedMinMaxValues: () => () => [1, 10],
  })
  const col = table.getColumn('label')!
  expect(col.getFacetedRowModel()).toBe(table.getCoreRowModel())
  expect(col.getFacetedUniqueValues()).toEqual(new Map([['custom', 1]]))
  col.getFacetedUniqueValues()
  expect(unique).toHaveBeenCalledTimes(1)
  expect(col.getFacetedMinMaxValues()).toEqual([1, 10])
  table.setOptions((o) => ({ ...o, getFacetedMinMaxValues: () => () => [5, 9] }))
  expect(col.getFacetedMinMaxValues()).toEqual([5, 9])
})

it('reuses completed inference for low-cardinality set filters', () => {
  const read = vi.fn((r: (typeof data)[number]) => r.label)
  const table = createTable({ data, columns: [{ id: 'label', accessorFn: read }] })
  const label = table.getColumn('label')!
  const sample = label.getFacetedUniqueValues(13)
  for (let i = 0; i < 10; i++) expect(label.getFacetedUniqueValues()).toBe(sample)
  expect(read).toHaveBeenCalledTimes(2)
})

it('restricts custom global predicates to eligible columns and ignores null numeric facets', () => {
  const filter = vi.fn((_row, id, query) => id === 'label' && query === 'ok')
  const table = createTable({
    data: [{ label: null, amount: null }, ...data],
    columns: [{ accessorKey: 'label' }, { accessorKey: 'amount' }],
    getColumnCanGlobalFilter: (col) => col.id === 'label',
    globalFilterFn: filter,
  })
  const amount = table.getColumn('amount')!
  table.setGlobalFilter('no')
  expect(amount.getFacetedUniqueValues().size).toBe(0)
  expect(filter.mock.calls.map((call) => call[1])).toEqual(['label', 'label', 'label'])
  table.setGlobalFilter('ok')
  expect(amount.getFacetedMinMaxValues()).toEqual([1, 2])
})
