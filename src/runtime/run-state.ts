import type { DocDefinition, DocRunState, RawPageContext } from '../domain/contracts.js';

// 兼容直接调用旧 hook 的代码；正常 runner/debug 都显式传入新的 runState，不使用此兜底。
const legacyScopes = new WeakMap<DocDefinition, DocRunState>();

/** 同次运行共享数据，不把缓存写回 registry 的文档定义。 */
export function getRunMap<K, V>(context: Pick<RawPageContext, 'doc' | 'runState'>, key: symbol): Map<K, V> {
  let state = context.runState ?? legacyScopes.get(context.doc);
  if (!state) {
    state = new Map();
    legacyScopes.set(context.doc, state);
  }
  if (!state.has(key)) state.set(key, new Map<K, V>());
  return state.get(key) as Map<K, V>;
}
