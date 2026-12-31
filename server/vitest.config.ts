import { defineConfig } from 'vitest/config';

/** Os testes da API: precisam dos emuladores (`npm test`). */
export default defineConfig({
  test: { environment: 'node', root: import.meta.dirname, include: ['test/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, maxWorkers: 4 },
});
