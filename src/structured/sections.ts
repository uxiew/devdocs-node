import { load } from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import type {
  PageChunk,
  PageSection,
  StructuredContentOptions
} from '../domain/contracts.js';
import { htmlToMarkdown } from '../markdown/html-to-markdown.js';

/**
 * @description section 提取配置。
 */
export interface ExtractSectionsOptions {
  pagePath: string;
  pageTitle?: string;
  rootSelector?: string;
}

/**
 * @description chunk 切分配置。
 */
export type ChunkSectionsOptions = StructuredContentOptions;

/**
 * @description 从规范化 HTML 中提取 section 列表。
 * @param html 页面 HTML。
 * @param options 提取配置。
 * @returns section 列表。
 */
export function extractSectionsFromHtml(
  html: string,
  options: ExtractSectionsOptions
): PageSection[] {
  const $ = load(`<article data-page-root>${html}</article>`);
  const root = $(options.rootSelector ?? '[data-page-root]').first();
  const children = contentBlocks($, root.contents().toArray());
  const sections: Array<Omit<PageSection, 'order'>> = [];

  let currentSection = createUntitledSection(options.pagePath, options.pageTitle);

  for (const child of children) {
    if (isHeadingElement(child)) {
      if (hasSectionContent(currentSection)) {
        sections.push(finalizeSection(currentSection));
      }

      currentSection = createSectionFromHeading($, child, options.pagePath);
      currentSection.nodes.push($.html(child));
      continue;
    }

    currentSection.nodes.push($.html(child));
  }

  if (hasSectionContent(currentSection)) {
    sections.push(finalizeSection(currentSection));
  }

  return sections.map((section, index) => ({
    ...section,
    order: index
  }));
}

/**
 * @description 基于 section 列表继续切出更小的 chunks。
 * @param sections section 列表。
 * @param options chunk 配置。
 * @returns chunk 列表。
 */
export function chunkSections(
  sections: PageSection[],
  options: ChunkSectionsOptions = {}
): PageChunk[] {
  const maxChars = options.maxChars ?? 1200;
  const maxParagraphs = options.maxParagraphs ?? 4;
  const maxTokens = options.maxTokens ?? 320;
  const includeHeadingContext = options.includeHeadingContext ?? true;
  const chunks: PageChunk[] = [];

  for (const section of sections) {
    const $ = load(section.html, null, false);
    let html = '';
    let blockCount = 0;
    let chunkIndex = 0;
    let hasHeadingContext = false;
    let current: PageChunk | undefined;

    for (const node of contentBlocks($, $.root().contents().toArray())) {
      const block = $.html(node);
      if (!block.trim()) {
        html += block;
        continue;
      }
      const candidate = createChunk(section, chunkIndex, html + block, hasHeadingContext);
      if (current && (
        candidate.text.length > maxChars || blockCount + 1 > maxParagraphs || candidate.estimatedTokens > maxTokens
      )) {
        chunks.push(current);
        chunkIndex++;
        html = block;
        blockCount = 1;
        hasHeadingContext = includeHeadingContext && !isHeadingElement(node);
        // 限额是分组目标；单个 pre、列表、表格等语义块超限时仍整块保留。
        current = createChunk(section, chunkIndex, html, hasHeadingContext);
      } else {
        html += block;
        blockCount++;
        current = candidate;
      }
    }
    if (current) chunks.push(current);
  }

  return chunks;
}

/**
 * @description 从 HTML 中直接提取 chunk。
 * @param html 页面 HTML。
 * @param options section 提取配置。
 * @param chunkOptions chunk 配置。
 * @returns chunk 列表。
 */
export function extractChunksFromHtml(
  html: string,
  options: ExtractSectionsOptions,
  chunkOptions: ChunkSectionsOptions = {}
): PageChunk[] {
  return chunkSections(extractSectionsFromHtml(html, options), chunkOptions);
}

type DraftSection = Pick<PageSection, 'title' | 'level' | 'id' | 'path'> & {
  nodes: string[];
};

function createUntitledSection(pagePath: string, pageTitle?: string): DraftSection {
  return {
    title: pageTitle ?? 'Untitled',
    level: 1,
    id: undefined,
    path: pagePath,
    nodes: []
  };
}

function createSectionFromHeading(
  $: ReturnType<typeof load>,
  element: AnyNode,
  pagePath: string
): DraftSection {
  const node = $(element);
  const title = node.text().trim() || 'Untitled';
  const id = node.attr('id') || undefined;
  const tagName = isHeadingElement(element) ? element.tagName : 'h1';
  const level = Number(tagName.slice(1) ?? 1) || 1;

  return {
    title,
    level,
    id,
    path: id ? `${pagePath}#${id}` : pagePath,
    nodes: []
  };
}

function hasSectionContent(section: DraftSection): boolean {
  return section.nodes.some((node) => node.trim().length > 0);
}

function finalizeSection(section: DraftSection): Omit<PageSection, 'order'> {
  const html = section.nodes.join('').trim();
  return {
    title: section.title,
    level: section.level,
    id: section.id,
    path: section.path,
    ...createFragmentContent(html)
  };
}

/** 页面、section 和 chunk 使用同一 HTML 片段生成其余表示，不拼接不同来源的数据。 */
export function createFragmentContent(
  html: string
): Pick<PageSection, 'html' | 'markdown' | 'text' | 'wordCount' | 'estimatedTokens'> {
  const markdown = htmlToMarkdown(html);
  const text = markdownToText(markdown);
  return {
    html, markdown, text,
    wordCount: text ? text.split(' ').length : 0,
    estimatedTokens: text ? Math.max(1, Math.ceil(text.length / 4)) : 0
  };
}

function createChunk(
  section: PageSection,
  chunkIndex: number,
  html: string,
  hasHeadingContext: boolean
): PageChunk {
  html = html.trim();
  if (hasHeadingContext) {
    const level = Math.min(Math.max(section.level, 1), 6);
    const $ = load(`<h${level}></h${level}>`, null, false);
    $.root().children().text(section.title);
    html = $.html() + html;
  }
  const content = createFragmentContent(html);
  return {
    order: 0,
    chunkIndex,
    sourceSectionOrder: section.order,
    title: section.title,
    sectionTitle: section.title,
    level: section.level,
    id: section.id,
    path:
      chunkIndex === 0
        ? section.path
        : `${section.path}::chunk-${chunkIndex + 1}`,
    headingPath: section.path,
    ...content,
    hasHeadingContext,
    summary: createSummary(content.text)
  };
}

function markdownToText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, ''))
    .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
    .replace(/[#>*_\-`|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createSummary(text: string, maxLength = 160): string {
  const normalized = text.replace(/\s+/g, ' ').trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength).trimEnd()}…`;
}

function isHeadingElement(node: AnyNode): node is Element {
  return node.type === 'tag' && 'tagName' in node && /^h[1-6]$/i.test(node.tagName ?? '');
}

/** 布局容器不构成内容边界；callout、列表、表格和 pre 保留为完整语义块。 */
function contentBlocks($: ReturnType<typeof load>, nodes: AnyNode[]): AnyNode[] {
  return nodes.flatMap(node => {
    if (node.type === 'tag' && $(node).is('article, main, section, div') && !$(node).is('[data-callout]')) {
      return contentBlocks($, $(node).contents().toArray());
    }
    return node.type === 'comment' ? [] : [node];
  });
}
