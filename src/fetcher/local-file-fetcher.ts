import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Fetcher } from '../domain/contracts.js';

/**
 * @description 本地文件抓取器配置。
 */
export interface LocalFileFetcherOptions {
  baseUrl: string;
  sourceDir: string;
}

/**
 * @description 基于本地目录读取内容，但对外仍使用 URL 语义，贴近原版 FileScraper。
 */
export class LocalFileFetcher implements Fetcher {
  private readonly baseUrl: URL;
  private readonly sourceDir: string;

  /**
   * @description 创建新的本地文件抓取器。
   * @param options 本地抓取配置。
   */
  constructor(options: LocalFileFetcherOptions) {
    this.baseUrl = new URL(options.baseUrl);
    this.sourceDir = options.sourceDir;
  }

  /**
   * @description 将文档 URL 转为本地候选文件路径列表。
   * @param url 目标文档 URL。
   * @returns 候选本地文件路径。
   */
  private getCandidatePaths(url: string): string[] {
    const parsed = new URL(url);

    if (!parsed.toString().startsWith(this.baseUrl.toString())) {
      throw new Error(`URL is outside local baseUrl: ${url}`);
    }

    const relativePath = decodeURIComponent(
      parsed.pathname.slice(this.baseUrl.pathname.length)
    ).replace(/^\/+/, '');
    const normalizedPath = relativePath || 'index.html';
    const candidates = new Set<string>();

    candidates.add(path.join(this.sourceDir, normalizedPath));

    if (normalizedPath.endsWith('/')) {
      candidates.add(path.join(this.sourceDir, normalizedPath, 'index.html'));
    } else if (!path.extname(normalizedPath)) {
      candidates.add(path.join(this.sourceDir, `${normalizedPath}.html`));
      candidates.add(path.join(this.sourceDir, normalizedPath, 'index.html'));
    }

    return [...candidates];
  }

  /**
   * @description 解析出第一个存在的本地文件路径。
   * @param url 目标文档 URL。
   * @returns 真实文件路径。
   */
  private async resolveFilePath(url: string): Promise<string> {
    const candidates = this.getCandidatePaths(url);

    for (const candidate of candidates) {
      try {
        const fileStat = await stat(candidate);

        if (fileStat.isFile()) {
          return candidate;
        }
      } catch {
        // continue
      }
    }

    throw new Error(`Local file not found for URL: ${url}`);
  }

  /**
   * @description 从本地文件读取文本内容。
   * @param url 目标地址。
   * @returns 文本内容。
   */
  async fetchText(url: string): Promise<string> {
    const filePath = await this.resolveFilePath(url);
    return readFile(filePath, 'utf8');
  }

  /**
   * @description 从本地文件读取并解析 JSON。
   * @param url 目标地址。
   * @returns JSON 对象。
   */
  async fetchJson<T>(url: string): Promise<T> {
    const content = await this.fetchText(url);
    return JSON.parse(content) as T;
  }
}
