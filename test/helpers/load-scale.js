/**
 * Factory-wide guard timeout scaling (FAB-3569).
 *
 * Uses FAB_TIMEOUT_SCALE (clamped to 1..5) when set to a valid finite number;
 * otherwise derives the factor from os.loadavg()[0] / os.cpus().length,
 * clamped to 1..5 and rounded to one decimal place.
 */

import os from 'node:os';

export const MIN_SCALE = 1;
export const MAX_SCALE = 5;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// One factor per process: computed on first use and kept, so a slow moment later in the run cannot
// change the bounds mid-run. vitest.config.js also writes it to FAB_TIMEOUT_SCALE, which the workers
// inherit, so the config's testTimeout and every scaled() in a worker use the same value.
let cachedScale = null;

export function timeoutScale() {
  if (cachedScale === null) cachedScale = computeScale();
  return cachedScale;
}

function computeScale() {
  const raw = process.env.FAB_TIMEOUT_SCALE;
  if (raw !== undefined && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return clamp(parsed, MIN_SCALE, MAX_SCALE);
    }
  }

  const cpuCount = Math.max(1, os.cpus().length);
  const loadRatio = os.loadavg()[0] / cpuCount;
  const clamped = clamp(loadRatio, MIN_SCALE, MAX_SCALE);
  return Math.round(clamped * 10) / 10;
}

export function scaled(ms) {
  return Math.ceil(ms * timeoutScale());
}
