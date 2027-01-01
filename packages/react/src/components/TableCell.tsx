// @zvndev/yable-react — Table Cell Component

import React, { useCallback } from 'react'
import { canCellEnterEditMode, type RowData, type Table, type Cell } from '@zvndev/yable-core'
import { CellStatusBadge } from './CellStatusBadge'
import { FillHandle } from './FillHandle'
import { fillDown } from '../hooks/useFillHandle'
import { renderCellContent } from './renderCellContent'

interface TableCellProps<TData extends RowData> {
  cell: Cell<TData, unknown>
  table: Table<TData>
  rowIndex: number
  columnIndex: number
  isFocused: boolean
  isTabStop: boolean
  rowSpan?: number
  /** Mousedown handler for the fill handle; when present and the table has
   * `enableFillHandle`, the focused cell renders a drag-to-fill corner. */
  onFillHandleMouseDown?: (rowIndex: number, columnIndex: number, e: React.MouseEvent) => void
}

export function TableCell<TData extends RowData>({
  cell,
  table,
  rowIndex,
  columnIndex,
  isFocused,
  isTabStop,
  rowSpan,
  onFillHandleMouseDown,
}: TableCellProps<TData>) {
  const column = cell.column
  const isEditing = cell.getIsEditing()
  const isAlwaysEditable = cell.getIsAlwaysEditable()
  const pinned = column.getIsPinned()
  const keyboardNavigationEnabled = table.options.enableKeyboardNavigation !== false
  const cellSelectionEnabled =
    table.options.enableCellSelection !== false && column.columnDef.enableCellSelection !== false

  const style: React.CSSProperties = {
    width: column.getSize(),
    minWidth: column.columnDef.minSize,
    maxWidth: column.columnDef.maxSize,
  }

  if (pinned) {
    style.position = 'sticky'
    if (pinned === 'left') {
      style.left = column.getStart('left')
    } else {
      style.right = column.getStart('right')
    }
  }

  const cellStatus = table.getCellStatus(cell.row.id, column.id)
  const cellErrorMessage = table.getCellErrorMessage(cell.row.id, column.id)
  const cellConflictWith = table.getCellConflictWith(cell.row.id, column.id)
  const selectionRange = table.getCellSelectionRange()
  const selectionEdges = table.getCellSelectionEdges(rowIndex, columnIndex)
  const isCellSelected = selectionEdges !== null
  const isMultiCellSelection =
    selectionRange !== null &&
    (selectionRange.start.rowIndex !== selectionRange.end.rowIndex ||
      selectionRange.start.columnIndex !== selectionRange.end.columnIndex)

  const isGroupRow = cell.row.getIsGrouped()
  const content = renderCellContent(cell, table)

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      // Group header rows aren't editable; the toggle button handles expansion.
      if (cell.row.getIsGrouped() || isInteractiveClickTarget(e.target as HTMLElement)) return
      table.events.emit('cell:click', {
        cell,
        row: cell.row,
        column: cell.column,
        event: e.nativeEvent,
      } as any)

      // Start editing on click if column is editable
      if (
        canCellEnterEditMode(table, cell.row, column) &&
        !isAlwaysEditable &&
        !isEditing &&
        !isMultiCellSelection &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey
      ) {
        table.startEditing(cell.row.id, column.id)
      }
    },
    [cell, column, isAlwaysEditable, isEditing, isMultiCellSelection, table],
  )

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      table.events.emit('cell:dblclick', {
        cell,
        row: cell.row,
        column: cell.column,
        event: e.nativeEvent,
      } as any)
    },
    [table, cell],
  )

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      table.events.emit('cell:contextmenu', {
        cell,
        row: cell.row,
        column: cell.column,
        event: e.nativeEvent,
      } as any)
    },
    [table, cell],
  )

  const handleFocus = useCallback(
    (event: React.FocusEvent<HTMLTableCellElement>) => {
      if (!keyboardNavigationEnabled || event.target !== event.currentTarget) return
      const focused = table.getFocusedCell()
      if (focused?.rowIndex === rowIndex && focused.columnIndex === columnIndex) return
      table.setFocusedCell({ rowIndex, columnIndex })
    },
    [columnIndex, keyboardNavigationEnabled, rowIndex, table],
  )

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLTableCellElement>) => {
      if (e.button !== 0) return
      if (!cellSelectionEnabled) return

      const clickTarget = e.target as HTMLElement | null
      if (isInteractiveClickTarget(clickTarget)) return

      e.preventDefault()
      table.startCellRangeSelection({ rowIndex, columnIndex }, { extend: e.shiftKey })
      e.currentTarget.focus({ preventScroll: true })
    },
    [cellSelectionEnabled, columnIndex, rowIndex, table],
  )

  const handleMouseEnter = useCallback(() => {
    if (!cellSelectionEnabled) return
    if (!table.getState().cellSelection?.isDragging) return
    table.updateCellRangeSelection({ rowIndex, columnIndex })
  }, [cellSelectionEnabled, columnIndex, rowIndex, table])

  const handleMouseUp = useCallback(() => {
    if (!table.getState().cellSelection?.isDragging) return
    table.endCellRangeSelection()
  }, [table])

  const cellClassNameDef = column.columnDef.cellClassName
  const userClassName =
    typeof cellClassNameDef === 'function' ? cellClassNameDef(cell.getContext()) : cellClassNameDef

  const cellStyleDef = column.columnDef.cellStyle
  const userStyle =
    typeof cellStyleDef === 'function' ? cellStyleDef(cell.getContext()) : cellStyleDef

  const mergedStyle = userStyle ? { ...style, ...userStyle } : style

  // Fill handle renders on the focused cell when the feature is enabled.
  const showFillHandle =
    isFocused &&
    Boolean(table.options.enableFillHandle) &&
    table.options.enableCellEditing !== false &&
    onFillHandleMouseDown != null &&
    !isGroupRow

  const classNames = [
    'yable-td',
    isFocused && 'yable-cell--focused',
    isCellSelected && 'yable-cell--selected',
    rowSpan && rowSpan > 1 && 'yable-cell--row-spanned',
    selectionEdges?.top && 'yable-cell--selection-top',
    selectionEdges?.right && 'yable-cell--selection-right',
    selectionEdges?.bottom && 'yable-cell--selection-bottom',
    selectionEdges?.left && 'yable-cell--selection-left',
    userClassName,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <td
      className={classNames}
      style={mergedStyle}
      data-editing={isEditing || undefined}
      data-focused={isFocused || undefined}
      data-pinned={pinned || undefined}
      data-cell-status={cellStatus !== 'idle' ? cellStatus : undefined}
      data-column-id={column.id}
      data-align={column.columnDef.align || undefined}
      data-grouped={isGroupRow || undefined}
      data-row-index={rowIndex}
      data-column-index={columnIndex}
      data-row-span={rowSpan && rowSpan > 1 ? rowSpan : undefined}
      data-cell-selected={isCellSelected || undefined}
      aria-rowindex={rowIndex + 1}
      aria-colindex={columnIndex + 1}
      role="gridcell"
      rowSpan={rowSpan}
      tabIndex={keyboardNavigationEnabled ? (isTabStop ? 0 : -1) : undefined}
      aria-keyshortcuts={showFillHandle ? 'Control+D Meta+D' : undefined}
      onKeyDown={
        showFillHandle
          ? (event) => {
              if (
                event.target !== event.currentTarget ||
                event.defaultPrevented ||
                event.altKey ||
                event.shiftKey ||
                !(event.ctrlKey || event.metaKey) ||
                event.key.toLowerCase() !== 'd'
              )
                return
              if (fillDown(table, rowIndex, columnIndex)) event.preventDefault()
            }
          : undefined
      }
      onMouseDown={handleMouseDown}
      onMouseEnter={handleMouseEnter}
      onMouseUp={handleMouseUp}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      onFocus={handleFocus}
    >
      {content}
      {cellStatus === 'error' && (
        <CellStatusBadge
          status="error"
          message={cellErrorMessage}
          onRetry={() => void table.retryCommit(cell.row.id, column.id)}
          onDismiss={() => table.dismissCommit(cell.row.id, column.id)}
        />
      )}
      {cellStatus === 'conflict' && (
        <CellStatusBadge
          status="conflict"
          conflictWith={cellConflictWith}
          onRetry={() => void table.retryCommit(cell.row.id, column.id)}
          onDismiss={() => table.dismissCommit(cell.row.id, column.id)}
        />
      )}
      {showFillHandle && onFillHandleMouseDown && (
        <FillHandle
          rowIndex={rowIndex}
          columnIndex={columnIndex}
          onMouseDown={onFillHandleMouseDown}
        />
      )}
    </td>
  )
}

function isInteractiveClickTarget(element: HTMLElement | null): boolean {
  if (!element) return false

  const interactive = element.closest(
    'input, textarea, select, button, a[href], [contenteditable="true"]',
  )

  return interactive !== null
}
