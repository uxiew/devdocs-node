import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { FetchStats, Fetcher } from '../domain/contracts.js';
import type { CacheEntry, CacheStore } from './cache-store.js';
import { abortable, isCancellation } from './abort.js';

/** 缓存与重试配置；取消/截止时间错误始终终止，不由 shouldRetry 覆盖。 */
export interface ResilientFetcherOptions {
  retries?: number;
  retryDelayMs?: number;
  cacheStore?: CacheStore;
  cacheMaxAgeMs?: number;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

function isFresh(entry: CacheEntry, maxAgeMs: number | undefined): boolean {
  if (typeof entry.body !== 'string' || !Number.isFinite(entry.createdAt)) return false;
  const age = Date.now() - entry.createdAt;
  return age >= 0 && (maxAgeMs === undefined || age <= maxAgeMs);
}
function requestMethod(init?: RequestInit): string { return init?.method?.toUpperCase() ?? 'GET'; }
function isReadOnly(method: string): boolean { return method === 'GET' || method === 'HEAD'; }

/** 为 Fetcher 叠加只读请求缓存与可取消重试，不缓存或隐式重放修改型请求。 */
export class ResilientFetcher implements Fetcher {
  private readonly options: ResilientFetcherOptions & { retries: number; retryDelayMs: number };
  private readonly stats: FetchStats = { requestCount: 0, networkRequestCount: 0, cacheHitCount: 0, retryCount: 0, failureCount: 0 };

  constructor(private readonly delegate: Fetcher, options: ResilientFetcherOptions = {}) {
    this.options = { ...options, retries: options.retries ?? 2, retryDelayMs: options.retryDelayMs ?? 100 };
    if (!Number.isSafeInteger(this.options.retries) || this.options.retries < 0 ||
        !Number.isFinite(this.options.retryDelayMs) || this.options.retryDelayMs < 0 || this.options.retryDelayMs > 2_147_483_647) {
      throw new Error('Invalid retry count or delay');
    }
  }

  private getCacheKey(url: string, init?: RequestInit): string | null {
    const method = requestMethod(init);
    if (!isReadOnly(method) || init?.body != null) return null;
    // 其他 RequestInit 交给底层处理，不能用缓存绕过 redirect/integrity/cache 等请求约束。
    const supported = new Set(['method', 'headers', 'signal']);
    if (Object.entries(init ?? {}).some(([key, value]) => value !== undefined && !(key === 'body' && value === null) && !supported.has(key))) return null;
    const headers = new Headers(init?.headers);
    if (['authorization', 'cookie', 'proxy-authorization'].some(name => headers.has(name))) return null;
    const identity = JSON.stringify([method, url, [...headers].sort(([a], [b]) => a.localeCompare(b))]);
    // 旧 GET:url 键可能存过 POST 响应，不能迁移成可信 GET 缓存。键也不保留明文 Header。
    return `v2:${createHash('sha256').update(identity).digest('hex')}`;
  }

  async fetchText(url: string, init?: RequestInit): Promise<string> {
    this.stats.requestCount++;
    const signal = init?.signal;
    try {
      signal?.throwIfAborted();
      // 缓存键和实际请求必须使用同一份参数快照，不能在 await 后重新读取调用方对象。
      const request = init ? { ...init, ...(init.headers !== undefined ? { headers: new Headers(init.headers) } : {}) } : undefined;
      const cacheKey = this.getCacheKey(url, request);
      if (cacheKey && this.options.cacheStore) {
        const cached = await abortable(this.options.cacheStore.get(cacheKey), signal);
        if (cached && isFresh(cached, this.options.cacheMaxAgeMs)) {
          signal?.throwIfAborted();
          this.stats.cacheHitCount++;
          return cached.body;
        }
      }

      for (let attempt = 0; ; attempt++) {
        signal?.throwIfAborted();
        if (attempt > 0) this.stats.retryCount++;
        let body: string;
        try {
          this.stats.networkRequestCount++;
          body = await abortable(this.delegate.fetchText(url, request), signal);
        } catch (error) {
          signal?.throwIfAborted();
          const remaining = this.options.retries - attempt;
          if (remaining <= 0 || isCancellation(error)) throw error;
          const retry = this.options.shouldRetry ? this.options.shouldRetry(error, remaining) : isReadOnly(requestMethod(request));
          if (!retry) throw error;
          // 退避计时器也响应取消；计数只在真正开始下一次请求时增加。
          await delay(Math.min(2_147_483_647, this.options.retryDelayMs * (attempt + 1)), undefined, { signal: signal ?? undefined });
          continue;
        }

        signal?.throwIfAborted();
        if (cacheKey && this.options.cacheStore) {
          // 缓存故障不属于网络失败，不能因此重新发送请求。
          await abortable(this.options.cacheStore.set(cacheKey, { body, createdAt: Date.now() }), signal);
        }
        signal?.throwIfAborted();
        return body;
      }
    } catch (error) {
      this.stats.failureCount++;
      signal?.throwIfAborted();
      throw error;
    }
  }

  async fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    return JSON.parse(await this.fetchText(url, init)) as T;
  }

  getStats(): FetchStats { return { ...this.stats }; }
}
