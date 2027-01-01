import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { createTable } from '@zvndev/yable-core'
import { getTableCommands } from '../commands'
import { ContextMenu } from '../components/ContextMenu'

function grid() {
  return createTable({
    data: [{ name: 'A' }],
    columns: [{ accessorKey: 'name', editable: true }],
    locale: {
      contextMenuExport: 'Descargar',
      contextMenuSort: 'Ordenar',
      sortAscending: 'Ascendente',
    },
  })
}
afterEach(() => vi.unstubAllGlobals())

it('uses localized commands, drops unsupported clipboard actions and rechecks revocation', () => {
  const table = grid()
  table.setFocusedCell({ rowIndex: 0, columnIndex: 0 })
  vi.stubGlobal('navigator', {})
  const commands = getTableCommands(table, 'name')
  expect(commands.filter((c) => !c.separator).map((c) => c.label)).toEqual(['Ordenar', 'Descargar'])
  const actions = commands.flatMap((c) => c.children ?? [c])
  const exportData = vi.spyOn(table, 'exportData')
  table.setOptions((prev) => ({ ...prev, enableSorting: false, enableExport: false }))
  actions.find((c) => c.id === 'sort-asc')?.action?.()
  actions.find((c) => c.id === 'export-csv')?.action?.()
  expect(table.getState().sorting).toEqual([])
  expect(exportData).not.toHaveBeenCalled()
  expect(getTableCommands(table, 'name')).toEqual([])
})

it('navigates inside a submenu, restores focus on Escape and executes once', () => {
  const table = grid()
  const onClose = vi.fn()
  const { getByText } = render(
    <ContextMenu table={table} x={0} y={0} onClose={onClose} targetColumnId="name" />,
  )
  const sort = getByText('Ordenar').closest('[role=menuitem]')!
  expect(document.activeElement).toBe(sort)
  fireEvent.keyDown(sort, { key: 'Enter' })
  const asc = getByText('Ascendente').closest('[role=menuitem]')!
  expect(document.activeElement).toBe(asc)
  fireEvent.keyDown(asc, { key: 'ArrowUp' })
  expect(document.activeElement?.textContent).toBe('Clear Sort')
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(document.activeElement).toBe(sort)
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.queryByText('Ascendente')).toBeNull()
  fireEvent.keyDown(sort, { key: ' ' })
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
  expect(table.getState().sorting).toEqual([{ id: 'name', desc: false }])
  expect(onClose).toHaveBeenCalledTimes(1)
})
