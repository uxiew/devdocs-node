import type { UpdateCheckReport, UpdateCheckResult } from './check-updates.js';

/**
 * @description 更新报告输出格式。
 */
export type UpdateReportFormat = 'text' | 'markdown' | 'json';

/**
 * @description 按状态分组更新结果。
 * @param results 结果列表。
 * @returns 分组映射。
 */
function groupResults(results: UpdateCheckResult[]): Map<string, UpdateCheckResult[]> {
  const groups = new Map<string, UpdateCheckResult[]>();

  for (const result of results) {
    const bucket = groups.get(result.status) ?? [];
    bucket.push(result);
    groups.set(result.status, bucket);
  }

  return groups;
}

/**
 * @description 计算列宽。
 * @param rows 表格行。
 * @returns 各列宽度。
 */
function getColumnWidths(rows: string[][]): number[] {
  const widths: number[] = [];

  for (const row of rows) {
    row.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, cell.length);
    });
  }

  return widths;
}

/**
 * @description 生成简单文本表格。
 * @param title 表格标题。
 * @param headings 列头。
 * @param rows 行数据。
 * @returns 文本表格。
 */
function toTextTable(title: string, headings: string[], rows: string[][]): string {
  const allRows = [headings, ...rows];
  const widths = getColumnWidths(allRows);
  const renderRow = (row: string[]) =>
    row.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join(' | ');
  const separator = widths.map((width) => '-'.repeat(width)).join('-|-');

  return [title, renderRow(headings), separator, ...rows.map(renderRow)].join('\n');
}

/**
 * @description 生成 markdown 表格。
 * @param title 表格标题。
 * @param headings 列头。
 * @param rows 行数据。
 * @returns markdown 片段。
 */
function toMarkdownTable(title: string, headings: string[], rows: string[][]): string {
  const separator = headings.map(() => '---').join(' | ');
  return [
    `### ${title}`,
    '',
    headings.join(' | '),
    separator,
    ...rows.map((row) => row.join(' | '))
  ].join('\n');
}

/**
 * @description 将更新报告格式化为指定格式。
 * @param report 更新检查报告。
 * @param format 输出格式。
 * @returns 格式化后的文本。
 */
export function formatUpdateReport(
  report: UpdateCheckReport,
  format: UpdateReportFormat = 'text'
): string {
  if (format === 'json') {
    return JSON.stringify(report, null, 2);
  }

  const groups = groupResults(report.results);
  const sections: string[] = [];

  for (const [status, results] of groups) {
    const headings = ['Documentation', 'Current', 'Latest', 'Reason'];
    const rows = results.map((result) => [
      result.name,
      result.currentVersion ?? '-',
      result.latestVersion ?? '-',
      result.reason ?? '-'
    ]);

    sections.push(
      format === 'markdown'
        ? toMarkdownTable(`${status} (${results.length})`, headings, rows)
        : toTextTable(`${status} (${results.length})`, headings, rows)
    );
  }

  const header =
    format === 'markdown'
      ? `## Update Report\n\n- Started: ${report.startedAt}\n- Finished: ${report.finishedAt}\n`
      : `Update Report\nStarted: ${report.startedAt}\nFinished: ${report.finishedAt}`;

  return [header, ...sections].join(format === 'markdown' ? '\n\n' : '\n\n');
}
