import { describe, expect, it } from 'vitest';
import { createHtmlDocument } from '../src/html-core/document.js';
import {
  normalizeGatsbyCodeBlocks,
  normalizeShikiCodeBlocks,
  normalizeTokenLineCodeBlocks
} from '../src/html-core/code-blocks.js';

describe('html-core/code-blocks', () => {
  it('should normalize gatsby code blocks into plain pre blocks', () => {
    const document = createHtmlDocument(`
      <div class="gatsby-highlight">
        <pre class="gatsby-code-ts">
          <code><span class="highlight-code-line">const a = 1;</span><span>console.log(a);</span></code>
        </pre>
      </div>
    `);

    normalizeGatsbyCodeBlocks(document.$);

    expect(document.$('.gatsby-highlight').length).toBe(0);
    expect(document.$('pre').attr('data-language')).toBe('ts');
    expect(document.$('pre').text()).toContain('const a = 1;');
    expect(document.$('pre').text()).toContain('console.log(a);');
  });

  it('should normalize token-line code blocks and keep language metadata', () => {
    const document = createHtmlDocument(`
      <pre class="language-js">
        <code class="language-js">
          <span class="token-line">const answer = 42;</span>
          <span class="token-line">console.log(answer);</span>
        </code>
      </pre>
    `);

    normalizeTokenLineCodeBlocks(document.$);

    expect(document.$('pre').attr('data-language')).toBe('js');
    expect(document.$('pre').text()).toContain('const answer = 42;');
    expect(document.$('pre').text()).toContain('console.log(answer);');
  });

  it('should normalize shiki code blocks and align language names with the original scraper', () => {
    const document = createHtmlDocument(`
      <pre class="shiki" style="color:red">
        <div class="language-id">tsx</div>
        <div class="code-container">
          <code>
            <div class="line">&lt;App /&gt;</div>
            <div class="line">console.log("ok")</div>
          </code>
        </div>
      </pre>
      <pre class="shiki">
        <div class="language-id">sh</div>
        <code>
          <div class="line">pnpm install</div>
        </code>
      </pre>
    `);

    normalizeShikiCodeBlocks(document.$);

    const codeBlocks = document.$('pre');
    expect(codeBlocks.eq(0).attr('data-language')).toBe('typescript+html');
    expect(codeBlocks.eq(0).attr('class')).toBeUndefined();
    expect(codeBlocks.eq(0).attr('style')).toBeUndefined();
    expect(codeBlocks.eq(0).text()).toContain('<App />');
    expect(codeBlocks.eq(1).attr('data-language')).toBe('shell');
    expect(codeBlocks.eq(1).text()).toContain('pnpm install');
  });
});
