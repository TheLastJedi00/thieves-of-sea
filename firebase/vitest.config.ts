import { defineConfig } from 'vitest/config';

/** Os testes das regras: precisam dos emuladores (`npm run test:rules`). */
export default defineConfig({
  test: { environment: 'node', root: import.meta.dirname, include: ['**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, maxWorkers: 4 },
});
