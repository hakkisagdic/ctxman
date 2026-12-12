import { describe, it, expect } from 'vitest';
import { auditUnboundedPagination } from '../index.js';
import { scaled } from './helpers/load-scale.js';

describe('F20-4: Unbounded Pagination Auditor (auditUnboundedPagination)', () => {
  describe('unbounded-find detection', () => {
    it('flags prisma findMany without take or limit (Kabul #2)', () => {
      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/r.js',
            content: 'const rows = await prisma.user.findMany({ where: { active: true } });',
          },
        ],
      });

      expect(report.status).toBe('unbounded-lists-found');
      expect(report.scannedFilesCount).toBe(1);
      expect(report.findingsCount).toBe(1);
      expect(report.findings[0]).toMatchObject({
        type: 'unbounded-find',
        path: 'src/r.js',
        line: 1,
        severity: 'high',
      });
      expect(report.findings[0].reason.length).toBeGreaterThan(0);
      expect(report.findings[0].remediation.length).toBeGreaterThan(0);
    });

    it('flags Mongoose, Sequelize, TypeORM, and MongoDB unbounded finds', () => {
      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/repos.ts',
            content: [
              'const a = await prisma.user.findMany();',
              'const b = await User.find({ active: true });',
              'const c = await User.find();',
              "const d = await Order.findAll({ where: { status: 'paid' } });",
              'const e = await userRepository.find({ where: { active: true } });',
              "const f = await repo.createQueryBuilder('u').where('u.active = true').getMany();",
              "const g = await db.collection('users').find({ active: true }).toArray();",
            ].join('\n'),
          },
        ],
      });

      expect(report.status).toBe('unbounded-lists-found');
      expect(report.findingsCount).toBe(7);
      expect(report.findings.map((f) => f.line)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(report.findings.every((f) => f.type === 'unbounded-find')).toBe(true);
      expect(report.findings.every((f) => f.severity === 'high')).toBe(true);
    });

    it('allows bounded finds, array.find callbacks, and single-row lookups (Kabul #3)', () => {
      const boundedSnippet =
        'const rows = await prisma.user.findMany({ where: { active: true }, take: 100 });';
      const kabulClean = auditUnboundedPagination({
        files: [{ path: 'src/r.js', content: boundedSnippet }],
      });
      expect(kabulClean.status).toBe('clean');
      expect(kabulClean.findingsCount).toBe(0);

      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/bounded.js',
            content: [
              'const a = await prisma.user.findMany({ take: 50 });',
              'const b = await User.find({ active: true }).limit(50);',
              'const c = await User.find({ active: true }, null, { limit: 50 });',
              "const d = await Order.findAll({ where: { status: 'paid' }, limit: 25 });",
              'const e = await userRepository.find({ where: { active: true }, take: 25 });',
              "const f = await repo.createQueryBuilder('u').take(25).getMany();",
              "const g = await repo.createQueryBuilder('u').limit(25).getMany();",
              "const h = await db.collection('users').find({ active: true }).limit(100).toArray();",
              'const i = items.find((x) => x.id === id);',
              'const j = users.find(function (u) { return u.active; });',
              'const k = Users.find((u) => u.active);',
              'const l = ITEMS.find(isMatch);',
              'const m = await prisma.user.findUnique({ where: { id } });',
              'const n = await User.findOne({ email });',
            ].join('\n'),
          },
        ],
      });

      expect(report.status).toBe('clean');
      expect(report.findingsCount).toBe(0);
      expect(report.findings).toEqual([]);
    });
  });

  describe('sql-no-limit detection', () => {
    it('flags SELECT queries without LIMIT, FETCH FIRST, TOP, or id equality filter', () => {
      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/queries.js',
            content: [
              "const q1 = 'SELECT * FROM users';",
              'const q2 = "SELECT id, email FROM users WHERE active = true";',
              "const q3 = 'select * from products';",
              'const q4 = `',
              '  SELECT id, name',
              '  FROM orders',
              '  WHERE status = ${status}',
              '`;',
            ].join('\n'),
          },
        ],
      });

      expect(report.status).toBe('unbounded-lists-found');
      expect(report.findingsCount).toBe(4);
      expect(report.findings.map((f) => f.line)).toEqual([1, 2, 3, 5]);
      expect(report.findings.every((f) => f.type === 'sql-no-limit')).toBe(true);
      expect(report.findings.every((f) => f.severity === 'high')).toBe(true);
    });

    it('allows SELECT queries with id filters, limits, aggregates, or non-table text', () => {
      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/safe-sql.js',
            content: [
              "const a = 'SELECT * FROM users WHERE id = $1';",
              "const b = 'SELECT * FROM orders WHERE order_id = ?';",
              "const c = 'SELECT * FROM orders WHERE o.user_id = $1';",
              "const d = 'SELECT * FROM users LIMIT 50';",
              "const e = 'SELECT * FROM users FETCH FIRST 20 ROWS ONLY';",
              "const f = 'SELECT TOP 10 * FROM users';",
              "const g = 'SELECT COUNT(*) FROM users';",
              "const h = 'SELECT 1';",
              "const i = 'Select an option';",
            ].join('\n'),
          },
        ],
      });

      expect(report.status).toBe('clean');
      expect(report.findingsCount).toBe(0);
    });
  });

  describe('client-limit-unclamped detection', () => {
    it('flags unclamped client pagination limits and ignores clamps placed too far later', () => {
      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/routes.js',
            content: [
              'const limit = Number(req.query.limit) || 20;',
              'const pageSize = parseInt(req.query.pageSize, 10);',
              "const spLimit = Number(url.searchParams.get('limit'));",
              'const rows = await prisma.user.findMany({ take: Number(req.query.limit) });',
              'const late = Number(req.query.limit) || 20;',
              'const a = 1;',
              'const b = 2;',
              'const c = 3;',
              'const d = 4;',
              'const clampedLate = Math.min(late, 100);',
            ].join('\n'),
          },
        ],
      });

      expect(report.status).toBe('unbounded-lists-found');
      expect(report.findingsCount).toBe(5);
      expect(report.findings.map((f) => f.line)).toEqual([1, 2, 3, 4, 5]);
      expect(report.findings.every((f) => f.type === 'client-limit-unclamped')).toBe(true);
      expect(report.findings.every((f) => f.severity === 'medium')).toBe(true);
    });

    it('allows limits clamped via Math.min, clamp, or comparison within 3 lines', () => {
      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/clamped.js',
            content: [
              'const limit1 = Math.min(Number(req.query.limit) || 20, 100);',
              'const pageSize = clamp(Number(req.query.pageSize) || 20, 1, 100);',
              'const limit2 = Number(req.query.limit) || 20;',
              'const offset2 = Number(req.query.offset) || 0;',
              'if (limit2 > 100) return res.status(400).end();',
              "const limit3 = Number(searchParams.get('limit')) || 20;",
              'if (limit3 > MAX_LIMIT) limit3 = MAX_LIMIT;',
            ].join('\n'),
          },
        ],
      });

      expect(report.status).toBe('clean');
      expect(report.findingsCount).toBe(0);
    });
  });

  describe('file filtering, comments, sorting, report contract, and scale', () => {
    it('skips test files and unsupported extensions without incrementing scannedFilesCount', () => {
      const dirty = [
        'const rows = await prisma.user.findMany();',
        "const q = 'SELECT * FROM users';",
        'const limit = Number(req.query.limit);',
      ].join('\n');

      const report = auditUnboundedPagination({
        files: [
          { path: 'a.test.js', content: dirty },
          { path: 'src/foo.spec.ts', content: dirty },
          { path: 'src/__tests__/helper.tsx', content: dirty },
          { path: 'src\\__tests__\\win.jsx', content: dirty },
          { path: 'README.md', content: dirty },
          { path: 'data.json', content: '{"a": 1}' },
          { path: 'script.py', content: 'pass' },
        ],
      });

      expect(report.status).toBe('clean');
      expect(report.scannedFilesCount).toBe(0);
      expect(report.findingsCount).toBe(0);
      expect(report.findings).toEqual([]);
    });

    it('scans all supported JS/TS extensions and ignores findings inside comments', () => {
      const commented = [
        '// await prisma.user.findMany();',
        '/* const q = "SELECT * FROM users"; */',
        '/*\n * const limit = req.query.limit;\n */',
        'export const ok = 1;',
      ].join('\n');

      const report = auditUnboundedPagination({
        files: [
          { path: 'a.js', content: commented },
          { path: 'b.mjs', content: commented },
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

    it('sorts findings by path then line and satisfies the report contract', () => {
      expect(auditUnboundedPagination()).toMatchObject({
        status: 'clean',
        scannedFilesCount: 0,
        findingsCount: 0,
        findings: [],
      });

      const report = auditUnboundedPagination({
        files: [
          {
            path: 'src/z.js',
            content: 'const a = await prisma.user.findMany();\nconst b = "SELECT * FROM users";',
          },
          {
            path: 'src/a.js',
            content: 'const limit = req.query.limit;\nconst rows = await User.find();',
          },
        ],
      });

      expect(Object.keys(report)).toEqual([
        'status',
        'scannedFilesCount',
        'findingsCount',
        'findings',
        'summary',
      ]);
      expect(Object.keys(report.findings[0])).toEqual([
        'type',
        'path',
        'line',
        'severity',
        'reason',
        'remediation',
      ]);
      expect(report.findings.map((f) => [f.path, f.line, f.type])).toEqual([
        ['src/a.js', 1, 'client-limit-unclamped'],
        ['src/a.js', 2, 'unbounded-find'],
        ['src/z.js', 1, 'unbounded-find'],
        ['src/z.js', 2, 'sql-no-limit'],
      ]);
    });

    it(
      'processes a 5,000-line file linearly without timeout',
      () => {
        const makeContent = (totalLines) => {
          const lines = Array.from(
            { length: totalLines - 3 },
            (_, idx) => `// benign line ${idx + 1}`
          );
          lines.push('const rows = await prisma.user.findMany({ where: { active: true } });');
          lines.push("const sql = 'SELECT * FROM audit_logs';");
          lines.push('const limit = req.query.limit;');
          return lines.join('\n');
        };
        const smallContent = makeContent(625);
        const fullContent = makeContent(5000);

        const runBatch = (content, reps) => {
          const cpuStart = process.cpuUsage();
          let lastReport = null;
          for (let r = 0; r < reps; r++) {
            lastReport = auditUnboundedPagination({ files: [{ path: 'src/large.js', content }] });
          }
          const cpuDelta = process.cpuUsage(cpuStart);
          return { cpuMs: (cpuDelta.user + cpuDelta.system) / 1000, report: lastReport };
        };

        // Warm up JIT on 1/8 input before timing
        runBatch(smallContent, 1);

        const REPS = 10;
        let bestSmallMs = Number.POSITIVE_INFINITY;
        let bestFullMs = Number.POSITIVE_INFINITY;
        let report = null;
        for (let i = 0; i < 3; i++) {
          const small = runBatch(smallContent, REPS);
          const full = runBatch(fullContent, REPS);
          bestSmallMs = Math.min(bestSmallMs, small.cpuMs);
          bestFullMs = Math.min(bestFullMs, full.cpuMs);
          report = full.report;
        }

        expect(report.findingsCount).toBe(3);
        expect(report.findings.map((f) => f.line)).toEqual([4998, 4999, 5000]);
        // Linear scales ~8x from 625 to 5000 lines; quadratic scales ~64x.
        expect(bestFullMs / Math.max(bestSmallMs, 0.5)).toBeLessThan(24);
      },
      scaled(60_000)
    );
  });
});
