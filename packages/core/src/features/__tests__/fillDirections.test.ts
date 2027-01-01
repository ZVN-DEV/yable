import { expect, it } from 'vitest'
import { createTable } from '../../core/table'

const first = { startRow: 0, endRow: 0, startCol: 0, endCol: 0 }
function grid() {
  return createTable({
    data: [1, 2, 10, 14].map((n) => ({ n, locked: 0, other: 0 })),
    columns: [
      { accessorKey: 'n', editable: true },
      { accessorKey: 'locked', editable: false },
      { accessorKey: 'other', editable: true },
    ],
    onCommit: async () => ({ resolved: { '0': { n: 42 } } }),
  })
}
it('fills from pending edits and normalized commit results', async () => {
  const table = grid()
  table.setPendingValue('0', 'n', 20)
  table.fillRange(first, { ...first, endRow: 1 })
  expect(table.getPendingValue('1', 'n')).toBe(21)
  await table.commit()
  table.fillRange(first, { ...first, endRow: 1 })
  expect(table.getPendingValue('1', 'n')).toBe(43)
})
it('extends a sequence backwards in visual order', () => {
  const table = grid()
  table.fillRange({ ...first, startRow: 2, endRow: 3 }, { ...first, startRow: 3, endRow: 0 })
  expect(table.getAllPendingChanges()).toEqual({ '0': { n: 2 }, '1': { n: 6 } })
})
it('fills across locked columns without overwriting them', () => {
  const table = grid()
  table.fillRange(first, { ...first, endCol: 2 })
  expect(table.getAllPendingChanges()).toEqual({ '0': { other: 3 } })
})
it('clips before visiting cells and rejects disjoint or malformed sources', () => {
  const table = grid()
  table.fillRange({ ...first, startRow: -12, endRow: -1 }, first)
  table.fillRange({ ...first, startRow: NaN }, first)
  expect(table.hasPendingChanges()).toBe(false)
  table.fillRange(first, { ...first, startRow: -100, endRow: Number.MAX_SAFE_INTEGER })
  expect(table.getAllPendingChanges()).toEqual({ '1': { n: 2 }, '2': { n: 3 }, '3': { n: 4 } })
})
