import type { SearchEntry } from '../../domain/contracts.js';
import type { RuleBasedDocEntryContext } from '../rule-based-doc.js';
import {
  POSTGRES_SKIP_ENTRY_SLUGS,
  POSTGRES_SKIP_ENTRY_TYPES
} from './constants.js';
import {
  cleanPostgresHeadingName,
  resolvePostgresEntryName,
  resolvePostgresType
} from './metadata.js';
import { sanitizePostgresText } from './urls.js';

/**
 * @description 判断是否跳过 PostgreSQL 额外 entries。
 * @param context 条目上下文。
 * @param type entry 类型。
 * @returns 是否跳过。
 */
function shouldSkipPostgresAdditionalEntries(context: RuleBasedDocEntryContext, type: string | undefined): boolean {
  return (
    !type ||
    POSTGRES_SKIP_ENTRY_SLUGS.has(context.pagePath) ||
    POSTGRES_SKIP_ENTRY_TYPES.has(type) ||
    type.startsWith('Internals') ||
    type.startsWith('Tutorial') ||
    type.startsWith('Appendix')
  );
}

/**
 * @description PostgreSQL 额外 entry 前缀。
 * @param context 条目上下文。
 * @returns 前缀。
 */
function getPostgresAdditionalEntryPrefix(context: RuleBasedDocEntryContext): string {
  return resolvePostgresEntryName(context);
}

/**
 * @description 生成自定义 entry id，并写回来源节点方便页内跳转。
 * @param name entry 名称。
 * @returns id。
 */
function createPostgresEntryId(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9-_]/gu, (char) => String(char.charCodeAt(0)))
    .replace(/([a-z])([A-Z])/gu, '$1-$2')
    .toLowerCase()
    .replace(/-+/gu, '-')
    .replace(/^-|-$/gu, '');
}

/**
 * @description 收集 PostgreSQL heading entries。
 * @param context 条目上下文。
 * @param selector heading 选择器。
 * @returns entries。
 */
function collectPostgresHeadingEntries(context: RuleBasedDocEntryContext, selector: string): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const prefix = getPostgresAdditionalEntryPrefix(context);
  const type = resolvePostgresType(context);

  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    const name = cleanPostgresHeadingName(node.text());
    const id = node.attr('id') ?? node.parent().attr('id');

    if (!id || !name || ['Overview', 'Synopsis', 'Description'].includes(name)) {
      return;
    }

    entries.push({ name: `${prefix}: ${name}`, path: `${context.pagePath}#${id}`, type });
  });

  return entries;
}

/**
 * @description 收集 PostgreSQL 自定义 code/literal entries。
 * @param context 条目上下文。
 * @param selector 节点选择器。
 * @returns entries。
 */
function collectPostgresCustomEntries(context: RuleBasedDocEntryContext, selector: string): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const seenNames = new Set<string>();
  const prefix = getPostgresAdditionalEntryPrefix(context);
  const type = resolvePostgresType(context);

  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    let name = sanitizePostgresText(node.text())
      .replace(/\(.*?\)/gsu, '')
      .replace(/\[.*?\]/gsu, '')
      .replace(/\([^)]*$/u, '')
      .trim();

    if (!name) {
      return;
    }

    if (name.includes(' || ')) {
      name = '||';
    }

    const entryName = `${prefix}: ${name}`;

    if (seenNames.has(entryName)) {
      return;
    }

    seenNames.add(entryName);
    const id = createPostgresEntryId(name);
    node.attr('id', id);
    entries.push({ name: entryName, path: `${context.pagePath}#${id}`, type });
  });

  return entries;
}

/**
 * @description 收集 PostgreSQL 配置项 entries。
 * @param context 条目上下文。
 * @returns entries。
 */
function collectPostgresConfigEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = resolvePostgresType(context);

  return context.container
    .find('.variablelist dt[id]')
    .toArray()
    .flatMap((element) => {
      const node = context.$(element);
      const name = sanitizePostgresText(node.find('.varname').first().text());
      const id = node.attr('id');

      return name && id ? [{ name: `Config: ${name}`, path: `${context.pagePath}#${id}`, type }] : [];
    });
}

/**
 * @description 收集 PostgreSQL Data Types entries。
 * @param context 条目上下文。
 * @returns entries。
 */
function collectPostgresDataTypeEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const selector =
    context.pagePath === 'rangetypes'
      ? 'li > p > .type'
      : context.pagePath === 'datatype-textsearch'
        ? '.title > .type, .sect2 > .type'
        : '.table-contents td > .type, .calstable td > .type';

  return collectPostgresCustomEntries(context, selector);
}

/**
 * @description 收集 PostgreSQL SQL command clause entries。
 * @param context 条目上下文。
 * @returns entries。
 */
function collectPostgresCommandEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const type = resolvePostgresType(context);
  const prefix = getPostgresAdditionalEntryPrefix(context);

  context.container.find('.refsect2[id^="SQL"]').each((_index, element) => {
    const node = context.$(element);
    const heading = node.find('h3').first();

    if (!/[A-Z_-]+ Clause/u.test(heading.text())) {
      return;
    }

    const literal = sanitizePostgresText(heading.find('.literal').first().text());
    const id = node.attr('id');

    if (literal && id) {
      entries.push({ name: `${prefix} ... ${literal}`, path: `${context.pagePath}#${id}`, type });
    }
  });

  return entries;
}

/**
 * @description 收集 PostgreSQL 额外搜索 entries。
 * @param context 条目上下文。
 * @returns entries。
 */
export function collectPostgresEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = resolvePostgresType(context);

  if (shouldSkipPostgresAdditionalEntries(context, type)) {
    return [];
  }

  if (type?.includes('Configuration')) {
    return collectPostgresConfigEntries(context);
  }

  if (type === 'Data Types') {
    return collectPostgresDataTypeEntries(context);
  }

  if (type === 'Commands') {
    return collectPostgresCommandEntries(context);
  }

  if (context.pagePath === 'functions-xml') {
    return collectPostgresHeadingEntries(context, 'h3[id], .sect3[id] > h3');
  }

  const entries = collectPostgresHeadingEntries(context, 'h2[id], .sect2[id] > h2');

  if (context.pagePath === 'queries-union') {
    entries.push(...collectPostgresCustomEntries(context, 'p > .literal'));
  } else if (context.pagePath === 'queries-table-expressions') {
    entries.push(...collectPostgresHeadingEntries(context, 'h3[id], .sect3[id] > h3'));
    entries.push(...collectPostgresCustomEntries(context, 'dt > .literal'));
  } else if (context.pagePath === 'functions-admin') {
    entries.push(...collectPostgresCustomEntries(context, '.table td > p > code.function'));
  } else if (type?.startsWith('Functions')) {
    entries.push(
      ...collectPostgresCustomEntries(
        context,
        [
          '> .table td > code.literal',
          '> .table td > code.function',
          '> .table td > p > code.literal',
          '> .table td > p > code.function'
        ].join(', ')
      )
    );
  }

  return entries;
}
