import { act, render, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Pagination } from '../components/Pagination'
import { useServerTable } from '../hooks/useServerTable'
import { useTablePersistence } from '../hooks/useTablePersistence'
import { useTable } from '../useTable'
import { YableProvider, useYableDefaults } from '../YableProvider'

const row = { id: '1', name: 'original', status: 'active' }
const columns = [{ accessorKey: 'name' as const, header: 'Name' }]

function setup() {
  const requests: {
    resolve: (value: Partial<typeof row>) => void
    reject: (reason: Error) => void
    signal: AbortSignal
  }[] = []
  const hook = renderHook(() =>
    useServerTable<typeof row>({
      columns,
      initialRows: [row],
      initialRowCount: 1000,
      initialPagination: { pageIndex: 2, pageSize: 50 },
      autoLoad: false,
      fetchData: async () => ({ rows: [{ ...row, name: 'fresh' }] }),
      updateRow: ({ signal }) =>
        new Promise<Partial<typeof row>>((resolve, reject) => {
          requests.push({ resolve, reject, signal })
        }),
    }),
  )
  return { ...hook, requests }
}

it.each(['resolve', 'reject'])('ignores a stale %s after a newer successful save', async (kind) => {
  const { result, requests } = setup()
  act(() => {
    void result.current.updateRow('1', { name: 'first' })
    void result.current.updateRow('1', { name: 'second' })
  })
  await act(async () => requests[1]!.resolve({ name: 'confirmed' }))
  await act(async () => {
    if (kind === 'resolve') requests[0]!.resolve(row)
    else requests[0]!.reject(new Error('late'))
  })
  expect(result.current.rows[0]?.name).toBe('confirmed')
  expect(result.current.error).toBeNull()
  expect(requests[0]!.signal.aborted).toBe(true)
})

it('rebases a failed field without discarding a concurrent successful field', async () => {
  const { result, requests } = setup()
  act(() => {
    void result.current.updateRow('1', { name: 'pending' })
  })
  act(() => {
    void result.current.updateRow('1', { status: 'inactive' })
  })
  await act(async () => requests[1]!.resolve({ ...row, status: 'inactive' }))
  expect(result.current.rows[0]?.name).toBe('pending')
  await act(async () => requests[0]!.reject(new Error('failed')))
  expect(result.current.rows[0]).toEqual({ ...row, status: 'inactive' })
})

it('retires pending writes on replacement and unmount', async () => {
  const { result, requests, unmount } = setup()
  act(() => {
    void result.current.updateRow('1', { name: 'pending' })
  })
  await act(() => result.current.refresh())
  await act(async () => requests[0]!.resolve(row))
  expect(result.current.rows[0]?.name).toBe('fresh')
  act(() => {
    void result.current.updateRow('1', { name: 'pending' })
  })
  unmount()
  expect(requests.every(({ signal }) => signal.aborted)).toBe(true)
})

it('uses server totals and returns to page one on a query change', () => {
  const { result } = setup()
  const { container } = render(<Pagination table={result.current.table} />)
  expect(container.textContent).toContain('101–150 of 1000')
  act(() => result.current.table.setGlobalFilter('a'))
  expect(result.current.pagination.pageIndex).toBe(0)
})

it('isolates controlled state and pending saves by scope, including clear', () => {
  vi.useFakeTimers()
  const localStorage = window.sessionStorage
  try {
    localStorage.setItem('B', JSON.stringify({ version: 0, state: { columnOrder: ['name'] } }))
    const { result, rerender } = renderHook(
      ({ key, version }) => {
        const persistence = useTablePersistence({ key, version, storage: localStorage })
        const table = useTable({ data: Array(30).fill(row), columns, ...persistence })
        return { persistence, table }
      },
      { initialProps: { key: 'A', version: 0 } },
    )
    act(() => result.current.table.nextPage())
    expect(result.current.table.getState().pagination.pageIndex).toBe(1)
    act(() => result.current.table.setColumnVisibility({ name: false }))
    rerender({ key: 'B', version: 0 })
    vi.runAllTimers()
    expect(result.current.table.getState().columnVisibility).toEqual({})
    expect(result.current.table.getState().columnOrder).toEqual(['name'])
    expect(JSON.parse(localStorage.getItem('B')!).state.columnOrder).toEqual(['name'])
    rerender({ key: 'B', version: 1 })
    expect(result.current.table.getState().columnOrder).toEqual([])
    act(() => {
      result.current.table.setColumnVisibility({ name: false })
      result.current.persistence.clearPersistedState()
    })
    vi.runAllTimers()
    expect(localStorage.getItem('B')).toBeNull()
  } finally {
    localStorage.removeItem('A')
    localStorage.removeItem('B')
    vi.useRealTimers()
  }
})

it('applies nested defaults under explicit provider props', () => {
  const { result } = renderHook(useYableDefaults, {
    wrapper: ({ children }) => (
      <YableProvider
        tableProps={{ density: 'condensed', ariaLabel: 'Orders', striped: true }}
        striped={false}
      >
        {children}
      </YableProvider>
    ),
  })
  expect(result.current.tableProps).toEqual({
    density: 'condensed',
    ariaLabel: 'Orders',
    striped: false,
  })
})
