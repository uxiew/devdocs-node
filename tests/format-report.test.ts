import { describe, expect, it } from 'vitest';
import { formatUpdateReport } from '../src/updates/format-report.js';

describe('formatUpdateReport', () => {
  const report = {
    startedAt: '2026-04-18T00:00:00.000Z',
    finishedAt: '2026-04-18T00:05:00.000Z',
    results: [
      {
        docId: 'babel',
        name: 'Babel',
        currentVersion: '7.26.0',
        latestVersion: '7.29.2',
        status: 'Outdated minor version' as const
      },
      {
        docId: 'mdn-javascript',
        name: 'MDN JavaScript Reference',
        status: 'Untracked' as const,
        reason: 'currentVersion not configured'
      }
    ]
  };

  it('should format text report', () => {
    const output = formatUpdateReport(report, 'text');
    expect(output).toContain('Update Report');
    expect(output).toContain('Outdated minor version (1)');
    expect(output).toContain('Untracked (1)');
  });

  it('should format markdown report', () => {
    const output = formatUpdateReport(report, 'markdown');
    expect(output).toContain('## Update Report');
    expect(output).toContain('### Outdated minor version (1)');
    expect(output).toContain('Documentation | Current | Latest | Reason');
  });
});
