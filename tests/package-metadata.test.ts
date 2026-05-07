import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface PackageMetadata {
  exports?: Record<string, unknown>;
  main?: string;
  types?: string;
}

/**
 * @description 读取根 package.json，用于校验包级发布入口不会绕过公开 API 边界。
 * @returns package.json 的最小元数据视图。
 */
function readPackageMetadata(): PackageMetadata {
  return JSON.parse(readFileSync('package.json', 'utf8')) as PackageMetadata;
}

describe('package metadata', () => {
  it('should expose only the root public API entry from package exports', () => {
    const packageMetadata = readPackageMetadata();

    expect(packageMetadata.main).toBe('dist/index.js');
    expect(packageMetadata.types).toBe('dist/index.d.ts');
    expect(packageMetadata.exports).toEqual({
      '.': {
        types: './dist/index.d.ts',
        import: './dist/index.js'
      }
    });
  });
});
