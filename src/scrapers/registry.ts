import type { DocDefinition } from '../domain/contracts.js';
import { angularDefinition } from './angular.js';
import { astroDefinition } from './astro.js';
import { axiosDefinition } from './axios.js';
import { babelDefinition } from './babel.js';
import { bootstrapDefinition } from './bootstrap.js';
import { bunDefinition } from './bun.js';
import { cDefinition } from './c.js';
import { couchDbDefinition } from './couchdb.js';
import { dartDefinition } from './dart.js';
import { dateFnsDefinition } from './date-fns.js';
import { denoDefinition } from './deno.js';
import { djangoDefinition } from './django.js';
import { dockerDefinition } from './docker.js';
import { duckDbDefinition } from './duckdb.js';
import { electronDefinition } from './electron.js';
import { eslintDefinition } from './eslint.js';
import { esbuildDefinition } from './esbuild.js';
import { esToolkitDefinition } from './es-toolkit.js';
import { expressDefinition } from './express.js';
import { fastApiDefinition } from './fastapi.js';
import { gitDefinition } from './git.js';
import { goDefinition } from './go.js';
import { htmxDefinition } from './htmx.js';
import { httpDefinition } from './http.js';
import { jestDefinition } from './jest.js';
import { jqDefinition } from './jq.js';
import { jsdocDefinition } from './jsdoc.js';
import { jqueryDefinition, jqueryMobileDefinition, jqueryUiDefinition } from './jquery.js';
import { koaDefinition } from './koa.js';
import { kubernetesDefinition } from './kubernetes.js';
import { litDefinition, litVersionedDefinitions } from './lit.js';
import { lodashDefinition } from './lodash.js';
import { manDefinition } from './man.js';
import { mdnJavascriptDefinition } from './mdn-javascript.js';
import { mdnCssDefinition, mdnDomDefinition, mdnHtmlDefinition, mdnSvgDefinition, mdnWebExtensionsDefinition, mdnXsltXpathDefinition } from './mdn-web.js';
import { nextjsDefinition } from './nextjs.js';
import { nginxDefinition } from './nginx.js';
import { nodeDefinition } from './node.js';
import { npmDefinition } from './npm.js';
import { phpDefinition } from './php.js';
import { playwrightDefinition } from './playwright.js';
import { postgresqlDefinition } from './postgresql.js';
import { prettierDefinition } from './prettier.js';
import { puppeteerDefinition } from './puppeteer.js';
import { pythonDefinition } from './python.js';
import { railsDefinition } from './rails.js';
import { reactDefinition } from './react.js';
import { redisDefinition } from './redis.js';
import { rethinkDbDefinition, rethinkDbVersionedDefinitions } from './rethinkdb.js';
import { rubyDefinition } from './ruby.js';
import { rustDefinition } from './rust.js';
import { rxjsDefinition } from './rxjs.js';
import { sassDefinition } from './sass.js';
import { socketIoDefinition, socketIoVersionedDefinitions } from './socketio.js';
import { sqliteDefinition } from './sqlite.js';
import { svelteDefinition } from './svelte.js';
import { tailwindCssDefinition } from './tailwindcss.js';
import { threeJsDefinition } from './threejs.js';
import { typescriptDefinition } from './typescript.js';
import { viteDefinition, viteVersionedDefinitions } from './vite.js';
import { vitestDefinition, vitestVersionedDefinitions } from './vitest.js';
import { vueUseDefinition } from './vueuse.js';
import { webpackDefinition } from './webpack.js';
import { zshDefinition } from './zsh.js';

export type DocRegistryEntry = DocDefinition | DocDefinition[];

/**
 * @description 展平文档注册项，支持单文档与多版本文档数组。
 * @param entries 文档注册项。
 * @returns 扁平化后的文档定义列表。
 */
export function flattenDocDefinitions(entries: DocRegistryEntry[]): DocDefinition[] {
  return entries.flatMap((entry) => (Array.isArray(entry) ? entry : [entry]));
}

const docs = new Map<string, DocDefinition>(
  flattenDocDefinitions([
    angularDefinition,
    astroDefinition,
    axiosDefinition,
    babelDefinition,
    bootstrapDefinition,
    bunDefinition,
    cDefinition,
    couchDbDefinition,
    dartDefinition,
    dateFnsDefinition,
    denoDefinition,
    djangoDefinition,
    dockerDefinition,
    duckDbDefinition,
    electronDefinition,
    eslintDefinition,
    esbuildDefinition,
    esToolkitDefinition,
    expressDefinition,
    fastApiDefinition,
    gitDefinition,
    goDefinition,
    htmxDefinition,
    httpDefinition,
    jestDefinition,
    jqDefinition,
    jsdocDefinition,
    jqueryDefinition,
    jqueryMobileDefinition,
    jqueryUiDefinition,
    koaDefinition,
    kubernetesDefinition,
    litDefinition,
    litVersionedDefinitions,
    lodashDefinition,
    manDefinition,
    mdnCssDefinition,
    mdnDomDefinition,
    mdnHtmlDefinition,
    mdnJavascriptDefinition,
    mdnSvgDefinition,
    mdnWebExtensionsDefinition,
    mdnXsltXpathDefinition,
    nextjsDefinition,
    nginxDefinition,
    nodeDefinition,
    npmDefinition,
    phpDefinition,
    playwrightDefinition,
    postgresqlDefinition,
    prettierDefinition,
    puppeteerDefinition,
    pythonDefinition,
    railsDefinition,
    reactDefinition,
    redisDefinition,
    rethinkDbDefinition,
    rethinkDbVersionedDefinitions,
    rubyDefinition,
    rustDefinition,
    rxjsDefinition,
    sassDefinition,
    socketIoDefinition,
    socketIoVersionedDefinitions,
    sqliteDefinition,
    svelteDefinition,
    tailwindCssDefinition,
    threeJsDefinition,
    typescriptDefinition,
    viteDefinition,
    viteVersionedDefinitions,
    vitestDefinition,
    vitestVersionedDefinitions,
    vueUseDefinition,
    webpackDefinition,
    zshDefinition
  ]).map((doc) => [doc.id, doc])
);

/**
 * @description 列出当前已迁移到新架构的文档。
 * @returns 文档定义列表。
 */
export function listDocs(): DocDefinition[] {
  return [...docs.values()];
}

/**
 * @description 根据一组文档 ID 批量获取定义。
 * @param ids 文档唯一标识列表；为空时返回全部。
 * @returns 命中的文档定义列表。
 */
export function getDocDefinitions(ids: string[] = []): DocDefinition[] {
  if (ids.length === 0) {
    return listDocs();
  }

  return ids
    .map((id) => docs.get(id))
    .filter((doc): doc is DocDefinition => doc !== undefined);
}

/**
 * @description 根据文档 ID 获取定义。
 * @param id 文档唯一标识。
 * @returns 命中的文档定义。
 */
export function getDocDefinition(id: string): DocDefinition | undefined {
  return docs.get(id);
}
