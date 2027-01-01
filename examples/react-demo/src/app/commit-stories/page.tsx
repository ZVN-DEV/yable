import Link from 'next/link'
import s from './commit-stories.module.css'

const stories = [
  {
    slug: 'flaky-network',
    title: 'Retry a failed save',
    detail: 'Each save has a 50% chance of failing. Try the same change again without retyping it.',
  },
  {
    slug: 'slow-network',
    title: 'Edit while a save is pending',
    detail: 'Change a second cell while the first waits two seconds for a response.',
  },
  {
    slug: 'conflict',
    title: 'Resolve a conflicting price',
    detail: 'Someone else changed the price while you were editing. Compare the two values.',
  },
  {
    slug: 'bulk-save',
    title: 'Save several edits together',
    detail: 'Update a few contacts and send all your changes in one request.',
  },
  {
    slug: 'per-column',
    title: 'Save avatars separately',
    detail: 'Use a different save handler for an avatar file than for a name.',
  },
]

export const metadata = {
  title: 'Saving table edits',
  description: 'Try slow saves, failed requests and conflicting updates in editable React tables.',
}

export default function CommitStoriesIndex() {
  return (
    <main className={s.page}>
      <div className={s.inner}>
        <header className={s.header}>
          <h1 className={s.title}>Saving table edits</h1>
          <p className={s.subtitle}>
            What happens after you press Enter depends on the server. These examples simulate five
            ways to save a change. The sample data stays in your browser.
          </p>
        </header>

        <div className={s.grid}>
          {stories.map((story, i) => (
            <Link key={story.slug} href={`/commit-stories/${story.slug}`} className={s.card}>
              <span className={s.cardIndex}>{String(i + 1).padStart(2, '0')}</span>
              <span className={s.cardTitle}>{story.title}</span>
              <span className={s.cardDetail}>{story.detail}</span>
              <span className={s.cardArrow} aria-hidden="true">
                →
              </span>
            </Link>
          ))}
        </div>

        <nav className={s.backNav}>
          <Link href="/">← Try the electricity table</Link>
        </nav>
      </div>
    </main>
  )
}
