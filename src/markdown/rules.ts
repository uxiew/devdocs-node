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
      const text = node.textContent?.replace(/\n+$/, '') ?? '';
      const language =
        node.getAttribute('data-language') ??
        node.getAttribute('class')?.match(/language-([\w-]+)/)?.[1] ??
        node.querySelector('code')?.getAttribute('class')?.match(/language-([\w-]+)/)?.[1] ??
        '';

      return `\n\n\`\`\`${language}\n${text}\n\`\`\`\n\n`;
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
