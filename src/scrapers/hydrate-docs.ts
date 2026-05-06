import type { DocDefinition } from '../domain/contracts.js';
import { readManifest } from '../storage/read-manifest.js';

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
    const manifest = await readManifest(outputDir, doc.id);

    hydratedDocs.push({
      ...doc,
      currentVersion: manifest?.version ?? doc.currentVersion
    });
  }

  return hydratedDocs;
}
