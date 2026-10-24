import path from 'node:path';
import { hasFileErrorCode, readContainedText, validateRelativePath } from '../storage/safe-path.js';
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

    const basePath = this.baseUrl.pathname.replace(/\/?$/, '/');
    if (parsed.origin !== this.baseUrl.origin ||
        (parsed.pathname !== basePath.slice(0, -1) && !parsed.pathname.startsWith(basePath))) {
      throw new Error(`URL is outside local baseUrl: ${url}`);
    }

    const relativePath = decodeURIComponent(parsed.pathname.slice(basePath.length));
    const normalizedPath = relativePath.replace(/\/$/, '') || 'index.html';
    validateRelativePath(normalizedPath);
    const candidates = new Set<string>([normalizedPath]);
    if (relativePath.endsWith('/')) {
      candidates.add(`${normalizedPath}/index.html`);
    } else if (!path.extname(normalizedPath)) {
      candidates.add(`${normalizedPath}.html`);
      candidates.add(`${normalizedPath}/index.html`);
    }

    return [...candidates];
  }

  /** 从本地镜像读取页面；只有缺失/目录候选可以继续尝试 index.html。 */
  async fetchText(url: string): Promise<string> {
    for (const candidate of this.getCandidatePaths(url)) {
      try {
        return await readContainedText(this.sourceDir, candidate);
      } catch (error) {
        if (!hasFileErrorCode(error, 'ENOENT') && !hasFileErrorCode(error, 'EISDIR')) throw error;
      }
    }
    throw new Error(`Local file not found for URL: ${url}`);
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
