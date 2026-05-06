import type { StructuredContentOptions } from './domain/contracts.js';

/**
 * @description 从 CLI 参数中读取数字选项。
 * @param args CLI 参数。
 * @param flag 选项名前缀。
 * @param defaultValue 默认值。
 * @returns 解析后的正整数。
 */
export function readNumberOption(
  args: string[],
  flag: string,
  defaultValue: number
): number {
  const option = args.find((arg) => arg.startsWith(`${flag}=`));

  if (!option) {
    return defaultValue;
  }

  const value = Number(option.split('=')[1]);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid value for ${flag}: ${option.split('=')[1]}`);
  }

  return value;
}

/**
 * @description 读取字符串选项。
 * @param args CLI 参数。
 * @param flag 选项名前缀。
 * @returns 选项值。
 */
export function readStringOption(args: string[], flag: string): string | undefined {
  return args.find((arg) => arg.startsWith(`${flag}=`))?.split('=')[1];
}

/**
 * @description 判断是否显式关闭标题上下文。
 * @param args CLI 参数。
 * @returns 是否关闭标题上下文。
 */
export function readDisabledFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

/**
 * @description 解析 structured 输出相关配置。
 * @param args CLI 参数。
 * @returns structured 配置。
 */
export function readStructuredOptions(args: string[]): StructuredContentOptions {
  return {
    maxChars: readNumberOption(args, '--max-chars', 1200),
    maxParagraphs: readNumberOption(args, '--max-paragraphs', 4),
    maxTokens: readNumberOption(args, '--max-tokens', 320),
    includeHeadingContext: !readDisabledFlag(args, '--no-heading-context')
  };
}
