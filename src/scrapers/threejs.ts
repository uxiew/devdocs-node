import type {
  DocDefinition,
  Fetcher,
  LinkDiscoveryContext,
  PageTransformContext,
  SearchEntry,
  TransformResult
} from '../domain/contracts.js';
import { getRunMap } from '../runtime/run-state.js';
import { rewriteInternalLinks } from '../html-core/links.js';

const THREEJS_RELEASE = '184';
const THREEJS_BASE_URL = 'https://threejs.org/docs/';
const THREEJS_DOC_INDEX_URL = `${THREEJS_BASE_URL}index.html`;
const THREEJS_DOC_PAGES_URL = `${THREEJS_BASE_URL}pages/`;
const THREEJS_MANUAL_BASE_URL = 'https://threejs.org/manual/';
const THREEJS_MANUAL_LIST_URL = `${THREEJS_MANUAL_BASE_URL}list.json`;
const THREEJS_ATTRIBUTION = [
  '&copy; 2010&ndash;2026 Three.js Authors',
  'Licensed under the MIT License.'
].join('<br>');

const THREEJS_TYPES = Symbol('threeJsTypes');

interface ThreePackageInfo {
  version?: string;
}

/**
 * @description 清理 Three.js 文本。
 * @param text 原始文本。
 * @returns 归一化后的文本。
 */
function sanitizeThreeText(text: string): string {
  return text.replace(/\u200B/gu, '').replace(/[\r\n\t]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 slug 片段转换为标题。
 * @param text slug 片段。
 * @returns 标题文本。
 */
function titleizeThreeSegment(text: string): string {
  return text
    .replace(/[-_]+/gu, ' ')
    .replace(/\b\w/gu, (char) => char.toUpperCase());
}

/**
 * @description 生成稳定 heading id。
 * @param text heading 文本。
 * @returns id。
 */
function slugifyHeading(text: string): string {
  return sanitizeThreeText(text).toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '');
}

/**
 * @description 安全解析 JSON。
 * @param text JSON 文本。
 * @returns 解析结果或 undefined。
 */
function parseJson<T>(text: string): T | undefined {
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

/**
 * @description 判断值是否是普通对象。
 * @param value 待检查值。
 * @returns 是否为对象。
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @description 将 Three.js URL 转换为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getThreeJsPagePath(url: string): string {
  const parsed = new URL(url, THREEJS_BASE_URL);

  if (parsed.pathname.startsWith('/docs/pages/')) {
    return `api/${parsed.pathname.split('/').pop()?.replace(/\.html$/u, '') ?? 'index'}`;
  }

  if (parsed.pathname.startsWith('/manual/') && parsed.pathname.endsWith('.html')) {
    return `manual/${parsed.pathname.replace(/^\/manual\//u, '').replace(/\.html$/u, '')}`;
  }

  if (parsed.pathname === '/manual/list.json') {
    return 'manual/list';
  }

  return 'index';
}

/**
 * @description 规范化 Three.js 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeThreeJsUrl(url: string): string {
  const parsed = new URL(url, THREEJS_BASE_URL);
  const hashPath = parsed.hash.slice(1);

  if ((parsed.pathname === '/manual/' || parsed.pathname === '/manual') && hashPath.startsWith('en/')) {
    parsed.pathname = `/manual/${hashPath}.html`;
  }

  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/') {
    parsed.pathname = '/docs/index.html';
  }

  if (parsed.pathname === '/manual' || parsed.pathname === '/manual/') {
    parsed.pathname = '/manual/list.json';
  }

  const docsRootPage = parsed.pathname.match(/^\/docs\/([^/]+\.html)$/u);
  if (docsRootPage && docsRootPage[1] !== 'index.html') {
    parsed.pathname = `/docs/pages/${docsRootPage[1]}`;
  }

  return parsed.toString();
}

/**
 * @description 判断 URL 是否在 Three.js 抓取范围内。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitThreeJsUrl(url: string): boolean {
  const parsed = new URL(url);

  if (parsed.origin !== 'https://threejs.org') {
    return false;
  }

  if (parsed.pathname === '/docs/index.html' || parsed.pathname === '/manual/list.json') {
    return true;
  }

  if (parsed.pathname.startsWith('/docs/pages/')) {
    return parsed.pathname.endsWith('.html') && !/\b(?:editor|examples|TSL)\.html$/u.test(parsed.pathname);
  }

  return parsed.pathname.startsWith('/manual/en/') && parsed.pathname.endsWith('.html');
}

/**
 * @description 从 Three.js docs index 提取 API 页面链接，并记录页面类型。
 * @param context 链接发现上下文。
 * @returns API 页面 URL。
 */
function discoverThreeJsApiLinks(context: LinkDiscoveryContext): string[] {
  const links = new Set<string>();
  let section = 'API';
  let category = '';

  context.$('#content').children().each((_index, element) => {
    const node = context.$(element);

    if (node.is('h2')) {
      section = sanitizeThreeText(node.text()) || section;
      category = '';
      return;
    }

    if (node.is('h3')) {
      category = sanitizeThreeText(node.text());
      return;
    }

    node.find('a[href$=".html"]').each((_linkIndex, linkElement) => {
      const href = context.$(linkElement).attr('href');

      if (!href) {
        return;
      }

      const filename = href.split('/').pop();
      if (!filename) {
        return;
      }

      const url = `${THREEJS_DOC_PAGES_URL}${filename}`;
      const pagePath = getThreeJsPagePath(url);
      getRunMap<string, string>(context, THREEJS_TYPES).set(pagePath, category || section || 'API');
      links.add(url);
    });
  });

  return [...links];
}

/**
 * @description 从 Three.js manual list.json 提取英文手册页面，并记录分类。
 * @param context 链接发现上下文。
 * @returns manual 页面 URL。
 */
function discoverThreeJsManualLinks(context: LinkDiscoveryContext): string[] {
  const links = new Set<string>();
  const data = parseJson<{ en?: Record<string, unknown> }>(context.html);

  const visit = (node: Record<string, unknown>, category: string): void => {
    for (const [label, value] of Object.entries(node)) {
      if (typeof value === 'string') {
        const page = value.split('#')[0] ?? value;
        const url = `${THREEJS_MANUAL_BASE_URL}${page}.html`;
        getRunMap<string, string>(context, THREEJS_TYPES).set(getThreeJsPagePath(url), category || 'Manual');
        links.add(url);
      } else if (isRecord(value)) {
        visit(value, label === '---' ? category : label);
      }
    }
  };

  if (data?.en) {
    visit(data.en, 'Manual');
  }

  return [...links];
}

/**
 * @description Three.js 自定义链接发现：API 来自 docs index，manual 来自 list.json。
 * @param context 链接发现上下文。
 * @returns 待抓取 URL。
 */
function discoverThreeJsLinks(context: LinkDiscoveryContext): string[] {
  if (context.url === THREEJS_DOC_INDEX_URL) {
    return discoverThreeJsApiLinks(context).map(canonicalizeThreeJsUrl);
  }

  if (context.url === THREEJS_MANUAL_LIST_URL) {
    return discoverThreeJsManualLinks(context).map(canonicalizeThreeJsUrl);
  }

  return [];
}

/**
 * @description 推导代码块语言。
 * @param className class 属性。
 * @returns Prism 语言。
 */
function inferThreeJsCodeLanguage(className: string | undefined): string {
  const language = className?.match(/(?:lang|language)-([a-z0-9-]+)/iu)?.[1]?.toLowerCase();

  if (language === 'js' || language === 'javascript') {
    return 'javascript';
  }

  return language ?? 'javascript';
}

/**
 * @description 将 Three.js 文档自定义 token 转成普通 HTML。
 * @param html 原始 HTML。
 * @param pageName 当前页面名。
 * @returns 转换后的 HTML。
 */
function formatThreeJsTokens(html: string, pageName: string): string {
  return html
    .replace(/\[method:this\s+([^\]]+)\]\s*\((.*?)\)/gu, '<code>this.$1($2)</code>')
    .replace(/\[method:([^\s\]]+)\s+([^\]]+)\]\s*\((.*?)\)/gu, '<code>$2($3): $1</code>')
    .replace(/\[method:([^\s\]]+)\s+([^\]]+)\]/gu, '<code>$2(): $1</code>')
    .replace(/\[property:([^\]]+?)\s+([^\]]+?)\]/gu, '<code>$2: $1</code>')
    .replace(/\[param:([^\]]+?)\s+([^\]]+?)\]/gu, '<code>$2: $1</code>')
    .replace(/\[example:([^\s\]]+)\s+([^\]]+)\]/gu, '<a href="https://threejs.org/examples/#$1">$2</a>')
    .replace(/\[link:([^\s\]]+)\s+([^\]]+)\]/gu, '<a href="$1">$2</a>')
    .replace(/\[link:([^\]]+)\]/gu, '<a href="$1">$1</a>')
    .replace(/\[page:([^\s\]]+)\s+([^\]]+)\]/gu, `<a href="${THREEJS_DOC_PAGES_URL}$1.html"><code>$2</code></a>`)
    .replace(/\[page:([^\]]+)\]/gu, `<a href="${THREEJS_DOC_PAGES_URL}$1.html"><code>$1</code></a>`)
    .replace(/\[name\]/gu, pageName)
    .replace(/`([^`]+)`/gu, '<code>$1</code>');
}

/**
 * @description 清洗 Three.js HTML。
 * @param context 页面上下文。
 * @param pagePath 输出路径。
 */
function cleanThreeJsHtml(context: PageTransformContext, pagePath: string): void {
  const pageName = pagePath.split('/').pop() ?? context.doc.name;

  context.$('head, script, style, link, iframe').remove();
  context.$('[style]').removeAttr('style');
  context.$('[translate]').removeAttr('translate');
  context.$('#panel, #panelScrim, #contentWrapper, #inputWrapper, #searchResults').remove();

  context.$('pre').each((_index, element) => {
    const node = context.$(element);
    node.attr('data-language', inferThreeJsCodeLanguage(node.attr('class')));
    node.removeAttr('class');
    node.text(node.text().trim());
  });

  context.$('h1, h2, h3, h4').each((_index, element) => {
    const node = context.$(element);
    node.attr('id', node.attr('id') || slugifyHeading(node.text()));
  });

  context.$('p, li, dt, dd, h1, h2, h3').each((_index, element) => {
    const node = context.$(element);
    const html = node.html();

    if (html) {
      node.html(formatThreeJsTokens(html, pageName));
    }
  });

  rewriteInternalLinks(context.$, context.doc, context.url, 'body a[href]', {
    pathResolver: (_doc, url) => getThreeJsPagePath(url)
  });
}

/**
 * @description 解析 Three.js 页面标题。
 * @param context 页面上下文。
 * @param pagePath 输出路径。
 * @returns 标题。
 */
function resolveThreeJsTitle(context: PageTransformContext, pagePath: string): string {
  return (
    sanitizeThreeText(context.$('h1').first().text()) ||
    titleizeThreeSegment(pagePath.split('/').pop() ?? context.doc.name)
  );
}

/**
 * @description 解析 Three.js 页面类型。
 * @param pagePath 输出路径。
 * @returns 页面类型。
 */
function resolveThreeJsType(context: PageTransformContext, pagePath: string): string {
  const threeJsTypeByPath = getRunMap<string, string>(context, THREEJS_TYPES);
  if (threeJsTypeByPath.has(pagePath)) {
    return threeJsTypeByPath.get(pagePath)!;
  }

  if (pagePath.startsWith('manual/')) {
    return titleizeThreeSegment(pagePath.split('/').at(1) ?? 'Manual');
  }

  return 'API';
}

/**
 * @description 清理 API/member entry 名称。
 * @param text 原始 heading 文本。
 * @returns entry 名称。
 */
function cleanThreeJsEntryName(text: string): string {
  return sanitizeThreeText(text).replace(/^new\s+/iu, '').replace(/^\./u, '');
}

/**
 * @description 收集 Three.js 页面额外 entries。
 * @param context 页面上下文。
 * @param pagePath 输出路径。
 * @param title 页面标题。
 * @param type 页面类型。
 * @returns 额外 entries。
 */
function collectThreeJsEntries(
  context: PageTransformContext,
  pagePath: string,
  title: string,
  type: string
): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const selector = pagePath.startsWith('api/') ? 'h3[id]' : 'h2[id]';

  context.$(selector).each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const name = cleanThreeJsEntryName(node.text());

    if (!id || !name || name === title || name.startsWith(`${title}(`)) {
      return;
    }

    entries.push({ name, path: `${pagePath}#${id}`, type });
  });

  return entries;
}

/**
 * @description 转换 Three.js 页面。
 * @param context 页面上下文。
 * @returns 页面产物或跳过。
 */
function transformThreeJsPage(context: PageTransformContext): TransformResult | null {
  if (context.url === THREEJS_DOC_INDEX_URL || context.url === THREEJS_MANUAL_LIST_URL) {
    return null;
  }

  const pagePath = getThreeJsPagePath(context.url);
  cleanThreeJsHtml(context, pagePath);

  const title = resolveThreeJsTitle(context, pagePath);
  const type = resolveThreeJsType(context, pagePath);
  const rootEntry: SearchEntry = { name: title, path: pagePath, type };

  return {
    page: {
      path: pagePath,
      title,
      url: context.url,
      html: context.$.html(context.$('body')) ?? '',
      entries: [rootEntry, ...collectThreeJsEntries(context, pagePath, title, type)]
    }
  };
}

/**
 * @description 从 npm latest 解析 Three.js release。
 * @param fetcher 远程获取器。
 * @returns release 编号。
 */
async function resolveThreeJsVersion(fetcher: Fetcher): Promise<string | undefined> {
  const data = await fetcher.fetchJson<ThreePackageInfo>('https://registry.npmjs.org/three/latest');
  const match = data.version?.match(/0\.(\d+)\.\d+/u);

  return match?.[1] ?? data.version;
}

/**
 * @description Three.js 文档定义，迁移原版 API/manual 双路径与 Three.js token 清洗行为。
 */
export const threeJsDefinition: DocDefinition = {
  id: 'threejs',
  name: 'Three.js',
  slug: 'threejs',
  type: 'simple',
  baseUrl: THREEJS_BASE_URL,
  baseUrls: [THREEJS_BASE_URL, THREEJS_MANUAL_BASE_URL],
  startUrls: [THREEJS_DOC_INDEX_URL, THREEJS_MANUAL_LIST_URL],
  currentVersion: THREEJS_RELEASE,
  release: THREEJS_RELEASE,
  attribution: THREEJS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 250,
    minEntryCount: 800,
    requiredPaths: ['api/Object3D', 'api/Vector3', 'manual/en/creating-a-scene'],
    requiredTypes: ['Core', 'Math', 'Getting Started'],
    requiredAttributionIncludes: ['MIT License']
  },
  links: {
    home: 'https://threejs.org/',
    code: 'https://github.com/mrdoob/three.js'
  },
  canonicalizeUrl: canonicalizeThreeJsUrl,
  shouldVisit: shouldVisitThreeJsUrl,
  discoverLinks: discoverThreeJsLinks,
  resolveVersion: resolveThreeJsVersion,
  transform: transformThreeJsPage
};
