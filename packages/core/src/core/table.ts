// @zvndev/yable-core — createTable() — Main Engine

import type {
  RowData,
  Table,
  TableOptions,
  TableOptionsResolved,
  TableState,
  ColumnDef,
  ColumnDefExtensions,
  Column,
  Row,
  RowModel,
  HeaderGroup,
  Header,
  Updater,
  ExportOptions,
  SortingState,
  ColumnFiltersState,
  PaginationState,
  RowSelectionState,
  CellRange,
  VisibilityState,
  ColumnOrderState,
  ColumnPinningState,
  ColumnSizingState,
  ColumnSizingInfoState,
  ExpandedState,
  RowPinningState,
  GroupingState,
  EditingState,
  KeyboardNavigationAction,
  KeyboardNavigationCell,
  KeyboardNavigationState,
  YableEventMap,
} from '../types'
import { functionalUpdate, memo, makeStateUpdater } from '../utils'
import { createColumn } from './column'
import { getValueComparator } from '../sortingFns'
import { createRow } from './row'
import { withRowModel, createDataRows, indexRows, transformNested, expandNested } from './rowModels'
import { getEditErrors, submitChanges } from './editCommitHooks'
import { buildHeaderGroups } from './headers'
import { EventEmitterImpl } from '../events/EventEmitter'
import { getDefaultLocale } from '../i18n/locales'
import type { YableLocale } from '../i18n/en'
import {
  getCellPositionByIds,
  getNextFocusedCell,
  normalizeFocusedCell,
} from '../features/keyboardNavigation'
import { pasteClipboardText, prepareClipboardCut } from '../features/clipboard'
import { rowPassesFilters } from '../features/filtering'
import { getInteractionRows } from '../features/interactionModel'
import { exportToCsv, exportToJson } from '../features/export'
import type { ClipboardOptions } from '../types'
import {
  clampCellToTable,
  createCellRange,
  isCellInRange,
  normalizeCellRange,
} from '../features/selection'
import { createCommitCoordinator } from '../features/commits/coordinator'
import type { CommitCoordinator, CoordinatorOptions } from '../features/commits/coordinator'
import type { CellPatch, CommitsSlice } from '../features/commits/types'
import { createFullRowEditingIntegration } from '../features/fullRowEditing'
import { createRowDragIntegration } from '../features/rowDragging'
import { createUndoRedoIntegration } from '../features/undoRedo'
import { detectAndFill } from '../features/fillHandle'
import { getPivotRowModel } from '../features/pivot'
import type { PivotConfig as PivotEngineConfig } from '../features/pivot'
import { getTreeRowModel, type TreeNode } from '../features/treeData'
import { getGroupedRowModel as buildGroupedRowModel } from '../features/grouping'
import { FormulaEngine, formulaCellKey } from '../features/formulas/engine'

// ---------------------------------------------------------------------------
// Private commit coordinator storage — avoids `(table as any).__commitCoordinator`
// ---------------------------------------------------------------------------

const commitCoordinatorMap = new WeakMap<Table<RowData>, CommitCoordinator>()

// Re-export resolvers for convenience (they live in resolvers.ts to avoid circular deps)
export { resolveSortingFn, resolveFilterFn } from './resolvers'

/** Package-internal access to the commit coordinator for a given table instance. */
export function getCommitCoordinator(table: Table<RowData>): CommitCoordinator | undefined {
  return commitCoordinatorMap.get(table)
}

interface ColumnSizingItem {
  id: string
  min: number
  max: number | undefined
  weight: number
}

function getColumnSizingBounds<TData extends RowData>(
  column: Column<TData, unknown>,
): { min: number; max: number | undefined } {
  const def = column.columnDef as Partial<ColumnDefExtensions<TData, unknown>>
  const min = typeof def.minSize === 'number' && Number.isFinite(def.minSize) ? def.minSize : 0
  const max =
    typeof def.maxSize === 'number' && Number.isFinite(def.maxSize) ? def.maxSize : undefined
  const normalizedMin = Math.max(0, min)

  return {
    min: normalizedMin,
    max: typeof max === 'number' && max >= normalizedMin ? max : undefined,
  }
}

function getColumnFlex<TData extends RowData>(column: Column<TData, unknown>): number {
  const def = column.columnDef as Partial<ColumnDefExtensions<TData, unknown>>
  const flex = def.flex
  return typeof flex === 'number' && Number.isFinite(flex) && flex > 0 ? flex : 0
}

function distributeColumnSizes(
  items: ColumnSizingItem[],
  targetWidth: number,
): Map<string, number> {
  const sizes = new Map<string, number>()
  let active = [...items]
  let remaining = Math.max(0, targetWidth)

  while (active.length > 0) {
    const totalWeight = active.reduce((sum, item) => sum + item.weight, 0)
    const useEqualWeights = totalWeight <= 0
    const proposed: { item: ColumnSizingItem; size: number }[] = []
    let clampedSizeTotal = 0
    let didClamp = false

    for (const item of active) {
      const ratio = useEqualWeights ? 1 / active.length : item.weight / totalWeight
      const rawSize = remaining * ratio

      if (rawSize < item.min) {
        sizes.set(item.id, item.min)
        clampedSizeTotal += item.min
        didClamp = true
        continue
      }

      if (typeof item.max === 'number' && rawSize > item.max) {
        sizes.set(item.id, item.max)
        clampedSizeTotal += item.max
        didClamp = true
        continue
      }

      proposed.push({ item, size: rawSize })
    }

    if (!didClamp) {
      for (const { item, size } of proposed) {
        sizes.set(item.id, size)
      }
      break
    }

    remaining -= clampedSizeTotal
    active = proposed.map(({ item }) => item)
  }

  return sizes
}

// ---------------------------------------------------------------------------
// Initial State
// ---------------------------------------------------------------------------

export const createInitialTableState = (overrides?: Partial<TableState>): TableState => ({
  sorting: [],
  columnFilters: [],
  globalFilter: '',
  pagination: { pageIndex: 0, pageSize: 10 },
  rowSelection: {},
  cellSelection: { range: null, anchor: null, isDragging: false },
  columnVisibility: {},
  columnOrder: [],
  columnPinning: { left: [], right: [] },
  columnSizing: {},
  columnSizingInfo: {
    isResizingColumn: false,
    startOffset: null,
    startSize: null,
    deltaOffset: null,
    deltaPercentage: null,
    columnSizingStart: [],
  },
  expanded: {},
  rowPinning: { top: [], bottom: [] },
  grouping: [],
  editing: { activeCell: undefined, pendingValues: {} },
  commits: { cells: {}, nextOpId: 1 },
  keyboardNavigation: { focusedCell: null },
  undoRedo: { undoStack: [], redoStack: [], maxSize: 50 },
  fillHandle: { isDragging: false },
  formulas: { enabled: false, formulas: {}, computedValues: {}, errors: {} },
  rowDrag: { draggingRowId: null, overRowId: null, dropPosition: null },
  pivot: {
    enabled: false,
    config: { rowFields: [], columnFields: [], valueFields: [] },
    expandedRowGroups: {},
    expandedColumnGroups: {},
  },
  ...overrides,
})

// ---------------------------------------------------------------------------
// Locale support on Table interface (augmentation)
// ---------------------------------------------------------------------------

// (locale support is added directly to the table instance below)

// ---------------------------------------------------------------------------
// createTable
// ---------------------------------------------------------------------------

/** Resolve fresh options with the same defaults used at table creation. */
export function resolveTableOptions<TData extends RowData>(
  options: TableOptions<TData>,
): TableOptionsResolved<TData> {
  return {
    state: {},
    onStateChange: () => {},
    renderFallbackValue: null,
    enableSorting: true,
    enableFilters: true,
    enableColumnFilters: true,
    enableGlobalFilter: true,
    enableRowSelection: true,
    enableMultiRowSelection: true,
    enableSubRowSelection: true,
    enableRowClickSelection: false,
    enableCellSelection: true,
    enableRowPinning: false,
    enableColumnResizing: true,
    enableColumnReorder: true,
    enableHiding: true,
    enableGrouping: true,
    enableExpanding: true,
    enableKeyboardNavigation: true,
    manualSorting: false,
    manualFiltering: false,
    manualPagination: false,
    manualGrouping: false,
    manualExpanding: false,
    autoResetPageIndex: true,
    sortDescFirst: false,
    enableMultiSort: true,
    enableSortingRemoval: true,
    maxMultiSortColCount: Number.MAX_SAFE_INTEGER,
    isMultiSortEvent: (e: unknown) => {
      if (e && typeof e === 'object' && 'shiftKey' in e) {
        return !!(e as { shiftKey: boolean }).shiftKey
      }
      return false
    },
    columnResizeMode: 'onChange',
    columnResizeDirection: 'ltr',
    debugAll: false,
    debugHeaders: false,
    debugTable: false,
    debugColumns: false,
    debugRows: false,
    ...options,
    data: options.data ?? [],
    columns: options.columns ?? [],
  } as TableOptionsResolved<TData>
}

export function createTable<TData extends RowData>(options: TableOptions<TData>): Table<TData> {
  const events = new EventEmitterImpl<YableEventMap<TData>>()
  const resolvedOptions = resolveTableOptions(options)

  // Internal state (used when no external state is provided)
  const initialState = createInitialTableState(options.initialState)
  let _internalState: TableState = initialState

  // T1-10: per-instance warning flag
  let _largeDatasetWarned = false

  // Column drag state — mutable flag, not part of serializable TableState
  let _columnDragActive = false

  // ---------------------------------------------------------------------------
  // Table Instance
  // ---------------------------------------------------------------------------

  function pinnedModel() {
    return resolvedOptions.keepPinnedRows === false ? table.getRowModel() : table.getCoreRowModel()
  }
  function resolvePinnedRows(ids: string[] | undefined, model: RowModel<TData>) {
    return (ids ?? [])
      .map((id) => model.rowsById[id])
      .filter((row): row is Row<TData> => row !== undefined)
  }
  function selectedRows(model: RowModel<TData>): RowModel<TData> {
    const selection = table.getState().rowSelection
    const rows = model.flatRows.filter((row) => selection[row.id] === true && row.getCanSelect())
    return { rows, flatRows: rows, rowsById: Object.fromEntries(rows.map((row) => [row.id, row])) }
  }

  const table: Table<TData> = {
    options: resolvedOptions,

    // State
    getState: memo(
      () => [_internalState, resolvedOptions.state],
      () => ({ ..._internalState, ...resolvedOptions.state }),
    ),
    setState: (updater: Updater<TableState>) => {
      const newState = functionalUpdate(updater, table.getState())
      _internalState = newState
      resolvedOptions.onStateChange(updater)
    },
    setOptions: (newOpts: Updater<TableOptionsResolved<TData>>) => {
      const updated = functionalUpdate(newOpts, resolvedOptions)
      const dataChanged = updated.data !== resolvedOptions.data
      Object.assign(resolvedOptions, updated)
      // A controlled adapter owns its page and must not be notified mid-render.
      if (
        dataChanged &&
        !resolvedOptions.state?.pagination &&
        !resolvedOptions.manualPagination &&
        resolvedOptions.autoResetPageIndex &&
        table.getState().pagination.pageIndex !== 0
      ) {
        table.setPageIndex(0)
      }
    },
    reset: () => {
      formulaEngine.clear()
      clearEditSnapshots()
      commitCoordinator.dismissAll(false)
      _internalState = initialState
      resolvedOptions.onStateChange(() => initialState)
    },

    // Column API — populated below
    getAllColumns: (): Column<TData, unknown>[] => [],
    getAllFlatColumns: (): Column<TData, unknown>[] => [],
    getAllLeafColumns: (): Column<TData, unknown>[] => [],
    getColumn: (_columnId: string): Column<TData, unknown> | undefined => undefined,
    getVisibleFlatColumns: (): Column<TData, unknown>[] => [],
    getVisibleLeafColumns: (): Column<TData, unknown>[] => [],
    getLeftVisibleLeafColumns: (): Column<TData, unknown>[] => [],
    getRightVisibleLeafColumns: (): Column<TData, unknown>[] => [],
    getCenterVisibleLeafColumns: (): Column<TData, unknown>[] => [],

    // Header API — populated below
    getHeaderGroups: (): HeaderGroup<TData>[] => [],
    getLeftHeaderGroups: (): HeaderGroup<TData>[] => [],
    getRightHeaderGroups: (): HeaderGroup<TData>[] => [],
    getCenterHeaderGroups: (): HeaderGroup<TData>[] => [],
    getFooterGroups: (): HeaderGroup<TData>[] => [],
    getLeftFooterGroups: (): HeaderGroup<TData>[] => [],
    getRightFooterGroups: (): HeaderGroup<TData>[] => [],
    getCenterFooterGroups: (): HeaderGroup<TData>[] => [],

    // Row Model API — populated below
    getCoreRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getRow: (id: string, _searchAll?: boolean): Row<TData> => {
      throw new Error(`[yable E003] Row with id "${id}" not found.`)
    },
    getFilteredRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getPreFilteredRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getSortedRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getPreSortedRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getPaginationRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getPrePaginationRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getGroupedRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getPreGroupedRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
    getPreExpandedRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),

    // Pagination
    getPageCount: (): number => {
      const state = table.getState()
      if (resolvedOptions.pageCount !== undefined) return resolvedOptions.pageCount
      const count = table.getRowCount()
      return state.pagination.pageSize === Infinity
        ? Number(count > 0)
        : Math.ceil(count / state.pagination.pageSize)
    },
    getCanPreviousPage: (): boolean => table.getState().pagination.pageIndex > 0,
    getCanNextPage: (): boolean => {
      const state = table.getState()
      const count = table.getPageCount()
      return count === -1 || state.pagination.pageIndex < count - 1
    },
    previousPage: () => {
      table.setPageIndex((old: number) => Math.max(old - 1, 0))
    },
    nextPage: () => {
      table.setPageIndex((old: number) => old + 1)
    },
    firstPage: () => table.setPageIndex(0),
    lastPage: () => {
      const count = table.getPageCount()
      if (count !== -1) table.setPageIndex(count - 1)
    },
    getRowCount: (): number => {
      return resolvedOptions.rowCount ?? table.getPrePaginationRowModel().rows.length
    },
    setPageIndex: (updater: Updater<number>) => {
      const count = table.getPageCount()
      const max = count === -1 ? Number.MAX_SAFE_INTEGER : count - 1
      table.setPagination((old: PaginationState) => {
        const requested = functionalUpdate(updater, old.pageIndex)
        const pageIndex = Number.isFinite(requested)
          ? Math.max(0, Math.min(Math.trunc(requested), max))
          : 0
        return { ...old, pageIndex }
      })
    },
    setPageSize: (size: number) => {
      if (size !== Infinity && (!Number.isSafeInteger(size) || size < 1)) return
      table.setPagination((old: PaginationState) => ({ ...old, pageSize: size, pageIndex: 0 }))
    },
    resetPageIndex: (defaultState?: boolean) => {
      table.setPageIndex(defaultState ? 0 : initialState.pagination.pageIndex)
    },
    resetPageSize: (defaultState?: boolean) => {
      table.setPageSize(defaultState ? 10 : initialState.pagination.pageSize)
    },
    resetPagination: (defaultState?: boolean) => {
      table.setPagination(defaultState ? { pageIndex: 0, pageSize: 10 } : initialState.pagination)
    },

    // Sorting API (placeholder — wired below)
    setSorting: (_updater: Updater<SortingState>) => {},
    resetSorting: (defaultState?: boolean) => {
      table.setSorting(defaultState ? [] : initialState.sorting)
    },

    // Filtering API (placeholder — wired below)
    setColumnFilters: (_updater: Updater<ColumnFiltersState>) => {},
    resetColumnFilters: (defaultState?: boolean) => {
      table.setColumnFilters(defaultState ? [] : initialState.columnFilters)
    },
    setGlobalFilter: (_updater: Updater<string>) => {},
    resetGlobalFilter: (defaultState?: boolean) => {
      table.setGlobalFilter(defaultState ? '' : initialState.globalFilter)
    },

    // Selection API
    getSelectedRowModel: () => selectedRows(table.getCoreRowModel()),
    getFilteredSelectedRowModel: () => selectedRows(table.getFilteredRowModel()),
    getGroupedSelectedRowModel: () => selectedRows(table.getGroupedRowModel()),
    getIsAllRowsSelected: (): boolean => {
      const rowModel = table.getPrePaginationRowModel()
      const selection = table.getState().rowSelection
      // Only selectable rows count — synthetic group headers are never selected.
      const selectable = rowModel.flatRows.filter((row: Row<TData>) => row.getCanSelect())
      return (
        selectable.length > 0 && selectable.every((row: Row<TData>) => selection[row.id] === true)
      )
    },
    getIsSomeRowsSelected: (): boolean => {
      const selection = table.getState().rowSelection
      return (
        table
          .getPrePaginationRowModel()
          .flatRows.some((row) => row.getCanSelect() && selection[row.id] === true) &&
        !table.getIsAllRowsSelected()
      )
    },
    getIsAllPageRowsSelected: (): boolean => {
      const rowModel = table.getRowModel()
      const selection = table.getState().rowSelection
      const selectable = rowModel.rows.filter((row: Row<TData>) => row.getCanSelect())
      return (
        selectable.length > 0 && selectable.every((row: Row<TData>) => selection[row.id] === true)
      )
    },
    getIsSomePageRowsSelected: (): boolean => {
      const rowModel = table.getRowModel()
      const selection = table.getState().rowSelection
      return (
        rowModel.rows.some((row: Row<TData>) => selection[row.id] === true) &&
        !table.getIsAllPageRowsSelected()
      )
    },
    toggleAllRowsSelected: (value?: boolean) => {
      const rowModel = table.getPrePaginationRowModel()
      table.setRowSelection((old: RowSelectionState) => {
        const next = { ...old }
        const shouldSelect = value ?? !table.getIsAllRowsSelected()
        for (const row of rowModel.flatRows) {
          // Skip rows that aren't selectable (e.g. synthetic group headers) so
          // select-all never writes unselectable ids into the selection state.
          if (!row.getCanSelect()) continue
          if (shouldSelect) {
            if (!row.getCanMultiSelect()) continue
            next[row.id] = true
          } else {
            delete next[row.id]
          }
        }
        return next
      })
    },
    toggleAllPageRowsSelected: (value?: boolean) => {
      const rowModel = table.getRowModel()
      table.setRowSelection((old: RowSelectionState) => {
        const next = { ...old }
        const shouldSelect = value ?? !table.getIsAllPageRowsSelected()
        for (const row of rowModel.rows) {
          if (!row.getCanSelect()) continue
          if (shouldSelect) {
            if (!row.getCanMultiSelect()) continue
            next[row.id] = true
          } else {
            delete next[row.id]
          }
        }
        return next
      })
    },
    getToggleAllRowsSelectedHandler: () => {
      return (_e: unknown) => {
        table.toggleAllRowsSelected()
      }
    },
    getToggleAllPageRowsSelectedHandler: () => {
      return (_e: unknown) => {
        table.toggleAllPageRowsSelected()
      }
    },
    setRowSelection: (_updater: Updater<RowSelectionState>) => {},
    resetRowSelection: (defaultState?: boolean) => {
      table.setRowSelection(defaultState ? {} : initialState.rowSelection)
    },
    getCellSelectionRange: (): CellRange | null => table.getState().cellSelection?.range ?? null,
    clearCellSelection: () => {
      table.setState((old: TableState) => ({
        ...old,
        cellSelection: {
          ...(old.cellSelection ?? { range: null, anchor: null, isDragging: false }),
          range: null,
          isDragging: false,
        },
      }))
    },
    selectCell: (
      cell: KeyboardNavigationCell,
      options?: { extend?: boolean; keepAnchor?: boolean },
    ) => {
      const clamped = clampCellToTable(table, cell)
      if (!clamped) {
        table.clearCellSelection()
        return
      }

      table.setState((old: TableState) => {
        const previousSelection = old.cellSelection ?? {
          range: null,
          anchor: null,
          isDragging: false,
        }
        const anchor =
          options?.extend && previousSelection.anchor
            ? previousSelection.anchor
            : options?.keepAnchor
              ? (previousSelection.anchor ?? clamped)
              : clamped

        return {
          ...old,
          cellSelection: {
            range: createCellRange(anchor, clamped),
            anchor,
            isDragging: false,
          },
        }
      })
    },
    startCellRangeSelection: (cell: KeyboardNavigationCell, options?: { extend?: boolean }) => {
      const clamped = clampCellToTable(table, cell)
      if (!clamped) {
        table.clearCellSelection()
        return
      }

      table.setState((old: TableState) => {
        const previousSelection = old.cellSelection ?? {
          range: null,
          anchor: null,
          isDragging: false,
        }
        const anchor =
          options?.extend && previousSelection.anchor ? previousSelection.anchor : clamped

        return {
          ...old,
          cellSelection: {
            range: createCellRange(anchor, clamped),
            anchor,
            isDragging: true,
          },
        }
      })
    },
    updateCellRangeSelection: (cell: KeyboardNavigationCell) => {
      const clamped = clampCellToTable(table, cell)
      if (!clamped) return

      table.setState((old: TableState) => {
        const previousSelection = old.cellSelection ?? {
          range: null,
          anchor: null,
          isDragging: false,
        }
        if (!previousSelection.range && !previousSelection.isDragging) return old

        const anchor = previousSelection.anchor ?? clamped
        return {
          ...old,
          cellSelection: {
            ...previousSelection,
            range: createCellRange(anchor, clamped),
          },
        }
      })
    },
    endCellRangeSelection: () => {
      table.setState((old: TableState) => ({
        ...old,
        cellSelection: {
          ...(old.cellSelection ?? { range: null, anchor: null, isDragging: false }),
          isDragging: false,
        },
      }))
    },
    getIsCellSelected: (rowIndex: number, columnIndex: number) => {
      const range = table.getCellSelectionRange()
      return range ? isCellInRange(range, rowIndex, columnIndex) : false
    },
    getCellSelectionEdges: (rowIndex: number, columnIndex: number) => {
      const range = table.getCellSelectionRange()
      if (!range || !isCellInRange(range, rowIndex, columnIndex)) {
        return null
      }

      const normalized = normalizeCellRange(range)
      return {
        top: rowIndex === normalized.top,
        right: columnIndex === normalized.right,
        bottom: rowIndex === normalized.bottom,
        left: columnIndex === normalized.left,
      }
    },

    // Visibility API
    setColumnVisibility: (_updater: Updater<VisibilityState>) => {},
    resetColumnVisibility: (defaultState?: boolean) => {
      table.setColumnVisibility(defaultState ? {} : initialState.columnVisibility)
    },
    toggleAllColumnsVisible: (value?: boolean) => {
      const allColumns = table.getAllLeafColumns()
      table.setColumnVisibility((old: VisibilityState) => {
        const next = { ...old }
        const shouldShow = value ?? !table.getIsAllColumnsVisible()
        for (const col of allColumns) {
          if (col.getCanHide()) next[col.id] = shouldShow
        }
        return next
      })
    },
    getIsAllColumnsVisible: (): boolean => {
      return table.getAllLeafColumns().every((col: Column<TData, unknown>) => col.getIsVisible())
    },
    getIsSomeColumnsVisible: (): boolean => {
      return table.getAllLeafColumns().some((col: Column<TData, unknown>) => col.getIsVisible())
    },

    // Column Order API
    setColumnOrder: (_updater: Updater<ColumnOrderState>) => {},
    resetColumnOrder: (defaultState?: boolean) => {
      table.setColumnOrder(defaultState ? [] : initialState.columnOrder)
    },

    // Column Pinning API
    setColumnPinning: (_updater: Updater<ColumnPinningState>) => {},
    resetColumnPinning: (defaultState?: boolean) => {
      table.setColumnPinning(defaultState ? { left: [], right: [] } : initialState.columnPinning)
    },
    getIsSomeColumnsPinned: (position?: 'left' | 'right'): boolean => {
      const pinning = table.getState().columnPinning
      if (position === 'left') return (pinning.left?.length ?? 0) > 0
      if (position === 'right') return (pinning.right?.length ?? 0) > 0
      return (pinning.left?.length ?? 0) > 0 || (pinning.right?.length ?? 0) > 0
    },

    // Column Sizing API
    setColumnSizing: (_updater: Updater<ColumnSizingState>) => {},
    setColumnSizingInfo: (_updater: Updater<ColumnSizingInfoState>) => {},
    resetColumnSizing: (defaultState?: boolean) => {
      table.setColumnSizing(defaultState ? {} : initialState.columnSizing)
    },
    sizeColumnsToFit: (width: number) => {
      if (!Number.isFinite(width)) return

      const targetWidth = Math.max(0, width)
      const visibleColumns = table.getVisibleLeafColumns()
      if (visibleColumns.length === 0) return

      const nextSizing: ColumnSizingState = {}
      const flexItems: ColumnSizingItem[] = []
      let fixedTotal = 0

      for (const column of visibleColumns) {
        const flex = getColumnFlex(column)
        const currentSize = column.getSize()
        const bounds = getColumnSizingBounds(column)

        if (flex > 0) {
          flexItems.push({
            id: column.id,
            min: bounds.min,
            max: bounds.max,
            weight: flex,
          })
        } else {
          nextSizing[column.id] = currentSize
          fixedTotal += currentSize
        }
      }

      if (flexItems.length > 0) {
        const distributed = distributeColumnSizes(flexItems, targetWidth - fixedTotal)
        for (const [id, size] of distributed) {
          nextSizing[id] = size
        }
      } else {
        const scaledItems = visibleColumns.map((column): ColumnSizingItem => {
          const currentSize = column.getSize()
          const bounds = getColumnSizingBounds(column)
          return {
            id: column.id,
            min: bounds.min,
            max: bounds.max,
            weight: currentSize > 0 ? currentSize : 1,
          }
        })
        const distributed = distributeColumnSizes(scaledItems, targetWidth)
        for (const [id, size] of distributed) {
          nextSizing[id] = size
        }
      }

      table.setColumnSizing((old) => ({
        ...old,
        ...nextSizing,
      }))
    },
    getTotalSize: (): number => {
      return table
        .getVisibleFlatColumns()
        .reduce((sum: number, col: Column<TData, unknown>) => sum + col.getSize(), 0)
    },
    getLeftTotalSize: (): number => {
      return table
        .getLeftVisibleLeafColumns()
        .reduce((sum: number, col: Column<TData, unknown>) => sum + col.getSize(), 0)
    },
    getRightTotalSize: (): number => {
      return table
        .getRightVisibleLeafColumns()
        .reduce((sum: number, col: Column<TData, unknown>) => sum + col.getSize(), 0)
    },
    getCenterTotalSize: (): number => {
      return table
        .getCenterVisibleLeafColumns()
        .reduce((sum: number, col: Column<TData, unknown>) => sum + col.getSize(), 0)
    },

    // Expanding API
    setExpanded: (_updater: Updater<ExpandedState>) => {},
    resetExpanded: (defaultState?: boolean) => {
      table.setExpanded(defaultState ? {} : initialState.expanded)
    },
    toggleAllRowsExpanded: (expanded?: boolean) => {
      const shouldExpand = expanded ?? !table.getIsAllRowsExpanded()
      if (shouldExpand) {
        const rowModel = table.getPreExpandedRowModel()
        const expandedState: Record<string, boolean> = {}
        for (const row of rowModel.flatRows) {
          if (row.getCanExpand()) {
            expandedState[row.id] = true
          }
        }
        table.setExpanded(expandedState)
      } else {
        table.setExpanded({})
      }
    },
    getCanSomeRowsExpand: (): boolean => {
      return table.getPreExpandedRowModel().flatRows.some((r: Row<TData>) => r.getCanExpand())
    },
    getIsAllRowsExpanded: (): boolean => {
      const rowModel = table.getPreExpandedRowModel()
      const expanded = table.getState().expanded
      if (expanded === true) return true
      const expandableRows = rowModel.flatRows.filter((r: Row<TData>) => r.getCanExpand())
      if (expandableRows.length === 0) return false
      const expandedRecord = expanded as Record<string, boolean>
      return expandableRows.every((r: Row<TData>) => expandedRecord[r.id])
    },
    getIsSomeRowsExpanded: (): boolean => {
      const expanded = table.getState().expanded
      if (expanded === true) return true
      return Object.keys(expanded as Record<string, boolean>).length > 0
    },
    getExpandedDepth: (): number => {
      const expanded = table.getState().expanded
      if (expanded === true) return Infinity
      let maxDepth = 0
      const expandedRecord = expanded as Record<string, boolean>
      const rowModel = table.getPreExpandedRowModel()
      for (const row of rowModel.flatRows) {
        if (expandedRecord[row.id]) {
          maxDepth = Math.max(maxDepth, row.depth)
        }
      }
      return maxDepth
    },
    getExpandedRowModel: (): RowModel<TData> => table.getCoreRowModel(),

    // Row Pinning API
    setRowPinning: (_updater: Updater<RowPinningState>) => {},
    resetRowPinning: (defaultState?: boolean) => {
      table.setRowPinning(defaultState ? { top: [], bottom: [] } : initialState.rowPinning)
    },
    getTopRows: memo(() => [table.getState().rowPinning.top, pinnedModel()], resolvePinnedRows),
    getBottomRows: memo(
      () => [table.getState().rowPinning.bottom, pinnedModel()],
      resolvePinnedRows,
    ),
    getCenterRows: memo(
      () => [table.getRowModel().rows, table.getState().rowPinning],
      (rows: Row<TData>[], pinning: RowPinningState) => {
        if (!pinning.top?.length && !pinning.bottom?.length) return rows
        const pinned = new Set([...(pinning.top ?? []), ...(pinning.bottom ?? [])])
        return rows.filter((row) => !pinned.has(row.id))
      },
    ),

    // Grouping API
    setGrouping: (_updater: Updater<GroupingState>) => {},
    resetGrouping: (defaultState?: boolean) => {
      table.setGrouping(defaultState ? [] : initialState.grouping)
    },

    // Internal — T1-11: _features kept on the interface for forward-compatibility
    // but not wired to a plugin system yet
    _features: [],
    initialState,

    // Editing API
    setEditing: (_updater: Updater<EditingState>) => {},
    startEditing: (rowId: string, columnId: string) => {
      const editing = table.getState().editing
      if (editing.activeCell?.rowId !== rowId || editing.activeCell.columnId !== columnId) {
        priorDraft = editing.pendingValues[rowId]
      }
      const focusedCell = getCellPositionByIds(table, rowId, columnId)
      if (focusedCell) {
        table.setFocusedCell(focusedCell)
      }

      table.setEditing((old: EditingState) => ({
        ...old,
        activeCell: { rowId, columnId },
      }))
    },
    commitEdit: () => {
      const editing = table.getState().editing
      if (!editing?.activeCell) return

      const { rowId, columnId } = editing.activeCell

      // Capture cursor position so we can keep focus on the cell after commit
      const focusedCell = getCellPositionByIds(table, rowId, columnId)

      const pending = editing.pendingValues[rowId]
      const hasPending = pending && Object.prototype.hasOwnProperty.call(pending, columnId)
      if (hasPending && table.getValidationErrors()[rowId]?.[columnId]) return

      const submit = hasPending && table.options.autoCommit !== false
      priorDraft = undefined
      table.setEditing((old: EditingState) => ({
        ...old,
        activeCell: undefined,
        pendingValues: submit ? restoreDraft(old, rowId, columnId) : old.pendingValues,
      }))
      if (focusedCell) table.setFocusedCell(focusedCell)
      if (submit) void submitChanges(table, { [rowId]: { [columnId]: pending[columnId] } })
    },
    cancelEdit: () => {
      const active = table.getState().editing.activeCell
      if (!active) return
      const { rowId, columnId } = active
      const focusedCell = getCellPositionByIds(table, rowId, columnId)
      const snapshot = priorDraft
      priorDraft = undefined
      table.setEditing((old: EditingState) => ({
        ...old,
        activeCell: undefined,
        pendingValues: restoreDraft(old, rowId, columnId, snapshot),
      }))
      if (focusedCell) table.setFocusedCell(focusedCell)
    },
    resetEditing: (defaultState?: boolean) => {
      clearEditSnapshots()
      table.setEditing(
        defaultState ? { activeCell: undefined, pendingValues: {} } : initialState.editing,
      )
    },
    setPendingValue: (rowId: string, columnId: string, value: unknown) => {
      table.setEditing((old: EditingState) => ({
        ...old,
        pendingValues: {
          ...old.pendingValues,
          [rowId]: {
            ...(old.pendingValues[rowId] ?? {}),
            [columnId]: value,
          },
        },
      }))
    },
    getPendingValue: (rowId: string, columnId: string): unknown | undefined => {
      const { editing, formulas } = table.getState()
      const pending = editing.pendingValues?.[rowId]?.[columnId]
      if (pending !== undefined) return pending
      // Legacy formula-backed source cells expose a read-through result,
      // without ever adding calculated values to the draft or commit patch.
      const formula = table.getFormula(rowId, columnId)
      if (formula && table.getCoreRowModel().rowsById[rowId]?.getValue(columnId) === formula) {
        return formulas.computedValues[formulaCellKey(rowId, columnId)]
      }
      return undefined
    },
    getPendingRow: (rowId: string): Partial<TData> | undefined => {
      const editing = table.getState().editing
      return editing.pendingValues?.[rowId] as Partial<TData> | undefined
    },
    getAllPendingChanges: (): Record<string, Partial<TData>> => {
      const editing = table.getState().editing
      return (editing.pendingValues ?? {}) as Record<string, Partial<TData>>
    },
    hasPendingChanges: (): boolean => {
      return Object.keys(table.getAllPendingChanges()).length > 0
    },
    isValid: (): boolean => {
      return Object.keys(table.getValidationErrors()).length === 0
    },
    commitAllPending: () => {
      void table.commit()
    },
    discardAllPending: () => {
      clearEditSnapshots()
      table.setEditing({ activeCell: undefined, editingRows: [], pendingValues: {} })
    },
    getValidationErrors: () => getEditErrors(table, table.getState().editing.pendingValues),
    // Async commit API (Task #10) — wired below after the literal
    getCellRenderValue: () => undefined,
    getCellStatus: () => 'idle',
    getCellErrorMessage: () => undefined,
    getCellConflictWith: () => undefined,
    commit: async () => {},
    retryCommit: async () => {},
    dismissCommit: () => {},
    dismissAllCommits: () => {},

    // Keyboard Navigation API
    setKeyboardNavigation: (_updater: Updater<KeyboardNavigationState>) => {},
    getFocusedCell: () => {
      return normalizeFocusedCell(table, table.getState().keyboardNavigation?.focusedCell)
    },
    setFocusedCell: (cell: KeyboardNavigationCell | null) => {
      const normalized = normalizeFocusedCell(table, cell)
      const current = table.getState().keyboardNavigation?.focusedCell
      if (
        current?.rowIndex === normalized?.rowIndex &&
        current?.columnIndex === normalized?.columnIndex
      )
        return
      table.setKeyboardNavigation((old: KeyboardNavigationState) => ({
        ...old,
        focusedCell: normalized,
      }))
    },
    clearFocusedCell: () => {
      table.setKeyboardNavigation((old: KeyboardNavigationState) => ({
        ...old,
        focusedCell: null,
      }))
    },
    moveFocus: (action: KeyboardNavigationAction) => {
      const nextCell = getNextFocusedCell(table, table.getFocusedCell(), action)
      table.setFocusedCell(nextCell)
      return nextCell
    },
    resetKeyboardNavigation: (defaultState?: boolean) => {
      table.setKeyboardNavigation(
        defaultState ? { focusedCell: null } : initialState.keyboardNavigation,
      )
    },

    // Clipboard API — wired below after row/column models are available
    copyToClipboard: () => '',
    pasteFromClipboard: () => {},
    cutCells: () => '',

    // Export API
    exportData: (opts?: ExportOptions): string => {
      if (table.options.enableExport === false) return ''
      if (opts?.format === 'csv') return exportToCsv(table, { ...opts, bom: false })
      if (opts?.format === 'json' || !opts?.format) {
        // The table method has always used stable column IDs for JSON.
        return exportToJson(table, { ...opts, includeHeaders: false })
      }

      return ''
    },

    // Pagination state setters (placeholder — wired below)
    setPagination: (_updater: Updater<PaginationState>) => {},

    // Events
    events,

    // T1-06: Locale support
    getLocaleString: (key: string): string => {
      // Check for per-table locale option first
      const tableLocale = (
        resolvedOptions as TableOptionsResolved<TData> & { locale?: Partial<YableLocale> }
      ).locale
      if (tableLocale && key in tableLocale) {
        const value = (tableLocale as Record<string, string>)[key]
        if (value !== undefined) return value
      }
      // Fall back to global default locale
      return (getDefaultLocale() as unknown as Record<string, string>)[key] ?? key
    },

    // Column Drag State (used by suppressDragHidesColumns)
    setColumnDragActive: (active: boolean) => {
      _columnDragActive = active
    },
    getIsColumnDragActive: () => _columnDragActive,

    // Smart column width — signal any active `autoColumnWidth` sizing (wired in
    // the React layer via `table.events`) to re-measure now.
    remeasureColumns: (reason?: string) => {
      events.emit('columns:remeasure', { reason })
    },

    // Stubs for externally-wired features — filled in by integration functions
    // (undoRedo, fillHandle, formulas, rowDragging, fullRowEditing, pivot)
    undo: () => {},
    redo: () => {},
    canUndo: () => false,
    canRedo: () => false,
    clearUndoHistory: () => {},
    fillRange: () => {},
    setFormula: () => {},
    getFormula: () => undefined,
    evaluateFormulas: () => {},
    moveRow: () => {},
    startRowEditing: () => {},
    commitRowEdit: () => {},
    cancelRowEdit: () => {},
    isRowEditing: () => false,
    getEditingRows: () => [],
    getEditableColumnIds: () => [],
    getPivotRowModel: (): RowModel<TData> => ({ rows: [], flatRows: [], rowsById: {} }),
  }

  // ---------------------------------------------------------------------------
  // Wire up state updaters to use table instance
  // ---------------------------------------------------------------------------

  // makeStateUpdater requires loosely-typed setState/getState/options due to its
  // mapped-type signature. Cast the table to satisfy the parameter shape.
  const wireUpdater = <V>(key: keyof TableState) => {
    return makeStateUpdater(key, table as Parameters<typeof makeStateUpdater>[1]) as (
      updater: Updater<V>,
    ) => void
  }

  table.setSorting = wireUpdater<SortingState>('sorting')
  table.setColumnFilters = wireUpdater<ColumnFiltersState>('columnFilters')
  table.setGlobalFilter = wireUpdater<string>('globalFilter')
  const setRowSelectionBase = wireUpdater<RowSelectionState>('rowSelection')
  table.setRowSelection = (updater: Updater<RowSelectionState>) => {
    const previous = table.getState().rowSelection
    const next = functionalUpdate(updater, previous)
    setRowSelectionBase(next)
    table.events.emit('selection:change', {
      selection: next,
      selectedRows: table
        .getPrePaginationRowModel()
        .flatRows.filter((row: Row<TData>) => next[row.id]),
    })
  }
  table.setColumnVisibility = wireUpdater<VisibilityState>('columnVisibility')
  table.setColumnOrder = wireUpdater<ColumnOrderState>('columnOrder')
  table.setColumnPinning = wireUpdater<ColumnPinningState>('columnPinning')
  table.setColumnSizing = wireUpdater<ColumnSizingState>('columnSizing')
  table.setColumnSizingInfo = wireUpdater<ColumnSizingInfoState>('columnSizingInfo')
  table.setExpanded = wireUpdater<ExpandedState>('expanded')
  table.setRowPinning = wireUpdater<RowPinningState>('rowPinning')
  table.setGrouping = wireUpdater<GroupingState>('grouping')
  table.setEditing = wireUpdater<EditingState>('editing')
  table.setKeyboardNavigation = wireUpdater<KeyboardNavigationState>('keyboardNavigation')
  table.setPagination = wireUpdater<PaginationState>('pagination')

  // ---------------------------------------------------------------------------
  // Column Processing — T1-01: Build columnMap for O(1) lookup
  // ---------------------------------------------------------------------------

  const processColumns = memo(
    () => [resolvedOptions.columns, resolvedOptions.defaultColumnDef],
    (columnDefs: ColumnDef<TData>[]) => {
      const allColumns: Column<TData, unknown>[] = []
      const allFlatColumns: Column<TData, unknown>[] = []
      const columnMap = new Map<string, Column<TData, unknown>>()

      const processColumnDef = (
        colDef: ColumnDef<TData>,
        depth: number,
        parent?: Column<TData, unknown>,
      ): Column<TData, unknown> => {
        // Merge defaultColumnDef under the column def — column-specific values win
        const mergedColDef = resolvedOptions.defaultColumnDef
          ? ({ ...resolvedOptions.defaultColumnDef, ...colDef } as ColumnDef<TData>)
          : colDef
        const column = createColumn(table, mergedColDef, depth, parent)
        allColumns.push(column)
        columnMap.set(column.id, column)

        if ('columns' in colDef && colDef.columns?.length) {
          column.columns = colDef.columns.map((subDef: ColumnDef<TData>) =>
            processColumnDef(subDef, depth + 1, column),
          )
        } else {
          allFlatColumns.push(column)
        }

        return column
      }

      const topLevel = columnDefs.map((def: ColumnDef<TData>) => processColumnDef(def, 0))

      return {
        topLevel,
        allColumns,
        allFlatColumns,
        allLeafColumns: allFlatColumns,
        columnMap,
      }
    },
    { key: 'processColumns' },
  )

  table.getAllColumns = () => processColumns().allColumns
  table.getAllFlatColumns = () => processColumns().allFlatColumns
  table.getAllLeafColumns = () => processColumns().allLeafColumns
  // T1-01: O(1) column lookup via Map instead of linear .find()
  table.getColumn = (id: string) => processColumns().columnMap.get(id)

  // Visible columns with ordering and pinning
  table.getVisibleFlatColumns = memo(
    () => [
      table.getAllLeafColumns(),
      table.getState().columnVisibility,
      table.getState().columnOrder,
    ],
    (allLeaf: Column<TData, unknown>[]) => {
      let cols = allLeaf.filter((col: Column<TData, unknown>) => col.getIsVisible())
      const order = table.getState().columnOrder
      if (order.length) {
        const orderMap = new Map<string, number>(order.map((id: string, i: number) => [id, i]))
        cols = cols.sort((a: Column<TData, unknown>, b: Column<TData, unknown>) => {
          const ai: number = orderMap.get(a.id) ?? Infinity
          const bi: number = orderMap.get(b.id) ?? Infinity
          return ai - bi
        })
      }
      return cols
    },
    { key: 'getVisibleFlatColumns' },
  )

  table.getVisibleLeafColumns = table.getVisibleFlatColumns

  table.getLeftVisibleLeafColumns = memo(
    () => [table.getVisibleFlatColumns(), table.getState().columnPinning],
    (visible: Column<TData, unknown>[]) => {
      const pinned = table.getState().columnPinning.left ?? []
      return visible.filter((col) => pinned.includes(col.id))
    },
    { key: 'getLeftVisibleLeafColumns' },
  )

  table.getRightVisibleLeafColumns = memo(
    () => [table.getVisibleFlatColumns(), table.getState().columnPinning],
    (visible: Column<TData, unknown>[]) => {
      const pinned = table.getState().columnPinning.right ?? []
      return visible.filter((col) => pinned.includes(col.id))
    },
    { key: 'getRightVisibleLeafColumns' },
  )

  table.getCenterVisibleLeafColumns = memo(
    () => [table.getVisibleFlatColumns(), table.getState().columnPinning],
    (visible: Column<TData, unknown>[]) => {
      const left = new Set(table.getState().columnPinning.left ?? [])
      const right = new Set(table.getState().columnPinning.right ?? [])
      return visible.filter((col) => !left.has(col.id) && !right.has(col.id))
    },
    { key: 'getCenterVisibleLeafColumns' },
  )

  // ---------------------------------------------------------------------------
  // Header Groups
  // ---------------------------------------------------------------------------

  table.getHeaderGroups = memo(
    () => [
      table.getAllColumns(),
      table.getState().columnVisibility,
      table.getState().columnPinning,
      table.getState().columnOrder,
    ],
    () => buildHeaderGroups(table, processColumns().topLevel),
    { key: 'getHeaderGroups' },
  )

  table.getLeftHeaderGroups = memo(
    () => [table.getHeaderGroups(), table.getState().columnPinning],
    (groups: HeaderGroup<TData>[]) => {
      const leftIds = new Set(table.getState().columnPinning.left ?? [])
      if (leftIds.size === 0) return []
      return groups.map((group: HeaderGroup<TData>) => ({
        ...group,
        headers: group.headers.filter((h: Header<TData, unknown>) => leftIds.has(h.column.id)),
      }))
    },
    { key: 'getLeftHeaderGroups' },
  )

  table.getRightHeaderGroups = memo(
    () => [table.getHeaderGroups(), table.getState().columnPinning],
    (groups: HeaderGroup<TData>[]) => {
      const rightIds = new Set(table.getState().columnPinning.right ?? [])
      if (rightIds.size === 0) return []
      return groups.map((group: HeaderGroup<TData>) => ({
        ...group,
        headers: group.headers.filter((h: Header<TData, unknown>) => rightIds.has(h.column.id)),
      }))
    },
    { key: 'getRightHeaderGroups' },
  )

  table.getCenterHeaderGroups = memo(
    () => [table.getHeaderGroups(), table.getState().columnPinning],
    (groups: HeaderGroup<TData>[]) => {
      const leftIds = new Set(table.getState().columnPinning.left ?? [])
      const rightIds = new Set(table.getState().columnPinning.right ?? [])
      return groups.map((group: HeaderGroup<TData>) => ({
        ...group,
        headers: group.headers.filter(
          (h: Header<TData, unknown>) => !leftIds.has(h.column.id) && !rightIds.has(h.column.id),
        ),
      }))
    },
    { key: 'getCenterHeaderGroups' },
  )

  table.getFooterGroups = () => [...table.getHeaderGroups()].reverse()
  table.getLeftFooterGroups = () => [...table.getLeftHeaderGroups()].reverse()
  table.getRightFooterGroups = () => [...table.getRightHeaderGroups()].reverse()
  table.getCenterFooterGroups = () => [...table.getCenterHeaderGroups()].reverse()

  // ---------------------------------------------------------------------------
  // Row Model Pipeline
  // ---------------------------------------------------------------------------

  // 1. Core Row Model — raw data -> Row[]
  table.getCoreRowModel = memo(
    // Tree data re-flattens whenever the expanded set changes, so its memo key
    // includes `expanded`. The flat path keeps the original `[data]` key to
    // avoid re-running on unrelated expansion state.
    () => [
      resolvedOptions.data,
      resolvedOptions.treeData,
      resolvedOptions.getDataPath,
      resolvedOptions.getRowId,
      resolvedOptions.getSubRows,
      resolvedOptions.treeData && resolvedOptions.getDataPath ? table.getState().expanded : null,
    ],
    (data: TData[]) => {
      // T1-05: guard against null/undefined data
      const safeData = data ?? []

      // Tree data: build a hierarchical row model from `getDataPath`. Filter
      // and sort stages below re-enter the tree pipeline so hierarchy is
      // preserved instead of operating over already-flattened visible rows.
      if (resolvedOptions.treeData && resolvedOptions.getDataPath) {
        return getTreeRowModel(table, safeData, resolvedOptions.getDataPath)
      }

      // T1-10: Large dataset warning
      if (
        safeData.length > 10_000 &&
        !resolvedOptions.enableVirtualization &&
        !_largeDatasetWarned
      ) {
        _largeDatasetWarned = true
        console.warn(
          `Yable: Rendering ${safeData.length} rows without virtualization. Consider enabling virtualization for better performance.`,
        )
      }

      return createDataRows(table, safeData)
    },
    { key: 'getCoreRowModel' },
  )
  table.getCoreRowModel = withRowModel(
    table,
    () => resolvedOptions.getCoreRowModel,
    table.getCoreRowModel,
  )

  // 2. Pre-filter = core
  table.getPreFilteredRowModel = table.getCoreRowModel

  // 3. Filtered Row Model
  table.getFilteredRowModel = memo(
    () => [
      table.getCoreRowModel(),
      table.getState().columnFilters,
      table.getState().globalFilter,
      table.getAllLeafColumns(),
      resolvedOptions.manualFiltering,
      resolvedOptions.filterFns,
      resolvedOptions.globalFilterFn,
      resolvedOptions.getColumnCanGlobalFilter,
      resolvedOptions.enableFilters,
      resolvedOptions.enableColumnFilters,
      resolvedOptions.enableGlobalFilter,
    ],
    (coreModel: RowModel<TData>) => {
      if (resolvedOptions.manualFiltering || resolvedOptions.enableFilters === false)
        return coreModel

      const columnFilters = table.getState().columnFilters
      const globalFilter = table.getState().globalFilter

      if (columnFilters.length === 0 && !globalFilter) return coreModel

      if (resolvedOptions.treeData && resolvedOptions.getDataPath) {
        return getTreeRowModel(table, resolvedOptions.data ?? [], resolvedOptions.getDataPath, {
          filterNode: (node) =>
            rowPassesFilters(table, createTreeNodeRow(table, node), columnFilters, globalFilter),
        })
      }

      const matches = (row: Row<TData>) => rowPassesFilters(table, row, columnFilters, globalFilter)
      return resolvedOptions.getSubRows
        ? indexRows(transformNested(table, coreModel.rows, matches), true)
        : indexRows(coreModel.rows.filter(matches))
    },
    { key: 'getFilteredRowModel' },
  )
  table.getFilteredRowModel = withRowModel(
    table,
    () => resolvedOptions.getFilteredRowModel,
    table.getFilteredRowModel,
    () => resolvedOptions.manualFiltering,
  )

  // 4. Pre-sort = filtered
  table.getPreSortedRowModel = table.getFilteredRowModel

  // 5. Sorted Row Model
  table.getSortedRowModel = memo(
    () => [
      table.getFilteredRowModel(),
      table.getState().sorting,
      table.getAllLeafColumns(),
      resolvedOptions.enableSorting,
      resolvedOptions.manualSorting,
      resolvedOptions.sortingFns,
      resolvedOptions.postSortRows,
    ],
    (filteredModel: RowModel<TData>) => {
      // `postSortRows` (AG-parity) may reorder the final rows even when no
      // column sorting is active — e.g. keeping child rows under their parents.
      const postSortRows = resolvedOptions.postSortRows
      const applyPostSort = (rows: Row<TData>[]): Row<TData>[] | null => {
        if (!postSortRows) return null
        const arr = rows.slice()
        try {
          const returned = postSortRows(arr)
          return Array.isArray(returned) ? returned : arr
        } catch (error) {
          console.error('[yable] postSortRows failed:', error)
          return null
        }
      }

      const buildModel = (rows: Row<TData>[]) =>
        indexRows(rows, Boolean(resolvedOptions.getSubRows && !resolvedOptions.treeData))

      if (resolvedOptions.manualSorting) return filteredModel

      const sorting = table.getState().sorting
      const hasSorting = resolvedOptions.enableSorting !== false && sorting.length > 0

      if ((hasSorting || postSortRows) && resolvedOptions.treeData && resolvedOptions.getDataPath) {
        const columnFilters = table.getState().columnFilters
        const globalFilter = table.getState().globalFilter
        const hasFilters =
          !resolvedOptions.manualFiltering && (columnFilters.length > 0 || Boolean(globalFilter))

        const treeModel = getTreeRowModel(
          table,
          resolvedOptions.data ?? [],
          resolvedOptions.getDataPath,
          {
            filterNode: hasFilters
              ? (node) =>
                  rowPassesFilters(
                    table,
                    createTreeNodeRow(table, node),
                    columnFilters,
                    globalFilter,
                  )
              : undefined,
            compareNodes: hasSorting ? createTreeNodeComparator(table, sorting) : undefined,
          },
        )
        const posted = applyPostSort(treeModel.rows)
        return posted ? buildModel(posted) : treeModel
      }

      if (!hasSorting) {
        const posted = applyPostSort(filteredModel.rows)
        return posted ? buildModel(posted) : filteredModel
      }

      const compare = createRowComparator(table, sorting)
      const sorted = resolvedOptions.getSubRows
        ? transformNested(table, filteredModel.rows, undefined, compare)
        : [...filteredModel.rows].sort(compare)

      return buildModel(applyPostSort(sorted) ?? sorted)
    },
    { key: 'getSortedRowModel' },
  )
  table.getSortedRowModel = withRowModel(
    table,
    () => resolvedOptions.getSortedRowModel,
    table.getSortedRowModel,
    () => resolvedOptions.manualSorting,
  )

  // 5b. Grouped Row Model — when `state.grouping` is non-empty, produce a
  // flattened model of synthetic group header rows (with per-column aggregates)
  // interleaved with their expanded descendant rows.
  table.getPreGroupedRowModel = table.getSortedRowModel
  table.getGroupedRowModel = memo(
    () => [
      table.getSortedRowModel(),
      table.getState().grouping,
      table.getState().expanded,
      table.getAllLeafColumns(),
      resolvedOptions.manualGrouping,
      resolvedOptions.enableGrouping,
      resolvedOptions.enableExpanding,
    ],
    (sortedModel: RowModel<TData>) =>
      resolvedOptions.manualGrouping ||
      !resolvedOptions.enableGrouping ||
      !table.getState().grouping.length
        ? sortedModel
        : buildGroupedRowModel(
            table,
            sortedModel.rows,
            table.getState().grouping ?? [],
            resolvedOptions.enableExpanding === false ? {} : table.getState().expanded,
          ),
    { key: 'getGroupedRowModel' },
  )
  table.getGroupedRowModel = withRowModel(
    table,
    () => resolvedOptions.getGroupedRowModel,
    table.getGroupedRowModel,
    () => resolvedOptions.manualGrouping,
  )

  // Groups and path-based trees already return a visible sequence. A nested
  // getSubRows tree is expanded here, or after slicing when parents own pages.
  const nested = () =>
    Boolean(
      resolvedOptions.getSubRows &&
      !resolvedOptions.treeData &&
      !(
        table.getState().grouping.length &&
        resolvedOptions.enableGrouping &&
        !resolvedOptions.manualGrouping
      ),
    )
  const expandAfterPaging = () =>
    nested() &&
    resolvedOptions.paginateExpandedRows === false &&
    !resolvedOptions.manualPagination &&
    !resolvedOptions.manualExpanding &&
    !resolvedOptions.enableVirtualization &&
    !resolvedOptions.getExpandedRowModel
  table.getPreExpandedRowModel = table.getGroupedRowModel
  table.getExpandedRowModel = withRowModel(
    table,
    () => resolvedOptions.getExpandedRowModel,
    memo(
      () => [
        table.getPreExpandedRowModel(),
        table.getState().expanded,
        nested(),
        resolvedOptions.enableExpanding,
        resolvedOptions.manualExpanding,
        resolvedOptions.getRowCanExpand,
      ],
      (model: RowModel<TData>) =>
        nested() && !resolvedOptions.manualExpanding ? expandNested(model) : model,
    ),
    () => resolvedOptions.manualExpanding,
  )
  table.getPrePaginationRowModel = () =>
    expandAfterPaging() ? table.getPreExpandedRowModel() : table.getExpandedRowModel()

  // 7. Paginated Row Model
  table.getPaginationRowModel = memo(
    () => [
      table.getPrePaginationRowModel(),
      table.getState().pagination,
      resolvedOptions.manualPagination,
      resolvedOptions.enableVirtualization,
      expandAfterPaging(),
      expandAfterPaging() ? table.getState().expanded : null,
      resolvedOptions.getRowCanExpand,
    ],
    (preModel: RowModel<TData>) => {
      if (resolvedOptions.manualPagination) return preModel

      // Row virtualization renders the full (sorted/grouped) dataset directly.
      // If client pagination also sliced here, the virtualizer would only ever
      // receive one page (the default 10 rows) — making virtualization look
      // broken with no error. Bypass the slice so `enableVirtualization` works
      // over the whole dataset without a `pageSize: Infinity` workaround. See
      // issue #54. (`manualPagination` above still wins — the server controls
      // the page there.)
      if (resolvedOptions.enableVirtualization) return preModel

      const { pageIndex, pageSize } = table.getState().pagination
      // Clamp the page at read time: when filtering/data changes shrink the row
      // set below the current page, render the last valid page instead of an
      // empty out-of-range slice (the stored pageIndex is left untouched).
      const lastPage =
        pageSize > 0 ? Math.max(0, Math.ceil(preModel.rows.length / pageSize) - 1) : 0
      const safePageIndex = Math.min(Math.max(0, pageIndex), lastPage)
      const start = safePageIndex === 0 ? 0 : safePageIndex * pageSize
      const end = start + pageSize
      const paginated = preModel.rows.slice(start, end)

      return expandAfterPaging() ? expandNested(indexRows(paginated, true)) : indexRows(paginated)
    },
    { key: 'getPaginationRowModel' },
  )
  table.getPaginationRowModel = withRowModel(
    table,
    () => resolvedOptions.getPaginationRowModel,
    table.getPaginationRowModel,
    () => resolvedOptions.manualPagination,
  )

  // Final row model = paginated
  table.getRowModel = table.getPaginationRowModel

  // getRow
  table.getRow = (id: string, searchAll?: boolean) => {
    const model = searchAll ? table.getCoreRowModel() : table.getRowModel()
    const row = model.rowsById[id]
    if (!row) {
      throw new Error(`[yable E003] Row with id "${id}" not found.`)
    }
    return row
  }

  // ---------------------------------------------------------------------------
  // Commit Coordinator (Task #10)
  // ---------------------------------------------------------------------------

  // Pending row objects are immutable snapshots; cancel restores only the active cell.
  let priorDraft: Record<string, unknown> | undefined
  function clearEditSnapshots() {
    priorDraft = undefined
    rowEditing.clearSnapshots()
  }
  function restoreDraft(
    editing: EditingState,
    rowId: string,
    columnId: string,
    snapshot?: Record<string, unknown>,
  ) {
    const pending = { ...editing.pendingValues }
    const row = { ...pending[rowId] }
    if (snapshot && Object.prototype.hasOwnProperty.call(snapshot, columnId)) {
      row[columnId] = snapshot[columnId]
    } else {
      delete row[columnId]
    }
    if (Object.keys(row).length) pending[rowId] = row
    else delete pending[rowId]
    return pending
  }

  const setCommitsSlice = (next: CommitsSlice) => {
    table.setState((old: TableState) => ({ ...old, commits: next }))
  }

  let lastDataRef: unknown = resolvedOptions.data

  const commitCoordinator = createCommitCoordinator(
    {
      getSlice: () => table.getState().commits,
      setSlice: setCommitsSlice,
      getSavedValue: (rowId: string, columnId: string) => {
        try {
          const row = table.getRow(rowId, true)
          return row.getValue(columnId)
        } catch {
          return undefined
        }
      },
      getRow: (rowId: string) => {
        try {
          return table.getRow(rowId, true).original
        } catch {
          return undefined
        }
      },
      rowExists: (rowId: string) => {
        try {
          table.getRow(rowId, true)
          return true
        } catch {
          return false
        }
      },
    },
    {
      get onCommit() {
        return table.options.onCommit as CoordinatorOptions['onCommit']
      },
      resolveColumnCommit: (columnId: string) => {
        const commit = table.getColumn(columnId)?.columnDef.commit
        // Each override owns exactly one patch, even when several cells share a column.
        return commit ? ([patch]) => commit(patch as CellPatch<TData>) : undefined
      },
      canRetry: (rowId, values) => !getEditErrors(table, { [rowId]: values })[rowId],
      get rowCommitRetryMode() {
        return table.options.rowCommitRetryMode ?? 'failed'
      },
    },
  )

  commitCoordinatorMap.set(table as Table<RowData>, commitCoordinator)

  // Wire new table methods (override the literal stubs)
  table.getCellRenderValue = (rowId: string, columnId: string) => {
    const row = table.getState().editing.pendingValues[rowId]
    if (row && Object.prototype.hasOwnProperty.call(row, columnId)) return row[columnId]
    if (
      commitCoordinator.getCellStatus(rowId, columnId) === 'idle' &&
      table.getFormula(rowId, columnId)
    ) {
      return table.getState().formulas.computedValues[formulaCellKey(rowId, columnId)]
    }
    return commitCoordinator.getRenderValue(rowId, columnId)
  }
  table.getCellStatus = (rowId: string, columnId: string) =>
    commitCoordinator.getCellStatus(rowId, columnId)

  table.getCellErrorMessage = (rowId: string, columnId: string) =>
    commitCoordinator.getRecord(rowId, columnId)?.errorMessage

  table.getCellConflictWith = (rowId: string, columnId: string) =>
    commitCoordinator.getRecord(rowId, columnId)?.conflictWith

  table.commit = async () => {
    const pendingValues = table.getState().editing.pendingValues
    if (!Object.keys(pendingValues).length || !table.isValid()) return

    // Transfer ownership before invoking user code. Settlements must never
    // clear later edits, including edits back to the same submitted value.
    table.discardAllPending()
    await submitChanges(table, pendingValues)
  }
  table.retryCommit = async (rowId: string, columnId: string) => {
    await commitCoordinator.retry(rowId, columnId)
  }

  table.dismissCommit = (rowId: string, columnId: string) => {
    commitCoordinator.dismiss(rowId, columnId)
  }

  table.dismissAllCommits = () => {
    commitCoordinator.dismissAll()
  }

  // Sweep triggers — fire on data ref change
  const originalSetOptions = table.setOptions
  table.setOptions = (updater: Updater<TableOptionsResolved<TData>>) => {
    originalSetOptions(updater)
    const data = table.options.data
    if (data !== lastDataRef) {
      lastDataRef = data
      commitCoordinator.runOrphanedGc()
      commitCoordinator.runAutoClearSweep()
      commitCoordinator.runConflictDetection()
    }
  }

  table.copyToClipboard = (options?: ClipboardOptions) =>
    prepareClipboardCut(table, options)?.text ?? ''

  table.pasteFromClipboard = (
    text: string,
    targetRowId: string,
    targetColumnId: string,
    options?: ClipboardOptions,
  ) => pasteClipboardText(table, text, targetRowId, targetColumnId, options)

  table.cutCells = (options?: ClipboardOptions) => {
    const cut = prepareClipboardCut(table, options)
    cut?.commit()
    return cut?.text ?? ''
  }

  // ---------------------------------------------------------------------------
  // Feature Engine Integrations (0.5.1)
  //
  // The methods below were declared as literal no-op stubs in the table object
  // literal so the instance satisfies the Table type. Here we override them with
  // their real engines — mirroring the commit-coordinator overrides above.
  // ---------------------------------------------------------------------------

  // Track user drafts and bulk edits only. Formula output is computed separately.
  if (resolvedOptions.enableUndoRedo) {
    const undoRedo = createUndoRedoIntegration(table, {
      undoStackSize: resolvedOptions.undoStackSize,
    })
    table.undo = undoRedo.undo
    table.redo = undoRedo.redo
    table.canUndo = undoRedo.canUndo
    table.canRedo = undoRedo.canRedo
    table.clearUndoHistory = undoRedo.clearUndoHistory
  }

  // Full-row editing — coordinates per-cell editing through the commit
  // coordinator (single dispatch per row commit).
  const rowEditing = createFullRowEditingIntegration(table)
  table.startRowEditing = rowEditing.startRowEditing
  table.commitRowEdit = rowEditing.commitRowEdit
  table.cancelRowEdit = rowEditing.cancelRowEdit
  table.isRowEditing = rowEditing.isRowEditing
  table.getEditingRows = () => Array.from(rowEditing.getEditingRows())
  table.getEditableColumnIds = rowEditing.getEditableColumns

  // Row drag / reorder. `resolvedOptions` is mutated in place by setOptions, so
  // getData reads the live data array and setData swaps it (invalidating the
  // core row-model memo). onRowReorder is forwarded off the `row:reorder` event
  // (emitted by both `moveRow` and drag-end) so every reorder path notifies the
  // consumer exactly once.
  const rowDrag = createRowDragIntegration(table, {
    getData: () => resolvedOptions.data,
    setData: (data) => table.setOptions((prev) => ({ ...prev, data })),
  })
  table.moveRow = rowDrag.moveRow
  table.events.on('row:reorder', (event) => resolvedOptions.onRowReorder?.(event))

  // Pivot row model accessor. The returned rows carry their aggregates on
  // `.original`; framework adapters can register generated pivot column defs
  // when they need to render the row model directly.
  table.getPivotRowModel = () => {
    const stateConfig = table.getState().pivot.config
    const config = stateConfig.valueFields.length > 0 ? stateConfig : resolvedOptions.pivotConfig

    return getPivotRowModel(
      table,
      resolvedOptions.data,
      // The public PivotConfig widens `aggregation` to `string`; the engine
      // narrows to known fn names and treats unknown names as no-op (null).
      (config ?? {
        rowFields: [],
        columnFields: [],
        valueFields: [],
      }) as PivotEngineConfig,
    ).rowModel
  }

  // Fill handle — detect a pattern from the source range and fill the target.
  table.fillRange = (sourceRange, targetRange) => {
    detectAndFill(
      table,
      sourceRange,
      targetRange,
      getInteractionRows<TData>(table),
      table.getVisibleLeafColumns(),
    )
  }

  // Publish one immutable result snapshot per recalculation, outside editing.
  const formulaEngine = new FormulaEngine(table)
  const publishFormulas = () => {
    const snapshot = formulaEngine.getSnapshot()
    table.setState((state: TableState) => ({
      ...state,
      formulas: { ...state.formulas, ...snapshot },
    }))
  }
  table.setFormula = (rowId, columnId, formula) => {
    formulaEngine.setFormula(rowId, columnId, formula)
    publishFormulas()
  }
  table.getFormula = (rowId, columnId) => formulaEngine.getFormula(rowId, columnId)
  table.evaluateFormulas = () => {
    formulaEngine.evaluateAll()
    publishFormulas()
  }

  return table
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createTreeNodeRow<TData extends RowData>(
  table: Table<TData>,
  node: TreeNode<TData>,
): Row<TData> {
  return createRow(table, node.key, node.data, 0, node.depth, [], undefined)
}

function createTreeNodeComparator<TData extends RowData>(
  table: Table<TData>,
  sorting: SortingState,
): (a: TreeNode<TData>, b: TreeNode<TData>) => number {
  const rows = new Map<string, Row<TData>>()
  const getRow = (node: TreeNode<TData>) => {
    let row = rows.get(node.key)
    if (!row) {
      row = createTreeNodeRow(table, node)
      rows.set(node.key, row)
    }
    return row
  }

  const compare = createRowComparator(table, sorting)
  return (a, b) => compare(getRow(a), getRow(b))
}

function createRowComparator<TData extends RowData>(table: Table<TData>, sorting: SortingState) {
  const comparisons = sorting.flatMap(({ id, desc }) => {
    const column = table.getColumn(id)
    if (!column?.getCanSort()) return []
    const fn = column.getSortingFn()
    const compareValues = getValueComparator(fn)
    const { invertSorting, sortUndefined } = column.columnDef
    const direction = desc !== Boolean(invertSorting) ? -1 : 1
    const keys = new Map<Row<TData>, unknown>()
    const key = (row: Row<TData>) => {
      if (!keys.has(row)) keys.set(row, row.getValue(id))
      return keys.get(row)
    }
    return [
      (a: Row<TData>, b: Row<TData>): number => {
        try {
          if (sortUndefined) {
            const missingA = key(a) === undefined
            const missingB = key(b) === undefined
            if (missingA && missingB) return 0
            if (missingA !== missingB) {
              const side = missingA ? 1 : -1
              if (sortUndefined === 'first') return -side
              if (sortUndefined === 'last') return side
              return side * sortUndefined * direction
            }
          }
          return direction * (compareValues ? compareValues(key(a), key(b)) : fn(a, b, id))
        } catch (err) {
          console.error(`[yable E011] sortingFn threw for column "${id}":`, err)
          return 0
        }
      },
    ]
  })
  return (a: Row<TData>, b: Row<TData>) => {
    for (const compare of comparisons) {
      const result = compare(a, b)
      if (result) return result
    }
    return 0
  }
}
