import { load } from 'cheerio';
import type { DocDefinition, Fetcher, LinkDiscoveryContext, SearchEntry } from '../domain/contracts.js';
import { rewriteInternalLinks } from './shared/link-helpers.js';
import {
  createRuleBasedDocDefinition,
  type RuleBasedDocEntryContext,
  type RuleBasedDocPageContext
} from './rule-based-doc.js';

const PHP_BASE_URL = 'https://www.php.net/manual/en/';
const PHP_RELEASE = '8.5';
const PHP_ROOT_PATH = 'index';
const PHP_INITIAL_PATHS = [
  'funcref',
  'langref',
  'refs.database',
  'set.mysqlinfo',
  'language.control-structures',
  'reference.pcre.pattern.syntax',
  'reserved.exceptions',
  'reserved.interfaces',
  'reserved.variables'
];
const PHP_BOOKS = `apache apc apcu array bc blenc bzip2 calendar csprng componere classobj ctype curl
datetime dba dbx dir dio dom ds eio errorfunc enchant ev event exec exif fileinfo filesystem filter
fdf ftp funchand fpm gearman geoip gettext gmagick gmp gnupg hash ibase iconv iisfunc image
imagick imap info inotify intl iisfunc json judy ldap libevent libxml lua lzf mail mailparse
math mhash mbstring mcrypt memcached misc mysqli ncurses network nsapi oauth openssl openal opcache
outcontrol password parle pcntl phpdbg pcre pdo pgsql phar posix proctitle pspell pthreads quickhash recode regex runkit runkit7 radius random rar
reflection readline sca session sem session-pgsql shmop simplexml ssdeep sdo sdodasrel sdo-das-xml sodium soap sockets solr snmp sphinx spl stomp
spl-types sqlite3 sqlsrv ssh2 stats stream strings sync svm svn taint tidy tokenizer uodbc url uopz
v8js var varnish wddx weakref wincache xattr xdiff xhprof xml xmlreader xmlrpc xmlwriter xsl yaf yar yaml yac zip zookeeper zlib`
  .split(/\s+/u)
  .filter(Boolean);
const PHP_SKIP_PATHS = new Set([
  'control-structures.intro',
  'control-structures.alternative-syntax',
  'function.mssql-select-db',
  'pthreads.modifiers'
]);
const PHP_SKIP_PATTERNS = [/mysqlnd/iu, /xdevapi/iu];
const PHP_ATTRIBUTION = [
  '&copy; 1997&ndash;2025 The PHP Documentation Group',
  'Licensed under the Creative Commons Attribution License v3.0 or later.'
].join('<br>');
const PHP_TYPE_REPLACEMENTS = new Map([
  ['Array Functions', 'Array'],
  ['GD and Image', 'Image'],
  ['PCRE Patterns', 'PCRE Reference'],
  ['PostgreSQL', 'Database/PostgreSQL'],
  ['SQLite3', 'Database/SQLite'],
  ['Stream', 'Streams']
]);
const PHP_TYPE_PREFIXES = new Map([
  ['ArrayObject', 'SPL'],
  ['Date', 'Date/Time'],
  ['ErrorException', 'Predefined Exceptions'],
  ['Exception', 'Predefined Exceptions'],
  ['Intl', 'Internationalization'],
  ['Json', 'JSON'],
  ['mysqli', 'Database/MySQL'],
  ['PDO', 'Database'],
  ['Reflection', 'Reflection'],
  ['Spl', 'SPL'],
  ['ZipArchive', 'Zip']
]);
const PHP_TYPE_GROUPS = new Map([
  ['Classes/Object', 'Classes and Functions'],
  ['Function handling', 'Classes and Functions'],
  ['Predefined Interfaces and Classes', 'Classes and Functions'],
  ['Calendar', 'Date and Time'],
  ['Date/Time', 'Date and Time'],
  ['Error Handling', 'Errors'],
  ['Predefined Exceptions', 'Errors'],
  ['Directory', 'File System'],
  ['Fileinfo', 'File System'],
  ['Filesystem', 'File System'],
  ['PHP Options/Info', 'Language'],
  ['Predefined Variables', 'Language'],
  ['BC Math', 'Mathematics'],
  ['Math', 'Mathematics'],
  ['Network', 'Networking'],
  ['Output Control', 'Networking'],
  ['Socket', 'Networking'],
  ['URL', 'Networking'],
  ['Ctype', 'String'],
  ['PCRE', 'String'],
  ['Filter', 'Variables'],
  ['Variable handling', 'Variables'],
  ['DOM', 'XML'],
  ['SimpleXML', 'XML'],
  ['XML Parser', 'XML'],
  ['XMLReader', 'XML'],
  ['XMLWriter', 'XML'],
  ['XSLT', 'XML']
]);
const PHP_ALIASES = new Map<string, string[]>([
  ['language.oop5.traits', ['trait']],
  ['language.operators.type', ['instanceof']],
  ['functions.user-defined', ['function']],
  ['language.oop5.visibility', ['public', 'private', 'protected']],
  ['language.references.whatdo', ['=&']],
  ['language.oop5.static', ['static']],
  ['language.oop5.interfaces', ['interface', 'implements']],
  ['language.oop5.inheritance', ['extends']],
  ['language.oop5.cloning', ['clone', '__clone()']],
  ['language.operators.logical', ['and', 'or', 'xor']],
  ['language.operators.increment', ['++', '--']],
  ['language.generators.syntax', ['yield']],
  ['language.oop5.final', ['final']],
  ['language.exceptions', ['try', 'catch', 'finally']],
  ['language.oop5.decon', ['__construct()', '__destruct()']],
  ['language.operators.comparison', ['==', '===', '!=', '<>', '!==', '<=>']],
  ['language.oop5.abstract', ['abstract']],
  ['language.operators.bitwise', ['&', '|', '^', '~', '<<', '>>']]
]);

/**
 * @description 清理 PHP 手册文本。
 * @param text 原始文本。
 * @returns 压缩空白后的文本。
 */
function sanitizePhpText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/**
 * @description URL 到 PHP 手册文件相对路径。
 * @param url 页面 URL。
 * @returns 带 `.php` 后缀的相对路径。
 */
function getPhpFilePath(url: string): string {
  const parsed = new URL(url);
  const basePath = new URL(PHP_BASE_URL).pathname;
  const rawPath = parsed.pathname.startsWith(basePath)
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname.replace(/^\/+/, '');
  let filePath = rawPath.replace(/^\/+|\/+$/gu, '') || 'index.php';

  filePath = filePath.replace(/\.html$/iu, '.php');
  if (!filePath.endsWith('.php')) {
    filePath = `${filePath}.php`;
  }

  return filePath;
}

/**
 * @description URL 到产物路径。
 * @param url 页面 URL。
 * @returns 不带扩展名的产物路径。
 */
function getPhpPagePath(url: string): string {
  return getPhpFilePath(url).replace(/\.php$/iu, '') || PHP_ROOT_PATH;
}

/**
 * @description 规范化 PHP 手册 URL。
 * @param url 原始 URL。
 * @returns 规范化后的 URL。
 */
function canonicalizePhpUrl(url: string): string {
  const parsed = new URL(url);
  const base = new URL(PHP_BASE_URL);
  const filePath = getPhpFilePath(url);

  parsed.protocol = base.protocol;
  parsed.hostname = base.hostname;
  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = `${base.pathname}${filePath}`;

  return parsed.toString();
}

/**
 * @description 判断 PHP 手册 URL 是否在原版迁移范围内。
 * @param url 待检查 URL。
 * @param referrer 来源页面。
 * @returns 是否允许抓取。
 */
function shouldVisitPhpUrl(url: string, referrer?: string): boolean {
  const parsed = new URL(url);
  const base = new URL(PHP_BASE_URL);
  const pagePath = getPhpPagePath(url);
  const referrerPath = referrer ? getPhpPagePath(referrer) : '';

  if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) {
    return false;
  }

  if (PHP_SKIP_PATHS.has(pagePath) || PHP_SKIP_PATTERNS.some((pattern) => pattern.test(pagePath))) {
    return false;
  }

  return (
    pagePath === PHP_ROOT_PATH ||
    PHP_INITIAL_PATHS.includes(pagePath) ||
    PHP_BOOKS.includes(pagePath.replace(/^book\./u, '')) && pagePath.startsWith('book.') ||
    /^(language\.|class\.|functions?\.|control-structures|regexp\.|reserved\.)/u.test(pagePath) ||
    pagePath.startsWith('function.') ||
    (referrerPath.startsWith('class.') && /^[a-z][\w-]+\./iu.test(pagePath))
  );
}

/**
 * @description 收集 PHP 手册链接，复刻原版 initial/book/class 的发现边界。
 * @param context 链接发现上下文。
 * @returns 候选链接。
 */
function discoverPhpLinks(context: LinkDiscoveryContext): string[] {
  const pagePath = getPhpPagePath(context.url);
  const selector =
    pagePath === PHP_ROOT_PATH || PHP_INITIAL_PATHS.includes(pagePath)
      ? '#layout-content a[href]'
      : pagePath.startsWith('book.') || pagePath.startsWith('class.')
        ? '#layout-content .book a[href], #layout-content .chunklist a[href]'
        : '';
  const requireFollowingText = pagePath.startsWith('book.') || pagePath.startsWith('class.');

  if (!selector) {
    return [];
  }

  const links = new Set<string>();
  context.$(selector).each((_index, element) => {
    const href = context.$(element).attr('href');

    if (!href || href.startsWith('#') || href.includes('ref.pdo-')) {
      return;
    }

    if (requireFollowingText && element.next?.type !== 'text') {
      return;
    }

    try {
      links.add(new URL(href, context.url).toString());
    } catch {
      // php.net 手册中存在少量占位 href（例如 `https://`），原版会自然跳过。
    }
  });

  return [...links];
}

/**
 * @description 将 PHP 代码块和方法签名规整为 pre[data-language=php]。
 * @param context 页面上下文。
 */
function normalizePhpCodeBlocks(context: RuleBasedDocPageContext): void {
  context.container.find('.phpcode, div.methodsynopsis').each((_index, element) => {
    const node = context.$(element);

    element.tagName = 'pre';
    node.html((node.html() ?? '').replace(/<br\s*\/?>/giu, '\n'));
    node.text(node.text().trim());
    node.attr('data-language', 'php');
    node.removeAttr('class');
  });
}

/**
 * @description 清洗 PHP 手册页面主体。
 * @param context 页面上下文。
 * @returns 清洗后的主体。
 */
function cleanPhpContainer(context: RuleBasedDocPageContext) {
  if (context.pagePath === PHP_ROOT_PATH) {
    context.container.html(' ');
    return context.container;
  }

  context.container.attr('data-php-type', inferPhpType(context, resolvePhpTitle(context)));
  context.container.find('#breadcrumbs, .nav, hr').remove();
  normalizePhpCodeBlocks(context);
  context.container.find('> h2:first-child.title').each((_index, element) => {
    element.tagName = 'h1';
  });
  context.container.find('div.partintro, div.section, h1 a').each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
  context.container.find('.title + .verinfo + .title').each((_index, element) => {
    const node = context.$(element);
    node.after(node.prev());
  });
  context.container.find('[style]').removeAttr('style');
  rewriteInternalLinks(context.$, context.doc, context.url, '#layout-content a[href]', {
    pathResolver: (_doc, url) => getPhpPagePath(url)
  });

  return context.container;
}

/**
 * @description 从清洗前面包屑和标题推导 PHP entry type。
 * @param context 页面上下文。
 * @param title 页面标题。
 * @returns entry type。
 */
function inferPhpType(context: RuleBasedDocPageContext, title: string): string {
  if (/^(language\.|functions\.|reserved)/u.test(context.pagePath)) {
    return 'Language Reference';
  }

  if (context.pagePath.startsWith('regexp.')) {
    return 'PCRE Reference';
  }

  let type = sanitizePhpText(context.$('#breadcrumbs li').last().text()) || 'Miscellaneous';
  type = type.replace(/ Functions$/u, '');

  for (const [prefix, replacement] of PHP_TYPE_PREFIXES) {
    if (title.startsWith(prefix)) {
      type = replacement;
      break;
    }
  }

  return PHP_TYPE_GROUPS.get(type) ?? PHP_TYPE_REPLACEMENTS.get(type) ?? type;
}

/**
 * @description 解析 PHP 手册页面标题。
 * @param context 页面上下文。
 * @returns 标题。
 */
function resolvePhpTitle(context: RuleBasedDocPageContext): string {
  if (context.pagePath === PHP_ROOT_PATH) {
    return 'PHP: Hypertext Preprocessor';
  }

  let name = sanitizePhpText(context.container.find('h1').first().text() || context.container.find('h2').first().text());
  name = name.replace(/^The /u, '').replace(/ class$/u, ' (class)').replace(/ interface$/u, ' (interface)');

  return context.pagePath === 'class.intlexception' ? 'IntlException' : name;
}

/**
 * @description 从面包屑与标题推导 PHP entry type。
 * @param context 条目上下文。
 * @returns entry type。
 */
function resolvePhpType(context: RuleBasedDocEntryContext): string {
  const cachedType = context.container.attr('data-php-type');

  if (cachedType) {
    return cachedType;
  }

  if (/^(language\.|functions\.|reserved)/u.test(context.pagePath)) {
    return 'Language Reference';
  }

  if (context.pagePath.startsWith('regexp.')) {
    return 'PCRE Reference';
  }

  let type = sanitizePhpText(context.$('#breadcrumbs li').last().text()) || 'Miscellaneous';
  type = type.replace(/ Functions$/u, '');

  for (const [prefix, replacement] of PHP_TYPE_PREFIXES) {
    if (context.title.startsWith(prefix)) {
      type = replacement;
      break;
    }
  }

  return PHP_TYPE_GROUPS.get(type) ?? PHP_TYPE_REPLACEMENTS.get(type) ?? type;
}

/**
 * @description 判断 PHP 页面是否应写默认搜索条目。
 * @param context 条目上下文。
 * @returns 搜索条目或 null。
 */
function resolvePhpRootEntry(context: RuleBasedDocEntryContext): SearchEntry | null {
  if (context.pagePath === PHP_ROOT_PATH || PHP_INITIAL_PATHS.includes(context.pagePath)) {
    return null;
  }

  if (!context.container.find('.reference, .refentry, .sect1, .simpara, .para').length) {
    return null;
  }

  return {
    name: context.title,
    path: context.pagePath,
    type: resolvePhpType(context),
    description: context.description
  };
}

/**
 * @description 收集 PHP 语言关键字别名等额外条目。
 * @param context 条目上下文。
 * @returns 额外搜索条目。
 */
function collectPhpEntries(context: RuleBasedDocEntryContext): SearchEntry[] {
  const aliases = PHP_ALIASES.get(context.pagePath) ?? [];
  const type = resolvePhpType(context);
  const entries = aliases.map((name) => ({
    name,
    path: context.pagePath,
    type
  }));

  if (context.pagePath === 'language.constants.predefined') {
    context.container.find('table tr[id]').each((_index, element) => {
      const node = context.$(element);
      const name = sanitizePhpText(node.find('code').first().text());
      if (name) {
        entries.push({ name, path: `${context.pagePath}#${node.attr('id')}`, type });
      }
    });
  }

  if (context.pagePath === 'language.oop5.magic') {
    context.container.find('h3 a[href^="#"]').each((_index, element) => {
      const node = context.$(element);
      const name = sanitizePhpText(node.text());
      if (name) {
        entries.push({ name, path: `${context.pagePath}${node.attr('href')}`, type });
      }
    });
  }

  return entries;
}

/**
 * @description 解析 PHP 当前稳定版本。
 * @param fetcher 远程获取器。
 * @returns 最新稳定版本。
 */
async function resolvePhpVersion(fetcher: Fetcher): Promise<string | undefined> {
  const html = await fetcher.fetchText('https://www.php.net/supported-versions.php');
  const $ = load(html);
  const stableVersions = $('table > tbody > .stable td > a')
    .map((_index, element) => sanitizePhpText($(element).text()))
    .get()
    .filter((version) => /^\d+\.\d+$/u.test(version));
  const downloadVersions = [...html.matchAll(/downloads\.php\?version=([0-9]+\.[0-9]+)/gu)]
    .map((match) => match[1])
    .filter((version): version is string => version !== undefined);

  return stableVersions.at(-1) ?? downloadVersions.at(-1);
}

export const phpDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'php',
  name: 'PHP',
  slug: 'php',
  type: 'php',
  baseUrl: PHP_BASE_URL,
  startUrls: [PHP_ROOT_PATH, ...PHP_INITIAL_PATHS].map((path) => `${PHP_BASE_URL}${path}.php`),
  currentVersion: PHP_RELEASE,
  release: PHP_RELEASE,
  attribution: PHP_ATTRIBUTION,
  links: {
    home: 'https://www.php.net/',
    code: 'https://git.php.net/?p=php-src.git;a=summary'
  },
  runExpectations: {
    minPageCount: 7000,
    minEntryCount: 7000,
    requiredPaths: ['function.array-map', 'class.datetime', 'language.oop5.traits'],
    requiredTypes: ['Language Reference', 'Date and Time', 'Array'],
    requiredAttributionIncludes: ['Creative Commons Attribution']
  },
  canonicalizeUrl: canonicalizePhpUrl,
  shouldVisit: shouldVisitPhpUrl,
  discoverLinks: discoverPhpLinks,
  resolveVersion: resolvePhpVersion,
  transform: {
    container: '#layout-content',
    pathResolver: (_doc, url) => getPhpPagePath(url),
    cleanHtml: cleanPhpContainer,
    titleResolver: resolvePhpTitle,
    entryType: resolvePhpType,
    rootEntryResolver: resolvePhpRootEntry,
    collectEntries: collectPhpEntries
  }
});
