import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { djangoDefinition } from '../src/scrapers/django.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-django-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Django/Sphinx fixture 页面。
 * @param title 页面标题。
 * @param body 主内容 HTML。
 * @returns 完整 HTML。
 */
function createDjangoPage(title: string, body: string): string {
  return [
    '<html>',
    `<head><meta name="description" content="${title} docs"></head>`,
    '<body><div id="bd">',
    `<h1>${title}<a class="headerlink" href="#"></a></h1>`,
    body,
    '</div></body></html>'
  ].join('');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('djangoDefinition', () => {
  it('should crawl Django Sphinx pages, clean console blocks and collect API entries', async () => {
    const outputDir = await createTempDir();
    const htmlByUrl = new Map<string, string>([
      [
        'https://docs.djangoproject.com/',
        '<html><body><ul id="doc-versions"><li class="current"><span><strong>6.0</strong></span></li></ul></body></html>'
      ],
      [
        'https://docs.djangoproject.com/en/6.0/',
        createDjangoPage(
          'Django documentation',
          [
            '<a href="intro/tutorial01.html">Tutorial</a>',
            '<a href="topics/db/queries/">Queries</a>',
            '<a href="ref/models/querysets.html">QuerySets</a>',
            '<a href="ref/settings.html">Settings</a>',
            '<a href="faq/install.html">FAQ</a>',
            '<a href="_static/style.css">Static</a>'
          ].join('')
        )
      ],
      [
        'https://docs.djangoproject.com/en/6.0/intro/tutorial01/',
        createDjangoPage(
          'Writing your first Django app, part 1 ¶',
          [
            '<div class="console-block"><input><label>copy</label><section><pre>python manage.py runserver</pre></section></div>',
            '<a href="../../topics/db/queries.html">Queries</a>'
          ].join('')
        )
      ],
      [
        'https://docs.djangoproject.com/en/6.0/topics/db/queries/',
        createDjangoPage(
          'Making queries',
          [
            '<div class="highlight-python"><pre><span>Entry.objects.all()</span></pre></div>',
            '<dl class="method"><dt id="django.db.models.query.QuerySet.filter">filter()</dt><dd>Filter rows.</dd></dl>',
            '<dl class="class"><dt id="django.contrib.auth.models.User">User</dt><dd>User model.</dd></dl>'
          ].join('')
        )
      ],
      [
        'https://docs.djangoproject.com/en/6.0/ref/models/querysets/',
        createDjangoPage(
          'QuerySet API reference',
          '<dl class="function"><dt id="django.shortcuts.render">render()</dt><dd>Render a template.</dd></dl>'
        )
      ],
      [
        'https://docs.djangoproject.com/en/6.0/ref/settings/',
        createDjangoPage(
          'Settings',
          '<span id="std:setting-INSTALLED_APPS"></span><h3>INSTALLED_APPS ¶</h3>'
        )
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回指定 Django fixture 页面。
       * @param url 页面 URL。
       * @returns 页面 HTML。
       */
      async fetchText(url: string): Promise<string> {
        fetchedUrls.push(url);
        const html = htmlByUrl.get(url);

        if (!html) {
          throw new Error(`Unexpected URL: ${url}`);
        }

        return html;
      },
      /**
       * @description Django fixture 不需要 JSON 请求。
       */
      async fetchJson<T>(): Promise<T> {
        throw new Error('fetchJson should not be called');
      }
    };

    const report = await runDoc({
      doc: djangoDefinition,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const tutorialPage = await readFile(
      path.join(outputDir, 'django', 'pages', 'intro', 'tutorial01.html'),
      'utf8'
    );
    const queriesPage = await readFile(
      path.join(outputDir, 'django', 'pages', 'topics', 'db', 'queries.html'),
      'utf8'
    );
    const indexContent = await readFile(path.join(outputDir, 'django', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'django', 'manifest.json'), 'utf8');

    expect(report.pageCount).toBe(5);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://docs.djangoproject.com/en/6.0/faq/install/');
    expect(tutorialPage).toContain('python manage.py runserver');
    expect(tutorialPage).not.toContain('<input');
    expect(tutorialPage).not.toContain('<label');
    expect(tutorialPage).toContain('href="../topics/db/queries.html"');
    expect(queriesPage).toContain('data-language="python"');
    expect(indexContent).toContain('"name": "db.models.query.QuerySet.filter()"');
    expect(indexContent).toContain('"type": "django.db.models"');
    expect(indexContent).toContain('"name": "auth.models.User"');
    expect(indexContent).toContain('"type": "django.contrib.auth"');
    expect(indexContent).toContain('"name": "shortcuts.render()"');
    expect(indexContent).toContain('"name": "settings.INSTALLED_APPS"');
    expect(indexContent).toContain('"type": "settings"');
    expect(manifestContent).toContain('"version": "6.0"');
  });
});
