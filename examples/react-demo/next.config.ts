import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  devIndicators: false,
  transpilePackages: ['@zvndev/yable-core', '@zvndev/yable-react', '@zvndev/yable-themes'],
  eslint: {
    ignoreDuringBuilds: true,
  },
}

export default nextConfig
