import type { Metadata } from 'next'
import WorkbookDemo from './Workbook'
import { Examples } from './gallery/Examples'
import { Setup } from './Setup'
import styles from './page.module.css'

export const metadata: Metadata = {
  title: 'Yable — Open-source React data table with pivot tables, formulas, and async commits',
  description:
    'Yable: open-source React data table with pivot tables, formulas, fill handle, clipboard, undo/redo, and async commits. TypeScript-first. MIT-licensed.',
  alternates: { canonical: '/' },
}

export default function Home() {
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
      <main className={styles.wrap}>
        <header className={styles.intro}>
          <h1>Pivot tables are not a pricing tier.</h1>
          <p>
            Yable is a free React data grid. Cell editing, clipboard and pivot tables ship under the
            same MIT license.
          </p>
        </header>
        <WorkbookDemo />
        <section className={styles.more}>
          <h2>Working examples</h2>
          <Examples />
        </section>
        <Setup />
      </main>
    </>
  )
}
