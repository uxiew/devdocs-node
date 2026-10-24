import { mkdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { hasFileErrorCode, prepareContainedDirectory, readContainedText, validateRelativePath, writeContainedText } from '../safe-path.js';

/** 目录创建提供跨进程互斥；遗留锁不自动抢占，避免把仍在运行的任务误判为过期。 */
export async function acquireSnapshotLock(root: string, name: string, waitMs = 0): Promise<() => Promise<void>> {
  validateRelativePath(name, false);
  await prepareContainedDirectory(root, '.builds/locks');
  const relative = `.builds/locks/${name}`;
  const deadline = Date.now() + waitMs;
  while (true) {
    try { await mkdir(path.join(root, relative)); break; }
    catch (error) {
      if (!hasFileErrorCode(error, 'EEXIST')) throw error;
      if (Date.now() >= deadline) throw new Error(`Snapshot lock busy: ${name}; verify the owning run before recovery`);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }
  const token = randomUUID();
  try {
    await writeContainedText(root, `${relative}/owner.json`, JSON.stringify({ token, pid: process.pid, startedAt: new Date().toISOString() }));
  } catch (error) {
    await rm(path.join(root, relative), { recursive: true, force: true });
    throw error;
  }
  return async () => {
    const owner = JSON.parse(await readContainedText(root, `${relative}/owner.json`)) as { token?: string };
    if (owner.token !== token) throw new Error(`Snapshot lock ownership changed: ${name}`);
    await rm(path.join(root, relative), { recursive: true });
  };
}

/** 目录聚合与目录切换共用短锁，不能在两个 rename 之间生成缺页目录。 */
export async function withCatalogLock<T>(root: string, operation: () => Promise<T>): Promise<T> {
  const release = await acquireSnapshotLock(root, 'catalog', 10_000);
  try { return await operation(); }
  finally { await release(); }
}
