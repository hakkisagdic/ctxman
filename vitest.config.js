import { defineConfig } from 'vitest/config';
import { scaled } from './test/helpers/load-scale.js';

const TIMEOUT_MS = scaled(60_000);

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./test/setup.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: './coverage',
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.test.js',
        'test/',
        'scripts/',
        'coverage/',
        'desktop-app/', // Excluded from root coverage, handled in workspace
      ],
    },
    include: ['test/**/*.test.js'],
    // Exclude desktop-app from root run (handled by workspace)
    exclude: ['node_modules', 'dist', '.git', 'desktop-app/**'],
    // Guard timeout ceilings scaled by FAB_TIMEOUT_SCALE / host load (FAB-3569)
    testTimeout: TIMEOUT_MS,
    hookTimeout: TIMEOUT_MS,
  },
});
