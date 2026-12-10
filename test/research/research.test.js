import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MCPServer from '../../lib/api/mcp/server.js';
import { countForModel } from '../../lib/count/index.js';
import { clearSearchCache } from '../../lib/search/bm25.js';
import { cleanGitEnv } from '../helpers/git-env.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLI_PATH = path.join(ROOT, 'bin/cli.js');
const NODE_BIN = process.execPath;

const EXPECTED_EXISTING_TOOLS = [
  'analyze_codebase',
  'generate_context',
  'git_diff',
  'search_code',
  'list_methods',
  'repo_map',
  'pr_context',
  'get_symbol',
  'count_tokens',
  'explain_history',
  'pack_context',
  'focus_context',
  'check_policy',
  'audit_log',
  'ask_codebase',
  'task_context',
  'diagnose_failure',
  'find_experts',
  'query_knowledge_graph',
  'digest_read',
];

function makeFakeGhToken() {
  return ['ghp', '_'].join('') + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
}

function runCli(args, { cwd = ROOT, env = cleanGitEnv(), input } = {}) {
  return spawnSync(NODE_BIN, [CLI_PATH, ...args], {
    cwd,
    env,
    input,
    encoding: 'utf8',
    timeout: 30000,
  });
}

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    env: cleanGitEnv(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function initGitRepo(dir) {
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'Test Author');
  git(dir, 'config', 'user.email', 'test@example.com');
}

function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, '-c', 'commit.gpgsign=false', 'commit', '-qm', message);
}

describe('ctxman research command and MCP tool (FAB-1868)', () => {
  const tempDirs = [];

  function makeTmp(prefix = 'ctxman-research-') {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
    tempDirs.push(dir);
    return dir;
  }

  beforeEach(() => {
    clearSearchCache();
  });

  afterEach(() => {
    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('K1: returns code citation and fits budget verified by ctxman count', async () => {
    const repo = makeTmp();
    initGitRepo(repo);
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, 'src/retry.js'),
      [
        'export async function retryWithBackoff(fn, attempts = 3) {',
        '  let delay = 50;',
        '  for (let i = 0; i < attempts; i++) {',
        '    try {',
        '      return await fn();',
        '    } catch (err) {',
        '      if (i === attempts - 1) throw err;',
        '      await new Promise((r) => setTimeout(r, delay));',
        '      delay *= 2;',
        '    }',
        '  }',
        '}',
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(repo, 'src/other.js'),
      'export function addNumbers(a, b) {\n  return a + b;\n}\n'
    );
    commitAll(repo, 'feat: add exponential retry backoff helper');

    const res = runCli(['research', 'retry backoff', repo, '--json']);
    expect(res.status, res.stderr).toBe(0);

    const parsed = JSON.parse(res.stdout);
    expect(parsed.query).toBe('retry backoff');
    expect(parsed.budget).toBe(1500);
    expect(parsed.sources).toEqual(['code', 'git', 'chat', 'notes']);
    expect(Array.isArray(parsed.citations)).toBe(true);
    expect(parsed.citations.length).toBeGreaterThanOrEqual(1);
    expect(parsed.citations.some((c) => c.kind === 'code')).toBe(true);

    for (let i = 0; i < parsed.citations.length; i++) {
      const c = parsed.citations[i];
      expect(c.ref || c.url).toBeTruthy();
      expect(c.excerpt.length).toBeLessThanOrEqual(800);
      if (i > 0) {
        expect(parsed.citations[i - 1].score).toBeGreaterThanOrEqual(c.score);
      }
    }

    // Verify exact stdout token count via ctxman count - --json and countForModel
    const countCli = runCli(['count', '-', '--json'], { input: res.stdout });
    expect(countCli.status, countCli.stderr).toBe(0);
    const counted = JSON.parse(countCli.stdout);
    expect(counted.tokens).toBeLessThanOrEqual(parsed.budget);
    expect(parsed.tokens).toBe(counted.tokens);

    const countedDirect = await countForModel(repo, { text: res.stdout });
    expect(countedDirect.tokens).toBeLessThanOrEqual(parsed.budget);

    // Markdown output also respects budget and renders [1] + Sources:
    const mdRes = runCli(['research', 'retry backoff', repo]);
    expect(mdRes.status, mdRes.stderr).toBe(0);
    expect(mdRes.stdout).toContain('[1]');
    expect(mdRes.stdout).toContain('Sources:');
    const mdCount = JSON.parse(runCli(['count', '-', '--json'], { input: mdRes.stdout }).stdout);
    expect(mdCount.tokens).toBeLessThanOrEqual(1500);
  });

  it('K1 tight budget: drops lower-scored citations to stay within --budget', () => {
    const repo = makeTmp();
    initGitRepo(repo);
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    for (let i = 1; i <= 5; i++) {
      fs.writeFileSync(
        path.join(repo, `src/retry-${i}.js`),
        [
          `export function retryPolicy${i}(attempt) {`,
          `  const note = "retry backoff policy iteration ${i} " + "${'x'.repeat(240)}";`,
          '  return { attempt, delay: attempt * 100, note };',
          '}',
        ].join('\n')
      );
    }
    commitAll(repo, 'feat: add multiple retry backoff modules');

    const res = runCli(['research', 'retry backoff', repo, '--budget', '260', '--json']);
    expect(res.status, res.stderr).toBe(0);

    const parsed = JSON.parse(res.stdout);
    expect(parsed.budget).toBe(260);
    expect(parsed.omitted).toBeGreaterThan(0);

    const countCli = runCli(['count', '-', '--json'], { input: res.stdout });
    expect(countCli.status, countCli.stderr).toBe(0);
    const counted = JSON.parse(countCli.stdout);
    expect(counted.tokens).toBeLessThanOrEqual(260);
  });

  it('K2: filters --sources and warns cleanly when chat or notes are absent', () => {
    const repo = makeTmp();
    initGitRepo(repo);
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, 'src/retry.js'),
      'export function retryBackoff() {\n  return 100;\n}\n'
    );
    commitAll(repo, 'feat: add retry backoff function');

    // --sources code returns only code records and no warnings
    const codeRes = runCli(['research', 'retry backoff', repo, '--sources', 'code', '--json']);
    expect(codeRes.status, codeRes.stderr).toBe(0);
    const codeJson = JSON.parse(codeRes.stdout);
    expect(codeJson.citations.length).toBeGreaterThanOrEqual(1);
    expect(codeJson.citations.every((c) => c.kind === 'code')).toBe(true);
    expect(codeJson.warnings).toEqual([]);

    // --sources git returns commit records
    const gitRes = runCli(['research', 'retry backoff', repo, '--sources', 'git', '--json']);
    expect(gitRes.status, gitRes.stderr).toBe(0);
    const gitJson = JSON.parse(gitRes.stdout);
    expect(gitJson.citations.length).toBeGreaterThanOrEqual(1);
    expect(gitJson.citations.every((c) => c.kind === 'commit')).toBe(true);

    // --sources notes when .ctxman/notes does not exist -> exit 0, warnings non-empty
    const notesRes = runCli(['research', 'retry backoff', repo, '--sources', 'notes', '--json']);
    expect(notesRes.status, notesRes.stderr).toBe(0);
    const notesJson = JSON.parse(notesRes.stdout);
    expect(notesJson.citations).toEqual([]);
    expect(notesJson.warnings.length).toBeGreaterThan(0);

    // --sources chat when policy does not enable chat -> exit 0, warnings non-empty
    const chatDisabledRes = runCli([
      'research',
      'retry backoff',
      repo,
      '--sources',
      'chat',
      '--json',
    ]);
    expect(chatDisabledRes.status, chatDisabledRes.stderr).toBe(0);
    const chatDisabledJson = JSON.parse(chatDisabledRes.stdout);
    expect(chatDisabledJson.citations).toEqual([]);
    expect(chatDisabledJson.warnings.some((w) => /policy|disabled/i.test(w))).toBe(true);

    // --sources chat when policy enables chat but keyflip binary is absent -> exit 0, warning
    fs.mkdirSync(path.join(repo, '.ctxman'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.ctxman/policy.json'),
      JSON.stringify({ version: 1, sources: { chat: { enabled: true } } })
    );
    const emptyPathEnv = cleanGitEnv({ PATH: '' });
    const chatMissingBinRes = runCli(
      ['research', 'retry backoff', repo, '--sources', 'chat', '--json'],
      { env: emptyPathEnv }
    );
    expect(chatMissingBinRes.status, chatMissingBinRes.stderr).toBe(0);
    const chatMissingBinJson = JSON.parse(chatMissingBinRes.stdout);
    expect(chatMissingBinJson.citations).toEqual([]);
    expect(chatMissingBinJson.warnings.some((w) => /keyflip|unavailable/i.test(w))).toBe(true);

    // Invalid flags exit with code 2
    expect(runCli(['research', 'retry backoff', repo, '--sources', 'bogus']).status).toBe(2);
    expect(runCli(['research', 'retry backoff', repo, '--budget', '0']).status).toBe(2);
    expect(runCli(['research']).status).toBe(2);
  });

  it('K3: policy-denied filenames and contents never appear in any citation or output', () => {
    const repo = makeTmp();
    initGitRepo(repo);
    fs.mkdirSync(path.join(repo, '.ctxman/notes'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'secrets'), { recursive: true });

    fs.writeFileSync(
      path.join(repo, '.ctxman/policy.json'),
      JSON.stringify({
        version: 1,
        deny: ['secrets/**', 'private-secret.js', '.ctxman/notes/denied-note.md'],
      })
    );

    fs.writeFileSync(
      path.join(repo, 'src/retry.js'),
      'export function retryAllowed() {\n  return "retry backoff allowed";\n}\n'
    );
    commitAll(repo, 'feat: add allowed retry backoff helper');

    fs.writeFileSync(
      path.join(repo, 'secrets/vault.js'),
      'export const VAULT_MARKER = "retry backoff SUPER_FORBIDDEN_VAULT_PAYLOAD";\n'
    );
    fs.writeFileSync(
      path.join(repo, 'private-secret.js'),
      'export const PRIVATE_MARKER = "retry backoff SUPER_FORBIDDEN_PRIVATE_PAYLOAD";\n'
    );
    fs.writeFileSync(
      path.join(repo, '.ctxman/notes/denied-note.md'),
      '# Denied Note\nretry backoff SUPER_FORBIDDEN_NOTE_PAYLOAD\n'
    );
    fs.writeFileSync(
      path.join(repo, '.ctxman/notes/allowed-note.md'),
      '# Retry Decision\nUse exponential retry backoff with jitter.\n'
    );
    commitAll(repo, 'chore: touch secrets/vault.js and private-secret.js for retry backoff');

    const jsonRes = runCli(['research', 'retry backoff', repo, '--json']);
    expect(jsonRes.status, jsonRes.stderr).toBe(0);
    expect(jsonRes.stdout).not.toContain('vault.js');
    expect(jsonRes.stdout).not.toContain('private-secret.js');
    expect(jsonRes.stdout).not.toContain('denied-note.md');
    expect(jsonRes.stdout).not.toContain('SUPER_FORBIDDEN_VAULT_PAYLOAD');
    expect(jsonRes.stdout).not.toContain('SUPER_FORBIDDEN_PRIVATE_PAYLOAD');
    expect(jsonRes.stdout).not.toContain('SUPER_FORBIDDEN_NOTE_PAYLOAD');

    const parsed = JSON.parse(jsonRes.stdout);
    expect(parsed.citations.some((c) => c.kind === 'code')).toBe(true);
    expect(parsed.citations.some((c) => c.kind === 'doc' || c.kind === 'decision')).toBe(true);

    const mdRes = runCli(['research', 'retry backoff', repo]);
    expect(mdRes.status, mdRes.stderr).toBe(0);
    expect(mdRes.stdout).not.toContain('vault.js');
    expect(mdRes.stdout).not.toContain('private-secret.js');
    expect(mdRes.stdout).not.toContain('denied-note.md');
  });

  it('K4: redacts secrets in excerpts and caps excerpts at 800 characters', async () => {
    const repo = makeTmp();
    initGitRepo(repo);
    const fakeToken = makeFakeGhToken();

    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, 'src/retry.js'),
      [
        'export function retryWithSecret() {',
        `  const token = "${fakeToken}";`,
        `  const pad = "${'retry backoff detail '.repeat(60)}";`,
        '  return { token, pad };',
        '}',
      ].join('\n')
    );
    commitAll(repo, `feat: retry backoff auth with ${fakeToken}`);

    const res = runCli(['research', 'retry backoff', repo, '--json']);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).not.toContain(fakeToken);
    expect(res.stdout).toContain('[REDACTED:github-token]');

    const parsed = JSON.parse(res.stdout);
    for (const c of parsed.citations) {
      expect(c.excerpt.length).toBeLessThanOrEqual(800);
    }

    const mdRes = runCli(['research', 'retry backoff', repo]);
    expect(mdRes.status, mdRes.stderr).toBe(0);
    expect(mdRes.stdout).not.toContain(fakeToken);
    expect(mdRes.stdout).toContain('[REDACTED:github-token]');

    const mcp = new MCPServer();
    const callHandler = mcp.server._requestHandlers.get('tools/call');
    const mcpRes = await callHandler({
      method: 'tools/call',
      params: { name: 'research', arguments: { path: repo, query: 'retry backoff' } },
    });
    expect(mcpRes.isError).toBeFalsy();
    expect(mcpRes.content[0].text).not.toContain(fakeToken);
    expect(mcpRes.content[0].text).toContain('[REDACTED:github-token]');
  });

  it('K5: MCP research matches CLI, lists 21 tools, and enforces sandbox', async () => {
    const repo = makeTmp();
    const outside = makeTmp('ctxman-research-outside-');
    initGitRepo(repo);
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, 'src/retry.js'),
      'export function retryBackoff() {\n  return 250;\n}\n'
    );
    commitAll(repo, 'feat: implement retry backoff');

    const server = new MCPServer();
    const listHandler = server.server._requestHandlers.get('tools/list');
    const callHandler = server.server._requestHandlers.get('tools/call');

    const { tools } = await listHandler({ method: 'tools/list', params: {} });
    expect(tools).toHaveLength(21);
    expect(tools.slice(0, 20).map((t) => t.name)).toEqual(EXPECTED_EXISTING_TOOLS);
    for (const tool of tools) {
      expect(tool.inputSchema.properties).toHaveProperty('repos');
    }

    const researchTool = tools.find((t) => t.name === 'research');
    expect(researchTool).toBeDefined();
    expect(researchTool.inputSchema.required).toEqual(['path', 'query']);
    expect(Object.keys(researchTool.inputSchema.properties)).toEqual([
      'path',
      'query',
      'sources',
      'budget',
      'limit',
      'repos',
    ]);

    const mcpRes = await callHandler({
      method: 'tools/call',
      params: {
        name: 'research',
        arguments: { path: repo, query: 'retry backoff', sources: ['code', 'git'] },
      },
    });
    expect(mcpRes.isError).toBeFalsy();
    const mcpJson = JSON.parse(mcpRes.content[0].text);

    const cliRes = runCli(['research', 'retry backoff', repo, '--sources', 'code,git', '--json']);
    expect(cliRes.status, cliRes.stderr).toBe(0);
    const cliJson = JSON.parse(cliRes.stdout);

    expect(mcpJson.citations).toEqual(cliJson.citations);
    expect(mcpJson.warnings).toEqual(cliJson.warnings);
    expect(mcpJson.sources).toEqual(cliJson.sources);
    expect(mcpJson.budget).toBe(cliJson.budget);
    expect(mcpJson.tokens).toBe(cliJson.tokens);

    // Sandbox enforcement with --root
    const confined = new MCPServer({ root: repo });
    const confinedCall = confined.server._requestHandlers.get('tools/call');
    const badPath = await confinedCall({
      method: 'tools/call',
      params: { name: 'research', arguments: { path: outside, query: 'retry backoff' } },
    });
    expect(badPath.isError).toBe(true);

    const badRepo = await confinedCall({
      method: 'tools/call',
      params: {
        name: 'research',
        arguments: { path: repo, repos: [outside], query: 'retry backoff' },
      },
    });
    expect(badRepo.isError).toBe(true);
  });

  it('deduplicates same-file hits, supports --repo, and stays offline', () => {
    const repoA = makeTmp('ctxman-research-a-');
    const repoB = makeTmp('ctxman-research-b-');
    initGitRepo(repoA);
    initGitRepo(repoB);

    fs.mkdirSync(path.join(repoA, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(repoA, 'src/retry.js'),
      [
        'export function retryBackoffFast() {',
        '  return "retry backoff fast";',
        '}',
        '',
        'export function retryBackoffSlow() {',
        '  return "retry backoff slow";',
        '}',
      ].join('\n')
    );
    commitAll(repoA, 'feat: two retry backoff strategies');

    fs.mkdirSync(path.join(repoB, 'lib'), { recursive: true });
    fs.writeFileSync(
      path.join(repoB, 'lib/jitter.js'),
      'export function backoffJitter() {\n  return "retry backoff jitter";\n}\n'
    );
    commitAll(repoB, 'feat: jitter for retry backoff');

    // Deduplication in single repo: only 1 code citation for src/retry.js
    const dedupRes = runCli(['research', 'retry backoff', repoA, '--sources', 'code', '--json']);
    expect(dedupRes.status, dedupRes.stderr).toBe(0);
    const dedupJson = JSON.parse(dedupRes.stdout);
    const retryCodeHits = dedupJson.citations.filter(
      (c) => c.kind === 'code' && (c.ref || '').startsWith('src/retry.js')
    );
    expect(retryCodeHits).toHaveLength(1);

    // Multi-repo --repo
    const wsRes = runCli([
      'research',
      'retry backoff',
      repoA,
      '--repo',
      repoB,
      '--sources',
      'code',
      '--json',
    ]);
    expect(wsRes.status, wsRes.stderr).toBe(0);
    const wsJson = JSON.parse(wsRes.stdout);
    const aliasA = path.basename(repoA);
    const aliasB = path.basename(repoB);
    expect(wsJson.citations.some((c) => (c.ref || '').startsWith(`${aliasA}/`))).toBe(true);
    expect(wsJson.citations.some((c) => (c.ref || '').startsWith(`${aliasB}/`))).toBe(true);

    // Offline static import verification
    for (const rel of ['lib/research/index.js', 'lib/research/sources.js', 'bin/cm-research.js']) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(src).not.toMatch(/from\s+['"](?:node:)?(?:http|https|net|tls|dgram)['"]/);
      expect(src).not.toMatch(/evidence\/sources\/(?:github|gitlab)\.js/);
      expect(src).not.toMatch(/why\/discussions\.js/);
    }
  });
});
