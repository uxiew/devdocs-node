import type { Fetcher } from '../domain/contracts.js';

/**
 * @description 基于原生 fetch 的 HTTP 获取器。
 */
export class HttpFetcher implements Fetcher {
  private readonly userAgent: string;

  /**
   * @description 创建新的 HTTP 获取器。
   * @param userAgent 请求头里使用的 User-Agent。
   */
  constructor(userAgent = 'devdocs-node/0.1.0') {
    this.userAgent = userAgent;
  }

  /**
   * @description 拉取文本内容。
   * @param url 目标地址。
   * @param init 附加请求选项。
   * @returns 文本响应体。
   */
  async fetchText(url: string, init: RequestInit = {}): Promise<string> {
    const headers = new Headers(init.headers);
    headers.set('user-agent', this.userAgent);

    const response = await fetch(url, {
      ...init,
      headers
    });

    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    }

    return response.text();
  }

  /**
   * @description 拉取 JSON 内容。
   * @param url 目标地址。
   * @param init 附加请求选项。
   * @returns 解析后的 JSON 对象。
   */
  async fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
    const content = await this.fetchText(url, init);
    return JSON.parse(content) as T;
  }
}
