/** Canvas-only transport. Never joins the device worker or its frame queue. */
export function createPreviewClock(
  render: (time: number) => Uint8Array,
  present: (frame: Uint8Array) => void,
  fps: () => number,
) {
  let request: number | null = null;
  let previous = 0;
  let nextFrame = 0;
  let elapsed = 0.8;
  let suspendedAt: number | undefined;

  function tick(now: number) {
    if (now >= nextFrame - 1) {
      const interval = 1000 / fps();
      nextFrame = (now - nextFrame > interval ? now : nextFrame) + interval;
      if (previous) elapsed += Math.min(now - previous, 100) / 1000;
      previous = now;
      present(render(elapsed));
    }
    request = requestAnimationFrame(tick);
  }

  return {
    setRunning(run: boolean, keepTime = false) {
      // While editing another surface, advance the style without drawing hidden frames.
      if (!run && keepTime) suspendedAt ??= performance.now();
      else if (suspendedAt !== undefined) {
        elapsed += (performance.now() - suspendedAt) / 1000;
        suspendedAt = undefined;
      }
      if (run && request === null) {
        previous = nextFrame = 0;
        request = requestAnimationFrame(tick);
      } else if (!run && request !== null) {
        cancelAnimationFrame(request);
        request = null;
      }
    },
    get time() { return elapsed; },
  };
}
