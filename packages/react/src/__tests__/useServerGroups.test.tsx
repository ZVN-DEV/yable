import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useTable } from '../useTable'
import {
  useServerGroups,
  type ServerGroupFetchArgs,
  type ServerGroupPage,
} from '../hooks/useServerGroups'

type Invoice = { amount: number }
type Page = ServerGroupPage<Invoice>
const root: Page = {
  items: [
    { kind: 'group', key: 'A', label: 'Alice' },
    { kind: 'group', key: 'B', label: 'Bob' },
  ],
  totals: { scope: 'query', values: { amount: 300 } },
}
const row = (id: string, amount: number) => ({ kind: 'row' as const, id, data: { amount } })

function pending() {
  let resolve!: (page: Page) => void
  const promise = new Promise<Page>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

it('loads independent branches and drops both rows and subtotals immediately on filter change', async () => {
  const alice = pending()
  const bob = pending()
  const filtered = pending()
  const fetchData = vi.fn(async ({ path, globalFilter }: ServerGroupFetchArgs) => {
    if (globalFilter) return filtered.promise
    return path.length ? (path[0] === 'A' ? alice.promise : bob.promise) : root
  })
  const { result, rerender } = renderHook(
    (globalFilter: string) =>
      useServerGroups<Invoice>({
        query: {
          groupBy: ['customer'],
          globalFilter,
          sorting: [{ id: 'amount', desc: true }],
          measures: [{ columnId: 'amount', aggregate: 'sum' }],
          pivot: ['year'],
        },
        fetchData,
      }),
    { initialProps: '' },
  )
  await waitFor(() => expect(result.current.rows).toHaveLength(2))
  act(() => {
    void result.current.toggle(['A'])
    void result.current.toggle(['B'])
  })
  expect(result.current.branch(['A']).loading).toBe(true)
  expect(result.current.branch(['B']).loading).toBe(true)
  await act(async () =>
    bob.resolve({ items: [row('1', 200)], totals: { scope: 'group', values: { amount: 200 } } }),
  )
  expect(result.current.branch(['B']).totals?.values.amount).toBe(200)
  expect(result.current.rows).toHaveLength(3)
  expect(fetchData.mock.calls[1]?.[0]).toMatchObject({
    path: ['A'],
    pivot: ['year'],
    sorting: [{ id: 'amount', desc: true }],
  })
  rerender('overdue')
  expect(fetchData.mock.calls[1]?.[0].signal.aborted).toBe(true)
  expect(result.current.rows).toEqual([])
  expect(result.current.branch().totals).toBeUndefined()
  expect(result.current.branch(['B']).totals).toBeUndefined()
  await act(async () => {
    alice.resolve({ items: [row('stale', 100)] })
    filtered.resolve({ items: [root.items[0]!] })
  })
  expect(result.current.rows).toHaveLength(1)
  expect(result.current.branch(['A']).expanded).toBe(false)
  expect(fetchData).toHaveBeenCalledTimes(4)
})

it('deduplicates append requests and overlapping records, retries the failed cursor and caches collapsed paths', async () => {
  const more = pending()
  let tries = 0
  const fetchData = vi.fn(async ({ path, cursor }: ServerGroupFetchArgs): Promise<Page> => {
    if (!path.length) return root
    if (cursor === null)
      return {
        items: [row('one', 1)],
        nextCursor: 'c',
        totals: { scope: 'group', values: { amount: 5 } },
      }
    if (!tries++) throw new Error('offline')
    return more.promise
  })
  const { result } = renderHook(() => {
    const groups = useServerGroups<Invoice>({ query: { groupBy: ['customer'] }, fetchData })
    const table = useTable({
      data: groups.rows,
      getRowId: (item) => item.rowId,
      columns: [],
      manualGrouping: true,
      manualPagination: true,
      manualFiltering: true,
      manualSorting: true,
    })
    return { groups, table }
  })
  await waitFor(() => expect(result.current.groups.rows).toHaveLength(2))
  await act(() => result.current.groups.toggle(['A']))
  await act(() => result.current.groups.loadMore(['A']))
  expect(result.current.groups.branch(['A']).error).toEqual(new Error('offline'))
  act(() => {
    void result.current.groups.loadMore(['A'])
    void result.current.groups.loadMore(['A'])
  })
  expect(result.current.groups.branch(['A']).appending).toBe(true)
  expect(fetchData.mock.calls.map(([args]) => args.cursor)).toEqual([null, null, 'c', 'c'])
  await act(async () => more.resolve({ items: [row('one', 2), row('two', 3)] }))
  expect(result.current.groups.branch(['A']).totals?.values.amount).toBe(5)
  expect(result.current.groups.branch(['A']).error).toBeNull()
  expect(result.current.table.getRowModel().rows).toHaveLength(4)
  await act(() => result.current.groups.toggle(['A']))
  expect(result.current.groups.rows).toHaveLength(2)
  await act(() => result.current.groups.toggle(['A']))
  expect(result.current.groups.rows).toHaveLength(4)
  expect(fetchData).toHaveBeenCalledTimes(4)
})

it('invalidates a nested append on parent refresh without disturbing siblings', async () => {
  const stale = pending()
  const fetchData = vi.fn(async ({ path, cursor }: ServerGroupFetchArgs): Promise<Page> => {
    if (!path.length) return root
    if (path.length === 1) return { items: [{ kind: 'group', key: 0, label: 'Vendor' }] }
    if (cursor !== null) return stale.promise
    return {
      items: [row('same id', 55)],
      nextCursor: 'next',
      totals: { scope: 'page', values: { amount: 55 } },
    }
  })
  const { result } = renderHook(() =>
    useServerGroups<Invoice>({ query: { groupBy: ['customer', 'vendor'] }, fetchData }),
  )
  await waitFor(() => expect(result.current.rows).toHaveLength(2))
  for (const path of [['A'], ['B'], ['A', 0], ['B', 0]]) {
    await act(() => result.current.toggle(path))
  }
  expect(new Set(result.current.rows.map((item) => item.rowId)).size).toBe(6)
  act(() => {
    void result.current.loadMore(['A', 0])
  })
  await act(() => result.current.refresh(['A']))
  expect(fetchData.mock.calls[5]?.[0].signal.aborted).toBe(true)
  await act(async () => stale.resolve({ items: [row('late', 42)] }))
  expect(result.current.branch(['A', 0]).items).toHaveLength(0)
  expect(result.current.branch(['A', 0]).totals).toBeUndefined()
  expect(result.current.branch(['B', 0]).expanded).toBe(true)
  expect(result.current.rows).toHaveLength(5)
})

it('refetches on sort, column filter and source changes but not equivalent inline options', async () => {
  const fetchData = vi.fn(async (_args: ServerGroupFetchArgs) => root)
  const { rerender, result } = renderHook(
    ({ sourceKey, desc, value }) =>
      useServerGroups<Invoice>({
        query: {
          sourceKey,
          groupBy: ['customer'],
          sorting: [{ id: 'amount', desc }],
          columnFilters: [{ id: 'amount', value }],
        },
        fetchData: (args) => fetchData(args),
      }),
    { initialProps: { sourceKey: 'x', desc: true, value: 1 } },
  )
  await waitFor(() => expect(result.current.rows).toHaveLength(2))
  rerender({ sourceKey: 'x', desc: true, value: 1 })
  expect(fetchData).toHaveBeenCalledTimes(1)
  for (const props of [
    { sourceKey: 'x', desc: false, value: 1 },
    { sourceKey: 'x', desc: false, value: 2 },
    { sourceKey: 'y', desc: false, value: 2 },
  ]) {
    rerender(props)
    await waitFor(() => expect(result.current.rows).toHaveLength(2))
  }
  expect(fetchData).toHaveBeenCalledTimes(4)
})

it('aborts collapsed branches and unmounted requests even if the server ignores abort', async () => {
  const first = pending()
  const second = pending()
  let tries = 0
  const fetchData = vi.fn(async ({ path }: ServerGroupFetchArgs) =>
    path.length ? (tries++ ? second.promise : first.promise) : root,
  )
  const { result, unmount } = renderHook(() =>
    useServerGroups<Invoice>({ query: { groupBy: ['customer'] }, fetchData }),
  )
  await waitFor(() => expect(result.current.rows).toHaveLength(2))
  act(() => {
    void result.current.toggle(['A'])
  })
  await act(() => result.current.toggle(['A']))
  expect(fetchData.mock.calls[1]?.[0].signal.aborted).toBe(true)
  act(() => {
    void result.current.toggle(['A'])
  })
  await act(async () => first.resolve({ items: [row('stale', 123)] }))
  expect(result.current.rows).toHaveLength(2)
  expect(result.current.branch(['A']).loading).toBe(true)
  unmount()
  expect(fetchData.mock.calls[2]?.[0].signal.aborted).toBe(true)
})
