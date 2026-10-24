import type { DocDefinition } from '../domain/contracts.js';
import { readManifest } from '../storage/read-manifest.js';
import { withCatalogLock } from '../storage/snapshots/lock.js';
import { readCommittedSnapshot } from '../storage/snapshots/receipt.js';

/**
 * @description 用产物 manifest 回填文档定义的当前版本。
 * @param docs 文档定义列表。
 * @param outputDir 产物输出目录。
 * @returns 回填后的文档定义副本列表。
 */
export async function hydrateDocsWithManifest(
  docs: DocDefinition[],
  outputDir: string
): Promise<DocDefinition[]> {
  const hydratedDocs: DocDefinition[] = [];

  for (const doc of docs) {
    const installedVersion = await withCatalogLock(outputDir, async () => {
      const manifest = await readManifest(outputDir, doc.id);
      if (!manifest?.sourceVersionOrigin) return undefined;
      const snapshot = await readCommittedSnapshot(outputDir, doc.id);
      return snapshot && snapshot.buildId === manifest.buildId ? manifest.sourceVersion : undefined;
    });
    hydratedDocs.push({ ...doc, currentVersion: installedVersion ?? doc.currentVersion });
  }

  return hydratedDocs;
}
