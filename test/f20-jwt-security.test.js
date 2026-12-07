import { describe, it, expect } from 'vitest';
import { auditJwtSecurityConfig } from '../index.js';

const STRONG = 'a'.repeat(40);
const run = (content, path = 'src/a.js') => auditJwtSecurityConfig({ files: [{ path, content }] });
const types = (report) => report.findings.map((f) => f.type);

describe('F20-1: JWT security auditor (auditJwtSecurityConfig)', () => {
  it('reports the combined example in line and type order', () => {
    const report = run("jwt.verify(t,'abc',{algorithms:['none']})");
    expect(types(report)).toEqual(['alg-none', 'verify-missing-claims', 'weak-hmac-secret']);
    expect(report.status).toBe('jwt-risks-found');
    expect(report.findings[0]).toMatchObject({ path: 'src/a.js', line: 1, severity: 'high' });
  });

  describe('alg-none', () => {
    it('flags the none algorithm option', () => {
      const report = run(
        `jwt.sign(p, process.env.K, { algorithm: 'none' });\njwt.verify(t, k, { audience: 'a', algorithms: ["HS256", 'none'] });`
      );
      expect(types(report)).toEqual(['alg-none', 'alg-none']);
      expect(report.findings.map((f) => f.line)).toEqual([1, 2]);
    });
    it('flags jwt.decode without verify and accepts it with verify', () => {
      expect(types(run('const c = jwt.decode(t);'))).toEqual(['alg-none']);
      const ok = run(
        `const c = jwt.decode(t);\njwt.verify(t, k, { audience: 'a', issuer: 'i', algorithms: ['HS256'] });`
      );
      expect(types(ok)).toEqual([]);
    });
    it('does not report a comment mentioning alg none', () => {
      const report = run(`// never use alg: 'none'\n/* algorithms: ['none'] */\nconst x = 1;`);
      expect(report.status).toBe('clean');
    });
  });

  describe('verify-missing-claims', () => {
    it('flags a verify call without audience and issuer', () => {
      const report = run(`jwt.verify(t, process.env.K, { algorithms: ['HS256'] });`);
      expect(types(report)).toEqual(['verify-missing-claims']);
      expect(report.findings[0].severity).toBe('medium');
    });
    it('flags ignoreExpiration true as high', () => {
      const report = run(`jwtVerify(t, k, { audience: 'a', ignoreExpiration: true });`);
      expect(report.findings).toHaveLength(1);
      expect(report.findings[0]).toMatchObject({ type: 'verify-missing-claims', severity: 'high' });
    });
    it('accepts a verify call with audience and issuer', () => {
      const report = run(`jwt.verify(t, process.env.K, { audience: 'a', issuer: 'i' });`);
      expect(report.status).toBe('clean');
    });
  });

  describe('weak-hmac-secret', () => {
    it('flags short and common literal secrets', () => {
      const report = run(
        `jwt.sign(p, 'Secret');\njwt.sign(p, "${'x'.repeat(31)}");\njwt.sign(p, '${STRONG}');`
      );
      expect(types(report)).toEqual(['weak-hmac-secret', 'weak-hmac-secret']);
      expect(report.findings.map((f) => f.line)).toEqual([1, 2]);
    });
    it('accepts an environment secret and a long literal', () => {
      expect(run(`jwt.sign(p, process.env.JWT_SECRET);\njwt.sign(p, '${STRONG}');`).status).toBe(
        'clean'
      );
    });
    it('never prints the secret literal', () => {
      const report = run(`jwt.sign(p, 'hunter2-literal');`);
      expect(report.findingsCount).toBe(1);
      expect(JSON.stringify(report)).not.toContain('hunter2');
      expect(report.findings[0].reason).toContain('a literal secret of 15 characters');
    });
  });

  describe('cookie-flags', () => {
    it('flags session cookies without httpOnly or secure', () => {
      const report = run(
        `res.cookie('session', v, { httpOnly: true });\ncookies.set('AuthToken', v);`
      );
      expect(types(report)).toEqual(['cookie-flags', 'cookie-flags']);
    });
    it('flags Set-Cookie strings without the flags', () => {
      const report = run(`res.setHeader('Set-Cookie', 'sid=abc; Path=/; HttpOnly');`);
      expect(types(report)).toEqual(['cookie-flags']);
    });
    it('accepts safe cookies and unrelated cookie names', () => {
      const safe = run(
        `res.cookie('session', v, { httpOnly: true, secure: true });\nres.cookie('theme', 'dark');\nres.setHeader('Set-Cookie', 'sid=abc; Secure; HttpOnly');`
      );
      expect(safe.status).toBe('clean');
    });
  });

  it('reports a clean file', () => {
    const report = run(`export const add = (a, b) => a + b;`);
    expect(report).toMatchObject({ status: 'clean', scannedFilesCount: 1, findingsCount: 0 });
  });

  it('skips test files and unsupported extensions', () => {
    const report = auditJwtSecurityConfig({
      files: [
        { path: 'src/a.test.js', content: `jwt.sign(p, 'x');` },
        { path: 'src/__tests__/b.js', content: `jwt.sign(p, 'x');` },
        { path: 'README.md', content: `jwt.sign(p, 'x');` },
      ],
    });
    expect(report.scannedFilesCount).toBe(0);
    expect(report.status).toBe('clean');
  });

  it('sorts findings by path then line', () => {
    const report = auditJwtSecurityConfig({
      files: [
        { path: 'src/z.js', content: `jwt.sign(p, 'x');` },
        { path: 'src/b.js', content: `\njwt.sign(p, 'x');\njwt.sign(p, 'y');` },
      ],
    });
    expect(report.findings.map((f) => `${f.path}:${f.line}`)).toEqual([
      'src/b.js:2',
      'src/b.js:3',
      'src/z.js:1',
    ]);
  });
});
