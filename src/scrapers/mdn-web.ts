import type { SearchEntry } from '../domain/contracts.js';
import type { RuleBasedDocEntryContext, RuleBasedDocPageContext } from './rule-based-doc.js';
import { createMdnReferenceDefinition, sanitizeMdnText } from './mdn.js';

const CSS_FUNCTION_SLUGS = new Set([
  'attr',
  'calc',
  'clamp',
  'element',
  'env',
  'max',
  'min',
  'repeat',
  'var'
]);

const HTML_HEADING_ENTRIES = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/**
 * @description 只抓取 CSS Reference 范围内的 MDN 页面。
 * @param pagePath 页面输出路径。
 * @returns 是否允许抓取。
 */
function shouldVisitMdnCssPath(pagePath: string): boolean {
  return pagePath === 'Reference' || pagePath.startsWith('Reference/');
}

/**
 * @description 只抓取 HTML Reference 和少量 Guides 页面。
 * @param pagePath 页面输出路径。
 * @returns 是否允许抓取。
 */
function shouldVisitMdnHtmlPath(pagePath: string): boolean {
  return pagePath === 'Reference' || pagePath.startsWith('Reference/') || pagePath.startsWith('Guides/');
}

/**
 * @description 修正旧版 MDN HTML URL 到当前 Reference 路由。
 * @param url 原始 URL。
 * @returns 修正后的 URL。
 */
function rewriteMdnHtmlUrl(url: string): string {
  return url
    .replace('/Web/HTML/Element/', '/Web/HTML/Reference/Elements/')
    .replace('/Web/HTML/Global_attributes/', '/Web/HTML/Reference/Global_attributes/')
    .replace('/Web/HTML/Attributes/', '/Web/HTML/Reference/Attributes/');
}

/**
 * @description 清理 CSS 页面中的历史嵌套 syntaxbox 和 root 旧教程尾部。
 * @param context 规则化页面上下文。
 */
function cleanMdnCssHtml(context: RuleBasedDocPageContext): void {
  if (context.pagePath === 'Reference') {
    context.container.find('#CSS3_Tutorials ~ *, #CSS3_Tutorials').remove();
  }

  context.container.find('.syntaxbox > .syntaxbox').each((_index, element) => {
    const node = context.$(element);
    node.parent().before(node.parent().children()).remove();
  });

  context.container.find('.syntaxbox a, .twopartsyntaxbox a').each((_index, element) => {
    const node = context.$(element);

    if (['|', '||'].includes(node.text().trim())) {
      node.replaceWith(node.text());
    }
  });
}

/**
 * @description 清理 HTML 页面中的展示型 section/row wrapper。
 * @param context 规则化页面上下文。
 */
function cleanMdnHtmlHtml(context: RuleBasedDocPageContext): void {
  context.container.find('section, div.section, div.row').each((_index, element) => {
    const node = context.$(element);
    node.before(node.children()).remove();
  });
}

/**
 * @description 清理 Web APIs 页面中的旧 MDN wrapper 与历史异常节点。
 * @param context 规则化页面上下文。
 */
function cleanMdnDomHtml(context: RuleBasedDocPageContext): void {
  context.container.find('h1 + br, #offsetContainer .comment').remove();
  context.container.find('section, font').each((_index, element) => {
    const node = context.$(element);
    node.before(node.children()).remove();
  });
  context.container.find('.syntaxbox > pre:first-child:last-child').each((_index, element) => {
    const pre = context.$(element);
    pre.attr('class', 'syntaxbox');
    pre.parent().before(pre).remove();
  });
}

/**
 * @description 根据 MDN CSS 路径和标题推导搜索条目名称。
 * @param context 规则化条目上下文。
 * @returns 条目名称。
 */
function resolveMdnCssName(context: RuleBasedDocEntryContext): string {
  const { pagePath, title } = context;
  const lastSegment = decodeURIComponent(pagePath.split('/').pop() ?? '');

  if (pagePath === 'Reference') {
    return 'CSS';
  }

  if (pagePath.includes('/Values/')) {
    if (CSS_FUNCTION_SLUGS.has(lastSegment)) {
      return `${lastSegment}()`;
    }

    if (lastSegment.endsWith('_value')) {
      return `<${lastSegment.replace(/_value$/u, '').replace(/_/gu, '-')}>`;
    }
  }

  if (pagePath.startsWith('Reference/Properties/')) {
    return lastSegment;
  }

  if (pagePath.startsWith('Reference/At-rules/') || pagePath.startsWith('Reference/Selectors/')) {
    return lastSegment;
  }

  return sanitizeMdnText(title)
    .replace(/\s+CSS\s+(?:property|at-rule|function|selector)$/iu, '')
    .replace(/\s+-\s+CSS$/iu, '')
    .trim();
}

/**
 * @description 根据 MDN CSS 路径推导搜索条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function resolveMdnCssType(context: RuleBasedDocEntryContext): string {
  const { pagePath } = context;

  if (pagePath.startsWith('Reference/Properties/')) {
    return 'Properties';
  }

  if (pagePath.startsWith('Reference/At-rules/')) {
    return 'At-rules';
  }

  if (pagePath.startsWith('Reference/Selectors/Pseudo-classes/')) {
    return 'Pseudo-classes';
  }

  if (pagePath.startsWith('Reference/Selectors/Pseudo-elements/')) {
    return 'Pseudo-elements';
  }

  if (pagePath.startsWith('Reference/Selectors/')) {
    const selectorName = decodeURIComponent(pagePath.split('/').pop() ?? '');
    return selectorName.startsWith('::')
      ? 'Pseudo-elements'
      : selectorName.startsWith(':')
        ? 'Pseudo-classes'
        : 'Selectors';
  }

  if (pagePath.startsWith('Reference/Values/')) {
    return 'Values & Units';
  }

  return 'Reference';
}

/**
 * @description 根据 MDN HTML 路径和标题推导搜索条目名称。
 * @param context 规则化条目上下文。
 * @returns 条目名称。
 */
function resolveMdnHtmlName(context: RuleBasedDocEntryContext): string {
  const { pagePath, title } = context;
  const lastSegment = decodeURIComponent(pagePath.split('/').pop() ?? '');

  if (pagePath === 'Reference') {
    return 'HTML';
  }

  if (pagePath.startsWith('Reference/Elements/') && lastSegment !== 'Heading_Elements') {
    return `<${lastSegment}>`;
  }

  if (pagePath.startsWith('Reference/Attributes/') || pagePath.startsWith('Reference/Global_attributes/')) {
    return `${lastSegment} (attribute)`;
  }

  return sanitizeMdnText(title)
    .replace(/^Guides\./u, '')
    .replace(/^How to\./u, '')
    .replace(/^Reference\./u, '')
    .trim();
}

/**
 * @description 根据 MDN HTML 路径推导搜索条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function resolveMdnHtmlType(context: RuleBasedDocEntryContext): string {
  const { pagePath } = context;

  if (pagePath.startsWith('Guides/')) {
    return 'Guides';
  }

  if (pagePath.startsWith('Reference/Elements/')) {
    return 'Elements';
  }

  if (pagePath.startsWith('Reference/Attributes/')) {
    return 'Attributes';
  }

  if (pagePath.startsWith('Reference/Global_attributes/')) {
    return 'Global attributes';
  }

  return 'Reference';
}

/**
 * @description 为 HTML heading elements 页面补充 h1-h6 搜索条目。
 * @param context 规则化条目上下文。
 * @returns 额外条目。
 */
function collectMdnHtmlEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  if (context.pagePath !== 'Reference/Elements/Heading_Elements') {
    return [];
  }

  return HTML_HEADING_ENTRIES.map((name) => ({
    name: `<${name}>`,
    path: `${context.pagePath}#${name}`,
    type: 'Elements',
    description: context.description
  }));
}

/**
 * @description 根据 MDN Web APIs 标题推导搜索条目名称。
 * @param context 规则化条目上下文。
 * @returns 条目名称。
 */
function resolveMdnDomName(context: RuleBasedDocEntryContext): string {
  const { pagePath, title } = context;

  if (pagePath === 'index') {
    return 'Web APIs';
  }

  const normalizedTitle = sanitizeMdnText(title);
  const memberMatch = normalizedTitle.match(/^([^:]+):\s+(.+?)\s+(?:method|property|constructor|event)$/iu);

  if (memberMatch) {
    return `${memberMatch[1]}.${memberMatch[2]}`;
  }

  return normalizedTitle
    .replace(/^API:\s*/iu, '')
    .replace(/^Document Object Model\.\s*/iu, 'Document Object Model: ')
    .trim();
}

/**
 * @description 根据 MDN Web APIs 路径推导搜索条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function resolveMdnDomType(context: RuleBasedDocEntryContext): string {
  const { pagePath } = context;

  if (pagePath === 'index') {
    return 'Overview';
  }

  const firstSegment = pagePath.split('/')[0] ?? 'Miscellaneous';

  if (firstSegment.endsWith('_API')) {
    return 'APIs';
  }

  return firstSegment.replace(/_/gu, ' ');
}

/**
 * @description MDN Web APIs / DOM 文档定义。
 */
export const mdnDomDefinition = createMdnReferenceDefinition({
  id: 'mdn-dom',
  name: 'MDN Web APIs',
  slug: 'dom',
  baseUrl: 'https://developer.mozilla.org/en-US/docs/Web/API/',
  contentPath: 'files/en-us/web/api',
  currentVersion: '2026-05-08',
  runExpectations: {
    minPageCount: 500,
    minEntryCount: 500,
    requiredPaths: ['index', 'Document', 'Document/querySelector', 'Element', 'Window'],
    requiredTypes: ['Document', 'Element', 'Window']
  },
  cleanHtml: cleanMdnDomHtml,
  resolveName: resolveMdnDomName,
  resolveType: resolveMdnDomType
});

/**
 * @description MDN CSS Reference 文档定义。
 */
export const mdnCssDefinition = createMdnReferenceDefinition({
  id: 'mdn-css',
  name: 'MDN CSS Reference',
  slug: 'css',
  baseUrl: 'https://developer.mozilla.org/en-US/docs/Web/CSS/',
  startUrls: ['https://developer.mozilla.org/en-US/docs/Web/CSS/Reference'],
  contentPath: 'files/en-us/web/css',
  currentVersion: '2026-05-08',
  runExpectations: {
    minPageCount: 100,
    minEntryCount: 100,
    requiredPaths: ['Reference', 'Reference/Properties/color', 'Reference/At-rules/@media', 'Reference/Selectors/:hover'],
    requiredTypes: ['Properties', 'At-rules', 'Pseudo-classes']
  },
  legacyPrefixes: ['https://developer.mozilla.org/en-US/docs/CSS'],
  pathReplacements: {
    color: 'Reference/Properties/color',
    var: 'Reference/Values/var',
    element: 'Reference/Values/element',
    '@media': 'Reference/At-rules/@media',
    ':hover': 'Reference/Selectors/:hover',
    '%3Cbasic-shape%3E': 'Reference/Values/basic-shape',
    currentColor: 'Reference/Values/color_value',
    Flexbox: 'Reference/Properties/flex',
    flexbox: 'Reference/Properties/flex'
  },
  skipPatterns: [/Extensions/u, /Tools/u, /@media\/-webkit/u, /webkit-mask/u, /-moz-system-metric/u],
  shouldVisitPath: shouldVisitMdnCssPath,
  cleanHtml: cleanMdnCssHtml,
  resolveName: resolveMdnCssName,
  resolveType: resolveMdnCssType
});

/**
 * @description MDN HTML Reference 文档定义。
 */
export const mdnHtmlDefinition = createMdnReferenceDefinition({
  id: 'mdn-html',
  name: 'MDN HTML Reference',
  slug: 'html',
  baseUrl: 'https://developer.mozilla.org/en-US/docs/Web/HTML/',
  startUrls: ['https://developer.mozilla.org/en-US/docs/Web/HTML/Reference'],
  contentPath: 'files/en-us/web/html',
  currentVersion: '2026-05-08',
  runExpectations: {
    minPageCount: 60,
    minEntryCount: 60,
    requiredPaths: ['Reference', 'Reference/Elements/a', 'Reference/Elements/input', 'Reference/Global_attributes/class'],
    requiredTypes: ['Elements', 'Global attributes']
  },
  rewriteUrl: rewriteMdnHtmlUrl,
  pathReplacements: {
    'Element/h1': 'Reference/Elements/Heading_Elements',
    'Reference/Elements/h1': 'Reference/Elements/Heading_Elements',
    'Element/h2': 'Reference/Elements/Heading_Elements',
    'Reference/Elements/h2': 'Reference/Elements/Heading_Elements',
    'Element/h3': 'Reference/Elements/Heading_Elements',
    'Reference/Elements/h3': 'Reference/Elements/Heading_Elements',
    'Element/h4': 'Reference/Elements/Heading_Elements',
    'Reference/Elements/h4': 'Reference/Elements/Heading_Elements',
    'Element/h5': 'Reference/Elements/Heading_Elements',
    'Reference/Elements/h5': 'Reference/Elements/Heading_Elements',
    'Element/h6': 'Reference/Elements/Heading_Elements',
    'Reference/Elements/h6': 'Reference/Elements/Heading_Elements',
    'Global_attributes/data-*': 'Reference/Global_attributes/data-*'
  },
  shouldVisitPath: shouldVisitMdnHtmlPath,
  cleanHtml: cleanMdnHtmlHtml,
  resolveName: resolveMdnHtmlName,
  resolveType: resolveMdnHtmlType,
  collectEntries: collectMdnHtmlEntries
});
