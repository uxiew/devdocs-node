/** 不要求底层 Promise 实现取消，但必须处理其迟到结果，避免未处理的 rejection。 */
export function abortable<T>(operation: Promise<T>, signal?: AbortSignal | null, discard?: (value: T) => void): Promise<T> {
  if (!signal) return operation;
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', abort);
    const abort = () => { cleanup(); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    operation.then(value => {
      cleanup();
      if (signal.aborted) {
        try { discard?.(value); } catch { /* 清理失败也不能覆盖取消原因。 */ }
        reject(signal.reason);
      } else resolve(value);
    }, error => {
      cleanup();
      reject(signal.aborted ? signal.reason : error);
    });
    if (signal.aborted) abort();
  });
}

/** 配置截止时间与调用方取消并存，结束后移除监听器和定时器。 */
export function requestScope(caller: AbortSignal | null | undefined, timeoutMs: number): { signal: AbortSignal; remainingMs(): number; dispose(): void } {
  const controller = new AbortController();
  const started = performance.now();
  const expire = () => controller.abort(new DOMException(`Request timed out after ${timeoutMs}ms`, 'TimeoutError'));
  const cancel = () => controller.abort(caller?.reason);
  if (caller?.aborted) cancel();
  else caller?.addEventListener('abort', cancel, { once: true });
  const timer = timeoutMs > 0
    ? setTimeout(expire, timeoutMs)
    : undefined;
  return {
    signal: controller.signal,
    remainingMs() {
      if (timeoutMs > 0 && performance.now() - started >= timeoutMs && !controller.signal.aborted) expire();
      controller.signal.throwIfAborted();
      return timeoutMs > 0 ? Math.max(1, Math.ceil(timeoutMs - (performance.now() - started))) : 0;
    },
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      caller?.removeEventListener('abort', cancel);
    }
  };
}

export function isCancellation(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
