import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    globalSetup: './test/globalSetup.ts',
    fileParallelism: false,
    testTimeout: 20000,
    env: { DATABASE_URL: 'file:./test.db', JWT_SECRET: 'test-secret-test-secret-test-secret-1234', NODE_ENV: 'test' },
  },
});
