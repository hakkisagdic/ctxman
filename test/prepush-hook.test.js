import { afterEach, describe, expect, test } from 'vitest';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const HOOK_PATH = fileURLToPath(new URL('../.husky/pre-push', import.meta.url));
const ZERO_SHA1 = '0'.repeat(40);
const ZERO_SHA256 = '0'.repeat(64);
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);

const tempDirs = [];

function setupHookHarness({ privateScanOutput } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-prepush-hook-'));
  tempDirs.push(tmpDir);

  const binDir = path.join(tmpDir, 'bin');
  fs.mkdirSync(binDir);

  const markerPath = path.join(tmpDir, 'npm-called.txt');
  const fakeNpmPath = path.join(binDir, 'npm');
  fs.writeFileSync(
    fakeNpmPath,
    '#!/bin/sh\nprintf \'%s\\n\' "$*" > "$CTXMAN_TEST_NPM_MARKER"\nexit 0\n',
    { mode: 0o755 }
  );

  let privateScanPath = '';
  if (privateScanOutput) {
    privateScanPath = path.join(binDir, 'private-scan');
    fs.writeFileSync(privateScanPath, '#!/bin/sh\ncat > "$CTXMAN_TEST_SCAN_STDIN"\nexit 0\n', {
      mode: 0o755,
    });
  }

  const env = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH || ''}`,
    CTXMAN_TEST_NPM_MARKER: markerPath,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'hooks.privateScan',
    GIT_CONFIG_VALUE_0: privateScanPath,
  };

  if (privateScanOutput) {
    env.CTXMAN_TEST_SCAN_STDIN = privateScanOutput;
  }

  return { tmpDir, markerPath, env };
}

function runPrePush(input, options = {}) {
  const { markerPath, env } = setupHookHarness(options);
  const result = spawnSync('/bin/sh', [HOOK_PATH, 'origin', 'https://example.invalid/repo.git'], {
    input,
    encoding: 'utf8',
    env,
  });

  const npmCalled = fs.existsSync(markerPath);
  const npmArgs = npmCalled ? fs.readFileSync(markerPath, 'utf8').trim() : null;

  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    error: result.error,
    npmCalled,
    npmArgs,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('.husky/pre-push', () => {
  test('skips npm test on a single SHA-1 delete-only push', () => {
    const stdin = `(delete) ${ZERO_SHA1} refs/heads/yol/merged-branch ${SHA_B}\n`;
    const res = runPrePush(stdin);

    expect(res.error).toBeUndefined();
    expect(res.status).toBe(0);
    expect(res.npmCalled).toBe(false);
  });

  test('skips npm test on multiple delete-only refs including SHA-256 zeros', () => {
    const stdin = [
      `(delete) ${ZERO_SHA1} refs/heads/yol/old-branch ${SHA_B}`,
      `(delete) ${ZERO_SHA256} refs/heads/yol/sha256-branch ${'d'.repeat(64)}`,
    ].join('\n');
    const res = runPrePush(`${stdin}\n`);

    expect(res.error).toBeUndefined();
    expect(res.status).toBe(0);
    expect(res.npmCalled).toBe(false);
  });

  test('runs npm test on a push-only update', () => {
    const stdin = `refs/heads/main ${SHA_A} refs/heads/main ${SHA_B}\n`;
    const res = runPrePush(stdin);

    expect(res.error).toBeUndefined();
    expect(res.status).toBe(0);
    expect(res.npmCalled).toBe(true);
    expect(res.npmArgs).toBe('test');
  });

  test.each([
    [
      'delete followed by push',
      [
        `(delete) ${ZERO_SHA1} refs/heads/yol/merged-branch ${SHA_B}`,
        `refs/heads/main ${SHA_A} refs/heads/main ${SHA_C}`,
      ].join('\n') + '\n',
    ],
    [
      'push followed by delete',
      [
        `refs/heads/main ${SHA_A} refs/heads/main ${SHA_C}`,
        `(delete) ${ZERO_SHA1} refs/heads/yol/merged-branch ${SHA_B}`,
      ].join('\n') + '\n',
    ],
  ])('runs npm test on mixed delete and push (%s)', (_label, stdin) => {
    const res = runPrePush(stdin);

    expect(res.error).toBeUndefined();
    expect(res.status).toBe(0);
    expect(res.npmCalled).toBe(true);
    expect(res.npmArgs).toBe('test');
  });

  test('runs npm test when stdin is empty', () => {
    const res = runPrePush('');

    expect(res.error).toBeUndefined();
    expect(res.status).toBe(0);
    expect(res.npmCalled).toBe(true);
    expect(res.npmArgs).toBe('test');
  });

  test('forwards stdin to hooks.privateScan before skipping npm test on delete-only push', () => {
    const scanTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-scan-out-'));
    tempDirs.push(scanTemp);
    const scanOut = path.join(scanTemp, 'scan-stdin.txt');
    const stdin = `(delete) ${ZERO_SHA1} refs/heads/yol/merged-branch ${SHA_B}\n`;

    const res = runPrePush(stdin, { privateScanOutput: scanOut });

    expect(res.error).toBeUndefined();
    expect(res.status).toBe(0);
    expect(fs.readFileSync(scanOut, 'utf8')).toBe(stdin);
    expect(res.npmCalled).toBe(false);
  });

  test('forwards stdin to hooks.privateScan and runs npm test on push-only update', () => {
    const scanTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxman-scan-out-'));
    tempDirs.push(scanTemp);
    const scanOut = path.join(scanTemp, 'scan-stdin.txt');
    const stdin = `refs/heads/main ${SHA_A} refs/heads/main ${SHA_B}\n`;

    const res = runPrePush(stdin, { privateScanOutput: scanOut });

    expect(res.error).toBeUndefined();
    expect(res.status).toBe(0);
    expect(fs.readFileSync(scanOut, 'utf8')).toBe(stdin);
    expect(res.npmCalled).toBe(true);
    expect(res.npmArgs).toBe('test');
  });
});
