import Link from 'next/link'
import type { ReactNode } from 'react'
import { examples, getDemo } from './_registry'
import s from './gallery.module.css'

export function DemoFrame({ slug, children }: { slug: string; children: ReactNode }) {
  const demo = getDemo(slug)!
  const i = examples.indexOf(demo)
  const next = examples[i + 1]
  return (
    <main className={s.frame}>
      <Link className={s.back} href="/gallery">
        ← All examples
      </Link>
      <header>
        <h1>{demo.title}</h1>
        <p>{demo.blurb}</p>
      </header>
      <div className={s.caption}>
        <span>{demo.feature}</span>
        {demo.ember ? (
          <span>
            GWh · <a href="https://ember-energy.org/data/yearly-electricity-data/">Ember</a> ·{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
          </span>
        ) : (
          <span>Sample data</span>
        )}
      </div>
      <div className={s.stage}>{children}</div>
      <nav className={s.nav}>
        <Link href="/docs/features">Browse table features</Link>
        {i >= 0 && next ? (
          <Link href={'/gallery/' + next.slug}>Next: {next.title} →</Link>
        ) : (
          <Link href="/gallery">All examples →</Link>
        )}
      </nav>
    </main>
  )
}
