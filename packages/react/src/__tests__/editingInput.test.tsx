import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { Table as TableInstance } from '@zvndev/yable-core'
import { useTable } from '../useTable'
import { Table } from '../components/Table'

const data = [{ name: 'Original' }]
const columns = [
  { accessorKey: 'name' as const, editable: true, editConfig: { type: 'text' as const } },
]
function setup() {
  let table!: TableInstance<(typeof data)[number]>
  const save = vi.fn(async () => {
    throw new Error('Try again')
  })
  function Grid() {
    table = useTable({ data, columns, onCommit: save })
    return <Table table={table} />
  }
  render(<Grid />)
  act(() => table.startEditing('0', 'name'))
  const input = screen.getByRole('textbox')
  fireEvent.change(input, { target: { value: '東京' } })
  return { table, save, input }
}
it.each(['Enter', 'Escape'])('lets IME composition handle %s without closing the editor', (key) => {
  const { save, input } = setup()
  fireEvent.keyDown(input, { key, isComposing: true })
  expect(screen.getByRole('textbox')).toBe(input)
  expect(save).not.toHaveBeenCalled()
})
it('reopens the failed value, not the original saved value', async () => {
  const { table, input } = setup()
  await act(async () => {
    fireEvent.keyDown(input, { key: 'Enter' })
  })
  act(() => table.startEditing('0', 'name'))
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('東京')
})
