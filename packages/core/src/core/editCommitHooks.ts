// @zvndev/yable-core — per-column editConfig.commit dispatch
//
// Shared by every commit path (single-cell `stopEdit`, full-row
// `commitRowEdit`, and `commitAllPending`) so a column's `editConfig.commit`
// fires exactly once per committed cell, regardless of how the commit was
// triggered.

import type { RowData, Table, Row, ColumnDefExtensions, EditingState } from '../types'
import type { CellPatch } from '../features/commits/types'
import { getCommitCoordinator } from './table'

/** Recheck the latest permissions and validators, including on retry. */
export function getEditErrors<TData extends RowData>(
  table: Table<TData>,
  changes: EditingState['pendingValues'],
) {
  const errors: Record<string, Record<string, string>> = Object.create(null)
  for (const [rowId, values] of Object.entries(changes)) {
    let row: Row<TData> | undefined
    try {
      row = table.getRow(rowId, true)
    } catch {
      // A removed row cannot accept writes.
    }
    for (const [columnId, value] of Object.entries(values)) {
      const def = table.getColumn(columnId)?.columnDef as
        | Partial<ColumnDefExtensions<TData>>
        | undefined
      let error: string | null | undefined
      try {
        // Programmatic edits need not opt into an editor, but must respect explicit locks.
        const editable = def?.editable
        if (
          !row ||
          !def ||
          table.options.enableCellEditing === false ||
          (typeof editable === 'function' ? !editable(row) : editable === false)
        ) {
          error = 'Cell is not editable'
        } else {
          error = def.editConfig?.validate?.(value, row)
        }
      } catch (cause) {
        error = 'Validation failed'
        console.error('[yable] Edit check failed:', cause)
      }
      if (error) {
        const fields = (errors[rowId] ??= Object.create(null))
        fields[columnId] = error
      }
    }
  }
  return errors
}

/** Route each accepted value exactly once, regardless of which editor submitted it. */
export function submitChanges<TData extends RowData>(
  table: Table<TData>,
  changes: EditingState['pendingValues'],
) {
  const patches: Omit<CellPatch, 'signal' | 'row'>[] = []
  const legacy: EditingState['pendingValues'] = Object.create(null)
  for (const [rowId, values] of Object.entries(changes)) {
    let row: Row<TData> | undefined
    try {
      row = table.getRow(rowId, true)
    } catch {
      // An externally removed row has no previous value.
    }
    for (const [columnId, value] of Object.entries(values)) {
      if (table.options.onCommit || table.getColumn(columnId)?.columnDef.commit) {
        patches.push({ rowId, columnId, value, previousValue: row?.getValue(columnId) })
      } else if (table.options.onEditCommit) {
        const fields = (legacy[rowId] ??= Object.create(null))
        fields[columnId] = value
      }
    }
  }

  try {
    fireColumnCommitHooks(table, changes)
    if (Object.keys(legacy).length) {
      table.options.onEditCommit?.(legacy as Record<string, Partial<TData>>)
    }
  } catch (cause) {
    // A synchronous hook failed before coordinator handoff. Restore submitted
    // values without overwriting drafts created by a reentrant callback.
    table.setEditing((old) => {
      const pendingValues = Object.assign(Object.create(null), old.pendingValues)
      for (const [rowId, values] of Object.entries(changes)) {
        pendingValues[rowId] = { ...values, ...pendingValues[rowId] }
      }
      return { ...old, pendingValues }
    })
    console.error('[yable] Edit hook failed; drafts restored:', cause)
    return
  }
  return getCommitCoordinator(table as Table<RowData>)?.dispatch(patches)
}

/**
 * Fire each committed cell's per-column `editConfig.commit(row, value)` hook.
 *
 * @param table   The table instance.
 * @param changes Committed values, keyed `{ [rowId]: { [columnId]: value } }`
 *                — the same shape as the `onEditCommit` payload.
 */
export function fireColumnCommitHooks<TData extends RowData>(
  table: Table<TData>,
  changes: Record<string, Record<string, unknown>>,
): void {
  for (const rowId of Object.keys(changes)) {
    const cells = changes[rowId]
    if (!cells) continue

    // Resolve the (pre-commit) row lazily and once per row — only when at least
    // one of its columns actually defines a commit hook.
    let row: Row<TData> | undefined
    let rowResolved = false

    for (const columnId of Object.keys(cells)) {
      const column = table.getColumn(columnId)
      if (!column) continue

      const editConfig = (
        column.columnDef as typeof column.columnDef & Partial<ColumnDefExtensions<TData>>
      ).editConfig
      const commit = editConfig?.commit
      if (!commit) continue

      if (!rowResolved) {
        try {
          row = table.getRow(rowId, true)
        } catch {
          row = undefined
        }
        rowResolved = true
      }
      if (row) commit(row, cells[columnId])
    }
  }
}
