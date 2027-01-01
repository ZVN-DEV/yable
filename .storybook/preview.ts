import type { Preview } from '@storybook/react'
import '../packages/themes/dist/index.css'
import '../packages/themes/dist/themes/default.css'
import '../packages/themes/dist/themes/stripe.css'
import '../packages/themes/dist/themes/compact.css'
import '../packages/themes/dist/themes/forest.css'
import '../packages/themes/dist/themes/ocean.css'
import '../packages/themes/dist/themes/midnight.css'
import '../packages/themes/dist/themes/mono.css'
import '../packages/themes/dist/themes/rose.css'

const preview: Preview = {
  parameters: {
    layout: 'padded',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
}

export default preview
