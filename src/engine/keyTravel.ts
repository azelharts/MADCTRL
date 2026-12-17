// Ephemeral visual state only. No input characters, history, storage or network.
export function createKeyTravel(redraw: () => void, reducedMotion: () => boolean) {
  const down = new Set<string>();
  const released = new Map<string, number>();
  let request = 0;

  function tick(now: number) {
    request = 0;
    for (const [code, start] of released) if (now - start >= 110) released.delete(code);
    redraw();
    if (released.size) schedule();
  }
  function schedule() {
    if (!request) request = requestAnimationFrame(tick);
  }
  function clear() {
    down.clear();
    released.clear();
    cancelAnimationFrame(request);
    request = 0;
    redraw();
  }
  window.addEventListener('keyup', e => {
    if (!down.delete(e.code)) return;
    if (!reducedMotion()) released.set(e.code, performance.now());
    schedule();
  }, true);
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });

  return {
    press(code: string) {
      if (down.has(code)) return;
      down.add(code);
      released.delete(code);
      schedule();
    },
    depth(code: string, now: number) {
      if (down.has(code)) return 1;
      const start = released.get(code);
      if (start === undefined) return 0;
      return Math.min(1, Math.max(0, (110 - (now - start)) / 86)) ** 2;
    },
  };
}
