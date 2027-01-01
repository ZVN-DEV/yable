// @zvndev/yable-react — CellToggle form component

import React from 'react'
import type { RowData, CellContext } from '@zvndev/yable-core'
import { handleRowEditKey } from './rowEditNavigation'

interface CellToggleProps<TData extends RowData, TValue> {
  context: CellContext<TData, TValue>
  className?: string
}

export function CellToggle<TData extends RowData, TValue>({
  context,
  className,
}: CellToggleProps<TData, TValue>) {
  const { table, row, column } = context

  const currentValue = table.getCellRenderValue(row.id, column.id)

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    table.setPendingValue(row.id, column.id, e.target.checked)
  }

  return (
    <input
      type="checkbox"
      role="switch"
      className={`yable-toggle ${className ?? ''}`}
      checked={Boolean(currentValue)}
      onChange={handleChange}
      onKeyDown={(e) => {
        handleRowEditKey(e, table, row.id, column.id)
      }}
      aria-checked={Boolean(currentValue)}
    />
  )
}
