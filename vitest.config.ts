import { defineConfig } from 'vitest/config';

/**
 * @description Vitest 基础配置，仅覆盖新架构代码与测试目录。
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/setup-build.ts'],
    coverage: {
      enabled: false
    }
  }
});
