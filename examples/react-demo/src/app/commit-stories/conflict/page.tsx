'use client'

import s from '../commit-stories.module.css'

import { useState, useMemo, useEffect } from 'react'
import { useTable, Table, createColumnHelper } from '@zvndev/yable-react'
import type { CellPatch } from '@zvndev/yable-core'

interface Item {
  id: string
  name: string
  price: number
}

const initialData: Item[] = [
  { id: '1', name: 'Widget', price: 9.99 },
  { id: '2', name: 'Gadget', price: 19.99 },
]

const helper = createColumnHelper<Item>()
const columns = [
  helper.accessor('name', { header: 'Name', editable: true, editConfig: { type: 'text' } }),
  helper.accessor('price', { header: 'Price ($)', editable: true, editConfig: { type: 'number' } }),
]

export default function ConflictStory() {
  const [data, setData] = useState(initialData)

  // Background mutator: every 5 seconds the "server" bumps the price of row 1
  useEffect(() => {
    const id = setInterval(() => {
      setData((rows) =>
        rows.map((r) => (r.id === '1' ? { ...r, price: +(r.price + 1).toFixed(2) } : r)),
      )
    }, 5000)
    return () => clearInterval(id)
  }, [])

  const onCommit = useMemo(
    () => async (_patches: CellPatch<Item>[]) => {
      await new Promise((r) => setTimeout(r, 800))
      throw new Error('The server price changed.')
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
      <h1>Resolve a conflicting price</h1>
      <p>
        The simulated server adds $1 to the Widget price every five seconds. Edit that price and
        press Enter. After the rejection, the next price update creates a conflict. Choose ✓ to
        retry your edit or ✗ to accept the server price.
      </p>
      <Table table={table} />
    </main>
  )
}
