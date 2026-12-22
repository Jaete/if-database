import type { NextConfig } from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Files read at runtime by the Obsidian plugin download.
  outputFileTracingIncludes: {
    '/api/alerts/obsidian/plugin': ['./obsidian-plugin/release/*'],
  },
  // The portal editor moved under /cms; old bookmarks still land on it.
  async redirects() {
    return [
      { source: '/portal', destination: '/cms/portal', permanent: false },
    ];
  },
  sassOptions: {
    loadPaths: [path.join(__dirname, 'styles')],
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;
