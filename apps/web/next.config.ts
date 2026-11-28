import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// .env는 저장소 루트 하나만 쓴다 (워커 · DB 스크립트와 같이)
let root = process.cwd();
while (!existsSync(join(root, 'pnpm-workspace.yaml')) && dirname(root) !== root) root = dirname(root);
loadEnvConfig(root);

const config: NextConfig = {
  transpilePackages: ['@lefa/db', '@lefa/model-package', '@lefa/pipeline', '@lefa/viewer'],
  typedRoutes: false,
  // 프로필 주소는 /@handle — 폴더 이름으로는 @를 못 쓰니 다시 쓴다
  async rewrites() {
    return [{ source: '/@:handle', destination: '/u/:handle' }, { source: '/@:handle/:rest*', destination: '/u/:handle/:rest*' }];
  },
  experimental: { serverActions: { bodySizeLimit: '64mb' } },
};

export default config;
