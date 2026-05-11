import type { DocDefinition, Fetcher, SearchEntry } from '../domain/contracts.js';
import {
  canonicalizeRdocUrl,
  cleanRdocContainer,
  collectRdocMethodEntries,
  discoverRdocRootLinks,
  getRdocPagePath,
  resolveRdocTitle,
  resolveRdocType,
  sanitizeRdocText,
  shouldVisitRdocUrl,
  type RdocUrlOptions
} from './shared/rdoc.js';
import { createRuleBasedDocDefinition, type RuleBasedDocEntryContext, type RuleBasedDocPageContext } from './rule-based-doc.js';

const RUBY_BASE_URL = 'https://docs.ruby-lang.org/en/4.0/';
const RUBY_ROOT_PATH = 'index';
const RUBY_ROOT_TITLE = 'Ruby Programming Language';
const RUBY_RELEASE = '4.0.3';

const RUBY_SKIP_PATHS = new Set([
  'contributing_rdoc.html',
  'contributors_rdoc.html',
  'dtrace_probes_rdoc.html',
  'maintainers_rdoc.html',
  'regexp_rdoc.html',
  'standard_library_rdoc.html',
  'syntax_rdoc.html',
  'extension_rdoc.html',
  'extension_ja_rdoc.html',
  'English.html',
  'Fcntl.html',
  'Kconv.html',
  'NKF.html',
  'OLEProperty.html',
  'OptParse.html',
  'UnicodeNormalize.html'
]);

const RUBY_SKIP_PATTERNS = [
  /history/iu,
  /rakefile/iu,
  /changelog/iu,
  /readme/iu,
  /news/iu,
  /license/iu,
  /^lib\//u,
  /^DEBUGGER__/u,
  /^Exception2MessageMapper/u,
  /^JSON\/Ext/u,
  /^Gem/u,
  /^HTTP/iu,
  /^IRB/u,
  /^MakeMakefile/iu,
  /^NQXML/u,
  /^Pride/u,
  /^Profiler__/u,
  /^Psych\//u,
  /^Racc/u,
  /^Rake/u,
  /^RbConfig/u,
  /^RDoc/u,
  /^REXML/u,
  /^RSS/u,
  /^Shell\//u,
  /^Test/u,
  /^WEBrick/u,
  /win32/iu,
  /^XML/u,
  /^XMP/u
];

const RUBY_ATTRIBUTION = [
  'Ruby Core &copy; 1993&ndash;2025 Yukihiro Matsumoto<br>',
  'Licensed under the Ruby License.<br>',
  'Ruby Standard Library &copy; contributors<br>',
  'Licensed under their own licenses.'
].join('\n');

const RUBY_TYPE_REPLACEMENTS = new Map([
  ['ACL', 'DRb'],
  ['Addrinfo', 'Socket'],
  ['BigMath', 'BigDecimal'],
  ['CMath', 'Math'],
  ['ConditionVariable', 'Mutex'],
  ['DEBUGGER__', 'Debug'],
  ['Errno', 'Errors'],
  ['FileTest', 'File'],
  ['Jacobian', 'BigDecimal'],
  ['LUSolve', 'BigDecimal'],
  ['Newton', 'BigDecimal'],
  ['PP', 'PrettyPrint'],
  ['Profiler__', 'Profiler'],
  ['Psych', 'YAML'],
  ['Rinda', 'DRb'],
  ['SimpleDelegator', 'Delegator'],
  ['SingleForwardable', 'Forwardable'],
  ['SortedSet', 'Set'],
  ['TCPServer', 'Socket'],
  ['TempIO', 'Tempfile'],
  ['ThWait', 'Thread'],
  ['UNIXServer', 'Socket']
]);

const RUBY_TYPE_STARTS_WITH = new Map([
  ['Monitor', 'Monitor'],
  ['Mutex', 'Mutex'],
  ['Shell', 'Shell'],
  ['Sync', 'Sync'],
  ['Thread', 'Thread']
]);

const RUBY_TYPE_ENDS_WITH = new Map([
  ['Queue', 'Queue'],
  ['Socket', 'Socket']
]);

const rubyRdocOptions: RdocUrlOptions = {
  baseUrl: RUBY_BASE_URL,
  rootPath: RUBY_ROOT_PATH,
  skipPaths: RUBY_SKIP_PATHS,
  skipPatterns: RUBY_SKIP_PATTERNS
};

/**
 * @description 判断 Ruby RDoc 页面是否为原版 guide 类型。
 * @param pagePath 页面路径。
 * @returns 是否为 guide。
 */
function isRubyGuide(pagePath: string): boolean {
  return /[^/]+_rdoc$/u.test(pagePath);
}

/**
 * @description 清洗 Ruby RDoc 主体。
 * @param context 页面上下文。
 * @returns 清洗后的主体。
 */
function cleanRubyContainer(context: RuleBasedDocPageContext) {
  return cleanRdocContainer(context, rubyRdocOptions);
}

/**
 * @description 解析 Ruby 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
function resolveRubyTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === RUBY_ROOT_PATH) {
    return RUBY_ROOT_TITLE;
  }

  if (context.pagePath === 'globals_rdoc') {
    return 'Globals';
  }

  return resolveRdocTitle(context);
}

/**
 * @description 解析 Ruby 搜索条目类型。
 * @param context 条目上下文。
 * @returns 搜索类型。
 */
function resolveRubyType(context: RuleBasedDocEntryContext): string {
  if (isRubyGuide(context.pagePath)) {
    return 'Language';
  }

  const netMatch = context.title.match(/^(Net::(?:FTP|HTTP|IMAP|SMTP))/u);
  if (netMatch?.[1]) {
    return netMatch[1];
  }

  const type = resolveRdocType(context.title, context.container);

  for (const [prefix, replacement] of RUBY_TYPE_STARTS_WITH) {
    if (type.startsWith(prefix)) {
      return replacement;
    }
  }

  for (const [suffix, replacement] of RUBY_TYPE_ENDS_WITH) {
    if (type.endsWith(suffix)) {
      return replacement;
    }
  }

  return RUBY_TYPE_REPLACEMENTS.get(type) ?? type;
}

/**
 * @description 判断 Ruby 页面是否应包含默认搜索条目。
 * @param context 条目上下文。
 * @returns 搜索条目或 null。
 */
function resolveRubyRootEntry(context: RuleBasedDocEntryContext): SearchEntry | null {
  if (
    isRubyGuide(context.pagePath) ||
    context.container.find('> .description p, .documentation-section').filter((_index, element) =>
      sanitizeRdocText(context.$(element).text()).length > 0
    ).length > 0 ||
    context.pagePath === RUBY_ROOT_PATH
  ) {
    return {
      name: context.title,
      path: context.pagePath,
      type: resolveRubyType(context),
      description: context.description
    };
  }

  return null;
}

/**
 * @description 收集 Ruby guide 与方法额外搜索条目。
 * @param context 条目上下文。
 * @returns 搜索条目。
 */
function collectRubyEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const type = resolveRubyType(context);

  if (context.pagePath === 'syntax/control_expressions_rdoc' || context.pagePath === 'syntax/miscellaneous_rdoc') {
    const names = new Set<string>();
    const entries: SearchEntry[] = [];

    context.container.find('h2 > code').each((_index, element) => {
      const name = sanitizeRdocText(context.$(element).text());
      const id = context.$(element).parent().attr('id') ?? name;

      if (!name || names.has(name)) {
        return;
      }

      names.add(name);
      entries.push({ name, path: `${context.pagePath}#${id}`, type: 'Syntax' });
    });

    return entries;
  }

  if (context.pagePath === 'globals_rdoc') {
    const entries: SearchEntry[] = [];

    context.container.find('dt').each((_index, element) => {
      const node = context.$(element);
      const name = sanitizeRdocText(node.text());

      if (!name) {
        return;
      }

      node.attr('id', name);
      entries.push({ name, path: `${context.pagePath}#${name}`, type: 'Globals' });
    });

    return entries;
  }

  return isRubyGuide(context.pagePath)
    ? []
    : collectRdocMethodEntries(context).map((entry) => ({ ...entry, type }));
}

/**
 * @description 解析 Ruby 最新 release tag。
 * @param fetcher 远程获取器。
 * @returns 最新 Ruby release。
 */
async function resolveRubyVersion(fetcher: Fetcher): Promise<string | undefined> {
  const tags = await fetcher.fetchJson<Array<{ name?: string }>>('https://api.github.com/repos/ruby/ruby/tags');

  return tags
    .map((tag) => tag.name?.replace(/^v/u, '').replace(/_/gu, '.'))
    .find((version): version is string => version !== undefined && /^\d+(?:\.\d+){2}$/u.test(version));
}

export const rubyDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'ruby',
  name: 'Ruby',
  slug: 'ruby',
  type: 'rdoc',
  baseUrl: RUBY_BASE_URL,
  startUrls: [`${RUBY_BASE_URL}${RUBY_ROOT_PATH}.html`],
  currentVersion: '4.0',
  release: RUBY_RELEASE,
  attribution: RUBY_ATTRIBUTION,
  links: {
    home: 'https://www.ruby-lang.org/',
    code: 'https://github.com/ruby/ruby'
  },
  runExpectations: {
    minPageCount: 850,
    minEntryCount: 10000,
    requiredPaths: ['Array', 'Hash', 'syntax/control_expressions_rdoc'],
    requiredTypes: ['Array', 'Hash', 'Language'],
    requiredAttributionIncludes: ['Ruby Core']
  },
  canonicalizeUrl: (url) => canonicalizeRdocUrl(url, rubyRdocOptions),
  shouldVisit: (url) => shouldVisitRdocUrl(url, rubyRdocOptions),
  discoverLinks: (context) => discoverRdocRootLinks(context, rubyRdocOptions),
  resolveVersion: resolveRubyVersion,
  transform: {
    container: 'main',
    pathResolver: (_doc, url) => getRdocPagePath(url, rubyRdocOptions),
    cleanHtml: cleanRubyContainer,
    titleResolver: resolveRubyTitle,
    entryType: resolveRubyType,
    rootEntryResolver: resolveRubyRootEntry,
    collectEntries: collectRubyEntries
  }
});
