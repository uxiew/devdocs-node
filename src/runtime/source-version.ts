import type { DocDefinition, Fetcher, SourceVersionOrigin } from '../domain/contracts.js';

/** latest 不是来源证据；配置声明与页面观测也必须区别记录。 */
export async function resolveSourceVersion(doc: DocDefinition, fetcher: Fetcher): Promise<{ version?: string; origin: SourceVersionOrigin }> {
  if (doc.sourceVersion !== undefined) return { version: doc.sourceVersion, origin: 'configured' };
  if (doc.resolveSourceVersion) {
    const version = await doc.resolveSourceVersion(fetcher);
    return { version, origin: version ? 'observed' : 'unknown' };
  }
  const configured = doc.release ?? doc.currentVersion;
  if (configured !== undefined) return { version: configured, origin: 'configured' };
  // 无新字段、无任何版本声明的旧自定义定义维持原行为；新定义应显式区分两个回调。
  if (!doc.resolveLatestVersion && doc.resolveVersion) {
    const version = await doc.resolveVersion(fetcher);
    return { version, origin: version ? 'legacy-resolver' : 'unknown' };
  }
  return { origin: 'unknown' };
}
