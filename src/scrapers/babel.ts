import type {
  DocDefinition,
  PageTransformContext,
  Fetcher,
  SearchEntry
} from '../domain/contracts.js';
import { normalizeTokenLineCodeBlocks } from '../html-core/code-blocks.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import { createRuleBasedDocDefinition } from './rule-based-doc.js';
import {
  createRemoveNodesFilter
} from '../runtime/html-filters.js';

const ENTRY_GROUPS = {
  Usage: [
    'Options',
    'Plugins',
    'Config Files',
    'Compiler assumptions',
    '@babel/cli',
    '@babel/polyfill',
    '@babel/plugin-transform-runtime',
    '@babel/register'
  ],
  Presets: ['@babel/preset'],
  Tooling: [
    '@babel/parser',
    '@babel/core',
    '@babel/generator',
    '@babel/code-frame',
    '@babel/helper',
    '@babel/runtime',
    '@babel/template',
    '@babel/traverse',
    '@babel/types',
    '@babel/standalone'
  ]
} as const;

const SKIP_PATTERNS = [
  /\/usage\/?$/i,
  /\/configuration\/?$/i,
  /\/learn\/?$/i,
  /\/v7-migration\/?$/i,
  /\/v7-migration-api\/?$/i,
  /\/editors\/?$/i,
  /\/presets\/?$/i,
  /\/caveats\/?$/i,
  /\/faq\/?$/i,
  /\/roadmap\/?$/i
];

/**
 * @description 基于标题和路径推导 Babel 条目类型。
 * @param title 页面主标题。
 * @param docPath 文档输出路径。
 * @returns 页面所属分类。
 */
function getBabelEntryType(title: string, docPath: string): string | undefined {
  for (const [entryType, prefixes] of Object.entries(ENTRY_GROUPS)) {
    if (prefixes.some((prefix) => title.startsWith(prefix))) {
      return entryType;
    }
  }

  if (docPath.includes('babel-plugin')) {
    return 'Other Plugins';
  }

  return undefined;
}

/**
 * @description 为目录页补充额外索引。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 补充索引列表。
 */
function collectHeadingEntries(
  context: PageTransformContext,
  pagePath: string
): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context
    .$(
      '.theme-doc-markdown h2[id], .theme-doc-markdown h3[id], .theme-doc-markdown h4[id]'
    )
    .each((_index, element) => {
      const node = context.$(element);
      const name = node.text().trim();
      const id = node.attr('id');

      if (!name || !id) {
        return;
      }

      entries.push({
        name,
        path: `${pagePath}#${id}`,
        type: 'Section'
      });
    });

  return entries;
}

/**
 * @description 清洗 Babel 页面的文档容器。
 * @param context 页面转换上下文。
 * @returns 命中的内容容器。
 */
function cleanBabelContainer(context: PageTransformContext) {
  const container = context.$('.theme-doc-markdown').first();

  normalizeTokenLineCodeBlocks(context.$, '.theme-doc-markdown pre');

  container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('class');
    node.removeAttr('style');
  });

  return container;
}

/**
 * @description 判断 Babel URL 是否应该进入抓取队列。
 * @param url 待检查地址。
 * @returns 是否继续抓取。
 */
function shouldVisitBabelUrl(url: string): boolean {
  if (url.includes('/en/')) {
    return false;
  }

  return !SKIP_PATTERNS.some((pattern) => pattern.test(new URL(url).pathname));
}

/**
 * @description 规范化 Babel 文档链接。
 * @param url 原始地址。
 * @returns 标准化后的地址。
 */
function canonicalizeBabelUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (!/\.[a-z0-9]+$/i.test(parsed.pathname) && !parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 获取 Babel 最新版本号。
 * @param fetcher 远程获取器。
 * @returns 最新 release 版本。
 */
async function resolveBabelVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/babel/babel/releases/latest'
  );

  return response.tag_name?.replace(/^v/, '');
}

/**
 * @description Babel 文档定义。
 */
export const babelDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'babel',
  name: 'Babel',
  type: 'babel',
  baseUrl: 'https://babeljs.io/docs/',
  startUrls: ['https://babeljs.io/docs/'],
  currentVersion: '7.26.0',
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 900,
    requiredPaths: ['index', 'plugins-list', 'babel-preset-react', 'babel-parser'],
    requiredTypes: ['Tooling', 'Presets', 'Section']
  },
  links: {
    home: 'https://babeljs.io/',
    code: 'https://github.com/babel/babel'
  },
  canonicalizeUrl: canonicalizeBabelUrl,
  shouldVisit: shouldVisitBabelUrl,
  discoverLinkSelector: '.theme-doc-markdown a[href]',
  resolveVersion: resolveBabelVersion,
  htmlFilters: [
    createRemoveNodesFilter(
      [
        '.fixedHeaderContainer',
        '.toc',
        '.toc-headings',
        '.postHeader > a',
        '.nav-footer',
        '.docs-prevnext',
        '.codeBlockTitle_x_ju'
      ],
      'babelRemoveNoise'
    )
  ],
  transform: {
    container: ({ $ }) => $('.theme-doc-markdown').first(),
    cleanHtml: (context) => {
      const container = cleanBabelContainer(context);
      rewriteInternalLinks(
        context.$,
        context.doc,
        context.url,
        '.theme-doc-markdown a[href]'
      );
      return container;
    },
    titleResolver: (context) =>
      context.container.find('h1').first().text().trim() || context.doc.name,
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: (context) => getBabelEntryType(context.title, context.pagePath),
    collectEntries: (context) => collectHeadingEntries(context, context.pagePath)
  }
});
