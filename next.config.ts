import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Keep node:sqlite external so webpack doesn't try to bundle it
  serverExternalPackages: ['node:sqlite'],
};

export default nextConfig;
