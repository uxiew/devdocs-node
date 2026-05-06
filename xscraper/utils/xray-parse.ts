import filter_parser from 'format-parser';

const rselector = /^([^@]*)(?:@\s*([\w-_:]+))?$/;
const rfilters = /\s*\|(?!=)\s*/;

interface Filter {
  name: string;
  args: [];
}

export interface ParseResult {
  selector: string;
  attribute: string;
  filters: Filter[];
}

/**
 * Initialize `parse`
 *
 * @param {String}
 * @return {Object}
 */

export default function parse(str: string): ParseResult {
  const filters = str.split(rfilters);
  const z = filters.shift();
  const m = z!.match(rselector) || [];

  return {
    selector: m[1] ? m[1].trim() : m[1],
    attribute: m[2],
    filters: filters.length ? filter_parser(filters.join('|')) : []
  };
}
