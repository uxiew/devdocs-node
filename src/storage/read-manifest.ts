import { readFile } from 'node:fs/promises';
import path from 'node:path';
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
  const targetPath = path.join(rootDir, docId, 'manifest.json');

  try {
    const content = await readFile(targetPath, 'utf8');
    return JSON.parse(content) as ManifestArtifact;
  } catch {
    return null;
  }
}
