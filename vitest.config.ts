import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const r = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    // Testes rodam sempre contra o código-fonte dos pacotes, nunca contra um
    // dist possivelmente desatualizado.
    alias: {
      '@voltix/core': r('./packages/core/src/index.ts'),
      '@voltix/sim': r('./packages/sim/src/index.ts'),
    },
  },
  test: {
    include: ['packages/**/test/**/*.test.ts', 'apps/**/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
