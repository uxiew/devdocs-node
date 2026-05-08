import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const TAILWIND_RELEASE = '4.1.11';
const TAILWIND_BASE_URL = 'https://tailwindcss.com/docs/';
const TAILWIND_ATTRIBUTION = '&copy; Tailwind Labs Inc.';
const TAILWIND_SEMANTIC_CLASSES = new Set([
  'code',
  'color-swatch',
  'color-swatch-container',
  'color-tone-information',
  'color-swatch-group',
  'color',
  'colors',
  'long-quick-reference'
]);
const TAILWIND_SKIP_PATTERNS = [
  /\/browser-support$/u,
  /\/editor-setup$/u,
  /\/installation$/u,
  /\/optimizing-for-production$/u,
  /\/upgrade-guide/u,
  /\/using-with-preprocessors/u
];

/**
 * @description 清理 Tailwind CSS 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeTailwindText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Tailwind CSS URL，并保留原版 redirect 修正。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeTailwindUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname.includes('installation/')) {
    parsed.pathname = '/docs/installation';
  }

  if (parsed.pathname.endsWith('/text-color')) {
    parsed.pathname = '/docs/color';
  }

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/';
  } else if (parsed.pathname.startsWith('/docs/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description Tailwind URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getTailwindPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(/^\/docs\/?/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 判断 Tailwind URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitTailwindUrl(url: string): boolean {
  const pathname = new URL(url).pathname;

  return !TAILWIND_SKIP_PATTERNS.some((pattern) => pattern.test(pathname));
}

/**
 * @description 清理 Tailwind utility class，仅保留少量语义 class。
 * @param context 页面上下文。
 */
function cleanupTailwindClasses(context: RuleBasedDocPageContext): void {
  context.container.find('*[class]').each((_index, element) => {
    const node = context.$(element);
    const classes = (node.attr('class') ?? '')
      .split(/\s+/u)
      .filter((className) => TAILWIND_SEMANTIC_CLASSES.has(className));

    if (classes.length) {
      node.attr('class', classes.join(' '));
    } else {
      node.removeAttr('class');
    }
  });
}

/**
 * @description 规整 Tailwind 代码块。
 * @param context 页面上下文。
 */
function normalizeTailwindCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre > code:first-child').each((_index, element) => {
    const code = context.$(element);
    const pre = code.parent();
    const rawContent = code.text();
    const lineContent = code.find('.line').length
      ? code.find('.line').map((_lineIndex, line) => context.$(line).text()).toArray().join('\n')
      : rawContent;
    const language = rawContent.includes('function')
      ? 'jsx'
      : rawContent.includes('</')
        ? 'html'
        : 'css';

    pre.attr('data-language', language);
    pre.text(lineContent.trim());
  });
}

/**
 * @description 清洗 Tailwind CSS 文档页面。
 * @param context 页面上下文。
 */
function cleanTailwindContainer(context: RuleBasedDocPageContext): void {
  context.container.find('h1').each((_index, element) => {
    const node = context.$(element);
    context.container.prepend(node);
  });
  context.container
    .find(
      [
        '#__next > .sticky',
        'div.fixed.inset-x-0.top-0',
        '#__next .absolute',
        '.fixed',
        'nav',
        'footer',
        '.row-start-5',
        '.mt-4.-mb-3',
        'figure',
        'svg',
        '.flex.space-x-2',
        '.flex.text-slate-400.text-xs.leading-6',
        '.px-3.pt-0\\.5.pb-1\\.5',
        'hr'
      ].join(', ')
    )
    .remove();
  context.container.find('p[data-section], header#header > div:first-child > p:first-child').remove();
  context.container.find('div > button').filter((_index, element) => /Show (?:all classes|more)/u.test(context.$(element).text())).each((_index, element) => {
    context.$(element).parent().remove();
  });
  context.container.find('#class-reference, #quick-reference').each((_index, element) => {
    const node = context.$(element);
    const referenceContainer = node.parent();
    const rows = referenceContainer.find('tr');

    if (rows.length > 10) {
      referenceContainer.children().not(node).first().attr('class', 'long-quick-reference');
    }
  });
  normalizeTailwindCodeBlocks(context);
  context.container.find('h2, h3').each((_index, element) => {
    const node = context.$(element);
    node.text(sanitizeTailwindText(node.text()));
  });
  cleanupTailwindClasses(context);
  rewriteInternalLinks(context.$, context.doc, context.url, 'main a[href]', {
    pathResolver: (_doc, url) => getTailwindPagePath(url)
  });
}

/**
 * @description 找到当前页面在 Tailwind 导航中的链接。
 * @param context 条目上下文。
 * @returns 当前导航链接。
 */
function findTailwindNavLink(context: RuleBasedDocEntryContext) {
  const pagePath = context.pagePath === 'index' ? '' : context.pagePath;
  const exact = context.$(`nav li a[href="/docs/${pagePath}"], nav li a[href$="/${pagePath}"]`).first();

  if (exact.length) {
    return exact;
  }

  return context.$(`nav li a[href*="${pagePath}"]`).first();
}

/**
 * @description 推导 Tailwind 条目名称。
 * @param context 条目上下文。
 * @returns 名称。
 */
function resolveTailwindName(context: RuleBasedDocEntryContext): string {
  return sanitizeTailwindText(findTailwindNavLink(context).text()) || context.title;
}

/**
 * @description 推导 Tailwind 条目类型。
 * @param context 条目上下文。
 * @returns 类型。
 */
function resolveTailwindType(context: RuleBasedDocEntryContext): string {
  const link = findTailwindNavLink(context);
  const list = link.parents('ul').last();
  const previous = list.prev();

  return sanitizeTailwindText(previous.text()) || context.title;
}

/**
 * @description 获取 Tailwind CSS 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveTailwindVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/tailwindlabs/tailwindcss/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description Tailwind CSS 文档定义，迁移原版当前 v4 `tailwindcss.rb`。
 */
export const tailwindCssDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'tailwindcss',
  name: 'Tailwind CSS',
  slug: 'tailwindcss',
  type: 'tailwindcss',
  baseUrl: TAILWIND_BASE_URL,
  startUrls: [TAILWIND_BASE_URL],
  currentVersion: TAILWIND_RELEASE,
  release: TAILWIND_RELEASE,
  attribution: TAILWIND_ATTRIBUTION,
  runExpectations: {
    minPageCount: 200,
    minEntryCount: 200,
    requiredPaths: ['index', 'color', 'hover-focus-and-other-states'],
    requiredTypes: ['Core Concepts', 'Styling'],
    requiredAttributionIncludes: ['Tailwind Labs']
  },
  links: {
    home: 'https://tailwindcss.com/',
    code: 'https://github.com/tailwindlabs/tailwindcss'
  },
  canonicalizeUrl: canonicalizeTailwindUrl,
  shouldVisit: shouldVisitTailwindUrl,
  discoverLinkSelector: 'nav a[href], main a[href]',
  resolveVersion: resolveTailwindVersion,
  transform: {
    container: ({ $ }) => $('main').first(),
    pathResolver: (_doc, url) => getTailwindPagePath(url),
    cleanHtml: cleanTailwindContainer,
    titleResolver: (context) =>
      sanitizeTailwindText(context.container.find('h1').first().text()) || context.doc.name,
    rootEntryResolver: (context) => ({
      name: resolveTailwindName(context),
      path: context.pagePath,
      type: resolveTailwindType(context),
      description: context.description
    })
  }
});
