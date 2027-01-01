// @zvndev/yable-react — Row virtualization hook

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export interface VirtualRow {
  index: number
  start: number
  size: number
}

export interface UseVirtualizationOptions {
  containerRef: React.RefObject<HTMLElement | null>
  totalRows: number
  rowHeight?: number | ((index: number) => number)
  overscan?: number
  estimateRowHeight?: number
  /** Pre-computed row heights from Pretext measurement (Float64Array indexed by row) */
  pretextHeights?: Float64Array | null
  /** Pre-computed prefix sums for O(log n) scroll lookups */
  pretextPrefixSums?: Float64Array | null
  /**
   * Opaque key that changes when column widths change.
   * When this value changes the height cache is invalidated because column
   * resizing can affect text wrapping and therefore row heights.
   */
  columnSizingHash?: string | number
  /** Row model identity or revision; change when rows move under a stable height callback. */
  rowOrderKey?: unknown
}

export interface UseVirtualizationResult {
  virtualRows: VirtualRow[]
  totalHeight: number
  startIndex: number
  endIndex: number
  scrollTo: (index: number) => void
  /**
   * Manually clear the row-height cache and force recalculation.
   * Call this when cell content changes (data mutations, font-size changes, etc.)
   * that may affect row heights.
   */
  invalidateRowHeights: () => void
}

const EMPTY_RESULT: Omit<UseVirtualizationResult, 'scrollTo' | 'invalidateRowHeights'> = {
  virtualRows: [],
  totalHeight: 0,
  startIndex: 0,
  endIndex: 0,
}

/**
 * Computes which rows are visible in a scrollable container and returns
 * positioning data so only those rows (plus an overscan buffer) are rendered.
 *
 * Returns `{ virtualRows, totalHeight, startIndex, endIndex, scrollTo, invalidateRowHeights }`.
 * Re-renders are triggered by scroll (immediate for large jumps, otherwise rAF-throttled) and ResizeObserver
 * container resize. Supports fixed, variable, and Pretext-pre-measured heights.
 *
 * The height cache is automatically invalidated when `totalRows`, `rowHeight`, `rowOrderKey`,
 * or `columnSizingHash` changes. For manual invalidation (e.g. after data mutations
 * or font-size changes), call `invalidateRowHeights()`.
 */
export function useVirtualization({
  containerRef,
  totalRows,
  rowHeight = 40,
  overscan = 5,
  estimateRowHeight: _estimateRowHeight,
  pretextHeights,
  pretextPrefixSums,
  columnSizingHash,
  rowOrderKey,
}: UseVirtualizationOptions): UseVirtualizationResult {
  const [revision, setRevision] = useState(0)
  const invalidateRowHeights = useCallback(() => setRevision((value) => value + 1), [])

  // Variable heights need one pass to compute the full spacer height. Keep
  // those offsets so subsequent scrolls use the same binary search as Pretext.
  const offsets = useMemo(() => {
    if (
      pretextHeights &&
      pretextPrefixSums &&
      pretextHeights.length >= totalRows &&
      pretextPrefixSums.length > totalRows
    ) {
      return pretextPrefixSums
    }
    if (typeof rowHeight === 'number') return null
    const sums = new Float64Array(totalRows + 1)
    for (let i = 0; i < totalRows; i++) sums[i + 1] = sums[i]! + rowHeight(i)
    return sums
    // The revision and layout keys invalidate stable callbacks reading mutable measurements.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rowHeight,
    totalRows,
    pretextHeights,
    pretextPrefixSums,
    columnSizingHash,
    rowOrderKey,
    revision,
  ])
  const fixedHeight = typeof rowHeight === 'number' ? rowHeight : 0
  const totalHeight = offsets ? offsets[totalRows]! : totalRows * fixedHeight

  const [scrollState, setScrollState] = useState<{
    scrollTop: number
    containerHeight: number
  }>({ scrollTop: 0, containerHeight: 0 })

  // Ref identity survives a change of scroll surface. Compare the actual DOM
  // node after each commit, keeping listeners intact across ordinary renders.
  const binding = useRef<{ node: HTMLElement; totalRows: number; detach: () => void } | null>(null)
  useEffect(() => {
    const container = containerRef.current
    if (container === binding.current?.node && totalRows === binding.current.totalRows) return
    binding.current?.detach()
    binding.current = null
    if (!container) return

    let frame: number | null = null
    let lastTop = container.scrollTop
    const measure = () => {
      lastTop = container.scrollTop
      const next = { scrollTop: lastTop, containerHeight: container.clientHeight }
      setScrollState((prev) =>
        prev.scrollTop === next.scrollTop && prev.containerHeight === next.containerHeight
          ? prev
          : next,
      )
    }
    const handleScroll = () => {
      // Once the old viewport no longer overlaps, waiting another frame can
      // leave only stale hit targets mounted under the new scroll position.
      if (Math.abs(container.scrollTop - lastTop) >= container.clientHeight) {
        if (frame !== null) cancelAnimationFrame(frame)
        frame = null
        measure()
      } else if (frame === null) {
        frame = requestAnimationFrame(() => {
          frame = null
          measure()
        })
      }
    }
    measure()
    container.addEventListener('scroll', handleScroll, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(container)
    binding.current = {
      node: container,
      totalRows,
      detach() {
        container.removeEventListener('scroll', handleScroll)
        if (frame !== null) cancelAnimationFrame(frame)
        observer?.disconnect()
      },
    }
  })
  useEffect(
    () => () => {
      binding.current?.detach()
      binding.current = null
    },
    [],
  )

  const scrollTo = useCallback(
    (index: number) => {
      const container = containerRef.current
      if (!container || totalRows === 0) return
      const target = Math.max(0, Math.min(index, totalRows - 1))
      container.scrollTop = offsets ? offsets[target]! : target * fixedHeight
    },
    [containerRef, totalRows, offsets, fixedHeight],
  )

  const { scrollTop, containerHeight } = scrollState

  // Edge case: no rows
  if (totalRows === 0) {
    return { ...EMPTY_RESULT, scrollTo, invalidateRowHeights }
  }

  // Edge case: container not yet measured
  if (containerHeight === 0) {
    return {
      virtualRows: [],
      totalHeight,
      startIndex: 0,
      endIndex: 0,
      scrollTo,
      invalidateRowHeights,
    }
  }

  // Find visible range
  let startIndex = 0
  let endIndex = 0

  if (offsets) {
    // O(log n) binary search using pre-computed prefix sums
    // Find first row whose bottom edge is past scrollTop
    let lo = 0
    let hi = totalRows - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      // Safe: mid + 1 <= hi + 1 <= totalRows < prefixSums.length (length is data.length + 1)
      if (offsets[mid + 1]! <= scrollTop) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }
    startIndex = lo

    // Find last row whose top edge is before scrollTop + containerHeight
    const bottomEdge = scrollTop + containerHeight
    lo = startIndex
    hi = totalRows - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1
      // Safe: mid <= hi < totalRows < prefixSums.length
      if (offsets[mid]! < bottomEdge) {
        lo = mid
      } else {
        hi = mid - 1
      }
    }
    endIndex = lo
  } else {
    startIndex = Math.floor(scrollTop / fixedHeight)
    endIndex = Math.min(totalRows - 1, Math.ceil((scrollTop + containerHeight) / fixedHeight) - 1)
  }

  // Apply overscan
  const overscanStart = Math.max(0, startIndex - overscan)
  const overscanEnd = Math.min(totalRows - 1, endIndex + overscan)

  // Build virtual rows
  const virtualRows: VirtualRow[] = []

  for (let i = overscanStart; i <= overscanEnd; i++) {
    const start = offsets ? offsets[i]! : i * fixedHeight
    virtualRows.push({
      index: i,
      start,
      size: offsets ? offsets[i + 1]! - start : fixedHeight,
    })
  }

  return {
    virtualRows,
    totalHeight,
    startIndex: overscanStart,
    endIndex: overscanEnd,
    scrollTo,
    invalidateRowHeights,
  }
}
