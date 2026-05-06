import { describe, expect, it } from 'vitest';
import { createHtmlDocument } from '../src/html-core/document.js';
import { removeNodes, stripAttributes } from '../src/html-core/dom.js';
import { createHtmlPipeline } from '../src/html-core/pipeline.js';

describe('html-core/pipeline', () => {
  it('should run processors in sequence', async () => {
    const document = createHtmlDocument(`
      <article class="page">
        <div class="remove-me">Hidden</div>
        <p style="color:red">Visible</p>
      </article>
    `);
    const pipeline = createHtmlPipeline([
      ({ $ }) => removeNodes($, ['.remove-me']),
      ({ $ }) => stripAttributes($, 'article', ['class', 'style'])
    ]);

    await pipeline({ $: document.$ });

    expect(document.$('.remove-me').length).toBe(0);
    expect(document.$('article').attr('class')).toBeUndefined();
    expect(document.$('p').attr('style')).toBeUndefined();
  });
});
