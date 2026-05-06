import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalFileFetcher } from '../src/fetcher/local-file-fetcher.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时目录。
 * @returns 临时目录路径。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-local-fetcher-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('LocalFileFetcher', () => {
  it('should read html and json content from a local mirror directory', async () => {
    const sourceDir = await createTempDir();
    await mkdir(path.join(sourceDir, 'guide'), { recursive: true });
    await writeFile(path.join(sourceDir, 'index.html'), '<article>Home</article>', 'utf8');
    await writeFile(path.join(sourceDir, 'guide', 'index.html'), '<article>Guide</article>', 'utf8');
    await writeFile(
      path.join(sourceDir, 'meta.json'),
      JSON.stringify({ version: '1.0.0' }),
      'utf8'
    );

    const fetcher = new LocalFileFetcher({
      baseUrl: 'http://localhost/docs/',
      sourceDir
    });

    await expect(fetcher.fetchText('http://localhost/docs/')).resolves.toContain('Home');
    await expect(fetcher.fetchText('http://localhost/docs/guide/')).resolves.toContain('Guide');
    await expect(fetcher.fetchJson<{ version: string }>('http://localhost/docs/meta.json')).resolves.toEqual({
      version: '1.0.0'
    });
  });

  it('should reject urls outside baseUrl and report missing files', async () => {
    const sourceDir = await createTempDir();
    await writeFile(path.join(sourceDir, 'index.html'), '<article>Home</article>', 'utf8');

    const fetcher = new LocalFileFetcher({
      baseUrl: 'http://localhost/docs/',
      sourceDir
    });

    await expect(fetcher.fetchText('http://example.com/docs/')).rejects.toThrow(
      'URL is outside local baseUrl'
    );
    await expect(fetcher.fetchText('http://localhost/docs/missing.html')).rejects.toThrow(
      'Local file not found'
    );
  });
});
