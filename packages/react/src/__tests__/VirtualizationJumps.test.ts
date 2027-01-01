import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useVirtualization, type UseVirtualizationOptions } from '../hooks/useVirtualization'

afterEach(() => vi.restoreAllMocks())

it('tracks replacement scroll nodes behind a stable ref', () => {
  const { result, options, rerender, scroll } = setup(40, 500)
  const replacement = document.createElement('div')
  Object.defineProperty(replacement, 'clientHeight', { value: 120 })
  replacement.scrollTop = 400
  options.containerRef.current = replacement
  rerender(options)
  expect(result.current.startIndex).toBe(10)
  scroll(8000)
  expect(result.current.startIndex).toBe(10)
  replacement.scrollTop = 8000
  act(() => {
    replacement.dispatchEvent(new Event('scroll'))
  })
  expect(result.current.startIndex).toBe(200)
})

function setup(rowHeight: UseVirtualizationOptions['rowHeight'], totalRows = 4) {
  const element = document.createElement('div')
  Object.defineProperty(element, 'clientHeight', { value: 100 })
  const options: UseVirtualizationOptions = {
    containerRef: { current: element },
    rowHeight,
    totalRows,
    overscan: 0,
  }
  const hook = renderHook((props: UseVirtualizationOptions) => useVirtualization(props), {
    initialProps: options,
  })
  const scroll = (top: number) =>
    act(() => {
      element.scrollTop = top
      element.dispatchEvent(new Event('scroll'))
    })
  return { ...hook, scroll, options, element }
}

it('reuses the measured offsets when seeking and jumping near the end', () => {
  let reads = 0
  const height = (index: number) => {
    reads++
    return index % 2 ? 30 : 20
  }
  const { result, element, scroll } = setup(height, 100_000)
  expect(result.current.totalHeight).toBe(2_500_000)
  expect(reads).toBe(100_000)
  act(() => result.current.scrollTo(99_996))
  expect(element.scrollTop).toBe(2_499_900)
  scroll(element.scrollTop)
  expect(result.current.virtualRows.map((row) => row.index)).toEqual([
    99_996, 99_997, 99_998, 99_999,
  ])
  expect(result.current.virtualRows[0]?.start).toBe(2_499_900)
  expect(reads).toBe(100_000)
})

it('recomputes offsets on callback, row order, column width and manual invalidation', () => {
  const { result, options, rerender } = setup(() => 30)
  const sizes = [15, 25, 35, 45]
  const next = { ...options, rowHeight: (index: number) => sizes[index]! }
  rerender(next)
  expect(result.current.virtualRows[1]?.start).toBe(15)
  sizes.reverse()
  rerender({ ...next, rowOrderKey: 'reversed' })
  expect(result.current.virtualRows[1]?.start).toBe(45)
  sizes[0] = 50
  rerender({ ...next, rowOrderKey: 'reversed', columnSizingHash: 2 })
  expect(result.current.totalHeight).toBe(125)
  sizes[0] = 60
  act(() => result.current.invalidateRowHeights())
  expect(result.current.totalHeight).toBe(135)
})

it('coalesces nearby scroll events but supersedes queued frames on a jump', () => {
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(42)
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  const { result, scroll } = setup(40, 500)
  scroll(40)
  scroll(80)
  expect(raf).toHaveBeenCalledTimes(1)
  expect(result.current.startIndex).toBe(0)
  scroll(8000)
  expect(cancel).toHaveBeenCalledWith(42)
  expect(result.current.startIndex).toBe(200)
  scroll(0)
  expect(result.current.startIndex).toBe(0)
})
