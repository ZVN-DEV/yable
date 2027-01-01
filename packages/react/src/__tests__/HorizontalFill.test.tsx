import { expect, it } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { createTable } from '@zvndev/yable-core'
import { Table } from '../components/Table'

it('drags horizontally across a locked column without modifying it', () => {
  const table = createTable({
    data: [{ a: 8, b: 0, c: 0 }],
    columns: [
      { accessorKey: 'a', editable: true },
      { accessorKey: 'b', editable: false },
      { accessorKey: 'c', editable: true },
    ],
    enableFillHandle: true,
    enableColumnResizing: false,
    initialState: { keyboardNavigation: { focusedCell: { rowIndex: 0, columnIndex: 0 } } },
  })
  const { container } = render(<Table table={table} />)
  const previous = document.elementFromPoint
  document.elementFromPoint = () => container.querySelector('td[data-column-id="c"]')
  try {
    fireEvent.mouseDown(container.querySelector('.yable-fill-handle')!)
    fireEvent.mouseMove(document)
    fireEvent.mouseUp(document)
    expect(table.getAllPendingChanges()).toEqual({ '0': { c: 10 } })
  } finally {
    document.elementFromPoint = previous
  }
})
