import assert from 'node:assert/strict';
import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root, env, run, verifyPnpm } from './verification-utils.mjs';

assert.equal(process.versions.node.split('.')[0], '22', 'Run verify:clean with Node 22; it never installs or switches the global runtime');
const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
verifyPnpm(metadata);
const originalLock = await readFile(join(root, 'pnpm-lock.yaml'), 'utf8');
const temporary = await mkdtemp(join(tmpdir(), 'devdocs-clean-'));
try {
  const checkout = join(temporary, 'checkout');
  const store = join(temporary, 'store');
  await mkdir(checkout);
  // 复制已跟踪文件的当前内容：验证未提交修改，但不复制 node_modules、缓存或个人配置。
  const files = run('git', ['ls-files', '-z']).split('\0').filter(Boolean);
  for (const file of files) {
    const target = join(checkout, file);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(root, file), target);
  }
  assert.ok(files.includes('scripts/verify-package.mjs'), 'Stage new verification files with git add before running verify:clean');
  // 文件行数回归读取 Git 跟踪清单；仅建本地索引，不复制历史、远端或提交身份。
  run('git', ['init', '-q'], checkout);
  run('git', ['add', '.'], checkout);
  const packagePath = join(checkout, 'package.json');
  const manifest = await readFile(packagePath, 'utf8');
  const mismatched = JSON.parse(manifest);
  mismatched.devDependencies.typescript = '0.0.0-lockfile-probe';
  await writeFile(packagePath, JSON.stringify(mismatched));
  try {
    const rejected = spawnSync('pnpm', ['install', '--frozen-lockfile', '--offline', '--store-dir', store], {
      cwd: checkout, env, encoding: 'utf8', timeout: 30_000
    });
    if (rejected.error) throw rejected.error;
    assert.equal(rejected.status, 1, 'Frozen install must reject manifest/lock disagreement');
    assert.match(`${rejected.stdout}\n${rejected.stderr}`, /ERR_PNPM_OUTDATED_LOCKFILE/);
  } finally {
    await writeFile(packagePath, manifest);
  }
  console.log(`Clean install: ${process.version}, empty node_modules and isolated empty store`);
  run('pnpm', ['install', '--frozen-lockfile', '--store-dir', store], checkout, { stdio: 'inherit' });
  assert.equal(await readFile(join(checkout, 'pnpm-lock.yaml'), 'utf8'), originalLock);
  run('pnpm', ['run', 'check'], checkout, { stdio: 'inherit' });
  run('pnpm', ['run', 'verify:package'], checkout, {
    stdio: 'inherit', env: { ...env, npm_config_store_dir: store }
  });
  assert.equal(await readFile(join(checkout, 'pnpm-lock.yaml'), 'utf8'), originalLock);
  console.log('Clean install, immutable lockfile, quality, build and package consumer passed');
} finally {
  try {
    assert.equal(await readFile(join(root, 'pnpm-lock.yaml'), 'utf8'), originalLock);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
