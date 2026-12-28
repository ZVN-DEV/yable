import Link from 'next/link'
import s from './gallery.module.css'
import { DEMOS } from './_registry'

export default function GalleryIndex() {
  const simple = DEMOS.filter((d) => d.kind === 'simple')
  const complex = DEMOS.filter((d) => d.kind === 'complex')

  return (
    <main className={s.page}>
      <div className={s.topbar}>
        <Link href="/" className={s.brand}>
          Yable<span> / Gallery</span>
        </Link>
        <a
          className={s.topLink}
          href="https://github.com/ZVN-DEV/yable"
          target="_blank"
          rel="noreferrer"
        >
          GitHub ↗
        </a>
      </div>

      <header className={s.hero}>
        <h1 className={s.heroTitle}>One engine, fourteen very different tables.</h1>
        <p className={s.heroSub}>
          The same <code>@zvndev/yable-react</code> powering a 30-second contact list, a 50,000-row
          virtualized grid, a real formula spreadsheet, server data, pivots, row grouping, and a
          live-ticking trading terminal — each in a different shipped theme.
        </p>
      </header>

      <h2 className={s.sectionLabel}>Start Simple</h2>
      <Cards items={simple} />

      <h2 className={s.sectionLabel}>Then Go Deep</h2>
      <Cards items={complex} />
    </main>
  )
}

function Cards({ items }: { items: typeof DEMOS }) {
  return (
    <div className={s.grid}>
      {items.map((d) => (
        <Link key={d.slug} href={`/gallery/${d.slug}`} className={s.card}>
          <span className={s.cardKind}>{themeLabel(d.theme)} theme</span>
          <h3 className={s.cardTitle}>{d.title}</h3>
          <p className={s.cardBlurb}>{d.blurb}</p>
          <div className={s.tags}>
            {d.tags.map((t) => (
              <span key={t} className={s.tag}>
                {t}
              </span>
            ))}
          </div>
          <span className={s.cardGo}>Open Demo →</span>
        </Link>
      ))}
    </div>
  )
}

function themeLabel(theme: string) {
  return theme.charAt(0).toUpperCase() + theme.slice(1)
}
