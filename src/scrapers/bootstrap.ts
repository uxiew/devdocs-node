import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const BOOTSTRAP_RELEASE = '5.3.8';
const BOOTSTRAP_DOCS_VERSION = '5.3';
const BOOTSTRAP_BASE_URL = `https://getbootstrap.com/docs/${BOOTSTRAP_DOCS_VERSION}/`;
const BOOTSTRAP_ROOT_PATH = 'getting-started/introduction';
const BOOTSTRAP_ATTRIBUTION = [
  '&copy; 2011&ndash;2026 The Bootstrap Authors.',
  'Code licensed under the MIT License.',
  'Documentation licensed under the Creative Commons Attribution License v3.0.'
].join('<br>');
const BOOTSTRAP_SKIP_PREFIXES = ['about/'];

/**
 * @description 清理 Bootstrap 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeBootstrapText(text: string): string {
  return text.replace(/#$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 Bootstrap 分区 slug 转为 DevDocs 类型名。
 * @param slug URL 第一段。
 * @returns 类型名。
 */
function titleizeBootstrapSection(slug: string): string {
  return slug
    .split('-')
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

/**
 * @description Bootstrap URL 到相对文档路径。
 * @param url 页面 URL。
 * @returns 相对路径。
 */
function getBootstrapRelativePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(BOOTSTRAP_BASE_URL).pathname;

  return parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length).replace(/^\/+|\/+$/gu, '')
    : parsed.pathname.replace(/^\/docs\/[^/]+\//u, '').replace(/^\/+|\/+$/gu, '');
}

/**
 * @description Bootstrap URL 到输出页面路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getBootstrapPagePath(url: string): string {
  const relativePath = getBootstrapRelativePath(url).replace(/\/index$/u, '');

  return relativePath || BOOTSTRAP_ROOT_PATH;
}

/**
 * @description 规范化 Bootstrap URL，保留原版 trailing slash 行为并修复已知重复路径。
 * @param url 原始 URL。
 * @returns 规范化 URL。
 */
function canonicalizeBootstrapUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/\/components\/breadcrumb\/\/+$/u, '/components/breadcrumb/');

  if (parsed.pathname === `/docs/${BOOTSTRAP_DOCS_VERSION}` || parsed.pathname === `/docs/${BOOTSTRAP_DOCS_VERSION}/`) {
    parsed.pathname = `/docs/${BOOTSTRAP_DOCS_VERSION}/${BOOTSTRAP_ROOT_PATH}/`;
  }

  if (!parsed.pathname.endsWith('/') && !/\.[a-z0-9]+$/iu.test(parsed.pathname)) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Bootstrap URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitBootstrapUrl(url: string): boolean {
  const parsed = new URL(url);
  const base = new URL(BOOTSTRAP_BASE_URL);
  const relativePath = getBootstrapRelativePath(url);

  return (
    parsed.origin === base.origin &&
    parsed.pathname.startsWith(base.pathname) &&
    relativePath.length > 0 &&
    !BOOTSTRAP_SKIP_PREFIXES.some((prefix) => relativePath.startsWith(prefix))
  );
}

/**
 * @description 生成 Bootstrap 表格 entry 的稳定锚点。
 * @param name entry 名称。
 * @param suffix entry 后缀。
 * @returns HTML id。
 */
function createBootstrapEntryId(name: string, suffix: string): string {
  return `${name}-${suffix}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
}

/**
 * @description 规整 Bootstrap 代码块为 DevDocs 可消费的 pre[data-language]。
 * @param context 页面上下文。
 * @param content 内容容器。
 */
function normalizeBootstrapCodeBlocks(
  context: RuleBasedDocPageContext,
  content: RuleBasedDocPageContext['container']
): void {
  content.find('.highlight').each((_index, element) => {
    const node = context.$(element);
    const pre = node.find('pre').first();
    const code = node.find('code').first();
    const language =
      pre.attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      code.attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      code.attr('data-lang') ??
      'text';

    element.tagName = 'pre';
    node.text((code.length ? code.text() : node.text()).trim());
    node.attr('data-language', language);
    node.removeAttr('class');
  });

  content.find('.bd-code-snippet').each((_index, element) => {
    const node = context.$(element);
    node.find('.bd-clipboard, .btn-clipboard').remove();
    node.replaceWith(node.contents());
  });

  content.find('pre code').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}


/**
 * @description 判断 Bootstrap API 表格类型。
 * @param heading 表格首个表头。
 * @returns method/event 类型；非 API 表格返回 undefined。
 */
function getBootstrapApiTableKind(heading: string): 'method' | 'event' | undefined {
  if (heading === 'Method') {
    return 'method';
  }

  if (heading === 'Event' || heading === 'Event type') {
    return 'event';
  }

  return undefined;
}

/**
 * @description 获取 Bootstrap API 表格数据行，优先使用 tbody，兼容无 tbody fixture。
 * @param context 页面上下文。
 * @param table 表格节点。
 * @returns 数据行集合。
 */
function getBootstrapApiRows(
  context: RuleBasedDocPageContext | RuleBasedDocEntryContext,
  table: RuleBasedDocPageContext['container']
): RuleBasedDocPageContext['container'] {
  const bodyRows = table.find('tbody tr');

  return bodyRows.length ? bodyRows : table.find('tr').filter((_index, row) => !context.$(row).find('th').length);
}

/**
 * @description 为 Bootstrap methods/events 表格补可跳转锚点。
 * @param context 页面上下文。
 * @param content 内容容器。
 */
function annotateBootstrapApiTableEntries(
  context: RuleBasedDocPageContext,
  content: RuleBasedDocPageContext['container']
): void {
  content.find('table').each((_index, element) => {
    const table = context.$(element);
    const firstHeading = sanitizeBootstrapText(table.find('th').first().text());
    const suffix = getBootstrapApiTableKind(firstHeading);

    if (!suffix) {
      return;
    }

    getBootstrapApiRows(context, table).each((_rowIndex, row) => {
      const code = context.$(row).find('code').first();
      const name = sanitizeBootstrapText(code.text());

      if (name && !code.attr('id')) {
        code.attr('id', createBootstrapEntryId(name, suffix));
      }
    });
  });
}

/**
 * @description 清理 Bootstrap v5 文档主体。
 * @param context 页面上下文。
 * @returns 清洗后的 `.bd-content` 容器。
 */
function cleanBootstrapContainer(context: RuleBasedDocPageContext) {
  const content = context.container.find('.bd-content').first();
  const heading = context.container.find('.bd-title, h1').first();

  if (!content.length) {
    return context.$([]);
  }

  if (heading.length) {
    content.prepend(heading);
  }

  if (context.pagePath === BOOTSTRAP_ROOT_PATH) {
    content.find('h1').first().text('Bootstrap');
  }

  content.find('.bd-toc, .bd-clipboard, .btn, .anchor-link, script, svg, .carbonad').remove();
  content.find('.bd-example').remove();
  normalizeBootstrapCodeBlocks(context, content);
  annotateBootstrapApiTableEntries(context, content);
  content.find('h1, h2, h3, table, tr, td, th, pre, code').removeAttr('class').removeAttr('style');
  rewriteInternalLinks(context.$, context.doc, context.url, '.bd-content a[href]', {
    pathResolver: (_doc, url) => getBootstrapPagePath(url)
  });

  return content;
}

/**
 * @description 解析 Bootstrap 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveBootstrapTitle(context: RuleBasedDocPageContext): string {
  return sanitizeBootstrapText(context.container.find('h1').first().text()) || 'Bootstrap';
}

/**
 * @description 解析 Bootstrap entry 类型。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
function resolveBootstrapType(context: RuleBasedDocEntryContext): string {
  const [section = 'getting-started'] = context.pagePath.split('/');
  const type = titleizeBootstrapSection(section);

  return type === 'Components' ? `Components: ${context.title}` : type;
}

/**
 * @description 收集 Bootstrap heading、method 与 event entries。
 * @param context 条目上下文。
 * @returns 额外搜索索引。
 */
function collectBootstrapEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (context.pagePath === BOOTSTRAP_ROOT_PATH || context.pagePath.startsWith('getting-started/')) {
    return [];
  }

  const type = resolveBootstrapType(context);
  const entries: SearchEntry[] = [];

  context.container.find('h2[id]:not(.accordion-header), h3[id]').each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const name = sanitizeBootstrapText(heading.text());

    if (id && name) {
      entries.push({ name: `${context.title}: ${name}`, path: `${context.pagePath}#${id}`, type });
    }
  });

  context.container.find('table').each((_index, element) => {
    const table = context.$(element);
    const firstHeading = sanitizeBootstrapText(table.find('th').first().text());
    const kind = getBootstrapApiTableKind(firstHeading);
    const suffix = kind === 'method' ? 'Method' : kind === 'event' ? 'Event' : undefined;

    if (!suffix) {
      return;
    }

    getBootstrapApiRows(context, table).each((_rowIndex, row) => {
      const code = context.$(row).find('code').first();
      const id = code.attr('id');
      const name = sanitizeBootstrapText(code.text());

      if (id && name) {
        entries.push({ name: `${name} (${suffix})`, path: `${context.pagePath}#${id}`, type });
      }
    });
  });

  return entries;
}

/**
 * @description 获取 Bootstrap npm 最新版本。
 * @param fetcher 远程获取器。
 * @returns 当前 release。
 */
async function resolveBootstrapVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/bootstrap/latest');

  return response.version;
}

/**
 * @description Bootstrap 文档定义，迁移原版 `bootstrap.rb` 当前 v5 文档。
 */
export const bootstrapDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'bootstrap',
  name: 'Bootstrap',
  slug: 'bootstrap',
  type: 'bootstrap',
  baseUrl: BOOTSTRAP_BASE_URL,
  startUrls: [`${BOOTSTRAP_BASE_URL}${BOOTSTRAP_ROOT_PATH}/`],
  currentVersion: BOOTSTRAP_RELEASE,
  release: BOOTSTRAP_RELEASE,
  attribution: BOOTSTRAP_ATTRIBUTION,
  runExpectations: {
    minPageCount: 90,
    minEntryCount: 1000,
    requiredPaths: [BOOTSTRAP_ROOT_PATH, 'components/modal', 'utilities/text'],
    requiredTypes: ['Components: Modal', 'Utilities'],
    requiredAttributionIncludes: ['Bootstrap Authors']
  },
  links: {
    home: 'https://getbootstrap.com/',
    code: 'https://github.com/twbs/bootstrap'
  },
  canonicalizeUrl: canonicalizeBootstrapUrl,
  shouldVisit: shouldVisitBootstrapUrl,
  discoverLinkSelector: '.bd-sidebar a[href], .bd-links a[href]',
  resolveVersion: resolveBootstrapVersion,
  transform: {
    container: 'main',
    pathResolver: (_doc, url) => getBootstrapPagePath(url),
    cleanHtml: cleanBootstrapContainer,
    titleResolver: resolveBootstrapTitle,
    entryType: resolveBootstrapType,
    collectEntries: collectBootstrapEntries
  }
});
