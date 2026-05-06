import type { CheerioAPI } from 'cheerio';
import type Doc from '../core/Doc';
import type Entry from '../core/Entry';
import type { Options } from './options';

export type FilterFunc = (
  this: Doc,
  resultFromLast: any,
  $: CheerioAPI,
  ...args: any[]
) => any;

export type EntryClass = new (args: Options) => Entry;

export type FilterContext = Doc;
