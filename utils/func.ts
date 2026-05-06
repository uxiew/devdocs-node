// Copyright (c) 2022 ChandlerVer5
//
// This software is released under the MIT License.
// https://opensource.org/licenses/MIT
// hepler function from ruby (ruby-node)
// http://crookedneighbor.github.io/ruby-node/string.html#downcase

export function remove(str: string = '', replace: string | RegExp): string {
  return str.replace(replace, '');
}
/**
* 返回删除了前导和尾随空格的接收器副本。
  空白定义为以下任意字符：null、水平制表符、换行符、垂直制表符、换页符、回车符、空格。
"    hello    ".strip   #=> "hello"
"\tgood bye\r\n".strip   #=> "good bye"
"\x00\t\n\v\f\r ".strip #=> ""
"hello".strip           #=> "hello"
*/
export function strip(str: string) {
  return str?.trim().replace(/^[\s\n\uFEFF\xA0]+|[\s\n\uFEFF\xA0]+/gm, ' ');
}

export function to_i(num: string | number): number {
  num = num || this;
  return num as number;
}

export function uniq(arr: any[]) {
  const newArr: any[] = [];

  arr.forEach((item) => {
    if (!newArr.includes(item)) {
      newArr.push(item);
    }
  });
  return newArr;
}

export function insert(
  arr: (string | number)[],
  index: number,
  ...args: any[]
) {
  if (!Array.isArray(arr)) return;
  // @ts-ignore
  return (
    arr.splice(
      index < 0 ? index + 1 : index,
      0,
      ...(!Array.isArray(args) ? [args] : args)
    ),
    arr
  );
}

export function parameterize(str: string): string {
  return str.replace(/\s/, '-');
}

export function times(num: number, body: (i: number) => void): void {
  for (let i = 0; i < num; i++) body(i);
}

export function unless(test: boolean, then: Function) {
  if (!test) then();
}

export function casecmp(str1: string, str2: string) {
  return downcase(str1.trim()) === downcase(str2.trim()) ? 0 : -1;
}

export function chars(str: string) {
  str = str || this;
  return str.split('');
}

export function downcase(str: string) {
  return str.toLowerCase();
}

export function upcase(str: string) {
  str = str || this;
  return str.toUpperCase();
}

export function empty(str: string) {
  if (str === undefined) {
    // eslint-disable-line no-undefined
    str = this;
  }

  return str.length === 0;
}
