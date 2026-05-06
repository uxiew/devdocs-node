import cleanFilter from './filters';
import JSEntry from './entries';
import MDN from '../mdn';

export default class JavaScript extends MDN {
  constructor() {
    super();

    this.html_filters.push(cleanFilter, JSEntry);

    this.options.name = 'JavaScript';
    this.options.base_url =
      'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/';

    //   # Don't want
    this.options['skip'] = [
      'Methods_Index',
      '/Properties_Index',
      '/Operators/Legacy_generator_function',
      '/Statements/Legacy_generator_function',
      //# Duplicates
      ...['/Global_Objects', '/Operators', '/Statements']
    ];

    this.options['skip_patterns'] = [
      /additional_examples/i,
      /noSuchMethod/i,
      /Deprecated_and_obsolete_features/
    ];

    this.options['replace_paths'] = {
      '/template_strings': '/Template_literals',
      '/Functions_and_function_scope/Strict_mode': '/Strict_mode'
    };

    this.options['fix_urls'] = (url: string) => {
      [
        'https://developer.mozilla.org/en-US/docs/JavaScript/Reference',
        'https://developer.mozilla.org/en/JavaScript/Reference',
        'https://developer.mozilla.org/En/Core_JavaScript_1.5_Reference',
        'https://developer.mozilla.org/en/Core_JavaScript_1.5_Reference'
      ].forEach((val) => {
        url = url.replace(val, this.options.base_url);
      });

      url = url.replace('/Operators/Special/', '/Operators/');
      url = url.replace('Destructing_assignment', 'Destructuring_assignment');
      url = url.replace('/Functions_and_function_scope', '/Functions');
      url = url.replace('Array.prototype.values()', 'values');
      url = url.replace('%2A', '*');
      url = url.replace('%40', '@');

      return url;
    };
  }
}
