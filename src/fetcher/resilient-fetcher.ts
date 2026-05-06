import type { FetchStats, Fetcher } from '../domain/contracts.js';
import type { CacheStore } from './cache-store.js';

/**
 * @description 具备缓存与重试能力的抓取器配置。
 */
export interface ResilientFetcherOptions {
  retries?: number;
  retryDelayMs?: number;
  cacheStore?: CacheStore;
  cacheMaxAgeMs?: number;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

/**
 * @description 创建空统计对象。
 * @returns 抓取统计。
 */
function createStats(): FetchStats {
  return {
    requestCount: 0,
    networkRequestCount: 0,
    cacheHitCount: 0,
    retryCount: 0,
    failureCount: 0
  };
}

/**
 * @description 判断缓存记录是否过期。
 * @param createdAt 创建时间。
 * @param maxAgeMs 最大缓存时长。
 * @returns 是否仍有效。
 */
function isFresh(createdAt: number, maxAgeMs: number | undefined): boolean {
  if (maxAgeMs === undefined) {
    return true;
  }

  return Date.now() - createdAt <= maxAgeMs;
}

/**
 * @description 默认重试判定。
 * @param _error 捕获到的错误。
 * @param attempt 当前尝试次数。
 * @returns 是否继续重试。
 */
function defaultShouldRetry(_error: unknown, attempt: number): boolean {
  return attempt > 0;
}

/**
 * @description 简单等待。
 * @param ms 等待毫秒数。
 */
async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @description 为任意抓取器叠加缓存和重试能力。
 */
export class ResilientFetcher implements Fetcher {
  private readonly delegate: Fetcher;
  private readonly options: Required<
    Pick<ResilientFetcherOptions, 'retries' | 'retryDelayMs'>
  > &
    Omit<ResilientFetcherOptions, 'retries' | 'retryDelayMs'>;
  private readonly stats = createStats();

  /**
   * @description 创建新的增强抓取器。
   * @param delegate 底层抓取实现。
   * @param options 行为配置。
   */
  constructor(delegate: Fetcher, options: ResilientFetcherOptions = {}) {
    this.delegate = delegate;
    this.options = {
      retries: options.retries ?? 2,
      retryDelayMs: options.retryDelayMs ?? 100,
      cacheStore: options.cacheStore,
      cacheMaxAgeMs: options.cacheMaxAgeMs,
      shouldRetry: options.shouldRetry ?? defaultShouldRetry
    };
  }

  /**
   * @description 构建缓存键。
   * @param url 请求地址。
   * @returns 缓存键。
   */
  private getCacheKey(url: string): string {
    return `GET:${url}`;
  }

  /**
   * @description 拉取文本内容，带缓存和重试。
   * @param url 目标地址。
   * @param init 请求选项。
   * @returns 文本内容。
   */
  async fetchText(url: string, init?: RequestInit): Promise<string> {
    this.stats.requestCount += 1;

    const cacheKey = this.getCacheKey(url);

    if (this.options.cacheStore) {
      const cached = await this.options.cacheStore.get(cacheKey);

      if (cached && isFresh(cached.createdAt, this.options.cacheMaxAgeMs)) {
        this.stats.cacheHitCount += 1;
        return cached.body;
      }
    }

    let lastError: unknown;

    for (let attempt = 0; attempt <= this.options.retries; attempt += 1) {
      try {
        this.stats.networkRequestCount += 1;
        const body = await this.delegate.fetchText(url, init);

        if (this.options.cacheStore) {
          await this.options.cacheStore.set(cacheKey, {
            body,
            createdAt: Date.now()
          });
        }

        return body;
      } catch (error) {
        lastError = error;
        const remainingAttempts = this.options.retries - attempt;
        const shouldRetry = this.options.shouldRetry ?? defaultShouldRetry;

        if (remainingAttempts <= 0 || !shouldRetry(error, remainingAttempts)) {
          this.stats.failureCount += 1;
          throw error;
        }

        this.stats.retryCount += 1;
        await sleep(this.options.retryDelayMs * (attempt + 1));
      }
    }

    this.stats.failureCount += 1;
    throw lastError;
  }

  /**
   * @description 拉取 JSON 内容。
   * @param url 目标地址。
   * @param init 请求选项。
   * @returns JSON 对象。
   */
  async fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    const content = await this.fetchText(url, init);
    return JSON.parse(content) as T;
  }

  /**
   * @description 返回抓取统计。
   * @returns 当前统计快照。
   */
  getStats(): FetchStats {
    return { ...this.stats };
  }
}
