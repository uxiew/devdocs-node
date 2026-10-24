import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileAsync = promisify(execFile);
const MAX_BUFFER = 20 * 1024 * 1024;
const NATIVE_ONLY_HEADERS = ['authorization', 'cookie', 'proxy-authorization', 'host', 'connection', 'upgrade', 'transfer-encoding', 'content-length', 'accept-encoding'];

/** 备用传输只接收能保持语义的普通 GET，其余 RequestInit 留给 native fetch。 */
export function canUseProcessTransport(url: string, init: RequestInit, headers: Headers): boolean {
  if ((init.method?.toUpperCase() ?? 'GET') !== 'GET' || init.body != null ||
      (init.redirect !== undefined && init.redirect !== 'follow') || NATIVE_ONLY_HEADERS.some(name => headers.has(name))) return false;
  // urllib/curl 的重定向、认证和连接头规则与 fetch 不完全相同，不能替换这些请求。
  const supported = new Set(['method', 'headers', 'signal', 'redirect']);
  if (Object.entries(init).some(([key, value]) => value !== undefined && !(key === 'body' && value === null) && !supported.has(key))) return false;
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch { return false; }
}

async function runProcess(file: string, args: string[], input: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const running = execFileAsync(file, args, { encoding: 'utf8', maxBuffer: MAX_BUFFER, signal, killSignal: 'SIGKILL' });
  // Header 经 stdin 传入，不放进可见的子进程参数；输入失败不能降级为缺失 Header 的请求。
  const written = new Promise<void>((resolve, reject) => {
    const stdin = running.child.stdin;
    if (!stdin) { reject(new Error('Transport stdin unavailable')); return; }
    stdin.once('error', reject);
    stdin.end(input, resolve);
  });
  try {
    const [result] = await Promise.all([running, written]);
    signal.throwIfAborted();
    return result.stdout;
  } catch (error) {
    running.child.kill('SIGKILL');
    signal.throwIfAborted();
    if (error instanceof Error && 'code' in error && (error.code === 28 || error.code === 124)) {
      throw new DOMException('Transport timed out', 'TimeoutError');
    }
    throw error;
  }
}

export function fetchWithCurl(url: string, headers: Headers, signal: AbortSignal, timeoutMs: number): Promise<string> {
  const config = [...headers].map(([name, value]) => `header = ${JSON.stringify(value === '' ? `${name};` : `${name}: ${value}`)}`).join('\n');
  // 截止时间由共享 signal 控制，不在备用传输中重新计时或嵌套重试。
  const deadline = timeoutMs > 0 ? ['--max-time', String(timeoutMs / 1000)] : [];
  return runProcess('curl', ['-fsSL', '--compressed', '--max-redirs', '20', ...deadline, '--config', '-', '--', url], config + '\n', signal);
}

export function fetchWithPython(url: string, headers: Headers, signal: AbortSignal, timeoutMs: number): Promise<string> {
  // 子进程自身也保留剩余预算，避免只依赖父进程定时器而留下无界等待。
  const script = [
    'import json, os, sys, threading, urllib.request',
    'timeout = float(sys.argv[2])',
    'if timeout > 0:',
    '    watchdog = threading.Timer(timeout, lambda: os._exit(124))',
    '    watchdog.daemon = True',
    '    watchdog.start()',
    'headers = dict(json.load(sys.stdin))',
    'request = urllib.request.Request(sys.argv[1], headers=headers)',
    'with urllib.request.urlopen(request) as response:',
    '    while True:',
    '        chunk = response.read(65536)',
    '        if not chunk: break',
    '        sys.stdout.buffer.write(chunk)'
  ].join('\n');
  return runProcess('python3', ['-c', script, url, String(timeoutMs / 1000)], JSON.stringify([...headers]), signal);
}
