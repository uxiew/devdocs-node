import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const ASTRO_RELEASE = '5.16.5';
const ASTRO_BASE_URL = 'https://docs.astro.build/en/';
const ASTRO_ATTRIBUTION = [
  '&copy; 2021 Fred K. Schott',
  'Licensed under the MIT License.'
].join('<br>');

/**
 * @description 清理 Astro 标题文本中的锚点字符。
 * @param text 原始文本。
 * @returns 可用于索引的文本。
 */
function sanitizeAstroText(text: string): string {
  return text.replace(/\s*#\s*/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Astro 文档 URL。
 * @param url 原始 URL。
 * @returns 去掉 hash/search 后的规范 URL。
 */
function canonicalizeAstroUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/en') {
    parsed.pathname = '/en/';
  }

  return parsed.toString();
}

/**
 * @description 判断 Astro 文档路径是否应采集。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitAstroUrl(url: string): boolean {
  const pagePath = new URL(url).pathname
    .replace(/^\/en\/?/u, '')
    .replace(/^\/+|\/+$/gu, '');

  return !/^tutorial(?:\/|$)/u.test(pagePath) && !/^getting-started(?:\/|$)/u.test(pagePath);
}

/**
 * @description 将 Astro Expressive Code 代码块规整为纯文本。
 * @param context 页面上下文。
 */
function normalizeAstroCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const lines = node.find('.ec-line');
    const language =
      node.attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      node.find('code').attr('class')?.match(/language-([\w-]+)/u)?.[1];

    if (lines.length) {
      node.text(lines.map((_lineIndex, line) => context.$(line).text()).toArray().join('\n'));
    } else {
      node.text(node.text().trim());
    }

    if (language) {
      node.attr('data-language', language);
    }

    node.removeAttr('style').removeAttr('class');
  });
}

/**
 * @description 清洗 Astro/Starlight 主体 HTML。
 * @param context 页面上下文。
 */
function cleanAstroContainer(context: RuleBasedDocPageContext): void {
  normalizeAstroCodeBlocks(context);
  context.container
    .find(
      [
        '.anchor-link',
        '.avatar-list',
        '.cms-nav',
        '.copy-button-wrapper',
        '.copy-button-tooltip',
        'footer ~ section',
        'footer'
      ].join(', ')
    )
    .remove();

  context.container.find('div > div > h1').each((_index, element) => {
    const heading = context.$(element);
    const wrapper = heading.parent().parent();
    wrapper.before(heading);
    wrapper.remove();
  });

  context.container.find('figcaption').each((_index, element) => {
    const node = context.$(element);
    element.tagName = 'div';
    node.attr('class', '_pre-heading');
  });

  context.container.find('figure').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });

  rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href]');
}

/**
 * @description 从 Astro 页面推导条目类型。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolveAstroType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.startsWith('contribute/')) {
    return 'Contribute';
  }

  return sanitizeAstroText(context.$('a[aria-current="page"]').first().text()) || 'Other';
}

/**
 * @description 收集 Astro 页面二/三级标题索引。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectAstroEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (
    context.pagePath.startsWith('guides/deploy') ||
    context.pagePath.startsWith('guides/integrations-guide')
  ) {
    return [];
  }

  const type = resolveAstroType(context);
  const entries: SearchEntry[] = [];

  context.container.find('h2[id], h3[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const heading = sanitizeAstroText(node.text());

    if (!id || !heading) {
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
 * @description 获取 Astro 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveAstroVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/astro/latest');

  return response.version;
}

/**
 * @description Astro/Starlight 文档定义，迁移原版 `astro.rb`。
 */
export const astroDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'astro',
  name: 'Astro',
  slug: 'astro',
  type: 'simple',
  baseUrl: ASTRO_BASE_URL,
  startUrls: [`${ASTRO_BASE_URL}install-and-setup/`],
  currentVersion: ASTRO_RELEASE,
  release: ASTRO_RELEASE,
  attribution: ASTRO_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 120,
    requiredPaths: ['install-and-setup', 'basics/project-structure', 'reference/configuration-reference'],
    requiredTypes: ['Install and setup', 'Reference'],
    requiredAttributionIncludes: ['Fred K. Schott', 'MIT License']
  },
  links: {
    home: 'https://docs.astro.build/',
    code: 'https://github.com/withastro/astro'
  },
  canonicalizeUrl: canonicalizeAstroUrl,
  shouldVisit: shouldVisitAstroUrl,
  discoverLinkSelector: 'main a[href], a[aria-current="page"], nav a[href]',
  resolveVersion: resolveAstroVersion,
  transform: {
    container: ({ $ }) => $('main').first(),
    cleanHtml: cleanAstroContainer,
    titleResolver: (context) =>
      sanitizeAstroText(context.container.find('h1, h2').first().text()) || context.doc.name,
    entryType: resolveAstroType,
    collectEntries: collectAstroEntries
  }
});
