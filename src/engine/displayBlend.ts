import { BLEND_MS, blendWeight } from './outputBlend';

/** Blend only displayed colours. Neither renderer state nor HID buffers are modified. */
type Frame = Uint8Array | null;
type Draw = (frame: Frame, brightness: number, seconds?: number) => void;

export function createDisplayBlend(draw: Draw, dots: Draw & { transition: () => void }) {
  let current: Frame = null, target: Frame = null;
  let gain = 1, targetGain = 1;
  let previous: Frame = null, originGain = 1;
  let start = 0, request = 0;

  function paint(now: number) {
    request = 0;
    if (!previous || !target || now - start >= BLEND_MS || document.hidden) {
      previous = null;
      current = target;
      gain = targetGain;
    } else {
      const mix = blendWeight(now - start);
      const merged = new Uint8Array(target.length);
      for (let i = 0; i < merged.length; i++) {
        merged[i] = Math.round(previous[i] * originGain * (1 - mix) + target[i] * targetGain * mix);
      }
      current = merged;
      gain = 1;
      request = requestAnimationFrame(paint);
    }
    draw(current, gain);
  }

  return {
    redraw() { if (current && !document.hidden) draw(current, gain); },
    transition() {
      if (!current || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      cancelAnimationFrame(request);
      request = 0;
      previous = current.slice();
      originGain = gain;
      start = 0;
      dots.transition();
    },
    show(frame: Frame, brightness: number, seconds?: number) {
      target = frame;
      targetGain = brightness;
      dots(frame, brightness, seconds);
      if (previous && !start) start = performance.now();
      if (!request) paint(performance.now());
    },
  };
}
