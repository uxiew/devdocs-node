import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from '../src/markdown/html-to-markdown.js';

describe('htmlToMarkdown with mdn-like fixture', () => {
  it('should convert normalized mdn-style content into llm-friendly markdown', () => {
    const html = `
      <main>
        <h1 id="array-of">Array.of()</h1>
        <div data-callout="warning" data-callout-title="Warning">
          <p>Experimental.</p>
        </div>
        <p>Creates an array.</p>
        <table data-block-type="table" data-column-count="2">
          <tbody>
            <tr><th>Name</th><th>Type</th></tr>
            <tr><td>items</td><td>Array</td></tr>
          </tbody>
        </table>
        <ul data-block-type="list" data-list-kind="unordered" data-item-count="2">
          <li>First</li>
          <li>Second</li>
        </ul>
        <a class="interactive-examples-link" href="https://example.com/interactive">View example</a>
      </main>
    `;

    const markdown = htmlToMarkdown(html);

    expect(markdown).toContain('# Array.of()');
    expect(markdown).toContain('> [!WARNING]');
    expect(markdown).toContain('| items | Array |');
    expect(markdown).toContain('- First');
    expect(markdown).toContain('[View example](https://example.com/interactive)');
  });
});
