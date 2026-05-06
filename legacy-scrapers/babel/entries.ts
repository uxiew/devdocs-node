import Entry from '../../core/Entry';

const ENTRIES = {
  Usage: [
    'Options',
    'Plugins',
    'Config Files',
    'Compiler assumptions',
    '@babel/cli',
    '@babel/polyfill',
    '@babel/plugin-transform-runtime',
    '@babel/register'
  ],
  Presets: ['@babel/preset'],

  Tooling: [
    '@babel/parser',
    '@babel/core',
    '@babel/generator',
    '@babel/code-frame',
    '@babel/helper',
    '@babel/runtime',
    '@babel/template',
    '@babel/traverse',
    '@babel/types',
    '@babel/standalone'
  ]
};

export default class BebelEntry extends Entry {
  get_name() {
    return this.at_css('h1').text();
  }

  get_type() {
    for (const k in ENTRIES) {
      if (ENTRIES[k].some((val: string) => this.name.startsWith(val))) return k;
      if (this.subpath.includes('babel-plugin')) return 'Other Plugins';
    }
  }
}
