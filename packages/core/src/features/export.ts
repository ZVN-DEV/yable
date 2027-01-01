// @zvndev/yable-core — Export Utilities
// Export table data as CSV or JSON strings.

import type { RowData, Table, Column, ExportScope } from '../types'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExportOptions {
  scope?: ExportScope
  /** Legacy: include the pre-pagination view. An explicit scope wins. */
  allRows?: boolean
  /** Which columns to include (default: all visible) */
  columns?: string[]
  /** Whether to include column headers (default: true) */
  includeHeaders?: boolean
  /** Custom value formatter per column */
  formatters?: Record<string, (value: unknown) => string>
  /** File name without extension */
  fileName?: string
}

export interface CsvExportOptions extends ExportOptions {
  /** Skip spreadsheet formula protection only for trusted data. */
  raw?: boolean
  /** Delimiter character (default: ',') */
  delimiter?: string
  /** Add BOM for Excel compatibility (default: true) */
  bom?: boolean
  /** Quote character (default: '"') */
  quoteChar?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the header text for a column. Falls back to the column id if
 * the `header` property is a function or missing.
 */
function getHeaderText<TData extends RowData>(col: Column<TData, unknown>): string {
  const header = col.columnDef.header
  return typeof header === 'string' ? header : col.id
}

/**
 * Resolve which columns to export from the table.
 */
export function resolveColumns<TData extends RowData>(
  table: Table<TData>,
  columnIds?: string[],
): Column<TData, unknown>[] {
  if (columnIds !== undefined) {
    return columnIds
      .map((id) => table.getColumn(id))
      .filter((col): col is Column<TData, unknown> => col !== undefined)
  }
  return table.getVisibleLeafColumns()
}

export function resolveExportRows<TData extends RowData>(
  table: Table<TData>,
  options?: ExportOptions,
) {
  switch (options?.scope) {
    case 'loaded':
      return table.getCoreRowModel().flatRows
    case 'selected':
      return table.getSelectedRowModel().flatRows
    case 'filtered':
      return table.getSortedRowModel().flatRows
    case 'page':
      return table.getRowModel().rows
    default:
      return options?.allRows ? table.getPrePaginationRowModel().rows : table.getRowModel().rows
  }
}

/** Neutralize formula prefixes before quoting. A tab would add a field in TSV. */
export function spreadsheetField(
  input: unknown,
  delimiter: string,
  raw = false,
  quoteChar = '"',
  rowDelimiter = '\n',
): string {
  let value = String(input ?? '')
  if (
    !raw &&
    typeof input !== 'number' &&
    typeof input !== 'bigint' &&
    /^(?:[\t\r\n]|[\s\p{Cc}]*[=+\-@＝＋－＠])/u.test(value)
  ) {
    value = (delimiter.includes('\t') ? "'" : '\t') + value
  }
  if (
    value.includes(delimiter) ||
    value.includes(rowDelimiter) ||
    value.includes('\n') ||
    value.includes('\r') ||
    value.includes(quoteChar)
  ) {
    const escaped = value.replace(
      new RegExp(quoteChar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
      quoteChar + quoteChar,
    )
    return quoteChar + escaped + quoteChar
  }
  return value
}

// ---------------------------------------------------------------------------
// exportToCsv
// ---------------------------------------------------------------------------

/**
 * Export table data as a CSV string.
 * Handles quoting (values containing delimiter, newline, or quote char),
 * and optionally prepends a UTF-8 BOM for Excel.
 */
export function exportToCsv<TData extends RowData>(
  table: Table<TData>,
  options?: CsvExportOptions,
): string {
  const delimiter = options?.delimiter ?? ','
  const bom = options?.bom ?? true
  const quoteChar = options?.quoteChar ?? '"'
  const includeHeaders = options?.includeHeaders ?? true

  const columns = resolveColumns(table, options?.columns)
  if (table.options.enableExport === false) return ''
  const rows = resolveExportRows(table, options)
  const field = (value: unknown) => spreadsheetField(value, delimiter, options?.raw, quoteChar)
  const lines: string[] = []

  // Header row
  if (includeHeaders) {
    const headerLine = columns.map((col) => field(getHeaderText(col))).join(delimiter)
    lines.push(headerLine)
  }

  // Data rows
  for (const row of rows) {
    const line = columns
      .map((col) => {
        const value = row.getValue(col.id)
        return field(
          options?.formatters && Object.prototype.hasOwnProperty.call(options.formatters, col.id)
            ? options.formatters[col.id]!(value)
            : value,
        )
      })
      .join(delimiter)
    lines.push(line)
  }

  const csv = lines.join('\n')
  return bom ? '﻿' + csv : csv
}

// ---------------------------------------------------------------------------
// exportToJson
// ---------------------------------------------------------------------------

/**
 * Export table data as a JSON string.
 * Returns an array of objects keyed by column header text.
 */
export function exportToJson<TData extends RowData>(
  table: Table<TData>,
  options?: ExportOptions,
): string {
  const columns = resolveColumns(table, options?.columns)
  if (table.options.enableExport === false) return ''
  const rows = resolveExportRows(table, options)
  // Fall back as a set: mixing labels and IDs could introduce new collisions.
  const includeHeaders =
    options?.includeHeaders !== false && new Set(columns.map(getHeaderText)).size === columns.length

  const data = rows.map((row) => {
    const obj: Record<string, unknown> = Object.create(null)
    for (const col of columns) {
      const key = includeHeaders ? getHeaderText(col) : col.id
      const raw = row.getValue(col.id)
      if (options?.formatters && Object.prototype.hasOwnProperty.call(options.formatters, col.id)) {
        obj[key] = options.formatters[col.id]!(raw)
      } else {
        obj[key] = raw ?? null
      }
    }
    return obj
  })

  return JSON.stringify(data, null, 2)
}
