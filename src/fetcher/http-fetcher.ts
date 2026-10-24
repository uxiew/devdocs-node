import type { Fetcher } from '../domain/contracts.js';
import { abortable, requestScope } from './abort.js';
import { canUseProcessTransport, fetchWithCurl, fetchWithPython } from './process-transport.js';

const DEFAULT_FETCH_TIMEOUT_MS = 45_000;
function isPhpManualHost(url: string): boolean {
  try { return ['www.php.net', 'php.net'].includes(new URL(url).hostname); }
  catch { return false; }
}
function isConnectionResetError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = error.cause as { code?: unknown; message?: unknown } | undefined;
  return cause?.code === 'ECONNRESET' || String(cause?.message ?? '').includes('ECONNRESET') || error.message.includes('ECONNRESET');
}
function preferPython(url: string, init: RequestInit): boolean {
  if (init.signal) return false;
  try {
    const host = new URL(url).hostname;
    return host === 'raw.githubusercontent.com' || host.endsWith('.github.io');
  } catch { return false; }
}

/** 包含正文读取；取消底层 reader，不能只停止等待而留下无限读取的流。 */
async function readBody(response: Response, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  try {
    while (true) {
      const chunk = await abortable(reader.read(), signal);
      if (chunk.done) break;
      chunks.push(decoder.decode(chunk.value, { stream: true }));
    }
    chunks.push(decoder.decode());
    signal.throwIfAborted();
    return chunks.join('');
  } catch (error) {
    // 自定义流的 cancel 也可能不结束，不能让它阻塞截止时间。
    void reader.cancel(error).catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
}

/** HTTP 文本抓取；原构造参数和 fetchText/fetchJson 签名保持不变。 */
export class HttpFetcher implements Fetcher {
  constructor(
    private readonly userAgent = 'devdocs-node/0.1.0',
    private readonly timeoutMs = DEFAULT_FETCH_TIMEOUT_MS
  ) {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 0 || timeoutMs > 2_147_483_647) {
      throw new Error('timeoutMs must be between 0 and 2147483647');
    }
  }

  /** 单次调用的截止时间覆盖响应头、正文和备用传输；0 关闭内部截止时间。 */
  async fetchText(url: string, init: RequestInit = {}): Promise<string> {
    init.signal?.throwIfAborted();
    const scope = requestScope(init.signal, this.timeoutMs);
    const signal = scope.signal;
    try {
      const headers = new Headers(init.headers);
      headers.set('user-agent', this.userAgent);
      const canFallback = canUseProcessTransport(url, init, headers);
      if (canFallback && preferPython(url, init)) return await fetchWithPython(url, headers, signal, scope.remainingMs());

      let response: Response;
      try {
        signal.throwIfAborted();
        response = await abortable(fetch(url, { ...init, headers, signal }), signal, late => {
          void late.body?.cancel(signal.reason).catch(() => {});
        });
      } catch (error) {
        signal.throwIfAborted();
        if (canFallback && isPhpManualHost(url)) {
          try { return await fetchWithCurl(url, headers, signal, scope.remainingMs()); }
          catch { signal.throwIfAborted(); }
        }
        if (canFallback && isConnectionResetError(error)) {
          try { return await fetchWithPython(url, headers, signal, scope.remainingMs()); }
          catch { signal.throwIfAborted(); }
        }
        throw error;
      }

      const body = await readBody(response, signal);
      if (response.ok) return body;
      if (canFallback && response.status === 503 && response.headers.get('server')?.toLowerCase() === 'myracloud' && body.includes('<title>Security Check</title>')) {
        return await fetchWithCurl(url, headers, signal, scope.remainingMs());
      }
      throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    } catch (error) {
      scope.remainingMs();
      throw error;
    } finally { scope.dispose(); }
  }

  async fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
    return JSON.parse(await this.fetchText(url, init)) as T;
  }
}
