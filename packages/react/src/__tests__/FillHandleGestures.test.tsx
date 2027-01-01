import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { createTable } from '@zvndev/yable-core'
import { Table } from '../components/Table'

function grid() {
  return createTable({
    data: [{ n: 1 }, { n: 2 }, { n: 7 }],
    columns: [{ accessorKey: 'n', editable: true }],
    enableFillHandle: true,
    enableColumnResizing: false,
    initialState: {
      rowPinning: { top: ['2'], bottom: [] },
      keyboardNavigation: { focusedCell: { rowIndex: 0, columnIndex: 0 } },
    },
  })
}
function pointer(target: Element | Document, type: string, pointerId = 1) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    pointerType: { value: 'touch' },
    pointerId: { value: pointerId },
  })
  fireEvent(target, event)
}
const original = document.elementFromPoint
afterEach(() => {
  document.elementFromPoint = original
})

it('fills from the pinned source on touch release, ignoring unrelated pointers', () => {
  const table = grid()
  const { container } = render(<Table table={table} />)
  const handle = container.querySelector('.yable-fill-handle')!
  document.elementFromPoint = () => container.querySelector('tr[data-row-id="0"] td')
  pointer(handle, 'pointerdown')
  pointer(document, 'pointermove')
  pointer(document, 'pointerup', 2)
  expect(table.hasPendingChanges()).toBe(false)
  pointer(document, 'pointerup')
  expect(table.getAllPendingChanges()).toEqual({ '0': { n: 8 } })
})

it('does not write on cancellation, Escape, or a drop into a different grid with the same IDs', () => {
  const table = grid()
  const { container } = render(
    <>
      <Table table={table} />
      <Table table={grid()} />
    </>,
  )
  const handle = container.querySelector('.yable-fill-handle')!
  const targets = container.querySelectorAll('tr[data-row-id="1"] td')
  document.elementFromPoint = () => targets[0]!
  pointer(handle, 'pointerdown')
  pointer(document, 'pointermove')
  pointer(document, 'pointercancel')
  pointer(document, 'pointerup')
  expect(table.hasPendingChanges()).toBe(false)
  pointer(handle, 'pointerdown')
  pointer(document, 'pointermove')
  fireEvent.keyDown(document, { key: 'Escape' })
  pointer(document, 'pointerup')
  expect(table.hasPendingChanges()).toBe(false)
  fireEvent.mouseDown(handle)
  fireEvent.mouseMove(document)
  document.elementFromPoint = () => targets[1]!
  fireEvent.mouseUp(document)
  expect(table.hasPendingChanges()).toBe(false)
})

it('fills only destination rows of a reversed keyboard selection', () => {
  const table = grid()
  table.startCellRangeSelection({ rowIndex: 2, columnIndex: 0 })
  table.updateCellRangeSelection({ rowIndex: 0, columnIndex: 0 })
  table.endCellRangeSelection()
  const { container } = render(<Table table={table} />)
  const cell = container.querySelector('td[data-focused]')!
  fireEvent.keyDown(cell, { key: 'd', metaKey: true })
  expect(table.getAllPendingChanges()).toEqual({ '0': { n: 8 }, '1': { n: 9 } })
})

it('offers fill down from the focused cell without intercepting nested controls', () => {
  const table = grid()
  const { container, rerender } = render(<Table table={table} />)
  const first = container.querySelector('td[data-focused]')!
  expect(fireEvent.keyDown(first, { key: 'd', ctrlKey: true })).toBe(true)
  table.setFocusedCell({ rowIndex: 1, columnIndex: 0 })
  rerender(<Table table={table} />)
  const cell = container.querySelector('tr[data-row-id="0"] td')!
  const fill = vi.spyOn(table, 'fillRange')
  const nested = cell.appendChild(document.createElement('button'))
  fireEvent.keyDown(nested, { key: 'd', ctrlKey: true })
  expect(fill).not.toHaveBeenCalled()
  expect(fireEvent.keyDown(cell, { key: 'd', ctrlKey: true })).toBe(false)
  expect(table.getAllPendingChanges()).toEqual({ '0': { n: 8 } })
})
