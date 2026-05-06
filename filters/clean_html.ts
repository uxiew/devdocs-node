// 删除HTML注释，' <script> '， ' <style> '等不需要的内容。
// 过滤器的任务是在必要的地方清理HTML标记，并删除任何多余或不必要的东西。最后应该只保留核心文档。

import { defineFilter } from '../utils/helper';

// 删除空的节点
export default defineFilter(function cleanHTML() {
  // devdocs also remove button  by default，so...
  for (const node of this.css('script', 'style', 'link', 'button')) {
    node.remove();
  }

  for (const node of this.getTextCommentNodes()) {
    if (node[0].type === 'text') {
      if (
        node.parents('pre').length === 0 ||
        node.parents('code').length === 0 ||
        node.parents('.prism').length === 0
      )
        // if (!content.valid_encoding) continue;
        node.text(node.text().replace(/ +/gm, ' '));
    } else {
      // xpath('descendant::comment()').remove;
      node[0].type === 'comment' && node.remove();
    }
  }
});
