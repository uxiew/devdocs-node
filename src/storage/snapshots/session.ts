import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import type { ArtifactWriteSession, ArtifactWriter } from '../../domain/contracts.js';
import { prepareContainedDirectory, validateRelativePath, writeContainedText } from '../safe-path.js';
import { acquireSnapshotLock } from './lock.js';
import { createSnapshotReceipt, existingDocDirectory } from './receipt.js';

/** 构建只写 candidate；提升失败恢复 previous，异常恢复失败时保留备份与锁。 */
export async function beginFileSnapshot(
  root: string,
  docId: string,
  createWriter: (candidateRoot: string, buildId: string) => ArtifactWriter
): Promise<ArtifactWriteSession> {
  validateRelativePath(docId, false);
  if (docId.startsWith('.')) throw new Error('Managed document ids cannot use hidden control directories');
  const releaseDoc = await acquireSnapshotLock(root, `doc-${docId}`);
  const id = randomUUID();
  const relative = `.builds/attempts/${docId}/${id}`;
  let state: 'staged' | 'committed' | 'discarded' | 'recovery_required' = 'staged';
  const candidateRoot = path.join(root, relative, 'candidate');
  const previousRoot = path.join(root, relative, 'previous');
  const active = path.join(root, docId);
  const journal = (status: string) => writeContainedText(root, `${relative}/journal.json`, JSON.stringify({ docId, buildId: id, status }, null, 2));
  try {
    await existingDocDirectory(root, docId);
    await prepareContainedDirectory(root, `.builds/attempts/${docId}`);
    await mkdir(path.join(root, relative));
    await prepareContainedDirectory(root, `${relative}/candidate`);
    await journal('staged');
  } catch (error) { await releaseDoc(); throw error; }

  return {
    id,
    writer: createWriter(candidateRoot, id),
    publishedPath(stagedPath) {
      const relativePath = path.relative(path.resolve(candidateRoot), path.resolve(stagedPath)).split(path.sep).join('/');
      validateRelativePath(relativePath);
      if (!relativePath.startsWith(`${docId}/`)) throw new Error('Snapshot output belongs to another document');
      return path.join(root, relativePath);
    },
    async commit() {
      if (state !== 'staged') throw new Error(`Cannot commit snapshot in state: ${state}`);
      await createSnapshotReceipt(candidateRoot, docId, id);
      const releaseCatalog = await acquireSnapshotLock(root, 'catalog', 10_000);
      let movedPrevious = false;
      let installed = false;
      let recoveryRequired = false;
      try {
        await prepareContainedDirectory(root, `${relative}/previous`);
        await journal('promoting');
        if (await existingDocDirectory(root, docId)) {
          await rename(active, path.join(previousRoot, docId));
          movedPrevious = true;
        }
        await rename(path.join(candidateRoot, docId), active);
        installed = true;
        await journal('committed');
        state = 'committed';
      } catch (error) {
        try {
          if (installed) await rename(active, path.join(candidateRoot, docId));
          if (movedPrevious) await rename(path.join(previousRoot, docId), active);
          await journal('rolled_back');
        } catch (recoveryError) {
          state = 'recovery_required';
          recoveryRequired = true;
          await journal(state).catch(() => {});
          throw new AggregateError([error, recoveryError], `Snapshot recovery required: ${relative}; backups and locks retained`);
        }
        throw error;
      } finally {
        if (state === 'committed') {
          await releaseCatalog().catch(error => console.warn('Snapshot committed; catalog lock cleanup failed', error));
        } else if (!recoveryRequired) await releaseCatalog();
      }
      // previous 保留为最近一次替换的恢复依据；不删除来源不明或历史运行目录。
      await releaseDoc().catch(error => console.warn('Snapshot committed; document lock cleanup failed', error));
    },
    async rollback() {
      if (state === 'committed' || state === 'discarded' || state === 'recovery_required') return;
      await rm(path.join(root, relative), { recursive: true, force: true });
      state = 'discarded';
      await releaseDoc();
    }
  };
}
