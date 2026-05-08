import type { DocDefinition, Fetcher } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const NEXTJS_RELEASE = '14.2.4';
const NEXTJS_BASE_URL = 'https://nextjs.org/docs/';
const NEXTJS_ATTRIBUTION = [
  '&copy; 2024 Vercel, Inc.',
  'Licensed under the MIT License.'
].join('<br>');

/**
 * @description 清理 Next.js 标题与索引文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeNextjsText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Next.js 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeNextjsUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/reference';
  } else if (parsed.pathname.startsWith('/docs/') && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/u, '');
  }

  return parsed.toString();
}

/**
 * @description Next.js URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getNextjsPagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(/^\/docs\/?/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'reference'
  );
}

/**
 * @description 判断 Next.js 文档 URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitNextjsUrl(url: string): boolean {
  return new URL(url).pathname.startsWith('/docs');
}

/**
 * @description 清理 Next.js `.prose` 主体。
 * @param context 页面上下文。
 */
function cleanNextjsContainer(context: RuleBasedDocPageContext): void {
  if (context.pagePath === 'reference' && !context.container.find('h1').length) {
    context.container.prepend('<h1>Next.js</h1>');
  }

  context.container
    .find(
      [
        '.zola-anchor',
        'div.sticky',
        'div.-mt-4',
        'footer',
        'div.feedback_inlineTriggerWrapper__o7yUx',
        'header',
        'nav',
        'div[class^="code-block_header"]'
      ].join(', ')
    )
    .remove();
  context.container.find('div').filter((_index, element) => context.$(element).text().includes('NEWS:')).remove();
  context.container.find('h2').filter((_index, element) => /sponsors/iu.test(context.$(element).text())).remove();
  context.container.find('#sponsor-table').remove();
  context.container.find('h1, h2, h3, h4').each((_index, element) => {
    const node = context.$(element);
    node.text(sanitizeNextjsText(node.text()));
  });
  context.container.find('pre > code').each((_index, element) => {
    const code = context.$(element);
    const pre = code.parent();
    pre.attr('data-language', 'typescript');
    pre.text(pre.text().trim());
  });
  rewriteInternalLinks(context.$, context.doc, context.url, '.prose a[href]', {
    pathResolver: (_doc, url) => getNextjsPagePath(url)
  });
}

/**
 * @description 推导 Next.js 条目名称。
 * @param context 条目上下文。
 * @returns 条目名。
 */
function resolveNextjsName(context: RuleBasedDocEntryContext): string {
  const name = sanitizeNextjsText(context.container.find('h1').first().text()) || context.doc.name;
  const parts = context.pagePath.split('/');

  if (parts.length >= 4) {
    const section = parts.at(-2)?.replace(/-/gu, ' ') ?? '';
    const sectionName = section.replace(/\b\w/gu, (char) => char.toUpperCase());

    return `${sectionName}: ${name}`;
  }

  return name;
}

/**
 * @description 推导 Next.js 条目类型。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolveNextjsType(context: RuleBasedDocEntryContext): string {
  const slug = context.pagePath;

  if (slug.startsWith('architecture')) {
    return 'Architecture';
  }

  if (slug.startsWith('community')) {
    return 'Community';
  }

  if (slug.startsWith('getting-started')) {
    return 'Getting Started';
  }

  if (slug.startsWith('messages')) {
    return 'Messages';
  }

  if (slug.startsWith('app/building-your-application')) {
    return 'Using App Router: Building your application';
  }

  if (slug.startsWith('app/api-reference')) {
    return 'Using App Router: api-reference';
  }

  if (slug.startsWith('app')) {
    return 'Using App Router';
  }

  if (slug.startsWith('pages/building-your-application')) {
    return 'Using Pages Router: Building your application';
  }

  if (slug.startsWith('pages/api-reference')) {
    return 'Using Pages Router: api-reference';
  }

  if (slug.startsWith('pages')) {
    return 'Using Pages Router';
  }

  return resolveNextjsName(context);
}

/**
 * @description 获取 Next.js npm 最新版本。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolveNextjsVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/next/latest');

  return response.version;
}

/**
 * @description Next.js 文档定义，迁移原版 `nextjs.rb`。
 */
export const nextjsDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'nextjs',
  name: 'Next.js',
  slug: 'nextjs',
  type: 'simple',
  baseUrl: NEXTJS_BASE_URL,
  startUrls: [`${NEXTJS_BASE_URL}reference/`],
  currentVersion: NEXTJS_RELEASE,
  release: NEXTJS_RELEASE,
  attribution: NEXTJS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 100,
    requiredPaths: ['reference', 'app/building-your-application/routing/defining-routes', 'pages/api-reference/functions/get-static-props'],
    requiredTypes: ['Using App Router: Building your application', 'Using Pages Router: api-reference'],
    requiredAttributionIncludes: ['Vercel', 'MIT License']
  },
  links: {
    home: 'https://www.nextjs.org/',
    code: 'https://github.com/vercel/next.js'
  },
  canonicalizeUrl: canonicalizeNextjsUrl,
  shouldVisit: shouldVisitNextjsUrl,
  discoverLinkSelector: '.prose a[href], nav a[href]',
  resolveVersion: resolveNextjsVersion,
  transform: {
    container: '.prose',
    pathResolver: (_doc, url) => getNextjsPagePath(url),
    cleanHtml: cleanNextjsContainer,
    titleResolver: (context) => resolveNextjsName({
      ...context,
      title: sanitizeNextjsText(context.container.find('h1').first().text())
    }),
    entryType: resolveNextjsType,
    rootEntryResolver: (context) => ({
      name: resolveNextjsName(context),
      path: context.pagePath,
      type: resolveNextjsType(context),
      description: context.description
    })
  }
});
