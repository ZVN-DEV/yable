import type { Row, RowData, RowModel, Table } from '../types'
import { createRow } from './row'
import { flattenBy, memo } from '../utils'

type Factory<T extends RowData> = (table: Table<T>) => () => RowModel<T>

/** Resolve a consumer's row-model factory once, lazily, per option identity. */
export function withRowModel<T extends RowData>(
  table: Table<T>,
  factory: () => Factory<T> | undefined,
  fallback: () => RowModel<T>,
  manual?: () => boolean | undefined,
) {
  const resolve = memo(
    () => [factory()],
    (make: Factory<T> | undefined) => {
      try {
        return make?.(table)
      } catch (error) {
        console.error('[yable] Row model factory failed:', error)
        return undefined
      }
    },
  )
  return () => {
    const provider = !manual?.() && resolve()
    if (provider) {
      try {
        return provider()
      } catch (error) {
        console.error('[yable] Row model provider failed:', error)
      }
    }
    return fallback()
  }
}

export function indexRows<T extends RowData>(rows: Row<T>[], nested = false): RowModel<T> {
  const flatRows = nested ? flattenBy(rows, (row) => row.subRows) : rows
  const rowsById: Record<string, Row<T>> = Object.create(null)
  for (const row of flatRows) rowsById[row.id] = row
  return { rows, flatRows, rowsById }
}

export function createDataRows<T extends RowData>(table: Table<T>, data: T[]): RowModel<T> {
  const { getRowId, getSubRows } = table.options
  const ancestors = new Set<T>()
  function visit(list: T[], parent?: Row<T>): Row<T>[] {
    const rows: Row<T>[] = []
    list.forEach((original, index) => {
      if (getSubRows && ancestors.has(original)) return
      let id = parent ? parent.id + '.' + index : String(index)
      if (getRowId) {
        try {
          id = getRowId(original, index, parent)
        } catch (err) {
          console.error(`[yable] getRowId threw for row at index ${index}:`, err)
        }
      }
      const row = createRow(
        table,
        id,
        original,
        index,
        parent ? parent.depth + 1 : 0,
        [],
        parent?.id,
      )
      rows.push(row)
      if (getSubRows) {
        let children: T[] | undefined
        try {
          children = getSubRows(original, index)
        } catch (error) {
          console.error(`[yable] getSubRows threw for row "${id}":`, error)
        }
        if (children?.length) {
          ancestors.add(original)
          row.subRows = visit(children, row)
          ancestors.delete(original)
        }
      }
    })
    return rows
  }
  return indexRows(visit(data), Boolean(getSubRows))
}

/** Rebuild only parents, leaving the source tree untouched. Match descendants
 * retain their full ancestry and sorting never separates siblings from parents. */
export function transformNested<T extends RowData>(
  table: Table<T>,
  rows: Row<T>[],
  test?: (row: Row<T>) => boolean,
  compare?: (a: Row<T>, b: Row<T>) => number,
): Row<T>[] {
  const result: Row<T>[] = []
  for (const row of rows) {
    const children = row.subRows.length
      ? transformNested(table, row.subRows, test, compare)
      : row.subRows
    if (!children.length && test && !test(row)) continue
    result.push(
      children === row.subRows
        ? row
        : createRow(table, row.id, row.original, row.index, row.depth, children, row.parentId),
    )
  }
  return compare ? result.sort(compare) : result
}

export function expandNested<T extends RowData>(model: RowModel<T>): RowModel<T> {
  const rows = flattenBy(model.rows, (row) =>
    row.getCanExpand() && row.getIsExpanded() ? row.subRows : [],
  )
  return { ...model, rows }
}
