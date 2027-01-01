import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useTable } from '../../useTable'
import { useSavedViews, type SavedView } from '../useSavedViews'

const storage = window.sessionStorage
const data = [{ name: 'private row', amount: 10 }]
const columns = [{ accessorKey: 'name' as const }, { accessorKey: 'amount' as const }]

afterEach(() => storage.clear())

it('keeps two hooks in sync without publishing failed writes', () => {
  const first = setup()
  const second = setup()
  act(() => {
    first.result.current.saveView('Team')
  })
  expect(second.result.current.views[0]?.name).toBe('Team')
  const readOnly = setup({
    getItem: storage.getItem.bind(storage),
    setItem() {
      throw new Error('quota exceeded')
    },
    removeItem: vi.fn(),
    key: vi.fn(),
    clear: vi.fn(),
    length: 1,
  })
  act(() => {
    expect(readOnly.result.current.deleteView('Team')).toBe(false)
  })
  expect(first.result.current.views).toHaveLength(1)
})

function setup(storage = window.sessionStorage) {
  return renderHook(
    ({ key, source, filters, removed }) => {
      const table = useTable({ data, columns: removed ? columns.slice(1) : columns })
      return {
        table,
        ...useSavedViews({ table, key, storage, dataSourceId: source, includeFilters: filters }),
      }
    },
    {
      initialProps: {
        key: 'orders',
        source: undefined as string | undefined,
        filters: false,
        removed: false,
      },
    },
  )
}

it('saves named layout snapshots without row content, selection, drafts or filters', () => {
  const { result } = setup()
  const { table } = result.current
  act(() => {
    table.setColumnSizing({ amount: 134 })
    table.setRowSelection({ secret: true })
    table.setPendingValue('0', 'name', 'private draft')
    table.setGlobalFilter('private search')
    table.setColumnFilters([{ id: 'name', value: 'private filter' }])
    expect(result.current.saveView('  Budget ')).toBe(true)
    expect(result.current.saveView('Other')).toBe(true)
    expect(result.current.saveView(' ')).toBe(false)
  })
  expect(storage.getItem('orders')).not.toMatch(/private|secret|editing|rowSelection|Filter/)
  expect(result.current.views.map((v) => v.name)).toEqual(['Budget', 'Other'])
  act(() => {
    table.setGlobalFilter('current')
    table.setColumnSizing({})
    expect(result.current.applyView('Budget')).toBe(true)
  })
  expect(table.getState().columnSizing).toEqual({ amount: 134 })
  expect(table.getState().globalFilter).toBe('current')
  act(() => {
    result.current.saveView('Budget')
    result.current.deleteView('Other')
  })
  expect(result.current.views).toHaveLength(1)
  expect(result.current.applyView('Other')).toBe(false)
})

it('isolates personal and source scopes and prunes removed columns from opted-in filters and layout', () => {
  const { result, rerender } = setup()
  const scope = { key: 'me', source: 'orders', filters: true, removed: false }
  rerender(scope)
  const { table } = result.current
  act(() => {
    table.setColumnOrder(['amount', 'name'])
    table.setColumnPinning({ left: ['name'], right: ['amount'] })
    table.setColumnVisibility({ name: false })
    table.setColumnSizing({ name: 134 })
    table.setSorting([{ id: 'name', desc: true }])
    table.setGrouping(['name'])
    table.setColumnFilters([
      { id: 'name', value: 'Ada' },
      { id: 'amount', value: [1, 10] },
    ])
    table.setGlobalFilter('invoice')
    result.current.saveView('Personal')
    table.setGlobalFilter('')
  })
  rerender({ ...scope, source: 'expenses' })
  expect(result.current.views).toEqual([])
  rerender({ ...scope, key: 'other' })
  expect(result.current.views).toEqual([])
  rerender({ ...scope, removed: true })
  act(() => {
    expect(result.current.applyView('Personal')).toBe(true)
  })
  expect(table.getState()).toMatchObject({
    columnOrder: ['amount'],
    columnPinning: { left: [], right: ['amount'] },
    columnVisibility: {},
    columnSizing: {},
    grouping: [],
    sorting: [],
    globalFilter: 'invoice',
    columnFilters: [{ id: 'amount', value: [1, 10] }],
  })
})

it('validates migrations and ignores malformed or incompatible data', () => {
  storage.setItem('old', JSON.stringify({ version: 1, views: ['legacy'] }))
  const migrate = vi.fn((): SavedView[] => [])
  const { result, rerender } = renderHook(
    ({ key, version }) => {
      const table = useTable({ data, columns })
      return useSavedViews({ table, key, version, storage, migrate })
    },
    { initialProps: { key: 'old', version: 2 } },
  )
  expect(migrate).toHaveBeenCalledWith(['legacy'], 1, 2)
  act(() => {
    result.current.saveView('New')
  })
  const view = result.current.views[0]!
  storage.setItem(
    'bad',
    JSON.stringify({ version: 2, views: [null, { name: 'bad', state: { sorting: 1 } }, view] }),
  )
  rerender({ key: 'bad', version: 2 })
  expect(result.current.views).toEqual([view])
  migrate.mockReturnValue([{ ...view, name: 'Migrated' }])
  rerender({ key: 'bad', version: 3 })
  expect(result.current.views[0]?.name).toBe('Migrated')
  act(() => {
    result.current.saveView('Copy')
  })
  expect(JSON.parse(storage.getItem('bad')!)).toMatchObject({
    version: 3,
    views: [{ name: 'Migrated' }, { name: 'Copy' }],
  })
  storage.setItem('corrupt', '{')
  rerender({ key: 'corrupt', version: 2 })
  expect(result.current.views).toEqual([])
  migrate.mockImplementation(() => {
    throw new Error('incompatible')
  })
  rerender({ key: 'old', version: 3 })
  expect(result.current.views).toEqual([])
})
