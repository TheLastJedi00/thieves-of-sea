import { defineConfig } from 'vitest/config';

/** A simulação longa, fora da suíte: `npm --prefix server run simulate`. */
export default defineConfig({
  test: { environment: 'node', pool: 'threads', root: import.meta.dirname, setupFiles: ['test/simulation/fast-net.ts'], include: ['test/**/*.sim.ts'], hookTimeout: 120_000 },
});
