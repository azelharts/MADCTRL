import { rgbToHex } from './colour';

type Pixel = { r: number; g: number; b: number; count: number };
const sizeError = 'Choose a smaller image (up to 40 megapixels and 12,000 px per side).';

// Check dimensions before asking the decoder to allocate the original bitmap.
async function dimensions(file: File) {
  if (file.size > 16 * 1024 * 1024) throw Error('Choose an image up to 16 MB.');
  const view = new DataView(await file.slice(0, 1024 * 1024).arrayBuffer());
  const u8 = (p: number) => view.getUint8(p);
  const tag = (p: number) => String.fromCharCode(u8(p), u8(p+1), u8(p+2), u8(p+3));
  if (view.byteLength < 24) throw Error('Use a PNG, JPEG or WebP image.');
  if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && tag(12) === 'IHDR') {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    switch (tag(12)) {
      case 'VP8X': return [1 + (view.getUint32(24, true) & 0xffffff), 1 + (view.getUint32(26, true) >>> 8)];
      case 'VP8 ': return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
      case 'VP8L': {
        const bits = view.getUint32(21, true);
        return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
      }
    }
  }
  if (view.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < view.byteLength && u8(i) === 0xff) {
      while (u8(i) === 0xff) i++;
      const marker = u8(i++);
      if (marker === 0xda || marker === 0xd9) break;
      const length = view.getUint16(i);
      if (length < 2) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker)) return [view.getUint16(i+5), view.getUint16(i+3)];
      i += length;
    }
  }
  throw Error('Use a PNG, JPEG or WebP image.');
}

function distance(a: Pixel, b: Pixel) {
  return 2 * (a.r - b.r) ** 2 + 3 * (a.g - b.g) ** 2 + (a.b - b.b) ** 2;
}

function average(pixel: Pixel) {
  const { r, g, b, count } = pixel;
  return { r: r / count, g: g / count, b: b / count, count };
}

function extract(data: Uint8ClampedArray) {
  // Merge nearby samples and weight translucent pixels by their visible area.
  const bins = new Map<number, Pixel>();
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i+3];
    if (a < 32) continue;
    const r = data[i], g = data[i+1], b = data[i+2];
    const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
    const bin = bins.get(key) ?? { r: 0, g: 0, b: 0, count: 0 };
    bin.r += r * a;
    bin.g += g * a;
    bin.b += b * a;
    bin.count += a;
    bins.set(key, bin);
  }
  const pixels = Array.from(bins.values(), average).sort((a, b) => b.count - a.count);
  if (!pixels.length) throw Error('This image has no visible colours.');
  // Start with the most common colour, then balance coverage and contrast.
  const centres = [pixels[0]];
  while (centres.length < 6) {
    let best = 0;
    let next: Pixel | undefined;
    for (const pixel of pixels) {
      const gap = Math.min(...centres.map(c => distance(c, pixel)));
      const score = gap * Math.sqrt(pixel.count);
      if (gap > 6 * 24 ** 2 && score > best && pixel.count >= pixels[0].count * .002) {
        best = score;
        next = pixel;
      }
    }
    if (!next) break;
    centres.push(next);
  }
  return centres.map(({ r, g, b }) => rgbToHex([r, g, b]));
}

async function sample(file: File) {
  const [width, height] = await dimensions(file);
  if (!width || !height || width * height > 40_000_000 || Math.max(width, height) > 12000) {
    throw Error(sizeError);
  }
  const scale = Math.min(1, 960 / Math.max(width, height));
  const preview = await createImageBitmap(file, {
    resizeWidth: Math.max(1, Math.round(width * scale)),
    resizeHeight: Math.max(1, Math.round(height * scale)),
    resizeQuality: 'high',
  });
  const side = 128;
  const ctx = new OffscreenCanvas(side, side).getContext('2d');
  if (!ctx) throw Error('Image sampling is unavailable in this browser.');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(preview, 0, 0, side, side);
  const colours = extract(ctx.getImageData(0, 0, side, side).data);
  self.postMessage({ colours, preview }, { transfer: [preview] });
}

self.onmessage = ({ data }: MessageEvent<File>) => {
  sample(data).catch(error => {
    const message = error?.constructor === Error ? error.message : 'Could not read that image. Try a PNG, JPEG or WebP file.';
    self.postMessage({ error: message });
  });
};
