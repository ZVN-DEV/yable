import type { ReactNode } from 'react'
import type { RowData, Table } from '@zvndev/yable-core'
import type { ContextMenuItemDef } from './ContextMenuItem'
import { getTableCommands } from '../commands'
import { GlobalFilter } from './GlobalFilter'

export type ToolbarCommand =
  | 'copy'
  | 'cut'
  | 'paste'
  | 'sort-asc'
  | 'sort-desc'
  | 'sort-clear'
  | 'export-csv'
  | 'export-json'
  | 'clear-filters'
  | 'undo'
  | 'redo'
  | Pick<ContextMenuItemDef, 'id' | 'label' | 'icon' | 'disabled' | 'action' | 'shortcut'>

export interface TableToolbarProps<TData extends RowData> {
  table: Table<TData>
  /** Controls appear in this order. Downloads and clipboard actions are opt-in. */
  commands?: readonly ToolbarCommand[]
  /** Target for sort commands. Defaults to the active column. */
  targetColumnId?: string
  search?: boolean
  searchPlaceholder?: string
  debounce?: number
  label?: string
  className?: string
  start?: ReactNode
  children?: ReactNode
  end?: ReactNode
}

/** A normal tab sequence lets a host mix native search, selects and custom controls. */
export function TableToolbar<TData extends RowData>({
  table,
  commands = [],
  targetColumnId,
  search = true,
  searchPlaceholder,
  debounce,
  label,
  className,
  start,
  children,
  end,
}: TableToolbarProps<TData>) {
  const options = table.options
  const available = new Map<string, ContextMenuItemDef>()
  if (commands.length) {
    for (const group of getTableCommands(table, targetColumnId)) {
      if (group.separator) continue
      for (const command of group.children ?? [group]) available.set(command.id, command)
    }
    if (options.enableFilters !== false) {
      const { globalFilter, columnFilters } = table.getState()
      available.set('clear-filters', {
        id: 'clear-filters',
        label: table.getLocaleString('clearAllFilters'),
        disabled: !globalFilter && !columnFilters.length,
        action: () => {
          if (globalFilter) table.resetGlobalFilter(true)
          if (columnFilters.length) table.resetColumnFilters(true)
        },
      })
    }
    if (options.enableUndoRedo) {
      available.set('undo', {
        id: 'undo',
        label: options.locale?.undo ?? 'Undo',
        action: () => table.undo(),
        disabled: !table.canUndo(),
      })
      available.set('redo', {
        id: 'redo',
        label: options.locale?.redo ?? 'Redo',
        action: () => table.redo(),
        disabled: !table.canRedo(),
      })
    }
  }

  return (
    <div
      role="group"
      aria-label={label ?? options.locale?.toolbar ?? 'Table controls'}
      className={['yable-toolbar', className].filter(Boolean).join(' ')}
    >
      {start}
      {search && options.enableFilters !== false && options.enableGlobalFilter !== false && (
        <GlobalFilter table={table} placeholder={searchPlaceholder} debounce={debounce} />
      )}
      {commands.map((command) => {
        const item = typeof command === 'string' ? available.get(command) : command
        if (!item) return null
        return (
          <button
            key={item.id}
            type="button"
            className="yable-pagination-btn"
            title={item.shortcut}
            disabled={item.disabled || !item.action}
            onClick={() => item.action?.()}
          >
            {item.icon}
            {item.label}
          </button>
        )
      })}
      {children}
      {end != null && <div className="yable-toolbar-end">{end}</div>}
    </div>
  )
}
