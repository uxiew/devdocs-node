import containerFilter from './container';
import cleanHTMLFilter from './clean_html';
import normalizeFilter from './normalize';
import internalUrlsFilter from './internal_urls';
import emailFilter from './email';
import iframeFilter from './iframe';

// ---image---
import imageFilter from './image';

// ---text---
import innerHTMLFilter from './inner_html';
import cleanTextFilter from './clean_text';
import attributionFilter from './attribution';

export {
  containerFilter,
  cleanHTMLFilter,
  normalizeFilter,
  internalUrlsFilter,
  // ---image---
  // -----text-----
  cleanTextFilter,
  innerHTMLFilter,
  attributionFilter
};
