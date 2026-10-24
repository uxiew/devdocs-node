import { readdir } from 'node:fs/promises';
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
      .map((entry) => readDocMeta(outputDir, entry.name))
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
  const docs = await collectInstalledDocMetas(outputDir);
  const targetPath = path.join(outputDir, fileName);
  await writeContainedText(outputDir, fileName, JSON.stringify(docs, null, 2));

  return {
    path: targetPath,
    docs
  };
}
