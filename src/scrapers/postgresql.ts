import { load } from 'cheerio';
import type { DocDefinition, Fetcher, LinkDiscoveryContext, SearchEntry } from '../domain/contracts.js';
import { collectScopedInternalLinks } from '../html-core/links.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const POSTGRES_VERSION = '18';
const POSTGRES_RELEASE = '18.3';
const POSTGRES_BASE_URL = `https://www.postgresql.org/docs/${POSTGRES_VERSION}/`;
const POSTGRES_ATTRIBUTION = [
  '&copy; 1996&ndash;2026 The PostgreSQL Global Development Group',
  'Licensed under the PostgreSQL License.'
].join('<br>');
const POSTGRES_START_PATHS = [
  'reference.html',
  'sql.html',
  'admin.html',
  'internals.html',
  'appendixes.html',
  'tutorial.html'
];
const POSTGRES_SKIP_PATHS = new Set([
  'index.html',
  'ddl-others.html',
  'functions-event-triggers.html',
  'functions-trigger.html',
  'textsearch-migration.html',
  'supported-platforms.html',
  'error-message-reporting.html',
  'error-style-guide.html',
  'plhandler.html',
  'sourcerepo.html',
  'git.html',
  'bug-reporting.html',
  'client-interfaces.html'
]);
const POSTGRES_SKIP_PREFIXES = [
  'install',
  'regress',
  'protocol',
  'source',
  'nls',
  'fdw',
  'tablesample',
  'custom-scan',
  'bki',
  'release',
  'contrib-prog',
  'external',
  'docguide',
  'features',
  'unsupported-features'
];
const POSTGRES_REPLACE_NAMES = new Map([
  ['Sorting Rows', 'ORDER BY'],
  ['Select Lists', 'SELECT Lists'],
  ['Comparison Functions and Operators', 'Comparisons'],
  ['Data Type Formatting Functions', 'Formatting Functions'],
  ['Enum Support Functions', 'Enum Functions'],
  ['Row and Array Comparisons', 'Array Comparisons'],
  ['Sequence Manipulation Functions', 'Sequence Functions'],
  ['System Administration Functions', 'Administration Functions'],
  ['System Information Functions', 'Information Functions']
]);
const POSTGRES_PREPEND_TYPES = new Set([
  'Type Conversion',
  'Full Text Search',
  'Performance Tips',
  'Server Configuration',
  'Monitoring'
]);
const POSTGRES_REPLACE_TYPES = new Map([
  ['Routine Database Maintenance Tasks', 'Maintenance'],
  ['High Availability, Load Balancing, and Replication', 'High Availability'],
  ['Monitoring Database Activity', 'Monitoring'],
  ['Monitoring Disk Usage', 'Monitoring'],
  ['Reliability and the Write-Ahead Log', 'Write-Ahead Log'],
  ['Overview of PostgreSQL Internals', 'Internals'],
  ['System Catalogs', 'Internals: Catalogs'],
  ['How the Planner Uses Statistics', 'Internals'],
  ['Index Access Method Interface Definition', 'Index Access Method'],
  ['Database Physical Storage', 'Physical Storage']
]);
const POSTGRES_INTERNAL_TYPES = new Set([
  'Genetic Query Optimizer',
  'Index Access Method',
  'GiST Indexes',
  'SP-GiST Indexes',
  'GIN Indexes',
  'BRIN Indexes',
  'Physical Storage'
]);
const POSTGRES_SKIP_ENTRY_SLUGS = new Set(['config-setting', 'applevel-consistency']);
const POSTGRES_SKIP_ENTRY_TYPES = new Set([
  'Localization',
  'Type Conversion',
  'Full Text Search',
  'Performance Tips',
  'Client Authentication',
  'Managing Databases',
  'Maintenance',
  'Backup and Restore',
  'High Availability',
  'Monitoring'
]);

interface PostgresMetadata {
  upPath?: string;
  chapterName?: string;
  appendixName?: string;
}

/**
 * @description 清理 PostgreSQL 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizePostgresText(text: string): string {
  return text.replace(/#/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description PostgreSQL URL 到相对 HTML 路径。
 * @param url 页面 URL。
 * @returns 相对 HTML 路径。
 */
function getPostgresRelativePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(POSTGRES_BASE_URL).pathname;

  return parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/docs\/(?:current|\d+)\//u, '').replace(/^\/+/, '');
}

/**
 * @description PostgreSQL URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getPostgresPagePath(url: string): string {
  return getPostgresRelativePath(url).replace(/\.html$/u, '').replace(/^\/+|\/+$/gu, '') || 'reference';
}

/**
 * @description 规范化 PostgreSQL URL，去掉 hash/search 并固定到当前迁移版本。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizePostgresUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/^\/docs\/current\//u, `/docs/${POSTGRES_VERSION}/`);

  if (parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}index.html`;
  }

  return parsed.toString();
}

/**
 * @description 判断 PostgreSQL URL 是否应该抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitPostgresUrl(url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(POSTGRES_BASE_URL);
  const relativePath = getPostgresRelativePath(url);

  return (
    parsed.origin === base.origin &&
    parsed.pathname.startsWith(base.pathname) &&
    relativePath.endsWith('.html') &&
    !POSTGRES_SKIP_PATHS.has(relativePath) &&
    !POSTGRES_SKIP_PREFIXES.some((prefix) => relativePath.startsWith(prefix))
  );
}

/**
 * @description 只从原版 root/initial pages 发现 PostgreSQL 链接，避免子页面继续扩散。
 * @param context 链接发现上下文。
 * @returns 待抓取链接。
 */
function discoverPostgresLinks(context: LinkDiscoveryContext): string[] {
  const relativePath = getPostgresRelativePath(context.url);

  if (!POSTGRES_START_PATHS.includes(relativePath)) {
    return [];
  }

  return collectScopedInternalLinks(context.$, context.doc, context.url, '#docContent a[href]');
}

/**
 * @description 解除包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapPostgresNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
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
function cleanPostgresHeadingName(name: string): string {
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
function getPostgresBaseName(context: RuleBasedDocPageContext): string {
  const title = context.container.find('h1').first().text() || context.$('title').first().text();

  return cleanPostgresHeadingName(title.replace(/^PostgreSQL:\s*Documentation:\s*\d+:\s*/u, ''));
}

/**
 * @description 解析 PostgreSQL 页面所属类型。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
function resolvePostgresType(context: RuleBasedDocEntryContext): string | undefined {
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
function resolvePostgresEntryName(context: RuleBasedDocEntryContext): string {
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
function collectPostgresEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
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

/**
 * @description 清理 PostgreSQL admonition/caution 表格。
 * @param context 页面上下文。
 */
function cleanPostgresAdmonitions(context: RuleBasedDocPageContext): void {
  context.container.find('div.caution table.caution').each((_index, element) => {
    const table = context.$(element);
    const parent = table.parent();
    const title = sanitizePostgresText(table.find('.c2, .c3, .c4, .c5').first().text()) || 'Caution';
    const paragraphs = table.find('p');

    table.replaceWith(paragraphs);
    const first = parent.children().first();
    first.html(`<strong>${title}:</strong> ${first.html() ?? ''}`);
    parent[0]!.tagName = 'blockquote';
  });

  context.container.find('div.note, div.important, div.tip, div.caution').each((_index, element) => {
    const node = context.$(element);

    if (node.find('blockquote').length) {
      node.replaceWith(node.contents());
    } else {
      element.tagName = 'blockquote';
    }
  });
}

/**
 * @description 清洗 PostgreSQL 文档主体。
 * @param context 页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanPostgresContainer(context: RuleBasedDocPageContext) {
  if (context.pagePath === 'reference') {
    context.container.html('<h1>PostgreSQL</h1>');
    return context.container;
  }

  context.container.find('.navheader, hr, .navfooter a[accesskey="H"], .navfooter').remove();

  if (!context.container.find('h1').length) {
    const heading = context.container.find('.refnamediv h2, .titlepage h2').first();

    if (heading.length) {
      heading[0]!.tagName = 'h1';
    }
  }

  context.container.find('a[name]').each((_index, element) => {
    const node = context.$(element);
    const name = node.attr('name');
    const next = node.next();

    if (name && next.length) {
      next.attr('id', next.attr('id') ?? name);
    } else if (name) {
      node.parent().attr('id', node.parent().attr('id') ?? name);
    }

    node.replaceWith(node.contents());
  });
  unwrapPostgresNodes(
    context,
    [
      'div.sect1',
      '.refentry',
      '.refnamediv',
      '.refentrytitle',
      '.refsynopsisdiv',
      'pre > kbd',
      'tt > code',
      'h1 > tt',
      '> .chapter',
      '.appendix',
      '.titlepage',
      'div:not([class]):not([id])',
      'br',
      'a.indexterm',
      'acronym',
      '.productname',
      'div.itemizedlist',
      'span.sect2',
      'span.application',
      'em.replaceable',
      'span.term'
    ].join(', ')
  );
  cleanPostgresAdmonitions(context);
  context.container.find('table').removeAttr('border').removeAttr('width').removeAttr('cellspacing').removeAttr('cellpadding');
  context.container.find('td').removeAttr('valign');
  context.container.find('.sect2 > h3').each((_index, element) => {
    element.tagName = 'h2';
  });
  context.container.find('.sect3 > h4').each((_index, element) => {
    element.tagName = 'h3';
  });
  context.container.find('tt').each((_index, element) => {
    element.tagName = 'code';
  });
  context.container.find('.refsynopsisdiv > p').each((_index, element) => {
    const node = context.$(element);
    element.tagName = 'pre';
    node.text(node.text());
  });
  unwrapPostgresNodes(context, 'pre code, pre span, pre i, pre samp, code code, code span');
  context.container.find('code').each((_index, element) => {
    const node = context.$(element);
    node.html((node.html() ?? '').replace(/\s*\n\s*/gu, ' '));
  });
  context.container.find('pre.synopsis, pre.programlisting').attr('data-language', 'sql');
  context.container.find('h1, ul, li, pre').removeAttr('class').removeAttr('style');
  context.container.find('.id_link').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, '#docContent a[href]', {
    pathResolver: (_doc, url) => getPostgresPagePath(url)
  });

  return context.container;
}

/**
 * @description 解析 PostgreSQL 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolvePostgresTitle(context: RuleBasedDocPageContext): string {
  return sanitizePostgresText(context.container.find('h1').first().text()) || 'PostgreSQL';
}

/**
 * @description 解析 PostgreSQL 默认 root entry。
 * @param context 条目上下文。
 * @returns root entry 或 null。
 */
function resolvePostgresRootEntry(context: RuleBasedDocEntryContext): SearchEntry | null {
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

/**
 * @description 获取 PostgreSQL 当前 release。
 * @param fetcher 远程获取器。
 * @returns 当前 release。
 */
async function resolvePostgresVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://www.postgresql.org/docs/current/index.html');
  const $ = load(html);
  const label = sanitizePostgresText($('#docContent h1, #pgContentWrap h1.title, title').first().text());

  return label.match(/PostgreSQL\s+([0-9.]+)/u)?.[1] ?? undefined;
}

/**
 * @description PostgreSQL 文档定义，迁移原版 `postgresql.rb`。
 */
export const postgresqlDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'postgresql',
  name: 'PostgreSQL',
  slug: 'postgresql',
  type: 'postgres',
  baseUrl: POSTGRES_BASE_URL,
  startUrls: POSTGRES_START_PATHS.map((path) => `${POSTGRES_BASE_URL}${path}`),
  currentVersion: POSTGRES_RELEASE,
  release: POSTGRES_RELEASE,
  attribution: POSTGRES_ATTRIBUTION,
  runExpectations: {
    minPageCount: 500,
    minEntryCount: 1000,
    requiredPaths: ['reference', 'sql-select', 'functions-string', 'runtime-config'],
    requiredTypes: ['Commands', 'Functions: String', 'Server Configuration'],
    requiredAttributionIncludes: ['PostgreSQL License']
  },
  links: {
    home: 'https://www.postgresql.org/',
    code: 'https://git.postgresql.org/gitweb/?p=postgresql.git'
  },
  canonicalizeUrl: canonicalizePostgresUrl,
  shouldVisit: shouldVisitPostgresUrl,
  discoverLinks: discoverPostgresLinks,
  resolveVersion: resolvePostgresVersion,
  transform: {
    container: ({ $ }) => $('#docContent').first(),
    pathResolver: (_doc, url) => getPostgresPagePath(url),
    cleanHtml: cleanPostgresContainer,
    titleResolver: resolvePostgresTitle,
    entryType: resolvePostgresType,
    rootEntryResolver: resolvePostgresRootEntry,
    collectEntries: collectPostgresEntries
  }
});
