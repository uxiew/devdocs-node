import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type {
  DocDefinition,
  Fetcher,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const NODE_ATTRIBUTION = [
  '&copy; Joyent, Inc. and other Node contributors',
  'Licensed under the MIT License.',
  'Node.js is a trademark of Joyent, Inc. and is used with its permission.',
  'We are not endorsed by or affiliated with Joyent.'
].join('<br>');
const NODE_SKIPPED_FILES = new Set([
  'WebAssembly.html',
  'all.html',
  'documentation.html',
  'index.html',
  'synopsis.html'
]);

/**
 * @description 清理 Node.js 文档标题与索引文本。
 * @param text 原始文本。
 * @returns 适合写入搜索索引的文本。
 */
function sanitizeNodeText(text: string): string {
  return text.replace(/#/gu, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 从 Node.js 代码块 class 中推导语言。
 * @param className 代码块 class。
 * @returns 归一化后的语言。
 */
function resolveNodeCodeLanguage(className = ''): string {
  const language = className.match(/language-([\w-]+)/u)?.[1] ?? 'js';

  return ['cjs', 'mjs', 'javascript'].includes(language) ? 'js' : language;
}

/**
 * @description 规范化 Node.js API URL，移除 hash/search 并合并 index.html。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizeNodeUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/api') {
    parsed.pathname = '/api/';
  }

  if (parsed.pathname.endsWith('/index.html')) {
    parsed.pathname = parsed.pathname.replace(/index\.html$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 判断 Node.js URL 是否属于当前迁移范围。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitNodeUrl(url: string): boolean {
  const { pathname } = new URL(url);

  if (!pathname.startsWith('/api/')) {
    return false;
  }

  if (pathname === '/api' || pathname === '/api/') {
    return true;
  }

  const filename = pathname.split('/').pop();

  return filename?.endsWith('.html') === true && !NODE_SKIPPED_FILES.has(filename);
}

/**
 * @description 提取 Node.js 页面输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getNodePagePath(_doc: DocDefinition, url: string): string {
  const parsed = new URL(url);
  const filename = parsed.pathname.split('/').pop();

  if (parsed.pathname === '/api' || !filename || filename === 'index.html') {
    return 'index';
  }

  return filename.replace(/\.html$/u, '');
}

/**
 * @description 将 Node.js 标题锚点转移到标题节点自身并移除 # 链接。
 * @param context 页面转换上下文。
 */
function promoteNodeHeadingAnchors(context: PageTransformContext): void {
  context.$('.mark[id]').each((_index, element) => {
    const mark = context.$(element);
    const id = mark.attr('id');
    const heading = mark.closest('h2, h3, h4, h5, h6');

    if (id && heading.length) {
      heading.attr('id', id);
    }

    mark.parent().remove();
  });
}

/**
 * @description 把 Node.js 站点的双 flavor 代码块拆成可读 details。
 * @param context 页面转换上下文。
 * @param pre 原始 pre 节点。
 */
function splitNodeFlavorCodeBlock(context: PageTransformContext, pre: Cheerio<AnyNode>): void {
  pre.find('code').each((_index, element) => {
    const code = context.$(element);
    const className = code.attr('class') ?? '';
    const summary = className.includes('cjs') ? 'CommonJS' : 'JavaScript modules';
    const details = context.$('<details></details>');
    const nextPre = context.$('<pre></pre>');

    if (!className.includes('cjs')) {
      details.attr('open', '');
    }

    details.append(context.$('<summary></summary>').text(summary));
    nextPre.attr('data-language', resolveNodeCodeLanguage(className));
    nextPre.text(code.text().trim());
    details.append(nextPre);
    pre.before(details);
  });

  pre.remove();
}

/**
 * @description 规整 Node.js 代码块，去掉 Shiki 包装与复制按钮。
 * @param context 页面转换上下文。
 */
function normalizeNodeCodeBlocks(context: PageTransformContext): void {
  context.$('#apicontent .copy-button, #apicontent .js-flavor-toggle').remove();
  context.$('#apicontent pre').each((_index, element) => {
    const pre = context.$(element);
    const codeBlocks = pre.find('code');

    if (codeBlocks.length > 1) {
      splitNodeFlavorCodeBlock(context, pre);
      return;
    }

    const code = codeBlocks.first();
    pre.attr('data-language', resolveNodeCodeLanguage(code.attr('class') ?? pre.attr('class')));
    pre.text((code.length ? code.text() : pre.text()).trim());
    pre.removeAttr('class');
  });
}

/**
 * @description 清洗 Node.js API 页面主体。
 * @param context 页面转换上下文。
 * @returns 清洗后的内容容器。
 */
function cleanNodeContainer(context: RuleBasedDocPageContext) {
  const container = context.container;

  if (context.pagePath === 'index') {
    container.html('<h1>Node.js</h1>');
    return container;
  }

  promoteNodeHeadingAnchors(context);
  container.find('> h1').first().remove();
  container.find('> h2').first().each((_index, element) => {
    element.tagName = 'h1';
  });
  container.find('hr, .api_metadata').remove();
  container.find('.api_stability a').each((_index, element) => {
    const link = context.$(element);
    link.replaceWith(link.contents());
  });
  container.find('a[href^="WebAssembly.html"]').each((_index, element) => {
    const link = context.$(element);
    link.replaceWith(link.contents());
  });
  normalizeNodeCodeBlocks(context);
  container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('class');
    node.removeAttr('style');
  });
  rewriteInternalLinks(context.$, context.doc, context.url, '#apicontent a[href]');

  return container;
}

/**
 * @description 解析 Node.js 页面标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolveNodeTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'index') {
    return 'Node.js';
  }

  return sanitizeNodeText(context.container.find('h1, h2').first().text()) || context.doc.name;
}

/**
 * @description 获取代码标题前的前缀文本，例如 Class/Event/Static method。
 * @param context 规则化条目上下文。
 * @param heading 标题节点。
 * @param codeElement code DOM 节点。
 * @returns 前缀文本。
 */
function getNodeHeadingPrefix(
  context: RuleBasedDocEntryContext,
  heading: Cheerio<AnyNode>,
  codeElement: AnyNode
): string {
  let prefix = '';

  for (const child of heading.contents().toArray()) {
    if (child === codeElement) {
      break;
    }

    prefix += context.$(child).text();
  }

  return sanitizeNodeText(prefix);
}

/**
 * @description 归一化 Node.js API 成员名称。
 * @param name 原始 code 文本。
 * @returns 索引用名称。
 */
function normalizeNodeMemberName(name: string): string {
  return sanitizeNodeText(name).replace(/\(.*\)/u, '()');
}

/**
 * @description 收集 Node.js API 成员索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectNodeEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  if (context.pagePath === 'index') {
    return entries;
  }

  context.container.find('h3 > code, h4 > code, h5 > code, h6 > code').each((_index, element) => {
    const code = context.$(element);
    const heading = code.parent();
    const id = heading.attr('id');
    const rawName = sanitizeNodeText(code.text());
    const name = normalizeNodeMemberName(rawName);
    const prefix = getNodeHeadingPrefix(context, heading, element);

    if (!id || !name) {
      return;
    }

    if (/Class/u.test(prefix)) {
      entries.push({ name: `Class ${name}`, path: `${context.pagePath}#${id}`, type: context.title });
    }

    if (/Event/u.test(prefix)) {
      entries.push({ name: `Event ${name}`, path: `${context.pagePath}#${id}`, type: context.title });
    }

    if (prefix && !/Static method/u.test(prefix)) {
      return;
    }

    entries.push({
      name: entries.some((entry) => entry.name === name) ? rawName : name,
      path: `${context.pagePath}#${id}`,
      type: context.title
    });
  });

  return entries;
}

/**
 * @description 获取 Node.js 当前官方 release 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本。
 */
async function resolveNodeVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<Array<{ version?: string }>>(
    'https://nodejs.org/dist/index.json'
  );

  return response[0]?.version?.replace(/^v/u, '');
}

/**
 * @description Node.js API 文档定义，用于压测复杂 API heading 与代码块清洗。
 */
export const nodeDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'node',
  name: 'Node.js',
  slug: 'node',
  type: 'node',
  baseUrl: 'https://nodejs.org/api/',
  startUrls: ['https://nodejs.org/api/'],
  currentVersion: '26.1.0',
  attribution: NODE_ATTRIBUTION,
  runExpectations: {
    minPageCount: 50,
    minEntryCount: 300,
    requiredPaths: ['index', 'fs', 'http', 'events', 'webcrypto', 'webstreams'],
    requiredTypes: ['Node.js', 'File system', 'HTTP', 'Events', 'Web Crypto API', 'Web Streams API'],
    requiredAttributionIncludes: ['Joyent', 'MIT License']
  },
  links: {
    home: 'https://nodejs.org/',
    code: 'https://github.com/nodejs/node'
  },
  canonicalizeUrl: canonicalizeNodeUrl,
  shouldVisit: shouldVisitNodeUrl,
  discoverLinkSelector: '#column2 a[href], #apicontent a[href]',
  resolveVersion: resolveNodeVersion,
  transform: {
    container: '#apicontent',
    pathResolver: getNodePagePath,
    cleanHtml: cleanNodeContainer,
    titleResolver: resolveNodeTitle,
    entryType: (context) => context.title,
    collectEntries: collectNodeEntries
  }
});
