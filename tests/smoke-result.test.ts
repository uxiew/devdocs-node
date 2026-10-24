import { describe, expect, it } from 'vitest';
import { isSuccessfulSmokeSummary } from '../src/runtime/smoke-result.js';

const valid = {
  docId: 'fixture', ok: true, pageCount: 1, failureCount: 0, failures: [],
  validation: { ok: true, checks: [{ name: 'minPageCount', ok: true }] }
};
describe('smoke summary boundary', () => {
  it('accepts a complete successful summary for the requested doc', () => {
    expect(isSuccessfulSmokeSummary(valid, 'fixture')).toBe(true);
  });
  it.each([
    undefined, null, {}, [],
    { ...valid, docId: 'other' },
    { ...valid, ok: false },
    { ...valid, pageCount: 0 },
    { ...valid, pageCount: NaN },
    { ...valid, failureCount: 1 },
    { ...valid, failures: [{ message: 'error' }] },
    { ...valid, validation: undefined },
    { ...valid, validation: { ok: true, checks: [] } },
    { ...valid, validation: { ok: true, checks: [{ name: 'minPageCount', ok: false }] } }
  ])('rejects missing, inconsistent or failed evidence: %j', value => {
    expect(isSuccessfulSmokeSummary(value, 'fixture')).toBe(false);
  });
});
