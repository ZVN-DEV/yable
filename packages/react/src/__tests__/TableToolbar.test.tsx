import { fireEvent, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useTable } from '../useTable'
import { TableToolbar } from '../components/TableToolbar'

const data = [{ id: 'Alpha' }, { id: 'Beta' }]
const columns = [{ accessorKey: 'id' as const }]
it('connects search and clear to the table without modifying unrelated layout', () => {
  function App() {
    const table = useTable({
      data,
      columns,
      locale: { searchAriaLabel: 'Find records', clearAllFilters: 'Start over' },
    })
    return (
      <>
        <TableToolbar table={table} debounce={0} commands={['clear-filters']} />
        <output>{table.getRowCount()}</output>
      </>
    )
  }
  const ui = render(<App />)
  fireEvent.change(ui.getByRole('searchbox', { name: 'Find records' }), {
    target: { value: 'Alpha' },
  })
  expect(ui.getByRole('status').textContent).toBe('1')
  fireEvent.click(ui.getByText('Start over'))
  expect(ui.getByRole('status').textContent).toBe('2')
})
it('allows action ordering and custom controls, omits ineligible exports and disabled search', () => {
  const custom = vi.fn()
  function App() {
    const table = useTable({ data, columns, enableExport: false, enableGlobalFilter: false })
    return (
      <TableToolbar
        table={table}
        commands={[
          'export-csv',
          { id: 'custom', label: 'Request report', action: custom },
          'export-json',
        ]}
        start="Records"
        end="All results"
      >
        <button type="button">More</button>
      </TableToolbar>
    )
  }
  const ui = render(<App />)
  expect(ui.queryByRole('searchbox')).toBeNull()
  expect(ui.getAllByRole('button').map((btn) => btn.textContent)).toEqual([
    'Request report',
    'More',
  ])
  fireEvent.click(ui.getByText('Request report'))
  expect(custom).toHaveBeenCalledTimes(1)
})
