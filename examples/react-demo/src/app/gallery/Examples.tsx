import Link from 'next/link'
import { examples } from './_registry'
import s from './gallery.module.css'

export function Examples() {
  return (
    <nav className={s.list} aria-label="Table examples">
      {examples.map((d) => (
        <Link key={d.slug} href={'/gallery/' + d.slug} data-lf="cta.gallery">
          <span>{d.title}</span>
          <small>{d.feature}</small>
          <span aria-hidden="true">↗</span>
        </Link>
      ))}
    </nav>
  )
}
