import type { RuleBasedDocPageContext } from '../rule-based-doc.js';
import { rewriteInternalLinks } from '../shared/link-helpers.js';
import { getPostgresPagePath, sanitizePostgresText } from './urls.js';

/**
 * @description 解除 PostgreSQL 包装节点。
 * @param context 页面上下文。
 * @param selector 节点选择器。
 */
function unwrapPostgresNodes(context: RuleBasedDocPageContext, selector: string): void {
  context.container.find(selector).each((_index, element) => {
    const node = context.$(element);
    node.replaceWith(node.contents());
  });
}

/**
 * @description 清理 PostgreSQL admonition/caution 表格。
 * @param context 页面上下文。
 */
function cleanPostgresAdmonitions(context: RuleBasedDocPageContext): void {
  context.container.find('div.caution table.caution').each((_index, element) => {
    const table = context.$(element);
    const parent = table.parent();
    const title = sanitizePostgresText(table.find('.c2, .c3, .c4, .c5').first().text()) || 'Caution';
    const paragraphs = table.find('p');

    table.replaceWith(paragraphs);
    const first = parent.children().first();
    first.html(`<strong>${title}:</strong> ${first.html() ?? ''}`);
    parent[0]!.tagName = 'blockquote';
  });

  context.container.find('div.note, div.important, div.tip, div.caution').each((_index, element) => {
    const node = context.$(element);

    if (node.find('blockquote').length) {
      node.replaceWith(node.contents());
    } else {
      element.tagName = 'blockquote';
    }
  });
}

/**
 * @description 清洗 PostgreSQL 文档主体。
 * @param context 页面上下文。
 * @returns 清洗后的内容容器。
 */
export function cleanPostgresContainer(context: RuleBasedDocPageContext) {
  if (context.pagePath === 'reference') {
    context.container.html('<h1>PostgreSQL</h1>');
    return context.container;
  }

  context.container.find('.navheader, hr, .navfooter a[accesskey="H"], .navfooter').remove();

  if (!context.container.find('h1').length) {
    const heading = context.container.find('.refnamediv h2, .titlepage h2').first();

    if (heading.length) {
      heading[0]!.tagName = 'h1';
    }
  }

  context.container.find('a[name]').each((_index, element) => {
    const node = context.$(element);
    const name = node.attr('name');
    const next = node.next();

    if (name && next.length) {
      next.attr('id', next.attr('id') ?? name);
    } else if (name) {
      node.parent().attr('id', node.parent().attr('id') ?? name);
    }

    node.replaceWith(node.contents());
  });

  unwrapPostgresNodes(
    context,
    [
      'div.sect1',
      '.refentry',
      '.refnamediv',
      '.refentrytitle',
      '.refsynopsisdiv',
      'pre > kbd',
      'tt > code',
      'h1 > tt',
      '> .chapter',
      '.appendix',
      '.titlepage',
      'div:not([class]):not([id])',
      'br',
      'a.indexterm',
      'acronym',
      '.productname',
      'div.itemizedlist',
      'span.sect2',
      'span.application',
      'em.replaceable',
      'span.term'
    ].join(', ')
  );

  cleanPostgresAdmonitions(context);
  context.container.find('table').removeAttr('border').removeAttr('width').removeAttr('cellspacing').removeAttr('cellpadding');
  context.container.find('td').removeAttr('valign');

  context.container.find('.sect2 > h3').each((_index, element) => {
    element.tagName = 'h2';
  });
  context.container.find('.sect3 > h4').each((_index, element) => {
    element.tagName = 'h3';
  });
  context.container.find('tt').each((_index, element) => {
    element.tagName = 'code';
  });
  context.container.find('.refsynopsisdiv > p').each((_index, element) => {
    const node = context.$(element);
    element.tagName = 'pre';
    node.text(node.text());
  });

  unwrapPostgresNodes(context, 'pre code, pre span, pre i, pre samp, code code, code span');
  context.container.find('code').each((_index, element) => {
    const node = context.$(element);
    node.html((node.html() ?? '').replace(/\s*\n\s*/gu, ' '));
  });

  context.container.find('pre.synopsis, pre.programlisting').attr('data-language', 'sql');
  context.container.find('h1, ul, li, pre').removeAttr('class').removeAttr('style');
  context.container.find('.id_link').remove();
  rewriteInternalLinks(context.$, context.doc, context.url, '#docContent a[href]', {
    pathResolver: (_doc, url) => getPostgresPagePath(url)
  });

  return context.container;
}

/**
 * @description 解析 PostgreSQL 页面标题。
 * @param context 页面上下文。
 * @returns 页面标题。
 */
export function resolvePostgresTitle(context: RuleBasedDocPageContext): string {
  return sanitizePostgresText(context.container.find('h1').first().text()) || 'PostgreSQL';
}
