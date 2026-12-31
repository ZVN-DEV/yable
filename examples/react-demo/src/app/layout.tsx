import type { Metadata } from 'next'
import { Bricolage_Grotesque, DM_Sans, IBM_Plex_Mono } from 'next/font/google'
import { LITTLE_FRIEND_ENABLED, LITTLE_FRIEND_SITE_KEY } from '@/lib/little-friend'
import LittleFriendEvents from './little-friend'
import { SiteChrome } from './SiteChrome'
import './globals.css'
import '@zvndev/yable-themes'
import '@zvndev/yable-themes/default.css'
import '@zvndev/yable-themes/midnight.css'

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
})

const body = DM_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-body',
})

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  variable: '--font-mono',
})

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://yable-demo.vercel.app'),
  title: {
    default: 'Yable — The open-source React data table',
    template: '%s · Yable',
  },
  description:
    'Open-source TypeScript data table with pivot tables, formulas, fill handle, clipboard, undo/redo, and async commits. MIT-licensed AG Grid alternative.',
  openGraph: {
    type: 'website',
    siteName: 'Yable',
  },
  twitter: {
    card: 'summary_large_image',
  },
  authors: [{ name: 'ZVN DEV', url: 'https://github.com/ZVN-DEV' }],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${mono.variable} ${display.variable}`}>
      {LITTLE_FRIEND_ENABLED && (
        <head>
          <script
            defer
            src="https://cdn.littlefriend.io/lf.js"
            data-site={LITTLE_FRIEND_SITE_KEY}
            data-mode="journey"
          />
          <script
            defer
            src="https://cdn.littlefriend.io/lf-replay.js"
            data-site={LITTLE_FRIEND_SITE_KEY}
          />
        </head>
      )}
      <body>
        {LITTLE_FRIEND_ENABLED && <LittleFriendEvents />}
        <SiteChrome>{children}</SiteChrome>
      </body>
    </html>
  )
}
