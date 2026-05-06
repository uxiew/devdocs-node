import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import type { AnyNode } from 'domhandler';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext
} from './rule-based-doc.js';
import { createVersionedDocs } from './versioned-doc.js';
import { createRemoveNodesFilter } from '../runtime/html-filters.js';
import {
  cleanVitePressContainer,
  sanitizeVitePressHeading
} from './shared/vitepress.js';

const ROOT_PAGE_HTML = "<h1>Vitest</h1><p>A Vite-native unit test framework. It's fast!</p>";

const SKIP_PATHS = new Set(['blog', 'blog/']);

/**
 * @description 获取 Vitest 页面输出路径。
 * - `/guide/` 作为根页输出为 `index`
 * - 其余页面保留 guide/api/config 等一级分组，贴近原版 slug 语义
 * @param _doc 文档定义。
 * @param url 页面地址。
 * @returns 规范化页面路径。
 */
function getVitestPath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(url);
  const pathname = parsed.pathname.replace(/\/+$/, '');

  if (pathname === '/guide') {
    return 'index';
  }

  return pathname
    .replace(/^\/+/, '')
    .replace(/\/index\.html?$/i, '')
    .replace(/\.html?$/i, '')
    .replace(/\/+$/, '') || 'index';
}

/**
 * @description 规范化 Vitest 文档 URL。
 * @param url 原始地址。
 * @returns 规范化地址。
 */
function canonicalizeVitestUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/guide' || parsed.pathname === '/guide/') {
    parsed.pathname = '/guide/';
    return parsed.toString();
  }

  if (parsed.pathname !== '/' && !/\.[a-z0-9]+$/i.test(parsed.pathname)) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Vitest URL 是否应进入抓取队列。
 * @param url 待检查地址。
 * @returns 是否继续抓取。
 */
function shouldVisitVitestUrl(url: string): boolean {
  const pathname = new URL(url).pathname.replace(/^\/+/, '').replace(/\/+$/, '');

  if (!pathname) {
    return false;
  }

  const firstSegment = pathname.split('/')[0];
  return !SKIP_PATHS.has(pathname) && !SKIP_PATHS.has(firstSegment);
}

/**
 * @description 清洗 Vitest 页面内容。
 * 根页直接对齐原版固定简介，其余页面复用 VitePress 清理逻辑。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 命中的主内容容器。
 */
function cleanVitestContainer(context: PageTransformContext, pagePath: string) {
  return cleanVitePressContainer(context, {
    pagePath,
    rootPageHtml: ROOT_PAGE_HTML,
    defaultLanguage: 'javascript'
  });
}

/**
 * @description 推导 Vitest 页面分类，对齐原版 `entries.rb`。
 * @param pagePath 页面输出路径。
 * @returns 页面分类。
 */
function getVitestType(pagePath: string): string {
  if (pagePath.startsWith('guide/browser')) {
    return 'browser';
  }

  if (pagePath.startsWith('guide/cli')) {
    return 'cli';
  }

  return pagePath.split('/')[0] || 'guide';
}

/**
 * @description 收集 Vitest 页面附加索引项。
 * 原版规则：
 * - root page 不生成附加条目
 * - 采集 h2/h3
 * - `Example` 跳过
 * - 非 api/config 页面加上 `name: ` 前缀
 * @param context 页面规则上下文。
 * @returns 附加索引项。
 */
function collectVitestEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (context.pagePath === 'index') {
    return [];
  }

  const entries: SearchEntry[] = [];
  const shouldPrefix = !context.pagePath.startsWith('api') && !context.pagePath.startsWith('config');

  context.container.find('h2[id], h3[id]').each((_index: number, element: AnyNode) => {
    const node = context.$(element);
    const id = node.attr('id');
    const text = sanitizeVitePressHeading(node.text());

    if (!id || !text || text === 'Example') {
      return;
    }

    entries.push({
      name: shouldPrefix ? `${context.title}: ${text}` : text,
      path: `${context.pagePath}#${id}`,
      type: getVitestType(context.pagePath)
    });
  });

  return entries;
}

/**
 * @description 获取 Vitest 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveVitestVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/vitest/latest'
  );

  return response.version;
}

/**
 * @description Vitest 文档定义。
 */
export const vitestDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'vitest',
  name: 'Vitest',
  slug: 'vitest',
  type: 'simple',
  baseUrl: 'https://vitest.dev/',
  startUrls: ['https://vitest.dev/guide/'],
  currentVersion: '4.1.5',
  runExpectations: {
    minPageCount: 30,
    minEntryCount: 120,
    requiredPaths: ['index', 'guide/browser', 'guide/cli', 'api/test', 'api/expect', 'config'],
    requiredTypes: ['guide', 'browser', 'cli', 'api', 'config'],
    requiredAttributionIncludes: ['MIT License', 'VoidZero']
  },
  attribution: '&copy; 2021-Present VoidZero Inc. and Vitest contributors<br>Licensed under the MIT License.',
  links: {
    home: 'https://vitest.dev/',
    code: 'https://github.com/vitest-dev/vitest'
  },
  canonicalizeUrl: canonicalizeVitestUrl,
  shouldVisit: shouldVisitVitestUrl,
  discoverLinkSelector: '.VPDoc .content-container a[href]',
  resolveVersion: resolveVitestVersion,
  htmlFilters: [
    createRemoveNodesFilter(
      [
        '.demo',
        '.guide-links',
        '.footer',
        '#ad',
        '.header-anchor',
        '.page-edit',
        '.page-nav',
        '.vp-code-group > .tabs',
        '.lang',
        '.line-numbers-wrapper',
        'audio',
        'main [hidden][aria-hidden="true"]'
      ],
      'vitestRemoveNoise'
    )
  ],
  transform: {
    container: ({ $ }) => {
      const content = $('.VPDoc .content-container').first();
      return content.length ? content : $('main').first();
    },
    pathResolver: getVitestPath,
    cleanHtml: (context) => {
      const container = cleanVitestContainer(context, context.pagePath);
      rewriteInternalLinks(context.$, context.doc, context.url, '.VPDoc .content-container a[href], main a[href]');
      return container;
    },
    titleResolver: (context) =>
      context.pagePath === 'index'
        ? 'Vitest'
        : sanitizeVitePressHeading(
            context.container.find('h1').first().text().trim() || context.doc.name
          ),
    descriptionResolver: (context) =>
      context.pagePath === 'index'
        ? "A Vite-native unit test framework. It's fast!"
        : context.container.find('h1').first().next('p').text().trim() || undefined,
    entryType: (context) => getVitestType(context.pagePath),
    collectEntries: (context) => collectVitestEntries(context)
  }
});


/**
 * @description Vitest 历史版本定义。
 * 当前版本保持无后缀，旧版本使用独立版本子域名。
 */
export const vitestVersionedDefinitions = createVersionedDocs(vitestDefinition, [
  {
    version: '3',
    release: '3.2.4',
    currentVersion: '3.2.4',
    baseUrl: 'https://v3.vitest.dev/',
    startUrls: ['https://v3.vitest.dev/guide/'],
    links: {
      home: 'https://v3.vitest.dev/',
      code: 'https://github.com/vitest-dev/vitest'
    },
    runExpectations: {
      minPageCount: 40,
      minEntryCount: 700,
      requiredPaths: ['index', 'guide/browser', 'guide/cli', 'api', 'api/assert', 'config'],
      requiredTypes: ['guide', 'browser', 'cli', 'api', 'config'],
      requiredAttributionIncludes: ['MIT License', 'VoidZero']
    }
  },
  {
    version: '2',
    release: '2.1.9',
    currentVersion: '2.1.9',
    baseUrl: 'https://v2.vitest.dev/',
    startUrls: ['https://v2.vitest.dev/guide/'],
    links: {
      home: 'https://v2.vitest.dev/',
      code: 'https://github.com/vitest-dev/vitest'
    },
    runExpectations: {
      minPageCount: 35,
      minEntryCount: 600,
      requiredPaths: ['index', 'guide/browser', 'guide/cli', 'api', 'api/assert', 'config'],
      requiredTypes: ['guide', 'browser', 'cli', 'api', 'config'],
      requiredAttributionIncludes: ['MIT License', 'VoidZero']
    }
  }
]);
