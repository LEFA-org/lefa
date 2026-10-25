import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Env lives in the repo-root .env (shared with the backend); only VITE_* reaches the browser.
const ENV_DIR = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig(({ mode }) => {
  const backend = loadEnv(mode, ENV_DIR, '').BACKEND_URL || 'http://127.0.0.1:4000';
  // Same-origin API: the browser talks to /api/* on this origin, so the session cookie stays first-party.
  const proxy = { '/api': { target: backend, changeOrigin: false } };
  return {
    plugins: [react()],
    envDir: ENV_DIR,
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { proxy },
    preview: { proxy },
  };
});
