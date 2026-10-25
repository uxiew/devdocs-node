import type TurndownService from 'turndown';

/**
 * @description 为 Turndown 注册项目级自定义规则。
 * @param service Turndown 实例。
 */
export function applyProjectMarkdownRules(service: TurndownService): void {
  service.addRule('callout', {
    filter(node) {
      return (
        ['DIV', 'SECTION', 'BLOCKQUOTE'].includes(node.nodeName) &&
        node.getAttribute('data-callout') !== null
      );
    },
    replacement(content, node) {
      const kind = (node.getAttribute('data-callout') ?? 'note').toUpperCase();
      const title = node.getAttribute('data-callout-title')?.trim();
      const heading = title && title.toUpperCase() !== kind ? ` ${title}` : '';
      const lines = content.trim().split('\n').filter(Boolean);
      const prefix = `> [!${kind}]${heading}`;

      if (lines.length === 0) {
        return `\n\n${prefix}\n\n`;
      }

      return `\n\n${prefix}\n> ${lines.join('\n> ')}\n\n`;
    }
  });

  service.addRule('fencedCodeBlock', {
    filter(node) {
      return node.nodeName === 'PRE';
    },
    replacement(_content, node) {
      const text: string = node.textContent?.replace(/\n+$/, '') ?? '';
      const language =
        node.getAttribute('data-language') ??
        node.getAttribute('class')?.match(/language-([\w-]+)/)?.[1] ??
        node.querySelector('code')?.getAttribute('class')?.match(/language-([\w-]+)/)?.[1] ??
        '';

      const fenceLength = (text.match(/`{3,}/g) ?? []).reduce((length, run) => Math.max(length, run.length + 1), 3);
      const fence = '`'.repeat(fenceLength);
      return `\n\n${fence}${language}\n${text}\n${fence}\n\n`;
    }
  });

  service.addRule('keepTableSpacing', {
    filter(node) {
      return node.nodeName === 'TABLE';
    },
    replacement(content) {
      return `\n\n${content.trim()}\n\n`;
    }
  });

  service.addRule('dropRedundantDataAttributes', {
    filter(node) {
      return (
        node.nodeName === 'TABLE' ||
        node.nodeName === 'UL' ||
        node.nodeName === 'OL'
      );
    },
    replacement(content, node) {
      if (node.nodeName === 'UL' || node.nodeName === 'OL') {
        return `\n${content}\n`;
      }

      return `\n\n${content.trim()}\n\n`;
    }
  });
}
