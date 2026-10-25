import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from '../src/markdown/html-to-markdown.js';

describe('htmlToMarkdown', () => {
  it('should convert normalized HTML into markdown with callouts, code blocks and tables', () => {
    const markdown = htmlToMarkdown(`
      <main>
        <h1 id="array-of">Array.of()</h1>
        <div class="notecard warning" data-callout="warning" data-callout-title="Warning">
          <p>Experimental feature.</p>
        </div>
        <p>Creates a new array from arguments.</p>
        <pre data-language="js">const arr = Array.of(1, 2, 3);</pre>
        <table data-block-type="table">
          <thead><tr><th>Name</th><th>Type</th></tr></thead>
          <tbody><tr><td>items</td><td>Array</td></tr></tbody>
        </table>
        <ul data-block-type="list" data-list-kind="unordered">
          <li>First</li>
          <li>Second</li>
        </ul>
        <a href="./Template_literals.html#syntax">Template literals</a>
      </main>
    `);

    expect(markdown).toContain('# Array.of()');
    expect(markdown).toContain('> [!WARNING]');
    expect(markdown).toContain('Experimental feature.');
    expect(markdown).toContain('```js');
    expect(markdown).toContain('const arr = Array.of(1, 2, 3);');
    expect(markdown).toContain('| Name | Type |');
    expect(markdown).toContain('- First');
    expect(markdown).toContain('[Template literals](./Template_literals.html#syntax)');
  });

  it('should normalize markdown output line breaks', () => {
    const markdown = htmlToMarkdown('<div><h2>Title</h2><p>Text</p></div>');

    expect(markdown).toBe('## Title\n\nText\n');
  });

  it('uses a longer fence when the code itself contains backtick fences', () => {
    const code = 'before()\n```\nafter()';
    expect(htmlToMarkdown(`<pre data-language="md">${code}</pre>`)).toBe(`\`\`\`\`md\n${code}\n\`\`\`\`\n`);
  });
});
