import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { DocDefinition, Fetcher, PageTransformContext, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from '../html-core/links.js';
import { createRuleBasedDocDefinition, type RuleBasedDocEntryContext, type RuleBasedDocPageContext } from './rule-based-doc.js';

const PYTHON_ATTRIBUTION =
  '&copy; 2001 Python Software Foundation<br>Licensed under the PSF License.';
const PYTHON_BASE_URL = 'https://docs.python.org/3.14/';
const PYTHON_REPLACED_TYPES: Record<string, string> = {
  'contextvars — Context Variables': 'Context Variables',
  Cryptographic: 'Cryptography',
  'Custom Interpreters': 'Interpreters',
  'Data Compression & Archiving': 'Data Compression',
  'email — An email & MIME handling package': 'Email',
  'Generic Operating System': 'Operating System',
  'Graphical User Interfaces with Tk': 'Tk',
  'Internet Data Handling': 'Internet Data',
  'Internet Protocols & Support': 'Internet',
  'Interprocess Communication & Networking': 'Networking',
  'Program Frameworks': 'Frameworks',
  'Structured Markup Processing Tools': 'Structured Markup'
};
const PYTHON_SKIPPED_PATHS = new Set([
  'contents', 'genindex', 'library/2to3', 'library/formatter', 'library/intro',
  'library/sunau', 'library/undoc', 'library/unittest.mock-examples', 'py-modindex',
  'search'
]);

/**
 * @description 清理 Python/Sphinx 标题文本。
 * @param text 原始文本。
 * @returns 适合页面标题与索引的文本。
 */
function sanitizePythonText(text: string): string {
  return text
    .replace(/\u00b6/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * @description 清理 Python 页面名称，贴近原版 Python entries filter。
 * @param text 原始标题。
 * @param keepSectionNumber 是否保留章节编号。
 * @returns 页面名称。
 */
function sanitizePythonPageName(text: string, keepSectionNumber: boolean): string {
  let name = sanitizePythonText(text);

  if (!keepSectionNumber) {
    name = name.replace(/^[\d.]+\s+/u, '');
  }

  return name
    .replace(/ [\u2013\u2014].+$/u, '')
    .replace('Built-in', '')
    .trim();
}

/**
 * @description 判断 Python 页面是否按原版规则保留二级标题编号。
 * @param pagePath 页面输出路径。
 * @returns 是否保留。
 */
function shouldKeepPythonSectionNumber(pagePath: string): boolean {
  return /^(library|reference|tutorial|using)(?:\/|$)/u.test(pagePath);
}

/**
 * @description 从 Sphinx highlight class 中提取并归一化语言。
 * @param className 高亮容器 class。
 * @returns 代码语言。
 */
function resolveSphinxLanguage(className = ''): string | undefined {
  let language =
    className.match(/code (\w+) highlight/u)?.[1] ??
    className.match(/highlight-([\w+]+)/u)?.[1] ??
    className.match(/hl-(\w+)/u)?.[1];

  if (!language) {
    return undefined;
  }

  if (language === 'html+django') {
    return 'markup';
  }

  if (language === 'default' || language === 'pycon' || language.startsWith('python')) {
    language = 'python';
  }

  return language;
}

/**
 * @description 规范化 Python 文档 URL，移除 hash/search 并合并 index.html。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizePythonUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname.endsWith('/index.html')) {
    parsed.pathname = parsed.pathname.replace(/index\.html$/u, '');
  }

  return parsed.toString();
}

/**
 * @description 将 Python URL 转换为输出路径。
 * @param _doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getPythonPagePath(_doc: DocDefinition, url: string): string {
  const pathname = new URL(url).pathname;
  const basePath = new URL(PYTHON_BASE_URL).pathname;
  const relativePath = pathname.startsWith(basePath)
    ? pathname.slice(basePath.length)
    : pathname.replace(/^\/+/u, '');

  return (
    relativePath
      .replace(/\/index\.html$/u, '')
      .replace(/\.html$/u, '')
      .replace(/^\/+|\/+$/gu, '') || 'index'
  );
}

/**
 * @description 判断 Python URL 是否应进入抓取队列。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitPythonUrl(url: string): boolean {
  const parsed = new URL(url);
  const basePath = new URL(PYTHON_BASE_URL).pathname;
  const relativePath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/+/u, '');
  const pagePath = getPythonPagePath({} as DocDefinition, url);
  const filename = pagePath.split('/').pop();

  if (
    (relativePath && !relativePath.endsWith('/') && !relativePath.endsWith('.html')) ||
    pagePath === 'archives' ||
    pagePath === 'whatsnew' ||
    pagePath.startsWith('archives/') ||
    pagePath.startsWith('whatsnew/') ||
    pagePath.startsWith('_downloads/') ||
    pagePath.startsWith('_images/') ||
    pagePath.startsWith('_sources/') ||
    pagePath.startsWith('_static/')
  ) {
    return false;
  }

  return (
    !PYTHON_SKIPPED_PATHS.has(pagePath) &&
    filename !== 'contents' &&
    filename !== 'search'
  );
}

/**
 * @description 用子节点替换包装节点。
 * @param node 需要解包的节点。
 */
function unwrapNode(node: Cheerio<AnyNode>): void {
  node.replaceWith(node.contents());
}

/**
 * @description 执行 Python 需要的 Sphinx 通用清洗。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function cleanSphinxMarkup(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container
    .find(
      [
        '.headerlink',
        '.anchor-link',
        '.contents',
        '.toctree-wrapper',
        '#contents .topic-title',
        '#topics .topic-title',
        'colgroup',
        'hr'
      ].join(', ')
    )
    .remove();
  container.find('em.xref, tt, cite').each((_index, element) => {
    element.tagName = 'code';
  });
  container
    .find('.toc-backref, span.pre, pre a > code, tbody, code > code, a > em')
    .each((_index, element) => unwrapNode(context.$(element)));
  container.find('div[class*="highlight-"], div[class*="hl-"]').each((_index, element) => {
    const wrapper = context.$(element);
    const pre = wrapper.find('pre').first();
    const language = resolveSphinxLanguage(wrapper.attr('class'));

    if (!pre.length) {
      return;
    }

    pre.text(pre.text().trim());

    if (language) {
      pre.attr('data-language', language);
    }

    wrapper.replaceWith(pre);
  });
  container.find('li > p:first-child:last-child').each((_index, element) => {
    unwrapNode(context.$(element));
  });
  container.find('blockquote > div:first-child:last-child').each((_index, element) => {
    unwrapNode(context.$(element));
  });
  container.find('p.rubric').each((_index, element) => {
    element.tagName = 'h4';
  });
}

/**
 * @description 处理 Sphinx target id，把孤立 target 转移给后续 dt。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function normalizePythonTargets(context: PageTransformContext, container: Cheerio<AnyNode>): void {
  container.find('.target[id]').each((_index, element) => {
    const target = context.$(element);
    const nextDt = target.next('dl').find('dt').first();
    const id = target.attr('id');

    if (id && nextDt.length && !nextDt.attr('id')) {
      nextDt.attr('id', id.replace(/\w+-/u, ''));
    }

    target.remove();
  });
}

/**
 * @description 清理 Python 页面标题编号与 pilcrow。
 * @param context 页面转换上下文。
 * @param container 内容容器。
 */
function normalizePythonHeadings(
  context: PageTransformContext,
  container: Cheerio<AnyNode>
): void {
  container.find('h1, h2, h3, h4').each((_index, element) => {
    const node = context.$(element);
    node.text(sanitizePythonText(node.text()));
  });
}

/**
 * @description 清洗 Python 文档页面主体。
 * @param context 规则化页面上下文。
 * @returns 清洗后的内容容器。
 */
function cleanPythonContainer(context: RuleBasedDocPageContext) {
  const section = context.container.find('> section[id]').first();
  const container = section.length ? section : context.container;

  if (context.pagePath === 'index') {
    context.container.find('h1').first().text('Python');
  }

  normalizePythonTargets(context, container);
  cleanSphinxMarkup(context, container);
  normalizePythonHeadings(context, container);
  container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('style');

    if (element.tagName !== 'dl') {
      node.removeAttr('class');
    }
  });
  rewriteInternalLinks(context.$, context.doc, context.url, '.body a[href]', {
    pathResolver: getPythonPagePath
  });

  return container;
}

/**
 * @description 解析 Python 页面标题。
 * @param context 规则化页面上下文。
 * @returns 页面标题。
 */
function resolvePythonTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === 'index') {
    return 'Python';
  }

  return (
    sanitizePythonPageName(
      context.container.find('h1').first().text(),
      shouldKeepPythonSectionNumber(context.pagePath)
    ) || context.doc.name
  );
}

/**
 * @description 清理 Python 类型文本。
 * @param text 原始类型。
 * @param keepSectionNumber 是否保留章节编号。
 * @returns 类型文本。
 */
function sanitizePythonType(text: string, keepSectionNumber: boolean): string {
  let type = sanitizePythonText(text);

  if (!keepSectionNumber) {
    type = type.replace(/^\d+\.\s+/u, '');
  }

  type = type
    .replace(' and ', ' & ')
    .replace(/ Services| Modules| Specific|Python /gu, '')
    .trim();

  return PYTHON_REPLACED_TYPES[type] ?? type;
}

/**
 * @description 推导 Python 页面类型。
 * @param context 规则化条目上下文。
 * @returns 页面类型。
 */
function getPythonEntryType(context: RuleBasedDocEntryContext): string {
  const { pagePath } = context;

  if (pagePath === 'index') {
    return 'Python';
  }

  if (pagePath.startsWith('reference')) {
    return 'Language Reference';
  }

  if (pagePath.startsWith('c-api')) {
    return 'Python/C API';
  }

  if (pagePath.startsWith('tutorial')) {
    return 'Tutorial';
  }

  if (pagePath.startsWith('distributing') || pagePath.startsWith('installing')) {
    return 'Software Packaging & Distribution';
  }

  if (pagePath.startsWith('glossary')) {
    return 'Glossary';
  }

  if (!pagePath.startsWith('library/') || pagePath === 'library') {
    return 'Basics';
  }

  if (pagePath.startsWith('library/logging')) {
    return 'Logging';
  }

  if (pagePath.startsWith('library/asyncio')) {
    return 'Asynchronous I/O';
  }

  const upstream = sanitizePythonText(
    context.$('.related a[accesskey="U"]').first().text()
  );
  const rawType =
    upstream === 'The Python Standard Library'
      ? context.title
      : upstream || context.title;

  if (rawType.includes('I/O') || ['select', 'selectors'].includes(context.title)) {
    return 'Input/ouput';
  }

  return sanitizePythonType(rawType, shouldKeepPythonSectionNumber(pagePath));
}

/**
 * @description 收集 Python API 与章节额外索引。
 * @param context 规则化条目上下文。
 * @returns 额外搜索索引。
 */
function collectPythonEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const type = getPythonEntryType(context);

  if (context.pagePath === 'index' || context.pagePath === 'library') {
    return entries;
  }

  context.container
    .find('dl.class > dt[id], dl.exception > dt[id], dl.attribute > dt[id], dl.data > dt[id]')
    .each((_index, element) => {
      const id = context.$(element).attr('id');

      if (id) {
        entries.push({ name: id, path: `${context.pagePath}#${id}`, type });
      }
    });
  context.container
    .find('dl.function > dt[id], dl.method > dt[id], dl.staticmethod > dt[id], dl.classmethod > dt[id]')
    .each((_index, element) => {
      const id = context.$(element).attr('id');

      if (id) {
        entries.push({ name: `${id}()`, path: `${context.pagePath}#${id}`, type });
      }
    });
  context.container.find('dl.glossary > dt[id]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('id');
    const name = sanitizePythonText(node.text());

    if (id && name) {
      entries.push({ name, path: `${context.pagePath}#${id}`, type: 'Glossary' });
    }
  });

  if (shouldKeepPythonSectionNumber(context.pagePath)) {
    context.container.find('section[id] > h2').each((_index, element) => {
      const node = context.$(element);
      const id = node.parent().attr('id');
      const baseName = sanitizePythonText(node.text());
      const name = context.pagePath.startsWith('library')
        ? `${baseName} (${context.title})`
        : baseName;

      if (id && baseName) {
        entries.push({ name, path: `${context.pagePath}#${id}`, type });
      }
    });
  }

  return entries;
}

/**
 * @description 获取 Python 当前文档版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolvePythonVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText(PYTHON_BASE_URL);
  const title = html.match(/<title>([^<]+)<\/title>/iu)?.[1];

  return title?.split(/\s+/u)[0];
}

/**
 * @description Python 当前版本文档定义，用于压测 Sphinx 风格复杂文档。
 */
export const pythonDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'python',
  name: 'Python',
  slug: 'python',
  type: 'python',
  baseUrl: PYTHON_BASE_URL,
  startUrls: [PYTHON_BASE_URL],
  currentVersion: '3.14.5rc1',
  attribution: PYTHON_ATTRIBUTION,
  runExpectations: {
    minPageCount: 80,
    minEntryCount: 350,
    requiredPaths: ['index', 'library/functions', 'library/asyncio', 'reference/lexical_analysis', 'glossary'],
    requiredTypes: ['Python', 'Asynchronous I/O', 'Language Reference', 'Glossary'],
    requiredAttributionIncludes: ['Python Software Foundation', 'PSF License']
  },
  links: {
    home: 'https://www.python.org/',
    code: 'https://github.com/python/cpython'
  },
  canonicalizeUrl: canonicalizePythonUrl,
  shouldVisit: shouldVisitPythonUrl,
  discoverLinkSelector: '.body a[href]',
  resolveSourceVersion: resolvePythonVersion,
  resolveVersion: resolvePythonVersion,
  transform: {
    container: '.body',
    pathResolver: getPythonPagePath,
    cleanHtml: cleanPythonContainer,
    titleResolver: resolvePythonTitle,
    entryType: getPythonEntryType,
    collectEntries: collectPythonEntries
  }
});
