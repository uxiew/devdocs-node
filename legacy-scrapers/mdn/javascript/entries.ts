import Entry from '../../../core/Entry';
import { remove } from '../../../utils/func';

const TYPES = [
  'Array',
  'ArrayBuffer',
  'Atomics',
  'Boolean',
  'DataView',
  'Date',
  'Function',
  'Generator',
  'Intl',
  'JSON',
  'Map',
  'Math',
  'Number',
  'Object',
  'PluralRules',
  'Promise',
  'Reflect',
  'RegExp',
  'Set',
  'SharedArrayBuffer',
  'SIMD',
  'String',
  'Symbol',
  'TypedArray',
  'WeakMap',
  'WeakSet'
];
const INTL_OBJECTS = ['Collator', 'DateTimeFormat', 'NumberFormat'];

export default class extends Entry {
  get_name() {
    if (this.slug.startsWith('Global_Objects/')) {
      let [name, method, rest] = remove(this.slug, 'Global_Objects/').split(
        '/'
      );

      if (INTL_OBJECTS.includes(name)) name = 'Intl.' + name;
      if (this.html.includes(`SIMD.${name}`)) name = 'SIMD.' + name;

      if (method) {
        if (method === method.toUpperCase() || method === 'NaN') {
          name += '.' + rest ? [method, rest].join('.') : method;
        } else {
          method = method[0].toLowerCase() + method.slice(1); // e.g. Trim => trim
        }
      }
      if (!name.includes('.prototype')) {
        const path = name.split('.');
        // if (
        //   ((node = at_css('.syntaxbox') || at_css('code')) &&
        //     new RegExp(`(?:\\s|\\A)[a-z\\_][a-zA-Z\\_]+\\.${path.at(-1)}`).test(
        //       node.content
        //     )) ||
        //   ((node = at_css('.standard-table')) &&
        //     new RegExp(`\\.prototype[\\[\\.]${path.at(-1)}`).test(node.content))
        // ) {
        //   path[-2] = path.at(-2)[0].toLowerCase + path.at(-2).slice(1);
        //   name = path.join('.');
        // }
      }

      return name;
    } else {
      let name = '';
      [
        'Classes.',
        'Functions.',
        'Functions and function scope.',
        'Operators.',
        'Statements.'
      ].forEach((str) => {
        name = remove(this.name, str);
      });

      name = this.name
        .replace('Errors.', 'Errors: ')
        .replace('Strict mode.', 'Strict mode: ');

      return name;
    }
  }

  get_type() {
    if (this.slug.startsWith('Statements')) return 'Statements';
    if (this.slug.startsWith('Operators')) return 'Operators';
    if (this.slug.startsWith('Classes')) return 'Classes';
    if (this.slug.startsWith('Errors')) return 'Errors';
    if (
      this.slug.startsWith('Functions') ||
      this.slug.startsWith('GeneratorFunction') ||
      this.slug.startsWith('AsyncFunction')
    )
      return 'Functions';

    //developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/arguments
    https: if (this.slug.startsWith('Global_Objects')) {
      const [object, method] = remove(this.slug, 'Global_Objects/').split('/');
      if (object.endsWith('Error')) return 'Error';
      else if (INTL_OBJECTS.includes(object)) return 'Intl';
      else if (object.startsWith('SIMD')) return 'SIMD';
      else if (method || TYPES.includes(object)) return object;
      else return 'Global Objects';
    } else return 'Miscellaneous';
  }

  additional_entries() {
    return [];
  }

  include_default_entry() {
    return '';
  }
}
