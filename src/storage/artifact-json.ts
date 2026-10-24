import type { ManifestArtifact, MetaArtifact, SearchEntry } from '../domain/contracts.js';
import { hasFileErrorCode, readContainedText } from './safe-path.js';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string { return typeof value === 'string' && value.length > 0; }
function count(value: unknown): boolean { return Number.isSafeInteger(value) && (value as number) >= 0; }
function strings(value: Record<string, unknown>, fields: string[]): boolean {
  return fields.every(field => value[field] === undefined || typeof value[field] === 'string');
}
function links(value: unknown): boolean {
  return value === undefined || (record(value) && strings(value, ['home', 'code']));
}

export function isManifest(value: unknown): value is ManifestArtifact {
  return record(value) && ['id', 'name', 'baseUrl', 'generatedAt'].every(field => text(value[field])) &&
    count(value.pageCount) && count(value.entryCount) && strings(value, ['buildId', 'version', 'sourceVersion', 'attribution']) &&
    (value.sourceVersionOrigin === undefined || ['configured', 'observed', 'legacy-resolver', 'unknown'].includes(String(value.sourceVersionOrigin))) && links(value.links);
}
export function isMeta(value: unknown): value is MetaArtifact {
  return record(value) && text(value.name) && text(value.slug) && count(value.mtime) && count(value.db_size) &&
    strings(value, ['type', 'version', 'attribution', 'release', 'alias']) && links(value.links);
}
export function isSearchIndex(value: unknown): value is SearchEntry[] {
  return Array.isArray(value) && value.every(entry => record(entry) && text(entry.name) && text(entry.path) &&
    strings(entry, ['type', 'description']));
}

/** 缺失与损坏必须区分；类型断言不能替代磁盘 JSON 的运行时校验。 */
export async function readOptionalArtifact<T>(root: string, relative: string, validate: (value: unknown) => value is T): Promise<T | null> {
  let content: string;
  try { content = await readContainedText(root, relative); }
  catch (error) {
    if (hasFileErrorCode(error, 'ENOENT')) return null;
    throw error;
  }
  let value: unknown;
  try { value = JSON.parse(content); }
  catch (error) { throw new Error(`Invalid artifact JSON: ${relative}`, { cause: error }); }
  if (!validate(value)) throw new Error(`Invalid artifact schema: ${relative}`);
  return value;
}
