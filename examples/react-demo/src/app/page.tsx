import type { Metadata } from 'next'
import { codeToHtml } from 'shiki'
import Image from 'next/image'
import Link from 'next/link'
import { RecordShop } from './RecordShop'
import { Setup } from './Setup'
import { DEMOS } from './gallery/_registry'
import styles from './page.module.css'

export const metadata: Metadata = {
  title: 'Yable — Open-source React data table with pivot tables, formulas, and async commits',
  description:
    'Yable: open-source React data table with pivot tables, formulas, fill handle, clipboard, undo/redo, and async commits. TypeScript-first. MIT-licensed.',
  alternates: { canonical: '/' },
}

const example = `'use client'

import { Table, useTable } from '@zvndev/yable-react'
import '@zvndev/yable-themes'

const data = [
  { album: 'After Hours', sold: 148 },
  { album: 'Peach Season', sold: 96 },
]

const columns = [
  { accessorKey: 'album', header: 'Album' },
  { accessorKey: 'sold', header: 'Sold' },
]

export default function Records() {
  const table = useTable({
    data, columns, enableColumnReorder: true,
  })
  return <Table table={table} />
}`

const playlist = [
  ['spreadsheet', 'Budget spreadsheet', 'Formulas and fill handles'],
  ['virtualized', '50,000 rows', 'Row virtualization'],
  ['crm', 'Sales CRM', 'Editing and async commits'],
  ['adaptive', 'Account desk', 'Responsive card layouts'],
]

export default async function Home() {
  const highlighted = await codeToHtml(example, { lang: 'tsx', theme: 'github-light' })
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Yable',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Browser',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    license: 'https://opensource.org/licenses/MIT',
    description: metadata.description,
    url: 'https://github.com/ZVN-DEV/yable',
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <main>
        <div className={styles.front}>
          <div className={styles.wrap}>
            <div className={styles.hero}>
              <div className={styles.intro}>
                <h1>
                  React tables,
                  <br />
                  wide open.
                </h1>
                <p>
                  A free, open-source data grid for React. <br />
                  Drag a column, paste prices or try a pivot.
                </p>
              </div>
              <Image
                priority
                unoptimized
                src="/record-runner.webp"
                alt=""
                width={1536}
                height={1024}
                className={styles.mascot}
              />
            </div>
            <RecordShop />
            <div className={styles.hint}>
              <span>Edit a price to see revenue change. Your edits stay in this tab.</span>
              <Link href="/playground">Open playground ↗</Link>
            </div>
          </div>
        </div>
        <section className={styles.bSides}>
          <div className={styles.wrap}>
            <div>
              <h2>
                More on
                <br />
                the B-side.
              </h2>
              <p>
                Formulas, grouping and pivot tables all ship under the MIT license. No per-developer
                fees.
              </p>
              <Link href="/gallery" className={styles.cta} data-lf="cta.gallery">
                All {DEMOS.length} examples <span>↗</span>
              </Link>
            </div>
            <nav aria-label="Featured examples">
              {playlist.map(([slug, name, desc], i) => (
                <Link href={'/gallery/' + slug} key={slug}>
                  <span className={styles.art} data-cover={i} />
                  <span>
                    {name}
                    <small>{desc}</small>
                  </span>
                  <span aria-hidden="true">↗</span>
                </Link>
              ))}
            </nav>
          </div>
        </section>
        <Setup code={example} highlighted={highlighted} />
      </main>
    </>
  )
}
