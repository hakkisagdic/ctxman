/**
 * Factory-wide guard timeout scaling (FAB-3569, FAB-3998).
 *
 * Uses the factory's slowness setting FAB_TEST_SLOW when set to a valid finite number.
 * Otherwise falls back to FAB_TIMEOUT_SCALE (the per-run factor vitest.config.js fixes for
 * the workers), and finally to os.loadavg()[0] / os.cpus().length. The load-derived factor
 * is clamped to 1..MAX_SCALE and rounded to one decimal place; the explicit factory setting
 * is used as given (but never below 1).
 */

import os from 'node:os';

export const MIN_SCALE = 1;
export const MAX_SCALE = 6;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseScale(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function computeScale({
  env = process.env,
  load = os.loadavg()[0],
  cpuCount = os.cpus().length,
} = {}) {
  const factoryScale = parseScale(env.FAB_TEST_SLOW);
  if (factoryScale !== null) return Math.max(MIN_SCALE, factoryScale);

  const fixedScale = parseScale(env.FAB_TIMEOUT_SCALE);
  if (fixedScale !== null) return clamp(fixedScale, MIN_SCALE, MAX_SCALE);

  const loadRatio = load / Math.max(1, cpuCount);
  return Math.round(clamp(loadRatio, MIN_SCALE, MAX_SCALE) * 10) / 10;
}

// One factor per process: computed on first use and kept, so a slow moment later in the run cannot
// change the bounds mid-run. vitest.config.js also writes it to FAB_TIMEOUT_SCALE, which the workers
// inherit, so the config's testTimeout and every scaled() in a worker use the same value.
let cachedScale = null;

export function timeoutScale() {
  if (cachedScale === null) cachedScale = computeScale();
  return cachedScale;
}

// Pure variant of scaled() with explicit inputs, so the factor contract can be unit tested.
export function scaledAt(ms, options) {
  return Math.ceil(ms * computeScale(options));
}

export function scaled(ms) {
  return Math.ceil(ms * timeoutScale());
}
