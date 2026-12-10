#!/usr/bin/env node
/**
 * ctxman task - task-driven auto context pack
 *
 * stdout carries the context document (unless -o/--output or --copy); summary goes to stderr.
 * Exit codes: 0 done, 1 error, 2 invalid arguments / options.
 */

import fs from 'fs';
import path from 'path';
import { getLogger } from '../lib/utils/logger.js';

function printHelp() {
  process.stdout.write(`ctxman task - build task-driven context bundle around a goal

Usage: ctxman task "<goal>" [root] [options]

Discovers seed files and symbols via hybrid search, traverses 1-hop full code
and 2-hop compressed signatures around them (across module imports and the
cross-file AST symbol call graph), prepends an architectural repo map,
and packs everything strictly within the token budget.

Options:
      --repo DIR           Additional repository root to include in workspace (repeatable)
      --budget TOKENS      Token budget (e.g. 32000, 32k, 40k; default: 32000)
      --model MODEL        Target model profile (e.g. claude-sonnet-4-5)
      --format FORMAT      Output format: markdown (default), json, xml
      --json               Shorthand for --format json
      --include-rules      Auto-discover and include AGENTS.md, CLAUDE.md, .cursorrules, Copilot rules
      --search-mode MODE   Search mode: hybrid (default), bm25, semantic
      --calls              Include cross-file AST symbol call graph edges (default)
      --no-calls           Disable AST symbol call graph edges (module imports only)
      --no-redact          Do not mask secrets
      --no-redact-pii      Do not mask KVKK/BDDK PII
  -o, --output FILE        Write output to FILE instead of stdout
      --copy               Copy document to clipboard
  -q, --quiet              Do not print summary to stderr
  -h, --help               Show this help

Examples:
  ctxman task "Add SQLite vector store"
  ctxman task "Fix OAuth token refresh" --budget 40k --format json
  ctxman task "Add invoice checkout webhook" --repo ../billing-api --repo ../checkout-web
  ctxman task "Refactor tokenizer" -o task-context.md
`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('-h') || argv.includes('--help')) {
    printHelp();
    return;
  }

  getLogger({ level: process.env.LOG_LEVEL || 'error', logToFile: false });
  console.log = console.info = console.debug = console.error;

  const { buildTaskContext, parseBudget } = await import('../lib/task/index.js');

  let goal = null;
  let root = process.cwd();
  const repos = [];
  let budget = 32000;
  let model = null;
  let format = 'markdown';
  let includeRules = false;
  let searchMode = 'hybrid';
  let callGraph = true;
  let redact = true;
  let redactPII;
  let outputFile = null;
  let copy = false;
  let quiet = false;

  try {
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];

      if (arg === '--help' || arg === '-h') {
        printHelp();
        return;
      } else if (arg === '--root' || arg === '-r') {
        if (i + 1 >= argv.length) throw new Error('--root needs a directory path');
        root = path.resolve(argv[++i]);
      } else if (arg.startsWith('--root=')) {
        root = path.resolve(arg.slice('--root='.length));
      } else if (arg === '--repo') {
        if (i + 1 >= argv.length) throw new Error('--repo needs a directory path');
        repos.push(path.resolve(argv[++i]));
      } else if (arg.startsWith('--repo=')) {
        const val = arg.slice('--repo='.length);
        if (!val) throw new Error('--repo needs a directory path');
        repos.push(path.resolve(val));
      } else if (arg === '--budget') {
        budget = parseBudget(argv[++i]);
      } else if (arg.startsWith('--budget=')) {
        budget = parseBudget(arg.slice('--budget='.length));
      } else if (arg === '--model' || arg === '--target-model') {
        model = argv[++i];
      } else if (arg.startsWith('--model=')) {
        model = arg.slice('--model='.length);
      } else if (arg === '--format') {
        format = argv[++i];
      } else if (arg.startsWith('--format=')) {
        format = arg.slice('--format='.length);
      } else if (arg === '--json') {
        format = 'json';
      } else if (arg === '--include-rules') {
        includeRules = true;
      } else if (arg === '--search-mode') {
        searchMode = argv[++i];
      } else if (arg.startsWith('--search-mode=')) {
        searchMode = arg.slice('--search-mode='.length);
      } else if (arg === '--calls' || arg === '--call-graph') {
        callGraph = true;
      } else if (arg === '--no-calls' || arg === '--no-call-graph') {
        callGraph = false;
      } else if (arg === '--no-redact') {
        redact = false;
      } else if (arg === '--no-redact-pii') {
        redactPII = false;
      } else if (arg === '--redact-pii') {
        redactPII = true;
      } else if (arg === '-o' || arg === '--output') {
        outputFile = argv[++i];
      } else if (arg.startsWith('-o=')) {
        outputFile = arg.slice('-o='.length);
      } else if (arg.startsWith('--output=')) {
        outputFile = arg.slice('--output='.length);
      } else if (arg === '--copy') {
        copy = true;
      } else if (arg === '-q' || arg === '--quiet') {
        quiet = true;
      } else if (!arg.startsWith('-')) {
        if (goal === null) {
          goal = arg;
        } else if (fs.existsSync(arg) && fs.statSync(arg).isDirectory()) {
          root = arg;
        } else {
          goal += ` ${arg}`;
        }
      } else {
        process.stderr.write(`Unknown option: ${arg}\n`);
        process.exitCode = 2;
        return;
      }
    }
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }

  if (!goal) {
    process.stderr.write('Error: A task goal is required.\n');
    process.exitCode = 2;
    return;
  }

  try {
    const result = await buildTaskContext(root, goal, {
      repos,
      budget,
      model,
      format,
      includeRules,
      searchMode,
      callGraph,
      redact,
      redactPII,
      output: outputFile,
    });

    if (copy) {
      const { default: ClipboardUtils } = await import('../lib/utils/clipboard-utils.js');
      await ClipboardUtils.copy(result.text);
      if (!quiet) {
        process.stderr.write(`Copied ${result.totalTokens} tokens to clipboard.\n`);
      }
    } else if (!outputFile) {
      process.stdout.write(result.text + (result.text.endsWith('\n') ? '' : '\n'));
    }

    if (!quiet) {
      const repoLabel = result.repos?.length > 1 ? ` across ${result.repos.length} repos` : '';
      process.stderr.write(
        `Task Context: ${result.files.length} file(s)${repoLabel}, ${result.totalTokens}/${result.budget} tokens (${result.format}).\n`
      );
      if (outputFile) {
        process.stderr.write(`Saved to: ${outputFile}\n`);
      }
    }
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = error.exitCode ?? 1;
  }
}

process.stdout.on('error', (error) => {
  if (error.code !== 'EPIPE') throw error;
  process.exit(process.exitCode ?? 0);
});

main();
