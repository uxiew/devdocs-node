import { afterEach, expect, it, vi } from 'vitest';
import { readDocMeta } from '../src/storage/docs-manifest.js';
import { readManifest } from '../src/storage/read-manifest.js';
import { readContainedText } from '../src/storage/safe-path.js';
import type * as SafePath from '../src/storage/safe-path.js';

vi.mock('../src/storage/safe-path.js', async importOriginal => ({
  ...await importOriginal<typeof SafePath>(),
  readContainedText: vi.fn()
}));
afterEach(() => vi.resetAllMocks());

it.each(['EACCES', 'EPERM', 'EIO'])('does not disguise %s as missing metadata', async code => {
  const error = Object.assign(new Error('synthetic filesystem error'), { code });
  vi.mocked(readContainedText).mockRejectedValue(error);
  await expect(readDocMeta('/fixture', 'doc')).rejects.toBe(error);
  await expect(readManifest('/fixture', 'doc')).rejects.toBe(error);
});
