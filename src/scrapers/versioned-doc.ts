import type { DocDefinition } from '../domain/contracts.js';

/**
 * @description 版本化文档变体配置。
 */
export interface VersionedDocVariant
  extends Partial<Omit<DocDefinition, 'id' | 'slug' | 'version'>> {
  version: string;
  id?: string;
  slug?: string;
}

/**
 * @description 生成与原版 DevDocs 相近的版本 slug。
 * @param version 原始版本字符串。
 * @returns 规范化后的版本 slug。
 */
export function toVersionSlug(version: string): string {
  return version
    .toLowerCase()
    .replace(/\+/g, 'p')
    .replace(/#/g, 's')
    .replace(/[^a-z0-9_.]/g, '_');
}

/**
 * @description 基于基础文档定义生成单个版本化文档定义。
 * @param baseDoc 基础文档定义。
 * @param variant 版本变体配置。
 * @returns 可直接注册和运行的版本化文档定义。
 */
export function createVersionedDoc(
  baseDoc: DocDefinition,
  variant: VersionedDocVariant
): DocDefinition {
  const versionSlug = toVersionSlug(variant.version);
  const baseSlug = baseDoc.slug ?? baseDoc.id;
  const baseId = baseDoc.baseId ?? baseDoc.id;

  const fixedRelease = variant.release ?? variant.currentVersion;

  return {
    ...baseDoc,
    ...variant,
    sourceVersion: variant.sourceVersion ?? fixedRelease ?? baseDoc.sourceVersion,
    currentVersion: variant.currentVersion ?? fixedRelease ?? baseDoc.currentVersion,
    resolveSourceVersion: variant.resolveSourceVersion ?? (fixedRelease ? undefined : baseDoc.resolveSourceVersion),
    resolveLatestVersion: variant.resolveLatestVersion ?? variant.resolveVersion ?? baseDoc.resolveLatestVersion ?? baseDoc.resolveVersion,
    resolveVersion:
      variant.resolveVersion ??
      (fixedRelease ? async () => fixedRelease : baseDoc.resolveVersion),
    id: variant.id ?? `${baseDoc.id}~${versionSlug}`,
    baseId,
    slug: variant.slug ?? `${baseSlug}~${versionSlug}`,
    version: variant.version
  };
}

/**
 * @description 批量生成版本化文档定义列表。
 * @param baseDoc 基础文档定义。
 * @param variants 版本变体列表。
 * @returns 版本化文档定义列表。
 */
export function createVersionedDocs(
  baseDoc: DocDefinition,
  variants: VersionedDocVariant[]
): DocDefinition[] {
  return variants.map((variant) => createVersionedDoc(baseDoc, variant));
}
