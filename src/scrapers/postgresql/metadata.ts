import { load } from 'cheerio';
import type { SearchEntry } from '../../domain/contracts.js';
import type { RuleBasedDocEntryContext, RuleBasedDocPageContext } from '../rule-based-doc.js';
import {
  POSTGRES_INTERNAL_TYPES,
  POSTGRES_PREPEND_TYPES,
  POSTGRES_REPLACE_NAMES,
  POSTGRES_REPLACE_TYPES,
  POSTGRES_START_PATHS
} from './constants.js';
import { sanitizePostgresText } from './urls.js';

/**
 * @description PostgreSQL navigation metadata extracted from a page.
 */
interface PostgresMetadata {
  upPath?: string;
  chapterName?: string;
  appendixName?: string;
}

/**
 * @description 从原始 PostgreSQL HTML 读取导航元数据。
 * @param html 原始 HTML。
 * @returns 导航元数据。
 */
function extractPostgresMetadata(html: string): PostgresMetadata {
  const $ = load(html);
  const upPath = $('#docContent .navheader a[accesskey="u"], #docContent .navheader a[accesskey="U"]')
    .first()
    .attr('href');
  const metadata: PostgresMetadata = { upPath };

  $('#docContent .navheader td[align="center"], #docContent .navheader th[align="center"]').each((_index, element) => {
    const text = sanitizePostgresText($(element).text());
    const chapter = text.match(/^Chapter (\d+)\. (.+)$/u);
    const appendix = text.match(/^Appendix ([A-Z])\. (.+)$/u);

    if (chapter) {
      metadata.chapterName = chapter[2]?.trim();
    } else if (appendix) {
      metadata.appendixName = appendix[2]?.trim();
    }
  });

  return metadata;
}

/**
 * @description 清理 PostgreSQL heading 名称，贴近原版 EntriesFilter。
 * @param name 原始 heading。
 * @returns 清理后的名称。
 */
export function cleanPostgresHeadingName(name: string): string {
  return sanitizePostgresText(name)
    .replace(/Chapter /gu, '')
    .replace(/^[\d.\s]+/u, '')
    .replace(/Appendix /gu, '')
    .replace(/^[A-Z]\.[\d.\s]*/u, '')
    .replace(/Using /gu, '')
    .replace(/^The /u, '')
    .replace(/ \(Common Table Expressions\)/u, '');
}

/**
 * @description 将 PostgreSQL h1 或 title 转为基础名称。
 * @param context 页面上下文。
 * @returns 基础名称。
 */
export function getPostgresBaseName(context: RuleBasedDocPageContext): string {
  const title = context.container.find('h1').first().text() || context.$('title').first().text();

  return cleanPostgresHeadingName(title.replace(/^PostgreSQL:\s*Documentation:\s*\d+:\s*/u, ''));
}

/**
 * @description 解析 PostgreSQL 页面所属类型。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
export function resolvePostgresType(context: RuleBasedDocEntryContext): string | undefined {
  const slug = context.pagePath;
  const metadata = extractPostgresMetadata(context.html);

  if (POSTGRES_START_PATHS.includes(`${slug}.html`)) {
    return slug === 'reference' ? 'Reference' : undefined;
  }

  if (metadata.upPath === 'sql-commands.html') {
    return 'Commands';
  }

  if (metadata.upPath === 'appendixes.html') {
    return 'Appendixes';
  }

  if (metadata.upPath?.startsWith('reference-')) {
    return 'Applications';
  }

  if (metadata.chapterName) {
    const baseName = getPostgresBaseName(context);
    const functionMatch = baseName.match(/^(?!Form|Seq|Set|Enum|Comp)(.+) Func/u);
    let type = metadata.chapterName.replace(/^SQL /u, '');

    if (type.startsWith('Func') && functionMatch?.[1]) {
      return `Functions: ${functionMatch[1]}`;
    }

    type = POSTGRES_REPLACE_TYPES.get(type) ?? type;

    if (POSTGRES_INTERNAL_TYPES.has(type)) {
      type = `Internals: ${type}`;
    }

    if (slug.startsWith('tutorial')) {
      type = `Tutorial: ${type}`;
    }

    return type;
  }

  return metadata.appendixName ? `Appendix: ${metadata.appendixName}` : undefined;
}

/**
 * @description 解析 PostgreSQL entry 名称。
 * @param context 页面上下文。
 * @returns entry 名称。
 */
export function resolvePostgresEntryName(context: RuleBasedDocEntryContext): string {
  const baseName = getPostgresBaseName(context);
  const metadata = extractPostgresMetadata(context.html);
  const type = resolvePostgresType(context);
  const headingLevel = sanitizePostgresText(context.container.find('h1').first().text()).match(/\d+(?=\.)/gu)?.at(-1);

  if (type?.startsWith('Tutorial')) {
    return headingLevel ? `${headingLevel}. ${baseName}` : baseName;
  }

  if ((baseName === 'Overview' || baseName === 'Introduction') && metadata.chapterName) {
    return metadata.chapterName;
  }

  if (type && (POSTGRES_PREPEND_TYPES.has(type) || type.startsWith('Internals'))) {
    return `${type.replace(/^Internals: /u, '')}: ${baseName}`;
  }

  return POSTGRES_REPLACE_NAMES.get(baseName) ?? baseName.trim();
}

/**
 * @description 解析 PostgreSQL 默认 root entry。
 * @param context 条目上下文。
 * @returns root entry 或 null。
 */
export function resolvePostgresRootEntry(context: RuleBasedDocEntryContext): SearchEntry | null {
  const type = resolvePostgresType(context);

  if (!type) {
    return null;
  }

  return {
    name: context.pagePath === 'reference' ? 'PostgreSQL' : resolvePostgresEntryName(context),
    path: context.pagePath,
    type,
    description: context.description
  };
}
