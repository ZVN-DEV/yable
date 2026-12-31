import 'highlight.js/styles/github.css'
import { DOCS } from '@/lib/docs'
import { SidebarNav, type SidebarNavDoc } from './SidebarNav'
import s from './docs.module.css'

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  // Strip down each Doc to just what the sidebar renders, so we don't ship
  // every section's full markdown content to the client bundle.
  const navDocs: SidebarNavDoc[] = DOCS.map((d) => ({
    slug: d.slug,
    label: d.label,
    sections: d.sections.map((sec) => ({
      slug: sec.slug,
      title: sec.title,
    })),
  }))

  return (
    <div className={s.shell}>
      <div className={s.body}>
        <aside className={s.sidebar}>
          <SidebarNav docs={navDocs} />
        </aside>

        <main className={s.main}>{children}</main>
      </div>
    </div>
  )
}
