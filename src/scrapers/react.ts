import type {
  DocDefinition,
  PageTransformContext,
  SearchEntry
} from '../domain/contracts.js';
import {
  extractHeadingSections,
  setRootHeadingText
} from '../html-core/structure.js';
import {
  ensureHeadingIds,
  normalizeHeadingHierarchy
} from '../html-core/semantics.js';
import { toDocPathForDoc } from '../pipeline/path.js';
import {
  normalizeGatsbyCodeBlocks,
} from '../html-core/code-blocks.js';
import { rewriteInternalLinks } from '../html-core/links.js';
import { createRuleBasedDocDefinition } from './rule-based-doc.js';
import {
  createCleanupClassTokensFilter,
  createRemoveNodesFilter,
  createRemoveAttributesFilter,
  createStripAttributesFilter,
  createUnwrapNodesFilter
} from '../runtime/html-filters.js';

const SKIP_PATHS = new Set([
  'codebase-overview.html',
  'design-principles.html',
  'how-to-contribute.html',
  'implementation-notes.html'
]);

const REPLACE_PATHS: Record<string, string> = {
  'more-about-refs': 'refs-and-the-dom',
  'interactivity-and-dynamic-uis': 'state-and-lifecycle',
  'working-with-the-browser': 'refs-and-the-dom',
  'top-level-api': 'react-api',
  'hello-world': 'index'
};


const URL_ALIAS_PATHS: Record<string, string> = {
  'more-about-refs.html': 'refs-and-the-dom.html',
  'interactivity-and-dynamic-uis.html': 'state-and-lifecycle.html',
  'working-with-the-browser.html': 'refs-and-the-dom.html'
};

/**
 * @description 获取 React 页面 slug。
 * @param doc 文档定义。
 * @param url 页面地址。
 * @returns 规范化后的 slug。
 */
function getReactSlug(doc: DocDefinition, url: string): string {
  const rawPath = toDocPathForDoc(doc, url);
  return REPLACE_PATHS[rawPath] ?? rawPath;
}

/**
 * @description 根据当前页面 slug 和导航结构推导分类。
 * @param context 页面转换上下文。
 * @param slug 页面 slug。
 * @returns 页面分类。
 */
function getReactPageType(
  context: PageTransformContext,
  slug: string
): string {
  if (slug === 'legacy-context') {
    return 'API Reference';
  }

  if (slug === 'glossary') {
    return 'Glossary';
  }

  const link = context.$(`nav a[href*="${slug}"]`).last();

  if (!link.length) {
    return 'Miscellaneous';
  }

  const section = link.parents('ul').last().prev().text().replace(/\s*\(.*\)/, '').trim();

  if (!section) {
    return 'Miscellaneous';
  }

  return section === 'Concurrent Mode'
    ? 'Concurrent Mode (Experimental)'
    : section;
}

/**
 * @description 推导 React 额外索引项类型。
 * @param slug 页面 slug。
 * @returns 额外索引项类型。
 */
function getReactReferenceType(slug: string): string {
  if (slug === 'react-component') {
    return 'Reference: Component';
  }

  if (slug === 'react-api') {
    return 'Reference: React';
  }

  if (slug === 'hooks-reference') {
    return 'Hooks';
  }

  if (slug === 'test-utils') {
    return 'Reference: Test Utilities';
  }

  if (slug === 'glossary') {
    return 'Glossary';
  }

  return 'Reference';
}

/**
 * @description 收集 React 页面附加索引项。
 * @param context 页面转换上下文。
 * @param slug 页面 slug。
 * @param pagePath 页面输出路径。
 * @returns 附加索引项。
 */
function collectReactEntries(
  context: PageTransformContext,
  slug: string,
  pagePath: string
): SearchEntry[] {
  const isGlossary = slug === 'glossary';
  const selector = isGlossary
    ? 'article h2, article h3'
    : 'article h2 code, article h3 code, article h4 code';

  if (slug === 'testing-recipes') {
    return [];
  }

  return extractHeadingSections(
    context.$,
    selector,
    pagePath,
    getReactReferenceType(slug),
    {
      filter: (node) => isGlossary || !node.prev().text().trim()
    }
  );
}

/**
 * @description 清洗 React 页面内容。
 * @param context 页面转换上下文。
 * @param pagePath 页面输出路径。
 * @returns 命中的 article 容器。
 */
function cleanReactArticle(context: PageTransformContext, pagePath: string) {
  const article = context.$('article').first();

  normalizeGatsbyCodeBlocks(context.$);

  ensureHeadingIds(context.$, 'article');
  normalizeHeadingHierarchy(context.$, 'article');

  if (pagePath === 'index') {
    setRootHeadingText(article, 'React Documentation');
  }

  article.children().last().remove();

  return article;
}

/**
 * @description 判断 React URL 是否应被抓取。
 * @param url 待检查地址。
 * @returns 是否允许抓取。
 */
function shouldVisitReactUrl(url: string): boolean {
  const pathname = new URL(url).pathname;
  const filename = pathname.split('/').pop() ?? '';

  if (!filename.endsWith('.html')) {
    return false;
  }

  return !SKIP_PATHS.has(filename);
}

/**
 * @description 规范化 React 文档 URL。
 * @param url 原始地址。
 * @returns 规范化地址。
 */
function canonicalizeReactUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  parsed.search = '';

  const filename = parsed.pathname.split('/').pop() ?? '';
  const replacement = URL_ALIAS_PATHS[filename];

  if (replacement) {
    parsed.pathname = parsed.pathname.replace(/[^/]+$/, replacement);
  }

  return parsed.toString();
}

/**
 * @description React 文档定义。
 */
export const reactDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'react',
  name: 'React',
  type: 'react',
  baseUrl: 'https://reactjs.org/docs/',
  startUrls: ['https://reactjs.org/docs/hello-world.html'],
  currentVersion: '18.2.0',
  runExpectations: {
    minPageCount: 60,
    minEntryCount: 180,
    requiredPaths: ['index', 'getting-started', 'hooks-reference', 'react-api', 'refs-and-the-dom'],
    requiredTypes: ['Main Concepts', 'API Reference', 'Hooks', 'Reference: React']
  },
  links: {
    home: 'https://reactjs.org/',
    code: 'https://github.com/facebook/react'
  },
  canonicalizeUrl: canonicalizeReactUrl,
  shouldVisit: shouldVisitReactUrl,
  resolveVersion: async () => '18.2.0',
  htmlFilters: [
    createUnwrapNodesFilter(
      'header, div[class^="css-"], .gatsby-resp-image-link span, div.scary',
      'reactUnwrapLayoutWrappers'
    ),
    createRemoveNodesFilter(
      ['a.anchor', 'a:contains("Edit this page")', 'hr'],
      'reactRemoveNoise'
    ),
    createRemoveAttributesFilter(
      'img',
      ['style', 'srcset', 'sizes', 'class'],
      'reactStripImageAttributes'
    ),
    createRemoveAttributesFilter(
      'a',
      ['rel', 'target', 'class', 'style'],
      'reactStripAnchorAttributes'
    ),
    createStripAttributesFilter('article', ['style'], 'reactStripInlineStyles'),
    createCleanupClassTokensFilter(
      '[class*="css-"]',
      /css-[^ ]+(\b|$)/g,
      'reactCleanupRuntimeClasses'
    )
  ],
  transform: {
    container: ({ $ }) => $('article').first(),
    pathResolver: getReactSlug,
    cleanHtml: (context) => {
      const article = cleanReactArticle(context, context.pagePath);
      rewriteInternalLinks(context.$, context.doc, context.url, 'article a[href]');
      return article;
    },
    titleResolver: (context) =>
      context.container
        .find('h1')
        .first()
        .text()
        .trim()
        .replace(' (Experimental)', '') || context.doc.name,
    descriptionResolver: (context) =>
      context.$('meta[name="description"]').attr('content')?.trim() ?? undefined,
    entryType: (context) =>
      getReactPageType(context, getReactSlug(context.doc, context.url)),
    collectEntries: (context) =>
      collectReactEntries(
        context,
        getReactSlug(context.doc, context.url),
        context.pagePath
      )
  }
});
