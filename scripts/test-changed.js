#!/usr/bin/env node
/**
 * npm run test:changed [-- BASE] : run only the tests this branch's changes reach.
 *
 * For a per-change gate: `vitest run --changed <merge-base>` picks the test files that import a
 * changed file (or are changed themselves), so a small change does not wait on the whole suite.
 * The base defaults to origin/main; the merge-base keeps commits that landed on the base later out
 * of the selection. Tests that only start bin/cli.js as a child process do not import lib/, so
 * vitest cannot see them: the full `npm test` stays the merge gate.
 */
import { execFileSync, spawnSync } from 'child_process';
import { createRequire } from 'module';
import path from 'path';

const args = process.argv.slice(2);
const base = args[0] && !args[0].startsWith('-') ? args.shift() : 'origin/main';

let since;
try {
  since = execFileSync('git', ['merge-base', 'HEAD', base], { encoding: 'utf8' }).trim();
} catch {
  console.error(`test:changed: no merge-base between HEAD and ${base}`);
  process.exit(2);
}

const require = createRequire(import.meta.url);
const vitest = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
const run = spawnSync(
  process.execPath,
  [vitest, 'run', '--changed', since, '--passWithNoTests', ...args],
  { stdio: 'inherit' }
);
process.exit(run.status ?? 1);
