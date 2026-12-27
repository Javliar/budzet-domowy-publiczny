import { exposeElectronTRPC } from 'electron-trpc/main';

// Most IPC dla tRPC. Wymaga contextIsolation (wlaczone) i dziala w trybie sandbox.
process.once('loaded', () => {
  exposeElectronTRPC();
});
