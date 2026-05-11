import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Fetcher, SearchEntry } from '../src/domain/contracts.js';
import { runDoc } from '../src/runtime/run-doc.js';
import { getDocDefinition } from '../src/scrapers/registry.js';
import { FileArtifactWriter } from '../src/storage/file-artifact-writer.js';

const tempDirs: string[] = [];

/**
 * @description 创建临时输出目录。
 * @returns 临时目录。
 */
async function createTempDir(): Promise<string> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'devdocs-node-kubernetes-'));
  tempDirs.push(tempDir);
  return tempDir;
}

/**
 * @description 创建 Kubernetes Docsy fixture 页面。
 * @param title 页面 h1 标题。
 * @param type 面包屑末级分类。
 * @param body `.td-content` 主体。
 * @returns 完整 HTML。
 */
function createKubernetesPage(title: string, type: string, body: string): string {
  return [
    '<html><head><meta name="description" content="Kubernetes API docs"></head><body>',
    '<nav aria-label="breadcrumb"><ol>',
    '<li class="breadcrumb-item"><a href="/docs/home/">Kubernetes Documentation</a></li>',
    `<li class="breadcrumb-item"><a href="/docs/reference/">${type}</a></li>`,
    `<li class="breadcrumb-item active">${title}</li>`,
    '</ol></nav>',
    '<nav class="td-sidebar-nav">',
    '<a class="td-sidebar-link" href="/docs/reference/kubernetes-api/common-definitions/object-meta/">ObjectMeta</a>',
    '<a class="td-sidebar-link" href="/docs/tasks/">Tasks</a>',
    '</nav>',
    '<main><div class="td-content">',
    `<h1>${title}</h1>`,
    body,
    '</div></main>',
    '</body></html>'
  ].join('');
}

/**
 * @description 读取 Kubernetes 输出页面。
 * @param outputDir 输出根目录。
 * @param pagePath 页面路径。
 * @returns 页面 HTML。
 */
async function readKubernetesPage(outputDir: string, pagePath: string): Promise<string> {
  return readFile(path.join(outputDir, 'kubernetes', 'pages', `${pagePath}.html`), 'utf8');
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('kubernetesDefinition', () => {
  it('should crawl Kubernetes API reference with original DevDocs filter semantics', async () => {
    const outputDir = await createTempDir();
    const doc = getDocDefinition('kubernetes');

    expect(doc).toBeDefined();

    if (!doc) {
      throw new Error('kubernetes doc definition is not registered');
    }

    const htmlByUrl = new Map<string, string>([
      ['https://api.github.com/repos/kubernetes/kubernetes/releases/latest', JSON.stringify({ tag_name: 'v1.36.0' })],
      [
        'https://kubernetes.io/docs/reference/kubernetes-api/',
        createKubernetesPage(
          'Kubernetes API',
          'Reference',
          [
            '<p><a href="/docs/reference/kubernetes-api/workload-resources/">Workload Resources</a></p>',
            '<p><a href="https://example.test/out-of-scope">External</a></p>',
            '<h2 id="Feedback">Feedback</h2>'
          ].join('')
        )
      ],
      [
        'https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/',
        createKubernetesPage(
          'Workload Resources',
          'Kubernetes API',
          [
            '<p><a href="/docs/reference/kubernetes-api/workload-resources/pod-v1/">Pod</a></p>',
            '<p><a href="/docs/reference/kubernetes-api/workload-resources/pod-v1/#PodSpec">Pod Spec duplicate</a></p>',
            '<p><a href="/docs/reference/kubernetes-api/workload-resources/deployment-v1/?view=1">Deployment</a></p>',
            '<p><a href="/docs/reference/kubernetes-api/service-resources/service-v1/">Service</a></p>'
          ].join('')
        )
      ],
      [
        'https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/pod-v1/',
        createKubernetesPage(
          'Pod',
          'Workload Resources',
          [
            '<h2 id="Pod">Pod</h2>',
            '<h2 id="PodSpec">PodSpec</h2>',
            '<p>Specification.</p>',
            '<h2 id="Container">Container</h2>',
            '<p><a href="/docs/reference/kubernetes-api/service-resources/service-v1/">Service</a></p>',
            '<h2 id="PodList">PodList</h2>',
            '<h2 id="Feedback">Feedback</h2>'
          ].join('')
        )
      ],
      [
        'https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/deployment-v1/',
        createKubernetesPage(
          'Deployment',
          'Workload Resources',
          [
            '<h2 id="Deployment">Deployment</h2>',
            '<h2 id="DeploymentSpec">DeploymentSpec</h2>',
            '<h2 id="Operations">Operations</h2>',
            '<h3 id="replaceDeploymentScale">replace scale</h3>',
            '<p>Operation details.</p>',
            '<h2 id="Feedback">Feedback</h2>'
          ].join('')
        )
      ],
      [
        'https://kubernetes.io/docs/reference/kubernetes-api/service-resources/service-v1/',
        createKubernetesPage('Service v1', 'Service Resources', '<h2 id="Service">Service</h2><h2 id="ServiceSpec">ServiceSpec</h2><h2 id="ServiceList">ServiceList</h2>')
      ],
      [
        'https://kubernetes.io/docs/reference/kubernetes-api/common-definitions/object-meta/',
        createKubernetesPage('ObjectMeta', 'Common Definitions', '<h2 id="ObjectMeta">ObjectMeta</h2>')
      ]
    ]);
    const fetchedUrls: string[] = [];
    const fetcher: Fetcher = {
      /**
       * @description 返回 Kubernetes fixture 页面。
       * @param url 页面 URL。
       * @returns HTML。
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
       * @description 返回 Kubernetes GitHub release fixture。
       * @param url JSON URL。
       * @returns JSON 数据。
       */
      async fetchJson<T>(url: string): Promise<T> {
        fetchedUrls.push(url);
        const json = htmlByUrl.get(url);

        if (!json) {
          throw new Error(`Unexpected JSON URL: ${url}`);
        }

        return JSON.parse(json) as T;
      }
    };

    const report = await runDoc({
      doc,
      fetcher,
      writer: new FileArtifactWriter(outputDir)
    });

    const podPage = await readKubernetesPage(outputDir, 'workload-resources/pod-v1');
    const deploymentPage = await readKubernetesPage(outputDir, 'workload-resources/deployment-v1');
    const indexContent = await readFile(path.join(outputDir, 'kubernetes', 'index.json'), 'utf8');
    const manifestContent = await readFile(path.join(outputDir, 'kubernetes', 'manifest.json'), 'utf8');
    const entries = JSON.parse(indexContent) as SearchEntry[];

    expect(report.pageCount).toBe(6);
    expect(report.failureCount).toBe(0);
    expect(fetchedUrls).not.toContain('https://kubernetes.io/docs/tasks/');
    expect(fetchedUrls).not.toContain('https://example.test/out-of-scope');
    expect(fetchedUrls.filter((url) => url === 'https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/pod-v1/')).toHaveLength(1);
    expect(podPage).toContain('href="../service-resources/service-v1.html"');
    expect(deploymentPage).not.toContain('Operations');
    expect(deploymentPage).not.toContain('replaceDeploymentScale');
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Pod.Spec', path: 'workload-resources/pod-v1#PodSpec', type: 'Workload Resources' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Container', path: 'workload-resources/pod-v1#Container', type: 'Workload Resources' }));
    expect(entries).toContainEqual(expect.objectContaining({ name: 'Service.Spec', path: 'service-resources/service-v1#ServiceSpec', type: 'Service Resources' }));
    expect(entries.some((entry) => entry.name === 'PodList')).toBe(false);
    expect(entries.some((entry) => entry.name === 'ServiceList')).toBe(false);
    expect(entries.some((entry) => entry.name === 'Feedback')).toBe(false);
    expect(manifestContent).toContain('"version": "1.36.0"');
  });
});
