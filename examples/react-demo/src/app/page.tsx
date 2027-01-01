import type { Metadata } from 'next'
import WorkbookDemo from './Workbook'
import { Examples } from './gallery/Examples'
import { Setup } from './Setup'
import styles from './page.module.css'

export const metadata: Metadata = {
  title: { absolute: 'Yable | Open-source React data grid with spreadsheet editing' },
  description:
    'Paste a range of cells, edit values and pivot the results in a React table. Try Yable with real electricity data, then add it to your app. Free under the MIT license.',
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
          <h1>A React table you can paste into.</h1>
          <p>
            Let people copy a range of cells from a spreadsheet and keep working in your app. Yable
            is free and open source.
          </p>
        </header>
        <WorkbookDemo />
        <section className={styles.more}>
          <h2>What you can build</h2>
          <Examples />
        </section>
        <Setup />
      </main>
    </>
  )
}
