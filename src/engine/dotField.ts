type Centre = { cx: number; cy: number; slot: number };
type Pixel = Centre & { x: number; y: number; c: number; r: number };
type Sample = (points: Pixel[], output: Uint8Array, seconds: number) => boolean;

/** Extend the LED renderer into a monochrome pixel grid. It has no independent clock. */
export function createDotField(surface: HTMLCanvasElement, board: HTMLCanvasElement, keys: Centre[], sample: Sample) {
  const ctx = surface.getContext('2d')!;
  let pixels: Pixel[] = [];
  let output = new Uint8Array();
  let weights = new Float32Array();
  let width = 0, height = 0;
  let frame: Uint8Array | null = null;
  let gain = 1, time = .8, pending = false;
  let intensities = new Float32Array();
  let previous: Float32Array | null = null;
  let start = 0;

  function resize() {
    width = surface.clientWidth;
    height = surface.clientHeight;
    pixels = [];
    if (!width || !height || !board.clientWidth) return;
    const scale = Math.min(devicePixelRatio, 2);
    surface.width = Math.round(width * scale);
    surface.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const box = board.getBoundingClientRect();
    const field = surface.getBoundingClientRect();
    const left = box.left - field.left, top = box.top - field.top;
    const gap = Math.max(width < 500 ? 7 : 9, Math.sqrt(width * height / 6500));
    for (let y = (height % gap) / 2; y < height; y += gap) {
      for (let x = (width % gap) / 2; x < width; x += gap) {
        if (x > left && x < left + box.width && y > top && y < top + box.height) continue;
        const cx = ((x - left) / box.width - .018) / .964;
        const cy = ((y - top) / box.height - .055) / .89;
        pixels.push({ x, y, cx, cy, slot: pixels.length,
          c: Math.min(14, Math.max(0, Math.floor(cx * 15))), r: Math.floor(cy * 5) });
      }
    }
    output = new Uint8Array(pixels.length * 3);
    intensities = new Float32Array(pixels.length);
    previous = null;
    weights = new Float32Array();
    invalidate();
  }

  // Painted frames and reactive pulses have no continuous formula outside the board.
  // Compute a smooth value at each point from all keys, once per resize.
  function project(source: Uint8Array) {
    if (!weights.length) {
      weights = new Float32Array(pixels.length * keys.length);
      for (const pixel of pixels) {
        const base = pixel.slot * keys.length;
        let sum = 0;
        for (let i = 0; i < keys.length; i++) {
          const dx = (keys[i].cx - pixel.cx) * 16, dy = (keys[i].cy - pixel.cy) * 5;
          const w = 1 / (.3 + dx * dx + dy * dy) ** 2;
          weights[base + i] = w;
          sum += w;
        }
        for (let i = 0; i < keys.length; i++) weights[base + i] /= sum;
      }
    }
    const light = keys.map(({ slot }) => intensity(source, slot * 3));
    for (const pixel of pixels) {
      let value = 0;
      const base = pixel.slot * keys.length;
      for (let i = 0; i < keys.length; i++) value += weights[base + i] * light[i];
      output.fill(Math.round(value * 255), pixel.slot * 3, pixel.slot * 3 + 3);
    }
  }

  function intensity(rgb: Uint8Array, i: number) {
    return (.55 * Math.max(rgb[i], rgb[i+1], rgb[i+2]) + .125 * rgb[i] + .265 * rgb[i+1] + .06 * rgb[i+2]) / 255;
  }

  function paint() {
    pending = false;
    if (!pixels.length || document.hidden) return;
    if (!frame) output.fill(0);
    else if (!sample(pixels, output, time)) project(frame);
    const light = document.documentElement.dataset.theme === 'light';
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = light ? '#171717' : '#ffffff';
    const t = start ? Math.min(1, (performance.now() - start) / 300) : 0;
    if (t >= 1) previous = null;
    const mix = t * t * (3 - 2 * t);
    for (const { slot, x, y } of pixels) {
      const next = intensity(output, slot * 3) * gain;
      const v = previous ? previous[slot] * (1 - mix) + next * mix : next;
      intensities[slot] = v;
      ctx.globalAlpha = .1 + v * (light ? .41 : .52);
      ctx.beginPath();
      ctx.arc(x, y, .73 + 1.24 * v, 0, Math.PI * 2);
      ctx.fill();
    }
    if (previous && start) invalidate();
  }

  function invalidate() {
    if (pending || !pixels.length || document.hidden) return;
    pending = true;
    requestAnimationFrame(paint);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(surface);
  observer.observe(board);
  document.addEventListener('visibilitychange', invalidate);
  function show(rgb: Uint8Array | null, brightness: number, seconds?: number) {
    if (previous && !start) start = performance.now();
    frame = rgb;
    gain = brightness;
    if (seconds !== undefined) time = seconds;
    invalidate();
  }
  return Object.assign(show, {
    transition() {
      previous = intensities.slice();
      start = 0;
    },
  });
}
