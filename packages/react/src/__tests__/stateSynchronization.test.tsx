import { act, renderHook, render, fireEvent } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useTable } from '../useTable'
import { Table } from '../components/Table'

const data = [{ name: 'A' }, { name: 'B' }]
const columns = [
  { accessorKey: 'name' as const, editable: true, editConfig: { type: 'text' as const } },
]
it('makes consecutive draft changes visible to subsequent operations before React renders', () => {
  const commit = vi.fn()
  const { result } = renderHook(() => useTable({ data, columns, onEditCommit: commit }))
  act(() => {
    result.current.startEditing('0', 'name')
    result.current.setPendingValue('0', 'name', 'Updated')
    result.current.commitEdit()
  })
  expect(commit).toHaveBeenCalledWith({ '0': { name: 'Updated' } })
})
it('does not recreate columns when unrelated state changes', () => {
  const { result } = renderHook(() => useTable({ data, columns }))
  const old = result.current.getVisibleLeafColumns()
  act(() => result.current.setFocusedCell({ rowIndex: 0, columnIndex: 0 }))
  expect(result.current.getVisibleLeafColumns()).toBe(old)
})
it('uses the controlled value on the next render', () => {
  const { result, rerender } = renderHook(
    ({ term }) => useTable({ data, columns, state: { globalFilter: term } }),
    { initialProps: { term: 'A' } },
  )
  act(() => result.current.setGlobalFilter('B'))
  rerender({ term: 'A' })
  expect(result.current.getState().globalFilter).toBe('A')
})
it('keeps focus updates local to only the affected row after entry', () => {
  const cell = vi.fn(() => 'value')
  const defs = [
    { accessorKey: 'name' as const, cell },
    { id: 'other', cell },
  ]
  const rows = Array.from({ length: 30 }, () => ({ name: 'A' }))
  function Grid() {
    const table = useTable({ data: rows, columns: defs, manualPagination: true })
    return <Table table={table} />
  }
  const { getAllByRole } = render(<Grid />)
  const first = getAllByRole('gridcell')[0]!
  act(() => first.focus())
  cell.mockClear()
  fireEvent.keyDown(first, { key: 'ArrowRight' })
  expect(cell.mock.calls.length).toBeLessThanOrEqual(4)
})
