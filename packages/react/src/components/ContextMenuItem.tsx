// @zvndev/yable-react — Context Menu Item Component
// Renders a single menu item with optional icon, shortcut badge, submenu arrow, and hover states.

import React, { useState, useRef, useEffect } from 'react'

export interface ContextMenuItemDef {
  id: string
  label: string
  icon?: React.ReactNode
  shortcut?: string
  disabled?: boolean
  danger?: boolean
  separator?: boolean
  children?: ContextMenuItemDef[]
  action?: () => void
}

interface ContextMenuItemProps {
  item: ContextMenuItemDef
  onClose: () => void
}

export function ContextMenuItem({ item, onClose }: ContextMenuItemProps) {
  const [submenuOpen, setSubmenuOpen] = useState(false)
  const itemRef = useRef<HTMLDivElement>(null)
  const submenuRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Cleanup timer on unmount
  useEffect(() => {
    return () => clearTimeout(timerRef.current)
  }, [])

  const focusOnOpen = useRef(false)
  const focusFirst = () =>
    submenuRef.current
      ?.querySelector<HTMLElement>(':scope > [role="menuitem"]:not([aria-disabled="true"])')
      ?.focus()
  useEffect(() => {
    if (submenuOpen && focusOnOpen.current) {
      focusOnOpen.current = false
      focusFirst()
    }
  }, [submenuOpen])

  if (item.separator) {
    return <div className="yable-ctx-separator" role="separator" />
  }

  const hasChildren = item.children && item.children.length > 0

  const classes = [
    'yable-ctx-item',
    item.disabled && 'yable-ctx-item--disabled',
    item.danger && 'yable-ctx-item--danger',
    hasChildren && 'yable-ctx-item--has-submenu',
    submenuOpen && 'yable-ctx-item--submenu-open',
  ]
    .filter(Boolean)
    .join(' ')

  const handleClick = () => {
    if (item.disabled) return
    if (hasChildren) {
      clearTimeout(timerRef.current)
      if (submenuOpen) focusFirst()
      else {
        focusOnOpen.current = true
        setSubmenuOpen(true)
      }
      return
    }
    item.action?.()
    onClose()
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowRight' && hasChildren)) {
      e.preventDefault()
      e.stopPropagation()
      handleClick()
    }
  }

  const handleMouseEnter = () => {
    clearTimeout(timerRef.current)
    if (hasChildren && !item.disabled) {
      timerRef.current = setTimeout(() => setSubmenuOpen(true), 150)
    }
  }

  const handleMouseLeave = () => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setSubmenuOpen(false), 200)
  }

  return (
    <div
      ref={itemRef}
      className={classes}
      role="menuitem"
      tabIndex={item.disabled ? -1 : 0}
      aria-disabled={item.disabled}
      aria-haspopup={hasChildren ? 'menu' : undefined}
      aria-expanded={hasChildren ? submenuOpen : undefined}
      onClick={(e) => {
        e.stopPropagation()
        handleClick()
      }}
      onKeyDown={handleKeyDown}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <span className="yable-ctx-item-icon" aria-hidden="true">
        {item.icon ?? null}
      </span>
      <span className="yable-ctx-item-label">{item.label}</span>
      {item.shortcut && <kbd className="yable-ctx-item-shortcut">{item.shortcut}</kbd>}
      {hasChildren && (
        <span className="yable-ctx-item-arrow" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path
              d="M3.5 2L6.5 5L3.5 8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}

      {hasChildren && submenuOpen && (
        <div
          ref={submenuRef}
          className="yable-ctx-menu yable-ctx-submenu yable-ctx-menu--animated"
          role="menu"
          aria-label={item.label}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'Escape') return
            e.stopPropagation()
            e.preventDefault()
            clearTimeout(timerRef.current)
            setSubmenuOpen(false)
            itemRef.current?.focus()
          }}
          onMouseEnter={() => clearTimeout(timerRef.current)}
          onMouseLeave={handleMouseLeave}
        >
          {item.children!.map((child) => (
            <ContextMenuItem key={child.id} item={child} onClose={onClose} />
          ))}
        </div>
      )}
    </div>
  )
}
