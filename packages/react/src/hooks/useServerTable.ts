// @zvndev/yable-react — server-state table controller

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type ColumnFiltersState,
  type PaginationState,
  type RowData,
  type SortingState,
  type Table,
  type Updater,
  functionalUpdate,
} from '@zvndev/yable-core'
import { useTable, type UseTableOptions } from '../useTable'

export interface ServerTableFetchArgs {
  sorting: SortingState
  columnFilters: ColumnFiltersState
  globalFilter: string
  pagination: PaginationState
  cursor: unknown
  signal: AbortSignal
}

export interface ServerTableFetchResult<TData extends RowData> {
  rows: TData[]
  cursor?: unknown
  hasMore?: boolean
  rowCount?: number
  pageCount?: number
}

export interface ServerTableUpdateArgs<TData extends RowData> {
  rowId: string
  patch: Partial<TData>
  previousRow?: TData
  signal: AbortSignal
}

export interface UseServerTableOptions<TData extends RowData> extends Omit<
  UseTableOptions<TData>,
  | 'data'
  | 'state'
  | 'manualSorting'
  | 'manualFiltering'
  | 'manualPagination'
  | 'onSortingChange'
  | 'onColumnFiltersChange'
  | 'onGlobalFilterChange'
  | 'onPaginationChange'
  | 'rowCount'
  | 'pageCount'
> {
  fetchData: (args: ServerTableFetchArgs) => Promise<ServerTableFetchResult<TData>>
  updateRow?: (args: ServerTableUpdateArgs<TData>) => Promise<TData | Partial<TData> | void>
  initialRows?: TData[]
  initialCursor?: unknown
  initialHasMore?: boolean
  initialRowCount?: number
  initialPageCount?: number
  initialSorting?: SortingState
  initialColumnFilters?: ColumnFiltersState
  initialGlobalFilter?: string
  initialPagination?: PaginationState
  autoLoad?: boolean
}

export interface ServerTableController<TData extends RowData> {
  table: Table<TData>
  rows: TData[]
  loading: boolean
  error: unknown
  cursor: unknown
  hasMore: boolean
  rowCount?: number
  pageCount?: number
  sorting: SortingState
  columnFilters: ColumnFiltersState
  globalFilter: string
  pagination: PaginationState
  refresh: () => Promise<void>
  loadMore: () => Promise<void>
  updateRow: (rowId: string, patch: Partial<TData>) => Promise<void>
}

interface PendingWrite<TData> {
  rowId: string
  values: Partial<TData>
  abort: AbortController
  fields: Set<keyof TData>
  previous: Partial<TData>
  concurrent: boolean
}

export function useServerTable<TData extends RowData>({
  fetchData,
  updateRow,
  initialRows = [],
  initialCursor = null,
  initialHasMore = true,
  initialRowCount,
  initialPageCount,
  initialSorting = [],
  initialColumnFilters = [],
  initialGlobalFilter = '',
  initialPagination = { pageIndex: 0, pageSize: 50 },
  autoLoad = true,
  getRowId,
  ...tableOptions
}: UseServerTableOptions<TData>): ServerTableController<TData> {
  const [rows, setRows] = useState<TData[]>(initialRows)
  const [cursor, setCursor] = useState<unknown>(initialCursor)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const [rowCount, setRowCount] = useState<number | undefined>(initialRowCount)
  const [pageCount, setPageCount] = useState<number | undefined>(initialPageCount)
  const [sorting, setSorting] = useState<SortingState>(initialSorting)
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(initialColumnFilters)
  const [globalFilter, setGlobalFilter] = useState(initialGlobalFilter)
  const [pagination, setPagination] = useState<PaginationState>(initialPagination)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const abortRef = useRef<AbortController | null>(null)
  const rowsRef = useRef(rows)
  const writes = useRef(new Map<string, Set<PendingWrite<TData>>>())
  // Track saves started after the current read, even if a save settles first.
  const replacement = useRef<Set<PendingWrite<TData>> | null>(null)
  const cancelWrites = useCallback(() => {
    for (const pending of writes.current.values()) {
      for (const write of pending) write.abort.abort()
    }
    writes.current.clear()
  }, [])
  const cursorRef = useRef(cursor)
  const fetchDataRef = useRef(fetchData)
  const updateRowRef = useRef(updateRow)

  const resolveRowId = useCallback(
    (row: TData, index: number) =>
      getRowId?.(row, index) ?? String((row as { id?: unknown }).id ?? index),
    [getRowId],
  )
  const rowIdRef = useRef(resolveRowId)
  rowIdRef.current = resolveRowId

  const runFetch = useCallback(
    async (mode: 'replace' | 'append') => {
      abortRef.current?.abort()
      const abort = new AbortController()
      abortRef.current = abort
      const newer = mode === 'replace' ? new Set<PendingWrite<TData>>() : null
      replacement.current = newer
      setLoading(true)
      setError(null)

      try {
        const result = await fetchDataRef.current({
          sorting,
          columnFilters,
          globalFilter,
          pagination,
          cursor: mode === 'append' ? cursorRef.current : null,
          signal: abort.signal,
        })
        if (abort.signal.aborted) return

        let incoming = result.rows
        if (newer) {
          for (const [rowId, pending] of writes.current) {
            for (const write of pending) {
              if (newer.has(write)) continue
              pending.delete(write)
              write.abort.abort()
              setError(
                new Error(
                  `Save cancelled: the results were refreshed while saving row "${rowId}".`,
                ),
              )
            }
            if (!pending.size) writes.current.delete(rowId)
          }
          if (newer.size) {
            const index = new Map(incoming.map((row, i) => [rowIdRef.current(row, i), i]))
            incoming = [...incoming]
            for (const write of newer) {
              if (write.abort.signal.aborted) continue
              const i = index.get(write.rowId)
              if (i === undefined) {
                const pending = writes.current.get(write.rowId)
                if (pending?.delete(write)) {
                  if (!pending.size) writes.current.delete(write.rowId)
                  write.abort.abort()
                  setError(
                    new Error(`Save cancelled: row "${write.rowId}" is no longer in the results.`),
                  )
                }
                continue
              }
              const row = incoming[i]!
              // A rejected write must restore the fresh server fields, not
              // the stale snapshot displayed when the request began.
              write.previous = row
              const next = { ...row }
              for (const field of write.fields) {
                if (field in write.values) next[field] = write.values[field]!
              }
              incoming[i] = next
            }
          }
        }
        rowsRef.current = mode === 'append' ? [...rowsRef.current, ...incoming] : incoming
        setRows(rowsRef.current)
        setCursor(result.cursor ?? null)
        setHasMore((prev) => result.hasMore ?? prev)
        setRowCount((prev) => result.rowCount ?? prev)
        setPageCount((prev) => result.pageCount ?? prev)
      } catch (nextError) {
        if (!abort.signal.aborted) setError(nextError)
      } finally {
        if (replacement.current === newer) replacement.current = null
        if (!abort.signal.aborted) setLoading(false)
      }
    },
    [columnFilters, globalFilter, pagination, sorting],
  )

  const refresh = useCallback(() => runFetch('replace'), [runFetch])
  const loadMore = useCallback(async () => {
    if (!hasMore || loading) return
    await runFetch('append')
  }, [hasMore, loading, runFetch])

  const patchRow = useCallback(
    async (rowId: string, patch: Partial<TData>) => {
      const matches = (row: TData, index: number) => resolveRowId(row, index) === rowId
      const previousRow = rowsRef.current.find(matches)
      function merge(changes: Partial<TData>, restore?: Set<keyof TData>) {
        rowsRef.current = rowsRef.current.map((row, index) => {
          if (!matches(row, index)) return row
          const next = { ...row, ...changes }
          restore?.forEach((field) => {
            if (!(field in changes)) delete next[field]
          })
          return next
        })
        setRows(rowsRef.current)
      }

      const pending = writes.current.get(rowId) ?? new Set<PendingWrite<TData>>()
      const write: PendingWrite<TData> = {
        rowId,
        values: patch,
        abort: new AbortController(),
        fields: new Set(Object.keys(patch) as (keyof TData)[]),
        previous: previousRow ? { ...previousRow } : {},
        concurrent: pending.size > 0,
      }

      // Transfer ownership and the last confirmed value, not an optimistic snapshot.
      for (const older of pending) {
        older.concurrent = true
        for (const field of write.fields) {
          if (!older.fields.delete(field)) continue
          if (field in older.previous) write.previous[field] = older.previous[field]
          else delete write.previous[field]
        }
        if (!older.fields.size) {
          pending.delete(older)
          older.abort.abort()
        }
      }

      merge(patch)
      replacement.current?.add(write)
      if (!updateRowRef.current) {
        if (!pending.size) writes.current.delete(rowId)
        return
      }
      pending.add(write)
      writes.current.set(rowId, pending)

      function ownedFields(source: Partial<TData>) {
        const changes: Partial<TData> = {}
        for (const field of write.fields) {
          if (field in source) changes[field] = source[field]
        }
        return changes
      }

      try {
        const result = await updateRowRef.current({
          rowId,
          patch,
          previousRow,
          signal: write.abort.signal,
        })
        if (!result || write.abort.signal.aborted) return
        // Full server rows can include stale copies of another request's fields.
        const confirmed = write.concurrent ? ownedFields(result) : result
        write.values = { ...patch, ...confirmed }
        merge(confirmed)
      } catch (nextError) {
        replacement.current?.delete(write)
        if (write.abort.signal.aborted) return
        setError(nextError)
        if (previousRow) merge(ownedFields(write.previous), write.fields)
      } finally {
        pending.delete(write)
        if (!pending.size && writes.current.get(rowId) === pending) writes.current.delete(rowId)
      }
    },
    [resolveRowId],
  )

  useEffect(() => {
    fetchDataRef.current = fetchData
  }, [fetchData])

  useEffect(() => {
    updateRowRef.current = updateRow
  }, [updateRow])

  useEffect(() => {
    if (!autoLoad) return
    void refresh()
  }, [autoLoad, refresh])

  useEffect(() => {
    cursorRef.current = cursor
  }, [cursor])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      replacement.current = null
      cancelWrites()
    },
    [cancelWrites],
  )

  function resetQuery() {
    if (tableOptions.autoResetPageIndex !== false) {
      setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }))
    }
    setCursor(null)
    setHasMore(true)
  }

  const table = useTable<TData>({
    ...tableOptions,
    data: rows,
    getRowId: resolveRowId,
    manualSorting: true,
    manualFiltering: true,
    manualPagination: true,
    rowCount,
    pageCount,
    state: {
      sorting,
      columnFilters,
      globalFilter,
      pagination,
    },
    onSortingChange: (updater: Updater<SortingState>) => {
      setSorting((prev) => functionalUpdate(updater, prev))
      resetQuery()
    },
    onColumnFiltersChange: (updater: Updater<ColumnFiltersState>) => {
      setColumnFilters((prev) => functionalUpdate(updater, prev))
      resetQuery()
    },
    onGlobalFilterChange: (updater: Updater<string>) => {
      setGlobalFilter((prev) => functionalUpdate(updater, prev))
      resetQuery()
    },
    onPaginationChange: (updater: Updater<PaginationState>) => {
      setPagination((prev) => functionalUpdate(updater, prev))
      setCursor(null)
      setHasMore(true)
    },
  } as UseTableOptions<TData>)

  return useMemo(
    () => ({
      table,
      rows,
      loading,
      error,
      cursor,
      hasMore,
      rowCount,
      pageCount,
      sorting,
      columnFilters,
      globalFilter,
      pagination,
      refresh,
      loadMore,
      updateRow: patchRow,
    }),
    [
      table,
      rows,
      loading,
      error,
      cursor,
      hasMore,
      rowCount,
      pageCount,
      sorting,
      columnFilters,
      globalFilter,
      pagination,
      refresh,
      loadMore,
      patchRow,
    ],
  )
}
