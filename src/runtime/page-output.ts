import type {
  ArtifactWriter,
  PageArtifact,
  StructuredContentOptions,
  StructuredPageArtifact
} from '../domain/contracts.js';
import { chunkSections, createFragmentContent, extractSectionsFromHtml } from '../structured/sections.js';

/**
 * @description 构造页面结构化产物。
 * 该函数是页面写盘前的统一组装入口，供正常抓取和单页调试共同复用。
 * @param docId 文档唯一标识。
 * @param page 已转换页面。
 * @param structuredOptions section/chunk 切分配置。
 * @returns 结构化页面产物与中间 Markdown。
 */
export function createPageOutputArtifacts(
  docId: string,
  page: PageArtifact,
  structuredOptions: StructuredContentOptions = {}
): {
  markdown: string;
  structuredPage: StructuredPageArtifact;
} {
  const { markdown, text, wordCount, estimatedTokens } = createFragmentContent(page.html);
  const sections = extractSectionsFromHtml(page.html, {
    pagePath: page.path,
    pageTitle: page.title
  });
  const chunks = chunkSections(sections, structuredOptions).map((chunk, index) => ({
    ...chunk,
    order: index
  }));

  return {
    markdown,
    structuredPage: {
      docId,
      pagePath: page.path,
      pageTitle: page.title,
      sourceUrl: page.url,
      structureVersion: 'v1',
      generatedAt: new Date().toISOString(),
      markdown,
      text,
      wordCount,
      estimatedTokens,
      sectionCount: sections.length,
      chunkCount: chunks.length,
      sections,
      chunks
    }
  };
}

/**
 * @description 将单页 HTML/Markdown/sections 三份页面产物落盘。
 * @param writer 产物写入器。
 * @param docId 文档唯一标识。
 * @param page 已转换页面。
 * @param structuredOptions section/chunk 切分配置。
 * @returns 已写入的文件路径列表与结构化产物。
 */
export async function writePageOutputArtifacts(
  writer: ArtifactWriter,
  docId: string,
  page: PageArtifact,
  structuredOptions: StructuredContentOptions = {}
): Promise<{
  outputPaths: string[];
  markdown: string;
  structuredPage: StructuredPageArtifact;
}> {
  const { markdown, structuredPage } = createPageOutputArtifacts(
    docId,
    page,
    structuredOptions
  );

  return {
    outputPaths: [
      await writer.writePage(docId, page),
      await writer.writeMarkdownPage(docId, page.path, markdown),
      await writer.writeStructuredPage(docId, structuredPage)
    ],
    markdown,
    structuredPage
  };
}
