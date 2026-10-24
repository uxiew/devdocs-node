#!/usr/bin/env node
import {
  runCheckUpdatesCommand,
  runListCommand,
  runManifestCommand,
  runManyCommand,
  runPageCommand,
  runRunCommand
} from './cli/commands.js';
import { printHelp } from './cli/help.js';

/**
 * @description CLI 主入口。
 */
async function main(): Promise<void> {
  const [command, ...rawArgs] = process.argv.slice(2);
  const args = rawArgs.filter((arg) => arg !== '--');

  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  if (command === 'list') {
    runListCommand();
    return;
  }

  if (command === 'run') {
    await runRunCommand(args);
    return;
  }

  if (command === 'page') {
    await runPageCommand(args);
    return;
  }

  if (command === 'run-many') {
    await runManyCommand(args);
    return;
  }

  if (command === 'manifest') {
    await runManifestCommand(args);
    return;
  }

  if (command === 'check-updates') {
    await runCheckUpdatesCommand(args);
    return;
  }

  throw new Error(`Unsupported command: ${command}`);
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
