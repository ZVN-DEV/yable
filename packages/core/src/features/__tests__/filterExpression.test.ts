import { expect, it, vi } from 'vitest'
import { createTable } from '../../core/table'
import {
  createExpressionFilter,
  serializeFilterExpression,
  parseFilterExpression,
  type FilterGroup,
} from '../filterExpression'

const expression: FilterGroup = {
  logic: 'and',
  children: [
    {
      logic: 'or',
      children: [
        { columnId: 'status', operator: 'equals', value: 'overdue' },
        { columnId: 'status', operator: 'equals', value: 'disputed' },
      ],
    },
    { columnId: 'owner', operator: 'equals', value: 'me' },
  ],
}

it('round trips nested groups, prunes missing fields and rejects malformed payloads', () => {
  const json = serializeFilterExpression(expression)
  expect(parseFilterExpression(json)).toEqual(expression)
  expect(parseFilterExpression(json, ['owner'])).toEqual({
    logic: 'and',
    children: [expression.children[1]],
  })
  expect(parseFilterExpression(json, [])).toEqual({ logic: 'and', children: [] })
  expect(() => parseFilterExpression(json.replace('equals', 'unknown'))).toThrow()
  expect(() => parseFilterExpression('{"version":99}')).toThrow()
})

it('applies (overdue OR disputed) AND owned by me', () => {
  const data = [
    { status: 'Overdue', owner: 'me' },
    { status: 'disputed', owner: 'other' },
    { status: 'closed', owner: 'me' },
    { status: 'disputed', owner: 'me' },
  ]
  const table = createTable({
    data,
    columns: [{ accessorKey: 'status' }, { accessorKey: 'owner' }],
    state: { globalFilter: serializeFilterExpression(expression) },
    globalFilterFn: createExpressionFilter(expression),
  })
  expect(table.getRowModel().rows.map((row) => row.index)).toEqual([0, 3])
})

it.each([
  ['before', '2025-05-02', [0]],
  ['on', '2025-05-02', [1]],
  ['after', '2025-05-01', [1]],
  ['isNull', undefined, [2]],
  ['isNotNull', undefined, [0, 1, 3, 4]],
] as const)(
  'handles %s with UTC dates and distinct empty, invalid and null values',
  (operator, value, expected) => {
    const data = ['2025-05-01', new Date('2025-05-02T14:00:00Z'), null, '', '2025-02-30'].map(
      (due) => ({ due }),
    )
    const table = createTable({
      data,
      columns: [{ accessorKey: 'due' }],
      state: { globalFilter: 'active' },
      globalFilterFn: createExpressionFilter({
        logic: 'and',
        children: [{ columnId: 'due', operator, value }],
      }),
    })
    expect(table.getRowModel().rows.map((row) => row.index)).toEqual(expected)
  },
)

it('does not coerce blanks or nulls to zero in numeric comparisons', () => {
  const data = ['', '  ', null, 0, -2, 2].map((amount) => ({ amount }))
  const table = createTable({
    data,
    columns: [{ accessorKey: 'amount' }],
    state: { globalFilter: 'active' },
    globalFilterFn: createExpressionFilter({
      logic: 'and',
      children: [{ columnId: 'amount', operator: 'lte', value: '0' }],
    }),
  })
  expect(table.getRowModel().rows.map((row) => row.index)).toEqual([3, 4])
})

it('evaluates a rejected row once, honors disabled fields, and picks up replacement accessors', () => {
  const read = vi.fn(() => 'other')
  const table = createTable({
    data: [{ owner: 'me', status: 'overdue' }],
    columns: [
      { id: 'owner', accessorFn: read },
      { accessorKey: 'status' },
      { id: 'extra', accessorFn: read },
    ],
    state: { globalFilter: 'active' },
    globalFilterFn: createExpressionFilter(expression),
  })
  expect(table.getRowModel().rows).toHaveLength(0)
  expect(read).toHaveBeenCalledTimes(1)
  table.setOptions((prev) => ({
    ...prev,
    columns: [{ accessorKey: 'owner' }, { accessorKey: 'status' }],
  }))
  expect(table.getRowModel().rows).toHaveLength(1)
  table.setOptions((prev) => ({
    ...prev,
    columns: [
      { id: 'owner', accessorFn: read, enableGlobalFilter: false },
      { accessorKey: 'status' },
    ],
  }))
  expect(table.getRowModel().rows).toHaveLength(1)
  expect(read).toHaveBeenCalledTimes(1)
})
