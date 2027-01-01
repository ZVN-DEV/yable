import Link from 'next/link'
import { DOCS } from '@/lib/docs'
import s from './docs.module.css'

export const metadata = {
  title: 'Documentation',
  description:
    'Install Yable in React, define your columns and save edits. Find API signatures and examples for individual table features.',
}

export default function DocsIndexPage() {
  return (
    <div className={s.landing}>
      <header className={s.landingHeader}>
        <h1 className={s.landingTitle}>Yable documentation</h1>
        <p className={s.landingLead}>
          Start with the React quickstart to build your first table. If you already have one, find a
          feature or look up a method in the API reference.
        </p>
      </header>

      <div className={s.docCards}>
        {DOCS.map((doc) => (
          <Link key={doc.slug} href={`/docs/${doc.slug}`} className={s.docCard}>
            <h2 className={s.docCardTitle}>{doc.label}</h2>
            <p className={s.docCardDescription}>{doc.description}</p>
            <span className={s.docCardMeta}>
              {doc.sections.length} section{doc.sections.length === 1 ? '' : 's'}
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
