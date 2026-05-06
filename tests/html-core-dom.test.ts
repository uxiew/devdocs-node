import { describe, expect, it } from 'vitest';
import { createHtmlDocument } from '../src/html-core/document.js';
import {
  cleanupClassTokens,
  readText,
  removeNodes,
  stripAttributes,
  unwrapNodes
} from '../src/html-core/dom.js';

describe('html-core/dom', () => {
  it('should remove nodes, strip attributes and unwrap wrappers', () => {
    const document = createHtmlDocument(`
      <article class="page" style="color:red">
        <div class="wrapper">
          <h1> Hello </h1>
          <p data-test="1">World</p>
          <aside class="remove-me">Ignore</aside>
        </div>
      </article>
    `);

    removeNodes(document.$, ['.remove-me']);
    stripAttributes(document.$, 'article', ['class', 'style', 'data-test']);
    unwrapNodes(document.$, '.wrapper');

    expect(readText(document.$, 'h1')).toBe('Hello');
    expect(document.$('aside').length).toBe(0);
    expect(document.$('article').attr('class')).toBeUndefined();
    expect(document.$('article').attr('style')).toBeUndefined();
    expect(document.$('p').attr('data-test')).toBeUndefined();
    expect(document.$.html(document.$('article'))).not.toContain('wrapper');
  });

  it('should cleanup class tokens and remove empty class attributes', () => {
    const document = createHtmlDocument(`
      <div>
        <span class="css-abc keep">One</span>
        <span class="css-def">Two</span>
      </div>
    `);

    cleanupClassTokens(document.$, 'span', /css-[^ ]+(\b|$)/g);

    expect(document.$('span').first().attr('class')).toBe('keep');
    expect(document.$('span').last().attr('class')).toBeUndefined();
  });
});
