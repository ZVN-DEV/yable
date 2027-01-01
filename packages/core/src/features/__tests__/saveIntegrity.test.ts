import { expect, it, vi } from 'vitest'
import { createTable } from '../../core/table'
import { CommitError } from '../commits/CommitError'
import type { TableOptions } from '../../types'

const data = [
  { name: 'A', city: 'X' },
  { name: 'B', city: 'Y' },
]
type Item = (typeof data)[number]

function makeTable(options: Partial<TableOptions<Item>> = {}) {
  return createTable<Item>({
    data,
    columns: [
      {
        accessorKey: 'name',
        editConfig: { type: 'text', validate: (value) => (value ? null : 'Required') },
      },
      { accessorKey: 'city', editable: true },
    ],
    autoCommit: false,
    ...options,
  })
}

it('accepts manual edits and restores only the previous draft on Escape', async () => {
  const onCommit = vi.fn()
  const t = makeTable({ onCommit })
  t.startEditing('0', 'name')
  t.setPendingValue('0', 'name', 'accepted')
  t.commitEdit()
  expect(t.getPendingValue('0', 'name')).toBe('accepted')
  for (const id of ['0', '1']) {
    t.startEditing(id, 'name')
    t.setPendingValue(id, 'name', 'cancelled')
    t.cancelEdit()
  }
  expect(onCommit).not.toHaveBeenCalled()
  expect(t.getAllPendingChanges()).toEqual({ 0: { name: 'accepted' } })
  await t.commit()
  expect(onCommit).toHaveBeenCalledWith([expect.objectContaining({ value: 'accepted' })])
})

it('buffers a row and restores earlier drafts on row cancellation', async () => {
  const onCommit = vi.fn()
  const t = makeTable({ onCommit })
  t.startRowEditing('0')
  t.setPendingValue('0', 'name', 'accepted')
  t.commitRowEdit('0')
  t.startRowEditing('0')
  t.setPendingValue('0', 'name', 'cancelled')
  t.cancelRowEdit('0')
  expect(onCommit).not.toHaveBeenCalled()
  expect(t.getPendingValue('0', 'name')).toBe('accepted')
  await t.commit()
  expect(onCommit).toHaveBeenCalledTimes(1)
})

it('keeps newer drafts, including same-value revisions, after a failed save', async () => {
  let reject!: (err: Error) => void
  const t = makeTable({
    onCommit: () =>
      new Promise<void>((_, fail) => {
        reject = fail
      }),
  })
  t.setPendingValue('0', 'name', 'new')
  const saving = t.commit()
  t.setPendingValue('0', 'name', 'new')
  t.setPendingValue('1', 'name', 'other')
  reject(new Error('failed'))
  await saving
  expect(t.getAllPendingChanges()).toEqual({ 0: { name: 'new' }, 1: { name: 'other' } })
  expect(t.getCellStatus('0', 'name')).toBe('error')
})

it('blocks invalid cell, bulk and row saves', async () => {
  const onCommit = vi.fn()
  const t = makeTable({ autoCommit: true, onCommit })
  t.startEditing('0', 'name')
  t.setPendingValue('0', 'name', '')
  t.commitEdit()
  await t.commit()
  t.commitAllPending()
  t.startRowEditing('1')
  t.setPendingValue('1', 'name', null)
  t.commitRowEdit('1')
  expect(onCommit).not.toHaveBeenCalled()
  expect(t.isValid()).toBe(false)
})

it('uses a single patch for column-only saves and resolves replacement callbacks at retry', async () => {
  const first = vi.fn(() => {
    throw new Error('offline')
  })
  const second = vi.fn()
  const t = makeTable({ autoCommit: true, columns: [{ accessorKey: 'name', commit: first }] })
  t.startEditing('0', 'name')
  t.setPendingValue('0', 'name', 'new')
  t.commitEdit()
  expect(first).toHaveBeenCalledWith(expect.objectContaining({ value: 'new', row: data[0] }))
  t.setOptions((old) => ({ ...old, columns: [{ accessorKey: 'name', commit: second }] }))
  await t.retryCommit('0', 'name')
  expect(second).toHaveBeenCalledWith(expect.objectContaining({ value: 'new' }))
})

it('displays normalization until the next owner data refresh without mutating data', async () => {
  const t = makeTable({ onCommit: () => ({ resolved: { 0: { name: 'Trimmed' } } }) })
  t.setPendingValue('0', 'name', ' Trimmed ')
  await t.commit()
  expect(t.getCellStatus('0', 'name')).toBe('idle')
  expect(t.getCellRenderValue('0', 'name')).toBe('Trimmed')
  expect(data[0]?.name).toBe('A')
  t.setOptions((old) => ({ ...old, data: [{ name: 'Refetched', city: 'Boston' }] }))
  expect(t.getCellRenderValue('0', 'name')).toBe('Refetched')
})

it('keeps column overrides single and table saves batched, with hooks only on save', async () => {
  const hook = vi.fn()
  const column = vi.fn()
  const onCommit = vi.fn()
  const t = makeTable({
    columns: [
      { accessorKey: 'name', commit: column, editConfig: { type: 'text', commit: hook } },
      { accessorKey: 'city' },
    ],
    onCommit,
  })
  for (const id of ['0', '1']) {
    t.startEditing(id, 'name')
    t.setPendingValue(id, 'name', 'Name')
    t.commitEdit()
    t.setPendingValue(id, 'city', 'City')
  }
  expect(hook).not.toHaveBeenCalled()
  await t.commit()
  expect(hook).toHaveBeenCalledTimes(2)
  expect(column).toHaveBeenCalledTimes(2)
  expect(column).toHaveBeenCalledWith(expect.objectContaining({ rowId: '0', value: 'Name' }))
  expect(onCommit).toHaveBeenCalledTimes(1)
  expect(onCommit.mock.calls[0]?.[0]).toHaveLength(2)
})

it('aborts only the superseded patch and excludes it from a later batch retry', async () => {
  let reject!: (err: Error) => void
  const signals: AbortSignal[] = []
  const t = makeTable({
    rowCommitRetryMode: 'batch',
    onCommit: (patches) => {
      signals.push(...patches.map((patch) => patch.signal))
      return new Promise<void>((_, fail) => {
        reject = fail
      })
    },
  })
  t.setPendingValue('0', 'name', 'first')
  t.setPendingValue('0', 'city', 'city')
  const first = t.commit()
  const onCommit = vi.fn()
  t.setOptions((old) => ({ ...old, onCommit }))
  t.setPendingValue('0', 'name', 'newer')
  await t.commit()
  expect(signals.map((signal) => signal.aborted)).toEqual([true, false])
  reject(new Error('old batch failed'))
  await first
  expect(t.getCellStatus('0', 'name')).toBe('idle')
  expect(t.getCellStatus('0', 'city')).toBe('error')
  await t.retryCommit('0', 'city')
  expect(onCommit).toHaveBeenLastCalledWith([expect.objectContaining({ columnId: 'city' })])
})

it('retries the failed row as a batch through the latest table handler', async () => {
  const t = makeTable({
    rowCommitRetryMode: 'batch',
    onCommit: () => {
      throw new CommitError({ 0: { name: 'failed' } })
    },
  })
  t.setPendingValue('0', 'name', 'N')
  t.setPendingValue('0', 'city', 'C')
  t.setPendingValue('1', 'city', 'another row')
  await t.commit()
  expect(t.getCellStatus('1', 'city')).toBe('idle')
  expect(t.getCellStatus('0', 'city')).toBe('error')
  const onCommit = vi.fn()
  t.setOptions((old) => ({ ...old, onCommit }))
  await t.retryCommit('0', 'name')
  expect(onCommit.mock.calls[0]?.[0]).toHaveLength(2)
})
