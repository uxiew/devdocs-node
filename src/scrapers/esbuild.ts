import type { DocDefinition, SearchEntry } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const ESBUILD_RELEASE = '0.25.0';
const ESBUILD_BASE_URL = 'https://esbuild.github.io/';
const ESBUILD_ATTRIBUTION = [
  '&copy; 2020 Evan Wallace',
  'Licensed under the MIT License.'
].join('<br>');

/**
 * @description 清理 esbuild 标题文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeEsbuildText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 esbuild URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeEsbuildUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (!parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname.replace(/\/?index\.html?$/iu, '')}/`;
  }

  return parsed.toString();
}

/**
 * @description 将 esbuild URL 转换为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getEsbuildPagePath(_doc: DocDefinition, url: string): string {
  return new URL(url).pathname.replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 清洗 esbuild 页面主体。
 * @param context 页面上下文。
 */
function cleanEsbuildContainer(context: RuleBasedDocPageContext): void {
  context.container.find('figure.bench, .permalink, .switcher').remove();
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const className = node.attr('class') ?? '';
    let language = 'javascript';

    if (className.includes('cli')) {
      language = 'sh';
    } else if (className.includes('go')) {
      language = 'go';
    }

    node.text(node.text());
    node.attr('data-language', language);
    node.removeAttr('class');
  });
  rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href], nav a[href]', {
    pathResolver: getEsbuildPagePath
  });
}

/**
 * @description 解析 esbuild 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveEsbuildTitle(context: RuleBasedDocPageContext): string {
  return sanitizeEsbuildText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 收集 esbuild h2/h3 entries。
 * @param context entry 上下文。
 * @returns 额外搜索条目。
 */
function collectEsbuildEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const type = resolveEsbuildTitle(context);

  context.container.find('h2[id], h3[id]').each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const name = sanitizeEsbuildText(heading.text()).replace(/^#/u, '');

    if (!id || !name) {
      return;
    }

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type,
      description: context.description
    });
  });

  return entries;
}

/**
 * @description esbuild 文档定义，迁移原版 `esbuild.rb`。
 */
export const esbuildDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'esbuild',
  name: 'esbuild',
  slug: 'esbuild',
  type: 'simple',
  baseUrl: ESBUILD_BASE_URL,
  startUrls: [ESBUILD_BASE_URL],
  currentVersion: ESBUILD_RELEASE,
  release: ESBUILD_RELEASE,
  attribution: ESBUILD_ATTRIBUTION,
  runExpectations: {
    minPageCount: 5,
    minEntryCount: 40,
    requiredPaths: ['index', 'api', 'getting-started'],
    requiredTypes: ['esbuild', 'API', 'Getting Started'],
    requiredAttributionIncludes: ['Evan Wallace', 'MIT License']
  },
  links: {
    home: 'https://esbuild.github.io/',
    code: 'https://github.com/evanw/esbuild'
  },
  canonicalizeUrl: canonicalizeEsbuildUrl,
  discoverLinkSelector: 'main a[href], nav a[href]',
  transform: {
    container: 'main',
    pathResolver: getEsbuildPagePath,
    cleanHtml: cleanEsbuildContainer,
    titleResolver: resolveEsbuildTitle,
    entryType: resolveEsbuildTitle,
    collectEntries: collectEsbuildEntries
  }
});
