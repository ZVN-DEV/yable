'use client'

import s from '../commit-stories.module.css'

import { useState, useMemo } from 'react'
import { useTable, Table, createColumnHelper } from '@zvndev/yable-react'
import type { CellPatch } from '@zvndev/yable-core'

interface Item {
  id: string
  name: string
  avatar: string
}

const initialData: Item[] = [
  { id: '1', name: 'Alice', avatar: 'a.png' },
  { id: '2', name: 'Bob', avatar: 'b.png' },
]

const helper = createColumnHelper<Item>()

export default function PerColumnStory() {
  const [data, setData] = useState(initialData)
  const [log, setLog] = useState<string[]>([])

  const tableOnCommit = useMemo(
    () => async (patches: CellPatch<Item>[]) => {
      setLog((l) => [
        ...l,
        `table.onCommit: ${patches.length} ${patches.length === 1 ? 'change' : 'changes'}`,
      ])
      await new Promise((r) => setTimeout(r, 400))
      setData((rows) =>
        rows.map((row) => {
          const mine = patches.filter((p) => p.rowId === row.id)
          if (mine.length === 0) return row
          const name = mine.find((p) => p.columnId === 'name' && !p.signal.aborted)
          return name ? { ...row, name: String(name.value) } : row
        }),
      )
    },
    [],
  )

  const avatarColumnCommit = useMemo(
    () => async (patch: CellPatch<Item, string>) => {
      setLog((lines) => [...lines, `avatar.commit: row ${patch.rowId}`])
      await new Promise((r) => setTimeout(r, 1000))
      if (!patch.signal.aborted)
        setData((rows) =>
          rows.map((row) => (row.id === patch.rowId ? { ...row, avatar: patch.value } : row)),
        )
    },
    [],
  )

  const columns = useMemo(
    () => [
      helper.accessor('name', { header: 'Name', editable: true, editConfig: { type: 'text' } }),
      helper.accessor('avatar', {
        header: 'Avatar',
        editable: true,
        editConfig: { type: 'text' },
        commit: avatarColumnCommit,
      }),
    ],
    [avatarColumnCommit],
  )

  const table = useTable({
    data,
    columns,
    enableCellEditing: true,
    onCommit: tableOnCommit,
    getRowId: (row) => row.id,
  })

  return (
    <main className={s.story}>
      <h1>Save avatars separately</h1>
      <p>
        Edit a name, then change the avatar filename. The log shows which edits use the table’s save
        handler and which use the Avatar column’s handler.
      </p>
      <Table table={table} />
      <pre style={{ marginTop: 16, fontSize: 12 }}>
        {log.join('\n') || 'Edit a name or filename to see the save log.'}
      </pre>
    </main>
  )
}
