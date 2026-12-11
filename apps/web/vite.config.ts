import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const root = path.resolve(__dirname, '../..');

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const apiOrigin = (env.VITE_API_ORIGIN || `http://localhost:${env.PORT || '4100'}`).replace(/\/$/, '');

  return {
    plugins: [react()],
    envDir: root,
    resolve: {
      alias: {
        '@dropv-ops/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      allowedHosts: ['gaztec.ddns.net'],
      proxy: {
        '/api': { target: apiOrigin, changeOrigin: true },
        '/uploads': { target: apiOrigin, changeOrigin: true },
        '/health': { target: apiOrigin, changeOrigin: true },
        '/socket.io': { target: apiOrigin, ws: true, changeOrigin: true },
        // Trailing slash so this does not also match /src (Vite entry + assets)
        '/s/': { target: apiOrigin, changeOrigin: true },
      },
    },
  };
});
