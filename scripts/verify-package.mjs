import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root, env, run, verifyPnpm, consumerBin } from './verification-utils.mjs';

const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
verifyPnpm(metadata);
const temporary = await mkdtemp(join(tmpdir(), 'devdocs-package-'));
const require = createRequire(new URL('../package.json', import.meta.url));
try {
  const packed = join(temporary, 'packed');
  const consumer = join(temporary, 'consumer');
  await mkdir(packed);
  await cp(join(root, 'scripts/package-consumer'), consumer, { recursive: true });
  // prepack 负责清理并重建 dist；只打本地 tarball，不执行 publish。
  run('pnpm', ['pack', '--pack-destination', packed], root, { stdio: 'inherit' });
  const archives = (await readdir(packed)).filter(name => name.endsWith('.tgz'));
  assert.equal(archives.length, 1);
  const tarball = join(packed, archives[0]);
  const files = run('tar', ['-tzf', tarball]).trim().split('\n');
  for (const file of files) {
    assert.match(file, /^package\/(?:dist\/|src\/|package\.json$|README\.md$|LICENSE$)/, `Unexpected packed file: ${file}`);
  }
  for (const required of ['dist/index.js', 'dist/index.d.ts', 'dist/cli.js', 'LICENSE']) {
    assert.ok(files.includes(`package/${required}`), `Missing ${required}`);
  }
  const cliSource = run('tar', ['-xOf', tarball, 'package/dist/cli.js']);
  assert.ok(cliSource.startsWith('#!/usr/bin/env node\n'), 'Installed CLI needs a Node shebang');
  await writeFile(join(consumer, 'package.json'), JSON.stringify({
    name: 'devdocs-package-consumer', private: true, type: 'module',
    packageManager: metadata.packageManager,
    dependencies: { 'devdocs-node': `file:${tarball}` },
    devDependencies: Object.fromEntries(['typescript', '@types/node'].map(name => [
      name, require(`${name}/package.json`).version
    ]))
  }, null, 2));
  // 禁止 hoisting 掩盖库未声明的依赖；不把源码项目的开发依赖带进消费者。
  await writeFile(join(consumer, '.npmrc'), 'hoist=false\nauto-install-peers=false\n');
  run('pnpm', ['install', '--ignore-scripts', '--prefer-offline'], consumer, { stdio: 'inherit' });
  const installed = await realpath(join(consumer, 'node_modules/devdocs-node'));
  assert.ok(installed.startsWith(`${await realpath(consumer)}${sep}`), 'Must consume the tarball, not a repository link');
  run(process.execPath, ['api.mjs'], consumer, { stdio: 'inherit' });
  run(consumerBin(consumer, 'tsc'), ['-p', 'tsconfig.json'], consumer, { stdio: 'inherit' });
  const cli = consumerBin(consumer, 'devdocs-node');
  assert.match(run(cli, ['--help'], consumer), /Usage:/);
  assert.match(run(cli, ['list'], consumer), /koa/);
  run(cli, ['manifest', './output'], consumer);
  const catalog = JSON.parse(await readFile(join(consumer, 'output/docs.json'), 'utf8'));
  assert.equal(catalog.length, 1);
  assert.equal(catalog[0].slug, 'package-fixture');
  const invalid = spawnSync(cli, ['not-a-command'], { cwd: consumer, env, encoding: 'utf8', timeout: 30_000 });
  if (invalid.error) throw invalid.error;
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Unsupported command: not-a-command/);
  console.log(`Package consumer passed: API, strict types, installed CLI (${process.version})`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
