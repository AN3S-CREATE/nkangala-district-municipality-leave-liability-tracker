import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Self-contained test harness for the app logic.
 *
 * The app's own manifest depends on `@taskade/*` workspace packages that only
 * resolve inside the Taskade build environment, so the repo root has its own
 * small tooling manifest. Tests import app source through the `@` alias.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./apps/default/src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['apps/default/src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    // Windows CI/dev machines with antivirus can spend >5 s transforming a
    // single heavy module; keep the default generous rather than flaky.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: [
        'apps/default/src/lib/leaveLogic.ts',
        'apps/default/src/lib/csv.ts',
        'apps/default/src/lib/employeeData.ts',
        'apps/default/src/store/useLedgerStore.ts',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },
  },
});
