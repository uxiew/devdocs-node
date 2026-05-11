import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const ANGULAR_BASE_URL = 'https://angular.dev/';
const ANGULAR_RELEASE = '21.2.12';
const ANGULAR_ATTRIBUTION = [
  'Super-powered by Google &copy;2010&ndash;2026.<br />',
  'Code licensed under an MIT-style License. Documentation licensed under CC BY 4.0.'
].join('\n');

/**
 * @description 归一化 Angular 文档文本。
 * @param text 原始文本。
 * @returns 去掉多余空白后的文本。
 */
function sanitizeAngularText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 从 Angular URL 推导产物路径。
 * @param url 页面 URL。
 * @returns 文档内相对路径。
 */
function getAngularPagePath(url: string): string {
  const parsed = new URL(url, ANGULAR_BASE_URL);
  return parsed.pathname.replace(/^\/+|\/+$/gu, '') || 'overview';
}

/**
 * @description 应用 Angular 站点当前可观测的旧路由重定向。
 * @param pagePath 无前导斜杠的页面路径。
 * @returns 规范页面路径。
 */
function applyAngularRedirects(pagePath: string): string {
  const redirects = new Map<string, string>([
    ['guide/templates/reference-variables', 'guide/templates/variables'],
    ['guide/signals/inputs', 'guide/components/inputs'],
    ['guide/defer', 'guide/templates/defer'],
    ['guide/templates/class-binding', 'guide/templates/binding'],
    ['guide/templates/property-binding', 'guide/templates/binding'],
    ['guide/ngmodules', 'guide/ngmodules/overview'],
    ['guide/components/importing', 'guide/components'],
    ['guide/components/anatomy-of-components', 'guide/components']
  ]);

  return redirects.get(pagePath) ?? pagePath;
}

/**
 * @description 规范化 Angular 文档 URL。
 * @param url 原始 URL。
 * @returns 去掉 search/hash 后的规范 URL。
 */
function canonicalizeAngularUrl(url: string): string {
  const parsed = new URL(url, ANGULAR_BASE_URL);
  parsed.search = '';
  parsed.hash = '';

  if (parsed.origin === new URL(ANGULAR_BASE_URL).origin) {
    parsed.pathname = `/${applyAngularRedirects(getAngularPagePath(parsed.toString()))}`;
  }

  return parsed.toString();
}

/**
 * @description 判断 Angular URL 是否属于当前迁移范围。
 * @param url 待检查 URL。
 * @returns 是否进入抓取队列。
 */
function shouldVisitAngularUrl(url: string): boolean {
  const parsed = new URL(url, ANGULAR_BASE_URL);
  const pagePath = applyAngularRedirects(getAngularPagePath(parsed.toString()));

  if (parsed.origin !== new URL(ANGULAR_BASE_URL).origin) {
    return false;
  }

  return /^(?:overview$|guide\/|api(?:\/|$)|cli(?:\/|$))/u.test(pagePath);
}

/**
 * @description 推断 Angular 代码块语言。
 * @param node 代码块节点。
 * @param context 页面上下文。
 * @returns DevDocs data-language 值。
 */
function inferAngularCodeLanguage(node: Cheerio<AnyNode>, context: RuleBasedDocPageContext): string {
  const className = `${node.attr('class') ?? ''} ${node.find('code').attr('class') ?? ''}`;
  const language = className.match(/language-([\w-]+)/u)?.[1] ?? node.attr('language');

  if (language) {
    return language.replace(/^ts$/u, 'typescript');
  }

  const text = sanitizeAngularText(node.text());

  if (text.startsWith('<')) {
    return 'html';
  }

  return context.pagePath.startsWith('cli') ? 'bash' : 'typescript';
}

/**
 * @description 把 Angular Shiki 代码块归一为纯文本 pre。
 * @param context 页面上下文。
 */
function normalizeAngularCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('.docs-code pre, pre').each((_index, element) => {
    const node = context.$(element);
    const lines = node.find('.line');
    const text = lines.length
      ? lines.map((_lineIndex, line) => context.$(line).text()).get().join('\n')
      : node.text();

    node.text(text.trim());
    node.attr('data-language', inferAngularCodeLanguage(node, context));
    node.removeAttr('class').removeAttr('style').removeAttr('tabindex').removeAttr('language');
  });

  context.container.find('.docs-code').each((_index, element) => {
    const node = context.$(element);
    const pre = node.children('pre').first();

    if (pre.length) {
      node.replaceWith(pre);
    }
  });
}

/**
 * @description 整理 Angular CLI reference option 块，使 option 名成为标题。
 * @param context 页面上下文。
 */
function normalizeAngularCliReference(context: RuleBasedDocPageContext): void {
  context.container.find('.docs-ref-content').each((_index, element) => {
    const ref = context.$(element);
    const option = ref.find('.docs-reference-option code').first();

    if (!option.length) {
      return;
    }

    option[0]!.tagName = 'h3';
    option.attr('id', sanitizeAngularText(option.text()).replace(/^--/u, '').replace(/\s+/gu, '-'));
    option.parent().replaceWith(option);
  });

  context.container.find('.docs-reference-type-and-default span, .docs-reference-option-aliases span').each((_index, element) => {
    element.tagName = 'h4';
  });
}

/**
 * @description 清理 Angular v18+ 当前文档主体，对齐原版 clean_html_v18 的关键行为。
 * @param context 页面上下文。
 * @returns 清理后的主体容器。
 */
function cleanAngularContainer(context: RuleBasedDocPageContext): Cheerio<AnyNode> {
  const viewer = context.container.find('.docs-viewer, [docsviewer]').first();
  const container = viewer.length ? viewer : context.container;
  const heading = container.find('h1').first().clone();

  container.find([
    '.docs-breadcrumb',
    '.docs-github-links',
    'docs-table-of-contents',
    '.docs-reference-category',
    '.docs-reference-title',
    '#jump-msg',
    'footer',
    'script',
    'style',
    'button'
  ].join(', ')).remove();

  if (heading.length && !container.children('h1').length) {
    container.prepend(heading);
  }

  container.find('h1[class]').removeAttr('class');
  container.find('h2, h3, h4, h5, h6').each((_index, element) => {
    const heading = context.$(element);
    heading.text(sanitizeAngularText(heading.text()));
  });

  normalizeAngularCodeBlocks({ ...context, container });
  normalizeAngularCliReference({ ...context, container });
  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getAngularPagePath(url)
  });

  return container;
}

/**
 * @description 解析 Angular 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveAngularTitle(context: RuleBasedDocPageContext): string {
  return sanitizeAngularText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 解析 Angular entry 类型，对齐原版 entries filter 的页面分类优先级。
 * @param context entry 上下文。
 * @returns 搜索类型。
 */
function resolveAngularType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.startsWith('guide/')) {
    return 'Guide';
  }

  if (context.pagePath.startsWith('cli')) {
    return 'CLI';
  }

  if (context.pagePath.startsWith('tutorial')) {
    return 'Tutorial';
  }

  if (context.pagePath.startsWith('api/platform-browser-dynamic')) {
    return 'platform-browser-dynamic';
  }

  if (context.pagePath === 'api') {
    return 'API';
  }

  if (context.pagePath.startsWith('api/')) {
    return context.pagePath.split('/')[1] ?? 'API';
  }

  return 'Miscellaneous';
}

/**
 * @description 收集 Angular 页面内有稳定 id 的补充标题条目。
 * @param context entry 上下文。
 * @returns 补充搜索条目。
 */
function collectAngularEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = resolveAngularType(context);
  const entries: SearchEntry[] = [];

  context.container.find('h2[id], h3[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const heading = sanitizeAngularText(node.text());

    if (!id || !heading || heading === context.title || heading === 'On this page') {
      return;
    }

    entries.push({
      name: `${context.title}: ${heading}`,
      path: `${context.pagePath}#${id}`,
      type,
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 Angular 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 最新 @angular/core 版本。
 */
async function resolveAngularVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/@angular/core/latest');
  return response.version;
}

export const angularDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'angular',
  name: 'Angular',
  slug: 'angular',
  type: 'angular',
  baseUrl: ANGULAR_BASE_URL,
  startUrls: [`${ANGULAR_BASE_URL}overview`, `${ANGULAR_BASE_URL}api`, `${ANGULAR_BASE_URL}cli`],
  currentVersion: '21',
  release: ANGULAR_RELEASE,
  attribution: ANGULAR_ATTRIBUTION,
  links: {
    home: ANGULAR_BASE_URL,
    code: 'https://github.com/angular/angular'
  },
  runExpectations: {
    minPageCount: 1200,
    minEntryCount: 4500,
    requiredPaths: ['overview', 'guide/components', 'api/core/Component', 'cli/build'],
    requiredTypes: ['Guide', 'core', 'CLI'],
    requiredAttributionIncludes: ['Google', 'CC BY 4.0']
  },
  canonicalizeUrl: canonicalizeAngularUrl,
  shouldVisit: shouldVisitAngularUrl,
  discoverLinkSelector: 'docs-navigation-list a[href], .docs-navigation-list a[href], .docs-viewer a[href], [docsviewer] a[href]',
  resolveVersion: resolveAngularVersion,
  transform: {
    container: '.docs-app-main-content',
    pathResolver: (_doc, url) => getAngularPagePath(url),
    cleanHtml: cleanAngularContainer,
    titleResolver: resolveAngularTitle,
    entryType: resolveAngularType,
    collectEntries: collectAngularEntries
  }
});
