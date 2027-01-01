import { expect, it } from 'vitest'
import { createTable } from '../../core/table'
import { exportToJson, exportToCsv } from '../export'

it('distinguishes page, matching, selected and loaded data across export methods', () => {
  const t = createTable({
    data: [{ name: 'Alpha' }, { name: 'Alpine' }, { name: 'Beta' }],
    columns: [{ accessorKey: 'name', header: 'Name' }],
    initialState: {
      rowSelection: { '0': true, '2': true },
      pagination: { pageIndex: 1, pageSize: 1 },
      globalFilter: 'Al',
    },
  })
  for (const [scope, values] of Object.entries({
    page: ['Alpine'],
    filtered: ['Alpha', 'Alpine'],
    selected: ['Alpha', 'Beta'],
    loaded: ['Alpha', 'Alpine', 'Beta'],
  }) as ['page' | 'filtered' | 'selected' | 'loaded', string[]][]) {
    expect(JSON.parse(t.exportData({ scope }))).toEqual(values.map((name) => ({ name })))
    expect(JSON.parse(exportToJson(t, { scope }))).toEqual(values.map((Name) => ({ Name })))
    expect(exportToCsv(t, { scope, bom: false })).toBe(['Name', ...values].join('\n'))
  }
  expect(t.exportData({ columns: [], format: 'csv' }).trim()).toBe('')
  expect(JSON.parse(t.exportData({ columns: [] }))).toEqual([{}])
})
