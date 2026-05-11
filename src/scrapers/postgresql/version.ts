import { load } from 'cheerio';
import type { Fetcher } from '../../domain/contracts.js';
import { sanitizePostgresText } from './urls.js';

/**
 * @description 获取 PostgreSQL 当前 release。
 * @param fetcher 远程获取器。
 * @returns 当前 release。
 */
export async function resolvePostgresVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://www.postgresql.org/docs/current/index.html');
  const $ = load(html);
  const label = sanitizePostgresText($('#docContent h1, #pgContentWrap h1.title, title').first().text());

  return label.match(/PostgreSQL\s+([0-9.]+)/u)?.[1] ?? undefined;
}
