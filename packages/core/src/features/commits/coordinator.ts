// @zvndev/yable-core — CommitCoordinator
//
// Pure factory: takes a tiny store interface and returns the dispatch/settle
// surface used by the table. Free of any Table<TData> dependency so it can
// be unit-tested with a plain object literal store.
//
// Design rationale lives at:
// docs/superpowers/specs/2026-04-07-data-update-patterns-design.md

import type { RowData } from '../../types'
import type { CommitsSlice, CommitRecord, CellPatch, CommitResult, OnCommitFn } from './types'
import { CommitError } from './CommitError'

// ---------------------------------------------------------------------------
// Store interface — implemented by table.ts in production, by test fixtures
// in unit tests.
// ---------------------------------------------------------------------------

export interface CommitStore {
  getSlice: () => CommitsSlice
  setSlice: (next: CommitsSlice) => void
  /** Read the most-recent saved value for a cell (from rowData, NOT pending). */
  getSavedValue: (rowId: string, columnId: string) => unknown
  /** Read the full row snapshot. May return undefined if the row is gone. */
  getRow: (rowId: string) => unknown
  /** True if the row currently exists in the row model. */
  rowExists: (rowId: string) => boolean
}

export interface CoordinatorOptions {
  /** Table-level commit handler. May be undefined. */
  onCommit?: OnCommitFn<RowData>
  /**
   * Per-column commit override. Coordinator calls this to find a per-cell
   * handler; if it returns undefined, the table-level `onCommit` is used.
   */
  resolveColumnCommit?: (columnId: string) => OnCommitFn<RowData> | undefined
  /** A retry must still satisfy current edit permissions and validation. */
  canRetry?: (rowId: string, values: Record<string, unknown>) => boolean
  /** Default 'failed'. */
  rowCommitRetryMode?: 'failed' | 'batch'
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function shallowEqualValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a == null || b == null) return false
  if (typeof a !== 'object' || typeof b !== 'object') return false
  const ak = Object.keys(a as object)
  const bk = Object.keys(b as object)
  if (ak.length !== bk.length) return false
  for (const k of ak) {
    if (!Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
      return false
  }
  return true
}

function own<T>(map: Record<string, T> | undefined, key: string): T | undefined {
  return map && Object.hasOwn(map, key) ? map[key] : undefined
}

// One draft per publication. Clone each changed dictionary once and defer
// pruning until all deletions in the row are complete.
function draft(slice: CommitsSlice) {
  let cells = slice.cells
  const changed = new Set<string>()
  function row(id: string) {
    if (!changed.has(id)) {
      if (cells === slice.cells) cells = Object.assign(Object.create(null), cells)
      cells[id] = Object.assign(Object.create(null), cells[id])
      changed.add(id)
    }
    return cells[id]!
  }
  function finish() {
    if (cells === slice.cells) return slice
    for (const id of changed) {
      if (!Object.keys(cells[id]!).length) delete cells[id]
    }
    return { ...slice, cells }
  }
  return { row, finish }
}

// ---------------------------------------------------------------------------
// createCommitCoordinator
// ---------------------------------------------------------------------------

export function createCommitCoordinator(store: CommitStore, opts: CoordinatorOptions) {
  let nextOpId = store.getSlice().nextOpId
  // Normalized values bridge successful settlement and the next data refresh.
  const normalized = new Map<string, Map<string, unknown>>()
  /** Return the live record for a cell, or undefined. */
  function getRecord(rowId: string, columnId: string): CommitRecord | undefined {
    return own(own(store.getSlice().cells, rowId), columnId)
  }

  /**
   * Dispatch a batch of patches. Splits the batch by handler (table-level vs
   * per-column override) and runs each split independently in parallel.
   */
  async function dispatch(incoming: Omit<CellPatch, 'signal' | 'row'>[]): Promise<void> {
    if (incoming.length === 0) return

    // Split by which handler will be used
    const groups = new Map<OnCommitFn<RowData>, typeof incoming>()
    for (const patch of incoming) {
      const handler = opts.resolveColumnCommit?.(patch.columnId) ?? opts.onCommit
      if (!handler) continue // No handler defined → silently no-op
      const list = groups.get(handler) ?? []
      list.push(patch)
      groups.set(handler, list)
    }

    const tasks: Promise<void>[] = []
    for (const [handler, patches] of groups) {
      tasks.push(runOne(handler, patches))
    }
    await Promise.all(tasks)
  }

  async function runOne(
    handler: OnCommitFn<RowData>,
    incoming: Omit<CellPatch, 'signal' | 'row'>[],
  ): Promise<void> {
    const slice = store.getSlice()
    nextOpId = Math.max(nextOpId, slice.nextOpId)
    const batchId = opts.rowCommitRetryMode === 'batch' ? nextOpId : undefined
    const pending = draft(slice)
    const superseded: AbortController[] = []
    const operations = incoming.map((patch) => {
      const { rowId, columnId } = patch
      const row = pending.row(rowId)
      const prior = row[columnId]
      if (prior) superseded.push(prior.abortController)
      normalized.get(rowId)?.delete(columnId)
      const record: CommitRecord = {
        status: 'pending',
        pendingValue: patch.value,
        previousValue: patch.previousValue,
        opId: nextOpId++,
        batchId,
        abortController: new AbortController(),
      }
      row[columnId] = record
      return {
        opId: record.opId,
        patch: {
          ...patch,
          row: store.getRow(rowId) as RowData,
          signal: record.abortController.signal,
        },
      }
    })
    store.setSlice({ ...pending.finish(), nextOpId })
    for (const controller of superseded) controller.abort()

    let result: CommitResult = undefined
    let failed = false
    let thrown: unknown
    try {
      result = await handler(operations.map(({ patch }) => patch))
    } catch (err) {
      failed = true
      thrown = err
    }

    // Publish all live settlements together; stale handlers own no cells.
    const current = store.getSlice()
    const settled = draft(current)
    const batchErrors = new Map<string, string | undefined>()
    for (const {
      patch: { rowId, columnId },
      opId,
    } of operations) {
      const live = own(own(current.cells, rowId), columnId)
      if (!live || live.opId !== opId) continue

      let message: string | undefined
      if (thrown instanceof CommitError) {
        const errors = own(thrown.cells, rowId)
        message = own(errors, columnId)
        if (batchId !== undefined && errors && message === undefined) {
          if (!batchErrors.has(rowId)) batchErrors.set(rowId, Object.values(errors)[0])
          message = batchErrors.get(rowId)
        }
      } else if (failed) {
        message = thrown instanceof Error ? thrown.message : String(thrown)
      }
      if (message !== undefined) {
        settled.row(rowId)[columnId] = { ...live, status: 'error', errorMessage: message }
      } else {
        const resolved = own(result?.resolved, rowId)
        if (resolved && Object.prototype.hasOwnProperty.call(resolved, columnId)) {
          const row = normalized.get(rowId) ?? new Map<string, unknown>()
          row.set(columnId, resolved[columnId])
          normalized.set(rowId, row)
        }
        delete settled.row(rowId)[columnId]
      }
    }
    const next = settled.finish()
    if (next !== current) store.setSlice(next)
  }

  async function retry(rowId: string, columnId: string): Promise<void> {
    const live = getRecord(rowId, columnId)
    if (!live) return
    const row = store.getSlice().cells[rowId]!
    const ids =
      live.batchId === undefined
        ? [columnId]
        : Object.keys(row).filter((id) => row[id]?.batchId === live.batchId)
    if (
      opts.canRetry &&
      !opts.canRetry(rowId, Object.fromEntries(ids.map((id) => [id, row[id]!.pendingValue])))
    )
      return
    await dispatch(
      ids.map((id) => ({
        rowId,
        columnId: id,
        value: row[id]!.pendingValue,
        previousValue: store.getSavedValue(rowId, id),
      })),
    )
  }
  function dismiss(rowId: string, columnId: string): void {
    const live = getRecord(rowId, columnId)
    if (!live) return
    const next = draft(store.getSlice())
    delete next.row(rowId)[columnId]
    store.setSlice(next.finish())
    live.abortController.abort()
  }

  function dismissAll(publish = true): void {
    normalized.clear()
    const slice = store.getSlice()
    if (publish) store.setSlice({ ...slice, cells: {} })
    for (const rowId of Object.keys(slice.cells)) {
      for (const colId of Object.keys(slice.cells[rowId]!)) {
        slice.cells[rowId]![colId]!.abortController.abort()
      }
    }
  }

  /**
   * Sweep: clear non-pending cells whose pending value now matches the saved
   * value (e.g. after a refetch). O(n) over commits.cells, NOT all rows.
   */
  function runAutoClearSweep(): void {
    const slice = store.getSlice()
    const changes = draft(slice)
    for (const rowId of Object.keys(slice.cells)) {
      for (const colId of Object.keys(slice.cells[rowId]!)) {
        const rec = slice.cells[rowId]![colId]!
        if (rec.status === 'pending') continue
        const saved = store.getSavedValue(rowId, colId)
        if (shallowEqualValue(rec.pendingValue, saved)) {
          delete changes.row(rowId)[colId]
        }
      }
    }
    const next = changes.finish()
    if (next !== slice) store.setSlice(next)
  }

  /** GC entries for rows that no longer exist. */
  function runOrphanedGc(): void {
    normalized.clear()
    const slice = store.getSlice()
    let cells = slice.cells
    const orphaned: AbortController[] = []
    for (const rowId of Object.keys(slice.cells)) {
      if (store.rowExists(rowId)) continue
      if (cells === slice.cells) cells = Object.assign(Object.create(null), cells)
      for (const rec of Object.values(cells[rowId]!)) orphaned.push(rec.abortController)
      delete cells[rowId]
    }
    if (cells !== slice.cells) store.setSlice({ ...slice, cells })
    for (const ctrl of orphaned) ctrl.abort()
  }

  /**
   * Conflict detection sweep: a non-pending cell whose previousValue no
   * longer matches the saved value (and whose pending value also doesn't
   * match) is in conflict.
   */
  function runConflictDetection(): void {
    const slice = store.getSlice()
    const changes = draft(slice)
    for (const rowId of Object.keys(slice.cells)) {
      for (const colId of Object.keys(slice.cells[rowId]!)) {
        const rec = slice.cells[rowId]![colId]!
        if (rec.status === 'pending') continue
        const saved = store.getSavedValue(rowId, colId)
        if (
          !(rec.status === 'conflict' && shallowEqualValue(rec.conflictWith, saved)) &&
          !shallowEqualValue(rec.previousValue, saved) &&
          !shallowEqualValue(rec.pendingValue, saved)
        ) {
          changes.row(rowId)[colId] = {
            ...rec,
            status: 'conflict',
            conflictWith: saved,
          }
        }
      }
    }
    const next = changes.finish()
    if (next !== slice) store.setSlice(next)
  }

  /** Read the merged render value: pending shadows saved when present. */
  function getRenderValue(rowId: string, columnId: string): unknown {
    const rec = getRecord(rowId, columnId)
    if (rec) return rec.pendingValue
    const row = normalized.get(rowId)
    if (row?.has(columnId)) return row.get(columnId)
    return store.getSavedValue(rowId, columnId)
  }

  function getCellStatus(
    rowId: string,
    columnId: string,
  ): 'idle' | 'pending' | 'error' | 'conflict' {
    return getRecord(rowId, columnId)?.status ?? 'idle'
  }

  return {
    dispatch,
    retry,
    dismiss,
    dismissAll,
    runAutoClearSweep,
    runOrphanedGc,
    runConflictDetection,
    getRenderValue,
    getCellStatus,
    getRecord,
  }
}

export type CommitCoordinator = ReturnType<typeof createCommitCoordinator>
