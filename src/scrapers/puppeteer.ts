import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const PUPPETEER_RELEASE = '7.1.0';
const PUPPETEER_BASE_URL = `https://github.com/puppeteer/puppeteer/blob/v${PUPPETEER_RELEASE}/docs/api.md`;
const PUPPETEER_ATTRIBUTION = [
  '&copy; 2021 Google Inc',
  'Licensed under the Apache License 2.0.'
].join('<br>');

/**
 * @description 清理 Puppeteer 文本。
 * @param text 原始文本。
 * @returns 归一化文本。
 */
function sanitizePuppeteerText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 Puppeteer GitHub Markdown URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizePuppeteerUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  return parsed.toString();
}

/**
 * @description Puppeteer 单页 Markdown 输出路径。
 * @returns 输出路径。
 */
function getPuppeteerPagePath(): string {
  return 'index';
}

/**
 * @description 清洗 Puppeteer 单页 API Markdown HTML。
 * @param context 页面上下文。
 */
function cleanPuppeteerContainer(context: RuleBasedDocPageContext): void {
  context.container.find('h1').first().text('Puppeteer Documentation');
  context.container.find('h1').first().nextAll('ul').slice(0, 2).remove();
  context.container.find('h1').first().next('h5').remove();
  context.container.find('h1').first().next('ul').remove();
  context.container.find('h3').each((_index, element) => {
    element.tagName = 'h2';
  });
  context.container.find('h4').each((_index, element) => {
    element.tagName = 'h3';
  });
}

/**
 * @description 归一化 Puppeteer API 成员名称。
 * @param className 所属类名。
 * @param rawName 原始 heading。
 * @returns 成员名。
 */
function normalizePuppeteerMemberName(className: string, rawName: string): string {
  let name = rawName;

  if (name.startsWith('event: ')) {
    return `${className} event: ${name.match(/'(.*)'/u)?.[1] ?? name.replace(/^event:\s*/u, '')}`;
  }

  if (name.includes('(')) {
    name = `${name.split('(')[0]}()`;
  }

  return name;
}

/**
 * @description 收集 Puppeteer 单页 API 类与成员 entries。
 * @param context 条目上下文。
 * @returns 补充索引。
 */
function collectPuppeteerEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context.container.find('h2[id]').each((_index, element) => {
    const classNode = context.$(element);
    const classId = classNode.attr('id');
    const className = sanitizePuppeteerText(classNode.text()).split(': ').pop() ?? '';

    if (!classId || !className) {
      return;
    }

    let current = classNode.next();

    while (current.length && current.get(0)?.tagName !== 'h2') {
      if (current.get(0)?.tagName === 'h3') {
        const id = current.attr('id');
        const rawName = sanitizePuppeteerText(current.text());

        if (id && rawName) {
          entries.push({
            name: normalizePuppeteerMemberName(className, rawName),
            path: `${context.pagePath}#${id}`,
            type: className,
            description: context.description
          });
        }
      }

      current = current.next();
    }

    entries.push({
      name: className,
      path: `${context.pagePath}#${classId}`,
      type: className,
      description: context.description
    });
  });

  return entries;
}

/**
 * @description 获取 Puppeteer npm 最新版本。
 * @param fetcher 远程获取器。
 * @returns 版本号。
 */
async function resolvePuppeteerVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ version?: string }>('https://registry.npmjs.org/puppeteer/latest');

  return response.version;
}

/**
 * @description Puppeteer GitHub Markdown API 文档定义，迁移原版 `puppeteer.rb`。
 */
export const puppeteerDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'puppeteer',
  name: 'Puppeteer',
  slug: 'puppeteer',
  type: 'puppeteer',
  baseUrl: PUPPETEER_BASE_URL,
  startUrls: [PUPPETEER_BASE_URL],
  currentVersion: PUPPETEER_RELEASE,
  release: PUPPETEER_RELEASE,
  attribution: PUPPETEER_ATTRIBUTION,
  runExpectations: {
    minPageCount: 1,
    minEntryCount: 100,
    requiredPaths: ['index'],
    requiredTypes: ['Page', 'Browser'],
    requiredAttributionIncludes: ['Google Inc', 'Apache License']
  },
  links: {
    code: 'https://github.com/puppeteer/puppeteer/'
  },
  canonicalizeUrl: canonicalizePuppeteerUrl,
  shouldVisit: (url) => canonicalizePuppeteerUrl(url) === PUPPETEER_BASE_URL,
  resolveVersion: resolvePuppeteerVersion,
  transform: {
    container: '.markdown-body',
    pathResolver: () => getPuppeteerPagePath(),
    cleanHtml: cleanPuppeteerContainer,
    titleResolver: (context) =>
      sanitizePuppeteerText(context.container.find('h1').first().text()) || context.doc.name,
    rootEntryResolver: (context) => ({
      name: context.title,
      path: context.pagePath,
      type: 'Puppeteer'
    }),
    collectEntries: collectPuppeteerEntries
  }
});
