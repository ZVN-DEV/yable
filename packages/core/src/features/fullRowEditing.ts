// @zvndev/yable-core — Full Row Editing Feature
// All editable cells in a row edit simultaneously.
// Tab moves between cells within the row, Enter commits, Escape cancels.

import type { RowData, Table, ColumnDefExtensions, EditingState, YableEventMap } from '../types'
import { submitChanges } from '../core/editCommitHooks'
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RowEditingState {
  /** Set of row IDs currently being edited */
  editingRows: Set<string>
}

export interface RowEditStartEvent<TData extends RowData> {
  rowId: string
  row: import('../types').Row<TData>
}

export interface RowEditCommitEvent<TData extends RowData> {
  rowId: string
  row: import('../types').Row<TData>
  values: Record<string, unknown>
}

export interface RowEditCancelEvent<TData extends RowData> {
  rowId: string
  row: import('../types').Row<TData>
}

// ---------------------------------------------------------------------------
// Full Row Editing Integration
// ---------------------------------------------------------------------------

/**
 * Creates row-level editing capabilities that coordinate with per-cell editing.
 * This adds `startRowEditing`, `commitRowEdit`, and `cancelRowEdit` methods.
 */
export function createFullRowEditingIntegration<TData extends RowData>(
  table: Table<TData>,
): {
  clearSnapshots: () => void
  /** Get set of currently editing row IDs */
  getEditingRows: () => Set<string>
  /** Start editing all editable cells in a row */
  startRowEditing: (rowId: string) => void
  /** Commit all pending values for a row */
  commitRowEdit: (rowId: string) => void
  /** Cancel editing for a row, discarding pending values */
  cancelRowEdit: (rowId: string) => void
  /** Check if a row is being edited */
  isRowEditing: (rowId: string) => boolean
  /** Get editable column IDs for a row */
  getEditableColumns: (rowId: string) => string[]
} {
  const snapshots = new Map<string, Record<string, unknown> | undefined>()
  const getEditingRows = () => new Set(table.getState().editing.editingRows ?? [])

  const setRowEditing = (rowId: string, editing: boolean) => {
    table.setEditing((old: EditingState) => {
      const editingRows = new Set(old.editingRows ?? [])
      if (editing) {
        editingRows.add(rowId)
      } else {
        editingRows.delete(rowId)
      }

      return {
        ...old,
        editingRows: Array.from(editingRows),
      }
    })
  }

  const getEditableColumns = (rowId: string): string[] => {
    const columns = table.getAllLeafColumns()
    let row: import('../types').Row<TData>
    try {
      row = table.getRow(rowId, true)
    } catch {
      return []
    }

    return columns
      .filter((col) => {
        const def = col.columnDef as typeof col.columnDef & Partial<ColumnDefExtensions<TData>>
        const editable = def.editable
        if (typeof editable === 'function') return editable(row)
        // Infer editable: true when editConfig is present and editable is not explicitly false
        if (editable === undefined && def.editConfig != null) return true
        return !!editable
      })
      .map((col) => col.id)
  }

  const startRowEditing = (rowId: string) => {
    let row: import('../types').Row<TData>
    try {
      row = table.getRow(rowId, true)
    } catch {
      return
    }

    if (getEditingRows().has(rowId)) return
    snapshots.set(rowId, table.getState().editing.pendingValues[rowId])
    setRowEditing(rowId, true)

    // Initialize pending values for all editable columns with current values
    const editableColumnIds = getEditableColumns(rowId)
    for (const colId of editableColumnIds) {
      const currentPending = table.getPendingValue(rowId, colId)
      if (currentPending === undefined) {
        table.setPendingValue(rowId, colId, row.getValue(colId))
      }
    }

    // Set the first editable cell as active
    if (editableColumnIds.length > 0) {
      table.startEditing(rowId, editableColumnIds[0]!)
    }

    table.events.emit('row:edit:start', {
      rowId,
      row,
    } as YableEventMap<TData>['row:edit:start'])
  }

  const commitRowEdit = (rowId: string) => {
    let row: import('../types').Row<TData>
    try {
      row = table.getRow(rowId, true)
    } catch {
      setRowEditing(rowId, false)
      return
    }

    // Gather all pending values for this row
    const pendingRow = table.getPendingRow(rowId)
    const values: Record<string, unknown> = pendingRow ? { ...pendingRow } : {}

    if (table.getValidationErrors()[rowId]) return

    snapshots.delete(rowId)
    setRowEditing(rowId, false)
    const submit = table.options.autoCommit !== false
    table.setEditing((old: EditingState) => {
      const pendingValues = { ...old.pendingValues }
      if (submit) delete pendingValues[rowId]
      return {
        ...old,
        pendingValues,
        activeCell: old.activeCell?.rowId === rowId ? undefined : old.activeCell,
      }
    })

    if (submit && !submitChanges(table, { [rowId]: values })) return
    table.events.emit('row:edit:commit', {
      rowId,
      row,
      values,
    } as YableEventMap<TData>['row:edit:commit'])
  }

  const cancelRowEdit = (rowId: string) => {
    if (!getEditingRows().has(rowId)) return
    let row: import('../types').Row<TData>
    try {
      row = table.getRow(rowId, true)
    } catch {
      setRowEditing(rowId, false)
      return
    }

    setRowEditing(rowId, false)

    const snapshot = snapshots.get(rowId)
    snapshots.delete(rowId)
    table.setEditing((old: EditingState) => {
      const pendingValues = { ...(old.pendingValues ?? {}) }
      if (snapshot) pendingValues[rowId] = snapshot
      else delete pendingValues[rowId]
      return {
        ...old,
        pendingValues,
        activeCell: old.activeCell?.rowId === rowId ? undefined : old.activeCell,
      }
    })

    table.events.emit('row:edit:cancel', {
      rowId,
      row,
    } as YableEventMap<TData>['row:edit:cancel'])
  }

  const isRowEditing = (rowId: string) => getEditingRows().has(rowId)

  return {
    clearSnapshots: () => snapshots.clear(),
    getEditingRows,
    startRowEditing,
    commitRowEdit,
    cancelRowEdit,
    isRowEditing,
    getEditableColumns,
  }
}

// ---------------------------------------------------------------------------
// Keyboard Navigation Helper
// ---------------------------------------------------------------------------

/**
 * Handle keyboard events for row editing.
 * - Tab / Shift+Tab: move between editable cells within the row
 * - Enter: commit row edit
 * - Escape: cancel row edit
 */
export function handleRowEditKeyDown<TData extends RowData>(
  e: KeyboardEvent,
  rowId: string,
  table: Table<TData>,
  integration: ReturnType<typeof createFullRowEditingIntegration<TData>>,
): void {
  if (!integration.isRowEditing(rowId)) return

  if (e.key === 'Enter') {
    e.preventDefault()
    integration.commitRowEdit(rowId)
    return
  }

  if (e.key === 'Escape') {
    e.preventDefault()
    integration.cancelRowEdit(rowId)
    return
  }

  if (e.key === 'Tab') {
    e.preventDefault()
    const editableColumns = integration.getEditableColumns(rowId)
    if (editableColumns.length === 0) return

    const editing = table.getState().editing
    const currentColId = editing?.activeCell?.columnId
    const currentIndex = currentColId ? editableColumns.indexOf(currentColId) : -1

    let nextIndex: number
    if (e.shiftKey) {
      // Move backward
      nextIndex = currentIndex <= 0 ? editableColumns.length - 1 : currentIndex - 1
    } else {
      // Move forward
      nextIndex = currentIndex >= editableColumns.length - 1 ? 0 : currentIndex + 1
    }

    const nextColId = editableColumns[nextIndex]
    if (nextColId) {
      table.startEditing(rowId, nextColId)
    }
  }
}
