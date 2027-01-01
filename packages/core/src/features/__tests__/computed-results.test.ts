import { expect, it, vi } from 'vitest'
import { createTable } from '../../core/table'
import { PivotEngine } from '../pivot'
import { extractReferences } from '../formulas/cellRef'

function sheet(onEditCommit = vi.fn()) {
  return createTable({
    data: [{ a: 1, b: 2, c: 0 }],
    columns: [
      { accessorKey: 'a' },
      { accessorKey: 'b', editable: false },
      { accessorKey: 'c', editable: false },
    ],
    enableUndoRedo: true,
    getRowId: () => 'r',
    onEditCommit,
  })
}

it.each([true, false])(
  'recalculates independently of registration order (reverse: %s)',
  (reverse) => {
    const save = vi.fn()
    const table = sheet(save)
    const formulas = [
      ['b', '=A1+1'],
      ['c', '=B1+1'],
    ] as const
    for (const [field, formula] of reverse ? [...formulas].reverse() : formulas) {
      table.setFormula('r', field, formula)
    }
    expect(table.canUndo()).toBe(false)
    expect(table.hasPendingChanges()).toBe(false)
    table.setPendingValue('r', 'a', 10)
    table.evaluateFormulas()
    expect(table.getRow('r').getAllCells()[2]!.getValue()).toBe(12)
    table.commitAllPending()
    expect(save).toHaveBeenCalledWith({ r: { a: 10 } })
  },
)

it('recovers after breaking a cycle and deleting a formula', () => {
  const table = sheet()
  table.setFormula('r', 'b', '=C1+1')
  table.setFormula('r', 'c', '=B1+1')
  table.evaluateFormulas()
  expect(table.getState().formulas.errors).toEqual({ r_b: '#CIRCULAR!', r_c: '#CIRCULAR!' })
  table.setFormula('r', 'b', '=A1+3')
  table.evaluateFormulas()
  expect(table.getState().formulas.errors).toEqual({})
  expect(table.getState().formulas.computedValues.r_c).toBe(5)
  table.setFormula('r', 'b', '')
  table.evaluateFormulas()
  expect(table.getState().formulas.computedValues).toEqual({ r_c: 3 })
})

it('clips ranges before expansion and ignores quoted references', () => {
  expect(() => extractReferences('=SUM(A1:A40000,A1:A40000)')).toThrow(/reference count/)
  expect(() => extractReferences('=' + ' '.repeat(10000) + 'A1')).toThrow(/length/)
  const table = sheet()
  table.setFormula('r', 'c', '=SUM(A1:A9999999999999)')
  expect(table.getState().formulas.computedValues.r_c).toBe(1)
  table.setFormula('r', 'c', '="C1"')
  expect(table.getState().formulas.computedValues.r_c).toBe('C1')
  table.setFormula('r', 'c', '=' + '-'.repeat(300) + '1')
  expect(table.getState().formulas.errors.r_c).toMatch(/depth/)
})

it('accepts a measure that is not displayed as a table column', () => {
  const table = createTable({
    data: [{ n: 1 }, { n: 2 }],
    columns: [],
    pivotConfig: {
      rowFields: [],
      columnFields: [],
      valueFields: [{ field: 'n', aggregation: 'sum' }],
    },
  })
  expect(table.getPivotRowModel().rows[0]!.original).toMatchObject({ pivot_val_n: 3 })
})

it('passes matching table rows with source identity to pivot aggregators', () => {
  const data = [{ n: 1 }, { n: 2 }]
  const custom = vi.fn((_id, leaves, children) => [leaves, children])
  const table = createTable({
    data,
    columns: [{ accessorKey: 'n' }],
    pivotConfig: {
      rowFields: [],
      columnFields: [{ field: 'n' }],
      valueFields: [{ field: 'n', aggregation: custom }],
    },
  })
  table.getPivotRowModel()
  expect(custom).toHaveBeenCalledTimes(2)
  const row = table.getCoreRowModel().rows[1]!
  expect(custom.mock.calls[1]![1][0]).toBe(row)
  expect(custom.mock.calls[1]![2][0]).toBe(row)
})

it('reads each column dimension once even with 64 categories and grand totals', () => {
  const data = Array.from({ length: 12000 }, (_, i) => ({ group: i % 12, category: i % 64, n: 1 }))
  let reads = 0
  const engine = new PivotEngine(
    data,
    {
      rowFields: [{ field: 'group' }],
      columnFields: [{ field: 'category' }],
      valueFields: [{ field: 'n', aggregation: 'sum' }],
      showGrandTotal: true,
    },
    (item, field) => {
      if (field === 'category') reads++
      return item[field as keyof typeof item]
    },
  )
  const { rows, columns } = engine.generateModel()
  expect(reads).toBe(data.length)
  expect(columns).toHaveLength(64)
  expect(rows).toHaveLength(13)
  expect(rows[12]!.values.pivot_0_n).toBe(188)
  expect(rows[0]!.values.pivot_1_n).toBeNull()
})

it('keeps repeated measures distinct and supplies matching rows to custom functions', () => {
  const data = [{ n: 1 }, { n: 2 }]
  const engine = new PivotEngine(
    data,
    {
      rowFields: [],
      columnFields: [],
      valueFields: [
        { field: 'n', aggregation: 'sum' },
        { field: 'n', aggregation: 'mean' },
        {
          field: 'n',
          aggregation: (id, leaves, children) => {
            expect(leaves.map((row) => row.original)).toEqual(data)
            return children.map((row) => row.getValue(id))
          },
        },
      ],
    },
    (row) => row.n,
  )
  expect(Object.values(engine.generateRows()[0]!.values)).toEqual([3, 1.5, [1, 2]])
})

it('buckets typed paths once and preserves missing groups and subtotals', () => {
  const data = ['x_y', 'x', 1, '1', null, ''].map((a, i) => ({
    a,
    b: i === 1 ? 'y_z' : 'z',
    n: i + 1,
  }))
  let reads = 0
  const engine = new PivotEngine(
    data,
    {
      rowFields: [{ field: 'a' }, { field: 'b' }],
      columnFields: [{ field: 'a' }, { field: 'b' }],
      valueFields: [{ field: 'n', aggregation: 'sum' }],
      showRowSubtotals: true,
      showColumnSubtotals: true,
      showGrandTotal: true,
    },
    (row, field) => {
      if (field !== 'n') reads++
      return row[field as keyof typeof row]
    },
  )
  const rows = engine.generateRows()
  expect(reads).toBeLessThanOrEqual(data.length * 4)
  expect(new Set(rows.map((row) => row.id)).size).toBe(19)
  expect(Object.values(rows[18]!.values).sort((a, b) => Number(a) - Number(b))).toEqual([
    1, 2, 3, 4, 5, 6, 21,
  ])
  expect(Object.values(rows[0]!.values).filter((v) => v === null)).toHaveLength(5)
  expect(rows[2]!.values).toEqual(rows[0]!.values)
})
