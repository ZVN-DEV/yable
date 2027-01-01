import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { SortingState, ColumnFiltersState } from '@zvndev/yable-core'

/** Group keys in groupBy order. The empty path addresses the root page. */
export type ServerGroupPath = readonly (string | number | boolean | null)[]

export interface ServerGroupQuery {
  /** Change this when switching data sources or authorization scopes. */
  sourceKey?: string
  groupBy: readonly string[]
  sorting?: SortingState
  columnFilters?: ColumnFiltersState
  globalFilter?: string
  measures?: readonly { columnId: string; aggregate: string }[]
  /** Column dimensions for server-side pivots. */
  pivot?: readonly string[]
}

export interface ServerGroupFetchArgs extends ServerGroupQuery {
  path: ServerGroupPath
  cursor: string | null
  signal: AbortSignal
}

export type ServerGroupItem<T> =
  | {
      kind: 'group'
      key: ServerGroupPath[number]
      label: string
      /** Optional whole-branch measures sent with a collapsed group. */
      summary?: Record<string, unknown>
    }
  | { kind: 'row'; id: string; data: T }

export interface ServerGroupPage<T> {
  items: readonly ServerGroupItem<T>[]
  nextCursor?: string | null
  totals?: {
    scope: 'query' | 'group' | 'page'
    values: Record<string, unknown>
  }
  facets?: Record<string, readonly unknown[]>
}

export type ServerGroupRow<T> = ServerGroupItem<T> & {
  rowId: string
  /** Own path for a group, parent path for a leaf. */
  path: ServerGroupPath
}

export interface ServerGroupBranch<T> extends ServerGroupPage<T> {
  expanded: boolean
  loading: boolean
  appending: boolean
  error: unknown
}

export interface UseServerGroupsOptions<T> {
  query: ServerGroupQuery
  fetchData: (args: ServerGroupFetchArgs) => Promise<ServerGroupPage<T>>
}

export interface ServerGroupsController<T> {
  rows: ServerGroupRow<T>[]
  branch: (path?: ServerGroupPath) => ServerGroupBranch<T>
  toggle: (path: ServerGroupPath) => Promise<void>
  loadMore: (path?: ServerGroupPath) => Promise<void>
  refresh: (path?: ServerGroupPath) => Promise<void>
}

function itemKey<T>(item: ServerGroupItem<T>) {
  return JSON.stringify(item.kind === 'group' ? ['group', item.key] : ['row', item.id])
}

function empty<T>(): ServerGroupBranch<T> {
  return { items: [], expanded: false, loading: false, appending: false, error: null }
}

// One immutable snapshot per notification. Sibling requests share a query but
// never a cursor or abort controller, even when launched in the same event.
function createCache<T>(
  query: ServerGroupQuery,
  fetchData: UseServerGroupsOptions<T>['fetchData'],
) {
  type Entry = ServerGroupBranch<T> & { path: ServerGroupPath; loaded: boolean }
  let entries = new Map<string, Entry>()
  const requests = new Map<string, AbortController>()
  const listeners = new Set<() => void>()
  let active = false

  function publish(next: Map<string, Entry>) {
    entries = next
    listeners.forEach((listener) => listener())
  }

  function close(path: ServerGroupPath, remove: boolean) {
    const next = new Map(entries)
    for (const [key, entry] of entries) {
      if (!path.every((part, index) => entry.path[index] === part)) continue
      requests.get(key)?.abort()
      requests.delete(key)
      if (remove) next.delete(key)
      else next.set(key, { ...entry, expanded: false, loading: false, appending: false })
    }
    return next
  }

  async function load(path: ServerGroupPath, append: boolean) {
    if (!active) return
    const key = JSON.stringify(path)
    const previous = entries.get(key)
    const cursor = append ? previous?.nextCursor : null
    if (append && (!previous?.expanded || cursor == null || requests.has(key))) return
    const next = append ? new Map(entries) : close(path, true)
    const entry = append && previous ? previous : { ...empty<T>(), path, loaded: false }
    const controller = new AbortController()
    requests.set(key, controller)
    publish(
      next.set(key, { ...entry, expanded: true, loading: !append, appending: append, error: null }),
    )
    try {
      const page = await fetchData({
        ...query,
        path,
        cursor: cursor ?? null,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const items = new Map(entry.items.map((item) => [itemKey(item), item]))
      page.items.forEach((item) => items.set(itemKey(item), item))
      const totals = page.totals ?? (entry.totals?.scope === 'page' ? undefined : entry.totals)
      publish(
        new Map(entries).set(key, {
          ...entry,
          expanded: true,
          loaded: true,
          error: null,
          items: [...items.values()],
          nextCursor: page.nextCursor === cursor ? null : page.nextCursor,
          totals,
          facets: page.facets ?? entry.facets,
        }),
      )
    } catch (error) {
      if (!controller.signal.aborted)
        publish(new Map(entries).set(key, { ...entry, expanded: true, error }))
    } finally {
      if (requests.get(key) === controller) requests.delete(key)
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => entries,
    start() {
      active = true
      void load([], false)
      return () => {
        active = false
        requests.forEach((controller) => controller.abort())
        requests.clear()
      }
    },
    async toggle(path: ServerGroupPath) {
      if (!active || !path.length) return
      const key = JSON.stringify(path)
      const entry = entries.get(key)
      if (entry?.expanded) publish(close(path, false))
      else if (entry?.loaded) publish(new Map(entries).set(key, { ...entry, expanded: true }))
      else await load(path, false)
    },
    loadMore: (path: ServerGroupPath = []) => load(path, true),
    refresh: (path: ServerGroupPath = []) => load(path, false),
  }
}

/**
 * Load the root automatically and children on expansion. Queries must be
 * JSON-serializable; a changed query discards all prior branch snapshots.
 * Render group labels and expansion controls in your own column renderer.
 *
 * @example
 * const groups = useServerGroups<Invoice>({ query: { groupBy: ['customer'] }, fetchData })
 * const table = useTable({ columns, data: groups.rows, getRowId: row => row.rowId,
 *   manualGrouping: true, manualPagination: true, manualSorting: true, manualFiltering: true })
 * // For a group row: groups.toggle(row.path); groups.branch(row.path).totals
 * // For a leaf: row.data. To append root results: groups.loadMore()
 */
export function useServerGroups<T>(options: UseServerGroupsOptions<T>): ServerGroupsController<T> {
  const latest = useRef(options.fetchData)
  useEffect(() => {
    latest.current = options.fetchData
  }, [options.fetchData])
  // Pin the transport payload to the exact serialized query for this cache.
  const queryKey = JSON.stringify(options.query)
  const cache = useMemo(
    () => createCache<T>(JSON.parse(queryKey), (args) => latest.current(args)),
    [queryKey],
  )
  useEffect(() => cache.start(), [cache])
  const entries = useSyncExternalStore(cache.subscribe, cache.snapshot, cache.snapshot)
  return useMemo(() => {
    const branch = (path: ServerGroupPath = []): ServerGroupBranch<T> =>
      entries.get(JSON.stringify(path)) ?? empty<T>()
    const rows: ServerGroupRow<T>[] = []
    function visit(path: ServerGroupPath) {
      const current = branch(path)
      if (!current.expanded) return
      for (const item of current.items) {
        const child = item.kind === 'group' ? [...path, item.key] : path
        rows.push({ ...item, path: child, rowId: JSON.stringify([path, itemKey(item)]) })
        if (item.kind === 'group') visit(child)
      }
    }
    visit([])
    return { rows, branch, toggle: cache.toggle, loadMore: cache.loadMore, refresh: cache.refresh }
  }, [cache, entries])
}
