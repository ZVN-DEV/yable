import type { Metadata } from 'next'

// Every shipped theme is loaded once here so any demo can opt into any of them
// via `className="yable-theme-<name>"`. (default + midnight come from the root layout.)
import '@zvndev/yable-themes/stripe.css'
import '@zvndev/yable-themes/compact.css'
import '@zvndev/yable-themes/ocean.css'
import '@zvndev/yable-themes/forest.css'
import '@zvndev/yable-themes/rose.css'
import '@zvndev/yable-themes/mono.css'

export const metadata: Metadata = {
  title: 'React table examples',
  description:
    'Try five React tables with real tasks, including comparing energy production, checking freight charges and estimating print costs.',
}

export default function GalleryLayout({ children }: { children: React.ReactNode }) {
  return children
}
