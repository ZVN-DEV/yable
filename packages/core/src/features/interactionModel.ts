import type { Row, RowData, Table } from '../types'

// Core memoizes each section. Retain the combined list across keypresses, not
// across a sort, page change, or new set of pins.
const combined = new WeakMap<
  object,
  { top: unknown[]; center: unknown[]; bottom: unknown[]; rows: unknown[] }
>()

/** Match the rendered top, page and bottom sections, including pins outside this page. */
export function getInteractionRows<TData extends RowData>(table: Table<TData>): Row<TData>[] {
  const pins = table.getState().rowPinning
  if (!pins?.top?.length && !pins?.bottom?.length) return table.getRowModel().rows
  const top = table.getTopRows()
  const center = table.getCenterRows()
  const bottom = table.getBottomRows()
  const cached = combined.get(table)
  if (cached?.top === top && cached.center === center && cached.bottom === bottom)
    return cached.rows as Row<TData>[]
  const rows = [...top, ...center, ...bottom]
  combined.set(table, { top, center, bottom, rows })
  return rows
}
