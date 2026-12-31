'use client'

import s from '../commit-stories.module.css'

import { useState, useMemo } from 'react'
import { useTable, Table, createColumnHelper } from '@zvndev/yable-react'
import type { CellPatch } from '@zvndev/yable-core'

interface Item {
  id: string
  name: string
  email: string
}

const initialData: Item[] = [
  { id: '1', name: 'Alice Anderson', email: 'alice@example.com' },
  { id: '2', name: 'Bob Brown', email: 'bob@example.com' },
  { id: '3', name: 'Carol Carter', email: 'carol@example.com' },
]

const helper = createColumnHelper<Item>()
const columns = [
  helper.accessor('name', { header: 'Name', editable: true, editConfig: { type: 'text' } }),
  helper.accessor('email', { header: 'Email', editable: true, editConfig: { type: 'text' } }),
]

export default function SlowNetworkStory() {
  const [data, setData] = useState(initialData)

  const onCommit = useMemo(
    () => async (patches: CellPatch<Item>[]) => {
      await new Promise((r) => setTimeout(r, 2000))
      setData((rows) =>
        rows.map((row) => {
          const myPatches = patches.filter((p) => p.rowId === row.id)
          if (myPatches.length === 0) return row
          const next = { ...row }
          for (const p of myPatches) {
            ;(next as any)[p.columnId] = p.value
          }
          return next
        }),
      )
    },
    [],
  )

  const table = useTable({
    data,
    columns,
    enableCellEditing: true,
    onCommit,
    getRowId: (row) => row.id,
  })

  return (
    <main className={s.story}>
      <h1>Edit while a save is pending</h1>
      <p>
        Change a name and press Enter. The cell stays dim for two seconds while the server saves
        your edit. You can edit the next row in the meantime.
      </p>
      <Table table={table} />
    </main>
  )
}
