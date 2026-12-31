import Link from 'next/link'
import { DEMOS } from './_registry'
import s from './gallery.module.css'

export default function GalleryIndex() {
  return (
    <main className={s.page}>
      <header className={s.hero}>
        <h1>Table gallery</h1>
        <p>
          {DEMOS.length} live examples, all running on Yable. Pick a table to try it with sample
          data.
        </p>
      </header>
      {(['simple', 'complex'] as const).map((kind) => (
        <section key={kind} className={s.list}>
          <h2>{kind === 'simple' ? 'The basics' : 'Going deeper'}</h2>
          <div>
            {DEMOS.filter((d) => d.kind === kind).map((d) => (
              <Link key={d.slug} href={'/gallery/' + d.slug}>
                <span
                  className={s.sleeve}
                  style={{ backgroundColor: d.accent }}
                  aria-hidden="true"
                />
                <span>
                  {d.title}
                  <small>{d.blurb}</small>
                </span>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  )
}
