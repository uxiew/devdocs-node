import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const GIT_RELEASE = '2.54.0';
const GIT_BASE_URL = 'https://git-scm.com/docs/';
const GIT_ATTRIBUTION = [
  '&copy; 2005&ndash;2026 Linus Torvalds and others',
  'Licensed under the GNU General Public License version 2.'
].join('<br>');
const GIT_EXTRA_START_PATHS = [
  'git-archimport',
  'git-cherry',
  'git-citool',
  'git-column',
  'git-cvsexportcommit',
  'git-for-each-repo',
  'git-get-tar-commit-id',
  'git-http-fetch',
  'git-http-push',
  'git-merge-file',
  'git-merge-index',
  'git-merge-one-file',
  'git-merge-tree',
  'git-mktree',
  'git-p4',
  'git-pack-redundant',
  'git-quiltimport',
  'git-replay',
  'git-sh-i18n',
  'git-sh-i18n--envsubst',
  'git-sh-setup',
  'git-show-index',
  'git-unpack-file',
  'git-verify-commit',
  'gitformat-index',
  'scalar'
];
const GIT_SKIP_PATHS = new Set(['api-index', 'howto-index']);

/**
 * @description 清理 Git 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeGitText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 首字母大写并降低其余字符，贴近原版 Git filter 对全大写标题的处理。
 * @param text 原始标题。
 * @returns 归一化标题。
 */
function capitalizeGitHeading(text: string): string {
  const normalized = sanitizeGitText(text).toLowerCase();

  return normalized ? `${normalized[0]!.toUpperCase()}${normalized.slice(1)}` : '';
}

/**
 * @description Git 文档 URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getGitPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(new URL(GIT_BASE_URL).pathname, '')
      .replace(/\.html$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'git'
  );
}

/**
 * @description 规范化 Git 文档 URL，兼容原版 `.html` 路径与当前无扩展名路径。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeGitUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/git';
  }

  parsed.pathname = parsed.pathname.replace(/\.html$/u, '');

  return parsed.toString();
}

/**
 * @description 判断 Git 页面是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitGitUrl(url: string): boolean {
  const pagePath = getGitPagePath(url);

  return pagePath.length > 0 && !pagePath.includes('/') && !GIT_SKIP_PATHS.has(pagePath);
}

/**
 * @description 解除包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapGitNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 处理 Git 代码块语言。
 * @param context 页面上下文。
 */
function normalizeGitCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const content = node.text().replace(/\t/gu, '        ');
    node.text(content);

    if (content.startsWith('git ')) {
      node.attr('data-language', 'shell');
    } else if (content.startsWith('$')) {
      node.attr('data-language', 'shell-session');
    }
  });
}

/**
 * @description 清洗 Git 文档页面。
 * @param context 页面上下文。
 */
function cleanGitContainer(context: RuleBasedDocPageContext): void {
  context.container.find('h1 + h2, #_git + div, #_git').remove();
  unwrapGitNodes(context, '> div, pre > tt, pre > em, div.paragraph');

  if (context.pagePath === 'git') {
    const rootTitle = context.container.children('h1').first();
    if (rootTitle.length) {
      rootTitle.text('Git');
    } else {
      context.container.prepend('<h1>Git</h1>');
    }
  } else if (!context.container.children('h1').length) {
    context.container.prepend(`<h1>${context.pagePath}</h1>`);
  }

  context.container.children('h1').each((_index, element) => {
    const node = context.$(element);
    node.text(sanitizeGitText(node.text()).replace(/\(\d\) Manual Page/gu, ''));
  });

  if (!context.container.children('h2').length) {
    context.container.find('h3').each((_index, element) => {
      element.tagName = 'h2';
    });
  }

  context.container.find('h2').each((_index, element) => {
    const node = context.$(element);
    node.text(capitalizeGitHeading(node.text()));
  });
  context.container.find('tt, p > em').each((_index, element) => {
    element.tagName = 'code';
  });
  normalizeGitCodeBlocks(context);
  rewriteInternalLinks(context.$, context.doc, context.url, '#main a[href]', {
    pathResolver: (_doc, url) => getGitPagePath(url)
  });
}

/**
 * @description 推导 Git 页面/entry 名称。
 * @param context 页面上下文。
 * @returns entry 名称。
 */
function resolveGitName(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'user-manual') {
    return 'User Manual';
  }

  return context.pagePath.replace('-', ' ');
}

/**
 * @description 从 topics dropdown 中查找页面所属分类。
 * @param context 条目上下文。
 * @returns 分类名称。
 */
function findGitTopicsType(context: RuleBasedDocEntryContext): string | undefined {
  let type: string | undefined;

  context.$('#topics-dropdown a[href]').each((_index, element) => {
    if (type) {
      return;
    }

    const href = context.$(element).attr('href');

    if (!href) {
      return;
    }

    const path = getGitPagePath(new URL(href, context.url).toString());

    if (path === context.pagePath) {
      type = sanitizeGitText(context.$(element).parents('ul').first().prev().text());
    }
  });

  return type;
}

/**
 * @description 推导 Git entry 类型。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
function resolveGitType(context: RuleBasedDocEntryContext): string {
  return (
    findGitTopicsType(context) ??
    (context.pagePath === 'git' || context.pagePath.startsWith('git-')
      ? 'Git'
      : 'Miscellaneous')
  );
}

/**
 * @description 获取 Git 最新版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本。
 */
async function resolveGitVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://git-scm.com/');

  return html.match(/class=["'][^"']*version[^"']*["'][^>]*>([^<]+)/u)?.[1]?.trim();
}

/**
 * @description Git 文档定义，迁移原版 `git.rb`。
 */
export const gitDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'git',
  name: 'Git',
  slug: 'git',
  type: 'git',
  baseUrl: GIT_BASE_URL,
  startUrls: [
    `${GIT_BASE_URL}git`,
    ...GIT_EXTRA_START_PATHS.map((path) => `${GIT_BASE_URL}${path}`)
  ],
  currentVersion: GIT_RELEASE,
  release: GIT_RELEASE,
  attribution: GIT_ATTRIBUTION,
  runExpectations: {
    minPageCount: 150,
    minEntryCount: 150,
    requiredPaths: ['git', 'git-status', 'git-commit'],
    requiredTypes: ['Git', 'Basic Snapshotting'],
    requiredAttributionIncludes: ['Linus Torvalds', 'GNU General Public License']
  },
  links: {
    home: 'https://git-scm.com/',
    code: 'https://github.com/git/git'
  },
  canonicalizeUrl: canonicalizeGitUrl,
  shouldVisit: shouldVisitGitUrl,
  discoverLinkSelector: '#content a[href], #topics-dropdown a[href]',
  resolveVersion: resolveGitVersion,
  transform: {
    container: '#main',
    pathResolver: (_doc, url) => getGitPagePath(url),
    cleanHtml: cleanGitContainer,
    titleResolver: resolveGitName,
    entryType: resolveGitType
  }
});
