/**
 * @description 输出 CLI 帮助信息。
 */
export function printHelp(): void {
  console.log(
    [
      'Usage:',
      '  pnpm docs:list',
      '  pnpm docs:page -- <doc-id> [path-or-url] [--output-dir=.artifacts] [--source-dir=docs/php] [--cache-max-age-ms=3600000] [--verbose] [--debug] [--max-chars=1200] [--max-paragraphs=4] [--max-tokens=320] [--no-heading-context]',
      '  pnpm docs:run -- <doc-id> [output-dir] [--source-dir=docs/php] [--page-concurrency=4] [--cache-max-age-ms=3600000] [--verbose] [--debug] [--summary] [--max-chars=1200] [--max-paragraphs=4] [--max-tokens=320] [--no-heading-context]',
      '  pnpm docs:run-many -- [output-dir] [doc-id...] [--verbose] [--debug] [--summary] [--doc-concurrency=2] [--page-concurrency=4] [--cache-max-age-ms=3600000] [--resume-failed] [--report-file=run-report.json] [--max-chars=1200] [--max-paragraphs=4] [--max-tokens=320] [--no-heading-context]',
      '  pnpm docs:manifest -- [output-dir]',
      '  pnpm docs:check-updates -- [doc-id...] [--format=text|markdown|json] [--output-dir=.artifacts]',
      '',
      'Examples:',
      '  pnpm docs:list',
      '  pnpm docs:page -- react /docs/hello-world.html --debug',
      '  pnpm docs:run -- babel .artifacts',
      '  pnpm docs:run-many -- .artifacts react babel --doc-concurrency=2',
      '  pnpm docs:run-many -- .artifacts react babel --summary',
      '  pnpm docs:run -- babel .artifacts --max-chars=900 --max-tokens=240',
      '  pnpm docs:run -- php .artifacts-php --source-dir=/path/to/php-manual --summary',
      '  pnpm docs:manifest -- .artifacts',
      '  pnpm docs:run-many -- .artifacts --resume-failed',
      '  pnpm docs:check-updates -- react babel',
      '  pnpm docs:check-updates -- --format=markdown --output-dir=.artifacts'
    ].join('\n')
  );
}
