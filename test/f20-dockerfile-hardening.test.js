import { describe, it, expect } from 'vitest';
import { auditDockerfileHardening, auditSsrfEgressSafety } from '../index.js';

const run = (content, path = 'Dockerfile') =>
  auditDockerfileHardening({ files: [{ path, content }] });
const types = (r) => r.findings.map((f) => f.type);
const DIGEST = `sha256:${'a'.repeat(64)}`;

describe('F20-3: auditDockerfileHardening', () => {
  it('flags latest tag and missing USER', () => {
    const r = run('FROM node:latest\nRUN npm ci\n');
    expect(types(r)).toEqual(expect.arrayContaining(['unpinned-base-image', 'root-user']));
    expect(r.status).toBe('dockerfile-risk');
  });

  it('flags an image with no tag', () => {
    expect(types(run('FROM node\nUSER node\n'))).toEqual(['unpinned-base-image']);
  });

  it('flags USER root and USER 0 as the last user', () => {
    expect(types(run(`FROM node:22@${DIGEST}\nUSER node\nUSER root\n`))).toEqual(['root-user']);
    const r = run(`FROM node:22@${DIGEST}\nUSER 0\n`);
    expect(r.findings[0]).toMatchObject({ type: 'root-user', line: 2 });
  });

  it('reports hardened for a pinned image with USER node', () => {
    const r = run(`FROM node:22.4.0@${DIGEST}\nUSER node\n`);
    expect(r.status).toBe('hardened');
    expect(r.findingsCount).toBe(0);
  });

  it('accepts a version tag without digest', () => {
    expect(run('FROM node:22-alpine\nUSER node\n').status).toBe('hardened');
  });

  it('flags a secret in ENV without leaking the value', () => {
    const r = run(`FROM node:22@${DIGEST}\nENV API_TOKEN=abc123xyz\nUSER node\n`);
    expect(types(r)).toEqual(['secret-in-env']);
    expect(r.findings[0].severity).toBe('critical');
    expect(r.findings[0].line).toBe(2);
    expect(r.findings[0].reason).toContain('API_TOKEN');
    expect(JSON.stringify(r)).not.toContain('abc123xyz');
  });

  it('handles legacy ENV form, ARG with default and multi-pair ENV', () => {
    const base = `FROM node:22@${DIGEST}\nUSER node\n`;
    const a = run(`${base}ENV DB_PASSWORD hunter2\n`);
    expect(types(a)).toEqual(['secret-in-env']);
    expect(JSON.stringify(a)).not.toContain('hunter2');
    expect(types(run(`${base}ARG NPM_TOKEN=tok999\n`))).toEqual(['secret-in-env']);
    const b = run(`${base}ENV A=1 SECRET_KEY="s3cr3t" B=2\n`);
    expect(types(b)).toEqual(['secret-in-env']);
    expect(JSON.stringify(b)).not.toContain('s3cr3t');
  });

  it('ignores ARG without value and variable-only values', () => {
    const base = `FROM node:22@${DIGEST}\nUSER node\n`;
    expect(run(`${base}ARG NPM_TOKEN\nENV API_TOKEN=\${NPM_TOKEN}\nENV X_SECRET=""\n`).status).toBe(
      'hardened'
    );
  });

  it('skips variable images and stage aliases', () => {
    const r = run('ARG BASE=node:22\nFROM ${BASE}\nUSER node\n');
    expect(types(r)).toEqual([]);
    const m = run(`FROM node:22@${DIGEST} AS build\nFROM build\nUSER node\n`);
    expect(types(m)).toEqual([]);
  });

  it('ignores a root build stage when the last stage sets USER app', () => {
    const r = run(
      `FROM node:22@${DIGEST} AS build\nRUN npm ci\nFROM node:22@${DIGEST}\nUSER app\n`
    );
    expect(r.status).toBe('hardened');
  });

  it('joins line continuations and ignores comments', () => {
    const r = run(
      `FROM node:22@${DIGEST}\n# ENV API_TOKEN=zzz\nENV A=1 \\\n  API_KEY=k1\nUSER node\n`
    );
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].line).toBe(3);
  });

  it('only scans Dockerfile-named paths', () => {
    const files = [
      { path: 'Dockerfile.prod', content: 'FROM node:latest\n' },
      { path: 'app.dockerfile', content: 'FROM node:latest\n' },
      { path: 'src/index.js', content: 'FROM node:latest\n' },
    ];
    const r = auditDockerfileHardening({ files });
    expect(new Set(r.findings.map((f) => f.path))).toEqual(
      new Set(['Dockerfile.prod', 'app.dockerfile'])
    );
  });

  it('has the same report keys as the SSRF auditor and finding keys', () => {
    const r = run('FROM node:latest\n');
    expect(Object.keys(r)).toEqual(Object.keys(auditSsrfEgressSafety({ files: [] })));
    expect(Object.keys(r.findings[0]).sort()).toEqual(
      ['line', 'path', 'reason', 'remediation', 'severity', 'type'].sort()
    );
    expect(auditDockerfileHardening().status).toBe('hardened');
  });
});
