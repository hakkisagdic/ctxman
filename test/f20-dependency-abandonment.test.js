import { describe, it, expect } from 'vitest';
import { assessDependencyAbandonmentRisk } from '../index.js';

const NOW = '2026-12-18T00:00:00Z';

describe('F20-5: assessDependencyAbandonmentRisk', () => {
  it('K1: flags archived or deprecated dependencies as high archived-or-deprecated without leaking deprecated text', () => {
    const archivedReport = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'old-lib', version: '1.2.3', archived: true }],
    });
    expect(archivedReport.status).toBe('abandonment-risk-found');
    expect(archivedReport.findingsCount).toBe(1);
    expect(archivedReport.findings[0]).toMatchObject({
      type: 'archived-or-deprecated',
      path: 'old-lib@1.2.3',
      name: 'old-lib',
      version: '1.2.3',
      severity: 'high',
    });

    const deprecatedReport = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [
        {
          name: 'legacy-pkg',
          version: '2.0.0',
          deprecated: 'Use modern-pkg instead — internal notice DO_NOT_LEAK',
          archived: true,
        },
      ],
    });
    expect(deprecatedReport.findings).toHaveLength(1);
    expect(deprecatedReport.findings[0].type).toBe('archived-or-deprecated');
    expect(deprecatedReport.findings[0].severity).toBe('high');
    expect(JSON.stringify(deprecatedReport)).not.toContain('DO_NOT_LEAK');
    expect(JSON.stringify(deprecatedReport)).not.toContain('Use modern-pkg instead');

    const healthyReport = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'active-lib', archived: false, deprecated: false }],
    });
    expect(healthyReport.status).toBe('clean');
    expect(healthyReport.findingsCount).toBe(0);
    expect(healthyReport.unknownCount).toBe(0);
  });

  it('K2: classifies release age (5y high, 3y medium, 6m clean) and supports Date & custom thresholds', () => {
    const fiveYears = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [
        { name: 'ancient-pkg', version: '0.1.0', lastPublishedAt: '2021-12-01T00:00:00Z' },
      ],
    });
    expect(fiveYears.findings).toHaveLength(1);
    expect(fiveYears.findings[0]).toMatchObject({
      type: 'stale-release',
      severity: 'high',
      path: 'ancient-pkg@0.1.0',
    });

    const threeYears = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'aging-pkg', lastPublishedAt: '2023-12-01T00:00:00Z' }],
    });
    expect(threeYears.findings).toHaveLength(1);
    expect(threeYears.findings[0]).toMatchObject({
      type: 'stale-release',
      severity: 'medium',
      path: 'aging-pkg',
    });

    const sixMonths = assessDependencyAbandonmentRisk({
      now: new Date(NOW),
      dependencies: [
        { name: 'fresh-pkg', version: '3.0.0', lastPublishedAt: new Date('2026-06-18T00:00:00Z') },
      ],
    });
    expect(sixMonths.status).toBe('clean');
    expect(sixMonths.findingsCount).toBe(0);
    expect(sixMonths.unknownCount).toBe(0);

    const custom = assessDependencyAbandonmentRisk({
      now: NOW,
      thresholds: { staleDays: 30, highStaleDays: 90 },
      dependencies: [{ name: 'custom-pkg', lastPublishedAt: '2026-11-01T00:00:00Z' }],
    });
    expect(custom.findings[0]).toMatchObject({ type: 'stale-release', severity: 'medium' });
  });

  it('K3: flags maintainersCount <= 1 as medium single-maintainer, >= 2 as clean, missing/invalid as unknown', () => {
    const one = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'solo-pkg', maintainersCount: 1 }],
    });
    expect(one.findings).toHaveLength(1);
    expect(one.findings[0]).toMatchObject({
      type: 'single-maintainer',
      severity: 'medium',
    });
    expect(one.unknownCount).toBe(0);

    const zero = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'orphan-pkg', maintainersCount: 0 }],
    });
    expect(zero.findings[0]).toMatchObject({ type: 'single-maintainer', severity: 'medium' });

    const two = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'team-pkg', maintainersCount: 2 }],
    });
    expect(two.status).toBe('clean');
    expect(two.unknownCount).toBe(0);

    const invalid = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [
        { name: 'missing-count' },
        { name: 'neg-count', maintainersCount: -1 },
        { name: 'float-count', maintainersCount: 1.5 },
        { name: 'str-count', maintainersCount: '1' },
      ],
    });
    expect(invalid.status).toBe('clean');
    expect(invalid.findingsCount).toBe(0);
    expect(invalid.unknownCount).toBe(4);
  });

  it('K4: treats missing metadata as clean with unknownCount and never throws on unparseable or future dates', () => {
    const noMeta = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'mystery-a' }, { name: 'mystery-b', version: '1.0.0' }],
    });
    expect(noMeta.status).toBe('clean');
    expect(noMeta.findingsCount).toBe(0);
    expect(noMeta.scannedDependenciesCount).toBe(2);
    expect(noMeta.unknownCount).toBe(2);
    expect(noMeta.summary).toContain('2 with unknown metadata');

    const badDates = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [
        { name: 'bad-1', lastPublishedAt: 'not-a-date' },
        { name: 'bad-2', lastPublishedAt: '2020-02-30' },
        { name: 'bad-3', lastPublishedAt: '2020-13-01' },
        { name: 'bad-4', lastPublishedAt: '' },
        { name: 'bad-5', lastPublishedAt: 12345 },
        { name: 'future-1', lastPublishedAt: '2027-01-01T00:00:00Z' },
      ],
    });
    expect(badDates.status).toBe('clean');
    expect(badDates.findingsCount).toBe(0);
    expect(badDates.unknownCount).toBe(6);

    const badNow = assessDependencyAbandonmentRisk({
      now: 'not-a-valid-now',
      dependencies: [{ name: 'pkg-a', lastPublishedAt: '2018-01-01T00:00:00Z' }],
    });
    expect(badNow.status).toBe('clean');
    expect(badNow.unknownCount).toBe(1);

    expect(assessDependencyAbandonmentRisk()).toMatchObject({
      status: 'clean',
      scannedDependenciesCount: 0,
      findingsCount: 0,
      unknownCount: 0,
      findings: [],
    });
  });

  it('K5: produces byte-identical deterministic output without network or real clock access', () => {
    const depsA = [
      {
        name: 'zeta-pkg',
        version: '1.0.0',
        lastPublishedAt: '2020-01-01T00:00:00Z',
        maintainersCount: 1,
        archived: true,
      },
      {
        name: 'alpha-pkg',
        version: '2.1.0',
        lastPublishedAt: '2023-01-01T00:00:00Z',
        maintainersCount: 1,
      },
      {
        name: 'beta-pkg',
        maintainersCount: 1,
      },
    ];
    const depsB = [depsA[2], depsA[0], depsA[1]];

    const origFetch = globalThis.fetch;
    const origDateNow = Date.now;
    globalThis.fetch = () => {
      throw new Error('network access is forbidden');
    };
    Date.now = () => {
      throw new Error('real clock access is forbidden when now is supplied');
    };

    try {
      const r1 = assessDependencyAbandonmentRisk({ dependencies: depsA, now: NOW });
      const r2 = assessDependencyAbandonmentRisk({ dependencies: depsB, now: NOW });
      expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
      expect(r1.findings[0].name).toBe('zeta-pkg');
    } finally {
      globalThis.fetch = origFetch;
      Date.now = origDateNow;
    }
  });

  it('sorts findings by riskScore descending then name and never leaks extra dependency fields', () => {
    const report = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [
        {
          name: 'solo-only',
          maintainersCount: 1,
          maintainerEmail: 'owner@example.com',
          secretNote: 'INTERNAL_SECRET_NOTE',
        },
        {
          name: 'stale-and-solo',
          lastPublishedAt: '2023-01-01T00:00:00Z',
          maintainersCount: 1,
        },
        {
          name: 'archived-only',
          archived: true,
        },
        {
          name: 'archived-and-solo',
          archived: true,
          maintainersCount: 1,
        },
      ],
    });

    const uniqueNames = [...new Set(report.findings.map((f) => f.name))];
    expect(uniqueNames).toEqual([
      'archived-and-solo',
      'archived-only',
      'stale-and-solo',
      'solo-only',
    ]);
    expect(JSON.stringify(report)).not.toContain('owner@example.com');
    expect(JSON.stringify(report)).not.toContain('INTERNAL_SECRET_NOTE');
  });

  it('K6: exports assessDependencyAbandonmentRisk from index.js with expected report and finding keys', () => {
    expect(assessDependencyAbandonmentRisk).toBeTypeOf('function');
    const report = assessDependencyAbandonmentRisk({
      now: NOW,
      dependencies: [{ name: 'pkg-x', version: '0.9.0', archived: true }],
    });
    expect(Object.keys(report).sort()).toEqual(
      [
        'findings',
        'findingsCount',
        'scannedDependenciesCount',
        'status',
        'summary',
        'unknownCount',
      ].sort()
    );
    expect(Object.keys(report.findings[0]).sort()).toEqual(
      ['name', 'path', 'reason', 'remediation', 'riskScore', 'severity', 'type', 'version'].sort()
    );
  });
});
