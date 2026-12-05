import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // fake-indexeddb provides the IndexedDB globals for the db.ts tests.
    setupFiles: ['fake-indexeddb/auto'],
    include: ['test/**/*.test.ts'],
  },
});