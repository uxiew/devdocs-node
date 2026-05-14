import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';

const RETHINKDB_BASE_URL = 'https://rethinkdb.com/';
const RETHINKDB_RELEASE = '2.4.1';
const RETHINKDB_RELEASE_URL = 'https://api.github.com/repos/rethinkdb/rethinkdb/releases/latest';
const RETHINKDB_ATTRIBUTION = [
  '&copy; RethinkDB contributors',
  'Licensed under the Creative Commons Attribution-ShareAlike 3.0 Unported License.'
].join('<br>');
const RETHINKDB_LANGUAGES = ['javascript', 'ruby', 'python', 'java'] as const;
const RETHINKDB_MULTILANG_DOCS = [
  'changefeeds',
  'cookbook',
  'dates-and-times',
  'geo-support',
  'guide',
  'nested-fields',
  'publish-subscribe',
  'rabbitmq',
  'secondary-indexes',
  'sql-to-reql',
  'storing-binary'
];
const RETHINKDB_SKIPPED_PATHS = new Set([
  'docs/build',
  'docs/tutorials/elections',
  'docs/tutorials/superheroes'
]);

type RethinkDbLanguage = (typeof RETHINKDB_LANGUAGES)[number];

/**
 * @description 清理 RethinkDB 文档文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeRethinkDbText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 将 GitHub docs 目录名转为 DevDocs 类型名。
 * @param value 原始目录名。
 * @returns 类型名。
 */
function titleizeRethinkDbType(value: string): string {
  return value
    .split('-')
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ')
    .replace(/\bRql\b/gu, 'ReQL')
    .replace(/\bAnd\b/gu, 'and');
}

/**
 * @description 规范化 RethinkDB 路径尾斜杠。
 * @param pathname URL pathname。
 * @returns 规范 pathname。
 */
function normalizeRethinkDbTrailingSlash(pathname: string): string {
  if (pathname === '/') {
    return pathname;
  }

  const lastSegment = pathname.split('/').pop() ?? '';

  if (!pathname.endsWith('/') && !lastSegment.includes('.')) {
    return `${pathname}/`;
  }

  return pathname;
}

/**
 * @description 规范化 RethinkDB URL，保留原版多语言 docs/API fix_urls 行为。
 * @param url 原始 URL。
 * @param language 当前语言。
 * @returns 规范 URL。
 */
function canonicalizeRethinkDbUrl(url: string, language: RethinkDbLanguage): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  for (const docSlug of RETHINKDB_MULTILANG_DOCS) {
    const docsPrefix = `/docs/${docSlug}`;

    if (parsed.pathname === docsPrefix || parsed.pathname === `${docsPrefix}/`) {
      parsed.pathname = `${docsPrefix}/${language}/`;
      break;
    }

    if (parsed.pathname.startsWith(`${docsPrefix}/${language}/`) && parsed.pathname !== `${docsPrefix}/${language}/`) {
      parsed.pathname = `${docsPrefix}/${language}/`;
      break;
    }

    if (
      parsed.pathname.startsWith(`${docsPrefix}/`) &&
      !(parsed.pathname === `${docsPrefix}/${language}/` ||
        parsed.pathname.startsWith(`${docsPrefix}/${language}/`))
    ) {
      parsed.pathname = `${docsPrefix}/${language}/`;
      break;
    }
  }

  if (parsed.pathname === '/api' || parsed.pathname === '/api/') {
    parsed.pathname = `/api/${language}/`;
  } else if (
    parsed.pathname.startsWith('/api/') &&
    !RETHINKDB_LANGUAGES.some((candidate) =>
      parsed.pathname === `/api/${candidate}/` ||
      parsed.pathname.startsWith(`/api/${candidate}/`)
    )
  ) {
    parsed.pathname = parsed.pathname.replace(/^\/api\//u, `/api/${language}/`);
  }

  parsed.pathname = normalizeRethinkDbTrailingSlash(parsed.pathname);
  return parsed.toString();
}

/**
 * @description 将 RethinkDB URL 转换为输出路径。
 * @param url 页面 URL。
 * @param language 当前语言。
 * @returns 输出路径。
 */
function getRethinkDbPagePath(url: string, language: RethinkDbLanguage): string {
  return (
    new URL(canonicalizeRethinkDbUrl(url, language)).pathname
      .replace(/^\/+|\/+$/gu, '') || 'docs'
  );
}

/**
 * @description 判断 RethinkDB URL 是否应抓取。
 * @param url 待检查 URL。
 * @param language 当前语言。
 * @returns 是否允许抓取。
 */
function shouldVisitRethinkDbUrl(url: string, language: RethinkDbLanguage): boolean {
  const parsed = new URL(canonicalizeRethinkDbUrl(url, language));
  const pagePath = getRethinkDbPagePath(parsed.toString(), language);

  if (parsed.origin !== new URL(RETHINKDB_BASE_URL).origin) {
    return false;
  }

  if (RETHINKDB_SKIPPED_PATHS.has(pagePath)) {
    return false;
  }

  if (
    pagePath.endsWith('.md') ||
    pagePath === 'docs/http' ||
    pagePath.startsWith('docs/vulnerabilities/') ||
    pagePath === `api/${language}/ruby` ||
    pagePath === `api/${language}/python` ||
    pagePath === `api/${language}/java` ||
    (language === 'java' && (
      pagePath === 'docs/publish-subscribe/java' ||
      pagePath === 'docs/rabbitmq/java' ||
      pagePath === 'api/java/row' ||
      pagePath === 'api/java/each_async'
    )) ||
    /^docs\/install(?:-drivers)?\/.+/u.test(pagePath)
  ) {
    return false;
  }

  return pagePath.startsWith('docs') || pagePath.startsWith(`api/${language}`);
}

/**
 * @description 提取 RethinkDB API 页标题。
 * @param context 条目上下文。
 * @returns API 搜索条目名。
 */
function resolveRethinkDbApiName(context: RuleBasedDocEntryContext): string {
  const title = sanitizeRethinkDbText(context.$('.title').first().text())
    .replace(/^ReQL command:\s*/u, '')
    .split(', ')[0]
    .trim();

  return title || 'lt';
}

/**
 * @description 提取 RethinkDB 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveRethinkDbTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath.startsWith('api/')) {
    return resolveRethinkDbApiName(context as RuleBasedDocEntryContext);
  }

  return (
    sanitizeRethinkDbText(context.$('.docs-nav .active').first().text()) ||
    sanitizeRethinkDbText(context.container.find('.title').first().text()) ||
    context.doc.name
  );
}

/**
 * @description 推导 RethinkDB API 类型。
 * @param context 条目上下文。
 * @returns API 类型。
 */
function resolveRethinkDbApiType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.match(/^api\/\w+$/u)) {
    return 'Reference';
  }

  const sourceLink = context.$('a[href^="https://github.com/rethinkdb/docs/blob/master/api/"]').first();
  const sourcePath = sourceLink.attr('href') ?? '';
  const directory = sourcePath.match(/api\/\w+\/([^/]+)/u)?.[1];

  if (!directory || directory === 'index.md') {
    const section = sanitizeRethinkDbText(context.$('.docs-nav .expanded').first().prev().text());
    return section ? titleizeRethinkDbType(section.toLowerCase().replace(/\s+/gu, '-')) : 'Reference';
  }

  return titleizeRethinkDbType(directory);
}

/**
 * @description 推导 RethinkDB 页面类型。
 * @param context 条目上下文。
 * @returns 页面类型。
 */
function resolveRethinkDbType(context: RuleBasedDocEntryContext): string {
  if (context.pagePath.startsWith('api/')) {
    return resolveRethinkDbApiType(context);
  }

  const section = sanitizeRethinkDbText(context.$('.docs-nav .expanded').first().prev().text());
  return section ? `Guides: ${section}` : 'Guides';
}

/**
 * @description 收集 RethinkDB API 页别名条目。
 * @param context 条目上下文。
 * @returns 额外搜索条目。
 */
function collectRethinkDbApiAliases(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (!context.pagePath.startsWith('api/')) {
    return [];
  }

  const type = resolveRethinkDbApiType(context);
  const aliases = sanitizeRethinkDbText(context.$('.title').first().text())
    .replace(/^ReQL command:\s*/u, '')
    .split(', ')
    .slice(1)
    .map((name) => name.trim())
    .filter(Boolean);

  return aliases.map((name) => ({
    name,
    path: context.pagePath,
    type,
    description: context.description
  }));
}

/**
 * @description 将节点替换为纯文本 pre。
 * @param context 页面上下文。
 * @param node 待替换节点。
 * @returns pre 节点。
 */
function replaceWithPre(
  context: RuleBasedDocPageContext,
  node: Cheerio<AnyNode>
): Cheerio<AnyNode> {
  const pre = context.$('<pre></pre>');
  pre.text(sanitizeRethinkDbText(node.text()));
  node.replaceWith(pre);
  return pre;
}

/**
 * @description 清理 RethinkDB 旧版文档 HTML。
 * @param context 页面上下文。
 * @param language 当前语言。
 * @returns 清理后的 docs article。
 */
function cleanRethinkDbContainer(
  context: RuleBasedDocPageContext,
  language: RethinkDbLanguage
): Cheerio<AnyNode> {
  const container = context.$('.docs-article').first();

  container.find('header .title').each((_index, element) => {
    const title = context.$(element);
    title.parent().replaceWith(title);
  });
  container.find('.lang-selector, .platform-buttons img, hr, #in-this-article').remove();
  container.find('.command-syntax').each((_index, element) => {
    replaceWithPre(context, context.$(element));
  });
  container.find('pre').each((_index, element) => {
    const pre = context.$(element);
    pre.text(pre.text().trim());
    pre.attr('data-language', language);
  });
  container.find('h2, h3, h4').each((_index, element) => {
    const heading = context.$(element);
    const tagName = heading.prop('tagName')?.toLowerCase() ?? element.tagName;
    element.tagName = tagName.replace(/\d/u, (level) => String(Number(level) + 1));
  });
  container.find('h1').each((_index, element) => {
    const heading = context.$(element);

    if (!heading.attr('class')?.includes('title')) {
      element.tagName = 'h2';
    }
  });
  container.find('td h2').each((_index, element) => {
    element.tagName = 'h5';
  });
  container.find('> .infobox:last-child').each((_index, element) => {
    const node = context.$(element);

    if (node.text().includes('Contribute:')) {
      node.remove();
    }
  });
  container.find('.infobox').each((_index, element) => {
    const node = context.$(element);
    element.tagName = 'blockquote';
    node.removeAttr('class');
  });
  container.find('.additional-help').remove();

  rewriteInternalLinks(context.$, context.doc, context.url, '.docs-article a[href]', {
    pathResolver: (_doc, url) => getRethinkDbPagePath(url, language)
  });

  return container;
}

/**
 * @description 获取 RethinkDB 最新 GitHub release。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveRethinkDbVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(RETHINKDB_RELEASE_URL);
  return response.tag_name?.replace(/^v/u, '');
}

/**
 * @description 创建单个 RethinkDB 语言文档定义。
 * @param language 当前语言。
 * @param id 文档 ID。
 * @returns 文档定义。
 */
function createRethinkDbDefinition(
  language: RethinkDbLanguage,
  id = language === 'javascript' ? 'rethinkdb' : `rethinkdb~${language}`
): DocDefinition {
  return createRuleBasedDocDefinition({
    id,
    baseId: 'rethinkdb',
    name: 'RethinkDB',
    slug: id,
    type: 'rethinkdb',
    version: language,
    baseUrl: RETHINKDB_BASE_URL,
    startUrls: [`${RETHINKDB_BASE_URL}docs/`, `${RETHINKDB_BASE_URL}api/${language}/`],
    currentVersion: RETHINKDB_RELEASE,
    release: RETHINKDB_RELEASE,
    attribution: RETHINKDB_ATTRIBUTION,
    runExpectations: {
      minPageCount: 200,
      minEntryCount: 200,
      requiredPaths: [
        `api/${language}`,
        `api/${language}/table`,
        `docs/guide/${language}`,
        `docs/changefeeds/${language}`
      ],
      requiredTypes: ['Reference', 'Selecting Data', 'Guides: The ReQL query language'],
      requiredAttributionIncludes: ['RethinkDB contributors', 'Creative Commons Attribution-ShareAlike']
    },
    links: {
      home: RETHINKDB_BASE_URL,
      code: 'https://github.com/rethinkdb/rethinkdb'
    },
    canonicalizeUrl: (url) => canonicalizeRethinkDbUrl(url, language),
    shouldVisit: (url) => shouldVisitRethinkDbUrl(url, language),
    processResponse: ({ html }) => !/http-equiv=["']refresh/iu.test(html),
    discoverLinkSelector: '.documentation a[href]',
    resolveVersion: resolveRethinkDbVersion,
    transform: {
      container: ({ $ }) => $('.documentation').first(),
      pathResolver: (_doc, url) => getRethinkDbPagePath(url, language),
      cleanHtml: (context) => cleanRethinkDbContainer(context, language),
      titleResolver: resolveRethinkDbTitle,
      descriptionResolver: (context) => context.$('meta[name="description"]').attr('content')?.trim() || undefined,
      entryType: resolveRethinkDbType,
      rootEntryResolver: (context) => {
        if (sanitizeRethinkDbText(context.container.find('p').first().text()) === 'Choose your language:') {
          return null;
        }

        return {
          name: context.title,
          path: context.pagePath,
          type: resolveRethinkDbType(context),
          description: context.description
        };
      },
      collectEntries: collectRethinkDbApiAliases
    }
  });
}

/**
 * @description RethinkDB JavaScript 文档定义，迁移原版 `rethinkdb.rb` 默认语言。
 */
export const rethinkDbDefinition: DocDefinition = createRethinkDbDefinition('javascript');

/**
 * @description RethinkDB 多语言文档定义，保留原版 JavaScript/Ruby/Python/Java 版本。
 */
export const rethinkDbVersionedDefinitions: DocDefinition[] = RETHINKDB_LANGUAGES
  .filter((language) => language !== 'javascript')
  .map((language) => createRethinkDbDefinition(language));
