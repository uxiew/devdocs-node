import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const SASS_RELEASE = '1.89.1';
const SASS_BASE_URL = 'https://sass-lang.com/documentation/';
const SASS_ATTRIBUTION = [
  '&copy; 2006&ndash;2025 the Sass team, and numerous contributors',
  'Licensed under the MIT License.'
].join('<br>');

/**
 * @description 清理 Sass 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeSassText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Sass 文档 URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeSassUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/documentation') {
    parsed.pathname = '/documentation/';
  }

  return parsed.toString();
}

/**
 * @description 判断 Sass URL 是否应采集。
 * @param url 待检查 URL。
 * @returns 是否进入队列。
 */
function shouldVisitSassUrl(url: string): boolean {
  const path = new URL(url).pathname;

  return !path.includes('/breaking-changes/');
}

/**
 * @description 从 signature 文本推导稳定锚点。
 * @param signature 签名文本。
 * @returns 锚点 ID。
 */
function getSassSignatureId(signature: string): string {
  if (signature.includes('$pi')) {
    return 'pi';
  }

  if (signature.includes('$e')) {
    return 'e';
  }

  return signature.includes('(') ? signature.match(/.+\(/u)![0].slice(0, -1) : signature;
}

/**
 * @description 规整 Sass 代码块语言。
 * @param context 页面上下文。
 */
function normalizeSassCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('.language-scss, .language-sass, .language-css').each((_index, element) => {
    const node = context.$(element);
    const text = node.text().trim();

    if (node.hasClass('language-scss')) {
      node.attr('data-language', 'scss').text(text);
    } else if (node.hasClass('language-sass')) {
      node.attr('data-language', 'sass').text(`// SASS\n${text}`);
    } else {
      node.attr('data-language', 'css').text(`/* CSS */\n${text}`);
    }
  });
}

/**
 * @description 清洗 Sass documentation 主体。
 * @param context 页面上下文。
 */
function cleanSassContainer(context: RuleBasedDocPageContext): void {
  context.container
    .find(
      [
        '.sl-c-alert',
        '.sl-l-medium-holy-grail__navigation',
        '.sl-r-banner',
        '.site-footer',
        '.tsd-breadcrumb',
        '.sl-c-callout--warning > h3',
        '.ui-tabs-nav',
        '.sl-c-to-playground',
        '.visuallyhidden'
      ].join(', ')
    )
    .remove();

  context.container.find('pre.signature').each((_index, element) => {
    const node = context.$(element);
    node.attr('id', getSassSignatureId(sanitizeSassText(node.text())));
  });

  context.container.find('.sl-c-callout--function').removeAttr('id');
  normalizeSassCodeBlocks(context);
  rewriteInternalLinks(context.$, context.doc, context.url, '#main-content a[href]');
}

/**
 * @description 根据 Sass 页面路径推导条目类型。
 * @param context 条目上下文。
 * @returns 条目类型。
 */
function resolveSassType(context: RuleBasedDocEntryContext): string {
  const slug = context.pagePath;

  if (slug.includes('syntax')) {
    return 'Syntax';
  }

  if (slug.includes('style')) {
    return 'Style rules';
  }

  if (slug.includes('at')) {
    return 'At-Rules';
  }

  if (slug.includes('values')) {
    return 'Values';
  }

  if (slug.includes('operators')) {
    return 'Operators';
  }

  if (slug.includes('cli')) {
    return 'Command line';
  }

  if (slug.includes('modules')) {
    return 'Modules';
  }

  if (slug.includes('js-api')) {
    return 'JavaScript API';
  }

  return 'Misc';
}

/**
 * @description 收集 Sass module function/variable 签名索引。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectSassEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context.container.find('.signature').each((_index, element) => {
    const signature = sanitizeSassText(context.$(element).text());
    const id = getSassSignatureId(signature);

    entries.push({
      name: id,
      path: `${context.pagePath}#${id}`,
      type: signature.includes('$pi') || signature.includes('$e') ? 'Variable' : 'Functions',
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 Sass 当前 npm 版本。
 * @param fetcher 远程获取器。
 * @returns 当前版本号。
 */
async function resolveSassVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/sass/latest');

  return response.version;
}

/**
 * @description Sass documentation 定义，迁移原版 `sass.rb`。
 */
export const sassDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'sass',
  name: 'Sass',
  slug: 'sass',
  type: 'yard',
  baseUrl: SASS_BASE_URL,
  startUrls: [SASS_BASE_URL],
  currentVersion: SASS_RELEASE,
  release: SASS_RELEASE,
  attribution: SASS_ATTRIBUTION,
  runExpectations: {
    minPageCount: 40,
    minEntryCount: 80,
    requiredPaths: ['index', 'syntax', 'modules/color'],
    requiredTypes: ['Syntax', 'Modules', 'Functions'],
    requiredAttributionIncludes: ['Sass team', 'MIT License']
  },
  links: {
    home: 'http://sass-lang.com/',
    code: 'https://github.com/sass/sass'
  },
  canonicalizeUrl: canonicalizeSassUrl,
  shouldVisit: shouldVisitSassUrl,
  discoverLinkSelector: '#main-content a[href], nav a[href]',
  resolveVersion: resolveSassVersion,
  transform: {
    container: ({ $ }) => {
      const typedoc = $('#main-content .typedoc').first();
      return typedoc.length ? typedoc : $('#main-content').first();
    },
    cleanHtml: cleanSassContainer,
    titleResolver: (context) =>
      sanitizeSassText(context.$('#main-content > h1, #main-content h1').first().text()) ||
      context.doc.name,
    entryType: resolveSassType,
    collectEntries: collectSassEntries
  }
});
