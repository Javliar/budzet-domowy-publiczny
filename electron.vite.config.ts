import { existsSync, readFileSync } from 'node:fs';
import { cp, rm } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

function copyPrismaGeneratedPlugin() {
  return {
    name: 'copy-prisma-generated',
    async closeBundle() {
      const from = resolve('src/main/infrastructure/persistence/generated');
      const to = resolve('out/main/generated');

      if (!existsSync(from)) {
        console.warn(`[copy-prisma-generated] Missing folder: ${from}`);
        return;
      }

      try {
        await rm(to, { recursive: true, force: true });
      } catch (error) {
        console.warn('[copy-prisma-generated] Katalog jest używany przez uruchomioną aplikację; aktualizuję dostępne pliki.', error);
      }
      await cp(from, to, {
        recursive: true,
        force: true,
        filter: (source) => {
          const target = resolve(to, relative(from, source));
          return !(source.endsWith('.node') && existsSync(target));
        }
      });
      console.info(`[copy-prisma-generated] Copied ${from} -> ${to}`);
    }
  };
}

// Jedno źródło numeru wersji: package.json (zmieniany przez `npm version`).
const appVersion: string = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).version;

// Native modules stay external, but prisma-generic-better-sqlite3 must be bundled
// because the package is ESM and Electron would otherwise try to run it as CommonJS.
export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({
        exclude: ['prisma-generic-better-sqlite3', '@domowy-portfel/core']
      }),
      copyPrismaGeneratedPlugin()
    ],
    ssr: {
      noExternal: ['prisma-generic-better-sqlite3', '@domowy-portfel/core']
    },
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@main': resolve('src/main')
      }
    },
    build: {
      emptyOutDir: false,
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/preload/index.ts')
        }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    define: {
      __APP_VERSION__: JSON.stringify(appVersion)
    },
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html')
        },
        output: {
          manualChunks: {
            mui: ['@mui/material', '@mui/icons-material'],
            charts: ['echarts', 'echarts-for-react'],
            data: ['@tanstack/react-query', '@trpc/client', '@trpc/react-query', 'electron-trpc/renderer']
          }
        }
      }
    }
  }
});
