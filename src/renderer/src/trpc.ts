import { createTRPCReact, type CreateTRPCReact } from '@trpc/react-query';
import type { AppRouter } from '@main/ipc/router';

// Jawny typ: wywnioskowany typ całego API przekracza limit serializacji kompilatora (TS7056).
export const trpc: CreateTRPCReact<AppRouter, unknown, null> = createTRPCReact<AppRouter>();
