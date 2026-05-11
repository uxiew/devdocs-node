import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Fetcher } from '../domain/contracts.js';

const execFileAsync = promisify(execFile);
const CURL_FALLBACK_MAX_BUFFER = 1024 * 1024 * 20;
const DEFAULT_FETCH_TIMEOUT_MS = 45_000;

/**
 * @description 解析当前请求方法，默认 GET。
 * @param init 请求参数。
 * @returns 标准化后的 HTTP 方法。
 */
function getRequestMethod(init: RequestInit): string {
  return init.method?.toUpperCase() ?? 'GET';
}

/**
 * @description 判断目标是否为 PHP 手册域名。
 * @param url 目标地址。
 * @returns 是否匹配 php.net 手册请求。
 */
function isPhpManualHost(url: string): boolean {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.hostname === 'www.php.net' || parsedUrl.hostname === 'php.net';
  } catch {
    return false;
  }
}

/**
 * @description 判断响应是否为 CDN 安全检查页，原生 fetch 无法继续但 curl 可正常获取内容。
 * @param response HTTP 响应。
 * @param body 响应正文。
 * @param init 请求参数。
 * @returns 是否启用 curl 兜底。
 */
function shouldUseCurlFallback(response: Response, body: string, init: RequestInit): boolean {
  return (
    getRequestMethod(init) === 'GET' &&
    response.status === 503 &&
    response.headers.get('server')?.toLowerCase() === 'myracloud' &&
    body.includes('<title>Security Check</title>')
  );
}

/**
 * @description 判断 fetch 网络错误是否可尝试 curl 兜底。
 * @param url 目标地址。
 * @param init 请求参数。
 * @returns 是否启用 curl 兜底。
 */
function shouldUseCurlErrorFallback(url: string, init: RequestInit): boolean {
  return getRequestMethod(init) === 'GET' && isPhpManualHost(url);
}

/**
 * @description 判断错误是否为连接被对端重置。
 * @param error 原始错误。
 * @returns 是否匹配 ECONNRESET。
 */
function isConnectionResetError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const cause = error.cause as { code?: unknown; message?: unknown } | undefined;
  return (
    cause?.code === 'ECONNRESET' ||
    String(cause?.message ?? '').includes('ECONNRESET') ||
    error.message.includes('ECONNRESET')
  );
}

/**
 * @description 判断 fetch 网络错误是否可尝试 Python urllib 兜底。
 * @param error 原始错误。
 * @param init 请求参数。
 * @returns 是否启用 Python 兜底。
 */
function shouldUsePythonErrorFallback(error: unknown, init: RequestInit): boolean {
  return getRequestMethod(init) === 'GET' && isConnectionResetError(error);
}

/**
 * @description 判断是否直接使用 Python urllib，避开本机 native fetch/curl 的已知传输层不稳定路径。
 * @param url 目标地址。
 * @param init 请求参数。
 * @returns 是否直接启用 Python。
 */
function shouldUsePythonFirst(url: string, init: RequestInit): boolean {
  if (getRequestMethod(init) !== 'GET') {
    return false;
  }

  if (init.signal) {
    return false;
  }

  try {
    const parsedUrl = new URL(url);
    return parsedUrl.hostname === 'raw.githubusercontent.com' || parsedUrl.hostname.endsWith('.github.io');
  } catch {
    return false;
  }
}

/**
 * @description 基于原生 fetch 的 HTTP 获取器。
 */
export class HttpFetcher implements Fetcher {
  private readonly userAgent: string;
  private readonly timeoutMs: number;

  /**
   * @description 创建新的 HTTP 获取器。
   * @param userAgent 请求头里使用的 User-Agent。
   * @param timeoutMs 单次原生 fetch 超时毫秒数。
   */
  constructor(userAgent = 'devdocs-node/0.1.0', timeoutMs = DEFAULT_FETCH_TIMEOUT_MS) {
    this.userAgent = userAgent;
    this.timeoutMs = timeoutMs;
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

    if (shouldUsePythonFirst(url, init)) {
      return this.fetchTextWithPython(url);
    }

    let response: Response;
    const controller = init.signal ? undefined : new AbortController();
    const timeout =
      controller && this.timeoutMs > 0
        ? setTimeout(() => controller.abort(), this.timeoutMs)
        : undefined;

    try {
      response = await fetch(url, {
        ...init,
        headers,
        signal: init.signal ?? controller?.signal
      });
    } catch (error) {
      if (shouldUseCurlErrorFallback(url, init)) {
        try {
          return await this.fetchTextWithCurl(url);
        } catch {
          if (!shouldUsePythonErrorFallback(error, init)) {
            throw error;
          }
        }
      }

      if (shouldUsePythonErrorFallback(error, init)) {
        try {
          return await this.fetchTextWithPython(url);
        } catch {
          throw error;
        }
      }

      throw error;
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }

    if (response.ok) {
      return response.text();
    }

    const body = await response.text();

    if (shouldUseCurlFallback(response, body, init)) {
      return this.fetchTextWithCurl(url);
    }

    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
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

  /**
   * @description 使用系统 curl 作为受限 CDN 的 GET 兜底路径。
   * @param url 目标地址。
   * @returns 文本响应体。
   */
  private async fetchTextWithCurl(url: string): Promise<string> {
    const { stdout } = await execFileAsync(
      'curl',
      ['-fsSL', '--compressed', '--retry', '3', '--retry-delay', '1', '--max-time', '45', '-A', this.userAgent, url],
      {
        encoding: 'utf8',
        maxBuffer: CURL_FALLBACK_MAX_BUFFER
      }
    );

    return stdout;
  }

  /**
   * @description 使用 Python urllib 作为 native fetch 连接重置时的 GET 兜底路径。
   * @param url 目标地址。
   * @returns 文本响应体。
   */
  private async fetchTextWithPython(url: string): Promise<string> {
    const script = [
      'import sys',
      'import urllib.request',
      'url, user_agent = sys.argv[1], sys.argv[2]',
      'request = urllib.request.Request(url, headers={"User-Agent": user_agent})',
      'with urllib.request.urlopen(request, timeout=45) as response:',
      '    sys.stdout.buffer.write(response.read())'
    ].join('\n');
    const { stdout } = await execFileAsync('python3', ['-c', script, url, this.userAgent], {
      encoding: 'utf8',
      maxBuffer: CURL_FALLBACK_MAX_BUFFER
    });

    return stdout;
  }
}
