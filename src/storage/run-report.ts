import { validateRelativePath, writeContainedText } from './safe-path.js';

/** 运行诊断与抓取成功与否无关，失败也必须保留。 */
export async function writeRunDiagnostic(outputDir: string, name: 'run-report.json' | 'run-summary.json', value: unknown, docId?: string): Promise<void> {
  if (docId !== undefined) validateRelativePath(docId, false);
  await writeContainedText(outputDir, docId ? `${docId}/${name}` : name, JSON.stringify(value, null, 2));
}
