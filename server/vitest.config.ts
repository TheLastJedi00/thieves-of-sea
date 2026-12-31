import { defineConfig } from 'vitest/config';

/**
 * Os testes da API: precisam dos emuladores (`npm test`). Em threads: em processos filhos, o Node 24 no Windows às vezes
 * cai sem mensagem no meio de um arquivo (0xC0000409).
 */
export default defineConfig({
  test: { environment: 'node', pool: 'threads', root: import.meta.dirname, include: ['test/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, maxWorkers: 4 },
});
