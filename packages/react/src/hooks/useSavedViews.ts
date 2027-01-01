import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { RowData, Table, TableState } from '@zvndev/yable-core'

export type SavedViewState = Pick<
  TableState,
  'columnOrder' | 'columnSizing' | 'columnPinning' | 'columnVisibility' | 'sorting' | 'grouping'
> &
  Partial<Pick<TableState, 'columnFilters' | 'globalFilter'>>

export interface SavedView {
  name: string
  state: SavedViewState
}

export interface UseSavedViewsOptions<TData extends RowData> {
  table: Table<TData>
  /** Choose a unique storage key per user and table. */
  key: string
  /** Optional additional namespace for datasets sharing a table. */
  dataSourceId?: string
  storage?: Storage
  /** Defaults to 1. A mismatched schema is ignored unless migrate is supplied. */
  version?: number
  /** Only enable for non-sensitive, JSON-compatible filter values. */
  includeFilters?: boolean
  /** Pure migration. The next save or deletion persists the upgraded format. */
  migrate?: (views: unknown, fromVersion: number, toVersion: number) => SavedView[]
}

export interface UseSavedViewsReturn {
  views: readonly SavedView[]
  /** Creates or replaces a view. Returns false for blank names or storage failures. */
  saveView: (name: string) => boolean
  applyView: (name: string) => boolean
  deleteView: (name: string) => boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function ids(value: unknown, keep: (id: string) => boolean): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((id) => typeof id === 'string' && keep(id)))]
    : []
}

// Rebuild the allowlist at every boundary, including after user migrations.
function snapshot(
  value: unknown,
  filters: boolean,
  columns?: Set<string>,
): SavedViewState | undefined {
  if (
    !isRecord(value) ||
    !Array.isArray(value.columnOrder) ||
    !Array.isArray(value.sorting) ||
    !Array.isArray(value.grouping) ||
    !isRecord(value.columnSizing) ||
    !isRecord(value.columnVisibility) ||
    !isRecord(value.columnPinning)
  )
    return
  const keep = (id: string) => !columns || columns.has(id)
  const state: SavedViewState = {
    columnOrder: ids(value.columnOrder, keep),
    grouping: ids(value.grouping, keep),
    columnPinning: {
      left: ids(value.columnPinning.left, keep),
      right: ids(value.columnPinning.right, keep),
    },
    columnVisibility: Object.fromEntries(
      Object.entries(value.columnVisibility).filter(
        (entry): entry is [string, boolean] => keep(entry[0]) && typeof entry[1] === 'boolean',
      ),
    ),
    columnSizing: Object.fromEntries(
      Object.entries(value.columnSizing).filter(
        (entry): entry is [string, number] =>
          keep(entry[0]) &&
          typeof entry[1] === 'number' &&
          Number.isFinite(entry[1]) &&
          entry[1] >= 0,
      ),
    ),
    sorting: value.sorting.flatMap((sort) =>
      isRecord(sort) &&
      typeof sort.id === 'string' &&
      keep(sort.id) &&
      typeof sort.desc === 'boolean'
        ? [{ id: sort.id, desc: sort.desc }]
        : [],
    ),
  }
  if (filters && typeof value.globalFilter === 'string') state.globalFilter = value.globalFilter
  if (filters && Array.isArray(value.columnFilters)) {
    state.columnFilters = value.columnFilters.flatMap((filter) =>
      isRecord(filter) && typeof filter.id === 'string' && keep(filter.id) && 'value' in filter
        ? [{ id: filter.id, value: filter.value }]
        : [],
    )
  }
  return state
}

// Storage events only fire in other documents. Notify views in this tab as well.
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  if (typeof window !== 'undefined') window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    if (typeof window !== 'undefined') window.removeEventListener('storage', listener)
  }
}

/** Named personal snapshots. Nothing is written until saveView or deleteView is called. */
export function useSavedViews<TData extends RowData>({
  table,
  key,
  dataSourceId,
  storage,
  version = 1,
  includeFilters = false,
  migrate,
}: UseSavedViewsOptions<TData>): UseSavedViewsReturn {
  const storageKey = dataSourceId === undefined ? key : JSON.stringify([key, dataSourceId])
  const store = useMemo(() => {
    try {
      return storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
    } catch {
      return undefined
    }
  }, [storage])

  function read() {
    try {
      return store?.getItem(storageKey) ?? null
    } catch {
      return undefined
    }
  }

  const raw = useSyncExternalStore(subscribe, read, () => null)
  const decode = useCallback(
    (raw: string | null | undefined): SavedView[] => {
      try {
        if (!raw) return []
        const envelope: unknown = JSON.parse(raw)
        if (!isRecord(envelope) || typeof envelope.version !== 'number') return []
        const entries =
          envelope.version === version
            ? envelope.views
            : migrate?.(envelope.views, envelope.version, version)
        if (!Array.isArray(entries)) return []
        const valid = new Map<string, SavedView>()
        for (const entry of entries) {
          if (!isRecord(entry) || typeof entry.name !== 'string') continue
          const name = entry.name.trim()
          const state = snapshot(entry.state, includeFilters)
          if (name && state) valid.set(name, { name, state })
        }
        return [...valid.values()]
      } catch {
        return []
      }
    },
    [version, migrate, includeFilters],
  )
  const views = useMemo(() => decode(raw), [decode, raw])

  function write(views: SavedView[]) {
    if (!store) return false
    try {
      store.setItem(storageKey, JSON.stringify({ version, views }))
      listeners.forEach((notify) => notify())
      return true
    } catch {
      return false
    }
  }

  return {
    views,
    saveView(input) {
      const name = input.trim()
      const state = snapshot(table.getState(), includeFilters)
      if (!name || !state) return false
      const latest = read()
      if (latest === undefined) return false
      const next = decode(latest).filter((view) => view.name !== name)
      return write([...next, { name, state }])
    },
    deleteView(input) {
      const current = decode(read())
      const next = current.filter((view) => view.name !== input.trim())
      return next.length !== current.length && write(next)
    },
    applyView(input) {
      const view = decode(read()).find((entry) => entry.name === input.trim())
      const columns = new Set(table.getAllLeafColumns().map((column) => column.id))
      const state = snapshot(view?.state, includeFilters, columns)
      if (!state) return false
      table.setColumnOrder(state.columnOrder)
      table.setColumnSizing(state.columnSizing)
      table.setColumnPinning(state.columnPinning)
      table.setColumnVisibility(state.columnVisibility)
      table.setGrouping(state.grouping)
      table.setSorting(state.sorting)
      if (state.globalFilter !== undefined) table.setGlobalFilter(state.globalFilter)
      if (state.columnFilters) table.setColumnFilters(state.columnFilters)
      return true
    },
  }
}
