import type { StorybookConfig } from '@storybook/react-vite'
import { resolve } from 'node:path'

const config: StorybookConfig = {
  stories: ['../stories/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-essentials'],
  // Stories run at the repository root, which has no runtime package links.
  // Resolve the built entry without adding Yable as its own dev dependency.
  viteFinal(config) {
    const alias = config.resolve?.alias ?? []
    const existing = Array.isArray(alias)
      ? alias
      : Object.entries(alias).map(([find, replacement]) => ({ find, replacement }))
    return {
      ...config,
      esbuild: { ...config.esbuild, jsx: 'automatic' },
      resolve: {
        ...config.resolve,
        alias: [
          { find: /^@zvndev\/yable-react$/, replacement: resolve('packages/react/dist/index.js') },
          ...existing,
        ],
      },
    }
  },
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
}

export default config
