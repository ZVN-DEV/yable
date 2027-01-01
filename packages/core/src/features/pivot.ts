// @zvndev/yable-core — Pivot Mode Feature
// Full pivot tables with auto-generated columns.
// User selects row fields, column fields, value fields (with aggregation).
// Generates cross-tabulation: row groups -> rows, column groups -> dynamic columns.

import type { RowData, Row, Table, RowModel, ColumnDef, AggregationFn } from '../types'
import { aggregationFns } from '../aggregationFns'
import { createRow } from '../core/row'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PivotFieldConfig {
  /** The column/field id */
  field: string
  /** Optional label override for display */
  label?: string
}

export interface PivotValueConfig {
  /** The column/field id to aggregate */
  field: string
  /** Aggregation function name or custom function */
  aggregation: keyof typeof aggregationFns | AggregationFn<RowData>
  /** Optional label override */
  label?: string
}

export interface PivotConfig {
  /** Fields to use as row groups (left-side grouping) */
  rowFields: PivotFieldConfig[]
  /** Fields to use as column groups (generate dynamic columns) */
  columnFields: PivotFieldConfig[]
  /** Fields to aggregate as values in the cross-tab cells */
  valueFields: PivotValueConfig[]
  /** Whether to show row subtotals */
  showRowSubtotals?: boolean
  /** Whether to show column subtotals */
  showColumnSubtotals?: boolean
  /** Whether to show grand total row */
  showGrandTotal?: boolean
}

export interface PivotState {
  /** Whether pivot mode is active */
  enabled: boolean
  /** Pivot configuration */
  config: PivotConfig
  /** Expanded row groups (by path key) */
  expandedRowGroups: Record<string, boolean>
  /** Expanded column groups (by path key) */
  expandedColumnGroups: Record<string, boolean>
}

export interface PivotColumn {
  /** Unique column id */
  id: string
  /** Display header */
  header: string
  /** Path of column group values */
  path: string[]
  /** Which value field this column represents */
  valueField: string
  /** Aggregation function for this column */
  aggregation: keyof typeof aggregationFns | AggregationFn<RowData>
  /** Whether this is a subtotal column */
  isSubtotal?: boolean
}

export interface PivotRow {
  /** Unique row id */
  id: string
  /** Row group path */
  path: string[]
  /** Display label for the row group */
  label: string
  /** Depth in the row grouping hierarchy */
  depth: number
  /** Whether this row has children (more specific groupings) */
  hasChildren: boolean
  /** Whether this is a subtotal row */
  isSubtotal?: boolean
  /** Whether this is the grand total row */
  isGrandTotal?: boolean
  /** Aggregated values keyed by pivot column id */
  values: Record<string, unknown>
  /** Original data rows that feed into this pivot row */
  sourceRows: unknown[]
}

// ---------------------------------------------------------------------------
// PivotEngine
// ---------------------------------------------------------------------------

// Keep existing public IDs where unambiguous, reserving those IDs before
// disambiguating collisions (including labels containing our separators).
function assignUniqueIds(items: { id: string }[], keys: string[]) {
  const reserved = new Set<string>()
  const duplicates = new Set<string>()
  for (const { id } of items) {
    if (reserved.has(id)) duplicates.add(id)
    reserved.add(id)
  }
  items.forEach((item, i) => {
    if (!duplicates.has(item.id)) return
    let id = `${item.id}:${keys[i]}`
    while (reserved.has(id)) id += ':'
    reserved.add(id)
    item.id = id
  })
}

function dimension(value: unknown) {
  return [value === null ? 'null' : typeof value, String(value ?? '')] as const
}

export class PivotEngine<TData extends RowData> {
  constructor(
    private data: TData[],
    private config: PivotConfig,
    private getValueFn: (row: TData, field: string, index: number) => unknown,
    private sourceRows?: Row<TData>[],
  ) {}

  generateColumns(): PivotColumn[] {
    return this.buildColumns().columns
  }

  private buildColumns() {
    const { columnFields, valueFields } = this.config
    const paths = new Map<string, string[]>()
    // Intern paths to use their identity as a bucket key, even when two
    // different typed paths happen to have the same display labels.
    const rowPaths = columnFields.length
      ? this.data.map((item, i) => {
          const parts = columnFields.map((cf) => dimension(this.getValueFn(item, cf.field, i)))
          const key = JSON.stringify(parts)
          if (!paths.has(key))
            paths.set(
              key,
              parts.map((part) => part[1]),
            )
          return paths.get(key)!
        })
      : []

    const columns: PivotColumn[] = []
    const keys: string[] = []
    const add = (key: string, path: string[], subtotal = false) => {
      valueFields.forEach((vf, index) => {
        const agg = typeof vf.aggregation === 'string' ? vf.aggregation : 'custom'
        const label = vf.label ?? vf.field
        const pathLabel = path.join(' / ')
        const prefix = subtotal ? 'subtotal' : path.length ? path.join('_') : 'val'
        columns.push({
          id: `pivot_${prefix}_${vf.field}`,
          header: subtotal
            ? `Total - ${label}`
            : !path.length
              ? (vf.label ?? `${vf.field} (${agg})`)
              : valueFields.length > 1
                ? `${pathLabel} - ${label} (${agg})`
                : pathLabel,
          path,
          valueField: vf.field,
          aggregation: vf.aggregation,
          ...(subtotal && { isSubtotal: true }),
        })
        keys.push(JSON.stringify([key, vf.field, agg, index]))
      })
    }
    if (!columnFields.length) add('all', [])
    for (const [key, path] of [...paths].sort(([, a], [, b]) => {
      for (let i = 0; i < a.length; i++) {
        const cmp = a[i]!.localeCompare(b[i]!)
        if (cmp) return cmp
      }
      return 0
    }))
      add(key, path)
    if (this.config.showColumnSubtotals && columnFields.length > 1) add('subtotal', [], true)
    assignUniqueIds(columns, keys)
    return { columns, rowPaths }
  }

  generateRows(): PivotRow[] {
    return this.generateModel().rows
  }

  generateModel() {
    const { columns, rowPaths } = this.buildColumns()
    const { rowFields } = this.config
    const rows: PivotRow[] = []
    const keys: string[] = []
    const inputs = this.data.map(
      (item, index) => this.sourceRows?.[index] ?? this.adaptRow(item, index),
    )
    const indices = this.data.map((_, index) => index)
    const aggregate = (group: number[]) => {
      const buckets = new Map<string[], Row<TData>[]>()
      const all = group.map((index) => {
        const row = inputs[index]!
        const path = rowPaths[index]
        if (path) {
          if (!buckets.has(path)) buckets.set(path, [])
          buckets.get(path)!.push(row)
        }
        return row
      })
      const values: Record<string, unknown> = {}
      for (const col of columns) {
        const matching = col.path.length ? buckets.get(col.path) : all
        const fn =
          typeof col.aggregation === 'function'
            ? (col.aggregation as unknown as AggregationFn<TData>)
            : Object.prototype.hasOwnProperty.call(aggregationFns, col.aggregation)
              ? aggregationFns[col.aggregation]
              : undefined
        try {
          values[col.id] = matching?.length && fn ? fn(col.valueField, matching, matching) : null
        } catch (error) {
          console.error('[yable] Pivot aggregation failed for', col.id, error)
          values[col.id] = null
        }
      }
      return values
    }

    const visit = (indices: number[], parent: string[], parentKeys: string[]) => {
      const depth = parent.length
      const field = rowFields[depth]!.field
      const groups = new Map<string, { label: string; indices: number[] }>()
      for (const i of indices) {
        const part = dimension(this.getValueFn(this.data[i]!, field, i))
        const key = JSON.stringify(part)
        if (!groups.has(key)) groups.set(key, { label: part[1], indices: [] })
        groups.get(key)!.indices.push(i)
      }
      for (const [key, group] of [...groups].sort(([, a], [, b]) =>
        a.label < b.label ? -1 : a.label > b.label ? 1 : 0,
      )) {
        const path = [...parent, group.label]
        const typedPath = [...parentKeys, key]
        const hasChildren = depth + 1 < rowFields.length
        const values = aggregate(group.indices)
        const sourceRows = group.indices.map((i) => this.data[i]!)
        rows.push({
          id: `pivot_row_${path.join('_')}`,
          path,
          label: group.label,
          depth,
          hasChildren,
          values,
          sourceRows,
        })
        keys.push(JSON.stringify(typedPath))
        if (!hasChildren) continue
        visit(group.indices, path, typedPath)
        if (this.config.showRowSubtotals) {
          rows.push({
            id: `pivot_subtotal_${path.join('_')}`,
            path: [...path, '__subtotal__'],
            label: `${group.label} Total`,
            depth,
            hasChildren: false,
            isSubtotal: true,
            values: { ...values },
            sourceRows,
          })
          keys.push(JSON.stringify(typedPath))
        }
      }
    }

    if (rowFields.length) visit(indices, [], [])
    if (!rowFields.length || this.config.showGrandTotal) {
      const grand = rowFields.length > 0
      rows.push({
        id: grand ? 'pivot_grand_total' : 'pivot_all',
        path: grand ? ['__grand_total__'] : [],
        label: grand ? 'Grand Total' : 'All',
        depth: 0,
        hasChildren: false,
        ...(grand && { isGrandTotal: true }),
        values: aggregate(indices),
        sourceRows: this.data,
      })
    }
    assignUniqueIds(rows, keys)
    return { columns, rows }
  }

  // Standalone engines have no table; adapt each input once, preserving
  // its source index and original for built-in and custom aggregations.
  private adaptRow(item: TData, i: number): Row<TData> {
    return {
      id: String(i),
      index: i,
      original: item,
      depth: 0,
      subRows: [],
      getValue: (colId: string) => this.getValueFn(item, colId, i),
      renderValue: (colId: string) => this.getValueFn(item, colId, i),
      getAllCells: () => [],
      getVisibleCells: () => [],
      getLeftVisibleCells: () => [],
      getRightVisibleCells: () => [],
      getCenterVisibleCells: () => [],
      getIsSelected: () => false,
      getIsSomeSelected: () => false,
      getIsAllSubRowsSelected: () => false,
      getCanSelect: () => false,
      getCanMultiSelect: () => false,
      getCanSelectSubRows: () => false,
      toggleSelected: () => {},
      getToggleSelectedHandler: () => () => {},
      getIsExpanded: () => false,
      getCanExpand: () => false,
      getIsGrouped: () => false,
      toggleExpanded: () => {},
      getToggleExpandedHandler: () => () => {},
      getIsPinned: () => false as const,
      getCanPin: () => false,
      pin: () => {},
      getGroupingValue: (colId: string) => this.getValueFn(item, colId, i),
      getLeafRows: () => [],
    } as unknown as Row<TData>
  }
}

// ---------------------------------------------------------------------------
// getPivotRowModel — integrates with table pipeline
// ---------------------------------------------------------------------------

/**
 * Generate a RowModel from pivot configuration.
 * Replaces the normal pipeline when pivot mode is active.
 */
export function getPivotRowModel<TData extends RowData>(
  table: Table<TData>,
  data: TData[],
  config: PivotConfig,
): {
  rowModel: RowModel<TData>
  columns: PivotColumn[]
} {
  const coreRows = table.getCoreRowModel().rows
  const directFields = new Set(
    config.valueFields.map((v) => v.field).filter((field) => !table.getColumn(field)?.accessorFn),
  )
  const sourceRows = data.map((item, i) => {
    const row =
      coreRows[i]?.original === item
        ? coreRows[i]!
        : createRow(table, table.options.getRowId?.(item, i) ?? String(i), item, i, 0)
    // A measure can refer to a data property without a registered column.
    if (!directFields.size) return row
    return {
      ...row,
      getValue: <TValue = unknown>(field: string): TValue =>
        directFields.has(field) ? item[field] : row.getValue<TValue>(field),
    }
  })
  const getValueFn = (item: TData, field: string, index: number): unknown =>
    table.getColumn(field)?.accessorFn ? sourceRows[index]!.getValue(field) : item[field]
  const engine = new PivotEngine(data, config, getValueFn, sourceRows)
  const { columns: pivotColumns, rows: pivotRows } = engine.generateModel()

  // Convert PivotRows to Row<TData>
  const rows: Row<TData>[] = pivotRows.map((pr, index) => {
    const pivotData = {
      ...pr.values,
      _pivotLabel: pr.label,
      _pivotPath: pr.path,
      _pivotDepth: pr.depth,
      _pivotIsSubtotal: pr.isSubtotal,
      _pivotIsGrandTotal: pr.isGrandTotal,
      _pivotHasChildren: pr.hasChildren,
    } as unknown as TData

    const row = createRow(table, pr.id, pivotData, index, pr.depth)
    ;(row as Row<TData> & { _pivotRow?: PivotRow })._pivotRow = pr
    return row
  })

  const flatRows = rows
  const rowsById: Record<string, Row<TData>> = {}
  for (const row of flatRows) {
    rowsById[row.id] = row
  }

  return {
    rowModel: { rows, flatRows, rowsById },
    columns: pivotColumns,
  }
}

// ---------------------------------------------------------------------------
// generatePivotColumnDefs — Convert PivotColumns to ColumnDefs
// ---------------------------------------------------------------------------

/**
 * Generate ColumnDef array from PivotColumns for rendering.
 * Includes a row label column plus all generated value columns.
 */
export function generatePivotColumnDefs<TData extends RowData>(
  config: PivotConfig,
  pivotColumns: PivotColumn[],
): ColumnDef<TData, unknown>[] {
  const columnDefs: ColumnDef<TData, unknown>[] = []

  // Row label column (shows the row group value)
  if (config.rowFields.length > 0) {
    columnDefs.push({
      id: '_pivotLabel',
      header: config.rowFields.map((f) => f.label ?? f.field).join(' / '),
      accessorFn: (row: TData) => (row as Record<string, unknown>)._pivotLabel ?? '',
    } as ColumnDef<TData, unknown>)
  }

  // Value columns
  for (const pc of pivotColumns) {
    columnDefs.push({
      id: pc.id,
      header: pc.header,
      accessorFn: (row: TData) => (row as Record<string, unknown>)[pc.id] ?? null,
    } as ColumnDef<TData, unknown>)
  }

  return columnDefs
}

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

export function getInitialPivotState(): PivotState {
  return {
    enabled: false,
    config: {
      rowFields: [],
      columnFields: [],
      valueFields: [],
    },
    expandedRowGroups: {},
    expandedColumnGroups: {},
  }
}
