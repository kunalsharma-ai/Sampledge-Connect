import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // Components render in tests too (tsconfig keeps JSX for Next).
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    // e2e/ holds Playwright specs (pnpm e2e), not unit tests.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
