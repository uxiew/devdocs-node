import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { normalizeTokenLineCodeBlocks } from '../html-core/code-blocks.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const NPM_RELEASE = '10.2.5';
const NPM_BASE_URL = 'https://docs.npmjs.com/';
const NPM_ATTRIBUTION = [
  '&copy; npm, Inc. and Contributors',
  'Licensed under the npm License.',
  'npm is a trademark of npm, Inc.'
].join('<br>');
const NPM_SKIP_PATHS = new Set([
  'all',
  'misc/index',
  'cli',
  'organizations',
  'organizations/',
  'orgs',
  'removing-members-from-your-org',
  'adding-members-to-your-org',
  'downloading-and-installing-packages'
]);
const NPM_SKIP_PATTERNS = [
  /^enterprise/u,
  /^company/u,
  /^policies/u,
  /^cli\/v[6-9](?:\/|$)/u
];
const NPM_PATH_REPLACEMENTS: Array<[string, string]> = [
  ['private-modules/intro', 'creating-and-publishing-private-packages'],
  ['managing-team-access-to-packages', 'managing-team-access-to-organization-packages'],
  ['about-package-json-and-package-lock-json-files', 'creating-a-package-json-file'],
  ['cli/npm', 'cli/v10/commands/npm/'],
  ['cli/config', 'cli/v10/commands/npm-config/'],
  ['misc/registry', 'cli/v10/using-npm/registry/'],
  ['cli/publish', 'cli/v10/commands/npm-publish/'],
  ['cli/install', 'cli/v10/commands/npm-install/'],
  ['files/package.json', 'cli/v10/configuring-npm/package-json/']
];

/**
 * @description 清理 npm 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeNpmText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description npm docs URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getNpmPagePath(url: string): string {
  return new URL(url).pathname.replace(/^\/+|\/+$/gu, '') || 'index';
}

/**
 * @description 规范化 npm docs URL 并应用原版重复页面修正。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeNpmUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  let pathname = parsed.pathname.replace(/^\/+/, '');

  for (const [from, to] of NPM_PATH_REPLACEMENTS) {
    pathname = pathname.replace(from, to);
  }

  if (pathname !== '' && pathname.endsWith('/')) {
    pathname = pathname.replace(/\/+$/u, '');
  }

  parsed.pathname = `/${pathname}`;

  return parsed.toString();
}

/**
 * @description 判断 npm docs URL 是否应进入队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitNpmUrl(url: string): boolean {
  const path = getNpmPagePath(url);

  if (path !== 'index' && new URL(url).pathname.endsWith('/')) {
    return false;
  }

  return !NPM_SKIP_PATHS.has(path) && !NPM_SKIP_PATTERNS.some((pattern) => pattern.test(path));
}

/**
 * @description 清洗 npm docs 页面。
 * @param context 页面上下文。
 */
function cleanNpmContainer(context: RuleBasedDocPageContext): void {
  normalizeTokenLineCodeBlocks(context.$, 'main pre');
  context.container
    .find(
      [
        'details',
        'nav[aria-label="Breadcrumbs"]',
        '.gtWOdv',
        '.ezMiXD',
        '.gOhcvK'
      ].join(', ')
    )
    .remove();
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    node.text(node.text().trim());
    node.attr('data-language', 'javascript');
  });
  rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href]', {
    pathResolver: (_doc, url) => getNpmPagePath(url)
  });
}

/**
 * @description 推导 npm 页面类型。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveNpmType(context: RuleBasedDocEntryContext): string {
  return sanitizeNpmText(context.$('nav[aria-label="Breadcrumbs"] li').first().text()) || 'npm';
}

/**
 * @description 收集 npm config/package.json settings entries。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectNpmEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  if (context.title === 'config') {
    context.container.find('h4[id]').each((_index, element) => {
      const id = context.$(element).attr('id');

      if (id) {
        entries.push({ name: id, path: `${context.pagePath}#${id}`, type: 'Config Settings' });
      }
    });
  }

  if (context.title === 'package.json') {
    context.container.find('h3[id]').each((_index, element) => {
      const id = context.$(element).attr('id');

      if (id) {
        entries.push({ name: id, path: `${context.pagePath}#${id}`, type: 'Package.json Settings' });
      }
    });
  }

  return entries;
}

/**
 * @description 获取 npm CLI 最新 release。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveNpmVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/npm/cli/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description npm docs 定义，迁移原版 `npm.rb`。
 */
export const npmDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'npm',
  name: 'npm',
  slug: 'npm',
  type: 'npm',
  baseUrl: NPM_BASE_URL,
  startUrls: [NPM_BASE_URL],
  currentVersion: NPM_RELEASE,
  release: NPM_RELEASE,
  attribution: NPM_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 100,
    requiredPaths: ['index', 'cli/v10/commands/npm-install', 'cli/v10/configuring-npm/package-json'],
    requiredTypes: ['Config Settings', 'Package.json Settings'],
    requiredAttributionIncludes: ['npm, Inc.', 'npm License']
  },
  links: {
    home: 'https://www.npmjs.com/',
    code: 'https://github.com/npm/npm'
  },
  canonicalizeUrl: canonicalizeNpmUrl,
  shouldVisit: shouldVisitNpmUrl,
  discoverLinkSelector: 'main a[href], nav a[href]',
  resolveVersion: resolveNpmVersion,
  transform: {
    container: 'main',
    pathResolver: (_doc, url) => getNpmPagePath(url),
    cleanHtml: cleanNpmContainer,
    titleResolver: (context) =>
      sanitizeNpmText(context.container.find('h1').first().text()) || context.doc.name,
    entryType: resolveNpmType,
    collectEntries: collectNpmEntries
  }
});
