import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(file, 'utf8');

describe('local-only Node 22 quality gates', () => {
  it.each(['ci', 'check-updates', 'live-smoke'])('%s retains the pinned toolchain and cannot opt out of the lockfile', name => {
    const workflow = read(`.github/workflows/${name}.yml`);
    expect(workflow).toMatch(/node-version: 22\b/);
    expect(workflow).toContain('version: 10.26.0');
    expect(workflow).not.toMatch(/--(?:no-frozen-lockfile|frozen-lockfile=false)/);
    expect(workflow).not.toMatch(/\b(?:npm|pnpm) publish\b/);
    if (name !== 'ci') expect(workflow).toContain('pnpm install --frozen-lockfile');
  });

  it('runs the isolated installation and package checks in the required quality job', () => {
    const workflow = read('.github/workflows/ci.yml');
    const metadata = JSON.parse(read('package.json'));
    expect(workflow).toContain('run: pnpm run verify:clean');
    expect(workflow).toContain('git diff --exit-code -- package.json pnpm-lock.yaml');
    expect(metadata.scripts['verify:clean']).toBe('node scripts/verify-clean-install.mjs');
    const gate = read('scripts/verify-clean-install.mjs');
    expect(gate).toContain("['install', '--frozen-lockfile', '--store-dir', store]");
    expect(gate).toContain("['run', 'check']");
    expect(gate).toContain("['run', 'verify:package']");
    expect(gate).toContain('ERR_PNPM_OUTDATED_LOCKFILE');
  });
});
