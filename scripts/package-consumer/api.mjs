import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as api from 'devdocs-node';

// 与源码测试共用固定导出清单，而不是拿当前源码的导出来充当预期值。
const expected = JSON.parse(await readFile(new URL('./public-exports.json', import.meta.url), 'utf8'));
assert.deepEqual(Object.keys(api).sort(), expected);
assert.equal(api.htmlToMarkdown('<h1>Hello</h1>'), '# Hello\n');
assert.ok(api.listDocs().length > 0);
await assert.rejects(import('devdocs-node/dist/index.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });

await mkdir('mirror');
await writeFile('mirror/index.html', '<article><h1>Home</h1><a href="guide.html">Guide</a></article>');
await writeFile('mirror/guide.html', '<article><h1>Guide</h1><p>Offline package consumer</p></article>');
const doc = api.createRuleBasedDocDefinition({
  id: 'package-fixture', name: 'Package Fixture', sourceVersion: '1.0.0',
  baseUrl: 'https://package.invalid/', startUrls: ['https://package.invalid/'],
  transform: { container: 'article' }, discoverLinkSelector: 'a[href]'
});
const report = await api.runDoc({
  doc,
  fetcher: new api.LocalFileFetcher({ baseUrl: doc.baseUrl, sourceDir: 'mirror' }),
  writer: new api.FileArtifactWriter('output')
});
assert.equal(report.pageCount, 2);
assert.equal(report.failureCount, 0);
assert.equal(report.build?.status, 'committed');
assert.equal((await api.readManifest('output', doc.id)).sourceVersion, '1.0.0');
assert.match(await readFile('output/package-fixture/pages/guide.md', 'utf8'), /Offline package consumer/);
console.log(`Packaged API: ${expected.length} exports, offline two-page snapshot passed`);
