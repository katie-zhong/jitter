import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@jitter/editor', '@jitter/engine', '@jitter/render-dom', '@jitter/schema'],
}

export default config
