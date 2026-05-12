import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const JQ_RELEASE = '1.7';
const JQ_BASE_URL = `https://jqlang.org/manual/v${JQ_RELEASE}/`;
const JQ_ATTRIBUTION = [
  '&copy; 2012 Stephen Dolan',
  'Licensed under the <a href="https://creativecommons.org/licenses/by/3.0/">Creative Commons Attribution 3.0 license</a>'
].join('<br>');

/**
 * @description 清理 jq manual 标题文本。
 * @param text 原始文本。
 * @returns 归一化后的文本。
 */
function sanitizeJqText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description 规范化 jq manual URL。
 * @param url 原始 URL。
 * @returns 规范 URL。
 */
function canonicalizeJqUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  if (parsed.hostname === 'jqlang.github.io' && parsed.pathname.startsWith('/jq/manual/')) {
    parsed.hostname = 'jqlang.org';
    parsed.pathname = parsed.pathname.replace(/^\/jq\/manual\//u, '/manual/');
  }

  if (parsed.pathname === `/manual/v${JQ_RELEASE}/index.html`) {
    parsed.pathname = `/manual/v${JQ_RELEASE}/`;
  }

  if (parsed.origin === 'https://jqlang.org' && parsed.pathname === `/manual/v${JQ_RELEASE}`) {
    parsed.pathname = `/manual/v${JQ_RELEASE}/`;
  }

  return parsed.toString();
}

/**
 * @description 判断 jq manual URL 是否属于当前单页文档。
 * @param url 待检查 URL。
 * @returns 是否抓取。
 */
function shouldVisitJqUrl(url: string): boolean {
  return canonicalizeJqUrl(url) === JQ_BASE_URL;
}

/**
 * @description 将旧版 jq manual 示例块展开，贴近原版 clean_html filter。
 * @param context 页面上下文。
 */
function unwrapLegacyManualExamples(context: RuleBasedDocPageContext): void {
  context.container.find('.manual-example').each((_index, element) => {
    const node = context.$(element);
    const wrapper = node.parent();
    const title = sanitizeJqText(wrapper.find('a[data-toggle="collapse"]').first().text());

    if (title) {
      node.prepend(context.$('<h4></h4>').text(title));
    }

    node.removeClass('manual-example');
    node.removeClass('collapse');
    wrapper.replaceWith(node);
  });
}

/**
 * @description 将当前 Bootstrap collapse 示例块展开为静态内容。
 * @param context 页面上下文。
 */
function unwrapCurrentManualExamples(context: RuleBasedDocPageContext): void {
  context.container.find('button[data-bs-toggle="collapse"]').each((_index, element) => {
    const button = context.$(element);
    const targetSelector = button.attr('data-bs-target');

    if (!targetSelector) {
      button.remove();
      return;
    }

    const example = context.container.find(targetSelector).first();
    const title = sanitizeJqText(button.text()) || 'Examples';

    if (example.length) {
      example.removeClass('collapse');
      example.prepend(context.$('<h4></h4>').text(title));
      button.parent().replaceWith(example);
      return;
    }

    button.remove();
  });
}

/**
 * @description 清洗 jq manual 主体。
 * @param context 页面上下文。
 */
function cleanJqContainer(context: RuleBasedDocPageContext): void {
  unwrapLegacyManualExamples(context);
  unwrapCurrentManualExamples(context);
  context.container.find('script, style, .d-print-none, .bi').remove();
  context.container.find('*').each((_index, element) => {
    const node = context.$(element);
    node.removeAttr('class');
    node.removeAttr('style');
    node.removeAttr('data-bs-toggle');
    node.removeAttr('data-bs-target');
    node.removeAttr('aria-expanded');
    node.removeAttr('aria-controls');
  });
}

/**
 * @description 收集 jq manual 原版 entries。
 * @param context 规则化条目上下文。
 * @returns 搜索索引。
 */
function collectJqEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const entries: SearchEntry[] = [];

  context.container.children('section').each((_sectionIndex, section) => {
    const sectionNode = context.$(section);
    const type = sanitizeJqText(sectionNode.children('h2').first().text());

    if (!type) {
      return;
    }

    sectionNode.children('section').each((_entryIndex, entrySection) => {
      const entryNode = context.$(entrySection);
      const id = entryNode.attr('id');
      const name = sanitizeJqText(entryNode.children('h3').first().text());

      if (!id || !name) {
        return;
      }

      entries.push({ name, path: id, type });
    });
  });

  return entries;
}

/**
 * @description 从 GitHub release tag 解析 jq 最新版本。
 * @param fetcher 远程获取器。
 * @returns 最新版本号。
 */
async function resolveJqVersion(fetcher: Fetcher): Promise<string | undefined> {
  const response = await fetcher.fetchJson<{ tag_name?: string }>(
    'https://api.github.com/repos/jqlang/jq/releases/latest'
  );
  return response.tag_name?.replace(/^jq-/u, '');
}

/**
 * @description jq manual 文档定义，迁移原版 `jq.rb` 单页 scraper。
 */
export const jqDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'jq',
  name: 'jq',
  slug: 'jq',
  type: 'jq',
  baseUrl: JQ_BASE_URL,
  startUrls: [JQ_BASE_URL],
  currentVersion: JQ_RELEASE,
  release: JQ_RELEASE,
  attribution: JQ_ATTRIBUTION,
  runExpectations: {
    minPageCount: 1,
    minEntryCount: 100,
    requiredPaths: ['identity', 'addition', 'if-then-else-end'],
    requiredTypes: ['Basic filters', 'Builtin operators and functions'],
    requiredAttributionIncludes: ['Stephen Dolan', 'Creative Commons Attribution 3.0']
  },
  links: {
    home: 'https://jqlang.github.io/jq/'
  },
  canonicalizeUrl: canonicalizeJqUrl,
  shouldVisit: shouldVisitJqUrl,
  discoverLinks: () => [],
  resolveVersion: resolveJqVersion,
  transform: {
    container: 'main',
    pathResolver: () => 'index',
    cleanHtml: cleanJqContainer,
    titleResolver: (context) => sanitizeJqText(context.container.find('h1').first().text()) || 'jq',
    rootEntryResolver: () => null,
    collectEntries: collectJqEntries
  }
});
