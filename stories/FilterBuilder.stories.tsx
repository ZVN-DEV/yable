import { useMemo, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'
import {
  FilterBuilder,
  Table,
  TableToolbar,
  useTable,
  createExpressionFilter,
  serializeFilterExpression,
  type FilterGroup,
} from '@zvndev/yable-react'

const invoices = [
  { id: 'INV-201', owner: 'Sam', due: '2026-12-28', status: 'Open', total: 940 },
  { id: 'INV-202', owner: 'Ada', due: '2026-12-21', status: 'Open', total: 1200 },
  { id: 'INV-203', owner: 'Ada', due: '2027-01-14', status: 'Disputed', total: 590 },
  { id: 'INV-204', owner: 'Ada', due: '2027-01-22', status: 'Open', total: 870 },
]
const fields = [
  { id: 'owner', label: 'Owner' },
  { id: 'due', label: 'Due', type: 'date' },
  { id: 'status', label: 'Status' },
  { id: 'total', label: 'Total', type: 'number' },
] as const
const columns = [
  { accessorKey: 'id' as const, header: 'Invoice' },
  ...fields.map(({ id, label }) => ({ accessorKey: id, header: label })),
]
const initial: FilterGroup = {
  logic: 'and',
  children: [
    { columnId: 'owner', operator: 'equals', value: 'Ada' },
    {
      logic: 'or',
      children: [
        { columnId: 'due', operator: 'before', value: '2026-12-31' },
        { columnId: 'status', operator: 'equals', value: 'Disputed' },
      ],
    },
  ],
}

function InvoiceFilters() {
  const [filter, setFilter] = useState(initial)
  const predicate = useMemo(
    () => createExpressionFilter<(typeof invoices)[number]>(filter),
    [filter],
  )
  const table = useTable({
    data: invoices,
    columns,
    state: { globalFilter: serializeFilterExpression(filter) },
    globalFilterFn: predicate,
  })
  return (
    <>
      <FilterBuilder value={filter} onChange={setFilter} columns={fields} />
      <TableToolbar
        table={table}
        search={false}
        commands={[
          { id: 'restore', label: 'Restore example', action: () => setFilter(initial) },
          'export-csv',
        ]}
        end={
          <output>
            {table.getRowCount()} of {invoices.length} invoices
          </output>
        }
      />
      <Table
        table={table}
        adaptiveLayout={{ breakpoint: 610, primaryColumnId: 'id', maxSecondaryColumns: 4 }}
      />
    </>
  )
}
export default { title: 'Yable/Controls', component: InvoiceFilters } satisfies Meta<
  typeof InvoiceFilters
>
export const OverdueOrDisputed: StoryObj<typeof InvoiceFilters> = {}
