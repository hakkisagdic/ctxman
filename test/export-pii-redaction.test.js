import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isValidTCKN, redactGitAuthor, resolveRedactPII } from '../lib/utils/secret-redactor.js';
import { countForModel } from '../lib/count/index.js';
import { runGitIngest } from '../bin/cm-gitingest.js';
import GitUtils from '../lib/utils/git-utils.js';
import { cleanGitEnv } from './helpers/git-env.js';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const PACK_CLI = fileURLToPath(new URL('../bin/cm-pack.js', import.meta.url));
const WHO_CLI = fileURLToPath(new URL('../bin/cm-who.js', import.meta.url));

/** Assemble a synthetic 11-digit TCKN with valid NVI mod-10 / mod-11 checksums at runtime */
function makeFakeTCKN() {
  const base = [4, 7, 2, 9, 1, 5, 8, 3, 6];
  const oddSum = base[0] + base[2] + base[4] + base[6] + base[8];
  const evenSum = base[1] + base[3] + base[5] + base[7];
  const d10 = (((oddSum * 7 - evenSum) % 10) + 10) % 10;
  const d11 = (base.reduce((sum, digit) => sum + digit, 0) + d10) % 10;
  return [...base, d10, d11].join('');
}

/** Assemble a synthetic TR IBAN with valid ISO-13616 mod-97 check digits at runtime */
function makeFakeTrIban() {
  const bban = ['0006', '2000', '1400', '0062', '9100', '18'].join('');
  const remainder = BigInt(`${bban}292700`) % 97n;
  const check = String(98n - remainder).padStart(2, '0');
  return `TR${check}${bban}`;
}

/** Assemble a synthetic Turkish mobile phone number at runtime */
function makeFakeTrPhone() {
  return ['0', '532', '419', '82', '15'].join('');
}

/** Assemble a synthetic example.com email address at runtime */
function makeFakeEmail(localPart) {
  return [localPart, ['example', 'com'].join('.')].join('@');
}

function runGit(cwd, args, envExtra = {}) {
  return execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...cleanGitEnv(),
      ...envExtra,
    },
    stdio: 'pipe',
  }).trim();
}

describe('KVKK/BDDK PII masking across exports (default ON)', () => {
  let repoDir;
  let homeDir;
  let fakePII;
  let authorEmail;
  let savedHome;
  let savedProfile;
  let savedPolicyEnv;

  const baseEnv = () => {
    const env = {
      ...process.env,
      HOME: homeDir,
      USERPROFILE: homeDir,
    };
    delete env.CTXMAN_POLICY;
    return env;
  };

  const runNode = (entry, args) =>
    spawnSync(process.execPath, [entry, ...args], {
      cwd: repoDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: baseEnv(),
    });

  const writeProjectPolicy = (doc) => {
    fs.mkdirSync(path.join(repoDir, '.ctxman'), { recursive: true });
    fs.writeFileSync(path.join(repoDir, '.ctxman', 'policy.json'), JSON.stringify(doc, null, 2));
  };

  const writeUserConfig = (doc) => {
    fs.mkdirSync(path.join(homeDir, '.ctxman'), { recursive: true });
    fs.writeFileSync(path.join(homeDir, '.ctxman', 'config.json'), JSON.stringify(doc, null, 2));
  };

  beforeEach(() => {
    savedHome = process.env.HOME;
    savedProfile = process.env.USERPROFILE;
    savedPolicyEnv = process.env.CTXMAN_POLICY;

    repoDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-pii-repo-')));
    homeDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-pii-home-')));
    process.env.HOME = homeDir;
    process.env.USERPROFILE = homeDir;
    delete process.env.CTXMAN_POLICY;

    const tckn = makeFakeTCKN();
    const iban = makeFakeTrIban();
    const phone = makeFakeTrPhone();
    const email = makeFakeEmail('musteri');
    authorEmail = makeFakeEmail('ada.lovelace');
    fakePII = { tckn, iban, phone, email };

    expect(isValidTCKN(tckn)).toBe(true);
    expect(BigInt(`${iban.slice(4)}2927${iban.slice(2, 4)}`) % 97n).toBe(1n);

    runGit(repoDir, ['init', '-q']);
    fs.mkdirSync(path.join(repoDir, 'src', email), { recursive: true });

    fs.writeFileSync(
      path.join(repoDir, 'src', 'customer.js'),
      [
        'export function getCustomerContact() {',
        `  const tckn = "${tckn}";`,
        `  const iban = "${iban}";`,
        `  const phone = "${phone}";`,
        `  const email = "${email}";`,
        '  return { tckn, iban, phone, email };',
        '}',
        '',
      ].join('\n'),
      'utf8'
    );

    // Path carrying all four PII values so path-based context exports (--context-export) exercise them too
    fs.writeFileSync(
      path.join(repoDir, 'src', email, `rec-${tckn}-${iban}-${phone}.js`),
      'export const recordVersion = 1;\n',
      'utf8'
    );

    runGit(repoDir, ['add', '.']);
    runGit(repoDir, ['commit', '-m', 'feat: add customer contact fixture'], {
      GIT_AUTHOR_NAME: 'Ada Lovelace',
      GIT_AUTHOR_EMAIL: authorEmail,
      GIT_COMMITTER_NAME: 'Ada Lovelace',
      GIT_COMMITTER_EMAIL: authorEmail,
      GIT_AUTHOR_DATE: '2026-10-01T12:00:00Z',
      GIT_COMMITTER_DATE: '2026-10-01T12:00:00Z',
    });
  });

  afterEach(() => {
    process.env.HOME = savedHome;
    process.env.USERPROFILE = savedProfile;
    if (savedPolicyEnv === undefined) delete process.env.CTXMAN_POLICY;
    else process.env.CTXMAN_POLICY = savedPolicyEnv;
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  });

  function expectAllPIIMasked(output) {
    expect(output).not.toContain(fakePII.tckn);
    expect(output).not.toContain(fakePII.iban);
    expect(output).not.toContain(fakePII.phone);
    expect(output).not.toContain(fakePII.email);
    expect(output).toContain('[REDACTED:TCKN]');
    expect(output).toContain('[REDACTED:TR_IBAN]');
    expect(output).toContain('[REDACTED:TR_PHONE]');
    expect(output).toContain('[REDACTED:EMAIL]');
  }

  function expectAllPIIRaw(output) {
    expect(output).toContain(fakePII.tckn);
    expect(output).toContain(fakePII.iban);
    expect(output).toContain(fakePII.phone);
    expect(output).toContain(fakePII.email);
  }

  it('resolves redactPII precedence: cliValue > policyValue > user config > default true', () => {
    expect(resolveRedactPII()).toBe(true);
    writeUserConfig({ redactPII: false });
    expect(resolveRedactPII()).toBe(false);
    expect(resolveRedactPII({ policyValue: true })).toBe(true);
    expect(resolveRedactPII({ policyValue: false })).toBe(false);
    expect(resolveRedactPII({ cliValue: true, policyValue: false })).toBe(true);
    expect(resolveRedactPII({ cliValue: false, policyValue: true })).toBe(false);

    fs.rmSync(path.join(homeDir, '.ctxman', 'config.json'), { force: true });
    const normalAuthor = redactGitAuthor({ name: 'Ada Lovelace', email: authorEmail });
    expect(normalAuthor).toEqual({ name: 'Ada Lovelace', email: '[REDACTED:EMAIL]' });
    const emailAsName = redactGitAuthor({ name: authorEmail, email: authorEmail });
    expect(emailAsName).toEqual({ name: '[REDACTED:EMAIL]', email: '[REDACTED:EMAIL]' });
    const rawAuthor = redactGitAuthor(
      { name: 'Ada Lovelace', email: authorEmail },
      { redactPII: false }
    );
    expect(rawAuthor).toEqual({ name: 'Ada Lovelace', email: authorEmail });
  });

  it('--gitingest masks PII by default and honours --no-redact-pii and policy redactPII: false', () => {
    const def = runNode(CLI, ['--cli', '--simple', '--gitingest']);
    expect(def.status).toBe(0);
    expectAllPIIMasked(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));

    const cliOff = runNode(CLI, ['--cli', '--simple', '--gitingest', '--no-redact-pii']);
    expect(cliOff.status).toBe(0);
    expectAllPIIRaw(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));

    writeProjectPolicy({ version: 1, redactPII: false });
    const policyOff = runNode(CLI, ['--cli', '--simple', '--gitingest']);
    expect(policyOff.status).toBe(0);
    expectAllPIIRaw(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));
  });

  it.each([
    ['markdown', 'llm-context.md'],
    ['json', 'llm-context.json'],
    ['toon', 'llm-context.toon'],
  ])(
    '--context-export -o %s masks PII by default and honours --no-redact-pii and policy redactPII: false',
    (format, fileName) => {
      const def = runNode(CLI, ['--cli', '--simple', '--context-export', '-o', format]);
      expect(def.status).toBe(0);
      expectAllPIIMasked(fs.readFileSync(path.join(repoDir, fileName), 'utf8'));

      const cliOff = runNode(CLI, [
        '--cli',
        '--simple',
        '--context-export',
        '-o',
        format,
        '--no-redact-pii',
      ]);
      expect(cliOff.status).toBe(0);
      expectAllPIIRaw(fs.readFileSync(path.join(repoDir, fileName), 'utf8'));

      writeProjectPolicy({ version: 1, redactPII: false });
      const policyOff = runNode(CLI, ['--cli', '--simple', '--context-export', '-o', format]);
      expect(policyOff.status).toBe(0);
      expectAllPIIRaw(fs.readFileSync(path.join(repoDir, fileName), 'utf8'));
    }
  );

  it('--save-report --method-level masks PII in method content by default and honours --no-redact-pii', () => {
    const def = runNode(CLI, ['--cli', '--simple', '--save-report', '--method-level']);
    expect(def.status).toBe(0);
    expectAllPIIMasked(fs.readFileSync(path.join(repoDir, 'token-analysis-report.json'), 'utf8'));

    const cliOff = runNode(CLI, [
      '--cli',
      '--simple',
      '--save-report',
      '--method-level',
      '--no-redact-pii',
    ]);
    expect(cliOff.status).toBe(0);
    expectAllPIIRaw(fs.readFileSync(path.join(repoDir, 'token-analysis-report.json'), 'utf8'));
  });

  it('--gitingest-from-report and --gitingest-from-context mask PII by default and honour --no-redact-pii', () => {
    expect(runNode(CLI, ['--cli', '--simple', '--save-report']).status).toBe(0);
    expect(runNode(CLI, ['--cli', '--simple', '--context-export']).status).toBe(0);

    const fromReport = runNode(CLI, ['--gitingest-from-report']);
    expect(fromReport.status).toBe(0);
    expectAllPIIMasked(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));

    const fromReportOff = runNode(CLI, ['--gitingest-from-report', '--no-redact-pii']);
    expect(fromReportOff.status).toBe(0);
    expectAllPIIRaw(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));

    const fromContext = runNode(CLI, ['--gitingest-from-context']);
    expect(fromContext.status).toBe(0);
    expectAllPIIMasked(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));

    const fromContextOff = runNode(CLI, ['--gitingest-from-context', '--no-redact-pii']);
    expect(fromContextOff.status).toBe(0);
    expectAllPIIRaw(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));

    // Unredacted intermediate report/context (with raw PII paths) must still be masked by default
    expect(runNode(CLI, ['--cli', '--simple', '--save-report', '--no-redact-pii']).status).toBe(0);
    expect(runNode(CLI, ['--cli', '--simple', '--context-export', '--no-redact-pii']).status).toBe(
      0
    );

    const fromRawReport = runNode(CLI, ['--gitingest-from-report']);
    expect(fromRawReport.status).toBe(0);
    expectAllPIIMasked(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));

    const fromRawContext = runNode(CLI, ['--gitingest-from-context']);
    expect(fromRawContext.status).toBe(0);
    expectAllPIIMasked(fs.readFileSync(path.join(repoDir, 'digest.txt'), 'utf8'));
  });

  it('pack masks PII by default and honours --no-redact-pii and policy/config redactPII: false', () => {
    const def = runNode(PACK_CLI, ['--style', 'plain', '-q']);
    expect(def.status).toBe(0);
    expectAllPIIMasked(def.stdout);

    const cliOff = runNode(PACK_CLI, ['--style', 'plain', '--no-redact-pii', '-q']);
    expect(cliOff.status).toBe(0);
    expectAllPIIRaw(cliOff.stdout);

    writeUserConfig({ redactPII: false });
    const configOff = runNode(PACK_CLI, ['--style', 'plain', '-q']);
    expect(configOff.status).toBe(0);
    expectAllPIIRaw(configOff.stdout);

    fs.rmSync(path.join(homeDir, '.ctxman', 'config.json'), { force: true });
    writeProjectPolicy({ version: 1, redactPII: false });
    const policyOff = runNode(PACK_CLI, ['--style', 'plain', '-q']);
    expect(policyOff.status).toBe(0);
    expectAllPIIRaw(policyOff.stdout);
  });

  it('who masks author email while keeping author name, and honours --no-redact-pii and redactPII: false', () => {
    const def = runNode(WHO_CLI, ['src/customer.js']);
    expect(def.status).toBe(0);
    expect(def.stdout).toContain('Ada Lovelace');
    expect(def.stdout).not.toContain(authorEmail);
    expect(def.stdout).toContain('[REDACTED:EMAIL]');

    const cliOff = runNode(WHO_CLI, ['src/customer.js', '--no-redact-pii']);
    expect(cliOff.status).toBe(0);
    expect(cliOff.stdout).toContain('Ada Lovelace');
    expect(cliOff.stdout).toContain(authorEmail);

    writeProjectPolicy({ version: 1, redactPII: false });
    const policyOff = runNode(WHO_CLI, ['src/customer.js']);
    expect(policyOff.status).toBe(0);
    expect(policyOff.stdout).toContain('Ada Lovelace');
    expect(policyOff.stdout).toContain(authorEmail);
  });

  it('countForModel --api masks PII before sending documents to Anthropic', async () => {
    const sentPayloads = [];
    const client = {
      messages: {
        countTokens: async (request) => {
          sentPayloads.push(request.messages[0].content);
          return { input_tokens: 10 };
        },
      },
    };

    await countForModel(repoDir, { model: 'claude-sonnet-5-5', api: true, client });
    const joined = sentPayloads.join('\n');
    expectAllPIIMasked(joined);

    sentPayloads.length = 0;
    await countForModel(repoDir, {
      model: 'claude-sonnet-5-5',
      api: true,
      redactPII: false,
      client,
    });
    expectAllPIIRaw(sentPayloads.join('\n'));
  });

  it('cm-gitingest (ctxman github) masks PII in contents and paths by default and honours --no-redact-pii', async () => {
    const tempDir = path.join(repoDir, '.ctxman', 'temp');
    const outputDir = path.join(repoDir, 'docs');
    const gitUtils = new GitUtils({ outputDir, tempDir });
    gitUtils.getRepositoryInfo = async () => {
      throw new Error('offline test');
    };
    gitUtils.cloneRepository = (repoInfo) => {
      const dest = path.join(tempDir, repoInfo.fullName.replace('/', '-'));
      fs.rmSync(dest, { recursive: true, force: true });
      fs.mkdirSync(tempDir, { recursive: true });
      execFileSync('git', ['clone', '--quiet', '--', `file://${repoDir}`, dest], {
        env: cleanGitEnv(),
        stdio: 'pipe',
      });
      return dest;
    };

    const defaultOut = path.join(outputDir, 'owner-repo-gitingest-default.txt');
    await runGitIngest(['owner/repo', '-o', defaultOut], { gitUtils, cwd: repoDir });
    expectAllPIIMasked(fs.readFileSync(defaultOut, 'utf8'));

    const rawOut = path.join(outputDir, 'owner-repo-gitingest-raw.txt');
    await runGitIngest(['owner/repo', '-o', rawOut, '--no-redact-pii'], {
      gitUtils,
      cwd: repoDir,
    });
    expectAllPIIRaw(fs.readFileSync(rawOut, 'utf8'));
  });
});
