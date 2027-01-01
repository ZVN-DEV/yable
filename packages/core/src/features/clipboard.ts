// @zvndev/yable-core — Clipboard Feature
// Copy (Ctrl+C), Cut (Ctrl+X), Paste (Ctrl+V) with configurable delimiters.

import type { RowData, Table, Row, Column, ColumnDefExtensions, ClipboardOptions } from '../types'
import { getInteractionRows } from './interactionModel'
import { normalizeCellRange } from './selection'
import { spreadsheetField } from './export'
import { acceptsRangeValue, stageRange } from './undoRedo'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SerializeOptions {
  /** Column delimiter. Default: '\t' */
  delimiter: string
  /** Row delimiter. Default: '\n' */
  rowDelimiter: string
  /** Include column headers as first row. Default: false */
  includeHeaders: boolean
  raw?: boolean
}

export interface ParseOptions {
  /** Column delimiter. Default: '\t' */
  delimiter: string
  /** Row delimiter. Default: '\n' */
  rowDelimiter: string
}

// ---------------------------------------------------------------------------
// Serialize cells to clipboard text (TSV by default)
// ---------------------------------------------------------------------------

/**
 * Converts rows and columns into a delimited string suitable for clipboard.
 * By default uses tab-separated values for Excel compatibility.
 */
export function serializeCells<TData extends RowData>(
  rows: Row<TData>[],
  columns: Column<TData, unknown>[],
  options: SerializeOptions,
  read: (row: Row<TData>, columnId: string) => unknown = (row, id) => row.getValue(id),
): string {
  const { delimiter, rowDelimiter, includeHeaders } = options
  const lines: string[] = []

  // Optional header row
  if (includeHeaders) {
    const headerLine = columns
      .map((col) => {
        const header = typeof col.columnDef.header === 'string' ? col.columnDef.header : col.id
        return spreadsheetField(header, delimiter, options.raw, '"', rowDelimiter)
      })
      .join(delimiter)
    lines.push(headerLine)
  }

  // Data rows
  for (const row of rows) {
    const cellValues = columns.map((col) => {
      const value = read(row, col.id)
      return spreadsheetField(
        value instanceof Date ? value.toISOString() : value,
        delimiter,
        options.raw,
        '"',
        rowDelimiter,
      )
    })
    lines.push(cellValues.join(delimiter))
  }

  return lines.join(rowDelimiter)
}

// ---------------------------------------------------------------------------
// Parse clipboard text into 2D array
// ---------------------------------------------------------------------------

/**
 * Parses a delimited text string (typically from clipboard) into a 2D array
 * of string values.
 */
export function parseClipboardText(text: string, options: ParseOptions): string[][] {
  const { delimiter, rowDelimiter } = options

  if (!delimiter || !rowDelimiter || !text.trim()) return []
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let start = 0
  for (let i = 0; i < text.length; ) {
    const char = text[i]!
    if (quoted) {
      if (char !== '"') field += char
      else if (text[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = false
      i++
    } else if (char === '"' && i === start) {
      quoted = true
      i++
    } else if (text.startsWith(delimiter, i)) {
      row.push(field)
      field = ''
      i += delimiter.length
      start = i
    } else if (text.startsWith(rowDelimiter, i) || (rowDelimiter === '\n' && char === '\r')) {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i += rowDelimiter === '\n' && text.startsWith('\r\n', i) ? 2 : rowDelimiter.length
      start = i
    } else {
      field += char
      i++
    }
  }
  if (row.length || start < text.length) rows.push([...row, field])
  return rows
}

// ---------------------------------------------------------------------------
// Apply parsed clipboard data to target cells
// ---------------------------------------------------------------------------

/**
 * Applies a 2D array of values to the table starting from the target cell.
 * Returns the list of affected cells.
 */
export function applyCellPaste<TData extends RowData>(
  table: Table<TData>,
  data: string[][],
  targetRowId: string,
  targetColumnId: string,
  rows: Row<TData>[],
  columns: Column<TData, unknown>[],
): { rowId: string; columnId: string; value: unknown }[] {
  const pastedCells: { rowId: string; columnId: string; value: unknown }[] = []

  if (table.options.enableClipboard === false || table.options.enableCellEditing === false)
    return pastedCells
  // Find the starting position
  const startRowIndex = rows.findIndex((r) => r.id === targetRowId)
  const startColIndex = columns.findIndex((c) => c.id === targetColumnId)

  if (startRowIndex === -1 || startColIndex === -1) return pastedCells

  for (let rowOffset = 0; rowOffset < data.length; rowOffset++) {
    const rowData = data[rowOffset]
    if (!rowData) continue

    const targetRowIndex = startRowIndex + rowOffset
    if (targetRowIndex >= rows.length) break

    const targetRow = rows[targetRowIndex]!

    for (let colOffset = 0; colOffset < rowData.length; colOffset++) {
      const targetColIndex = startColIndex + colOffset
      if (targetColIndex >= columns.length) break

      const targetCol = columns[targetColIndex]!
      const value = rowData[colOffset]!

      // Parse value based on column edit config
      const editConfig = (targetCol.columnDef as Partial<ColumnDefExtensions<TData>>).editConfig
      let parsedValue: unknown = value

      if (editConfig?.parse) {
        try {
          parsedValue = editConfig.parse(value)
        } catch {
          continue
        }
      } else if (editConfig?.type === 'number') {
        const num = Number(value)
        if (!Number.isFinite(num)) continue
        parsedValue = value.trim() ? num : ''
      }

      if (!acceptsRangeValue(table, targetRow, targetCol, parsedValue)) continue
      pastedCells.push({
        rowId: targetRow.id,
        columnId: targetCol.id,
        value: parsedValue,
      })
    }
  }

  stageRange(table, pastedCells)
  return pastedCells
}

function settings<TData extends RowData>(table: Table<TData>, options?: ClipboardOptions) {
  const defaults = table.options.clipboardOptions
  return {
    delimiter: options?.delimiter ?? defaults?.delimiter ?? '\t',
    rowDelimiter: options?.rowDelimiter ?? defaults?.rowDelimiter ?? '\n',
    includeHeaders: options?.includeHeaders ?? defaults?.includeHeaders ?? false,
    raw: options?.raw ?? defaults?.raw ?? false,
  }
}

/** All clipboard gestures prioritize a range, then selected rows, then focus. */
export function getClipboardTarget<TData extends RowData>(table: Table<TData>) {
  if (table.options.enableClipboard === false) return
  const rows = getInteractionRows(table)
  const columns = table.getVisibleLeafColumns()
  const range = table.getCellSelectionRange()
  const state = table.getState()
  let top = 0,
    left = 0
  let selectedRows: Row<TData>[]
  let selectedColumns = columns
  if (range) {
    const bounds = normalizeCellRange(range)
    top = bounds.top
    left = bounds.left
    selectedRows = rows.slice(top, bounds.bottom + 1)
    selectedColumns = columns.slice(left, bounds.right + 1)
  } else {
    selectedRows = rows.filter((row) => state.rowSelection[row.id] === true)
    if (selectedRows.length) top = rows.indexOf(selectedRows[0]!)
    else {
      const focused = table.getFocusedCell()
      const active = state.editing.activeCell
      if (!focused && !active) return
      top = active ? rows.findIndex((row) => row.id === active.rowId) : focused!.rowIndex
      left = active ? columns.findIndex((col) => col.id === active.columnId) : focused!.columnIndex
      if (!rows[top] || !columns[left]) return
      selectedRows = [rows[top]!]
      selectedColumns = [columns[left]!]
    }
  }
  if (!selectedRows.length || !selectedColumns.length) return
  return { rows, columns, top, left, selectedRows, selectedColumns }
}

/** Snapshot before handing text to the clipboard; only commit a confirmed write. */
export function prepareClipboardCut<TData extends RowData>(
  table: Table<TData>,
  options?: ClipboardOptions,
) {
  const target = getClipboardTarget(table)
  if (!target) return
  const { selectedRows, selectedColumns } = target
  const pending = table.getState().editing.pendingValues
  const cells: { rowId: string; columnId: string; value: unknown }[] = []
  const text = serializeCells(
    selectedRows,
    selectedColumns,
    settings(table, options),
    (row, columnId) => {
      const value = row.getIsGrouped()
        ? row.getValue(columnId)
        : table.getCellRenderValue(row.id, columnId)
      cells.push({ rowId: row.id, columnId, value })
      return value
    },
  )
  table.events.emit('clipboard:copy', { text, cells: cells.map((cell) => ({ ...cell })) })
  let committed = false
  return {
    text,
    commit() {
      if (
        committed ||
        !text ||
        table.options.enableClipboard === false ||
        table.options.enableCellEditing === false
      )
        return
      committed = true
      const rows = new Map(getInteractionRows(table).map((row) => [row.id, row]))
      const columns = new Map(table.getVisibleLeafColumns().map((col) => [col.id, col]))
      const current = table.getState().editing.pendingValues
      const cleared = cells.filter(({ rowId, columnId, value }) => {
        const row = rows.get(rowId)
        const column = columns.get(columnId)
        return (
          row &&
          column &&
          Object.is(table.getCellRenderValue(rowId, columnId), value) &&
          Object.is(current[rowId]?.[columnId], pending[rowId]?.[columnId]) &&
          acceptsRangeValue(table, row, column, '')
        )
      })
      stageRange(
        table,
        cleared.map((cell) => ({ ...cell, value: '' })),
      )
      table.events.emit('clipboard:cut', { text, cells: cleared })
    },
  }
}

export function pasteClipboardText<TData extends RowData>(
  table: Table<TData>,
  text: string,
  rowId: string,
  columnId: string,
  options?: ClipboardOptions,
  rows = getInteractionRows(table),
  columns = table.getVisibleLeafColumns(),
) {
  if (table.options.enableClipboard === false || table.options.enableCellEditing === false) return
  const data = parseClipboardText(text, settings(table, options))
  if (!data.length) return
  const cells = applyCellPaste(table, data, rowId, columnId, rows, columns)
  table.events.emit('clipboard:paste', { text, cells })
}

/** Pin the destination IDs before an asynchronous clipboard read. */
export function prepareClipboardPaste<TData extends RowData>(
  table: Table<TData>,
  options?: ClipboardOptions,
) {
  if (table.options.enableCellEditing === false) return
  const target = getClipboardTarget(table)
  if (!target) return
  // While permissions are pending, retain immutable snapshots, not a copy of
  // every value in the remaining grid. Validate only the incoming rectangle.
  const before = table.getState()
  let consumed = false
  return (text: string) => {
    if (
      consumed ||
      table.options.enableClipboard === false ||
      table.options.enableCellEditing === false
    )
      return
    consumed = true
    const data = parseClipboardText(text, settings(table, options))
    const now = table.getState()
    if (!data.length || before.commits.nextOpId !== now.commits.nextOpId) return
    const availableRows = new Map(getInteractionRows(table).map((row) => [row.id, row]))
    const availableColumns = new Map(
      table.getVisibleLeafColumns().map((column) => [column.id, column]),
    )
    const rows: Row<TData>[] = []
    const columns: Column<TData, unknown>[] = []
    for (let i = 0; i < data.length && i + target.top < target.rows.length; i++) {
      const original = target.rows[target.top + i]!
      const row = availableRows.get(original.id)
      if (!row || original.original !== row.original) return
      rows.push(row)
      const draft = before.editing.pendingValues[row.id]
      const current = now.editing.pendingValues[row.id]
      for (let j = 0; j < data[i]!.length && j + target.left < target.columns.length; j++) {
        const { id } = target.columns[target.left + j]!
        const column = availableColumns.get(id)
        if (
          !column ||
          !Object.is(draft?.[id], current?.[id]) ||
          Object.prototype.hasOwnProperty.call(draft ?? {}, id) !==
            Object.prototype.hasOwnProperty.call(current ?? {}, id) ||
          before.commits.cells[row.id]?.[id] !== now.commits.cells[row.id]?.[id]
        )
          return
        columns[j] = column
      }
    }
    if (!rows.length || !columns.length) return
    const cells = applyCellPaste(table, data, rows[0]!.id, columns[0]!.id, rows, columns)
    table.events.emit('clipboard:paste', { text, cells })
  }
}
