// @zvndev/yable-core — Undo/Redo Feature
// Configurable undo/redo stack for cell value changes.

import type { RowData, Table, Row, Column, ColumnDefExtensions } from '../types'
import { canCellEnterEditMode } from './keyboardNavigation'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface RangeChange {
  rowId: string
  columnId: string
  value: unknown
  wasPending: boolean
  previous: unknown
}

export interface UndoAction {
  /** When present the action represents one entire spreadsheet gesture. */
  changes?: RangeChange[]
  type: 'cell-edit'
  rowId: string
  columnId: string
  oldValue: unknown
  newValue: unknown
  timestamp: number
}

export interface UndoRedoState {
  undoStack: UndoAction[]
  redoStack: UndoAction[]
  maxSize: number
}

export interface UndoRedoOptions {
  /** Maximum number of undo actions to keep. Default: 50 */
  undoStackSize?: number
  /** Enable undo/redo. Default: true when options are provided */
  enableUndoRedo?: boolean
}

// ---------------------------------------------------------------------------
// UndoStack Class
// ---------------------------------------------------------------------------

export class UndoStack {
  private undoStack: UndoAction[] = []
  private redoStack: UndoAction[] = []
  private maxSize: number

  constructor(maxSize: number = 50) {
    this.maxSize = maxSize
  }

  push(action: UndoAction): void {
    this.undoStack.push(action)

    // Trim stack if it exceeds max size
    if (this.undoStack.length > this.maxSize) {
      this.undoStack = this.undoStack.slice(this.undoStack.length - this.maxSize)
    }

    // Clear redo stack on new action (standard undo/redo behavior)
    this.redoStack = []
  }

  undo(): UndoAction | undefined {
    const action = this.undoStack.pop()
    if (action) {
      this.redoStack.push(action)
    }
    return action
  }

  redo(): UndoAction | undefined {
    const action = this.redoStack.pop()
    if (action) {
      this.undoStack.push(action)
    }
    return action
  }

  canUndo(): boolean {
    return this.undoStack.length > 0
  }

  canRedo(): boolean {
    return this.redoStack.length > 0
  }

  clear(): void {
    this.undoStack = []
    this.redoStack = []
  }

  getState(): UndoRedoState {
    return {
      undoStack: [...this.undoStack],
      redoStack: [...this.redoStack],
      maxSize: this.maxSize,
    }
  }
}

// ---------------------------------------------------------------------------
// Integration helpers
// ---------------------------------------------------------------------------

const history = new WeakMap<object, UndoStack>()

export function acceptsRangeValue<TData extends RowData>(
  table: Table<TData>,
  row: Row<TData>,
  column: Column<TData, unknown>,
  value: unknown,
): boolean {
  try {
    if (!canCellEnterEditMode(table, row, column)) return false
    const config = (column.columnDef as Partial<ColumnDefExtensions<TData>>).editConfig
    return !config?.validate?.(value, row)
  } catch {
    return false
  }
}

function publishRange<TData extends RowData>(
  table: Table<TData>,
  changes: RangeChange[],
  undo = false,
) {
  table.setEditing((old) => {
    const pendingValues = { ...old.pendingValues }
    const touched = new Set<string>()
    for (const { rowId, columnId, value, previous, wasPending } of changes) {
      if (!touched.has(rowId)) {
        Object.defineProperty(pendingValues, rowId, {
          value: { ...old.pendingValues[rowId] },
          configurable: true,
          enumerable: true,
          writable: true,
        })
        touched.add(rowId)
      }
      const draft = pendingValues[rowId]!
      if (undo && !wasPending) delete draft[columnId]
      else
        Object.defineProperty(draft, columnId, {
          value: undo ? previous : value,
          configurable: true,
          enumerable: true,
          writable: true,
        })
    }
    for (const id of touched) if (!Object.keys(pendingValues[id]!).length) delete pendingValues[id]
    return { ...old, pendingValues }
  })
}

/** Publish validated changes once and remember the exact previous draft, including absent keys. */
export function stageRange<TData extends RowData>(
  table: Table<TData>,
  cells: { rowId: string; columnId: string; value: unknown }[],
) {
  if (!cells.length) return
  const drafts = table.getState().editing.pendingValues
  const changes = cells.map((cell) => {
    const draft = drafts[cell.rowId]
    return {
      ...cell,
      previous: draft?.[cell.columnId],
      wasPending: !!draft && Object.prototype.hasOwnProperty.call(draft, cell.columnId),
    }
  })
  const first = changes[0]!
  history.get(table)?.push({
    type: 'cell-edit',
    rowId: first.rowId,
    columnId: first.columnId,
    oldValue: first.previous,
    newValue: first.value,
    timestamp: Date.now(),
    changes,
  })
  publishRange(table, changes)
}

/**
 * Creates an UndoStack instance and wires it into the table's setPendingValue
 * so that every cell edit is automatically tracked.
 */
export function createUndoRedoIntegration<TData extends RowData>(
  table: Table<TData>,
  options?: UndoRedoOptions,
): {
  undoStack: UndoStack
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  clearUndoHistory: () => void
} {
  const maxSize = options?.undoStackSize ?? 50
  const stack = new UndoStack(maxSize)
  history.set(table, stack)

  // Store the original setPendingValue so we can wrap it
  const originalSetPendingValue = table.setPendingValue.bind(table)

  // Wrap setPendingValue to track undo actions
  table.setPendingValue = (rowId: string, columnId: string, value: unknown) => {
    // Capture old value before applying
    const oldValue =
      table.getPendingValue(rowId, columnId) ??
      (() => {
        try {
          const row = table.getRow(rowId, true)
          return row.getValue(columnId)
        } catch {
          return undefined
        }
      })()

    // Push onto undo stack
    stack.push({
      type: 'cell-edit',
      rowId,
      columnId,
      oldValue,
      newValue: value,
      timestamp: Date.now(),
    })

    // Call original
    originalSetPendingValue(rowId, columnId, value)
  }

  // Replaying an old gesture must not restore writes after permission changes.
  // Dropping a draft during undo does not submit a value for validation.
  function canReplay(changes: RangeChange[], undo = false) {
    const rows = table.getCoreRowModel().rowsById
    return changes.every((change) => {
      if (undo && !change.wasPending) return true
      const row = rows[change.rowId]
      const column = table.getColumn(change.columnId)
      return (
        row &&
        column &&
        acceptsRangeValue(table, row, column, undo ? change.previous : change.value)
      )
    })
  }

  const undo = () => {
    const action = stack.undo()
    if (!action) return

    if (action.changes && !canReplay(action.changes, true)) {
      stack.redo()
      return
    }

    // Apply the old value
    if (action.changes) publishRange(table, action.changes, true)
    else originalSetPendingValue(action.rowId, action.columnId, action.oldValue)

    // Emit undo event
    table.events.emit('undo', {
      action,
      state: stack.getState(),
    })
  }

  const redo = () => {
    const action = stack.redo()
    if (!action) return

    if (action.changes && !canReplay(action.changes)) {
      stack.undo()
      return
    }

    // Apply the new value
    if (action.changes) publishRange(table, action.changes)
    else originalSetPendingValue(action.rowId, action.columnId, action.newValue)

    // Emit redo event
    table.events.emit('redo', {
      action,
      state: stack.getState(),
    })
  }

  return {
    undoStack: stack,
    undo,
    redo,
    canUndo: () => stack.canUndo(),
    canRedo: () => stack.canRedo(),
    clearUndoHistory: () => stack.clear(),
  }
}
