import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import { toDocPathForDoc } from '../pipeline/path.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import { createVersionedDocs } from './versioned-doc.js';

const LIT_RELEASE = '3.3.1';
const LIT_BASE_URL = 'https://lit.dev/docs/';
const LIT_NPM_URL = 'https://registry.npmjs.org/lit/latest';
const LIT_ATTRIBUTION = [
  '&copy; Google LLC',
  'Licensed under the Creative Commons Attribution 3.0 Unported License.'
].join('<br>');

/**
 * @description 清理 Lit 文档标题与条目文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizeLitText(text: string): string {
  return text.replace(/\u200b/gu, '').replace(/\s*#\s*$/u, '').replace(/\s+/gu, ' ').trim();
}

/**
 * @description 判断路径是否像目录路径。
 * @param pathname URL pathname。
 * @returns 是否为目录路径。
 */
function isLitDirectoryPath(pathname: string): boolean {
  const lastSegment = pathname.split('/').filter(Boolean).at(-1) ?? '';
  return lastSegment !== '' && !/\.[a-z0-9]+$/iu.test(lastSegment);
}

/**
 * @description 规范化 Lit 文档 URL，保留原版无扩展名路径补尾斜杠的行为。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeLitUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.pathname === '/docs' || parsed.pathname === '/docs/v1' || parsed.pathname === '/docs/v2') {
    parsed.pathname = `${parsed.pathname}/`;
  } else if (!parsed.pathname.endsWith('/') && isLitDirectoryPath(parsed.pathname)) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  return parsed.toString();
}

/**
 * @description 将 Lit 页面 URL 转换为输出路径。
 * @param doc 文档定义。
 * @param url 页面 URL。
 * @returns 输出路径。
 */
function getLitPagePath(doc: DocDefinition, url: string): string {
  return toDocPathForDoc(doc, canonicalizeLitUrl(url));
}

/**
 * @description 当前 Lit v3 文档跳过历史版本目录。
 * @param url 待检查 URL。
 * @returns 是否允许抓取。
 */
function shouldVisitCurrentLitUrl(url: string): boolean {
  return !/^\/docs\/v\d+\//u.test(new URL(url).pathname);
}

/**
 * @description 历史 Lit 文档由各自 baseUrl 限定范围。
 * @returns 是否允许抓取。
 */
function shouldVisitHistoricalLitUrl(): boolean {
  return true;
}

/**
 * @description 从 Lit 页面侧边栏推导条目分类。
 * @param context 条目上下文。
 * @returns 页面分类。
 */
function resolveLitEntryType(context: RuleBasedDocEntryContext): string | undefined {
  const active = context.$('#docsNav details li.active').first();
  const summary = active.parents('details').first().find('summary').first().clone();

  summary.find('[aria-hidden="true"]').remove();

  return sanitizeLitText(summary.text()) || undefined;
}

/**
 * @description 从 CodeMirror 行结构中提取代码文本。
 * @param context 页面上下文。
 * @param node 代码容器。
 * @returns 代码文本。
 */
function getLitCodeMirrorText(
  context: RuleBasedDocPageContext,
  node: ReturnType<RuleBasedDocPageContext['$']>
): string {
  const lines = node.find('.cm-line');

  if (!lines.length) {
    return node.text().trim();
  }

  return lines
    .map((_index, line) => context.$(line).text())
    .toArray()
    .join('\n');
}

/**
 * @description 清理 Lit pre/code 示例代码。
 * @param context 页面上下文。
 */
function normalizeLitCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('pre').each((_index, element) => {
    const node = context.$(element);
    const code = node.find('code[class]').first();
    const language = code.attr('class')?.match(/language-([\w-]+)/u)?.[1];

    if (!language) {
      return;
    }

    node.text(getLitCodeMirrorText(context, node));
    node.attr('data-language', language);
    node.removeAttr('class');
    node.removeAttr('style');
  });
}

/**
 * @description 清理 Lit API 页 import 示例。
 * @param context 页面上下文。
 */
function normalizeLitImportBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('div.import').each((_index, element) => {
    const node = context.$(element);
    const pre = context.$('<pre></pre>');

    pre.text(getLitCodeMirrorText(context, node));
    pre.attr('data-language', 'javascript');
    node.replaceWith(pre);
  });
}

/**
 * @description 展开 Lit 自定义 aside 的静态 template 内容。
 * @param context 页面上下文。
 */
function expandLitAsides(context: RuleBasedDocPageContext): void {
  context.container.find('litdev-aside').each((_index, element) => {
    const node = context.$(element);
    const template = node.find('template').first();
    const aside = template.children().first();

    if (!aside.length) {
      node.replaceWith(node.contents());
      return;
    }

    aside.attr('class', 'litdev-aside');
    template.remove();
    const content = context.$('<div></div>');
    content.append(node.contents());
    aside.append(content);
    node.replaceWith(aside);
  });
}

/**
 * @description 将 API kind 标签移入标题。
 * @param context 页面上下文。
 */
function moveLitKindTags(context: RuleBasedDocPageContext): void {
  context.container.find('.kindTag').each((_index, element) => {
    const kindTag = context.$(element);
    const heading = kindTag.parent();

    if (!heading.attr('class')?.includes('heading')) {
      return;
    }

    heading.find('h2, h3, h4').first().prepend(kindTag);
  });
}

/**
 * @description 清理并移动 API source 链接。
 * @param context 页面上下文。
 */
function normalizeLitViewSourceLinks(context: RuleBasedDocPageContext): void {
  context.container.find('a.viewSourceLink').each((_index, element) => {
    const node = context.$(element);
    const heading = node.prevAll('h2, h3, h4').first();

    node.attr('class', 'view-source');
    node.text('Source');

    if (heading.length) {
      heading.append(node);
    }
  });
}

/**
 * @description 清理 MDN 图标噪声并保留父节点文本。
 * @param context 页面上下文。
 */
function cleanLitMdnIcons(context: RuleBasedDocPageContext): void {
  context.container.find('.mdnIcon').each((_index, element) => {
    const node = context.$(element);
    const parent = node.parent();

    node.remove();
    parent.text(sanitizeLitText(parent.text()));
  });
}

/**
 * @description 清理 Lit 页面主体 HTML。
 * @param context 页面上下文。
 */
function cleanLitContainer(context: RuleBasedDocPageContext): void {
  context.container.removeAttr('id');
  context.container
    .find('.offscreen, #inlineToc, a.anchor, [aria-hidden="true"], #prevAndNextLinks')
    .remove();
  context.container.find('[tabindex]').removeAttr('tabindex');
  context.container.find('litdev-example').remove();

  expandLitAsides(context);
  normalizeLitCodeBlocks(context);
  normalizeLitImportBlocks(context);
  moveLitKindTags(context);
  normalizeLitViewSourceLinks(context);
  cleanLitMdnIcons(context);

  rewriteInternalLinks(context.$, context.doc, context.url, '#articleWrapper article a[href]', {
    pathResolver: getLitPagePath
  });
}

/**
 * @description 提取不含 kind 标签的 heading 文本。
 * @param context 条目上下文。
 * @param heading heading 节点。
 * @returns heading 名称。
 */
function getLitHeadingName(
  context: RuleBasedDocEntryContext,
  heading: ReturnType<RuleBasedDocEntryContext['$']>
): string {
  const clone = heading.clone();
  clone.find('.kindTag, .view-source').remove();
  return sanitizeLitText(clone.text());
}

/**
 * @description 收集 Lit API heading 条目。
 * @param context 条目上下文。
 * @returns API entries。
 */
function collectLitApiEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];
  let scopeName = '';

  context.container.find('.heading > h2[id], .heading > h3[id], .heading > h4[id]').each((_index, element) => {
    const heading = context.$(element);
    const id = heading.attr('id');
    const kindTag = heading.find('.kindTag').first();
    let name = getLitHeadingName(context, heading);
    let kind = sanitizeLitText(kindTag.text());

    if (!id || !name) {
      return;
    }

    if (kind) {
      scopeName = name;
      name = `${kind} ${name}`;
    } else {
      const functionName = heading.find('.functionName').first();
      const propertyName = heading.find('.propertyName').first();

      if (functionName.length) {
        name = `${scopeName}.${sanitizeLitText(functionName.text())}`;
        kind = 'method';
      } else if (propertyName.length) {
        name = `${scopeName}.${sanitizeLitText(propertyName.text())}`;
        kind = 'property';
      }
    }

    if (kind) {
      entries.push({
        name,
        path: `${context.pagePath}#${id}`,
        type: kind
      });
    }
  });

  return entries;
}

/**
 * @description 收集 Lit Built-in directives 目录条目。
 * @param context 条目上下文。
 * @returns directive entries。
 */
function collectLitDirectiveEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = sanitizeLitText(context.container.find('h1').first().text());
  const entries: SearchEntry[] = [];

  context.container.find('.directory a[href^="#"]').each((_index, element) => {
    const node = context.$(element);
    const id = node.attr('href')?.replace(/^#/u, '');
    const name = sanitizeLitText(node.text());

    if (!id || !name || !type) {
      return;
    }

    entries.push({
      name,
      path: `${context.pagePath}#${id}`,
      type
    });
  });

  return entries;
}

/**
 * @description 收集 Lit 附加条目。
 * @param context 条目上下文。
 * @returns 附加 entries。
 */
function collectLitEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  return [
    ...collectLitApiEntries(context),
    ...collectLitDirectiveEntries(context)
  ];
}

/**
 * @description 获取 Lit npm 最新版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveLitVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>(LIT_NPM_URL);
  return response.version;
}

/**
 * @description Lit v3 文档定义，迁移原版 `lit.rb`。
 */
export const litDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'lit',
  name: 'Lit',
  slug: 'lit',
  type: 'lit',
  baseUrl: LIT_BASE_URL,
  startUrls: [LIT_BASE_URL],
  currentVersion: LIT_RELEASE,
  release: LIT_RELEASE,
  attribution: LIT_ATTRIBUTION,
  runExpectations: {
    minPageCount: 50,
    minEntryCount: 250,
    requiredPaths: ['index', 'components/overview', 'templates/directives', 'api/LitElement'],
    requiredTypes: ['Introduction', 'Components', 'Templates', 'API', 'class', 'method', 'property', 'Built-in directives'],
    requiredAttributionIncludes: ['Google LLC', 'Creative Commons Attribution 3.0']
  },
  links: {
    home: 'https://lit.dev/',
    code: 'https://github.com/lit/lit/'
  },
  canonicalizeUrl: canonicalizeLitUrl,
  shouldVisit: shouldVisitCurrentLitUrl,
  discoverLinkSelector: '#docsNav a[href], #articleWrapper article a[href]',
  resolveVersion: resolveLitVersion,
  transform: {
    container: ({ $ }) => $('#articleWrapper article').first(),
    pathResolver: getLitPagePath,
    cleanHtml: cleanLitContainer,
    titleResolver: (context) => sanitizeLitText(context.container.find('h1').first().text()) || context.doc.name,
    descriptionResolver: (context) => context.$('meta[name="description"]').attr('content')?.trim() || undefined,
    entryType: resolveLitEntryType,
    collectEntries: collectLitEntries
  }
});

/**
 * @description Lit 历史版本定义，保留原版 DevDocs v2/v1。
 */
export const litVersionedDefinitions = createVersionedDocs(litDefinition, [
  {
    version: '2',
    release: '2.8.0',
    currentVersion: '2.8.0',
    baseUrl: 'https://lit.dev/docs/v2/',
    startUrls: ['https://lit.dev/docs/v2/'],
    shouldVisit: shouldVisitHistoricalLitUrl,
    runExpectations: {
      minPageCount: 50,
      minEntryCount: 250,
      requiredPaths: ['index', 'components/overview', 'templates/directives', 'api/LitElement'],
      requiredTypes: ['Introduction', 'Components', 'Templates', 'API', 'class', 'method', 'property', 'Built-in directives'],
      requiredAttributionIncludes: ['Google LLC', 'Creative Commons Attribution 3.0']
    }
  },
  {
    version: '1',
    release: '1.0.1',
    currentVersion: '1.0.1',
    baseUrl: 'https://lit.dev/docs/v1/',
    startUrls: ['https://lit.dev/docs/v1/'],
    shouldVisit: shouldVisitHistoricalLitUrl,
    runExpectations: {
      minPageCount: 25,
      minEntryCount: 150,
      requiredPaths: ['index', 'components/templates', 'api/lit-element/LitElement', 'api/lit-html/templates'],
      requiredTypes: ['Introduction', 'Components', 'lit-element API', 'lit-html API', 'class', 'method'],
      requiredAttributionIncludes: ['Google LLC', 'Creative Commons Attribution 3.0']
    }
  }
]);
