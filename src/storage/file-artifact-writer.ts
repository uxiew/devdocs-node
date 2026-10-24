import path from 'node:path';
import { beginFileSnapshot } from './snapshots/session.js';
import { validateRelativePath, writeContainedText } from './safe-path.js';
import type {
  ArtifactWriter,
  ArtifactWriteSession,
  ManifestArtifact,
  MetaArtifact,
  PageArtifact,
  StructuredPageArtifact,
  SearchEntry
} from '../domain/contracts.js';

/**
 * @description 基于本地文件系统的产物写入器。
 */
export class FileArtifactWriter implements ArtifactWriter {
  private readonly rootDir: string;
  private buildId?: string;

  /**
   * @description 创建文件写入器。
   * @param rootDir 所有文档产物的根目录。
   */
  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  /** runDoc 自动使用独立候选目录；直接 write* 调用保持原有行为。 */
  async beginRun(docId: string): Promise<ArtifactWriteSession | undefined> {
    // 旧子类可能覆盖 write* 并持有私有状态，不能用一个基类候选 writer 静默绕过它。
    if (this.constructor !== FileArtifactWriter) return undefined;
    return beginFileSnapshot(this.rootDir, docId, (candidateRoot, buildId) => {
      const writer = new FileArtifactWriter(candidateRoot);
      writer.buildId = buildId;
      return writer;
    });
  }

  private async write(docId: string, relative: string, content: string): Promise<string> {
    validateRelativePath(docId, false);
    await writeContainedText(this.rootDir, `${docId}/${relative}`, content);
    return path.join(this.rootDir, docId, relative);
  }

  /**
   * @description 写入单个页面产物。
   * @param docId 文档唯一标识。
   * @param page 页面产物。
   * @returns 实际输出文件路径。
   */
  async writePage(docId: string, page: PageArtifact): Promise<string> {
    validateRelativePath(page.path);
    return this.write(docId, `pages/${page.path}.html`, page.html);
  }

  /**
   * @description 写入整页 Markdown 产物。
   * @param docId 文档唯一标识。
   * @param pagePath 页面路径。
   * @param markdown Markdown 内容。
   * @returns 实际输出文件路径。
   */
  async writeMarkdownPage(
    docId: string,
    pagePath: string,
    markdown: string
  ): Promise<string> {
    validateRelativePath(pagePath);
    return this.write(docId, `pages/${pagePath}.md`, markdown);
  }

  /**
   * @description 写入页面的结构化 section/chunk 产物。
   * @param docId 文档唯一标识。
   * @param structuredPage 结构化页面产物。
   * @returns 实际输出文件路径。
   */
  async writeStructuredPage(
    docId: string,
    structuredPage: StructuredPageArtifact
  ): Promise<string> {
    validateRelativePath(structuredPage.pagePath);
    return this.write(docId, `pages/${structuredPage.pagePath}.sections.json`, JSON.stringify(structuredPage, null, 2));
  }

  /**
   * @description 写入索引文件。
   * @param docId 文档唯一标识。
   * @param entries 索引列表。
   * @returns 实际输出文件路径。
   */
  async writeIndex(docId: string, entries: SearchEntry[]): Promise<string> {
    return this.write(docId, 'index.json', JSON.stringify(entries, null, 2));
  }

  /**
   * @description 写入 manifest 文件。
   * @param docId 文档唯一标识。
   * @param manifest manifest 数据。
   * @returns 实际输出文件路径。
   */
  async writeManifest(docId: string, manifest: ManifestArtifact): Promise<string> {
    return this.write(docId, 'manifest.json', JSON.stringify({ ...manifest, ...(this.buildId ? { buildId: this.buildId } : {}) }, null, 2));
  }

  /**
   * @description 写入对齐原版 DevDocs 的 meta 文件。
   * @param docId 文档唯一标识。
   * @param meta 文档元信息。
   * @returns 实际输出文件路径。
   */
  async writeMeta(docId: string, meta: MetaArtifact): Promise<string> {
    return this.write(docId, 'meta.json', JSON.stringify(meta, null, 2));
  }
}
