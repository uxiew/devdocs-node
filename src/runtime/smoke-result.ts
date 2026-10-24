/** smoke 解析 CLI 摘要时不能将缺失、残缺或错误文档的报告当作成功。 */
export function isSuccessfulSmokeSummary(value: unknown, docId: string): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const summary = value as Record<string, unknown>;
  if (summary.docId !== docId || summary.ok !== true || summary.failureCount !== 0 ||
      !Number.isInteger(summary.pageCount) || (summary.pageCount as number) <= 0 ||
      !Array.isArray(summary.failures) || summary.failures.length !== 0) return false;
  const validation = summary.validation;
  if (typeof validation !== 'object' || validation === null) return false;
  const result = validation as Record<string, unknown>;
  return result.ok === true && Array.isArray(result.checks) && result.checks.length > 0 &&
    result.checks.every(check => typeof check === 'object' && check !== null &&
      typeof check.name === 'string' && check.ok === true);
}
