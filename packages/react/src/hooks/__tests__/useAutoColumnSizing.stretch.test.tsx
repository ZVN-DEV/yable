import { renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createTable } from '@zvndev/yable-core'
import { useAutoColumnSizing } from '../useAutoColumnSizing'

afterEach(() => vi.restoreAllMocks())

it.each(['stretch', 'stretch-last'] as const)(
  'renders the full %s allocation without changing manual limits',
  (policy) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: () => ({ width: 100 }),
    } as unknown as CanvasRenderingContext2D)
    const measureRef = { current: document.createElement('div') }
    Object.defineProperty(measureRef.current, 'clientWidth', { value: 403 })
    const table = createTable({
      data: [{ a: 1, b: 2 }],
      columns: [
        { accessorKey: 'a', size: 125, maxSize: 125 },
        { accessorKey: 'b', size: 125, maxSize: 125, resizeMaxSize: 150 },
      ],
    })
    const total = () => table.getVisibleLeafColumns().reduce((sum, col) => sum + col.getSize(), 0)
    const initialProps: { underflow: typeof policy | 'distribute' } = { underflow: policy }
    const { rerender, unmount } = renderHook(
      ({ underflow }: typeof initialProps) =>
        useAutoColumnSizing({
          table,
          measureRef,
          columns: table.getVisibleLeafColumns(),
          enabled: true,
          config: { underflow },
          isVirtualized: false,
          signature: 'a,b',
        }),
      { initialProps },
    )
    expect(total()).toBe(403)
    if (policy === 'stretch-last') expect(table.getColumn('a')!.getSize()).toBe(125)
    rerender({ underflow: 'distribute' })
    expect(total()).toBe(250)
    rerender({ underflow: policy })
    expect(total()).toBe(403)
    const allocation = table.getState().columnSizing
    table.setColumnSizing({ a: 300, b: 300 })
    expect(total()).toBe(275)
    unmount()
    table.setColumnSizing(allocation)
    expect(total()).toBe(275)
  },
)
