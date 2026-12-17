import { LIMIT, SIZE, validTiming, type Key, type Loop } from './loops';

function timedFrames(source: { end: number; rgb: Uint8Array }[]) {
  const total = source[source.length - 1].end;
  if (total > LIMIT * 1000) throw new Error('Choose a GIF up to 96 seconds long.');
  const delays = source.map(({ end }, i) => end - (source[i - 1]?.end ?? 0));
  if (source.length <= LIMIT && validTiming(delays, source.length)) {
    return { ms: delays[0], frames: source.map(f => f.rgb),
      durations: delays.every(ms => ms === delays[0]) ? undefined : delays };
  }
  // Only resample when the original delays or frame count exceed the editor limits.
  let ms = 100, score = Infinity;
  for (let step = 50; step <= 1000; step += 10) {
    const count = Math.max(1, Math.round(total / step));
    if (count > LIMIT) continue;
    // When dropping frames, retain as many samples as possible. A slower tick can
    // accidentally match an entire repeating pattern and turn a loop into a still.
    if (source.length > LIMIT) { ms = step; break; }
    const error = source.reduce((sum, { end }) => sum + Math.abs(end - Math.round(end / step) * step), 0);
    const cost = error / source.length + Math.abs(count * step - total) + count * .01;
    if (cost < score) { score = cost; ms = step; }
  }
  const count = Math.max(1, Math.round(total / ms));
  let index = 0;
  const frames = Array.from({ length: count }, (_, i) => {
    const time = (i + .5) * total / count;
    while (index < source.length - 1 && time >= source[index].end) index++;
    return source[index].rgb.slice();
  });
  return { ms, frames };
}

/** Average quarter-key columns so wide keys and staggered rows sample their actual footprint. */
function sampleKeys(ctx: CanvasRenderingContext2D, image: VideoFrame, keys: Key[]) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const frame = new Uint8Array(SIZE);
  for (const key of keys) {
    const left = Math.round(key.x0 * width), right = Math.round(key.x1 * width);
    for (let channel = 0; channel < 3; channel++) {
      let sum = 0;
      for (let x = left; x < right; x++) sum += pixels[(key.r * width + x) * 4 + channel];
      frame[key.slot * 3 + channel] = Math.round(sum / (right - left));
    }
  }
  return frame;
}

export async function importGif(file: File, keys: Key[], signal: AbortSignal): Promise<Loop> {
  if (typeof ImageDecoder === 'undefined' || !await ImageDecoder.isTypeSupported('image/gif')) {
    throw new Error('Use Chrome or Edge to import GIFs.');
  }
  if (file.size > 32 * 1024 * 1024) throw new Error('Choose a GIF up to 32 MB.');
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  if (data.byteLength < 13 || !/^GIF8[79]a/.test(new TextDecoder().decode(data.slice(0, 6)))) {
    throw new Error('Choose a valid GIF file.');
  }
  const header = new DataView(data);
  const width = header.getUint16(6, true), height = header.getUint16(8, true);
  if (!width || !height || width > 2048 || height > 2048) throw new Error('Resize the GIF to 2048 × 2048 or less.');
  const decoder = new ImageDecoder({ type: 'image/gif', data, preferAnimation: true });
  try {
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    if (!count) throw new Error('No readable frames in this GIF.');
    if (count > 480) throw new Error('Trim the GIF to 480 source frames or fewer.');
    if (count * width * height > 80000000) throw new Error('Too many pixels across all frames. Reduce the resolution or shorten the GIF.');
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 5;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not prepare GIF preview.');
    ctx.imageSmoothingQuality = 'high';
    const source = [];
    let end = 0;
    for (let frameIndex = 0; frameIndex < count; frameIndex++) {
      signal.throwIfAborted();
      const { image } = await decoder.decode({ frameIndex });
      try {
        end += (image.duration || 100000) / 1000;
        source.push({ end, rgb: sampleKeys(ctx, image, keys) });
      } finally {
        image.close();
      }
    }
    const name = file.name.replace(/\.gif$/i, '').trim().slice(0, 40) || 'Imported GIF';
    return { name, blend: false, overlays: [], ...timedFrames(source) };
  } finally {
    decoder.close();
  }
}
