import type { RowData, Table } from '@zvndev/yable-core'
import type { ContextMenuItemDef } from './components/ContextMenuItem'
import {
  canCellEnterEditMode,
  getClipboardTarget,
  prepareClipboardCut,
  prepareClipboardPaste,
} from '@zvndev/yable-core'

/** Available commands, grouped for a context menu. Toolbars can flatten the groups by ID. */
export function getTableCommands<TData extends RowData>(
  table: Table<TData>,
  targetColumnId?: string,
): ContextMenuItemDef[] {
  const label = (key: string, fallback?: string) => {
    const value = table.getLocaleString(key)
    return value === key && fallback ? fallback : value
  }
  const sortLabel = (key: string, english: string) => {
    const value = label(key)
    return !table.options.locale?.[key] && value.toLowerCase() === english.toLowerCase()
      ? english
      : value
  }
  const download = (format: 'csv' | 'json') => {
    if (
      table.options.enableExport === false ||
      typeof document === 'undefined' ||
      !URL.createObjectURL
    )
      return
    const text = table.exportData({ format, allRows: true })
    const url = URL.createObjectURL(
      new Blob([text], { type: format === 'csv' ? 'text/csv' : 'application/json' }),
    )
    try {
      const link = document.createElement('a')
      link.href = url
      link.download = 'table-export.' + format
      link.click()
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  // Resolve the column the sort actions should target. Prefer the column the
  // user right-clicked; otherwise fall back to the currently focused cell.
  const resolveSortColumn = () => {
    if (targetColumnId) {
      return table.getColumn(targetColumnId)
    }
    const focused = table.getFocusedCell()
    if (focused) {
      return table.getVisibleLeafColumns()[focused.columnIndex]
    }
    return undefined
  }

  const canSort = () => table.options.enableSorting !== false && resolveSortColumn()?.getCanSort()
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
  const target = clipboard && getClipboardTarget(table)
  const editable = target?.selectedRows.some((row) =>
    target.selectedColumns.some((column) => {
      try {
        return canCellEnterEditMode(table, row, column)
      } catch {
        return false
      }
    }),
  )
  // Build default menu items
  const defaultItems: ContextMenuItemDef[] = [
    {
      id: 'copy',
      label: label('contextMenuCopy'),
      shortcut: '\u2318C',
      action: async () => {
        try {
          const text = table.copyToClipboard()
          if (text) await clipboard?.writeText(text)
        } catch {
          // Clipboard access can be unavailable in some browsers or test environments.
        }
      },
    },
    {
      id: 'cut',
      label: label('contextMenuCut'),
      shortcut: '\u2318X',
      action: async () => {
        try {
          if (!clipboard?.writeText || table.options.enableCellEditing === false) return
          const cut = prepareClipboardCut(table)
          if (!cut?.text) return
          await clipboard.writeText(cut.text)
          cut.commit()
        } catch {
          // Clipboard access can be unavailable in some browsers or test environments.
        }
      },
    },
    {
      id: 'paste',
      label: label('contextMenuPaste'),
      shortcut: '\u2318V',
      action: async () => {
        try {
          const paste = prepareClipboardPaste(table)
          if (paste && clipboard?.readText) paste(await clipboard.readText())
        } catch {
          // Permission denied: leave the current draft untouched.
        }
      },
    },
    { id: 'sep1', label: '', separator: true },
    {
      id: 'sort',
      label: label('contextMenuSort', 'Sort'),
      children: [
        {
          id: 'sort-asc',
          label: sortLabel('sortAscending', 'Sort Ascending'),
          action: () => {
            if (canSort()) resolveSortColumn()?.toggleSorting(false)
          },
        },
        {
          id: 'sort-desc',
          label: sortLabel('sortDescending', 'Sort Descending'),
          action: () => {
            if (canSort()) resolveSortColumn()?.toggleSorting(true)
          },
        },
        {
          id: 'sort-clear',
          label: sortLabel('sortClear', 'Clear Sort'),
          action: () => {
            if (canSort()) table.resetSorting(true)
          },
        },
      ],
    },
    { id: 'sep2', label: '', separator: true },
    {
      id: 'export',
      label: label('contextMenuExport'),
      children: [
        {
          id: 'export-csv',
          label: label('contextMenuExportCsv'),
          action: () => download('csv'),
        },
        {
          id: 'export-json',
          label: label('contextMenuExportJson'),
          action: () => download('json'),
        },
      ],
    },
  ]

  const available = defaultItems.filter((item) => {
    switch (item.id) {
      case 'copy':
        return target && clipboard?.writeText
      case 'cut':
        return editable && clipboard?.writeText
      case 'paste':
        return editable && clipboard?.readText
      case 'sort':
        return canSort()
      case 'export':
        return table.options.enableExport !== false
      default:
        return true
    }
  })
  const defaults: ContextMenuItemDef[] = []
  for (const item of available) {
    if (item.separator && (!defaults.length || defaults[defaults.length - 1]?.separator)) continue
    defaults.push(item)
  }
  if (defaults[defaults.length - 1]?.separator) defaults.pop()
  return defaults
}
