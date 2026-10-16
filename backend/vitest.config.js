import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/globalSetup.js'],
    // Todos los archivos comparten el mismo servidor MongoDB (cada uno con su propia base).
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 120_000,
  },
});
