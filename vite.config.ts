/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 4200, strictPort: true, host: true },
  preview: { port: 4200, strictPort: true },
  // O Three.js sozinho tem ~540 kB minificado (~135 kB gzip).
  // Sem `modulepreload`, o navegador só deixa de adiantar os pedaços: não vale o polyfill.
  build: { chunkSizeWarningLimit: 800, modulePreload: { polyfill: false } },
  test: {
    environment: 'node',
    // Os testes de geometria levam segundos, e mais ainda com a máquina ocupada.
    testTimeout: 20_000,
    include: ['src/**/*.test.ts'],
  },
});
