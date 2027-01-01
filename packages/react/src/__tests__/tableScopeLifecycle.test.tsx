import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useTable } from '../useTable'
import { useTablePersistence } from '../hooks/useTablePersistence'
import { useServerTable } from '../hooks/useServerTable'

const data = [{ id: 'r', label: 'old' }]
const columns = [{ accessorKey: 'label' as const }]

afterEach(() => {
  vi.useRealTimers()
  sessionStorage.removeItem('scope-a')
  sessionStorage.removeItem('scope-b')
})

it('uses the active persistence baseline for slice and table resets', () => {
  vi.useFakeTimers()
  sessionStorage.setItem(
    'scope-a',
    JSON.stringify({ version: 0, state: { columnVisibility: { label: false } } }),
  )
  const { result, rerender } = renderHook(
    ({ key }) => {
      const { initialState, state, onStateChange } = useTablePersistence({
        key,
        storage: sessionStorage,
      })
      return useTable({ data, columns, initialState, state, onStateChange })
    },
    { initialProps: { key: 'scope-a' } },
  )
  expect(result.current.getColumn('label')!.getIsVisible()).toBe(false)
  rerender({ key: 'scope-b' })
  act(() => result.current.resetColumnVisibility())
  expect(result.current.getState().columnVisibility).toEqual({})
  act(() => result.current.reset())
  act(() => vi.runAllTimers())
  expect(JSON.parse(sessionStorage.getItem('scope-b')!).state.columnVisibility).toEqual({})
})

it('aborts outstanding commits and prevents writes from retired persistence callbacks', async () => {
  vi.useFakeTimers()
  let signal: AbortSignal | undefined
  let finish!: () => void
  const { result, unmount } = renderHook(() => {
    const persistence = useTablePersistence({ key: 'scope-a', storage: sessionStorage })
    const table = useTable({
      ...persistence,
      data,
      columns,
      getRowId: (row) => row.id,
      onCommit: (patches) =>
        new Promise<void>((resolve) => {
          signal = patches[0]!.signal
          finish = resolve
        }),
    })
    return { table, persistence }
  })
  const { table, persistence } = result.current
  act(() => {
    table.setPendingValue('r', 'label', 'new')
    void table.commit()
  })
  unmount()
  expect(signal?.aborted).toBe(true)
  await act(async () => {
    finish()
  })
  persistence.onStateChange((old) => old)
  vi.runAllTimers()
  expect(sessionStorage.getItem('scope-a')).toBeNull()
})

it('drops removed callbacks and preserves ordinary initial state across rerenders', () => {
  const callback = vi.fn()
  const { result, rerender } = renderHook(
    ({ controlled }) =>
      useTable({
        data,
        columns,
        initialState: { globalFilter: controlled ? 'first' : 'second' },
        ...(controlled ? { onGlobalFilterChange: callback } : {}),
      }),
    { initialProps: { controlled: true } },
  )
  const before = result.current
  rerender({ controlled: false })
  expect(result.current).toBe(before)
  act(() => result.current.setGlobalFilter('next'))
  expect(callback).not.toHaveBeenCalled()
  expect(result.current.getState().globalFilter).toBe('next')
  act(() => result.current.resetGlobalFilter())
  expect(result.current.getState().globalFilter).toBe('first')
})

it.each(['resolve', 'reject', 'absent', 'early'])(
  'rebases writes begun after a replacement fetch (%s)',
  async (mode) => {
    let fetch!: (value: { rows: typeof data }) => void
    let save!: (value: (typeof data)[number]) => void
    let fail!: (error: Error) => void
    let signal!: AbortSignal
    const { result } = renderHook(() =>
      useServerTable<(typeof data)[number]>({
        initialRows: data,
        columns,
        autoLoad: false,
        fetchData: () =>
          new Promise((resolve) => {
            fetch = resolve
          }),
        updateRow: (args) =>
          new Promise((resolve, reject) => {
            signal = args.signal
            save = resolve
            fail = reject
          }),
      }),
    )
    act(() => {
      void result.current.refresh()
      void result.current.updateRow('r', { label: 'optimistic' })
    })
    if (mode === 'early') await act(async () => save({ id: 'r', label: 'canonical' }))
    await act(async () => fetch({ rows: mode === 'absent' ? [] : [{ id: 'r', label: 'fresh' }] }))
    if (mode === 'early') {
      expect(result.current.rows[0]?.label).toBe('canonical')
      return
    }
    if (mode === 'absent') {
      expect(result.current.error).toBeInstanceOf(Error)
      expect(signal.aborted).toBe(true)
      return
    }
    expect(signal.aborted).toBe(false)
    expect(result.current.rows[0]?.label).toBe('optimistic')
    await act(async () => {
      if (mode === 'resolve') save({ id: 'r', label: 'confirmed' })
      else fail(new Error('failed'))
    })
    expect(result.current.rows[0]?.label).toBe(mode === 'resolve' ? 'confirmed' : 'fresh')
  },
)
