#!/usr/bin/env node

/**
 * ctxman research - offline, policy-enforced, token-budgeted evidence search
 *
 *   ctxman research "<query>" [path] [--sources code,git,chat,notes]
 *                   [--budget N] [--limit N] [--json] [--repo <dir>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { exitOnBrokenPipe } from '../lib/utils/cli-output.js';
import { getLogger } from '../lib/utils/logger.js';

exitOnBrokenPipe();
getLogger({ level: 'error', logToFile: false });
const writeOut = (text) => process.stdout.write(text);
console.log = console.info = console.debug = console.error;

const {
  research,
  ResearchError,
  RESEARCH_SOURCES,
  DEFAULT_RESEARCH_BUDGET,
  DEFAULT_RESEARCH_LIMIT,
} = await import('../lib/research/index.js');

const HELP = `Usage: ctxman research "<query>" [path] [options]

Answer a question offline with ranked, deduplicated, secret-redacted citations
across source code, git commit history, local AI chats, and local notes within a
token budget.

Options:
      --sources LIST        Comma-separated or repeatable sources
                            (${RESEARCH_SOURCES.join(',')}; default: all)
      --budget <tokens>     Maximum output tokens (default: ${DEFAULT_RESEARCH_BUDGET}; supports 1.5k)
  -n, --limit <n>           Maximum citations to return (default: ${DEFAULT_RESEARCH_LIMIT})
      --repo <dir>          Additional repository root for workspace (repeatable)
      --source-timeout <ms> Per-source timeout in ms (default: 5000)
      --json                Output structured JSON instead of Markdown
      --no-redact-pii       Do not mask KVKK/BDDK PII
      --redact-pii          Mask KVKK/BDDK PII
  -o, --output <file>       Write output to a file instead of stdout
  -h, --help                Show this help

Examples:
  ctxman research "retry backoff"
  ctxman research "retry backoff" ./services/api --sources code,git --budget 800
  ctxman research "session expiry" --repo ../api --repo ../web --json
`;

const OPTIONS = {
  sources: { type: 'string', multiple: true },
  budget: { type: 'string' },
  limit: { type: 'string', short: 'n' },
  repo: { type: 'string', multiple: true },
  'source-timeout': { type: 'string' },
  json: { type: 'boolean' },
  'no-redact-pii': { type: 'boolean' },
  'redact-pii': { type: 'boolean' },
  output: { type: 'string', short: 'o' },
  help: { type: 'boolean', short: 'h' },
};

function fail(message, exitCode = 1) {
  process.stderr.write(`ctxman research: ${message}\n`);
  process.exitCode = exitCode;
}

function parseTokenCount(text) {
  if (text === undefined) return undefined;
  const match = /^(\d+(?:\.\d+)?)k$/i.exec(text.trim());
  return match ? Math.round(Number(match[1]) * 1000) : text;
}

function isStrictSubdir(parentReal, candidate) {
  try {
    const candidateReal = fs.realpathSync(candidate);
    const rel = path.relative(parentReal, candidateReal);
    return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
  } catch {
    return false;
  }
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      options: OPTIONS,
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    fail(`${error.message}\nRun "ctxman research --help" for usage.`, 2);
    return;
  }

  const { values, positionals } = parsed;
  if (values.help) {
    writeOut(HELP);
    return;
  }

  const cwd = process.cwd();
  let explicitRoot = null;
  const last = positionals.at(-1);
  if (positionals.length > 1 && fs.statSync(last, { throwIfNoEntry: false })?.isDirectory()) {
    explicitRoot = path.resolve(cwd, positionals.pop());
  }

  const query = positionals.join(' ').trim();
  if (!query) {
    fail(
      'Missing query: ctxman research "<query>" [path]\nRun "ctxman research --help" for usage.',
      2
    );
    return;
  }

  const extraRepos = (values.repo ?? []).map((r) => path.resolve(cwd, r));
  let root = explicitRoot ?? cwd;
  let repos = extraRepos.length > 0 ? extraRepos : undefined;

  if (!explicitRoot && extraRepos.length > 0) {
    const realCwd = fs.realpathSync(cwd);
    if (extraRepos.every((r) => isStrictSubdir(realCwd, r))) {
      root = extraRepos[0];
      repos = extraRepos.length > 1 ? extraRepos.slice(1) : undefined;
    }
  }

  const redactPII = values['no-redact-pii'] ? false : values['redact-pii'] ? true : undefined;

  const destination = values.output ? path.resolve(cwd, values.output) : 'stdout';

  let result;
  try {
    result = await research(root, query, {
      sources: values.sources,
      budget: parseTokenCount(values.budget),
      limit: values.limit,
      timeoutMs: values['source-timeout'],
      repos,
      style: values.json ? 'json' : 'markdown',
      redactPII,
      destination,
    });
  } catch (error) {
    if (
      error instanceof ResearchError ||
      error?.code === 'POLICY_CONFIG' ||
      error?.code === 'POLICY_VIOLATION'
    ) {
      fail(error.message, error.exitCode ?? 1);
    } else {
      fail(error?.message || String(error), 1);
    }
    return;
  }

  if (values.output) {
    const outFile = path.resolve(cwd, values.output);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, result.text, 'utf8');
    process.stderr.write(`Wrote ${path.relative(cwd, outFile) || outFile}\n`);
  } else {
    writeOut(result.text);
  }

  if (!values.json && Array.isArray(result.warnings)) {
    for (const warning of result.warnings) {
      process.stderr.write(`warning: ${warning}\n`);
    }
  }
}

await main();
