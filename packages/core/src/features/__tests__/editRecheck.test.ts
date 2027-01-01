import { expect, it, vi } from 'vitest'
import { createTable } from '../../core/table'
import type { TableOptions } from '../../types'

type Item = { name: string; locked: boolean }
function makeTable(options: Partial<TableOptions<Item>> = {}) {
  return createTable<Item>({
    data: [{ name: 'saved', locked: false }],
    columns: [{ accessorKey: 'name', editable: (row) => !row.original.locked }],
    ...options,
  })
}

it('keeps a clipboard draft unsent when row permissions change before Save all', async () => {
  const onCommit = vi.fn()
  const table = makeTable({ onCommit })
  table.pasteFromClipboard('draft', '0', 'name')
  expect(table.getPendingValue('0', 'name')).toBe('draft')
  table.setOptions((prev) => ({ ...prev, data: [{ name: 'saved', locked: true }] }))
  await table.commit()
  expect(onCommit).not.toHaveBeenCalled()
  expect(table.isValid()).toBe(false)
  expect(table.getPendingValue('0', 'name')).toBe('draft')
})

it.each(['cell', 'row'] as const)('blocks a %s submission after a table lock', (mode) => {
  const onEditCommit = vi.fn()
  const table = makeTable({ onEditCommit })
  if (mode === 'row') table.startRowEditing('0')
  else table.startEditing('0', 'name')
  table.setPendingValue('0', 'name', 'draft')
  table.setOptions((prev) => ({ ...prev, enableCellEditing: false }))
  if (mode === 'row') table.commitRowEdit('0')
  else table.commitEdit()
  expect(onEditCommit).not.toHaveBeenCalled()
  expect(table.getPendingValue('0', 'name')).toBe('draft')
})

it('rechecks the whole retry batch against current permissions and validators', async () => {
  const onCommit = vi.fn(() => {
    throw new Error('failed')
  })
  const table = makeTable({
    onCommit,
    rowCommitRetryMode: 'batch',
    columns: [{ accessorKey: 'name' }, { accessorKey: 'locked' }],
  })
  table.setPendingValue('0', 'name', 'draft')
  table.setPendingValue('0', 'locked', true)
  await table.commit()
  expect(onCommit).toHaveBeenCalledTimes(1)
  table.setOptions((prev) => ({
    ...prev,
    columns: [{ accessorKey: 'name' }, { accessorKey: 'locked', editable: false }],
  }))
  await table.retryCommit('0', 'name')
  table.setOptions((prev) => ({
    ...prev,
    columns: [
      { accessorKey: 'name' },
      { accessorKey: 'locked', editConfig: { type: 'text', validate: () => 'invalid' } },
    ],
  }))
  await table.retryCommit('0', 'name')
  expect(onCommit).toHaveBeenCalledTimes(1)
  expect(table.getCellStatus('0', 'name')).toBe('error')
})

it('recovers a draft when a column hook throws, without erasing newer changes', async () => {
  const onCommit = vi.fn()
  const table = makeTable({
    onCommit,
    columns: [
      {
        accessorKey: 'name',
        editConfig: {
          type: 'text',
          commit: () => {
            table.setPendingValue('0', 'locked', true)
            throw new Error('broken hook')
          },
        },
      },
      { accessorKey: 'locked' },
    ],
  })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    table.setPendingValue('0', 'name', 'draft')
    table.setPendingValue('0', 'locked', false)
    await table.commit()
    expect(onCommit).not.toHaveBeenCalled()
    expect(table.getPendingRow('0')).toEqual({ name: 'draft', locked: true })
  } finally {
    log.mockRestore()
  }
})

it.each(['save', 'discard', 'resetEditing', 'reset'])(
  '%s ends row editing without resurrecting prior drafts',
  async (action) => {
    const onStateChange = vi.fn()
    const table = makeTable({ onStateChange, onCommit: vi.fn() })
    table.setPendingValue('0', 'name', 'prior')
    table.startRowEditing('0')
    table.setPendingValue('0', 'name', 'updated')
    onStateChange.mockClear()
    if (action === 'save') await table.commit()
    else if (action === 'discard') table.discardAllPending()
    else if (action === 'resetEditing') table.resetEditing()
    else table.reset()
    if (action !== 'save') expect(onStateChange).toHaveBeenCalledTimes(1)
    expect(table.isRowEditing('0')).toBe(false)
    expect(table.getState().editing.activeCell).toBeUndefined()
    table.setPendingValue('0', 'name', 'later')
    table.cancelRowEdit('0')
    expect(table.getPendingValue('0', 'name')).toBe('later')
  },
)
