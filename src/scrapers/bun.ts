import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const BUN_RELEASE = '1.3.12';
const BUN_BASE_URL = 'https://bun.com/docs/';
const BUN_ATTRIBUTION = [
  '&copy; bun.com, oven-sh, Jarred Sumner',
  'Licensed under the MIT License.'
].join('<br>');

/**
 * @description 清理 Bun 文档标题与索引文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeBunText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Bun 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeBunUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/\.md$/u, '');

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/installation';
  } else if (parsed.pathname.startsWith('/docs/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Bun 文档 URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitBunUrl(url: string): boolean {
  const pagePath = new URL(url).pathname
    .replace(/^\/docs\/?/u, '')
    .replace(/^\/+|\/+$/gu, '');

  return !pagePath.startsWith('project') && !pagePath.startsWith('feedback');
}

/**
 * @description 将 Bun 文档中的 code-block/code-group 归一为 pre。
 * @param context 页面上下文。
 */
function normalizeBunCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('.code-block *[data-component-part="code-block-header"]').remove();
  context.container.find('.code-block, .code-group').each((_index, element) => {
    const node = context.$(element);
    element.tagName = 'pre';
    node.text(node.text().trim());
    node.attr('data-language', 'typescript');
    node.removeAttr('style');
  });
}

/**
 * @description 清洗 Bun docs 主体。
 * @param context 页面上下文。
 * @returns 清洗后的主体。
 */
function cleanBunContainer(context: RuleBasedDocPageContext) {
  const scoped = context.$('<div></div>');
  context.$('#header, #content').each((_index, element) => {
    scoped.append(context.$(element).clone());
  });

  if (scoped.children().length) {
    context.container.empty().append(scoped.children());
  }

  context.container.find('header').has('h1').each((_index, element) => {
    const node = context.$(element);
    element.tagName = 'h1';
    node.text(sanitizeBunText(node.find('h1').first().text()));
  });
  context.container
    .find('*[aria-label="Navigate to header"], *[aria-label="Copy the contents from the code block"]')
    .each((_index, element) => {
      context.$(element).remove();
    });
  context.container.find('img, svg').remove();
  normalizeBunCodeBlocks(context);
  context.container.find('.font-mono').each((_index, element) => {
    const node = context.$(element);
    const className = node.attr('class') ?? '';
    element.tagName = 'code';
    node.text(node.text());
    if (className.includes('text-blue-600')) {
      node.attr('class', 'token keyword');
    } else {
      node.removeAttr('class');
    }
  });
  context.container.find('*[class]').each((_index, element) => {
    const node = context.$(element);

    if (element.tagName !== 'code') {
      node.removeAttr('class');
    }
  });
  rewriteInternalLinks(context.$, context.doc, context.url, '#content-area a[href]');

  return context.container;
}

/**
 * @description 解析 Bun 页面类型。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveBunType(context: RuleBasedDocEntryContext): string {
  return context.pagePath.split('/')[0] || 'docs';
}

/**
 * @description 收集 Bun CLI/runtime 二级标题索引。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectBunEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (!context.pagePath.startsWith('pm/cli') && !context.pagePath.startsWith('runtime')) {
    return [];
  }

  const separator = context.pagePath.startsWith('pm/cli') ? ' ' : ': ';
  const entries: SearchEntry[] = [];

  context.container.find('h2[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const heading = sanitizeBunText(node.text());

    if (!id || !heading) {
      return;
    }

    entries.push({
      name: `${context.title}${separator}${heading}`,
      path: `${context.pagePath}#${id}`,
      type: resolveBunType(context),
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 Bun 最新 release 版本。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveBunVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/oven-sh/bun/releases/latest'
  );

  return response.tag_name?.replace(/^bun-v/u, '').replace(/^v/u, '');
}

/**
 * @description Bun 文档定义，迁移原版 `bun.rb`。
 */
export const bunDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'bun',
  name: 'Bun',
  slug: 'bun',
  type: 'simple',
  baseUrl: BUN_BASE_URL,
  startUrls: [`${BUN_BASE_URL}installation`],
  currentVersion: BUN_RELEASE,
  release: BUN_RELEASE,
  attribution: BUN_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 100,
    requiredPaths: ['installation', 'runtime/bun-apis', 'pm/cli/install'],
    requiredTypes: ['runtime', 'pm'],
    requiredAttributionIncludes: ['oven-sh', 'MIT License']
  },
  links: {
    home: 'https://bun.com/',
    code: 'https://github.com/oven-sh/bun'
  },
  canonicalizeUrl: canonicalizeBunUrl,
  shouldVisit: shouldVisitBunUrl,
  discoverLinkSelector: 'a[href]',
  resolveVersion: resolveBunVersion,
  transform: {
    container: ({ $ }) => $('#content-area').first(),
    cleanHtml: cleanBunContainer,
    titleResolver: (context) =>
      sanitizeBunText(context.container.find('h1, h2').first().text()) || context.doc.name,
    entryType: resolveBunType,
    collectEntries: collectBunEntries
  }
});
