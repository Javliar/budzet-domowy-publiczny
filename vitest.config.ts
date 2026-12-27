import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

// Testy domeny dzialaja w czystym Node, bez Electrona/Prismy.
export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@main': resolve('src/main')
    }
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'packages/core/src/**/*.test.ts'],
    globals: true
  }
});
