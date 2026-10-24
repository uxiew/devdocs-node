import type { CheerioAPI } from 'cheerio';

/**
 * @description 单条搜索索引记录。
 */
export interface SearchEntry {
  name: string;
  path: string;
  type?: string;
  description?: string;
}

/**
 * @description 单个页面产物。
 */
export interface PageArtifact {
  path: string;
  title: string;
  url: string;
  html: string;
  entries: SearchEntry[];
}

/**
 * @description 单个页面 section 结构，供检索与大模型消费。
 */
export interface PageSection {
  order: number;
  title: string;
  level: number;
  id?: string;
  path: string;
  html: string;
  markdown: string;
  text: string;
  wordCount: number;
  estimatedTokens: number;
}

/**
 * @description 单个页面 chunk 结构，便于长内容切分。
 */
export interface PageChunk {
  order: number;
  chunkIndex: number;
  sourceSectionOrder: number;
  title: string;
  sectionTitle: string;
  level: number;
  id?: string;
  path: string;
  headingPath: string;
  html: string;
  markdown: string;
  text: string;
  wordCount: number;
  estimatedTokens: number;
  hasHeadingContext: boolean;
  summary: string;
}

/**
 * @description 页面结构化产物。
 */
export interface StructuredPageArtifact {
  docId: string;
  pagePath: string;
  pageTitle: string;
  sourceUrl: string;
  structureVersion: string;
  generatedAt: string;
  markdown: string;
  text: string;
  wordCount: number;
  estimatedTokens: number;
  sectionCount: number;
  chunkCount: number;
  sections: PageSection[];
  chunks: PageChunk[];
}

/**
 * @description 页面结构化与 chunk 切分配置。
 */
export interface StructuredContentOptions {
  maxChars?: number;
  maxParagraphs?: number;
  maxTokens?: number;
  includeHeadingContext?: boolean;
}

/** 区分版本声明、来源观测和旧接口兼容结果。 */
export type SourceVersionOrigin = 'configured' | 'observed' | 'legacy-resolver' | 'unknown';

/** 文档最终 manifest；version 保留为 sourceVersion 的兼容别名。 */
export interface ManifestArtifact {
  sourceVersion?: string;
  sourceVersionOrigin?: SourceVersionOrigin;
  /** 本地完整构建标识；旧产物可以没有此字段。 */
  buildId?: string;
  id: string;
  name: string;
  baseUrl: string;
  version?: string;
  attribution?: string;
  generatedAt: string;
  pageCount: number;
  entryCount: number;
  links?: {
    home?: string;
    code?: string;
  };
}

/**
 * @description 单个文档的聚合元信息，对齐原版 DevDocs 的 meta.json。
 */
export interface MetaArtifact {
  name: string;
  slug: string;
  type?: string;
  version?: string;
  attribution?: string;
  release?: string;
  mtime: number;
  db_size: number;
  links?: {
    home?: string;
    code?: string;
  };
  alias?: string;
}

/**
 * @description 页面的转换上下文。
 */
/** 单次页面处理流水线的可选状态；符号键避免不同 scraper 的缓存相互覆盖。 */
export type DocRunState = Map<symbol, unknown>;

export interface PageTransformContext {
  runState?: DocRunState;
  doc: DocDefinition;
  url: string;
  html: string;
  $: CheerioAPI;
}

/**
 * @description 原始页面响应处理上下文。
 */
export interface RawPageContext {
  runState?: DocRunState;
  doc: DocDefinition;
  url: string;
  html: string;
}

/**
 * @description 页面链接发现上下文。
 */
export interface LinkDiscoveryContext {
  runState?: DocRunState;
  doc: DocDefinition;
  url: string;
  html: string;
  $: CheerioAPI;
}

/**
 * @description 页面转换结果。
 */
export interface TransformResult {
  page: PageArtifact;
}

/**
 * @description 文档级 HTML filter 执行函数。
 */
export type HtmlFilterHandler =
  | ((context: PageTransformContext) => void)
  | ((context: PageTransformContext) => Promise<void>);

/**
 * @description 带名称的 HTML filter。
 * 名称用于调试输出和后续迁移原版 filter stack 时的可读观测。
 */
export interface NamedHtmlFilter {
  name: string;
  handler: HtmlFilterHandler;
}

/**
 * @description 文档级 HTML filter。
 * 兼容直接传函数与显式命名 filter 两种写法。
 */
export type HtmlFilter = HtmlFilterHandler | NamedHtmlFilter;

/**
 * @description 文档级 text filter 上下文。
 */
export interface TextFilterContext extends RawPageContext {
  page: PageArtifact;
  outputHtml: string;
}

/**
 * @description 文档级 text filter 执行函数。
 */
export type TextFilterHandler =
  | ((context: TextFilterContext) => string | void)
  | ((context: TextFilterContext) => Promise<string | void>);

/**
 * @description 带名称的 text filter。
 */
export interface NamedTextFilter {
  name: string;
  handler: TextFilterHandler;
}

/**
 * @description 文档级 text filter。
 * 兼容直接传函数与显式命名 filter 两种写法。
 */
export type TextFilter = TextFilterHandler | NamedTextFilter;

/**
 * @description 远程内容获取器。
 */
export interface Fetcher {
  fetchText(url: string, init?: RequestInit): Promise<string>;
  fetchJson<T>(url: string, init?: RequestInit): Promise<T>;
  getStats?(): FetchStats;
}

/**
 * @description 抓取器统计信息。
 */
export interface FetchStats {
  requestCount: number;
  networkRequestCount: number;
  cacheHitCount: number;
  retryCount: number;
  failureCount: number;
}

/** 可选的写入事务；旧自定义 Writer 不实现它也可继续使用。 */
export interface ArtifactWriteSession {
  id: string;
  writer: ArtifactWriter;
  publishedPath?(stagedPath: string): string;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

/** 产物写入器；事务能力为可选扩展。 */
export interface ArtifactWriter {
  beginRun?(docId: string): Promise<ArtifactWriteSession | undefined>;
  writePage(docId: string, page: PageArtifact): Promise<string>;
  writeMarkdownPage(docId: string, pagePath: string, markdown: string): Promise<string>;
  writeStructuredPage(
    docId: string,
    structuredPage: StructuredPageArtifact
  ): Promise<string>;
  writeIndex(docId: string, entries: SearchEntry[]): Promise<string>;
  writeManifest(docId: string, manifest: ManifestArtifact): Promise<string>;
  writeMeta(docId: string, meta: MetaArtifact): Promise<string>;
}

/**
 * @description 日志接口，便于后续替换为 debug/pino。
 */
export interface Logger {
  info(message: string, metadata?: Record<string, unknown>): void;
  warn(message: string, metadata?: Record<string, unknown>): void;
}

/**
 * @description 全量抓取阶段的结构化观测事件。
 * 该模型对齐原版 `--verbose` / `--debug` 的核心诉求：
 * - verbose 关注写盘与跳过结果
 * - debug 进一步关注请求、发现链接与队列流转
 */
export type CrawlObservationEvent =
  | {
      type: 'fetch:start';
      docId: string;
      url: string;
    }
  | {
      type: 'fetch:error';
      docId: string;
      url: string;
      message: string;
    }
  | {
      type: 'page:skipped';
      docId: string;
      url: string;
      reason: 'processResponse' | 'transform';
    }
  | {
      type: 'queue:add';
      docId: string;
      url: string;
      referrer: string;
    }
  | {
      type: 'queue:skip';
      docId: string;
      url: string;
      referrer: string;
      reason: 'duplicatePage' | 'duplicateScheduled' | 'shouldVisit' | 'external' | 'invalid';
    }
  | {
      type: 'page:written';
      docId: string;
      url: string;
      pagePath: string;
      outputPaths: string[];
      entryCount: number;
    }
  | {
      type: 'artifact:written';
      docId: string;
      artifact: 'index' | 'manifest' | 'meta';
      outputPath: string;
    };

/**
 * @description 抓取观测器。
 * 用于把运行时关键事件抛给 CLI 或测试，不直接耦合到控制台输出。
 */
export type CrawlObserver =
  | ((event: CrawlObservationEvent) => void)
  | ((event: CrawlObservationEvent) => Promise<void>);


/**
 * @description 单文档运行摘要的轻量质量基线。
 * 用于快速发现 scraper 全量抓取是否明显偏离预期，不追求与原版字节级一致。
 */
export interface DocRunExpectations {
  minPageCount?: number;
  minEntryCount?: number;
  requiredPaths?: string[];
  requiredTypes?: string[];
  requiredAttributionIncludes?: string[];
}

/**
 * @description 文档定义契约。
 */
export interface DocDefinition {
  id: string;
  baseId?: string;
  name: string;
  baseUrl: string;
  /**
   * @description 额外可接受的文档根地址。
   * 贴近原版 `MultipleBaseUrls`：同一份文档可由多个站点根路径共同组成。
   */
  baseUrls?: string[];
  startUrls: string[];
  slug?: string;
  type?: string;
  version?: string;
  release?: string;
  alias?: string;
  currentVersion?: string;
  attribution?: string;
  runExpectations?: DocRunExpectations;
  links?: {
    home?: string;
    code?: string;
  };
  /** 来源版本优先于更新检查基线；固定版本不访问 latest。 */
  sourceVersion?: string;
  resolveSourceVersion?: (fetcher: Fetcher) => Promise<string | undefined>;
  resolveLatestVersion?: (fetcher: Fetcher) => Promise<string | undefined>;
  /** 兼容旧定义；更新检查作为 latest 别名，无任何版本声明的旧定义保留原构建回调。 */
  resolveVersion?: (fetcher: Fetcher) => Promise<string | undefined>;
  processResponse?: (context: RawPageContext) => Promise<boolean> | boolean;
  preParse?: (context: RawPageContext) => Promise<string> | string;
  htmlFilters?: HtmlFilter[];
  textFilters?: TextFilter[];
  canonicalizeUrl?: (url: string) => string;
  shouldVisit?: (url: string, referrer?: string) => boolean;
  discoverLinks?:
    | ((context: LinkDiscoveryContext) => Promise<string[]>)
    | ((context: LinkDiscoveryContext) => string[]);
  transform(
    context: PageTransformContext
  ): Promise<TransformResult | null> | TransformResult | null;
}

/** 本次尝试的内容统计，失败时也不能用上一版磁盘产物冒充。 */
export interface RunContentSummary {
  entryCount: number;
  version?: string;
  attribution?: string;
  types: Record<string, number>;
  paths: string[];
}

/** 单次运行报告；新增字段可选，兼容旧报告与自定义 Writer。 */
export interface RunReport {
  content?: RunContentSummary;
  build?: { id: string; status: 'committed' | 'discarded' };
  docId: string;
  startedAt: string;
  finishedAt: string;
  visitedCount: number;
  pageCount: number;
  successCount: number;
  failureCount: number;
  skippedCount: number;
  discoveredCount: number;
  cacheHitCount: number;
  retryCount: number;
  failures: Array<{
    url: string;
    message: string;
  }>;
  outputPaths: string[];
}

/**
 * @description 调试时记录的单个 filter / hook 执行信息。
 */
export interface DebugHookExecution {
  stage: 'processResponse' | 'preParse' | 'htmlFilter' | 'textFilter';
  name: string;
  changed?: boolean;
  skipped?: boolean;
  detail?: string;
}

/**
 * @description 调试时记录的内部链接判定结果。
 */
export interface DebugDiscoveredLink {
  href: string;
  resolvedUrl: string;
  canonicalUrl?: string;
  accepted: boolean;
  reason:
    | 'accepted'
    | 'external'
    | 'invalid'
    | 'shouldVisit'
    | 'duplicatePage'
    | 'duplicateScheduled'
    | 'filtered';
}

/**
 * @description 单页调试报告，用于替代原版 `docs:page --debug` 的基础观测能力。
 */
export interface DebugPageReport {
  docId: string;
  requestedTarget: string;
  url: string;
  matchedBaseUrl?: string;
  startedAt: string;
  finishedAt: string;
  skipped: boolean;
  skipReason?: string;
  filterExecutions: DebugHookExecution[];
  discoveredLinks: DebugDiscoveredLink[];
  page?: {
    path: string;
    title: string;
    url: string;
    entryCount: number;
  };
  outputPaths: string[];
}
