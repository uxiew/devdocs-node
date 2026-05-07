import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const MAX_SOURCE_FILE_LINES = 800;
const CHECKED_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.md', '.yaml', '.yml']);
const CHECKED_PREFIXES = ['src/', 'tests/', 'docs/'];

/**
 * @description 读取当前 Git 跟踪文件列表，避免把 node_modules、dist 或运行产物纳入统计。
 * @returns Git 跟踪文件路径列表。
 */
function listTrackedFiles(): string[] {
  return execFileSync('git', ['ls-files'], { encoding: 'utf8' })
    .split('\n')
    .map((filePath) => filePath.trim())
    .filter(Boolean);
}

/**
 * @description 判断文件是否属于需要执行行数约束的源码/测试/文档。
 * @param filePath Git 跟踪文件路径。
 * @returns 是否需要检查。
 */
function shouldCheckFile(filePath: string): boolean {
  const extension = filePath.slice(filePath.lastIndexOf('.'));

  return (
    CHECKED_EXTENSIONS.has(extension) &&
    CHECKED_PREFIXES.some((prefix) => filePath.startsWith(prefix))
  );
}

/**
 * @description 统计文本文件行数。
 * @param filePath 文件路径。
 * @returns 行数。
 */
function countLines(filePath: string): number {
  const content = readFileSync(filePath, 'utf8');
  return content.length === 0 ? 0 : content.split('\n').length;
}

describe('repository maintainability constraints', () => {
  it('should keep source, test and docs files below the hard line limit', () => {
    const oversizedFiles = listTrackedFiles()
      .filter(shouldCheckFile)
      .map((filePath) => ({ filePath, lineCount: countLines(filePath) }))
      .filter(({ lineCount }) => lineCount > MAX_SOURCE_FILE_LINES);

    expect(oversizedFiles).toEqual([]);
  });
});
