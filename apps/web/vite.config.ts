import { reactRouter } from '@react-router/dev/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// API(Hono)는 따로 뜬다. 개발 중에는 같은 주소로 보이게 /api · /files를 넘긴다 (쿠키가 같은 출처로 오간다)
const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:3100';
export default defineConfig({
  plugins: [reactRouter()],
  resolve: {
    alias: {
      '@api': fileURLToPath(new URL('../api/src', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: { include: ['lucide-react', 'superjson', 'ultima-ds'] },
  server: { proxy: { '/api': api, '/files': api } },
  ssr: { noExternal: ['ultima-ds', '@lefa/viewer', '@lefa/model-package'] },
});
