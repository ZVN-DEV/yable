// @zvndev/yable-core — Row Model

import type { RowData, Row, Table, RowPinningPosition } from '../types'
import { createCell } from './cell'

/** Tree data metadata attached to rows by treeData.ts via flattenTree. */
interface TreeRowMeta {
  _treeDepth?: number
  _isLeaf?: boolean
}

export function createRow<TData extends RowData>(
  table: Table<TData>,
  id: string,
  original: TData,
  rowIndex: number,
  depth: number,
  subRows?: Row<TData>[],
  parentId?: string,
): Row<TData> {
  const allowed = (option: boolean | ((row: Row<TData>) => boolean) | undefined) => {
    if (typeof option !== 'function') return option !== false
    try {
      return option(row)
    } catch (error) {
      console.error(`[yable] Row capability check failed for "${id}":`, error)
      return false
    }
  }
  const row: Row<TData> = {
    id,
    index: rowIndex,
    original,
    depth,
    parentId,
    subRows: subRows ?? [],

    // Value access
    getValue: <TValue = unknown>(columnId: string): TValue => {
      const column = table.getColumn(columnId)
      if (!column?.accessorFn) return undefined as TValue
      // T1-09: Wrap accessorFn in try-catch
      try {
        return column.accessorFn(original, rowIndex) as TValue
      } catch (err) {
        console.error(`[yable E009] accessorFn threw for column "${columnId}", row "${id}":`, err)
        return undefined as TValue
      }
    },
    renderValue: <TValue = unknown>(columnId: string): TValue => {
      return row.getValue(columnId)
    },
    getAllCells: () => {
      return table.getAllLeafColumns().map((column) => createCell(table, row, column, column.id))
    },
    getVisibleCells: () => {
      return table
        .getVisibleFlatColumns()
        .map((column) => createCell(table, row, column, column.id))
    },
    getLeftVisibleCells: () => {
      return table
        .getLeftVisibleLeafColumns()
        .map((column) => createCell(table, row, column, column.id))
    },
    getRightVisibleCells: () => {
      return table
        .getRightVisibleLeafColumns()
        .map((column) => createCell(table, row, column, column.id))
    },
    getCenterVisibleCells: () => {
      return table
        .getCenterVisibleLeafColumns()
        .map((column) => createCell(table, row, column, column.id))
    },

    // Selection
    getIsSelected: () => {
      return table.getState().rowSelection?.[id] === true
    },
    getIsSomeSelected: () => {
      if (row.subRows.length === 0) return false
      const allSelected = row.subRows.every((sub) => sub.getIsSelected())
      if (allSelected) return false
      return row.subRows.some((sub) => sub.getIsSelected() || sub.getIsSomeSelected())
    },
    getIsAllSubRowsSelected: () => {
      if (row.subRows.length === 0) return false
      return row.subRows.every((sub) => sub.getIsSelected())
    },
    getCanSelect: () => allowed(table.options.enableRowSelection),
    getCanMultiSelect: () => allowed(table.options.enableMultiRowSelection),
    getCanSelectSubRows: () => allowed(table.options.enableSubRowSelection),
    toggleSelected: (value?: boolean, opts?: { selectChildren?: boolean }) => {
      if (!row.getCanSelect()) return
      const isSelected = value ?? !row.getIsSelected()
      const multi = row.getCanMultiSelect()
      table.setRowSelection((old) => {
        const next = isSelected && !multi ? {} : { ...old }
        const apply = (target: Row<TData>) => {
          if (isSelected)
            Object.defineProperty(next, target.id, {
              value: true,
              enumerable: true,
              configurable: true,
              writable: true,
            })
          else delete next[target.id]
          if (!multi || opts?.selectChildren === false || !target.getCanSelectSubRows()) return
          for (const child of target.subRows) {
            if (child.getCanSelect() && child.getCanMultiSelect()) apply(child)
          }
        }
        apply(row)
        return next
      })
    },
    getToggleSelectedHandler: () => {
      return (_e: unknown) => {
        row.toggleSelected()
      }
    },

    // Expanding
    getIsExpanded: () => {
      const expanded = table.getState().expanded
      if (expanded === true) return true
      return (expanded as Record<string, boolean>)?.[id] ?? false
    },
    getCanExpand: () => {
      return (
        table.options.enableExpanding !== false &&
        (table.options.getRowCanExpand
          ? allowed(table.options.getRowCanExpand)
          : row.subRows.length > 0)
      )
    },
    getIsGrouped: () => {
      return !!row.groupingColumnId
    },
    toggleExpanded: (expanded?: boolean) => {
      if (table.options.enableExpanding === false) return
      const isExpanded = expanded ?? !row.getIsExpanded()
      table.setExpanded((old) => {
        if (old === true && isExpanded) return old
        const prev =
          old === true
            ? Object.fromEntries(
                table
                  .getPreExpandedRowModel()
                  .flatRows.filter((r) => r.getCanExpand())
                  .map((r) => [r.id, true]),
              )
            : { ...old }
        if (isExpanded) {
          prev[id] = true
        } else {
          delete prev[id]
        }
        return prev
      })
    },
    getToggleExpandedHandler: () => {
      return (_e: unknown) => {
        row.toggleExpanded()
      }
    },

    // Pinning
    getIsPinned: () => {
      const pinning = table.getState().rowPinning
      if (pinning?.top?.includes(id)) return 'top'
      if (pinning?.bottom?.includes(id)) return 'bottom'
      return false
    },
    getCanPin: () => {
      return allowed(table.options.enableRowPinning)
    },
    pin: (
      position: RowPinningPosition,
      _includeLeafRows?: boolean,
      _includeParentRows?: boolean,
    ) => {
      table.setRowPinning((old) => {
        const top = (old.top ?? []).filter((r) => r !== id)
        const bottom = (old.bottom ?? []).filter((r) => r !== id)

        if (position === 'top') top.push(id)
        if (position === 'bottom') bottom.push(id)

        return { top, bottom }
      })
    },

    // Grouping
    groupingColumnId: undefined,
    groupingValue: undefined,
    getGroupingValue: (columnId: string) => {
      return row.getValue(columnId)
    },
    getLeafRows: () => {
      const leaves: Row<TData>[] = []
      const collect = (rows: Row<TData>[]) => {
        for (const r of rows) {
          if (r.subRows.length === 0) {
            leaves.push(r)
          } else {
            collect(r.subRows)
          }
        }
      }
      collect(row.subRows)
      return leaves
    },

    // Tree data extensions
    getParentRow: () => {
      if (!parentId) return undefined
      try {
        return table.getRow(parentId, true)
      } catch {
        return undefined
      }
    },
    getTreeDepth: () => {
      return (row as Row<TData> & TreeRowMeta)._treeDepth ?? depth
    },
    isLeaf: () => {
      return (row as Row<TData> & TreeRowMeta)._isLeaf ?? row.subRows.length === 0
    },
  }

  return row
}
