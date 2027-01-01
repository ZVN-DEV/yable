// @zvndev/yable-react — useKeyboardNavigation hook
// Attaches spreadsheet-style keyboard navigation to the table container.

import { useCallback, useEffect } from 'react'
import {
  canCellEnterEditMode,
  getFirstKeyboardCell,
  getLastKeyboardCell,
  getResolvedFocusedCell,
  type KeyboardNavigationCell,
  type RowData,
  type Table,
} from '@zvndev/yable-core'

export interface UseKeyboardNavigationOptions {
  /** Whether keyboard navigation is enabled. Default: true */
  enabled?: boolean
  /** The table container element ref */
  containerRef?: React.RefObject<HTMLElement | null>
}

export function useKeyboardNavigation<TData extends RowData>(
  table: Table<TData>,
  options: UseKeyboardNavigationOptions = {},
): void {
  const { enabled = true, containerRef } = options

  const focusedCell = table.getFocusedCell()
  const activeCell = table.getState().editing.activeCell
  const focusedRowIndex = focusedCell?.rowIndex ?? null
  const focusedColumnIndex = focusedCell?.columnIndex ?? null

  const focusCellElement = useCallback(
    (container: HTMLElement, cell: KeyboardNavigationCell): boolean => {
      const element = getCellElement(container, cell)
      if (!element) return false

      element.scrollIntoView?.({
        block: 'nearest',
        inline: 'nearest',
      })

      if (document.activeElement !== element) {
        element.focus({ preventScroll: true })
      }

      return true
    },
    [],
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled || table.options.enableKeyboardNavigation === false) return

      const target = event.target as HTMLElement | null
      if (target?.matches('[data-yable-sort]') && event.key === 'ArrowDown') {
        event.preventDefault()
        containerRef?.current?.querySelector<HTMLElement>('td[tabindex="0"]')?.focus()
        return
      }
      if (event.defaultPrevented || event.isComposing || isEditableTarget(target)) return

      const ctrlKey = event.ctrlKey || event.metaKey
      if (handleUndoRedoShortcut(event, table, ctrlKey)) return

      const currentFocusedCell = table.getFocusedCell() ?? getFirstKeyboardCell(table)

      switch (event.key) {
        case 'ArrowUp':
          event.preventDefault()
          if (
            !ctrlKey &&
            currentFocusedCell?.rowIndex === 0 &&
            target?.matches('td[data-column-id]')
          ) {
            const id = target.dataset.columnId!
            const headers =
              containerRef?.current?.querySelectorAll<HTMLElement>('th[data-column-id]')
            const sort =
              headers &&
              Array.from(headers)
                .find((header) => header.dataset.columnId === id)
                ?.querySelector<HTMLElement>('[data-yable-sort]')
            if (sort) {
              sort.focus()
              return
            }
          }
          table.moveFocus({ type: 'arrow', direction: 'up', ctrlKey })
          return

        case 'ArrowDown':
          event.preventDefault()
          table.moveFocus({ type: 'arrow', direction: 'down', ctrlKey })
          return

        case 'ArrowLeft':
          event.preventDefault()
          table.moveFocus({ type: 'arrow', direction: 'left', ctrlKey })
          return

        case 'ArrowRight':
          event.preventDefault()
          table.moveFocus({ type: 'arrow', direction: 'right', ctrlKey })
          return

        case 'Tab': {
          const boundary = event.shiftKey ? getFirstKeyboardCell(table) : getLastKeyboardCell(table)
          if (
            !currentFocusedCell ||
            !boundary ||
            (boundary.rowIndex === currentFocusedCell.rowIndex &&
              boundary.columnIndex === currentFocusedCell.columnIndex)
          )
            return
          event.preventDefault()
          table.moveFocus({ type: 'tab', shiftKey: event.shiftKey })
          return
        }

        case 'Home':
          event.preventDefault()
          table.moveFocus({ type: 'home', ctrlKey })
          return

        case 'End':
          event.preventDefault()
          table.moveFocus({ type: 'end', ctrlKey })
          return

        case 'PageUp':
          event.preventDefault()
          table.moveFocus({
            type: 'page',
            direction: 'up',
            pageSize: getVisiblePageSize(containerRef?.current, table),
          })
          return

        case 'PageDown':
          event.preventDefault()
          table.moveFocus({
            type: 'page',
            direction: 'down',
            pageSize: getVisiblePageSize(containerRef?.current, table),
          })
          return

        case 'F2': {
          const resolved = getResolvedFocusedCell(table, currentFocusedCell)
          if (!resolved) return
          if (!canCellEnterEditMode(table, resolved.row, resolved.column)) return

          event.preventDefault()
          table.startEditing(resolved.row.id, resolved.column.id)
          return
        }

        case 'Enter':
          if (!activeCell) return
          event.preventDefault()
          table.commitEdit()
          return

        case 'Escape':
          if (!activeCell) return
          event.preventDefault()
          table.cancelEdit()
          return
      }
    },
    [activeCell, containerRef, enabled, table],
  )

  useEffect(() => {
    if (!enabled || table.options.enableKeyboardNavigation === false) return

    const container = containerRef?.current
    if (!container) return

    container.addEventListener('keydown', handleKeyDown)

    return () => {
      container.removeEventListener('keydown', handleKeyDown)
    }
  }, [containerRef, enabled, handleKeyDown, table.options.enableKeyboardNavigation])

  useEffect(() => {
    if (!enabled || table.options.enableKeyboardNavigation === false) return
    if (focusedRowIndex === null || focusedColumnIndex === null) return
    if (activeCell) return

    const container = containerRef?.current
    if (!container) return

    if (container.querySelector('[role="menu"]')) return
    const nextFocusedCell = {
      rowIndex: focusedRowIndex,
      columnIndex: focusedColumnIndex,
    }

    if (focusCellElement(container, nextFocusedCell)) {
      return
    }

    const vertical = getVirtualScrollContainer(container)
    const horizontal = container.querySelector<HTMLElement>('.yable-horizontal-scroll-container')
    if (!vertical && !horizontal) return

    // The two windows can commit in different frames. Stop waiting on focus
    // changes so a late mount cannot steal focus from another control.
    const observer = new MutationObserver(() => {
      if (focusCellElement(container, nextFocusedCell)) stop()
    })
    const stop = () => {
      observer.disconnect()
      document.removeEventListener('focusin', stop)
    }
    observer.observe(container, { childList: true, subtree: true })
    document.addEventListener('focusin', stop)
    if (vertical) scrollVirtualRowIntoView(vertical, table, focusedRowIndex)
    if (horizontal) {
      const columns = table.getVisibleLeafColumns()
      const start = columns.slice(0, focusedColumnIndex).reduce((x, col) => x + col.getSize(), 0)
      const end = start + (columns[focusedColumnIndex]?.getSize() ?? 0)
      const left = Math.abs(horizontal.scrollLeft)
      const rtl = horizontal.closest('[dir]')?.getAttribute('dir') === 'rtl'
      if (start < left || end > left + horizontal.clientWidth) {
        horizontal.scrollLeft = (rtl ? -1 : 1) * start
      }
    }
    return stop
  }, [
    activeCell,
    containerRef,
    enabled,
    focusCellElement,
    focusedColumnIndex,
    focusedRowIndex,
    table,
  ])
}

function getCellElement(
  container: HTMLElement,
  cell: KeyboardNavigationCell,
): HTMLTableCellElement | null {
  return container.querySelector<HTMLTableCellElement>(
    `[data-row-index="${cell.rowIndex}"][data-column-index="${cell.columnIndex}"]`,
  )
}

function getVirtualScrollContainer(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('.yable-virtual-scroll-container')
}

function getEstimatedRowHeight<TData extends RowData>(
  table: Table<TData>,
  rowIndex: number,
): number {
  const rowHeight = table.options.rowHeight

  if (typeof rowHeight === 'function') {
    return rowHeight(rowIndex)
  }

  if (typeof rowHeight === 'number') {
    return rowHeight
  }

  return table.options.estimateRowHeight ?? 40
}

function getEstimatedRowOffset<TData extends RowData>(
  table: Table<TData>,
  rowIndex: number,
): number {
  const rowHeight = table.options.rowHeight

  if (typeof rowHeight === 'function') {
    let offset = 0
    for (let index = 0; index < rowIndex; index++) {
      offset += rowHeight(index)
    }
    return offset
  }

  const estimatedRowHeight = getEstimatedRowHeight(table, rowIndex)
  return rowIndex * estimatedRowHeight
}

function scrollVirtualRowIntoView<TData extends RowData>(
  container: HTMLElement,
  table: Table<TData>,
  rowIndex: number,
): void {
  const rowTop = getEstimatedRowOffset(table, rowIndex)
  const rowHeight = getEstimatedRowHeight(table, rowIndex)
  const rowBottom = rowTop + rowHeight

  if (rowTop < container.scrollTop) {
    container.scrollTop = rowTop
    return
  }

  const viewportBottom = container.scrollTop + container.clientHeight
  if (rowBottom > viewportBottom) {
    container.scrollTop = rowBottom - container.clientHeight
  }
}

function getVisiblePageSize<TData extends RowData>(
  container: HTMLElement | null | undefined,
  table: Table<TData>,
): number {
  if (!container) return 10

  const scrollContainer = getVirtualScrollContainer(container) ?? container
  const estimatedRowHeight = getEstimatedRowHeight(table, table.getFocusedCell()?.rowIndex ?? 0)

  if (estimatedRowHeight <= 0) return 10

  return Math.max(1, Math.floor(scrollContainer.clientHeight / estimatedRowHeight))
}

function handleUndoRedoShortcut<TData extends RowData>(
  event: KeyboardEvent,
  table: Table<TData>,
  ctrlKey: boolean,
): boolean {
  if (!ctrlKey || event.altKey || table.options.enableUndoRedo !== true) {
    return false
  }

  const key = event.key.toLowerCase()
  if (key === 'z') {
    event.preventDefault()
    if (event.shiftKey) {
      if (table.canRedo()) table.redo()
      return true
    }
    if (table.canUndo()) table.undo()
    return true
  }

  if (key !== 'y') return false
  event.preventDefault()
  if (table.canRedo()) table.redo()
  return true
}

function isEditableTarget(element: HTMLElement | null): boolean {
  if (!element) return false

  return (
    element.isContentEditable ||
    !!element.closest(
      'input, textarea, select, button, a[href], [contenteditable="true"], [role="menu"], [role="menuitem"], [role="button"], [role="listbox"]',
    )
  )
}
