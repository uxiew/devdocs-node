import type { RuleBasedDocEntryContext } from './rule-based-doc.js';
import { createMdnReferenceDefinition, sanitizeMdnText } from './mdn.js';

const MDN_JAVASCRIPT_BASE_URL = 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/';

const GLOBAL_OBJECT_TYPES = [
  'Array',
  'ArrayBuffer',
  'Atomics',
  'Boolean',
  'DataView',
  'Date',
  'Function',
  'Generator',
  'Intl',
  'JSON',
  'Map',
  'Math',
  'Number',
  'Object',
  'PluralRules',
  'Promise',
  'Reflect',
  'RegExp',
  'Set',
  'SharedArrayBuffer',
  'SIMD',
  'String',
  'Symbol',
  'TypedArray',
  'WeakMap',
  'WeakSet'
];

const INTL_OBJECTS = ['Collator', 'DateTimeFormat', 'NumberFormat'];

const SKIP_PATHS = [
  'Methods_Index',
  'Properties_Index',
  'Operators/Legacy_generator_function',
  'Statements/Legacy_generator_function',
  'Global_Objects',
  'Operators',
  'Statements'
];

const SKIP_PATTERNS = [
  /additional_examples/iu,
  /noSuchMethod/iu,
  /Deprecated_and_obsolete_features/u
];

const LEGACY_PREFIXES = [
  'https://developer.mozilla.org/en-US/docs/JavaScript/Reference',
  'https://developer.mozilla.org/en/JavaScript/Reference',
  'https://developer.mozilla.org/En/Core_JavaScript_1.5_Reference',
  'https://developer.mozilla.org/en/Core_JavaScript_1.5_Reference'
];

const REPLACE_PATHS: Record<string, string> = {
  template_strings: 'Template_literals',
  'Functions_and_function_scope/Strict_mode': 'Strict_mode'
};

/**
 * @description 执行 MDN JavaScript 特有 URL 修正。
 * @param url 原始 URL。
 * @returns 修正后的 URL。
 */
function rewriteMdnJavascriptUrl(url: string): string {
  return url
    .replace('/Operators/Special/', '/Operators/')
    .replace('Destructing_assignment', 'Destructuring_assignment')
    .replace('/Functions_and_function_scope', '/Functions')
    .replace('Array.prototype.values()', 'values');
}

/**
 * @description 根据 slug 推导 MDN JavaScript 条目名称。
 * @param context 规则化条目上下文。
 * @returns 条目名称。
 */
function getMdnJavascriptName(context: RuleBasedDocEntryContext): string {
  const { pagePath: slug, title, html } = context;

  if (!slug.startsWith('Global_Objects/')) {
    return sanitizeMdnText(title)
      .replace('Classes.', '')
      .replace('Functions.', '')
      .replace('Functions and function scope.', '')
      .replace('Operators.', '')
      .replace('Statements.', '')
      .replace('Errors.', 'Errors: ')
      .replace('Strict mode.', 'Strict mode: ')
      .trim();
  }

  const [rawName, rawMethod, ...restParts] = slug.replace('Global_Objects/', '').split('/');
  let name = rawName;
  const rest = restParts.join('.');

  if (INTL_OBJECTS.includes(name)) {
    name = `Intl.${name}`;
  }

  if (html.includes(`SIMD.${name}`)) {
    name = `SIMD.${name}`;
  }

  if (!rawMethod) {
    return name;
  }

  const normalizedMethod =
    rawMethod === rawMethod.toUpperCase() || rawMethod === 'NaN'
      ? rawMethod
      : `${rawMethod[0]?.toLowerCase() ?? ''}${rawMethod.slice(1)}`;
  const tail = [normalizedMethod, rest].filter(Boolean).join('.');

  return tail ? `${name}.${tail}` : name;
}

/**
 * @description 根据 slug 推导 MDN JavaScript 条目类型。
 * @param context 规则化条目上下文。
 * @returns 条目类型。
 */
function getMdnJavascriptType(context: RuleBasedDocEntryContext): string {
  const slug = context.pagePath;

  if (slug.startsWith('Statements')) {
    return 'Statements';
  }

  if (slug.startsWith('Operators')) {
    return 'Operators';
  }

  if (slug.startsWith('Classes')) {
    return 'Classes';
  }

  if (slug.startsWith('Errors')) {
    return 'Errors';
  }

  if (
    slug.startsWith('Functions') ||
    slug.startsWith('GeneratorFunction') ||
    slug.startsWith('AsyncFunction')
  ) {
    return 'Functions';
  }

  if (slug.startsWith('Global_Objects')) {
    const [objectName, methodName] = slug.replace('Global_Objects/', '').split('/');

    if (objectName.endsWith('Error')) {
      return 'Error';
    }

    if (INTL_OBJECTS.includes(objectName)) {
      return 'Intl';
    }

    if (objectName.startsWith('SIMD')) {
      return 'SIMD';
    }

    if (methodName || GLOBAL_OBJECT_TYPES.includes(objectName)) {
      return objectName;
    }

    return 'Global Objects';
  }

  return 'Miscellaneous';
}

/**
 * @description MDN JavaScript Reference 文档定义。
 */
export const mdnJavascriptDefinition = createMdnReferenceDefinition({
  id: 'mdn-javascript',
  name: 'MDN JavaScript Reference',
  baseUrl: MDN_JAVASCRIPT_BASE_URL,
  contentPath: 'files/en-us/web/javascript/reference',
  currentVersion: '2026-05-08',
  runExpectations: {
    minPageCount: 800,
    minEntryCount: 800,
    requiredPaths: ['index', 'Global_Objects/Array', 'Global_Objects/Array/of', 'Template_literals'],
    requiredTypes: ['Array', 'Statements', 'Operators']
  },
  legacyPrefixes: LEGACY_PREFIXES,
  rewriteUrl: rewriteMdnJavascriptUrl,
  pathReplacements: REPLACE_PATHS,
  skipPaths: SKIP_PATHS,
  skipPatterns: SKIP_PATTERNS,
  resolveName: getMdnJavascriptName,
  resolveType: getMdnJavascriptType
});
