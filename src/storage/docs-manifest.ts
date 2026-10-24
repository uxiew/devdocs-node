import { readdir } from 'node:fs/promises';
import { withCatalogLock } from './snapshots/lock.js';
import { readCommittedSnapshot } from './snapshots/receipt.js';
import { isMeta, readOptionalArtifact } from './artifact-json.js';
import { hasFileErrorCode, validateRelativePath, writeContainedText } from './safe-path.js';
import path from 'node:path';
import type { MetaArtifact } from '../domain/contracts.js';

/**
 * @description 中央 docs.json 的默认文件名。
 */
export const DOCS_MANIFEST_FILENAME = 'docs.json';

/**
 * @description 读取单个文档的 meta.json。
 * @param outputDir 文档输出根目录。
 * @param docId 文档目录名。
 * @returns 文档元信息；若不存在则返回 null。
 */
export async function readDocMeta(
  outputDir: string,
  docId: string
): Promise<MetaArtifact | null> {
  validateRelativePath(docId, false);
  return readOptionalArtifact(outputDir, `${docId}/meta.json`, isMeta);
}

/**
 * @description 枚举已安装文档的 meta 信息。
 * @param outputDir 文档输出根目录。
 * @returns 已存在 meta.json 的文档列表。
 */
export async function collectInstalledDocMetas(outputDir: string): Promise<MetaArtifact[]> {
  return withCatalogLock(outputDir, () => collectCommittedMetas(outputDir));
}

async function collectCommittedMetas(outputDir: string, requireVerified = false): Promise<MetaArtifact[]> {
  const entries = await readdir(outputDir, { withFileTypes: true }).catch(error => {
    if (hasFileErrorCode(error, 'ENOENT')) return [];
    throw error;
  });
  if (entries.some(entry => !entry.name.startsWith('.') && entry.isSymbolicLink())) {
    throw new Error('Refusing symbolic link in document catalog');
  }
  const metas = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(async (entry) => {
        // 损坏的旧 meta 仍必须报错，不能以没有完成凭据为由静默忽略。
        const legacyMeta = await readDocMeta(outputDir, entry.name);
        const snapshot = await readCommittedSnapshot(outputDir, entry.name);
        if (!snapshot && legacyMeta && requireVerified) {
          throw new Error(`Unverified legacy documentation: ${entry.name}; rebuild before replacing the catalog`);
        }
        return snapshot?.meta ?? null;
      })
  );

  return metas
    .filter((meta): meta is MetaArtifact => meta !== null)
    .sort((left, right) => left.slug.localeCompare(right.slug));
}

/**
 * @description 生成中央 docs.json。
 * @param outputDir 文档输出根目录。
 * @param fileName 输出文件名。
 * @returns 写入文件路径与聚合内容。
 */
export async function generateDocsManifest(
  outputDir: string,
  fileName = DOCS_MANIFEST_FILENAME
): Promise<{
  path: string;
  docs: MetaArtifact[];
}> {
  validateRelativePath(fileName);
  return withCatalogLock(outputDir, async () => {
    const docs = await collectCommittedMetas(outputDir, true);
    const targetPath = path.join(outputDir, fileName);
    await writeContainedText(outputDir, fileName, JSON.stringify(docs, null, 2));
    return { path: targetPath, docs };
  });
}
