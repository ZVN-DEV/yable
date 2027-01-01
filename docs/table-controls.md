# Give people control over a table

Use these React controls with the same table instance you pass to `<Table>`. The examples use the workspace packages. For an existing app, install matching versions of core, React and themes.

## Choose commands

`TableToolbar` shows search by default. Add commands in display order or supply custom buttons. Use `start`, `children` and `end` for your own controls. Set `search={false}` if another control owns the global filter.

```tsx
import { Table, TableToolbar, useTable } from '@zvndev/yable-react'

function Orders() {
  const table = useTable({
    columns: [{ accessorKey: 'id' }, { accessorKey: 'customer' }],
    data: [{ id: '4813', customer: 'Quarry Press' }],
    getRowId: (order) => order.id,
  })
  return (
    <>
      <TableToolbar
        table={table}
        searchPlaceholder="Order or customer"
        commands={['clear-filters', 'export-csv']}
      />
      <Table table={table} contextMenuItems={(items) => items.filter((i) => i.id !== 'export')} />
    </>
  )
}
```

The toolbar and context menu use `getTableCommands(table, targetColumnId?)`. Sort commands target that column or the focused column. An array of custom menu items appends to the defaults. A callback can replace, remove or reorder items. Set `contextMenuItems={false}` to disable the menu.

Removing a button does not turn off keyboard actions. Use the table options to disable capabilities, such as `enableClipboard: false`, `enableExport: false` and `enableCellEditing: false`. Authorize changes and downloads on the server.

## Combine filters

Use a controlled expression for questions like “Which invoices are overdue or disputed, and assigned to me?” Each group combines its children with `and` or `or`. This example uses the expression instead of free-text search.

```tsx
const [filter, setFilter] = useState<FilterGroup>({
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
})
const table = useTable({
  data,
  columns,
  state: { globalFilter: serializeFilterExpression(filter) },
  globalFilterFn: createExpressionFilter(filter),
})
```

Import `FilterGroup` as a type, and the other grid APIs from `@zvndev/yable-react`. Pass only fields the viewer can filter to the builder:

```tsx
<FilterBuilder
  value={filter}
  onChange={setFilter}
  columns={[
    { id: 'owner', label: 'Owner' },
    { id: 'due', label: 'Due date', type: 'date' },
    { id: 'status', label: 'Status' },
  ]}
/>
```

Dates compare UTC calendar days. Null checks distinguish missing values from empty strings. Numeric comparisons reject blanks. `parseFilterExpression(json, allowedColumnIds)` validates the version and removes unavailable columns. Catch parse errors before applying stored filters. If you control the expression, restore it with `setFilter` as well as the table layout.

## Save a layout

`useSavedViews` saves personal views in the browser. A view includes column order, visibility, widths, pins, sorting and grouping. It excludes rows, drafts, selection and filters by default.

```tsx
const views = useSavedViews({
  table,
  key: JSON.stringify(['invoices', accountId, userId]),
  dataSourceId: ledgerId,
  version: 1,
})
```

Call `saveView(name)`, `applyView(name)` or `deleteView(name)` from a button. Each returns a boolean. Saving the same name replaces the existing layout. Restore drops unknown column IDs. Supply `migrate` to read older versions and save again to persist the upgrade.

Enable `includeFilters` only for non-sensitive, JSON-compatible data. If you want one automatically restored layout, use `useTablePersistence` instead. Always isolate its storage key by account and user.

## Load server groups

Use `useServerTable` for flat data. Use `useServerGroups` to fetch children, subtotals and cursors per branch. The [invoice template](../examples/react-demo/src/app/gallery/invoices/page.tsx) simulates the server with local records.

```tsx
const groups = useServerGroups<Invoice>({
  query: {
    sourceKey: ledgerId,
    groupBy: ['customer', 'vendor'],
    measures: [{ columnId: 'variance', aggregate: 'sum' }],
    columnFilters,
  },
  fetchData,
})
const table = useTable({
  data: groups.rows,
  columns,
  getRowId: (line) => line.rowId,
  manualGrouping: true,
  manualFiltering: true,
  manualSorting: true,
  manualPagination: true,
})
```

The hook loads the root automatically. In the cell renderer, call `groups.toggle(line.path)` on a group. Read `groups.branch(line.path)` for loading, error, totals and cursor state. Call `loadMore(path)` to append or `refresh(path)` to replace a branch. Each response identifies its totals as `query`, `group` or `page`. An optional `summary` on a group item shows totals before expansion.

Pass the supplied `signal` to your fetcher. Keep the query JSON-serializable and change `sourceKey` whenever the data source or authorization scope changes.

## Choose which records to export

`table.exportData({ format: 'csv', scope: 'selected' })` exports selected records from every loaded page. The same scopes work with JSON and the standalone export helpers.

| Scope            | Records                                                     |
| ---------------- | ----------------------------------------------------------- |
| `page` (default) | Current row model, including visible group headers          |
| `filtered`       | Matching sorted records before grouping and pagination      |
| `selected`       | Selected loaded records, including those hidden by a filter |
| `loaded`         | All records in the core row model, without filtering        |

The legacy `allRows: true` flag exports the pre-pagination view. An explicit `scope` takes precedence. Virtualization changes which rows mount, not the exported scope. A browser cannot export server records it hasn’t loaded. For a complete remote export, send the same query to a server endpoint.

Exports use visible columns unless you pass `columns`. Pass an explicit allowlist for restricted exports. CSV and clipboard text neutralize spreadsheet formula prefixes by default. The `raw: true` option is for trusted data only.
