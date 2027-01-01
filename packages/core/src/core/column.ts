// @zvndev/yable-core — Column Model

import type {
  RowData,
  RowModel,
  Column,
  ColumnDef,
  ColumnDefExtensions,
  Table,
  ColumnPinningPosition,
  SortingFn,
  FilterFn,
  AggregationFn,
} from '../types'
import { resolveColumnId, memo, MAX_ACCESSOR_DEPTH } from '../utils'
import { resolveSortingFn, resolveFilterFn } from './resolvers'
import { rowPassesFilters } from '../features/filtering'
import { sortingFns } from '../sortingFns'
import { filterFns } from '../filterFns'
import { aggregationFns } from '../aggregationFns'

// A column can be rebuilt from new definitions while a sizing allocation
// remains active. Keep that transient allocation with the table, not in
// persisted columnSizing or a mutable column definition.
const stretchSizes = new WeakMap<object, Map<string, number>>()

// ---------------------------------------------------------------------------
// Helper: safely access ColumnDefExtensions properties from a ColumnDef union
// ---------------------------------------------------------------------------

/**
 * Extract extension properties from a ColumnDef.
 * All four union variants include ColumnDefExtensions (GroupColumnDef uses Partial),
 * so casting to the extensions interface is safe for optional property reads.
 */
function getExtensions<TData extends RowData, TValue>(
  columnDef: ColumnDef<TData, TValue>,
): Partial<ColumnDefExtensions<TData, TValue>> {
  return columnDef as Partial<ColumnDefExtensions<TData, TValue>>
}

export function createColumn<TData extends RowData, TValue = unknown>(
  table: Table<TData>,
  columnDef: ColumnDef<TData, TValue>,
  depth: number,
  parent?: Column<TData, unknown>,
): Column<TData, TValue> {
  const id = resolveColumnId(columnDef)
  const ext = getExtensions(columnDef)

  // One-shot guard so we don't spam the console on every getSize() call
  // when a column def has invalid min/max bounds.
  let warnedInvalidSizeBounds = false

  // Keep factories lazy: columns are built before the table's row pipeline
  // is fully wired. Their returned getters own any custom data dependencies.
  function facetGetter<T>(
    factory: () => ((table: Table<TData>, id: string) => () => T) | undefined,
    fallback: () => T,
  ) {
    const provider = memo(
      () => [factory()],
      () => {
        try {
          return factory()?.(table, id)
        } catch (error) {
          console.error('[yable] Facet factory failed for', id, error)
          return undefined
        }
      },
    )
    return () => {
      const getter = provider()
      if (getter) {
        try {
          return getter()
        } catch (error) {
          console.error('[yable] Facet getter failed for', id, error)
        }
      }
      return fallback()
    }
  }

  const getFacetedRowModel = facetGetter(
    () => table.options.getFacetedRowModel,
    memo(
      () => {
        const state = table.getState()
        const opts = table.options
        return [
          table.getCoreRowModel(),
          opts.columns,
          opts.defaultColumnDef,
          opts.manualFiltering,
          opts.enableFilters,
          opts.enableColumnFilters,
          opts.enableGlobalFilter,
          opts.filterFns,
          opts.globalFilterFn,
          opts.getColumnCanGlobalFilter,
          state.globalFilter,
          ...state.columnFilters
            .filter((filter) => filter.id !== id)
            .flatMap((filter) => [filter.id, filter.value]),
        ]
      },
      (coreModel: RowModel<TData>): RowModel<TData> => {
        if (table.options.manualFiltering || table.options.enableFilters === false) return coreModel
        const state = table.getState()
        const filters = state.columnFilters.filter((filter) => filter.id !== id)
        if (!filters.length && !state.globalFilter) return coreModel
        const rows = coreModel.rows.filter((row) =>
          rowPassesFilters(table, row, filters, state.globalFilter),
        )
        return {
          rows,
          flatRows: rows,
          rowsById: Object.fromEntries(rows.map((row) => [row.id, row])),
        }
      },
    ),
  )

  const collectUnique = (model: RowModel<TData>, limit = Infinity) => {
    const values = new Map<unknown, number>()
    for (const row of model.rows) {
      const value = row.getValue(id)
      for (const item of Array.isArray(value) ? value : [value]) {
        values.set(item, (values.get(item) ?? 0) + 1)
        if (values.size >= limit) return values
      }
    }
    return values
  }
  // Keep bounded inference separate from complete counts for set filters.
  let sample: { model: RowModel<TData>; limit: number; values: Map<unknown, number> } | undefined
  const getUnique = facetGetter(
    () => table.options.getFacetedUniqueValues,
    memo(
      () => [getFacetedRowModel()],
      (model: RowModel<TData>) => {
        // Fewer than the requested number means inference already read every row.
        if (sample?.model === model && sample.values.size < sample.limit) return sample.values
        return collectUnique(model)
      },
    ),
  )
  const getMinMax = facetGetter(
    () => table.options.getFacetedMinMaxValues,
    memo(
      () => [getFacetedRowModel()],
      (model: RowModel<TData>): [number, number] | undefined => {
        let min = Infinity
        let max = -Infinity
        for (const row of model.rows) {
          const value = row.getValue(id)
          if (value == null) continue
          const numeric = Number(value)
          if (!Number.isFinite(numeric)) continue
          min = Math.min(min, numeric)
          max = Math.max(max, numeric)
        }
        return min === Infinity ? undefined : [min, max]
      },
    ),
  )

  const column: Column<TData, TValue> = {
    id,
    columnDef,
    depth,
    parent,
    columns: [],
    accessorFn: undefined,

    _setStretchSize: (size) => {
      if (size === undefined) {
        stretchSizes.get(table)?.delete(id)
      } else {
        if (!stretchSizes.has(table)) stretchSizes.set(table, new Map())
        stretchSizes.get(table)!.set(id, size)
      }
    },
    getSize: () => {
      const state = table.getState()
      const sizing = state.columnSizing?.[id]
      const raw = sizing ?? ext.size ?? 150

      const min = ext.minSize
      const max = ext.maxSize

      // Only the exact auto-layout allocation may exceed the manual cap.
      const stretched = sizing !== undefined && sizing === stretchSizes.get(table)?.get(id)
      const resizeMax = stretched ? undefined : (ext.resizeMaxSize ?? max)

      // Validate bounds: if a user accidentally sets minSize > maxSize the
      // resulting clamp would silently flip the size. Warn once and resolve
      // by treating minSize as the floor (i.e. min wins). This is documented
      // so callers know which bound takes precedence on misconfiguration.
      if (typeof min === 'number' && typeof max === 'number' && min > max) {
        if (!warnedInvalidSizeBounds) {
          warnedInvalidSizeBounds = true
          console.warn(`[yable] column "${id}" has minSize (${min}) > maxSize (${max})`)
        }
      }

      // Min wins on inversion against the resolved upper bound.
      if (typeof min === 'number' && typeof resizeMax === 'number' && min > resizeMax) {
        return Math.max(raw, min)
      }

      let resolved = raw
      if (typeof min === 'number') resolved = Math.max(resolved, min)
      if (typeof resizeMax === 'number') resolved = Math.min(resolved, resizeMax)
      return resolved
    },
    getStart: (position?: ColumnPinningPosition) => {
      // Cumulative sticky offset for a pinned column. Resolve the side from the
      // explicit argument, falling back to the column's own pinned position.
      const pos = position ?? column.getIsPinned()

      if (pos === 'left') {
        // Sum the widths of all left-pinned visible leaf columns BEFORE this one.
        let offset = 0
        for (const col of table.getLeftVisibleLeafColumns()) {
          if (col.id === id) break
          offset += col.getSize()
        }
        return offset
      }

      if (pos === 'right') {
        // Sum the widths of all right-pinned visible leaf columns AFTER this one.
        let offset = 0
        let seen = false
        for (const col of table.getRightVisibleLeafColumns()) {
          if (col.id === id) {
            seen = true
            continue
          }
          if (seen) offset += col.getSize()
        }
        return offset
      }

      return 0
    },
    getAfter: () => 0,

    getFlatColumns: memo(
      () => [column.columns],
      (subColumns: Column<TData, unknown>[]) => {
        const result: Column<TData, unknown>[] = [column as Column<TData, unknown>]
        for (const sub of subColumns) {
          result.push(...sub.getFlatColumns())
        }
        return result
      },
      { key: `${id}_getFlatColumns` },
    ),

    getLeafColumns: memo(
      () => [column.columns],
      (subColumns: Column<TData, unknown>[]) => {
        if (subColumns.length === 0) return [column as Column<TData, unknown>]
        const result: Column<TData, unknown>[] = []
        for (const sub of subColumns) {
          result.push(...sub.getLeafColumns())
        }
        return result
      },
      { key: `${id}_getLeafColumns` },
    ),

    // Sorting
    getIsSorted: () => {
      const sorting = table.getState().sorting
      const sort = sorting?.find((s) => s.id === id)
      return sort ? (sort.desc ? 'desc' : 'asc') : false
    },
    getNextSortingOrder: () => {
      const current = column.getIsSorted()
      const first = column.getAutoSortDir()
      if (!current) return first
      if (current === first) return first === 'asc' ? 'desc' : 'asc'
      return table.options.enableSortingRemoval ? false : first
    },
    getCanSort: () => ext.enableSorting !== false && table.options.enableSorting !== false,
    getCanMultiSort: () => column.getCanSort() && table.options.enableMultiSort !== false,
    getSortIndex: () => {
      const sorting = table.getState().sorting
      return sorting?.findIndex((s) => s.id === id) ?? -1
    },

    // T1-04: Wire sortingFn from column def
    getSortingFn: (): SortingFn<TData> => {
      const resolved = resolveSortingFn<TData>(
        ext.sortingFn as string | SortingFn<TData> | undefined,
        table.options.sortingFns,
      )
      if (resolved) return resolved

      // Auto-detect: fall back to built-in 'auto' which uses alphanumeric
      return column.getAutoSortingFn()
    },

    getAutoSortingFn: (): SortingFn<TData> => {
      // Default to alphanumeric sorting
      return sortingFns.alphanumeric as SortingFn<TData>
    },

    getAutoSortDir: () => {
      return (ext.sortDescFirst ?? table.options.sortDescFirst) ? 'desc' : 'asc'
    },
    clearSorting: () => {
      if (!column.getCanSort()) return
      table.setSorting((old) => old.filter((s) => s.id !== id))
    },
    toggleSorting: (desc?: boolean, isMulti?: boolean) => {
      if (!column.getCanSort()) return
      const multi = isMulti && column.getCanMultiSort()
      const firstDesc = column.getAutoSortDir() === 'desc'
      table.setSorting((old) => {
        const existing = old.find((s) => s.id === id)
        if (
          desc === undefined &&
          existing &&
          existing.desc !== firstDesc &&
          !multi &&
          table.options.enableSortingRemoval
        ) {
          return old.filter((s) => s.id !== id)
        }
        const sort = { id, desc: desc ?? (existing ? !existing.desc : firstDesc) }
        if (!multi) return [sort]
        if (existing) return old.map((s) => (s.id === id ? sort : s))
        const limit = Math.max(1, table.options.maxMultiSortColCount ?? Infinity)
        return [...old, sort].slice(-limit)
      })
    },
    getToggleSortingHandler: () => {
      if (!column.getCanSort()) return undefined
      return (e: unknown) => {
        let isMulti = false
        try {
          isMulti =
            table.options.isMultiSortEvent?.(e) ??
            !!(e && typeof e === 'object' && 'shiftKey' in e && e.shiftKey)
        } catch (error) {
          console.error('[yable] isMultiSortEvent failed', error)
        }
        column.toggleSorting(undefined, isMulti)
      }
    },

    // Filtering
    getIsFiltered: () => {
      const filters = table.getState().columnFilters
      return filters?.some((f) => f.id === id) ?? false
    },
    getFilterValue: () => {
      const filters = table.getState().columnFilters
      return filters?.find((f) => f.id === id)?.value
    },
    setFilterValue: (value: unknown) => {
      if (!column.getCanFilter()) return
      table.setColumnFilters((old) => {
        const existing = old.find((f) => f.id === id)
        if (existing) {
          if (value === undefined || value === '') {
            return old.filter((f) => f.id !== id)
          }
          return old.map((f) => (f.id === id ? { ...f, value } : f))
        }
        if (value === undefined || value === '') return old
        return [...old, { id, value }]
      })
    },
    getCanFilter: () => {
      return (
        ext.enableColumnFilter !== false &&
        table.options.enableFilters !== false &&
        table.options.enableColumnFilters !== false
      )
    },
    getCanGlobalFilter: () => {
      if (
        ext.enableGlobalFilter === false ||
        table.options.enableFilters === false ||
        table.options.enableGlobalFilter === false
      )
        return false
      try {
        return table.options.getColumnCanGlobalFilter?.(column as Column<TData, unknown>) ?? true
      } catch (error) {
        console.error('[yable] getColumnCanGlobalFilter failed for', id, error)
        return false
      }
    },

    // T1-04: Wire filterFn from column def
    getFilterFn: (): FilterFn<TData> | undefined => {
      return resolveFilterFn<TData>(
        ext.filterFn as string | FilterFn<TData> | undefined,
        table.options.filterFns,
      )
    },

    getAutoFilterFn: (): FilterFn<TData> | undefined => {
      // Default to includesString filter
      return filterFns.includesString as FilterFn<TData>
    },

    getFilterIndex: () => {
      const filters = table.getState().columnFilters
      return filters?.findIndex((f) => f.id === id) ?? -1
    },

    // Visibility
    getIsVisible: () => {
      const visibility = table.getState().columnVisibility
      return visibility?.[id] !== false
    },
    getCanHide: () => {
      return !ext.lockVisible && ext.enableHiding !== false && table.options.enableHiding !== false
    },
    toggleVisibility: (value?: boolean) => {
      const resolved = value ?? !column.getIsVisible()

      // If hiding (resolved === false), check guards
      if (resolved === false) {
        // lockVisible: column-level lock prevents hiding
        if (!column.getCanHide()) return

        // suppressDragHidesColumns: prevent hiding during active column drag
        // Default is true when not explicitly set
        const suppress = table.options.suppressDragHidesColumns !== false
        if (suppress && table.getIsColumnDragActive()) return
      }

      table.setColumnVisibility((old) => ({
        ...old,
        [id]: resolved,
      }))
    },
    getToggleVisibilityHandler: () => {
      return (_e: unknown) => {
        column.toggleVisibility()
      }
    },

    // Pinning
    getIsPinned: () => {
      const pinning = table.getState().columnPinning
      if (pinning?.left?.includes(id)) return 'left'
      if (pinning?.right?.includes(id)) return 'right'
      return false
    },
    getCanPin: () => {
      return ext.enablePinning !== false && table.options.enableColumnPinning !== false
    },
    pin: (position: ColumnPinningPosition) => {
      if (!column.getCanPin()) return
      table.setColumnPinning((old) => {
        const left = (old.left ?? []).filter((c) => c !== id)
        const right = (old.right ?? []).filter((c) => c !== id)
        if (position === 'left') left.push(id)
        if (position === 'right') right.push(id)
        return { left, right }
      })
    },
    getPinnedIndex: () => {
      const pinning = table.getState().columnPinning
      const position = column.getIsPinned()
      if (!position) return -1
      const list = position === 'left' ? pinning.left : pinning.right
      return list?.indexOf(id) ?? -1
    },

    // Resizing
    getCanResize: () => {
      return ext.enableResizing !== false && table.options.enableColumnResizing !== false
    },
    getIsResizing: () => {
      return table.getState().columnSizingInfo?.isResizingColumn === id
    },
    resetSize: () => {
      if (!column.getCanResize()) return
      table.setColumnSizing((old) => {
        const next = { ...old }
        delete next[id]
        return next
      })
    },

    // Reordering
    getCanReorder: () => {
      // Disabled by an explicit per-column opt-out, or by the table option,
      // or for placeholder/group columns (no leaf id to reorder).
      if (ext.enableReorder === false) return false
      if (table.options.enableColumnReorder === false) return false
      return true
    },

    // Faceting
    getFacetedRowModel,
    getFacetedUniqueValues: (limit?: number) => {
      if (limit === undefined || table.options.getFacetedUniqueValues) return getUnique()
      if (limit <= 0) return new Map()
      const model = getFacetedRowModel()
      if (sample?.model !== model || sample.limit !== limit) {
        sample = { model, limit, values: collectUnique(model, limit) }
      }
      return sample.values
    },
    getFacetedMinMaxValues: getMinMax,

    // Grouping
    getIsGrouped: () => {
      return table.getState().grouping?.includes(id) ?? false
    },
    getGroupedIndex: () => {
      return table.getState().grouping?.indexOf(id) ?? -1
    },
    getCanGroup: () => {
      return ext.enableGrouping !== false && table.options.enableGrouping !== false
    },
    toggleGrouping: () => {
      if (!column.getCanGroup()) return
      table.setGrouping((old) => {
        if (old.includes(id)) return old.filter((g) => g !== id)
        return [...old, id]
      })
    },
    getAutoAggregationFn: () => undefined,
    getAggregationFn: (): AggregationFn<TData> | undefined => {
      const agg = columnDef.aggregationFn
      if (!agg) return undefined
      if (typeof agg === 'function') return agg as AggregationFn<TData>
      const fn = (aggregationFns as Record<string, AggregationFn<RowData>>)[agg as string]
      return fn as AggregationFn<TData> | undefined
    },
  }

  // Set up accessor function
  if ('accessorFn' in columnDef && columnDef.accessorFn) {
    column.accessorFn = columnDef.accessorFn
  } else if ('accessorKey' in columnDef && columnDef.accessorKey) {
    const key = columnDef.accessorKey as string
    const parts = key.split('.')
    const tooDeep = parts.length > MAX_ACCESSOR_DEPTH
    if (tooDeep) {
      console.error(`[yable] accessor path too deep (>${MAX_ACCESSOR_DEPTH} segments): ${key}`)
    }
    column.accessorFn = (row: TData) => {
      if (tooDeep) return undefined as unknown as TValue
      let value: unknown = row
      for (const part of parts) {
        if (value == null) return undefined as unknown as TValue
        value = (value as Record<string, unknown>)[part]
      }
      return value as TValue
    }
  }

  return column
}
