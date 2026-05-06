import { defineFilter } from '../utils/helper';
import htmlEncodingSniffer from 'html-encoding-sniffer-xs';
import iconv from 'iconv-lite';

/**
 * List of dangerous HTML character encoding labels.
 *
 * @type {Array<string>}
 */
const htmlDangerousEncodings = [
  'hz-gb-2312',
  'csiso2022kr',
  'csiso2022jp',
  'iso-2022-jp',
  'iso-2022-cn',
  'iso-2022-cn-ext',
  'iso-2022-kr',
  'utf-16be',
  'utf-16le'
];

export default defineFilter(function innerHTMLFilter() {
  let html = this.html;

  if (htmlDangerousEncodings.includes(htmlEncodingSniffer(html))) {
    html = iconv.decode(Buffer.from(html), 'utf-8');
  }

  return this.setContent(html);
});
