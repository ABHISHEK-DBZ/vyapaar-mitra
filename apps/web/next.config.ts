import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@vyapaarmitra/design-tokens', '@vyapaarmitra/i18n', '@vyapaarmitra/shared-types'],
};

export default nextConfig;
