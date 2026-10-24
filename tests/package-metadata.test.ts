import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface PackageMetadata {
  exports?: Record<string, unknown>;
  main?: string;
  types?: string;
  private?: boolean;
  files?: string[];
  scripts?: Record<string, string>;
  engines?: { node: string };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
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

  it('ships a private, rebuildable package with a directly executable CLI', () => {
    const metadata = readPackageMetadata();
    expect(metadata.private).toBe(true);
    expect(metadata.files).toEqual(['dist', 'src']);
    expect(metadata.engines?.node).toBe('>=22');
    expect(metadata.scripts?.prepack).toBe('pnpm run build');
    expect(metadata.scripts?.['verify:package']).toBe('node scripts/verify-package.mjs');
    expect(readFileSync('src/cli.ts', 'utf8').split('\n')[0]).toBe('#!/usr/bin/env node');
  });

  it('declares the dependencies required by shipped types without relying on development hoisting', () => {
    const metadata = readPackageMetadata();
    expect(metadata.dependencies?.domhandler).toBe('^5.0.3');
    expect(metadata.dependencies?.['@types/turndown']).toBe('^5.0.6');
    expect(metadata.devDependencies).not.toHaveProperty('@types/turndown');
  });

});
