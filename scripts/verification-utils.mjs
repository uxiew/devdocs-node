import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const root = fileURLToPath(new URL('../', import.meta.url));

// 防止调用者的 loader、NODE_PATH 或包管理器注入路径让隔离消费检查误过。
export const env = { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' };
env.PATH = `${dirname(process.execPath)}:${env.PATH}`;

export function run(command, args, cwd = root, options = {}) {
  const result = spawnSync(command, args, {
    cwd, env, encoding: 'utf8', timeout: 600_000,
    maxBuffer: 16 * 1024 * 1024, ...options
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.status ?? result.signal})\n${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  }
  return result.stdout;
}

export function verifyPnpm(packageMetadata) {
  assert.equal(`pnpm@${run('pnpm', ['--version']).trim()}`, packageMetadata.packageManager);
  assert.equal(run('pnpm', ['exec', 'node', '-p', 'process.version']).trim(), process.version);
}

export function consumerBin(cwd, name) {
  return join(cwd, 'node_modules', '.bin', name);
}
