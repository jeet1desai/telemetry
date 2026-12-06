import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const apiProxyTarget = process.env.VITE_DEV_API_PROXY || 'http://localhost:4000';
  const wsProxyTarget = apiProxyTarget.replace(/^http/, 'ws');
  const proxy = {
    '/api': {
      target: apiProxyTarget,
      changeOrigin: true,
    },
    '/ws': {
      target: wsProxyTarget,
      ws: true,
    },
  };

  return {
    plugins: [react()],
    server: {
      host: true,
      port: 3000,
      open: process.env.VITE_OPEN !== 'false',
      proxy,
    },
    preview: {
      host: true,
      port: 3000,
      proxy,
    },
    esbuild: mode === 'production' ? { drop: ['debugger'] } : undefined,
    build: {
      outDir: 'dist',
      sourcemap: mode !== 'production',
      rollupOptions: {
        output: {
          manualChunks: {
            maplibre: ['maplibre-gl'],
          },
        },
      },
    },
  };
});
