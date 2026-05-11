import { describe, expect, it } from 'vitest';
import {
  readNumberOption,
  readStringOption,
  readStructuredOptions
} from '../src/cli-options.js';

describe('cli options', () => {
  it('should parse structured options with defaults', () => {
    expect(readStructuredOptions([])).toEqual({
      maxChars: 1200,
      maxParagraphs: 4,
      maxTokens: 320,
      includeHeadingContext: true
    });
  });

  it('should parse structured options from flags', () => {
    expect(
      readStructuredOptions([
        '--max-chars=900',
        '--max-paragraphs=3',
        '--max-tokens=180',
        '--no-heading-context'
      ])
    ).toEqual({
      maxChars: 900,
      maxParagraphs: 3,
      maxTokens: 180,
      includeHeadingContext: false
    });
  });

  it('should read individual string and number flags', () => {
    expect(readNumberOption(['--page-concurrency=8'], '--page-concurrency', 4)).toBe(8);
    expect(readNumberOption(['--cache-max-age-ms=86400000'], '--cache-max-age-ms', 3600000)).toBe(86400000);
    expect(readStringOption(['--report-file=result.json'], '--report-file')).toBe(
      'result.json'
    );
  });

  it('should reject invalid number options', () => {
    expect(() => readNumberOption(['--max-tokens=0'], '--max-tokens', 320)).toThrow(
      'Invalid value for --max-tokens: 0'
    );
  });
});
