// @zvndev/yable-react — useFillHandle hook
// Tracks drag state for the fill handle corner square.

import { useState, useCallback, useEffect, useRef } from 'react'
import {
  canCellEnterEditMode,
  getInteractionRows,
  type RowData,
  type Table,
} from '@zvndev/yable-core'

export interface FillHandleDragState {
  isDragging: boolean
  sourceCell: { rowIndex: number; columnIndex: number } | null
  currentCell: { rowIndex: number; columnIndex: number } | null
}

export interface UseFillHandleOptions {
  /** Whether fill handle is enabled. Default: true */
  enabled?: boolean
}

export interface UseFillHandleReturn {
  dragState: FillHandleDragState
  onFillHandleMouseDown: (rowIndex: number, columnIndex: number, e: React.MouseEvent) => void
}

/**
 * React hook for fill handle drag tracking.
 * Returns drag state and a mousedown handler to attach to the FillHandle component.
 */
export function useFillHandle<TData extends RowData>(
  table: Table<TData>,
  options: UseFillHandleOptions = {},
): UseFillHandleReturn {
  const { enabled = true } = options

  const [dragState, setDragState] = useState<FillHandleDragState>({
    isDragging: false,
    sourceCell: null,
    currentCell: null,
  })

  const gesture = useRef<{
    root: Element
    pointerId?: number
    rows: string[]
    columns: string[]
  } | null>(null)

  const onFillHandleMouseDown = useCallback(
    (rowIndex: number, columnIndex: number, e: React.MouseEvent) => {
      if (
        !enabled ||
        gesture.current ||
        e.button !== 0 ||
        table.options.enableCellEditing === false
      )
        return
      const handle = e.currentTarget
      const root = handle.closest('[role="grid"]') ?? handle.closest('table')
      if (!root) return
      e.preventDefault()
      e.stopPropagation()

      const pointerId = e.type === 'pointerdown' ? (e as React.PointerEvent).pointerId : undefined
      if (pointerId !== undefined) {
        try {
          handle.setPointerCapture?.(pointerId)
        } catch {
          // A synthetic pointer may not support capture; document listeners still track it.
        }
      }
      gesture.current = {
        root,
        pointerId,
        rows: getInteractionRows(table).map((row) => row.id),
        columns: table.getVisibleLeafColumns().map((column) => column.id),
      }
      setDragState({
        isDragging: true,
        sourceCell: { rowIndex, columnIndex },
        currentCell: { rowIndex, columnIndex },
      })
    },
    [enabled, table],
  )

  const source = dragState.sourceCell
  useEffect(() => {
    const drag = gesture.current
    if (!drag || !source) return
    const doc = drag.root.ownerDocument
    const pointer = drag.pointerId !== undefined
    const owns = (event: MouseEvent) =>
      gesture.current === drag && (!pointer || (event as PointerEvent).pointerId === drag.pointerId)
    const cancel = () => {
      gesture.current = null
      setDragState({ isDragging: false, sourceCell: null, currentCell: null })
    }
    if (!enabled) {
      cancel()
      return
    }

    const hit = (event: MouseEvent) => {
      const td = doc
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest('td[data-column-id][data-row-index][data-column-index]')
      if (!td || (td.closest('[role="grid"]') ?? td.closest('table')) !== drag.root) return null
      const rowIndex = Number(td.getAttribute('data-row-index'))
      const columnIndex = Number(td.getAttribute('data-column-index'))
      if (
        drag.rows[rowIndex] !== td.closest('tr')?.getAttribute('data-row-id') ||
        drag.columns[columnIndex] !== td.getAttribute('data-column-id')
      )
        return null
      return { rowIndex, columnIndex }
    }
    const move = (event: MouseEvent) => {
      if (!owns(event)) return
      const currentCell = hit(event)
      setDragState((old) => ({ ...old, currentCell }))
    }
    const finish = (event: MouseEvent) => {
      if (!owns(event)) return
      const target = hit(event)
      cancel()
      if (
        !target ||
        !drag.root.isConnected ||
        (target.rowIndex === source.rowIndex && target.columnIndex === source.columnIndex)
      )
        return
      const rows = getInteractionRows(table)
      const columns = table.getVisibleLeafColumns()
      // Sorting or hiding a column during a drag must not redirect the edit.
      if (
        drag.rows.some((id, i) => rows[i]?.id !== id) ||
        drag.columns.some((id, i) => columns[i]?.id !== id)
      )
        return
      table.fillRange(
        {
          startRow: source.rowIndex,
          endRow: source.rowIndex,
          startCol: source.columnIndex,
          endCol: source.columnIndex,
        },
        {
          startRow: Math.min(source.rowIndex, target.rowIndex),
          endRow: Math.max(source.rowIndex, target.rowIndex),
          startCol: Math.min(source.columnIndex, target.columnIndex),
          endCol: Math.max(source.columnIndex, target.columnIndex),
        },
      )
    }
    const abort = (event: PointerEvent) => {
      if (owns(event)) cancel()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        cancel()
      }
    }
    const moveType = pointer ? 'pointermove' : 'mousemove'
    const endType = pointer ? 'pointerup' : 'mouseup'
    doc.addEventListener(moveType, move)
    doc.addEventListener(endType, finish)
    doc.addEventListener('keydown', escape, true)
    doc.defaultView?.addEventListener('blur', cancel)
    if (pointer) doc.addEventListener('pointercancel', abort)
    return () => {
      doc.removeEventListener(moveType, move)
      doc.removeEventListener(endType, finish)
      doc.removeEventListener('keydown', escape, true)
      doc.defaultView?.removeEventListener('blur', cancel)
      if (pointer) doc.removeEventListener('pointercancel', abort)
    }
  }, [source, table, enabled])

  return { dragState, onFillHandleMouseDown }
}

/** Fill only the focused destination, or rows below the first row of its selection. */
export function fillDown<TData extends RowData>(
  table: Table<TData>,
  rowIndex: number,
  columnIndex: number,
) {
  if (!table.options.enableFillHandle || table.options.enableCellEditing === false) return false
  const range = table.getCellSelectionRange()
  let startRow = rowIndex - 1,
    endRow = rowIndex,
    startCol = columnIndex,
    endCol = columnIndex
  if (range && range.start.rowIndex !== range.end.rowIndex) {
    startRow = Math.min(range.start.rowIndex, range.end.rowIndex)
    endRow = Math.max(range.start.rowIndex, range.end.rowIndex)
    startCol = Math.min(range.start.columnIndex, range.end.columnIndex)
    endCol = Math.max(range.start.columnIndex, range.end.columnIndex)
    if (rowIndex < startRow || rowIndex > endRow || columnIndex < startCol || columnIndex > endCol)
      return false
  }
  if (startRow < 0) return false
  const rows = getInteractionRows(table)
  const columns = table.getVisibleLeafColumns().slice(startCol, endCol + 1)
  const eligible = rows.slice(startRow + 1, endRow + 1).some((row) =>
    columns.some((column) => {
      try {
        return canCellEnterEditMode(table, row, column)
      } catch {
        return false
      }
    }),
  )
  if (!eligible) return false
  table.fillRange(
    { startRow, endRow: startRow, startCol, endCol },
    { startRow, endRow, startCol, endCol },
  )
  return true
}
