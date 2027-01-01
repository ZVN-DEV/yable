import { beforeAll, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import {
  createColumnHelper,
  type Table as TableInstance,
  type TableOptions,
} from '@zvndev/yable-core'
import { useTable } from '../useTable'
import { Table } from '../components/Table'

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

const data = [{ name: 'Alice', city: 'Boston' }]
type Item = (typeof data)[number]
const helper = createColumnHelper<Item>()
const columns = [
  helper.accessor('name', { header: 'Name', editable: true, editConfig: { type: 'text' } }),
  helper.accessor('city', { header: 'City', editable: true, editConfig: { type: 'text' } }),
]

function setup(onCommit: TableOptions<Item>['onCommit'], autoCommit = true) {
  let table!: TableInstance<Item>
  function Grid() {
    table = useTable<Item>({ data, columns, autoCommit, onCommit, enableCellEditing: true })
    return <Table table={table} />
  }
  render(<Grid />)
  function edit(value: string, key = 'Enter') {
    act(() => table.startEditing('0', 'name'))
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value } })
    if (key === 'blur') fireEvent.blur(input)
    else fireEvent.keyDown(input, { key })
  }
  return { table, edit }
}

it.each(['Enter', 'blur'])('buffers %s and restores a previous draft on Escape', async (key) => {
  const save = vi.fn()
  const { table, edit } = setup(save, false)
  edit('accepted', key)
  edit('cancelled', 'Escape')
  expect(save).not.toHaveBeenCalled()
  expect(screen.getByText('accepted')).toBeTruthy()
  await act(() => table.commit())
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ value: 'accepted' })])
})

it.each([true, false])(
  'preserves a newer failure when older resolves first: %s',
  async (olderFirst) => {
    let resolveOld!: () => void
    let rejectNew!: (error: Error) => void
    const save = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveOld = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, reject) => {
            rejectNew = reject
          }),
      )
    const { table, edit } = setup(save)
    edit('first')
    const firstId = table.getState().commits.cells['0']!.name!.opId
    edit('second')
    expect(table.getState().commits.cells['0']!.name!.opId).toBeGreaterThan(firstId)
    if (olderFirst) await act(async () => resolveOld())
    await act(async () => rejectNew(new Error('offline')))
    if (!olderFirst) await act(async () => resolveOld())
    expect(screen.getByText('second')).toBeTruthy()
    const retry = screen.getByRole('button', { name: 'Retry save' })
    await act(async () => {
      fireEvent.click(retry)
    })
    expect(save).toHaveBeenLastCalledWith([expect.objectContaining({ value: 'second' })])
    expect(screen.queryByRole('button', { name: 'Retry save' })).toBeNull()
  },
)

it('preserves a manual row draft on cancellation and submits it only on Save all', async () => {
  const save = vi.fn()
  const { table } = setup(save, false)
  act(() => table.startRowEditing('0'))
  const name = screen.getByDisplayValue('Alice')
  fireEvent.change(name, { target: { value: 'accepted' } })
  fireEvent.keyDown(name, { key: 'Enter' })
  act(() => table.startRowEditing('0'))
  const reopened = screen.getByDisplayValue('accepted')
  fireEvent.change(reopened, { target: { value: 'cancelled' } })
  fireEvent.keyDown(reopened, { key: 'Escape' })
  expect(save).not.toHaveBeenCalled()
  await act(() => table.commit())
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[0]?.[0]).toContainEqual(expect.objectContaining({ value: 'accepted' }))
})

it('keeps a new draft visible when a previous manual save settles', async () => {
  let finish!: () => void
  const { table, edit } = setup(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    false,
  )
  edit('submitted')
  let saving!: Promise<void>
  act(() => {
    saving = table.commit()
  })
  edit('newer')
  await act(async () => {
    finish()
    await saving
  })
  expect(screen.getByText('newer')).toBeTruthy()
  expect(table.getPendingValue('0', 'name')).toBe('newer')
})

it('renders both retry controls for a rejected two-cell save', async () => {
  const { table } = setup(async () => {
    throw new Error('offline')
  }, false)
  act(() => {
    table.setPendingValue('0', 'name', 'Name change')
    table.setPendingValue('0', 'city', 'City change')
  })
  await act(() => table.commit())
  expect(screen.getAllByRole('button', { name: 'Retry save' })).toHaveLength(2)
})
