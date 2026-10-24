import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** 运行诊断与抓取成功与否无关，失败也必须保留。 */
export async function writeRunDiagnostic(outputDir: string, name: 'run-report.json' | 'run-summary.json', value: unknown): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  await writeFile(path.join(outputDir, name), JSON.stringify(value, null, 2), 'utf8');
}
