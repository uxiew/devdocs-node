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

const ROOT_PAGE_HTML = '<h1>Vite</h1><p>Next Generation Frontend Tooling</p>';

const SKIP_PATHS = new Set(['team', 'team.html']);
const SKIP_PATTERNS = [/^\/blog\b/i, /^\/plugins\b/i];

/**
 * @description 获取 Vite 页面输出路径。
 * - `/guide/` 作为根页输出为 `index`
 * - 其他页面去掉前导 `/`、可选的 `guide/` 前缀与 `.html`
 * @param _doc 文档定义。
 * @param url 页面地址。
 * @returns 规范化页面路径。
 */
function getVitePath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(url);
  const pathname = parsed.pathname.replace(/\/+$/, '');

  if (pathname === '/guide') {
    return 'index';
  }

  return pathname
    .replace(/^\/guide\//, '')
    .replace(/^\/+/, '')
    .replace(/\/index\.html?$/i, '')
    .replace(/\.html?$/i, '')
    .replace(/\/+$/, '') || 'index';
}

/**
 * @description 规范化 Vite 文档 URL。
 * @param url 原始地址。
 * @returns 规范化地址。
 */
function canonicalizeViteUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname !== '/' && !/\.[a-z0-9]+$/i.test(parsed.pathname)) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    if (parsed.pathname === '/guide') {
      parsed.pathname = '/guide/';
    }
  }

  return parsed.toString();
}

/**
 * @description 判断 Vite URL 是否应进入抓取队列。
 * @param url 待检查地址。
 * @returns 是否继续抓取。
 */
function shouldVisitViteUrl(url: string): boolean {
  const pathname = new URL(url).pathname.replace(/^\/+/, '');

  if (SKIP_PATHS.has(pathname)) {
    return false;
  }

  return !SKIP_PATTERNS.some((pattern) => pattern.test(`/${pathname}`));
}

/**
 * @description 清理 Vite 页面内容。
 * 根页直接对齐原版输出固定简介，其余页面沿用 VitePress 容器。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 命中的主内容容器。
 */
function cleanViteContainer(context: PageTransformContext, pagePath: string) {
  return cleanVitePressContainer(context, {
    pagePath,
    rootPageHtml: ROOT_PAGE_HTML,
    defaultLanguage: 'javascript'
  });
}

/**
 * @description 收集 Vite 页面附加索引项。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @param title 页面标题。
 * @returns 附加索引项。
 */
function collectViteEntries(
  context: RuleBasedDocEntryContext,
  pagePath: string,
  title: string
): SearchEntry[] {
  if (pagePath === 'index') {
    return [];
  }

  const entries: SearchEntry[] = [];

  context.container.find('h2[id], h3[id]').each((_index: number, element: AnyNode) => {
    const node = context.$(element);
    const id = node.attr('id');
    const name = sanitizeVitePressHeading(node.text());

    if (!id || !name) {
      return;
    }

    entries.push({
      name: `${title}: ${name}`,
      path: `${pagePath}#${id}`,
      type: title
    });
  });

  return entries;
}

/**
 * @description 获取 Vite 当前 npm release 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveViteVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/vite/latest'
  );

  return response.version;
}

/**
 * @description Vite 文档定义。
 * 当前先迁移当前版本，后续如需再接 `versioned-doc` 扩展多版本。
 */
export const viteDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'vite',
  name: 'Vite',
  slug: 'vite',
  type: 'simple',
  baseUrl: 'https://vite.dev/',
  startUrls: ['https://vite.dev/guide/'],
  currentVersion: '8.0.9',
  runExpectations: {
    minPageCount: 20,
    minEntryCount: 80,
    requiredPaths: ['index', 'features', 'config'],
    requiredTypes: ['Vite', 'Features', 'Configuring Vite'],
    requiredAttributionIncludes: ['MIT License', 'VoidZero']
  },
  attribution: '&copy; 2019-present, VoidZero Inc. and Vite contributors<br>Licensed under the MIT License.',
  links: {
    home: 'https://vite.dev/',
    code: 'https://github.com/vitejs/vite'
  },
  canonicalizeUrl: canonicalizeViteUrl,
  shouldVisit: shouldVisitViteUrl,
  discoverLinkSelector: '.VPDoc .content-container a[href]',
  resolveVersion: resolveViteVersion,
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
      'viteRemoveNoise'
    )
  ],
  transform: {
    container: ({ $ }) => {
      const content = $('.VPDoc .content-container').first();
      return content.length ? content : $('main').first();
    },
    pathResolver: getVitePath,
    cleanHtml: (context) => {
      const container = cleanViteContainer(context, context.pagePath);
      rewriteInternalLinks(context.$, context.doc, context.url, '.VPDoc .content-container a[href], main a[href]');
      return container;
    },
    titleResolver: (context) =>
      context.pagePath === 'index'
        ? 'Vite'
        : sanitizeVitePressHeading(
            context.container.find('h1').first().text().trim() || context.doc.name
          ),
    descriptionResolver: (context) =>
      context.pagePath === 'index'
        ? 'Next Generation Frontend Tooling'
        : context.container.find('h1').first().next('p').text().trim() || undefined,
    entryType: (context) => context.title,
    collectEntries: (context) =>
      collectViteEntries(context, context.pagePath, context.title)
  }
});


/**
 * @description Vite 历史版本定义。
 * 与原版 DevDocs 对齐：保留当前版本为无后缀文档，旧版本作为 `vite~x`。
 */
export const viteVersionedDefinitions = createVersionedDocs(viteDefinition, [
  {
    version: '7',
    release: '7.3.1',
    currentVersion: '7.3.1',
    baseUrl: 'https://v7.vite.dev/',
    startUrls: ['https://v7.vite.dev/guide/'],
    links: {
      home: 'https://v7.vite.dev/',
      code: 'https://github.com/vitejs/vite'
    }
  },
  {
    version: '6',
    release: '6.3.5',
    currentVersion: '6.3.5',
    baseUrl: 'https://v6.vite.dev/',
    startUrls: ['https://v6.vite.dev/guide/'],
    links: {
      home: 'https://v6.vite.dev/',
      code: 'https://github.com/vitejs/vite'
    }
  },
  {
    version: '5',
    release: '5.4.11',
    currentVersion: '5.4.11',
    baseUrl: 'https://v5.vite.dev/',
    startUrls: ['https://v5.vite.dev/guide/'],
    links: {
      home: 'https://v5.vite.dev/',
      code: 'https://github.com/vitejs/vite'
    }
  },
  {
    version: '4',
    release: '4.5.5',
    currentVersion: '4.5.5',
    baseUrl: 'https://v4.vite.dev/',
    startUrls: ['https://v4.vite.dev/guide/'],
    links: {
      home: 'https://v4.vite.dev/',
      code: 'https://github.com/vitejs/vite'
    }
  },
  {
    version: '3',
    release: '3.2.11',
    currentVersion: '3.2.11',
    baseUrl: 'https://v3.vite.dev/',
    startUrls: ['https://v3.vite.dev/guide/'],
    links: {
      home: 'https://v3.vite.dev/',
      code: 'https://github.com/vitejs/vite'
    }
  }
]);
