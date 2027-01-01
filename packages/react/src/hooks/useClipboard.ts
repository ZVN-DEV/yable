// @zvndev/yable-react — useClipboard hook
// Attaches copy/cut/paste keyboard listeners to the table container.

import { useEffect } from 'react'
import { prepareClipboardCut, prepareClipboardPaste } from '@zvndev/yable-core'
import type { RowData, Table, ClipboardOptions } from '@zvndev/yable-core'

export interface UseClipboardOptions extends ClipboardOptions {
  /** Whether clipboard is enabled. Default: true */
  enabled?: boolean
  /** The container element ref to attach listeners to */
  containerRef?: React.RefObject<HTMLElement | null>
  /** Callback when data is copied */
  onCopy?: (text: string) => void
  /** Callback when data is cut */
  onCut?: (text: string) => void
  /** Callback when data is pasted */
  onPaste?: (text: string) => void
}

/**
 * React hook that attaches Ctrl+C / Ctrl+X / Ctrl+V keyboard listeners
 * to the table container for clipboard operations.
 */
export function useClipboard<TData extends RowData>(
  table: Table<TData>,
  options: UseClipboardOptions = {},
): void {
  const { enabled = true, containerRef, onCopy, onCut, onPaste, ...clipboardOptions } = options

  useEffect(() => {
    const container = containerRef?.current
    if (!enabled || !container) return

    function handle(event: ClipboardEvent) {
      if (
        !container ||
        !container.isConnected ||
        containerRef?.current !== container ||
        event.defaultPrevented ||
        !event.clipboardData ||
        table.options.enableClipboard === false
      )
        return
      const target = event.target as HTMLElement | null
      const doc = container.ownerDocument
      if (
        !target ||
        !container.contains(doc.activeElement) ||
        !container.contains(target) ||
        target.isContentEditable ||
        target.closest('input, textarea, select, button, a, [contenteditable="true"]')
      )
        return
      const selection = doc.getSelection()
      if (
        selection &&
        !selection.isCollapsed &&
        (!container.contains(selection.anchorNode) || !container.contains(selection.focusNode))
      )
        return

      if (event.type === 'paste') {
        const text = event.clipboardData.getData('text/plain')
        if (!text) return
        const paste = prepareClipboardPaste(table, clipboardOptions)
        if (!paste) return
        event.preventDefault()
        paste(text)
        onPaste?.(text)
        return
      }

      if (event.type === 'cut' && table.options.enableCellEditing === false) return
      const cut = event.type === 'cut' ? prepareClipboardCut(table, clipboardOptions) : undefined
      const text = cut?.text ?? table.copyToClipboard(clipboardOptions)
      if (!text) return
      try {
        event.clipboardData.setData('text/plain', text)
      } catch {
        return
      }
      event.preventDefault()
      if (cut) {
        cut.commit()
        onCut?.(text)
      } else {
        onCopy?.(text)
      }
    }

    container.addEventListener('copy', handle)
    container.addEventListener('cut', handle)
    container.addEventListener('paste', handle)
    return () => {
      container.removeEventListener('copy', handle)
      container.removeEventListener('cut', handle)
      container.removeEventListener('paste', handle)
    }
  }, [enabled, containerRef, table, clipboardOptions, onCopy, onCut, onPaste])
}
