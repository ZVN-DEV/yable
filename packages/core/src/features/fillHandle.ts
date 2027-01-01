// @zvndev/yable-core — Fill Handle Feature
// Drag corner to auto-fill cells with pattern detection.

import type { RowData, Table, Row, Column } from '../types'
import { acceptsRangeValue, stageRange } from './undoRedo'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type FillPattern =
  | { type: 'constant'; value: unknown }
  | { type: 'sequence'; start: number; step: number }
  | { type: 'date-sequence'; startMs: number; stepMs: number }
  | { type: 'repeat'; values: unknown[] }

// ---------------------------------------------------------------------------
// Pattern Detection
// ---------------------------------------------------------------------------

/**
 * Detects the fill pattern from a list of source values.
 * Supports: sequential numbers, dates, repeating values, constant.
 */
export function detectPattern(values: unknown[]): FillPattern {
  if (values.length === 0) {
    return { type: 'constant', value: '' }
  }

  if (values.length === 1) {
    const v = values[0]
    // Single number: increment by 1
    if (typeof v === 'number') {
      return { type: 'sequence', start: v, step: 1 }
    }
    // Single date: increment by 1 day
    if (v instanceof Date) {
      return { type: 'date-sequence', startMs: v.getTime(), stepMs: 86400000 }
    }
    return { type: 'constant', value: v }
  }

  // Check if all values are numbers
  const allNumbers = values.every((v) => typeof v === 'number' && !isNaN(v as number))
  if (allNumbers) {
    const nums = values as number[]
    // Check for constant step
    const step = nums[1]! - nums[0]!
    const isArithmetic = nums.every((n, i) => {
      if (i === 0) return true
      return Math.abs(n - nums[i - 1]! - step) < 1e-10
    })

    if (isArithmetic) {
      return { type: 'sequence', start: nums[0]!, step }
    }
  }

  // Check if all values are numeric strings
  const allNumericStrings = values.every(
    (v) => typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)),
  )
  if (allNumericStrings) {
    const nums = values.map((v) => Number(v))
    const step = nums[1]! - nums[0]!
    const isArithmetic = nums.every((n, i) => {
      if (i === 0) return true
      return Math.abs(n - nums[i - 1]! - step) < 1e-10
    })

    if (isArithmetic) {
      return { type: 'sequence', start: nums[0]!, step }
    }
  }

  // Check if all values are dates
  const allDates = values.every((v) => v instanceof Date && !isNaN(v.getTime()))
  if (allDates) {
    const dates = values as Date[]
    const stepMs = dates[1]!.getTime() - dates[0]!.getTime()
    const isDateSequence = dates.every((d, i) => {
      if (i === 0) return true
      return Math.abs(d.getTime() - dates[i - 1]!.getTime() - stepMs) < 1000
    })

    if (isDateSequence) {
      return { type: 'date-sequence', startMs: dates[0]!.getTime(), stepMs }
    }
  }

  // Check if all values are date strings (YYYY-MM-DD)
  const allDateStrings = values.every((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v))
  if (allDateStrings) {
    const dates = (values as string[]).map((v) => new Date(v))
    if (dates.every((d) => !isNaN(d.getTime())) && dates.length >= 2) {
      const stepMs = dates[1]!.getTime() - dates[0]!.getTime()
      return { type: 'date-sequence', startMs: dates[0]!.getTime(), stepMs }
    }
  }

  // Check for repeating pattern
  if (values.length >= 2) {
    // Try pattern lengths from 1 to half the array
    for (let patternLen = 1; patternLen <= Math.floor(values.length / 2); patternLen++) {
      const pattern = values.slice(0, patternLen)
      const isRepeating = values.every((v, i) => {
        const expected = pattern[i % patternLen]
        return String(v) === String(expected)
      })

      if (isRepeating) {
        return { type: 'repeat', values: pattern }
      }
    }
  }

  // Default: repeat all values as a pattern
  return { type: 'repeat', values: [...values] }
}

// ---------------------------------------------------------------------------
// Generate Fill Values
// ---------------------------------------------------------------------------

/**
 * Generates fill values based on a detected pattern.
 *
 * @param pattern - The detected pattern
 * @param count - Number of values to generate
 * @param sourceLength - Number of source values used to detect the pattern
 */
export function generateFillValues(
  pattern: FillPattern,
  count: number,
  sourceLength: number,
): unknown[] {
  return Array.from({ length: count }, (_, i) => valueAt(pattern, sourceLength + i))
}

function valueAt(pattern: FillPattern, offset: number): unknown {
  switch (pattern.type) {
    case 'constant':
      return pattern.value
    case 'sequence':
      return pattern.start + pattern.step * offset
    case 'date-sequence':
      return new Date(pattern.startMs + pattern.stepMs * offset)
    case 'repeat': {
      const size = pattern.values.length
      return pattern.values[((offset % size) + size) % size]
    }
  }
}

type FillRange = { startRow: number; startCol: number; endRow: number; endCol: number }

function clip(range: FillRange, height: number, width: number) {
  const { startRow, endRow, startCol, endCol } = range
  if (![startRow, endRow, startCol, endCol].every(Number.isInteger)) return
  const top = Math.max(0, Math.min(startRow, endRow))
  const bottom = Math.min(height - 1, Math.max(startRow, endRow))
  const left = Math.max(0, Math.min(startCol, endCol))
  const right = Math.min(width - 1, Math.max(startCol, endCol))
  if (top <= bottom && left <= right) return { top, bottom, left, right }
}

// ---------------------------------------------------------------------------
// Fill Range Integration
// ---------------------------------------------------------------------------

/**
 * Fills a target range based on values in the source range, using pattern
 * detection. Returns the list of filled cells.
 */
export function detectAndFill<TData extends RowData>(
  table: Table<TData>,
  sourceRange: FillRange,
  targetRange: FillRange,
  rows: Row<TData>[],
  columns: Column<TData, unknown>[],
): { rowId: string; columnId: string; value: unknown }[] {
  const filledCells: { rowId: string; columnId: string; value: unknown }[] = []

  if (table.options.enableFillHandle === false || table.options.enableCellEditing === false)
    return []
  const source = clip(sourceRange, rows.length, columns.length)
  const target = clip(targetRange, rows.length, columns.length)
  if (!source || !target) return []
  // Each source row (horizontal) or column (vertical) has its own pattern.
  const horizontal = target.top >= source.top && target.bottom <= source.bottom
  const first = horizontal ? source.left : source.top
  const last = horizontal ? source.right : source.bottom
  const from = horizontal ? target.left : target.top
  const to = horizontal ? target.right : target.bottom
  const startLane = horizontal ? target.top : Math.max(source.left, target.left)
  const endLane = horizontal ? target.bottom : Math.min(source.right, target.right)
  for (let lane = startLane; lane <= endLane; lane++) {
    const values: unknown[] = []
    for (let i = first; i <= last; i++) {
      const row = rows[horizontal ? lane : i]!
      const id = columns[horizontal ? i : lane]!.id
      values.push(row.getIsGrouped() ? row.getValue(id) : table.getCellRenderValue(row.id, id))
    }
    const pattern = detectPattern(values)
    for (let i = from; i <= to; i++) {
      if (i >= first && i <= last) continue
      const row = rows[horizontal ? lane : i]!
      const column = columns[horizontal ? i : lane]!
      let value = valueAt(pattern, i - first)
      if (value instanceof Date && typeof values[0] === 'string') {
        if (!Number.isFinite(value.getTime())) continue
        value = value.toISOString().split('T')[0]
      }
      if (!acceptsRangeValue(table, row, column, value)) continue
      filledCells.push({ rowId: row.id, columnId: column.id, value })
    }
  }

  stageRange(table, filledCells)
  return filledCells
}
