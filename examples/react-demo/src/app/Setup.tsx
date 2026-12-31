'use client'

import Link from 'next/link'
import { useState } from 'react'
import { track } from '@/lib/little-friend'
import s from './page.module.css'

const commands = ['npm install', 'pnpm add', 'yarn add', 'bun add']

function Copy({ value, install = false }: { value: string; install?: boolean }) {
  const [label, setLabel] = useState('Copy')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setLabel('Copied')
      if (install) track('install.copy')
    } catch {
      setLabel('Select and copy manually')
    }
    setTimeout(() => setLabel('Copy'), 2200)
  }
  return (
    <button
      onClick={copy}
      aria-live="polite"
      aria-label={label === 'Copy' ? (install ? 'Copy install command' : 'Copy component') : label}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        aria-hidden="true"
      >
        <rect x="5" y="5" width="9" height="9" rx="2" />
        <path d="M10 3V2a1 1 0 0 0-1-1H2a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h1" />
      </svg>
      {label}
    </button>
  )
}

const code = `'use client'

import { Table, useTable } from '@zvndev/yable-react'
import '@zvndev/yable-themes'

const columns = [
  { accessorKey: 'country', header: 'Country' },
  { accessorKey: 'solar', header: 'Solar (GWh)' },
]

export function Generation({ data }: {
  data: { country: string; solar: number }[]
}) {
  const table = useTable({
    data, columns, enableColumnReorder: true,
  })
  return <Table table={table} />
}`

export function Setup() {
  const [manager, setManager] = useState(commands[0])
  const command = manager + ' @zvndev/yable-react @zvndev/yable-themes'
  return (
    <section id="install" className={s.setup}>
      <div>
        <h2>Add Yable to your app</h2>
        <p>
          Install Yable and its styles, then copy this component. Pass it an array of rows with{' '}
          <code>country</code> and <code>solar</code> fields.
        </p>
        <div className={s.install}>
          <div>
            {commands.map((cmd) => (
              <button key={cmd} onClick={() => setManager(cmd)} aria-pressed={cmd === manager}>
                {cmd.split(' ')[0]}
              </button>
            ))}
            <Copy install value={command} key={manager} />
          </div>
          <code>{command}</code>
        </div>
        <Link href="/docs/quickstart" data-lf="cta.docs" className={s.cta}>
          Follow the React quickstart
        </Link>
      </div>
      <div className={s.code}>
        <div>
          Generation.tsx
          <Copy value={code} />
        </div>
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    </section>
  )
}
