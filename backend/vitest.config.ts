import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Optional local settings (e.g. LDRAW_DIR for 3D packing tests). Tests always use TEST_DATABASE_URL.
if (existsSync('../.env')) process.loadEnvFile('../.env');

export default defineConfig({
  test: {
    // Integration tests share one database; run files serially.
    fileParallelism: false,
    globalSetup: ['./test/global-setup.ts'],
    testTimeout: 20000,
  },
});
