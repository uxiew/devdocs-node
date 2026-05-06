import type { Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import type {
  DocDefinition,
  LinkDiscoveryContext,
  PageTransformContext,
  SearchEntry,
  TransformResult
} from '../domain/contracts.js';
import { collectScopedInternalLinks } from '../html-core/links.js';
import { toDocPathForDoc } from '../pipeline/path.js';

/**
 * @description 已解析出页面路径与容器的规则上下文。
 */
export interface RuleBasedDocPageContext extends PageTransformContext {
  container: Cheerio<AnyNode>;
  pagePath: string;
}

/**
 * @description 已解析出标题与描述的规则上下文。
 */
export interface RuleBasedDocEntryContext extends RuleBasedDocPageContext {
  title: string;
  description?: string;
}

/**
 * @description 规则化文档 transform 配置。
 */
export interface RuleBasedDocTransformOptions {
  container:
    | string
    | ((context: PageTransformContext) => Cheerio<AnyNode> | null | undefined);
  cleanHtml?:
    | ((
        context: RuleBasedDocPageContext
      ) => void | Cheerio<AnyNode> | Promise<void | Cheerio<AnyNode>>);
  pathResolver?: (doc: DocDefinition, url: string) => string;
  titleResolver?: (context: RuleBasedDocPageContext) => string | undefined;
  descriptionResolver?: (context: RuleBasedDocPageContext) => string | undefined;
  entryType?: string | ((context: RuleBasedDocEntryContext) => string | undefined);
  rootEntryResolver?: (context: RuleBasedDocEntryContext) => SearchEntry | null;
  collectEntries?: (context: RuleBasedDocEntryContext) => SearchEntry[];
}

/**
 * @description 规则化文档定义配置。
 */
export interface RuleBasedDocDefinitionOptions
  extends Omit<DocDefinition, 'transform' | 'discoverLinks'> {
  transform: RuleBasedDocTransformOptions;
  discoverLinkSelector?: string;
  discoverLinks?:
    | ((context: LinkDiscoveryContext) => Promise<string[]>)
    | ((context: LinkDiscoveryContext) => string[]);
}

/**
 * @description 解析页面容器。
 * @param context 页面转换上下文。
 * @param containerResolver 容器规则。
 * @returns 命中的容器。
 */
function resolveContainer(
  context: PageTransformContext,
  containerResolver: RuleBasedDocTransformOptions['container']
): Cheerio<AnyNode> {
  if (typeof containerResolver === 'string') {
    return context.$(containerResolver).first();
  }

  return containerResolver(context) ?? context.$([]);
}

/**
 * @description 解析页面主标题。
 * @param context 页面规则上下文。
 * @param titleResolver 标题规则。
 * @returns 标题。
 */
function resolveTitle(
  context: RuleBasedDocPageContext,
  titleResolver?: RuleBasedDocTransformOptions['titleResolver']
): string {
  return (
    (titleResolver?.(context) ??
      context.container.find('h1').first().text().trim()) ||
    context.doc.name
  );
}

/**
 * @description 解析页面描述。
 * @param context 页面规则上下文。
 * @param descriptionResolver 描述规则。
 * @returns 描述文本。
 */
function resolveDescription(
  context: RuleBasedDocPageContext,
  descriptionResolver?: RuleBasedDocTransformOptions['descriptionResolver']
): string | undefined {
  return (
    descriptionResolver?.(context) ??
    context.$('meta[name="description"]').attr('content')?.trim() ??
    undefined
  );
}

/**
 * @description 创建规则化页面 transform。
 * @param options transform 配置。
 * @returns transform 实现。
 */
export function createRuleBasedTransform(
  options: RuleBasedDocTransformOptions
): (
  context: PageTransformContext
) => Promise<TransformResult | null> {
  return async function transform(
    context: PageTransformContext
  ): Promise<TransformResult | null> {
    const pagePath =
      options.pathResolver?.(context.doc, context.url) ??
      toDocPathForDoc(context.doc, context.url);
    let container = resolveContainer(context, options.container);

    if (!container.length) {
      return null;
    }

    const pageContext: RuleBasedDocPageContext = {
      ...context,
      container,
      pagePath
    };
    const nextContainer = await options.cleanHtml?.(pageContext);
    container = nextContainer ?? pageContext.container;

    if (!container.length) {
      return null;
    }

    const resolvedPageContext: RuleBasedDocPageContext = {
      ...pageContext,
      container
    };
    const title = resolveTitle(resolvedPageContext, options.titleResolver);
    const description = resolveDescription(
      resolvedPageContext,
      options.descriptionResolver
    );
    const entryContext: RuleBasedDocEntryContext = {
      ...resolvedPageContext,
      title,
      description
    };
    const type =
      typeof options.entryType === 'function'
        ? options.entryType(entryContext)
        : options.entryType;
    const resolvedRootEntry = options.rootEntryResolver?.(entryContext);
    const rootEntry =
      resolvedRootEntry === undefined
        ? {
        name: title,
        path: pagePath,
        type,
        description
      }
        : resolvedRootEntry;

    return {
      page: {
        path: pagePath,
        title,
        url: context.url,
        html: context.$.html(container) ?? '',
        entries: [
          ...(rootEntry ? [rootEntry] : []),
          ...(options.collectEntries?.(entryContext) ?? [])
        ]
      }
    };
  };
}

/**
 * @description 创建规则化文档定义，贴近原版 DevDocs 的 scraper + filters 组合方式。
 * @param options 文档配置。
 * @returns 可直接注册的文档定义。
 */
export function createRuleBasedDocDefinition(
  options: RuleBasedDocDefinitionOptions
): DocDefinition {
  const { transform, discoverLinks, discoverLinkSelector, ...definition } = options;

  return {
    ...definition,
    discoverLinks:
      discoverLinks ??
      (discoverLinkSelector
        ? (context: LinkDiscoveryContext) =>
            collectScopedInternalLinks(
              context.$,
              context.doc,
              context.url,
              discoverLinkSelector
            )
        : undefined),
    transform: createRuleBasedTransform(transform)
  };
}
