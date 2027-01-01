import { afterEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { createTable } from '@zvndev/yable-core'
import { useClipboard } from '../hooks/useClipboard'
import { ContextMenu } from '../components/ContextMenu'

function grid() {
  const table = createTable({
    data: [{ a: 'A', b: 'B' }],
    columns: [
      { accessorKey: 'a', editable: true },
      { accessorKey: 'b', editable: true },
    ],
  })
  table.setFocusedCell({ rowIndex: 0, columnIndex: 1 })
  return table
}

afterEach(() => vi.unstubAllGlobals())

it('clears only after a successful native clipboard write and ignores duplicate listeners', () => {
  const table = grid()
  const { getByText } = render(<div tabIndex={0}>owner</div>)
  const owner = getByText('owner')
  const containerRef = { current: owner }
  renderHook(() => useClipboard(table, { containerRef }))
  renderHook(() => useClipboard(table, { containerRef }))
  owner.focus()
  const setData = vi.fn()
  fireEvent.copy(owner, { clipboardData: { setData } })
  expect(setData).toHaveBeenCalledTimes(1)
  expect(setData).toHaveBeenCalledWith('text/plain', 'B')
  expect(table.hasPendingChanges()).toBe(false)
  const listener = vi.fn(() => {
    throw new Error('denied')
  })
  fireEvent.cut(owner, { clipboardData: { setData: listener } })
  expect(table.hasPendingChanges()).toBe(false)
  const write = vi.fn()
  fireEvent.cut(owner, { clipboardData: { setData: write } })
  expect(write).toHaveBeenCalledTimes(1)
  expect(table.getAllPendingChanges()).toEqual({ '0': { b: '' } })
})

it('ignores unmounted refs, other grids and detached containers', () => {
  const first = grid(),
    second = grid()
  const { getByText } = render(
    <>
      <div tabIndex={0}>one</div>
      <div tabIndex={0}>two</div>
    </>,
  )
  const one = getByText('one'),
    two = getByText('two')
  const clipboardData = { getData: () => 'pasted' }
  renderHook(() => useClipboard(first))
  two.focus()
  expect(fireEvent.paste(two, { clipboardData })).toBe(true)
  renderHook(() => useClipboard(first, { containerRef: { current: one } }))
  renderHook(() => useClipboard(second, { containerRef: { current: two } }))
  expect(fireEvent.paste(one, { clipboardData })).toBe(true)
  expect(fireEvent.paste(two, { clipboardData })).toBe(false)
  expect(second.getAllPendingChanges()).toEqual({ '0': { b: 'pasted' } })
  expect(first.hasPendingChanges()).toBe(false)
  const parent = one.parentNode!
  one.remove()
  expect(fireEvent.paste(one, { clipboardData })).toBe(true)
  parent.insertBefore(one, two)
})

it('does not clear a cell when menu clipboard permission is denied', async () => {
  const table = grid()
  const writeText = vi.fn().mockRejectedValue(new Error('denied'))
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  render(<ContextMenu x={0} y={0} table={table} onClose={() => {}} />)
  await act(async () => {
    fireEvent.click(screen.getByText('Cut'))
  })
  expect(writeText).toHaveBeenCalledWith('B')
  expect(table.hasPendingChanges()).toBe(false)
})

it('omits revoked commands and lets hosts replace defaults', () => {
  const table = grid()
  table.setOptions((prev) => ({
    ...prev,
    enableClipboard: false,
    enableExport: false,
    enableSorting: false,
  }))
  render(
    <ContextMenu
      x={0}
      y={0}
      table={table}
      onClose={() => {}}
      customItems={(defaults) => [...defaults, { id: 'host', label: 'Download report' }]}
    />,
  )
  expect(screen.queryAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'Download report',
  ])
})
