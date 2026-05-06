import { strip } from '../utils/func';
import { defineFilter } from '../utils/helper';

export default defineFilter(function cleanText() {
  const { options } = this;
  let html = this.html;

  const EMPTY_NODES_RGX =
    /<(?!td|th|iframe|mspace)(\w+)[^>]*>[[:space:]]*<\/\1>/gm;

  if (options['clean_text']) return this.setContent(html);
  strip(html);

  html = html.replace(EMPTY_NODES_RGX, '');
  this.setContent(html);
});
