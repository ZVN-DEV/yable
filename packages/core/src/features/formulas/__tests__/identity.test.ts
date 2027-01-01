import { expect, it, vi } from 'vitest'
import { createTable } from '../../../core/table'
import { FormulaEngine } from '../engine'

function sheet() {
  return createTable({
    data: [
      { id: 'a_b', raw: 2, c: '=A1+1', b_c: 'plain' },
      { id: 'a', raw: 10, c: 'plain', b_c: '=B1+A2' },
      { id: 'a%5Fb', raw: 20, c: '=A3', b_c: 'plain' },
    ],
    columns: [{ accessorKey: 'raw' }, { accessorKey: 'c' }, { accessorKey: 'b_c' }],
    getRowId: (row) => row.id,
    enableUndoRedo: true,
  })
}

it('keeps underscore and percent-bearing cell IDs independent through graph evaluation and deletion', () => {
  const table = sheet()
  table.setFormula('a', 'b_c', '=B1+A2')
  table.setFormula('a_b', 'c', '=A1+1')
  table.setFormula('a%5Fb', 'c', '=A3')
  table.evaluateFormulas()
  expect(table.getFormula('a', 'b_c')).toBe('=B1+A2')
  expect(table.getState().formulas.computedValues).toEqual({
    a_b_c: 13,
    'a%5Fb_c': 3,
    'a%255Fb_c': 20,
  })
  expect(table.getCellRenderValue('a_b', 'c')).toBe(3)
  expect(table.getPendingValue('a_b', 'c')).toBe(3)
  expect(table.getRow('a_b').getAllCells()[1]!.getValue()).toBe(3)
  expect(table.getRow('a').getAllCells()[2]!.getValue()).toBe(13)
  table.setFormula('a', 'b_c', '')
  expect(table.getFormula('a_b', 'c')).toBe('=A1+1')
  expect(table.getCellRenderValue('a', 'b_c')).toBe('=B1+A2')
  expect(table.hasPendingChanges()).toBe(false)
  expect(table.canUndo()).toBe(false)
})

it('rebuilds references against new source rows without publishing standalone calculations', () => {
  const table = sheet()
  const notify = vi.spyOn(table, 'setState')
  const engine = new FormulaEngine(table)
  engine.setFormula('a_b', 'c', '=A1+1')
  table.setOptions((old) => ({
    ...old,
    data: old.data.map((row) => ({ ...row, raw: row.raw * 2 })),
  }))
  engine.setFormula('a', 'b_c', '=B1+A2')
  expect(engine.getComputedValue('a', 'b_c')).toBe(25)
  table.setOptions((old) => ({ ...old, data: [...old.data].reverse() }))
  engine.evaluateAll()
  expect(engine.getComputedValue('a_b', 'c')).toBe(41)
  expect(notify).not.toHaveBeenCalled()
  expect(table.getState().formulas.computedValues).toEqual({})
})

it('resets registrations as well as results without executing raw source text', () => {
  const table = sheet()
  table.setFormula('a_b', 'c', '=B1')
  table.reset()
  expect(table.getFormula('a_b', 'c')).toBeUndefined()
  table.evaluateFormulas()
  expect(table.getState().formulas.errors).toEqual({})
  expect(table.getState().formulas.computedValues).toEqual({})
  expect(table.getRow('a_b').getAllCells()[1]!.getValue()).toBe('=A1+1')
})
