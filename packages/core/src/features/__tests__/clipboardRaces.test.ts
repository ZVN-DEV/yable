import { expect, it } from 'vitest'
import { createTable } from '../../core/table'
import { prepareClipboardCut, prepareClipboardPaste } from '../clipboard'

function makeGrid(reject = false) {
  const t = createTable({
    data: [
      { a: 'old', b: 'B' },
      { a: 'two', b: 'C' },
    ],
    columns: [
      { accessorKey: 'a', editable: true },
      { accessorKey: 'b', editable: true },
    ],
    onCommit: async () => {
      if (reject) throw new Error('not accepted')
      return { resolved: { '0': { a: 'normalized' } } }
    },
  })
  t.setFocusedCell({ rowIndex: 0, columnIndex: 0 })
  return t
}
it.each([false, true])('copies the visible value after a save (rejected: %s)', async (reject) => {
  const t = makeGrid(reject)
  t.setPendingValue('0', 'a', 'new')
  await t.commit()
  const value = reject ? 'new' : 'normalized'
  expect(t.getCellRenderValue('0', 'a')).toBe(value)
  expect(t.copyToClipboard()).toBe(value)
  const cut = prepareClipboardCut(t)
  t.setPendingValue('0', 'a', 'more recent')
  cut?.commit()
  expect(t.getPendingValue('0', 'a')).toBe('more recent')
})
it('does not partially replay an async paste over newer drafts, commits or replaced data', async () => {
  const t = makeGrid()
  const paste = prepareClipboardPaste(t)
  t.setPendingValue('1', 'b', 'newer')
  paste?.('1\t2\n3\t4')
  expect(t.getAllPendingChanges()).toEqual({ '1': { b: 'newer' } })
  const paste2 = prepareClipboardPaste(t)
  t.setPendingValue('0', 'a', 'draft')
  await t.commit()
  paste2?.('stale')
  expect(t.getCellRenderValue('0', 'a')).toBe('normalized')
  const paste3 = prepareClipboardPaste(t)
  t.setOptions((prev) => ({ ...prev, data: [{ a: 'different', b: 'record' }] }))
  paste3?.('stale')
  expect(t.getCellRenderValue('0', 'a')).toBe('different')
})
it('keeps untouched edits and consumes the prepared gesture only once', () => {
  const t = makeGrid()
  const paste = prepareClipboardPaste(t)
  t.setPendingValue('0', 'b', 'unrelated')
  paste?.('received')
  paste?.('older')
  expect(t.getAllPendingChanges()).toEqual({ '0': { a: 'received', b: 'unrelated' } })
})
