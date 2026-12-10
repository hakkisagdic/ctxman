import { describe, it, expect } from 'vitest';
import { detectAiCodeSmells, auditSsrfEgressSafety } from '../index.js';
import { scaled } from './helpers/load-scale.js';

describe('F20-2: AI Code Smells Detector (detectAiCodeSmells)', () => {
  describe('empty-catch detection', () => {
    it('flags single-line empty catch with exact line and high severity', () => {
      const report = detectAiCodeSmells({
        files: [{ path: 'src/app.js', content: 'try { x() } catch (e) {}' }],
      });

      expect(report.status).toBe('ai-smells-found');
      expect(report.scannedFilesCount).toBe(1);
      expect(report.findingsCount).toBe(1);
      expect(report.findings[0]).toMatchObject({
        type: 'empty-catch',
        path: 'src/app.js',
        line: 1,
        severity: 'high',
      });
      expect(report.findings[0].reason.length).toBeGreaterThan(0);
      expect(report.findings[0].remediation.length).toBeGreaterThan(0);
    });

    it('reports exact line for multiline empty catch and optional catch binding', () => {
      const report = detectAiCodeSmells({
        files: [
          {
            path: 'src/worker.ts',
            content: ['try {', '  x();', '} catch (e) {', '}', 'try { y(); } catch {}'].join('\n'),
          },
        ],
      });

      expect(report.findingsCount).toBe(2);
      expect(report.findings[0]).toMatchObject({ type: 'empty-catch', line: 3, severity: 'high' });
      expect(report.findings[1]).toMatchObject({ type: 'empty-catch', line: 5, severity: 'high' });
    });

    it('flags comment-only catch blocks and ignores catch blocks with statements', () => {
      const commentOnly = detectAiCodeSmells({
        files: [
          {
            path: 'src/ignore.js',
            content: [
              'try { a(); } catch (e) { /* ignore */ }',
              'try { b(); } catch (e) {',
              '  // ignore',
              '}',
            ].join('\n'),
          },
        ],
      });
      expect(commentOnly.findingsCount).toBe(2);
      expect(commentOnly.findings.every((f) => f.type === 'empty-catch')).toBe(true);
      expect(commentOnly.findings.map((f) => f.line)).toEqual([1, 2]);

      const handled = detectAiCodeSmells({
        files: [
          {
            path: 'src/handled.js',
            content: [
              'try { a(); } catch (e) { log(e) }',
              'try { b(); } catch (e) { /* note */ log(e); }',
              'promise.catch(() => {});',
            ].join('\n'),
          },
        ],
      });
      expect(handled.status).toBe('clean');
      expect(handled.findingsCount).toBe(0);
      expect(handled.findings).toEqual([]);
    });
  });

  describe('placeholder-todo detection', () => {
    it('flags placeholder TODO/FIXME comments and throw new Error("not implemented")', () => {
      const report = detectAiCodeSmells({
        files: [
          {
            path: 'src/service.js',
            content: "// TODO: implement later\nthrow new Error('not implemented');",
          },
        ],
      });

      expect(report.status).toBe('ai-smells-found');
      expect(report.findingsCount).toBe(2);
      expect(report.findings[0]).toMatchObject({
        type: 'placeholder-todo',
        path: 'src/service.js',
        line: 1,
        severity: 'medium',
      });
      expect(report.findings[1]).toMatchObject({
        type: 'placeholder-todo',
        path: 'src/service.js',
        line: 2,
        severity: 'medium',
      });
    });

    it('detects TODO/FIXME placeholder variants and ignores non-placeholder TODOs', () => {
      const report = detectAiCodeSmells({
        files: [
          {
            path: 'src/variants.mjs',
            content: [
              '// FIXME: stub',
              '/* TODO: not implemented */',
              '// TODO: finish later',
              'throw new Error("Not Implemented");',
              'throw new Error(`not implemented yet`);',
              '// TODO: rename variable',
            ].join('\n'),
          },
        ],
      });

      expect(report.findingsCount).toBe(5);
      expect(report.findings.map((f) => f.line)).toEqual([1, 2, 3, 4, 5]);
      expect(report.findings.every((f) => f.type === 'placeholder-todo')).toBe(true);
      expect(report.findings.every((f) => f.severity === 'medium')).toBe(true);
    });
  });

  describe('fake-constant-return detection', () => {
    it('flags constant returns annotated with mock/stub/fake/placeholder comments', () => {
      const report = detectAiCodeSmells({
        files: [
          {
            path: 'src/auth.cjs',
            content: [
              'function b() {',
              '  return true; // mock',
              '}',
              'function c() { return false // stub',
              '}',
              'function d() { return null; /* fake */ }',
              'function e() { return 0; // placeholder',
              '}',
              'function f() { return []; /* mock list */ }',
            ].join('\n'),
          },
        ],
      });

      expect(report.findingsCount).toBe(5);
      expect(report.findings.map((f) => f.line)).toEqual([2, 4, 6, 7, 9]);
      expect(report.findings.every((f) => f.type === 'fake-constant-return')).toBe(true);
      expect(report.findings.every((f) => f.severity === 'high')).toBe(true);
    });

    it('does not flag plain constant returns or non-matching constants', () => {
      const report = detectAiCodeSmells({
        files: [
          {
            path: 'src/ok.js',
            content: [
              'function a() { return true; }',
              'function b() { return true; // active flag }',
              'function c() { return 0.5; // mock }',
              'function d() { return [1]; // mock }',
            ].join('\n'),
          },
        ],
      });

      expect(report.status).toBe('clean');
      expect(report.findingsCount).toBe(0);
    });
  });

  describe('file extension and test path filtering', () => {
    it('skips test files and unsupported extensions without incrementing scannedFilesCount', () => {
      const dirtyContent = [
        'try { x(); } catch (e) {}',
        '// TODO: implement later',
        'function f() { return true; // mock',
        '}',
      ].join('\n');

      const report = detectAiCodeSmells({
        files: [
          { path: 'a.test.js', content: dirtyContent },
          { path: 'src/foo.spec.ts', content: dirtyContent },
          { path: 'src/__tests__/helper.tsx', content: dirtyContent },
          { path: 'src\\__tests__\\win.jsx', content: dirtyContent },
          { path: 'README.md', content: dirtyContent },
          { path: 'data.json', content: '{"a": 1}' },
          { path: 'script.py', content: 'pass' },
        ],
      });

      expect(report.status).toBe('clean');
      expect(report.scannedFilesCount).toBe(0);
      expect(report.findingsCount).toBe(0);
      expect(report.findings).toEqual([]);
    });

    it('scans all supported JS/TS extensions (.js, .mjs, .cjs, .ts, .tsx, .jsx)', () => {
      const report = detectAiCodeSmells({
        files: [
          { path: 'a.js', content: 'export const a = 1;' },
          { path: 'b.mjs', content: 'export const b = 2;' },
          { path: 'c.cjs', content: 'module.exports = 3;' },
          { path: 'd.ts', content: 'export const d: number = 4;' },
          { path: 'e.tsx', content: 'export const E = () => <div />;' },
          { path: 'f.jsx', content: 'export const F = () => <span />;' },
        ],
      });

      expect(report.status).toBe('clean');
      expect(report.scannedFilesCount).toBe(6);
      expect(report.findingsCount).toBe(0);
    });
  });

  describe('report contract & class sweep', () => {
    it('matches the report key set of auditSsrfEgressSafety and finding shape', () => {
      const ssrfClean = auditSsrfEgressSafety({ files: [] });
      const smellsClean = detectAiCodeSmells({ files: [] });
      expect(Object.keys(smellsClean)).toEqual(Object.keys(ssrfClean));

      const ssrfHit = auditSsrfEgressSafety({
        files: [{ path: 'api.js', content: 'fetch(req.body.url);' }],
      });
      const smellsHit = detectAiCodeSmells({
        files: [{ path: 'a.js', content: 'try { x() } catch (e) {}' }],
      });
      expect(Object.keys(smellsHit)).toEqual(Object.keys(ssrfHit));
      expect(Object.keys(smellsHit.findings[0])).toEqual([
        'type',
        'path',
        'line',
        'severity',
        'reason',
        'remediation',
      ]);
    });
  });

  describe('edge cases and Proves command behavior', () => {
    it('handles empty options, comments, strings, JSX apostrophes, and regex literals', () => {
      expect(detectAiCodeSmells()).toMatchObject({
        status: 'clean',
        scannedFilesCount: 0,
        findingsCount: 0,
        findings: [],
      });

      const report = detectAiCodeSmells({
        files: [
          {
            path: 'src/edge.jsx',
            content: [
              '// try { x() } catch (e) {}',
              'const s = "catch (e) {}";',
              "const El = () => <p>It's ok</p>;",
              'try { x() } catch (e) {}',
              'const re = /foo\\//;',
              'function check() { return true; // mock',
              '}',
            ].join('\n'),
          },
        ],
      });

      expect(report.findingsCount).toBe(2);
      expect(report.findings[0]).toMatchObject({ type: 'empty-catch', line: 4 });
      expect(report.findings[1]).toMatchObject({ type: 'fake-constant-return', line: 6 });
    });

    it('produces findingsCount > 0 for the Proves snippet', () => {
      const report = detectAiCodeSmells({
        files: [{ path: 'a.js', content: 'try { x() } catch (e) {}\n// TODO: implement\n' }],
      });

      expect(report.findingsCount).toBe(2);
    });

    it('reports a block comment TODO whose trigger word is on a later line at the TODO line', () => {
      const report = detectAiCodeSmells({
        files: [
          {
            path: 'src/block.js',
            content: [
              'const a = 1;',
              '/*',
              ' * TODO: this handler',
              ' * needs to be done later',
              ' */',
            ].join('\n'),
          },
        ],
      });

      expect(report.findingsCount).toBe(1);
      expect(report.findings[0]).toMatchObject({ type: 'placeholder-todo', line: 3 });
    });

    it(
      'stays linear on 1 MB comment-heavy and finding-heavy inputs',
      () => {
        const MB = 1024 * 1024;
        const makeInputs = (bytes) => {
          const fill = (unit) => unit.repeat(Math.ceil(bytes / unit.length));
          return [
            `/*\n${fill(' * TODO note about this thing\n')}*/\n`,
            `// ${fill('TODO ')}\n`,
            fill('try { x() } catch (e) {}\n'),
          ];
        };
        const smallInputs = makeInputs(MB / 8);
        const fullInputs = makeInputs(MB);

        const runBatch = (batch) => {
          const cpuStart = process.cpuUsage();
          const batchReports = batch.map((content) =>
            detectAiCodeSmells({ files: [{ path: 'big.js', content }] })
          );
          const cpuDelta = process.cpuUsage(cpuStart);
          return { cpuMs: (cpuDelta.user + cpuDelta.system) / 1000, reports: batchReports };
        };

        // Warm up JIT on 1/8 input before timing
        runBatch(smallInputs);

        let bestSmallMs = Number.POSITIVE_INFINITY;
        let bestFullMs = Number.POSITIVE_INFINITY;
        let reports = null;
        for (let i = 0; i < 3; i++) {
          const small = runBatch(smallInputs);
          const full = runBatch(fullInputs);
          bestSmallMs = Math.min(bestSmallMs, small.cpuMs);
          bestFullMs = Math.min(bestFullMs, full.cpuMs);
          reports = full.reports;
        }

        expect(reports[0].findingsCount).toBe(0);
        expect(reports[1].findingsCount).toBe(0);
        expect(reports[2].findingsCount).toBe(Math.ceil(MB / 25));
        expect(reports[2].findings.at(-1).line).toBe(Math.ceil(MB / 25));
        // Linear scales ~8x from 1/8 MB to 1 MB; quadratic scales ~64x.
        expect(bestFullMs / Math.max(bestSmallMs, 0.5)).toBeLessThan(24);
      },
      scaled(60_000)
    );
  });
});
