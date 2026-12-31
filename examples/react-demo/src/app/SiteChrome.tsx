'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useRef, useState } from 'react'
import s from './site.module.css'

const github = 'https://github.com/ZVN-DEV/yable'
const npm = 'https://www.npmjs.com/package/@zvndev/yable-react'
const menu = [
  ['Docs', '/docs'],
  ['Examples', '/gallery'],
  ['Playground', '/playground'],
]

function Wordmark() {
  return (
    <Link href="/" className={s.logo} aria-label="Yable home">
      Yable
    </Link>
  )
}

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  // Keep the original inherited dark tokens for the isolated package fixtures.
  if (path.startsWith('/e2e/')) return <div data-yable-theme="dark">{children}</div>
  return (
    <>
      <SiteHeader key={path} />
      <div data-yable-theme={path === '/playground' ? undefined : 'light'}>{children}</div>
      <SiteFooter />
    </>
  )
}

function SiteHeader() {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  return (
    <header
      className={s.header}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false)
          toggle.current?.focus()
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onClick={(event) => {
        if ((event.target as Element).closest('a')) setOpen(false)
      }}
    >
      <div className={s.bar}>
        <Wordmark />
        <nav aria-label="Main" id="site-nav" className={s.navigation} data-open={open}>
          {menu.map(([label, href]) => (
            <Link key={href} href={href} aria-current={path.startsWith(href) ? 'page' : undefined}>
              {label}
            </Link>
          ))}
          <a href={github} data-lf={path.startsWith('/docs') ? 'docs.github' : 'cta.github'}>
            GitHub
            <svg
              viewBox="0 0 16 16"
              width="15"
              height="15"
              aria-hidden="true"
              stroke="currentColor"
              strokeWidth="1.8"
              fill="none"
            >
              <path d="M3 13 13 3M4 3h9v9" />
            </svg>
          </a>
        </nav>
        <Link href="/#install" data-lf="cta.install" className={s.start}>
          Install Yable
        </Link>
        <button
          ref={toggle}
          type="button"
          className={s.toggle}
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          aria-controls="site-nav"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
            if (!open)
              requestAnimationFrame(() =>
                document.querySelector<HTMLElement>('#site-nav a')?.focus(),
              )
          }}
        >
          <svg
            width="25"
            height="25"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path d={open ? 'M4 4l16 16M4 20 20 4' : 'M2 8h20M2 16h20'} />
          </svg>
        </button>
      </div>
    </header>
  )
}

function SiteFooter() {
  const path = usePathname()
  return (
    <footer className={s.footer}>
      <div className={s.links}>
        <div>
          <Wordmark />
          <p>
            Free under the MIT license.
            <br />
            Built by <a href="https://github.com/ZVN-DEV">ZVN DEV</a>.
          </p>
        </div>
        <nav aria-label="Documentation">
          <h2>Documentation</h2>
          <Link href="/docs/quickstart">React quickstart</Link>
          <Link href="/docs/api">API reference</Link>
          <Link href="/docs/features">Table features</Link>
          <Link href="/docs/async-commits">Saving to an API</Link>
        </nav>
        <nav aria-label="Explore">
          <h2>Explore</h2>
          <Link href="/gallery">Examples</Link>
          <Link href="/playground">Playground</Link>
          <Link href="/drag-lab" data-lf="cta.drag_lab">
            Drag and drop
          </Link>
          <Link href="/benchmark">Performance test</Link>
        </nav>
        <nav aria-label="Guides">
          <h2>Guides</h2>
          <Link href="/pretext-demo">Row heights with Pretext</Link>
          <Link href="/tailwind-demo">Styling with Tailwind</Link>
          <Link href="/commit-stories">Save and retry demos</Link>
        </nav>
        <nav aria-label="Project links">
          <h2>Project</h2>
          <a href={github}>GitHub ↗</a>
          <a href={npm} data-lf={path.startsWith('/docs') ? 'docs.npm' : undefined}>
            npm ↗
          </a>
          <a href={github + '/blob/main/LICENSE'}>License ↗</a>
        </nav>
      </div>
    </footer>
  )
}
