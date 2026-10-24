import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { MetaArtifact } from '../../domain/contracts.js';
import { isManifest, isMeta, isSearchIndex, readOptionalArtifact } from '../artifact-json.js';
import { hasFileErrorCode, inspectContainedDirectory, readContainedBuffer, validateRelativePath, writeContainedText } from '../safe-path.js';

export const SNAPSHOT_FILE = '.snapshot.json';
interface SnapshotReceipt {
  formatVersion: 1;
  docId: string;
  buildId: string;
  files: Record<string, string>;
}
const diagnostics = new Set(['run-report.json', 'run-summary.json']);

function isReceipt(value: unknown): value is SnapshotReceipt {
  if (typeof value !== 'object' || value === null) return false;
  const receipt = value as Partial<SnapshotReceipt>;
  return receipt.formatVersion === 1 && typeof receipt.docId === 'string' &&
    typeof receipt.buildId === 'string' && /^[a-f0-9-]{36}$/.test(receipt.buildId) &&
    typeof receipt.files === 'object' && receipt.files !== null && !Array.isArray(receipt.files) &&
    Object.values(receipt.files).every(hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash));
}

async function inventory(root: string, docId: string): Promise<Record<string, string>> {
  await inspectContainedDirectory(root, docId);
  const files: Record<string, string> = Object.create(null);
  async function visit(relative: string): Promise<void> {
    const entries = await readdir(path.join(root, docId, relative), { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) throw new Error(`Refusing symbolic link in snapshot: ${name}`);
      if (!relative && (name === SNAPSHOT_FILE || diagnostics.has(name))) continue;
      if (entry.isDirectory()) { await visit(name); continue; }
      if (!entry.isFile()) throw new Error(`Invalid snapshot file: ${name}`);
      validateRelativePath(name);
      files[name] = createHash('sha256').update(await readContainedBuffer(root, `${docId}/${name}`)).digest('hex');
    }
  }
  await visit('');
  return files;
}

async function validateContent(root: string, docId: string, buildId: string, files: Record<string, string>): Promise<MetaArtifact> {
  const [manifest, meta, index] = await Promise.all([
    readOptionalArtifact(root, `${docId}/manifest.json`, isManifest),
    readOptionalArtifact(root, `${docId}/meta.json`, isMeta),
    readOptionalArtifact(root, `${docId}/index.json`, isSearchIndex)
  ]);
  if (!manifest || !meta || !index || manifest.id !== docId || manifest.buildId !== buildId ||
      manifest.pageCount <= 0 || manifest.entryCount !== index.length) throw new Error(`Incomplete snapshot: ${docId}`);
  if (manifest.sourceVersionOrigin !== undefined &&
      (manifest.sourceVersion !== manifest.version || manifest.sourceVersion !== meta.release)) {
    throw new Error(`Snapshot source version mismatch: ${docId}`);
  }
  const html = Object.keys(files).filter(name => name.startsWith('pages/') && name.endsWith('.html'));
  if (html.length !== manifest.pageCount || html.some(name =>
    !files[name.slice(0, -5) + '.md'] || !files[name.slice(0, -5) + '.sections.json'])) {
    throw new Error(`Snapshot page set mismatch: ${docId}`);
  }
  return meta;
}

export async function createSnapshotReceipt(root: string, docId: string, buildId: string): Promise<void> {
  const files = await inventory(root, docId);
  await validateContent(root, docId, buildId, files);
  await writeContainedText(root, `${docId}/${SNAPSHOT_FILE}`, JSON.stringify({ formatVersion: 1, docId, buildId, files }, null, 2));
}

/** 没有完成凭据的旧目录可继续读取，但不能自动被认定为成功安装。 */
export async function readCommittedSnapshot(root: string, docId: string): Promise<{ meta: MetaArtifact; buildId: string } | null> {
  validateRelativePath(docId, false);
  const receipt = await readOptionalArtifact(root, `${docId}/${SNAPSHOT_FILE}`, isReceipt);
  if (!receipt) return null;
  if (receipt.docId !== docId) throw new Error(`Snapshot identity mismatch: ${docId}`);
  const files = await inventory(root, docId);
  const names = Object.keys(files).sort();
  if (JSON.stringify(names) !== JSON.stringify(Object.keys(receipt.files).sort()) ||
      names.some(name => files[name] !== receipt.files[name])) throw new Error(`Snapshot checksum mismatch: ${docId}`);
  return { meta: await validateContent(root, docId, receipt.buildId, files), buildId: receipt.buildId };
}

export async function existingDocDirectory(root: string, docId: string): Promise<string | null> {
  try { return await inspectContainedDirectory(root, docId); }
  catch (error) { if (hasFileErrorCode(error, 'ENOENT')) return null; throw error; }
}
