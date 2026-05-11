import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const DATE_FNS_RELEASE = '2.29.2';
const META_URL = `https://unpkg.com/date-fns@${DATE_FNS_RELEASE}/?meta`;
const PACKAGE_BASE_URL = `https://unpkg.com/date-fns@${DATE_FNS_RELEASE}/`;
const RAW_DOCS_BASE_URL = `https://raw.githubusercontent.com/date-fns/date-fns/v${DATE_FNS_RELEASE}/docs/`;
const GITHUB_RELEASE_URL = 'https://api.github.com/repos/date-fns/date-fns/releases/latest';
const GENERAL_DOC_FILES = [
  'esm.md',
  'fp.md',
  'gettingStarted.md',
  'i18n.md',
  'i18nContributionGuide.md',
  'release.md',
  'timeZones.md',
  'unicodeTokens.md',
  'upgradeGuide.md',
  'webpack.md'
];
const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-date-fns-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('dateFnsDefinition', () => {
  it('should build docs markdown and function pages like the original FileScraper', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('date-fns');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('date-fns doc definition is not registered');
    }

    const htmlByUrl = new Map<string, string>([
      [
        META_URL,
        JSON.stringify({
          files: [
            { path: '/addDays/index.js', type: 'text/javascript' },
            { path: '/format/index.js', type: 'text/javascript' },
            { path: '/fp/addDays/index.js', type: 'text/javascript' },
            { path: '/locale/en-US/index.js', type: 'text/javascript' },
            { path: '/_lib/toInteger/index.js', type: 'text/javascript' }
          ]
        })
      ],
      [
        `${PACKAGE_BASE_URL}addDays/index.js`,
        [
          '/**',
          ' * @name addDays',
          ' * @category Day Helpers',
          ' * @summary Add the specified number of days to the given date.',
          ' *',
          ' * @description',
          ' * Add the specified number of days to the given date.',
          ' *',
          ' * @param {Date|Number} date - the date to be changed',
          ' * @param {Number} amount - the amount of days to be added',
          ' * @returns {Date} - the new date with the days added',
          ' * @throws {TypeError} - 2 arguments required',
          ' *',
          ' * @example',
          ' * // Add 10 days to 1 September 2014:',
          ' * const result = addDays(new Date(2014, 8, 1), 10)',
          ' * //=> Thu Sep 11 2014 00:00:00',
          ' */',
          'export default function addDays() {}'
        ].join('\n')
      ],
      [
        `${PACKAGE_BASE_URL}format/index.js`,
        [
          '/**',
          ' * @name format',
          ' * @category Common Helpers',
          ' * @summary Format the date.',
          ' *',
          ' * @description',
          ' * Return the formatted date string.',
          ' *',
          ' * @param {Date|Number} date - the original date',
          ' * @param {String} format - the string of tokens',
          ' * @returns {String} the formatted date string',
          ' */',
          'export default function format() {}'
        ].join('\n')
      ]
    ]);

    for (const file of GENERAL_DOC_FILES) {
      const title = file === 'gettingStarted.md' ? 'Getting Started' : file.replace(/\.md$/u, '');
      htmlByUrl.set(`${RAW_DOCS_BASE_URL}${file}`, [`# ${title}`, '', 'General date-fns docs.'].join('\n'));
    }

    const fetcher: Fetcher = {
      /**
       * @description 返回 date-fns fixture。
       * @param url 请求 URL。
       * @returns fixture 文本。
       */
      async fetchText(url: string): Promise<string> {
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 返回 date-fns release fixture。
       * @param url 请求 URL。
       * @returns fixture JSON。
       */
      async fetchJson<T>(url: string): Promise<T> {
        if (url !== GITHUB_RELEASE_URL) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return { tag_name: `v${DATE_FNS_RELEASE}` } as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'date-fns', 'index.json'), 'utf8')) as SearchEntry[];
    const addDaysPage = await readFile(path.join(outputDir, 'date-fns', 'pages', 'addDays.html'), 'utf8');
    const gettingStartedPage = await readFile(path.join(outputDir, 'date-fns', 'pages', 'index.html'), 'utf8');

    expect(report.pageCount).toBe(12);
    expect(report.failureCount).toBe(0);
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Getting Started', path: 'index', type: 'General' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'addDays', path: 'addDays', type: 'Day Helpers' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'format', path: 'format', type: 'Common Helpers' }));
    expect(entries).not.toContainEqual(expect.objectContaining({ path: 'fp/addDays' }));
    expect(addDaysPage).toContain('<h1>addDays</h1>');
    expect(addDaysPage).toContain('<h2>Description</h2>');
    expect(addDaysPage).toContain('<h2>Arguments</h2>');
    expect(addDaysPage).toContain('data-language="javascript"');
    expect(addDaysPage).toContain('2 arguments required');
    expect(gettingStartedPage).toContain('<h1 id="getting-started">Getting Started</h1>');
  });
});
