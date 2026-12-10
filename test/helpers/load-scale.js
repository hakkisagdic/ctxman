/**
 * Dynamic timeout scaling for load-sensitive tests.
 *
 * Calibrates once per test worker by timing a fixed SHA-256 workload whose
 * idle baseline on this machine is ~50 ms, then scales timeouts by
 * clamp(measured / baseline, 1, 10).
 */

import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export const CALIBRATION_BASELINE_MS = 50;
export const MIN_SCALE = 1;
export const MAX_SCALE = 10;

const CALIBRATION_BUFFER = Buffer.alloc(64 * 1024, 0x61);
const CALIBRATION_ITERATIONS = 1250;

let cachedFactor = null;

export function loadFactor() {
  if (cachedFactor !== null) return cachedFactor;
  const start = performance.now();
  for (let i = 0; i < CALIBRATION_ITERATIONS; i++) {
    createHash('sha256').update(CALIBRATION_BUFFER).digest();
  }
  const measuredMs = performance.now() - start;
  cachedFactor = Math.min(MAX_SCALE, Math.max(MIN_SCALE, measuredMs / CALIBRATION_BASELINE_MS));
  return cachedFactor;
}

export function scaled(ms) {
  return Math.ceil(ms * loadFactor());
}
