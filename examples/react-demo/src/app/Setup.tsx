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
      setLabel('Copied!')
      if (install) track('install.copy')
    } catch {
      setLabel('Select text to copy')
    }
    setTimeout(() => setLabel('Copy'), 2200)
  }
  return (
    <button
      onClick={copy}
      aria-live="polite"
      aria-label={label + ' ' + (install ? 'install command' : 'example')}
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

export function Setup({ code, highlighted }: { code: string; highlighted: string }) {
  const [manager, setManager] = useState(commands[0])
  const command = manager + ' @zvndev/yable-react @zvndev/yable-themes'
  return (
    <section className={s.setup}>
      <div className={s.wrap}>
        <div>
          <h2>Make it yours.</h2>
          <p>
            Start with two columns and a couple of records. Pass your data to <code>useTable</code>{' '}
            and render the result with <code>&lt;Table&gt;</code>.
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
            Read the quickstart <span>↗</span>
          </Link>
        </div>
        <div className={s.code}>
          <div>
            Records.tsx
            <Copy value={code} />
          </div>
          <div dangerouslySetInnerHTML={{ __html: highlighted }} />
        </div>
      </div>
    </section>
  )
}
