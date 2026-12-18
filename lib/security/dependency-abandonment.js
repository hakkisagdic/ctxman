/**
 * Faz 20 (F20-5): Dependency Abandonment & Bus-Factor Risk Assessor.
 * Pure, offline function over caller-supplied package metadata:
 * `{ dependencies: [{ name, version?, lastPublishedAt?, maintainersCount?, archived?, deprecated? }], now?, thresholds? }`.
 * Performs no network calls; missing or unparseable signals are counted as unknown rather than safe or risky,
 * and only package names and versions are copied into the report.
 */

const MS_PER_DAY = 86_400_000;

export const DEFAULT_ABANDONMENT_THRESHOLDS = Object.freeze({
  staleDays: 730,
  highStaleDays: 1460,
  singleMaintainerMax: 1,
});

const SEVERITY_BASE = Object.freeze({
  high: 70,
  medium: 40,
});

const SIGNAL_COUNT_STEP = 5;

const TYPE_ORDER = Object.freeze([
  'archived-or-deprecated',
  'stale-release',
  'single-maintainer',
]);

// Bounded-length ISO-8601 date / date-time pattern (rejects >64 chars before matching).
const ISO_DATE_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function parseTimestamp(value) {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return null;

  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return null;
  }

  const hasTime = match[4] !== undefined;
  if (hasTime) {
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = match[6] !== undefined ? Number(match[6]) : 0;
    if (hour > 23 || minute > 59 || second > 59) return null;
  }

  let tz = match[8] || '';
  if (tz && tz !== 'Z') {
    const tzSign = tz[0];
    const tzDigits = tz.slice(1).replace(':', '');
    const tzHour = Number(tzDigits.slice(0, 2));
    const tzMinute = Number(tzDigits.slice(2, 4));
    if (tzHour > 23 || tzMinute > 59) return null;
    tz = `${tzSign}${tzDigits.slice(0, 2)}:${tzDigits.slice(2, 4)}`;
  }

  let normalized;
  if (!hasTime) {
    normalized = `${match[1]}-${match[2]}-${match[3]}T00:00:00Z`;
  } else {
    const secPart = match[6] !== undefined ? `:${match[6]}` : ':00';
    const fracPart = match[7] !== undefined ? `.${match[7]}` : '';
    const tzPart = tz || 'Z';
    normalized = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}${secPart}${fracPart}${tzPart}`;
  }

  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveThresholds(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ABANDONMENT_THRESHOLDS };
  }
  const staleDays =
    typeof raw.staleDays === 'number' && Number.isFinite(raw.staleDays) && raw.staleDays > 0
      ? raw.staleDays
      : DEFAULT_ABANDONMENT_THRESHOLDS.staleDays;
  const highStaleDays =
    typeof raw.highStaleDays === 'number' &&
    Number.isFinite(raw.highStaleDays) &&
    raw.highStaleDays >= staleDays
      ? raw.highStaleDays
      : Math.max(DEFAULT_ABANDONMENT_THRESHOLDS.highStaleDays, staleDays);
  const singleMaintainerMax =
    Number.isInteger(raw.singleMaintainerMax) && raw.singleMaintainerMax >= 0
      ? raw.singleMaintainerMax
      : DEFAULT_ABANDONMENT_THRESHOLDS.singleMaintainerMax;

  return { staleDays, highStaleDays, singleMaintainerMax };
}

function sanitizeName(value) {
  if (typeof value !== 'string') return 'unknown-dependency';
  const trimmed = value.trim();
  return trimmed || 'unknown-dependency';
}

function sanitizeVersion(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function compareStrings(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function assessDependencyAbandonmentRisk(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const dependencies = Array.isArray(opts.dependencies) ? opts.dependencies : [];
  const thresholds = resolveThresholds(opts.thresholds);

  const nowMs = opts.now === undefined ? Date.now() : parseTimestamp(opts.now);

  const findings = [];
  let unknownCount = 0;

  for (const dep of dependencies) {
    if (!dep || typeof dep !== 'object') {
      unknownCount += 1;
      continue;
    }

    const name = sanitizeName(dep.name);
    const version = sanitizeVersion(dep.version);
    const pkgPath = version ? `${name}@${version}` : name;

    let usableSignals = 0;
    const depFindings = [];

    const hasArchivedBool = typeof dep.archived === 'boolean';
    if (hasArchivedBool) usableSignals += 1;
    const isArchived = hasArchivedBool && dep.archived === true;

    const isDeprecatedTrue =
      dep.deprecated === true ||
      (typeof dep.deprecated === 'string' && dep.deprecated.trim().length > 0);
    const isDeprecatedFalse = dep.deprecated === false;
    if (isDeprecatedTrue || isDeprecatedFalse) usableSignals += 1;

    if (isArchived || isDeprecatedTrue) {
      const stateLabel =
        isArchived && isDeprecatedTrue
          ? 'archived and deprecated'
          : isArchived
            ? 'archived'
            : 'deprecated';
      depFindings.push({
        type: 'archived-or-deprecated',
        path: pkgPath,
        name,
        version,
        severity: 'high',
        riskScore: 0,
        reason: `Dependency "${pkgPath}" is marked as ${stateLabel}.`,
        remediation:
          'Replace the dependency with an actively maintained alternative or fork and own its maintenance.',
      });
    }

    const publishedMs = parseTimestamp(dep.lastPublishedAt);
    if (publishedMs !== null && nowMs !== null && publishedMs <= nowMs) {
      usableSignals += 1;
      const exactAgeDays = (nowMs - publishedMs) / MS_PER_DAY;
      const wholeDays = Math.floor(exactAgeDays);

      if (exactAgeDays >= thresholds.highStaleDays) {
        depFindings.push({
          type: 'stale-release',
          path: pkgPath,
          name,
          version,
          severity: 'high',
          riskScore: 0,
          reason: `Dependency "${pkgPath}" has not published a release for ${wholeDays} day(s) (threshold: ${thresholds.highStaleDays} days for high risk).`,
          remediation:
            'Evaluate whether the package is still maintained, upgrade to a maintained release, or migrate to an active alternative.',
        });
      } else if (exactAgeDays >= thresholds.staleDays) {
        depFindings.push({
          type: 'stale-release',
          path: pkgPath,
          name,
          version,
          severity: 'medium',
          riskScore: 0,
          reason: `Dependency "${pkgPath}" has not published a release for ${wholeDays} day(s) (threshold: ${thresholds.staleDays} days for stale risk).`,
          remediation:
            'Check upstream maintenance activity and plan an upgrade or replacement if no new releases are expected.',
        });
      }
    }

    if (
      typeof dep.maintainersCount === 'number' &&
      Number.isInteger(dep.maintainersCount) &&
      dep.maintainersCount >= 0
    ) {
      usableSignals += 1;
      if (dep.maintainersCount <= thresholds.singleMaintainerMax) {
        depFindings.push({
          type: 'single-maintainer',
          path: pkgPath,
          name,
          version,
          severity: 'medium',
          riskScore: 0,
          reason: `Dependency "${pkgPath}" has ${dep.maintainersCount} maintainer(s), creating bus-factor abandonment risk.`,
          remediation:
            'Audit critical dependency bus factor, identify fallback packages, or pin and mirror releases.',
        });
      }
    }

    if (usableSignals === 0) {
      unknownCount += 1;
    }

    if (depFindings.length > 0) {
      const highestBase = depFindings.some((f) => f.severity === 'high')
        ? SEVERITY_BASE.high
        : SEVERITY_BASE.medium;
      const riskScore = highestBase + depFindings.length * SIGNAL_COUNT_STEP;
      for (const finding of depFindings) {
        finding.riskScore = riskScore;
        findings.push(finding);
      }
    }
  }

  findings.sort(
    (a, b) =>
      b.riskScore - a.riskScore ||
      compareStrings(a.name, b.name) ||
      compareStrings(a.version || '', b.version || '') ||
      (a.severity === 'high' ? 0 : 1) - (b.severity === 'high' ? 0 : 1) ||
      TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)
  );

  const status = findings.length === 0 ? 'clean' : 'abandonment-risk-found';
  const unknownSuffix = unknownCount > 0 ? ` (${unknownCount} with unknown metadata)` : '';

  return {
    status,
    scannedDependenciesCount: dependencies.length,
    findingsCount: findings.length,
    unknownCount,
    findings,
    summary:
      status === 'clean'
        ? `No dependency abandonment risks detected across ${dependencies.length} dependency(ies)${unknownSuffix}.`
        : `Detected ${findings.length} dependency abandonment risk(s) across ${dependencies.length} dependency(ies)${unknownSuffix}.`,
  };
}
