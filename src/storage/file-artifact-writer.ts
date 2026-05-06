import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  ArtifactWriter,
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

  /**
   * @description 创建文件写入器。
   * @param rootDir 所有文档产物的根目录。
   */
  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  /**
   * @description 返回文档输出目录。
   * @param docId 文档唯一标识。
   * @returns 文档根目录。
   */
  private getDocDir(docId: string): string {
    return path.join(this.rootDir, docId);
  }

  /**
   * @description 确保上级目录存在。
   * @param filePath 文件路径。
   */
  private async ensureParentDir(filePath: string): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
  }

  /**
   * @description 写入单个页面产物。
   * @param docId 文档唯一标识。
   * @param page 页面产物。
   * @returns 实际输出文件路径。
   */
  async writePage(docId: string, page: PageArtifact): Promise<string> {
    const targetPath = path.join(this.getDocDir(docId), 'pages', `${page.path}.html`);
    await this.ensureParentDir(targetPath);
    await writeFile(targetPath, page.html, 'utf8');
    return targetPath;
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
    const targetPath = path.join(this.getDocDir(docId), 'pages', `${pagePath}.md`);
    await this.ensureParentDir(targetPath);
    await writeFile(targetPath, markdown, 'utf8');
    return targetPath;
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
    const targetPath = path.join(
      this.getDocDir(docId),
      'pages',
      `${structuredPage.pagePath}.sections.json`
    );
    await this.ensureParentDir(targetPath);
    await writeFile(targetPath, JSON.stringify(structuredPage, null, 2), 'utf8');
    return targetPath;
  }

  /**
   * @description 写入索引文件。
   * @param docId 文档唯一标识。
   * @param entries 索引列表。
   * @returns 实际输出文件路径。
   */
  async writeIndex(docId: string, entries: SearchEntry[]): Promise<string> {
    const targetPath = path.join(this.getDocDir(docId), 'index.json');
    await this.ensureParentDir(targetPath);
    await writeFile(targetPath, JSON.stringify(entries, null, 2), 'utf8');
    return targetPath;
  }

  /**
   * @description 写入 manifest 文件。
   * @param docId 文档唯一标识。
   * @param manifest manifest 数据。
   * @returns 实际输出文件路径。
   */
  async writeManifest(docId: string, manifest: ManifestArtifact): Promise<string> {
    const targetPath = path.join(this.getDocDir(docId), 'manifest.json');
    await this.ensureParentDir(targetPath);
    await writeFile(targetPath, JSON.stringify(manifest, null, 2), 'utf8');
    return targetPath;
  }

  /**
   * @description 写入对齐原版 DevDocs 的 meta 文件。
   * @param docId 文档唯一标识。
   * @param meta 文档元信息。
   * @returns 实际输出文件路径。
   */
  async writeMeta(docId: string, meta: MetaArtifact): Promise<string> {
    const targetPath = path.join(this.getDocDir(docId), 'meta.json');
    await this.ensureParentDir(targetPath);
    await writeFile(targetPath, JSON.stringify(meta, null, 2), 'utf8');
    return targetPath;
  }
}
