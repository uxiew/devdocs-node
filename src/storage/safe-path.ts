import { constants } from 'node:fs';
import { lstat, mkdir, open, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

/** 产物使用相对路径；docId 只允许一个目录名。 */
export function validateRelativePath(value: string, nested = true): void {
  if (!value || value.includes('\0') || value.includes('\\') || path.posix.isAbsolute(value) ||
      path.win32.isAbsolute(value) || /^[a-z]:/i.test(value) ||
      (!nested && value.includes('/')) || value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error(`Invalid relative path: ${value}`);
  }
}

/** 调用方选择的 root 可以是符号链接，但它下面的所有路径组件均不得是符号链接。 */
async function inspectPath(root: string, relative: string, createParents: boolean, directory = false): Promise<string> {
  validateRelativePath(relative);
  const parts = relative.split('/');
  let current = path.resolve(root);
  if (createParents) await mkdir(current, { recursive: true });
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const parent = directory || index < parts.length - 1;
    if (createParents && parent) {
      try { await mkdir(current); }
      catch (error) { if (!hasFileErrorCode(error, 'EEXIST')) throw error; }
    }
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink()) throw new Error(`Refusing symbolic link in path: ${relative}`);
      if (parent && !info.isDirectory()) throw new Error(`Path component is not a directory: ${relative}`);
      if (!parent && !info.isFile()) {
        throw Object.assign(new Error(`Path is not a regular file: ${relative}`), {
          code: info.isDirectory() ? 'EISDIR' : 'EINVAL'
        });
      }
    } catch (error) {
      if (createParents && !parent && hasFileErrorCode(error, 'ENOENT')) continue;
      throw error;
    }
  }
  return current;
}

/** CLI 派生出的缓存/任务目录仍须受最初的输出根目录约束。 */
export async function prepareContainedDirectory(root: string, relative: string): Promise<string> {
  return inspectPath(root, relative, true, true);
}

/** 检查已有目录，不把缺失目录自动创建成已安装文档。 */
export async function inspectContainedDirectory(root: string, relative: string): Promise<string> {
  return inspectPath(root, relative, false, true);
}

/** 只匹配真正的文件系统错误，不能把权限或 JSON 损坏当作缺失。 */
export function hasFileErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

/** 读取被限制在 root 下的普通文件；O_NOFOLLOW 再次保护最终文件组件。 */
export async function readContainedBuffer(root: string, relative: string): Promise<Buffer> {
  const target = await inspectPath(root, relative, false);
  const file = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (!(await file.stat()).isFile()) {
      throw Object.assign(new Error(`Path is not a regular file: ${relative}`), { code: 'EISDIR' });
    }
    return await file.readFile();
  } finally { await file.close(); }
}

export async function readContainedText(root: string, relative: string): Promise<string> {
  return (await readContainedBuffer(root, relative)).toString('utf8');
}

/** 单文件替换避免截断旧文件或写入硬链接目标；这不是整份文档的快照事务。 */
export async function writeContainedText(root: string, relative: string, content: string): Promise<void> {
  const target = await inspectPath(root, relative, true);
  const temporary = path.join(path.dirname(target), `.${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx');
  try {
    try { await file.writeFile(content, 'utf8'); }
    finally { await file.close(); }
    await inspectPath(root, relative, false).catch(error => {
      if (!hasFileErrorCode(error, 'ENOENT')) throw error;
    });
    await rename(temporary, target);
  } finally { await rm(temporary, { force: true }); }
}
