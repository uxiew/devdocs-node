import { isManifest, readOptionalArtifact } from './artifact-json.js';
import { validateRelativePath } from './safe-path.js';
import type { ManifestArtifact } from '../domain/contracts.js';

/**
 * @description 读取单个文档的 manifest。
 * @param rootDir 产物根目录。
 * @param docId 文档唯一标识。
 * @returns 解析后的 manifest；不存在时返回 null。
 */
export async function readManifest(
  rootDir: string,
  docId: string
): Promise<ManifestArtifact | null> {
  validateRelativePath(docId, false);
  return readOptionalArtifact(rootDir, `${docId}/manifest.json`, isManifest);
}
