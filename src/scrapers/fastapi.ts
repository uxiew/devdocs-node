import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const FASTAPI_BASE_URL = 'https://fastapi.tiangolo.com/';
const FASTAPI_RELEASE = '0.115.6';
const FASTAPI_ALLOWED_PREFIXES = [
  'features',
  'python-types',
  'tutorial',
  'advanced',
  'async',
  'deployment',
  'project-generation'
];
const FASTAPI_ATTRIBUTION = [
  '&copy; 2018 Sebastián Ramírez',
  'Licensed under the MIT License.'
].join('<br>');

/**
 * @description 清理 FastAPI / MkDocs 标题文本。
 * @param text 原始文本。
 * @returns 适合页面标题与索引的文本。
 */
function sanitizeFastApiText(text: string): string {
  return text.replace(/\u00b6/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 URL pathname 转成 FastAPI 输出路径。
 * @param pathname URL pathname。
 * @returns 输出路径。
 */
function normalizeFastApiPath(pathname: string): string {
  const pagePath = pathname
    .replace(/^\/+|\/+$/gu, '')
    .replace(/\/index\.html?$/iu, '')
    .replace(/\/index$/iu, '')
    .replace(/\.html?$/iu, '');

  return pagePath || 'index';
}

/**
 * @description 将 FastAPI URL 转换为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getFastApiPath(_doc: DocDefinition, url: string): string {
  return normalizeFastApiPath(new URL(url).pathname);
}

/**
 * @description 规范化 FastAPI 文档 URL。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeFastApiUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (!/\.[a-z0-9]+$/iu.test(parsed.pathname) && !parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  if (parsed.pathname.endsWith('/index/')) {
    parsed.pathname = parsed.pathname.replace(/\/index\/$/iu, '/');
  }

  return parsed.toString();
}

/**
 * @description 判断 FastAPI 页面是否属于原版 only_patterns 范围。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitFastApiUrl(url: string): boolean {
  const pagePath = normalizeFastApiPath(new URL(url).pathname);

  return pagePath === 'index' || FASTAPI_ALLOWED_PREFIXES.some((prefix) => (
    pagePath === prefix || pagePath.startsWith(`${prefix}/`)
  ));
}

/**
 * @description 将 kebab/path 片段转成标题文本。
 * @param segment path 片段。
 * @returns 标题文本。
 */
function titleizeFastApiSegment(segment: string): string {
  return segment
    .split('-')
    .filter(Boolean)
    .map((word) => `${word[0]?.toUpperCase() ?? ''}${word.slice(1)}`)
    .join(' ');
}

/**
 * @description 把 MkDocs Material tabbed-set 改成线性可读内容。
 * @param context 页面上下文。
 */
function normalizeFastApiTabbedSets(context: RuleBasedDocPageContext): void {
  context.container.find('.tabbed-set').each((_index, element) => {
    const tabbedSet = context.$(element);
    const labels = tabbedSet.find('.tabbed-labels label').toArray();
    const blocks = tabbedSet.find('.tabbed-content .tabbed-block').toArray();

    blocks.forEach((block, index) => {
      const label = labels[index];

      if (label) {
        context.$(block).prepend(label);
      }
    });

    tabbedSet.find('> input, .tabbed-labels').remove();
  });
}

/**
 * @description 规整 FastAPI 代码块，贴近原版全部标为 Python 的行为。
 * @param context 页面上下文。
 */
function normalizeFastApiCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    const code = pre.find('code').first();

    pre.attr('class', 'language-python');
    pre.attr('data-language', 'python');
    pre.text((code.length ? code.text() : pre.text()).trim());
  });
}

/**
 * @description 清洗 FastAPI / MkDocs Material 页面主体。
 * @param context 规则化页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanFastApiContainer(context: RuleBasedDocPageContext) {
  const container = context.container;

  container.find('.headerlink').remove();

  if (context.pagePath === 'index') {
    container.find('#sponsors ~ p, #sponsors').remove();
  }

  normalizeFastApiTabbedSets(context);
  normalizeFastApiCodeBlocks(context);
  rewriteInternalLinks(context.$, context.doc, context.url, '.md-content a[href], main a[href]', {
    pathResolver: getFastApiPath
  });

  return container;
}

/**
 * @description 解析 FastAPI 页面标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolveFastApiTitle(context: RuleBasedDocPageContext): string {
  return sanitizeFastApiText(context.container.find('h1').first().text()) || context.doc.name;
}

/**
 * @description 获取 FastAPI 条目类型，复刻原版 path_parts 层级规则。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function resolveFastApiType(context: RuleBasedDocEntryContext): string {
  const pathParts = context.pagePath === 'index' ? [] : context.pagePath.split('/');

  if (pathParts.length <= 1) {
    return context.title;
  }

  const parentType = pathParts.slice(0, -1).map(titleizeFastApiSegment).join(': ');

  return `${parentType}: ${context.title}`;
}

/**
 * @description 收集 FastAPI h2 小节索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectFastApiEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = resolveFastApiType(context);
  const entries: SearchEntry[] = [];

  context.container.find('h2[id]').each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const name = sanitizeFastApiText(heading.text());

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
 * @description 获取 FastAPI 当前 GitHub release。
 * @param fetcher 远程获取器。
 * @returns release 版本。
 */
async function resolveFastApiVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/tiangolo/fastapi/releases/latest'
  );

  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description FastAPI 文档定义，用于压测 MkDocs Material、tabbed-set 和多分区 only_patterns。
 */
export const fastApiDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'fastapi',
  name: 'FastAPI',
  slug: 'fastapi',
  type: 'fastapi',
  baseUrl: FASTAPI_BASE_URL,
  startUrls: [FASTAPI_BASE_URL],
  currentVersion: FASTAPI_RELEASE,
  release: FASTAPI_RELEASE,
  attribution: FASTAPI_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 150,
    requiredPaths: ['index', 'features', 'tutorial/path-params', 'advanced/security/oauth2-scopes'],
    requiredTypes: ['FastAPI', 'Features', 'Tutorial: Path Parameters', 'Advanced: Security: OAuth2 scopes'],
    requiredAttributionIncludes: ['Sebastián Ramírez', 'MIT License']
  },
  links: {
    home: FASTAPI_BASE_URL,
    code: 'https://github.com/tiangolo/fastapi'
  },
  canonicalizeUrl: canonicalizeFastApiUrl,
  shouldVisit: shouldVisitFastApiUrl,
  discoverLinkSelector: '.md-content a[href], main a[href]',
  resolveVersion: resolveFastApiVersion,
  transform: {
    container: ({ $ }) => $('.md-content > .md-content__inner').first(),
    pathResolver: getFastApiPath,
    cleanHtml: cleanFastApiContainer,
    titleResolver: resolveFastApiTitle,
    entryType: resolveFastApiType,
    collectEntries: collectFastApiEntries
  }
});
