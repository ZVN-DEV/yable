// @zvndev/yable-react — Context Menu Component
// Right-click commands shared with toolbar and host-provided actions.

import React, { useRef, useEffect, useCallback } from 'react'
import type { RowData, Table } from '@zvndev/yable-core'
import { getTableCommands } from '../commands'
import { ContextMenuItem, type ContextMenuItemDef } from './ContextMenuItem'

export type { ContextMenuItemDef }

interface ContextMenuProps<TData extends RowData> {
  x: number
  y: number
  onClose: () => void
  table: Table<TData>
  /** Column the menu was opened on (right-clicked header/cell). */
  targetColumnId?: string
  customItems?: ContextMenuItemDef[] | ((defaults: ContextMenuItemDef[]) => ContextMenuItemDef[])
}

export function ContextMenu<TData extends RowData>({
  x,
  y,
  onClose,
  table,
  targetColumnId,
  customItems,
}: ContextMenuProps<TData>) {
  const menuRef = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLElement | null>(null)

  // Position adjustment to keep menu within viewport
  useEffect(() => {
    if (!menuRef.current) return
    const rect = menuRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight

    if (rect.right > vw - 8) {
      menuRef.current.style.left = `${x - rect.width}px`
    }
    if (rect.bottom > vh - 8) {
      menuRef.current.style.top = `${y - rect.height}px`
    }
  }, [x, y])

  // Focus first item for keyboard nav
  useEffect(() => {
    trigger.current ??= document.activeElement as HTMLElement | null
    const firstItem = menuRef.current?.querySelector<HTMLElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    )
    firstItem?.focus()
  }, [])

  const close = useCallback(() => {
    if (menuRef.current?.contains(document.activeElement)) trigger.current?.focus()
    onClose()
  }, [onClose])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const items = (e.target as HTMLElement)
          .closest('[role="menu"]')
          ?.querySelectorAll<HTMLElement>(':scope > [role="menuitem"]:not([aria-disabled="true"])')
        if (!items || items.length === 0) return

        const currentIndex = Array.from(items).findIndex((el) => el === document.activeElement)

        let nextIndex: number
        if (e.key === 'ArrowDown') {
          nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0
        } else {
          nextIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1
        }
        items[nextIndex]?.focus()
      }
    },
    [close],
  )

  const defaults = getTableCommands(table, targetColumnId)
  const items =
    typeof customItems === 'function'
      ? customItems(defaults)
      : customItems?.length
        ? [
            ...defaults,
            ...(defaults.length ? [{ id: 'sep-custom', label: '', separator: true }] : []),
            ...customItems,
          ]
        : defaults
  if (!items.length) return null

  return (
    <>
      {/* Invisible backdrop to capture outside clicks and close the menu */}
      <div
        className="yable-ctx-backdrop"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault()
          onClose()
        }}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9998,
        }}
        aria-hidden="true"
      />
      <div
        ref={menuRef}
        className="yable-ctx-menu yable-ctx-menu--animated"
        role="menu"
        aria-label={table.options.locale?.contextMenuLabel ?? 'Context menu'}
        style={{
          position: 'fixed',
          left: x,
          top: y,
          zIndex: 9999,
        }}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        {items.map((item) => (
          <ContextMenuItem key={item.id} item={item} onClose={close} />
        ))}
      </div>
    </>
  )
}
