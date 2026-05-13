import type { Cheerio } from 'cheerio';
import type { Element } from 'domhandler';
import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const ZSH_RELEASE = '5.9.0';
const ZSH_BASE_URL = 'https://zsh.sourceforge.io/Doc/Release/';
const ZSH_SKIPPED_PATHS = new Set([
  'zsh_toc',
  'zsh_abt',
  'The-Z-Shell-Manual',
  'Introduction'
]);
const ZSH_ATTRIBUTION = [
  'The Z Shell is copyright &copy; 1992&ndash;2017 Paul Falstad, Richard Coleman, Zoltán Hidvégi, Andrew Main, Peter Stephenson, Sven Wischnowsky, and others.',
  'Licensed under the MIT License.'
].join('<br />');

/**
 * @description 清理 Zsh 手册文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeZshText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 移除 texinfo 标题前缀编号。
 * @param text 原始标题。
 * @returns 无编号标题。
 */
function stripZshHeaderIndex(text: string): string {
  const cleanText = sanitizeZshText(text);
  return cleanText.match(/^[\d.]+ (.*)$/u)?.[1] ?? cleanText;
}

/**
 * @description 规范化 Zsh manual URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeZshUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/Doc/Release') {
    parsed.pathname = '/Doc/Release/';
  } else if (parsed.pathname === '/Doc/Release/index.html') {
    parsed.pathname = '/Doc/Release/';
  }

  return parsed.toString();
}

/**
 * @description 将 Zsh manual URL 转为输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getZshPagePath(url: string): string {
  const pathname = new URL(canonicalizeZshUrl(url)).pathname;
  const relativePath = pathname
    .replace(/^\/Doc\/Release\/?/u, '')
    .replace(/\.html$/iu, '')
    .replace(/^\/+|\/+$/gu, '');

  return relativePath || 'index';
}

/**
 * @description 判断 Zsh URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitZshUrl(url: string): boolean {
  const pagePath = getZshPagePath(url);
  return !ZSH_SKIPPED_PATHS.has(pagePath) && !/-Index$/u.test(pagePath);
}

/**
 * @description 把源码里紧跟在锚点后的元素设置 id，贴近原版 clean_html。
 * @param context 页面上下文。
 */
function promoteZshAnchorIds(context: RuleBasedDocPageContext): void {
  context.container.find('h2.section ~ a[name]').each((_index, element) => {
    const anchor = context.$(element);
    const anchorName = anchor.attr('name');
    const nextElement = anchor.nextAll().filter((_, candidate) => candidate.type === 'tag').first();

    if (anchorName && nextElement.length) {
      nextElement.attr('id', anchorName);
    }
  });
}

/**
 * @description 清理 Zsh manual 页面。
 * @param context 页面上下文。
 */
function cleanZshContainer(context: RuleBasedDocPageContext): void {
  context.container.find('table.header, table.menu, hr').remove();
  context.container.find('h1, h2, h3').each((_index, element) => {
    const heading = context.$(element);
    heading.text(stripZshHeaderIndex(heading.text()));
  });
  promoteZshAnchorIds(context);
  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getZshPagePath(url)
  });
}

/**
 * @description 解析页面类型。
 * @param context 条目上下文。
 * @returns 类型名称。
 */
function resolveZshType(context: RuleBasedDocPageContext): string {
  return stripZshHeaderIndex(context.container.find('h1.chapter').first().text()) || 'Zsh';
}

/**
 * @description 解析页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveZshTitle(context: RuleBasedDocPageContext): string {
  return (
    stripZshHeaderIndex(context.container.find('h1.chapter').first().text()) ||
    stripZshHeaderIndex(context.container.find('h1').first().text()) ||
    'Zsh'
  );
}

/**
 * @description 清理 Zsh 函数名 HTML。
 * @param html 原始 dt HTML。
 * @returns 候选函数名。
 */
function extractZshFunctionCandidates(html: string): string[] {
  return html
    .split(', ')
    .map((candidate) =>
      candidate
        .replace(/<(?:tt|var)>(.+?)<\/(?:tt|var)>/giu, '$1')
        .replace(/<[^>]+>/gu, '')
        .trim()
        .split(/\s+/u)[0]
        ?.replace(/[[(].*$/u, '')
    )
    .filter((candidate): candidate is string => Boolean(candidate));
}

/**
 * @description 为单字符操作符名称补上下文。
 * @param name 原始名称。
 * @param type 页面类型。
 * @returns 搜索条目名称。
 */
function formatZshFunctionName(name: string, type: string): string {
  return name.length === 1 ? `${name} (${type})` : name;
}

/**
 * @description 从 h2.section 收集章节 entries。
 * @param context 条目上下文。
 * @returns 章节 entries。
 */
function collectZshSectionEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const type = resolveZshType(context);

  context.container.find('h2.section').each((_index, element) => {
    const heading = context.$(element);
    const anchor = heading.prevAll('a[name]').first();
    const anchorName = anchor.attr('name') ?? heading.attr('id');
    let name = stripZshHeaderIndex(heading.text());

    if (!anchorName || name.startsWith('Description')) {
      return;
    }

    if (type === 'Zsh Modules') {
      name = name.match(/The (zsh\/.* Module)/u)?.[1] ?? name;
    } else if (type === 'Calendar Function System') {
      name = `${name} (Calendar)`;
    }

    entries.push({
      name,
      path: `${context.pagePath}#${anchorName}`,
      type
    });
  });

  return entries;
}

/**
 * @description 为当前 dt 查找对应的 texinfo 索引锚点。
 * @param context 条目上下文。
 * @param term dt 节点。
 * @returns 锚点名称。
 */
function findZshFunctionAnchor(context: RuleBasedDocEntryContext, term: Cheerio<Element>): string | undefined {
  return term.prev('dd').find('a[name]').first().attr('name');
}

/**
 * @description 从 dl/dt 收集函数与命令 entries。
 * @param context 条目上下文。
 * @returns 函数 entries。
 */
function collectZshFunctionEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const usedNames = new Set<string>();
  const type = resolveZshType(context);

  context.container.children('dl').each((_dlIndex, list) => {
    context.$(list).children('dt').each((_termIndex, termElement) => {
      const term = context.$(termElement);
      const anchorName = findZshFunctionAnchor(context, term);

      if (!anchorName) {
        return;
      }

      for (const candidate of extractZshFunctionCandidates(term.html() ?? term.text())) {
        if (/^[-[]/u.test(candidate)) {
          continue;
        }

        const name = formatZshFunctionName(candidate, type);
        if (usedNames.has(name)) {
          continue;
        }

        usedNames.add(name);
        entries.push({
          name,
          path: `${context.pagePath}#${anchorName}`,
          type
        });
      }
    });
  });

  return entries;
}

/**
 * @description 收集 Zsh 原版 entries。
 * @param context 条目上下文。
 * @returns 搜索 entries。
 */
function collectZshEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  return [
    ...collectZshSectionEntries(context),
    ...collectZshFunctionEntries(context)
  ];
}

/**
 * @description 解析 Zsh 最新文档版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveZshVersion(fetcher: Fetcher): Promise<string | undefined> {
  const body = await fetcher.fetchText('https://zsh.sourceforge.io/Doc/Release');
  return body.match(/Zsh version ([0-9.]+)/u)?.[1];
}

/**
 * @description Zsh manual 文档定义，迁移原版 `zsh.rb`。
 */
export const zshDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'zsh',
  name: 'Zsh',
  slug: 'zsh',
  type: 'zsh',
  baseUrl: ZSH_BASE_URL,
  startUrls: [ZSH_BASE_URL],
  currentVersion: ZSH_RELEASE,
  release: ZSH_RELEASE,
  attribution: ZSH_ATTRIBUTION,
  runExpectations: {
    minPageCount: 25,
    minEntryCount: 200,
    requiredPaths: ['Shell-Builtin-Commands', 'Zsh-Modules', 'Completion-System'],
    requiredTypes: ['Shell Builtin Commands', 'Zsh Modules', 'Completion System'],
    requiredAttributionIncludes: ['The Z Shell', 'MIT License']
  },
  links: {
    home: 'https://zsh.sourceforge.io/',
    code: 'https://sourceforge.net/p/zsh/web/ci/master/tree/'
  },
  canonicalizeUrl: canonicalizeZshUrl,
  shouldVisit: shouldVisitZshUrl,
  discoverLinkSelector: 'a[href]',
  resolveVersion: resolveZshVersion,
  transform: {
    container: 'body',
    pathResolver: (_doc, url) => getZshPagePath(url),
    cleanHtml: cleanZshContainer,
    titleResolver: resolveZshTitle,
    entryType: (context) => resolveZshType(context),
    collectEntries: collectZshEntries
  }
});
