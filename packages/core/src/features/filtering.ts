import type { ColumnFiltersState, Row, RowData, Table } from '../types'
import { resolveFilterFn } from '../core/resolvers'
import { expressionPredicate, type ExpressionFilter } from './filterExpression'

export function rowPassesFilters<TData extends RowData>(
  table: Table<TData>,
  row: Row<TData>,
  columnFilters: ColumnFiltersState,
  globalFilter: unknown,
): boolean {
  return (
    rowPassesColumnFilters(table, row, columnFilters) &&
    rowPassesGlobalFilter(table, row, globalFilter)
  )
}

export function rowPassesColumnFilters<TData extends RowData>(
  table: Table<TData>,
  row: Row<TData>,
  columnFilters: ColumnFiltersState,
): boolean {
  for (const filter of columnFilters) {
    // T1-05: Skip invalid column IDs silently
    const column = table.getColumn(filter.id)
    if (!column?.getCanFilter()) continue

    const filterFn = column.getFilterFn()

    if (filterFn) {
      // T1-09: Wrap user-provided filterFn in try-catch
      try {
        if (!filterFn(row, filter.id, filter.value, () => {})) {
          return false
        }
        continue
      } catch (err) {
        console.error(
          `[yable E010] filterFn threw for column "${filter.id}", row "${row.id}":`,
          err,
        )
        continue // safe default: include the row for this filter
      }
    }

    const value = row.getValue(filter.id)
    if (Array.isArray(filter.value)) {
      if (!filter.value.some((candidate: unknown) => value === candidate)) {
        return false
      }
      continue
    }

    // Default string include filter
    if (
      !String(value ?? '')
        .toLowerCase()
        .includes(String(filter.value ?? '').toLowerCase())
    ) {
      return false
    }
  }

  return true
}

export function rowPassesGlobalFilter<TData extends RowData>(
  table: Table<TData>,
  row: Row<TData>,
  globalFilter: unknown,
): boolean {
  const { enableFilters, enableGlobalFilter, globalFilterFn, filterFns } = table.options
  if (
    enableFilters === false ||
    enableGlobalFilter === false ||
    globalFilter == null ||
    globalFilter === ''
  ) {
    return true
  }

  const fn = resolveFilterFn<TData>(globalFilterFn, filterFns)
  const predicate = (fn as ExpressionFilter<TData> | undefined)?.[expressionPredicate]
  if (predicate) return predicate(row, table)
  const search = String(globalFilter).toLowerCase()
  return table.getAllLeafColumns().some((column) => {
    if (!column.getCanGlobalFilter()) return false
    if (!fn) {
      return String(row.getValue(column.id) ?? '')
        .toLowerCase()
        .includes(search)
    }
    try {
      return fn(row, column.id, globalFilter, () => {})
    } catch (error) {
      console.error(
        `[yable E010] globalFilterFn threw for column "${column.id}", row "${row.id}":`,
        error,
      )
      return true
    }
  })
}
