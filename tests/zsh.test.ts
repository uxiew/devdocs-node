import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const ZSH_ROOT_URL = 'https://zsh.sourceforge.io/Doc/Release/';
const ZSH_VERSION_URL = 'https://zsh.sourceforge.io/Doc/Release';
const tempDirs: string[] = [];

/**
 * @description 创建 Zsh 测试输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-zsh-'));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('zshDefinition', () => {
  it('should crawl split Zsh manual pages and collect section/function entries', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('zsh');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('zsh doc definition is not registered');
    }

    const pages = new Map<string, string>([
      [ZSH_VERSION_URL, '<html><body>Zsh version 5.9.0, released for tests.</body></html>'],
      [
        ZSH_ROOT_URL,
        [
          '<html><body><h1>The Z Shell Manual</h1>',
          '<a href="Shell-Builtin-Commands.html#Shell-Builtin-Commands">Shell Builtin Commands</a>',
          '<a href="Zsh-Modules.html#Zsh-Modules">Zsh Modules</a>',
          '<a href="Calendar-Function-System.html#Calendar-Function-System">Calendar Function System</a>',
          '<a href="zsh_toc.html#SEC_Contents">Contents</a>',
          '<a href="Concept-Index.html#Concept-Index">Concept Index</a>',
          '<a href="Introduction.html#Introduction">Introduction</a>',
          '</body></html>'
        ].join('')
      ],
      [
        'https://zsh.sourceforge.io/Doc/Release/Shell-Builtin-Commands.html',
        [
          '<html><body>',
          '<table class="header"><tr><td>header</td></tr></table><table class="menu"><tr><td>menu</td></tr></table><hr>',
          '<h1 class="chapter">17 Shell Builtin Commands</h1>',
          '<a name="Precommand-Modifiers-1"></a><h2 class="section">17.1 Precommand Modifiers</h2>',
          '<a name="precommand-anchor"></a><p>Modifier details.</p>',
          '<dl>',
          '<dt><tt>-</tt> <var>simple command</var></dt><dd><p>dash command.</p><a name="index-_002e"></a></dd>',
          '<dt><tt>.</tt> <var>file</var></dt><dd><p>dot command.</p><a name="index-_003a"></a></dd>',
          '<dt><tt>:</tt> [ <var>arg</var> ... ]</dt><dd><p>colon command.</p><a name="index-alias"></a></dd>',
          '<dt><tt>alias</tt> [ <var>name</var> ... ]</dt><dd><p>alias command.</p></dd>',
          '</dl>',
          '</body></html>'
        ].join('')
      ],
      [
        'https://zsh.sourceforge.io/Doc/Release/Zsh-Modules.html',
        [
          '<html><body>',
          '<h1 class="chapter">22 Zsh Modules</h1>',
          '<a name="Description-4"></a><h2 class="section">22.1 Description</h2>',
          '<a name="The-zsh_002fattr-Module-1"></a><h2 class="section">22.2 The zsh/attr Module</h2>',
          '<p>Module docs.</p>',
          '</body></html>'
        ].join('')
      ],
      [
        'https://zsh.sourceforge.io/Doc/Release/Calendar-Function-System.html',
        [
          '<html><body>',
          '<h1 class="chapter">26 Calendar Function System</h1>',
          '<a name="Calendar-Basics-1"></a><h2 class="section">26.1 Calendar Basics</h2>',
          '<p>Calendar docs.</p>',
          '</body></html>'
        ].join('')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Zsh manual fixture。
       * @param url 请求 URL。
       * @returns fixture HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = pages.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description 该 scraper 不需要 JSON。
       * @param url 请求 URL。
       */
      async fetchJson<T>(url: string): Promise<T> {
        throw new Error(`Unexpected JSON URL: ${url}`);
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });
    const entries = JSON.parse(await readFile(path.join(outputDir, 'zsh', 'index.json'), 'utf8')) as SearchEntry[];
    const builtinsPage = await readFile(path.join(outputDir, 'zsh', 'pages', 'Shell-Builtin-Commands.html'), 'utf8');

    expect(report.pageCount).toBe(4);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://zsh.sourceforge.io/Doc/Release/zsh_toc.html');
    expect(fetchedUrls).not.toContain('https://zsh.sourceforge.io/Doc/Release/Concept-Index.html');
    expect(fetchedUrls).not.toContain('https://zsh.sourceforge.io/Doc/Release/Introduction.html');
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Shell Builtin Commands', path: 'Shell-Builtin-Commands', type: 'Shell Builtin Commands' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Precommand Modifiers', path: 'Shell-Builtin-Commands#Precommand-Modifiers-1', type: 'Shell Builtin Commands' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: '. (Shell Builtin Commands)', path: 'Shell-Builtin-Commands#index-_002e', type: 'Shell Builtin Commands' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: ': (Shell Builtin Commands)', path: 'Shell-Builtin-Commands#index-_003a', type: 'Shell Builtin Commands' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'alias', path: 'Shell-Builtin-Commands#index-alias', type: 'Shell Builtin Commands' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'zsh/attr Module', path: 'Zsh-Modules#The-zsh_002fattr-Module-1', type: 'Zsh Modules' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Calendar Basics (Calendar)', path: 'Calendar-Function-System#Calendar-Basics-1', type: 'Calendar Function System' }));
    expect(builtinsPage).toContain('<h1 class="chapter">Shell Builtin Commands</h1>');
    expect(builtinsPage).toContain('<h2 class="section">Precommand Modifiers</h2>');
    expect(builtinsPage).toContain('<p id="precommand-anchor">Modifier details.</p>');
    expect(builtinsPage).not.toContain('<table class="header"');
    expect(builtinsPage).not.toContain('<table class="menu"');
    expect(builtinsPage).not.toContain('<hr>');
  });
});
