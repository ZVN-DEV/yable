'use client'

import { Table, createColumnHelper, useTable } from '@zvndev/yable-react'

const data = Array.from({ length: 200 }, (_, i) => ({ name: `Item ${i + 1}` }))
const col = createColumnHelper<(typeof data)[number]>()
const wideColumns = Array.from({ length: 25 }, (_, i) =>
  col.accessor((row) => `${row.name}:${i + 1}`, {
    id: `c${i}`,
    header: `C${i + 1}`,
    size: 100,
  }),
)
const cardColumns = [
  col.accessor('name', {
    header: 'Name',
    size: 200,
    footer: 'Items',
    meta: { filterVariant: 'text' },
  }),
  col.display({
    id: 'action',
    header: 'Action',
    size: 160,
    cell: ({ row }) => <button type="button">Open {row.original.name}</button>,
  }),
]

export default function GridWindowFixture() {
  const wide = useTable({
    data,
    columns: wideColumns,
    enableVirtualization: true,
    virtualViewportHeight: 220,
    overscan: 0,
    rowHeight: 40,
  })
  const cards = useTable({
    data,
    columns: cardColumns,
    enableVirtualization: true,
    enableColumnReorder: true,
  })
  return (
    <main style={{ maxWidth: 480, padding: 12 }}>
      <input aria-label="Before grid" />
      <Table
        table={wide}
        ariaLabel="Wide grid"
        direction="rtl"
        columnVirtualization
        columnVirtualizationOverscan={0}
      />
      <input aria-label="After grid" />
      <Table
        table={cards}
        ariaLabel="Items"
        floatingFilters
        footer
        adaptiveLayout={{ breakpoint: 420 }}
      />
    </main>
  )
}
