import { describe, expect, it, vi } from 'vitest'
import { createTable } from '../table'
import { getInteractionRows } from '../../features/interactionModel'

const data = [
  { id: 'a', v: 3, group: 'A' },
  { id: 'b', v: 1, group: 'A' },
  { id: 'c', v: 2, group: 'B' },
]
const columns = [
  { accessorKey: 'id' as const },
  { accessorKey: 'v' as const },
  { accessorKey: 'group' as const },
]
const base = { data, columns, getRowId: (row: (typeof data)[number]) => row.id }

describe('public control contracts', () => {
  it('uses initial values in core, including ordinary and factory resets', () => {
    const sort = [{ id: 'v', desc: false }]
    const t = createTable({
      ...base,
      initialState: { sorting: sort, pagination: { pageSize: 1, pageIndex: 1 } },
    })
    expect(t.getRowModel().rows[0]?.id).toBe('c')
    t.setSorting([])
    t.resetSorting()
    expect(t.getState().sorting).toEqual(sort)
    t.resetSorting(true)
    expect(t.getState().sorting).toEqual([])
    t.reset()
    expect(t.getState().pagination).toEqual({ pageSize: 1, pageIndex: 1 })
    expect(t.getState().sorting).toEqual(sort)
  })
  it('uses visual pin order for focus and active cell resolution, including off-page pins', () => {
    const t = createTable({
      ...base,
      initialState: {
        pagination: { pageSize: 1, pageIndex: 0 },
        rowPinning: { top: ['c'], bottom: ['b'] },
      },
    })
    expect(getInteractionRows(t).map((r) => r.id)).toEqual(['c', 'a', 'b'])
    t.startEditing('b', 'v')
    expect(t.getFocusedCell()).toEqual({ rowIndex: 2, columnIndex: 1 })
    t.startCellRangeSelection({ rowIndex: 0, columnIndex: 0 })
    t.updateCellRangeSelection({ rowIndex: 2, columnIndex: 1 })
    expect(t.getCellSelectionRange()?.end.rowIndex).toBe(2)
  })
  it('derives server pages from totals and never sets negative or out-of-bounds pages', () => {
    const t = createTable({ ...base, manualPagination: true, rowCount: 101 })
    expect(t.getPageCount()).toBe(11)
    t.lastPage()
    expect(t.getState().pagination.pageIndex).toBe(10)
    const empty = createTable({ ...base, data: [] })
    empty.lastPage()
    expect(empty.getState().pagination.pageIndex).toBe(0)
  })
  it('distinguishes matching rows from page and all loaded selections', () => {
    const t = createTable({ ...base, initialState: { pagination: { pageSize: 1, pageIndex: 0 } } })
    t.toggleAllPageRowsSelected(true)
    expect(t.getIsAllPageRowsSelected()).toBe(true)
    expect(t.getIsAllRowsSelected()).toBe(false)
    t.toggleAllRowsSelected(true)
    expect(t.getSelectedRowModel().rows).toHaveLength(3)
    t.setColumnFilters([{ id: 'group', value: 'B' }])
    expect(t.getFilteredSelectedRowModel().rows.map((r) => r.id)).toEqual(['c'])
    expect(t.getSelectedRowModel().rows).toHaveLength(3)
  })
  it('honors row predicates and single-selection mode', () => {
    const t = createTable({
      ...base,
      enableRowSelection: (r) => r.id !== 'c',
      enableMultiRowSelection: false,
    })
    for (const id of ['a', 'b', 'c']) t.getRow(id).toggleSelected(true)
    expect(t.getState().rowSelection).toEqual({ b: true })
  })
  it('honors disabled table controls and search-column opt-outs', () => {
    const t = createTable({
      ...base,
      enableSorting: false,
      enableHiding: false,
      enableColumnResizing: false,
      enableColumnPinning: false,
      enableColumnFilters: false,
      getColumnCanGlobalFilter: (c) => c.id !== 'v',
    })
    const v = t.getColumn('v')!
    expect([
      v.getCanSort(),
      v.getCanResize(),
      v.getCanHide(),
      v.getCanPin(),
      v.getCanFilter(),
      v.getCanGlobalFilter(),
    ]).toEqual(Array(6).fill(false))
    t.setGlobalFilter('3')
    expect(t.getFilteredRowModel().rows).toHaveLength(0)
  })
  it('applies custom global filters to data and facets', () => {
    const filter = vi.fn((row: { id: string }) => row.id === 'b')
    const t = createTable({ ...base, globalFilterFn: filter })
    t.setGlobalFilter('criterion')
    expect(t.getFilteredRowModel().rows.map((r) => r.id)).toEqual(['b'])
    expect([...t.getColumn('v')!.getFacetedUniqueValues().keys()]).toEqual([1])
  })
  it('invalidates sorted and paginated views on semantic option changes', () => {
    const t = createTable({ ...base, initialState: { pagination: { pageIndex: 0, pageSize: 1 } } })
    t.setSorting([{ id: 'v', desc: false }])
    expect(t.getRowModel().rows[0]?.id).toBe('b')
    t.setOptions((o) => ({ ...o, columns: [{ id: 'v', accessorFn: (r) => -r.v }] }))
    expect(t.getRowModel().rows[0]?.id).toBe('a')
    t.setOptions((o) => ({ ...o, enableVirtualization: true }))
    expect(t.getRowModel().rows).toHaveLength(3)
  })
  it('lets a server own grouping and preserves other expanded groups on collapse', () => {
    const t = createTable({ ...base, manualGrouping: true })
    t.setGrouping(['group'])
    expect(t.getRowModel().rows.map((r) => r.id)).toEqual(['a', 'b', 'c'])
    t.setOptions((o) => ({ ...o, manualGrouping: false }))
    t.setExpanded(true)
    t.getRowModel().rows[0]!.toggleExpanded(false)
    expect(t.getRowModel().rows.map((r) => r.id)).toContain('c')
  })
})
