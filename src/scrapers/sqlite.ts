import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { load } from 'cheerio';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const SQLITE_RELEASE = '3.53.1';
const SQLITE_BASE_URL = 'https://sqlite.org/';
const SQLITE_ATTRIBUTION = 'SQLite is in the Public Domain.';
const SQLITE_SKIP_PATHS = new Set([
  'index.html',
  'about.html',
  'download.html',
  'copyright.html',
  'support.html',
  'prosupport.html',
  'hp1.html',
  'news.html',
  'oldnews.html',
  'doclist.html',
  'dev.html',
  'chronology.html',
  'not-found.html',
  'famous.html',
  'books.html',
  'crew.html',
  'mostdeployed.html',
  'requirements.html',
  'session/intro.html',
  'syntax.html',
  'src/doc/trunk/doc/lemon.html'
]);
const SQLITE_IGNORED_KEYWORD_SLUGS = new Set(['testing', 'uri', 'getthecode', 'whentouse', 'compile']);
const SQLITE_TYPE_PREFIXES: Array<[string, string]> = [
  ['c3ref', 'C Interface'],
  ['capi', 'C Interface'],
  ['session', 'C Interface: Session Module'],
  ['optoverview', 'Query Planner'],
  ['queryplanner', 'Query Planner'],
  ['syntax', 'Syntax Diagrams'],
  ['lang', 'Language'],
  ['pragma', 'PRAGMA Statements'],
  ['cli', 'CLI'],
  ['json', 'JSON'],
  ['fileformat', 'Database File Format'],
  ['tcl', 'Tcl Interface'],
  ['malloc', 'Dynamic Memory Allocation'],
  ['vtab', 'Virtual Table Mechanism'],
  ['datatype', 'Datatypes'],
  ['locking', 'Locking and Concurrency'],
  ['foreignkey', 'Foreign Key Constraints'],
  ['wal', 'Write-Ahead Logging'],
  ['fts', 'Full-Text Search'],
  ['rtree', 'R*Tree Module'],
  ['rbu', 'RBU Extension'],
  ['limits', 'Limits'],
  ['howtocorrupt', 'How To Corrupt'],
  ['geopoly', 'Geopoly']
];

/**
 * @description 清理 SQLite 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeSqliteText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description SQLite URL 到输出路径。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getSqlitePagePath(url: string): string {
  return (
    new URL(url).pathname
      .replace(new URL(SQLITE_BASE_URL).pathname, '')
      .replace(/\.html$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'docs'
  );
}

/**
 * @description 规范化 SQLite URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeSqliteUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/') {
    parsed.pathname = '/docs.html';
  }

  return parsed.toString();
}

/**
 * @description 判断 SQLite URL 是否应抓取。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitSqliteUrl(url: string): boolean {
  const relativePath = new URL(url).pathname.replace(/^\/+/, '');

  return (
    relativePath.endsWith('.html') &&
    !relativePath.includes('releaselog') &&
    !relativePath.includes('consortium') &&
    !SQLITE_SKIP_PATHS.has(relativePath)
  );
}

/**
 * @description 预处理 SQLite 少量历史 HTML 错误。
 * @param html 原始 HTML。
 * @returns 修正后的 HTML。
 */
function preParseSqliteHtml(html: string): string {
  return html.replace(/(<h2[^>]*>[^<]+)<\/h1>/gu, '$1</h2>');
}

/**
 * @description 解除包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapSqliteNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 转换 SQLite 通过 JS 延迟生成的列表表格。
 * @param context 页面上下文。
 */
function cleanSqliteJsTables(context: RuleBasedDocPageContext): void {
  context.container.find('table[id]:empty + script').each((_index, element) => {
    const script = context.$(element);
    const rawJson = script.html()?.match(/\[.+?\]/su)?.[0];

    if (!rawJson) {
      return;
    }

    const items = JSON.parse(rawJson) as Array<{ s?: number; u?: string; x?: string }>;
    const list = items
      .map((item) => {
        const text = item.s === 2 || item.s === 3 ? `<s>${item.x ?? ''}</s>` : item.x ?? '';
        const linked = item.u && item.s !== 2 ? `<a href="${item.u}">${text}</a>` : text;
        const suffix =
          item.s === 1
            ? ' <small><i>(exp)</i></small>'
            : item.s === 3
              ? '&sup1;'
              : item.s === 4
                ? '&sup2;'
                : item.s === 5
                  ? '&sup3;'
                  : '';

        return `<li>${linked}${suffix}</li>`;
      })
      .join('');

    script.prev().replaceWith(`<ul>${list}</ul>`);
    script.remove();
  });
}

/**
 * @description 处理 SQLite SVG 样式，避免把运行时 style 带入产物。
 * @param context 页面上下文。
 */
function normalizeSqliteSvg(context: RuleBasedDocPageContext): void {
  if (context.pagePath === 'geopoly') {
    return;
  }

  context.container.find('svg *[style], svg *[fill]').each((_index, element) => {
    const node = context.$(element);
    const style = node.attr('style') ?? '';
    const fill = node.attr('fill');

    if (style.startsWith('fill:rgb(0,0,0)') || fill === 'rgb(0,0,0)') {
      node.addClass('fill');
    } else if (style.includes('stroke:rgb(0,0,0)') || style.includes('stroke:rgb(211,211,211)')) {
      node.addClass('stroke');
    }

    node.removeAttr('style');
    node.removeAttr('fill');
  });
}

/**
 * @description 清洗 SQLite 文档页面。
 * @param context 页面上下文。
 */
function cleanSqliteContainer(context: RuleBasedDocPageContext): void {
  cleanSqliteJsTables(context);
  context.container.find('.nosearch').first().remove();
  context.container
    .find(
      [
        '.rightsidebar',
        'hr',
        '.sh_mark',
        '.fancy_toc > a',
        '.fancy_toc_mark',
        'h[style*="none"]',
        '#docsearch',
        'a[href$="intro.html"] > h2',
        'a[href$="intro"] > h2',
        '#document_title + #toc_header',
        '#document_title ~ #toc'
      ].join(', ')
    )
    .remove();
  context.container.find('a[href$="intro.html"]:empty, a[href$="intro"]:empty').remove();
  context.container.find('.fancy_title, > h2[align="center"], #document_title').each((_index, element) => {
    element.tagName = 'h1';
  });

  if (!context.container.find('h1').length) {
    const firstH2 = context.container.find('h2').first();

    if (firstH2.length && sanitizeSqliteText(firstH2.text()) === getSqliteHtmlTitle(context)) {
      firstH2[0]!.tagName = 'h1';
    } else {
      context.container.prepend(`<h1>${getSqliteHtmlTitle(context)}</h1>`);
    }
  }

  if (context.pagePath === 'docs') {
    context.container.find('h1').first().text('SQLite Documentation');
  }

  unwrapSqliteNodes(context, '.codeblock, .fancy, .nosearch, .optab > blockquote, .optab');
  context.container.find('blockquote').each((_index, element) => {
    const node = context.$(element);

    if (node.find('b').length) {
      element.tagName = 'pre';
      node.html((node.html() ?? '').replace(/<br\s*\/?>/giu, '\n'));
    }
  });
  context.container.find('.todo').each((_index, element) => {
    const node = context.$(element);
    node.html(`TODO: ${node.html() ?? ''}`);
  });
  unwrapSqliteNodes(context, 'blockquote > pre, a > h1, a > h2, center > table, ul > ul');
  context.container
    .find('table > tr:first-child:last-child > td:first-child:last-child > pre, table > tr:first-child:last-child > td:first-child:last-child > ul')
    .each((_index, element) => {
      const node = context.$(element);
      node.parents('table').first().replaceWith(node);
    });
  context.container.find('a[name]').each((_index, element) => {
    const node = context.$(element);
    const name = node.attr('name');
    const next = node.next();

    if (name && next.length) {
      if (next.attr('id')) {
        next.next().attr('id', next.next().attr('id') ?? name);
      } else {
        next.attr('id', name);
      }
    } else if (name && node.parent().length) {
      node.parent().attr('id', node.parent().attr('id') ?? name);
    }

    node.remove();
  });

  if (!context.container.find('h2').length) {
    context.container.find('h1 ~ h1').each((_index, element) => {
      element.tagName = 'h2';
    });
  }

  context.container.find('tt').each((_index, element) => {
    element.tagName = 'code';
  });
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    node.text(node.text());
    node.attr('data-language', 'sql');
  });
  context.container.find('button[onclick]').each((_index, element) => {
    const node = context.$(element);
    node.attr('class', '_btn');
    node.attr('data-toggle', node.attr('onclick')?.match(/hideorshow\("\w+","(\w+)"\)/u)?.[1] ?? '');
    node.removeAttr('onclick');
  });
  normalizeSqliteSvg(context);
  context.container.find('.imgcontainer > div[style]').addClass('imgcontainer');
  context.container.find('*[style]:not(.imgcontainer)').removeAttr('style');
  context.container.find('.imgcontainer').removeClass('imgcontainer');
  context.container.find('*[align]').removeAttr('align');
  context.container.find('table[border]').removeAttr('border');
  rewriteInternalLinks(context.$, context.doc, context.url, 'a[href]', {
    pathResolver: (_doc, url) => getSqlitePagePath(url)
  });
}

/**
 * @description 获取 SQLite 页面原始 title。
 * @param context 页面上下文。
 * @returns title 文本。
 */
function getSqliteHtmlTitle(context: RuleBasedDocPageContext): string {
  return sanitizeSqliteText(context.$('title').first().text()) || context.doc.name;
}

/**
 * @description 推导 SQLite 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveSqliteTitle(context: RuleBasedDocPageContext): string {
  const title = sanitizeSqliteText(context.container.find('h1').first().text()) || getSqliteHtmlTitle(context);

  return title.replace(/^SQLite Query Language:\s*/u, '').replace(/\.$/u, '');
}

/**
 * @description 按输出路径推导 SQLite entry 类型。
 * @param pagePath 输出路径。
 * @param title 页面标题。
 * @returns entry 类型。
 */
function resolveSqliteTypeForPath(pagePath: string, title = ''): string {
  for (const [prefix, type] of SQLITE_TYPE_PREFIXES) {
    if (pagePath.startsWith(prefix)) {
      return type;
    }
  }

  if (['cintro', 'carray', 'c_interface'].includes(pagePath)) {
    return 'C Interface';
  }

  if (title.startsWith('SQLite Query Language')) {
    return 'Query Language';
  }

  return 'Miscellaneous';
}

/**
 * @description 推导 SQLite entry 类型。
 * @param context 条目上下文。
 * @returns entry 类型。
 */
function resolveSqliteType(context: RuleBasedDocEntryContext): string {
  return resolveSqliteTypeForPath(context.pagePath, getSqliteHtmlTitle(context));
}

/**
 * @description 判断 SQLite 页面是否保留默认 root entry。
 * @param context 条目上下文。
 * @returns root entry 或 null。
 */
function resolveSqliteRootEntry(context: RuleBasedDocEntryContext): SearchEntry | null {
  if (context.pagePath === 'keyword_index' || context.pagePath === 'sitemap') {
    return null;
  }

  return {
    name: context.title,
    path: context.pagePath,
    type: resolveSqliteType(context),
    description: context.description
  };
}

/**
 * @description 归一化 SQLite keyword index 条目名。
 * @param text 原始文本。
 * @returns 条目名；返回空字符串表示跳过。
 */
function normalizeSqliteKeywordName(text: string): string {
  let name = sanitizeSqliteText(text)
    .replace(/^the\s+/u, '')
    .replace(/\s+SQL function$/u, '');

  if (name.startsWith('-')) {
    return '';
  }

  if (name === 'order by') {
    return 'ORDER BY';
  }

  name = name.replace(/^([a-z])([a-z]+) /u, (_match, first: string, rest: string) => `${first.toUpperCase()}${rest} `);

  return name;
}

/**
 * @description 收集 SQLite keyword index 额外 entries。
 * @param context 条目上下文。
 * @returns 额外索引。
 */
function collectSqliteEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (context.pagePath !== 'keyword_index') {
    return [];
  }

  const entries: SearchEntry[] = [];

  context.container.find('li a[href*="#"]').each((_index, element) => {
    const node = context.$(element);
    const href = node.attr('href');
    const name = normalizeSqliteKeywordName(node.text());

    if (!href || !name) {
      return;
    }

    const [rawSlug, id] = href.split('#');
    const slug = rawSlug?.replace(/\.html$/u, '');

    if (!slug || !id || SQLITE_IGNORED_KEYWORD_SLUGS.has(slug)) {
      return;
    }

    entries.push({
      name,
      path: `${slug}#${id}`,
      type: resolveSqliteTypeForPath(slug)
    });
  });

  return entries;
}

/**
 * @description 获取 SQLite 最新版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本。
 */
async function resolveSqliteVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://sqlite.org/chronology.html');
  const $ = load(html);

  return $('#chrontab > tbody > tr > td:last-child > a').first().text().trim() || undefined;
}

/**
 * @description SQLite 文档定义，迁移原版 `sqlite.rb`。
 */
export const sqliteDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'sqlite',
  name: 'SQLite',
  slug: 'sqlite',
  type: 'sqlite',
  baseUrl: SQLITE_BASE_URL,
  startUrls: [`${SQLITE_BASE_URL}docs.html`, `${SQLITE_BASE_URL}keyword_index.html`],
  currentVersion: SQLITE_RELEASE,
  release: SQLITE_RELEASE,
  attribution: SQLITE_ATTRIBUTION,
  runExpectations: {
    minPageCount: 150,
    minEntryCount: 300,
    requiredPaths: ['docs', 'lang_select', 'c3ref/open', 'pragma'],
    requiredTypes: ['Language', 'C Interface', 'PRAGMA Statements'],
    requiredAttributionIncludes: ['Public Domain']
  },
  links: {
    home: SQLITE_BASE_URL,
    code: 'https://www.sqlite.org/src/'
  },
  preParse: ({ html }) => preParseSqliteHtml(html),
  canonicalizeUrl: canonicalizeSqliteUrl,
  shouldVisit: shouldVisitSqliteUrl,
  discoverLinkSelector: 'a[href]',
  resolveVersion: resolveSqliteVersion,
  transform: {
    container: ({ $ }) => $('body').first(),
    pathResolver: (_doc, url) => getSqlitePagePath(url),
    cleanHtml: cleanSqliteContainer,
    titleResolver: resolveSqliteTitle,
    entryType: resolveSqliteType,
    rootEntryResolver: resolveSqliteRootEntry,
    collectEntries: collectSqliteEntries
  }
});
