import { SIZE } from './loops';

export const BLEND_MS = 300;
export function blendWeight(elapsedMs: number) {
  const t = Math.min(1, Math.max(0, elapsedMs / BLEND_MS));
  return t * t * (3 - 2 * t);
}

/** Retain the last completed, calibrated RGB write separately from preview and renderer buffers. */
export function createOutputBlend() {
  let last: Uint8Array | null = null;
  let from: Uint8Array | null = null;
  let started = 0;

  function reset(frame: Uint8Array | null = null) {
    last = frame;
    from = null;
  }

  return {
    reset,
    remember(frame: Uint8Array) { last = frame; },
    fromDaemon(data: unknown) {
      if (!Array.isArray(data) || data.length !== SIZE ||
          !data.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) return false;
      reset(Uint8Array.from(data));
      return true;
    },
    forDaemon(reduced: boolean) {
      if (reduced) return { transitionFrom: false };
      return last ? { transitionFrom: Array.from(last) } : {};
    },
    begin(reduced: boolean) {
      from = reduced ? null : last;
      started = performance.now();
    },
    mix(target: Uint8Array, now: number) {
      if (!from) return;
      const weight = blendWeight(now - started);
      if (weight === 1) {
        from = null;
        return;
      }
      for (let i = 0; i < target.length; i++) {
        target[i] = Math.round(from[i] + (target[i] - from[i]) * weight);
      }
    },
  };
}