import type { SearchEntry } from '../domain/contracts.js';

/**
 * @description 统计索引条目的 type 分布。
 * @param entries 搜索索引条目。
 * @returns type 到条目数量的映射。
 */
export function summarizeEntryTypes(entries: SearchEntry[]): Record<string, number> {
  const types: Record<string, number> = {};

  for (const entry of entries) {
    const type = entry.type ?? 'unknown';
    types[type] = (types[type] ?? 0) + 1;
  }

  return Object.fromEntries(
    Object.entries(types).sort(([left], [right]) => left.localeCompare(right))
  );
}

