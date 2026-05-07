import type {
  DocDefinition,
  Fetcher,
  LinkDiscoveryContext,
  PageTransformContext
} from '../domain/contracts.js';
import { collectScopedInternalLinks, rewriteInternalLinks } from './shared/link-helpers.js';
import { toDocPathForDoc } from '../pipeline/path.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext
} from './rule-based-doc.js';

const ESLINT_ATTRIBUTION =
  '&copy; OpenJS Foundation and other contributors<br>Licensed under the MIT License.';
const SKIP_PATH_PATTERNS = [/maintain/u, /migrating/u, /migrate/u, /^versions/u, /rule-deprecation/u];
const SKIP_PATHS = new Set(['about', 'about/', 'versions']);

/**
 * @description 清理 ESLint 文档标题与侧边栏文本。
 * @param text 原始文本。
 * @returns 可用于索引的文本。
 */
function sanitizeEslintText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * @description 将 ESLint URL 转为稳定规范形态，避免 hash/search 与尾斜杠重复抓取。
 * @param url 原始 URL。
 * @returns 规范化 URL。
 */
function canonicalizeEslintUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs/latest' || parsed.pathname === '/docs/latest/') {
    parsed.pathname = '/docs/latest/';
  } else if (parsed.pathname.startsWith('/docs/latest/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 ESLint 文档 URL 是否应该进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否继续抓取。
 */
function shouldVisitEslintUrl(url: string): boolean {
  const basePath = '/docs/latest/';
  const pathname = new URL(url).pathname;
  const relativePath = pathname.startsWith(basePath)
    ? pathname.slice(basePath.length).replace(/^\/+|\/+$/gu, '')
    : pathname.replace(/^\/+|\/+$/gu, '');

  if (SKIP_PATHS.has(relativePath) || SKIP_PATHS.has(`${relativePath}/`)) {
    return false;
  }

  return !SKIP_PATH_PATTERNS.some((pattern) => pattern.test(relativePath));
}

/**
 * @description 从当前激活的 ESLint 侧边栏节点推导顶层分类。
 * @param context 规则化条目上下文。
 * @returns 顶层分类名称。
 */
function resolveSidebarType(context: RuleBasedDocEntryContext): string | undefined {
  const activeLink = context.$('nav.docs-index [aria-current], .docs-index [aria-current]').first();

  if (!activeLink.length) {
    return undefined;
  }

  const ancestors = activeLink.parents('li').toArray();
  const topLevelItem = ancestors[ancestors.length - 1];
  const type = topLevelItem
    ? sanitizeEslintText(context.$(topLevelItem).children('a').first().text())
    : sanitizeEslintText(activeLink.text());

  return type.startsWith('integrate') ? type.replace(/^integrate/u, 'Integrate') : type;
}

/**
 * @description 推导 ESLint 页面条目类型，贴近原版 entries filter。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function getEslintEntryType(context: RuleBasedDocEntryContext): string | undefined {
  if (context.pagePath.startsWith('rules')) {
    return 'Rules';
  }

  return resolveSidebarType(context) ?? (context.pagePath === 'index' ? 'ESLint' : undefined);
}

/**
 * @description 规整 ESLint Prism 代码块为纯文本 `pre[data-language]`。
 * @param context 页面转换上下文。
 */
function normalizeEslintCodeBlocks(context: PageTransformContext): void {
  context.$('.docs-main__content pre, #main pre').each((_index, element) => {
    const node = context.$(element);
    const language =
      node.attr('class')?.match(/language-([\w-]+)/u)?.[1] ??
      node.find('code').attr('class')?.match(/language-([\w-]+)/u)?.[1];

    node.find('.line-numbers-wrapper').remove();
    node.text(node.text().trim());
    node.removeAttr('class');
    node.removeAttr('style');

    if (language) {
      node.attr('data-language', language);
    }
  });
}

/**
 * @description 清洗 ESLint 文档主内容容器。
 * @param context 页面转换上下文。
 * @returns 清洗后的内容容器。
 */
function cleanEslintContainer(context: PageTransformContext) {
  const container = context.$('.docs-main__content').first().length
    ? context.$('.docs-main__content').first()
    : context.$('#main').first();

  normalizeEslintCodeBlocks(context);
  container.find('.docs-toc, .eslint-ad, .glyphicon, hr, colgroup, td:empty').remove();
  container.find('.line-numbers-wrapper, .resource__image, .resource__domain').remove();
  container.find('.container').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
  container.find('code, p').removeAttr('class');
  container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('style');
  });

  rewriteInternalLinks(context.$, context.doc, context.url, '.docs-main__content a[href], #main a[href]');

  return container;
}


/**
 * @description 收集 ESLint 站内链接。
 * 默认只跟随侧边栏，避免正文里的历史相对链接生成 404；规则索引页额外收集规则详情页。
 * @param context 链接发现上下文。
 * @returns 需要进入队列的 URL 列表。
 */
function discoverEslintLinks(context: LinkDiscoveryContext): string[] {
  const links = new Set(
    collectScopedInternalLinks(
      context.$,
      context.doc,
      context.url,
      'nav.docs-index a[href], .docs-index a[href]'
    )
  );
  const currentPath = toDocPathForDoc(context.doc, context.url);

  if (currentPath === 'rules') {
    context.$('.docs-main__content a[href], #main a[href]').each((_index, element) => {
      const href = context.$(element).attr('href');

      if (!href || href.startsWith('#') || href.startsWith('mailto:')) {
        return;
      }

      const resolvedUrl = new URL(href, context.url).toString();
      const canonicalUrl = context.doc.canonicalizeUrl?.(resolvedUrl) ?? resolvedUrl;
      const { pathname } = new URL(canonicalUrl);

      if (pathname.startsWith('/docs/latest/rules/') && context.doc.shouldVisit?.(canonicalUrl, context.url) !== false) {
        links.add(canonicalUrl);
      }
    });
  }

  return [...links];
}

/**
 * @description 获取 ESLint 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveEslintVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(
    'https://registry.npmjs.org/eslint/latest'
  );

  return response.version;
}

/**
 * @description ESLint 文档定义。
 */
export const eslintDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'eslint',
  name: 'ESLint',
  slug: 'eslint',
  type: 'simple',
  baseUrl: 'https://eslint.org/docs/latest/',
  startUrls: ['https://eslint.org/docs/latest/'],
  currentVersion: '10.3.0',
  attribution: ESLINT_ATTRIBUTION,
  runExpectations: {
    minPageCount: 200,
    minEntryCount: 200,
    requiredPaths: ['index', 'use/getting-started', 'use/configure/rules', 'rules/no-unused-vars'],
    requiredTypes: ['ESLint', 'Use ESLint in Your Project', 'Rules'],
    requiredAttributionIncludes: ['OpenJS Foundation', 'MIT License']
  },
  links: {
    home: 'https://eslint.org/',
    code: 'https://github.com/eslint/eslint'
  },
  canonicalizeUrl: canonicalizeEslintUrl,
  shouldVisit: shouldVisitEslintUrl,
  discoverLinks: discoverEslintLinks,
  resolveVersion: resolveEslintVersion,
  transform: {
    container: ({ $ }) => {
      const content = $('.docs-main__content').first();
      return content.length ? content : $('#main').first();
    },
    cleanHtml: cleanEslintContainer,
    titleResolver: (context) =>
      sanitizeEslintText(context.container.find('h1').first().text()) || context.doc.name,
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: getEslintEntryType
  }
});
