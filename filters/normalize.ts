import { defineFilter } from '../utils/helper';

export default defineFilter(function (htmlContent: string) {
  const { options } = this;
  return htmlContent;
});
