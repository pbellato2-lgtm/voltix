import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const r = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    // O app consome o código-fonte dos pacotes do monorepo; o servidor em
    // produção consome o dist compilado.
    alias: {
      '@voltix/core': r('../../packages/core/src/index.ts'),
      '@voltix/sim': r('../../packages/sim/src/index.ts'),
    },
  },
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8787', ws: true },
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', '@react-three/fiber', '@react-three/drei'],
          monaco: ['monaco-editor'],
        },
      },
    },
  },
});
