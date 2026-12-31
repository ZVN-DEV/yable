import type { Metadata } from 'next'
import { Archivo, IBM_Plex_Mono } from 'next/font/google'
import { LITTLE_FRIEND_ENABLED, LITTLE_FRIEND_SITE_KEY } from '@/lib/little-friend'
import LittleFriendEvents from './little-friend'
import { SiteChrome } from './SiteChrome'
import './globals.css'
import '@zvndev/yable-themes'
import '@zvndev/yable-themes/default.css'
import '@zvndev/yable-themes/midnight.css'

const body = Archivo({
  axes: ['wdth'],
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
    default: 'Yable | Open-source React data grid',
    template: '%s · Yable',
  },
  description:
    'Build editable React tables with Yable. Paste spreadsheet data, calculate totals and save changes to your API. Free and open source under the MIT license.',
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
    <html lang="en" className={`${body.variable} ${mono.variable}`}>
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
