import React from 'react'
import type { Cell, CellContext, RowData, Table } from '@zvndev/yable-core'
import { resolveCellType } from '../cells/resolver'
import { renderConfiguredEditor } from './renderConfiguredEditor'

type CellRenderer<TData extends RowData> = (ctx: CellContext<TData, unknown>) => React.ReactNode

export function renderCellContent<TData extends RowData>(
  cell: Cell<TData, unknown>,
  table: Table<TData>,
): React.ReactNode {
  const column = cell.column
  const isEditing = cell.getIsEditing()
  const isAlwaysEditable = cell.getIsAlwaysEditable()
  const overrideValue = table.getCellRenderValue(cell.row.id, column.id)

  let content: React.ReactNode
  const cellDef = column.columnDef.cell
  const cellType = column.columnDef.cellType

  // While a cell is in edit mode (or is always-editable), a column's
  // `editConfig` drives which built-in editor renders — even when the column
  // also defines a custom `cell` renderer (which then acts as the display-mode
  // view only). Without this, columns that style their cells could never enter
  // edit mode because the custom `cell` fn always won.
  const configuredEditor =
    isEditing || isAlwaysEditable ? renderConfiguredEditor(cell, table) : undefined

  if (configuredEditor !== undefined) {
    content = configuredEditor
  } else if (typeof cellDef === 'function' || (cellType && !(isEditing || isAlwaysEditable))) {
    const ctx = cell.getContext()
    const display =
      overrideValue === undefined
        ? ctx
        : {
            ...ctx,
            getValue: () => overrideValue,
            renderValue: () => overrideValue,
          }
    content =
      typeof cellDef === 'function'
        ? (cellDef as CellRenderer<TData>)(display)
        : resolveCellType(cellType!, display, column.columnDef.cellTypeProps)
  } else {
    content = (overrideValue !== undefined ? overrideValue : cell.renderValue()) as React.ReactNode
  }

  if (!cell.row.getIsGrouped()) return content

  if (column.id === cell.row.groupingColumnId) {
    const expanded = cell.row.getIsExpanded()
    return (
      <span className="yable-group-cell" style={{ paddingLeft: cell.row.depth * 16 }}>
        <button
          type="button"
          className="yable-group-toggle"
          aria-label={expanded ? 'Collapse group' : 'Expand group'}
          aria-expanded={expanded}
          onClick={cell.row.getToggleExpandedHandler()}
        >
          {expanded ? '▾' : '▸'}
        </button>
        <span className="yable-group-value">{String(cell.row.groupingValue ?? '')}</span>
        <span className="yable-group-count">({cell.row.getLeafRows().length})</span>
      </span>
    )
  }

  const aggDef = column.columnDef.aggregatedCell
  if (typeof aggDef === 'function') {
    return (aggDef as CellRenderer<TData>)(cell.getContext())
  }

  const aggVal = cell.getValue()
  return aggVal == null ? null : (aggVal as React.ReactNode)
}
