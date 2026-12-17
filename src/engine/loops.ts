export type Key = { slot: number; r: number; cx: number; cy: number; label: string; x0: number; x1: number; y0: number; y1: number };
export const reactions = {
  ripple: 'Ripple', single: 'Single key', cross: 'Cross', diamond: 'Diamond wave',
  beam: 'Horizontal beam', pillar: 'Vertical beam', flash: 'Flash', firework: 'Firework',
};
export type Reaction = { kernel: keyof typeof reactions; colour: string; duration: number; intensity: number; base: number; triggers?: number[] };
export type Loop = { name: string; ms: number; durations?: number[]; blend: boolean; frames: Uint8Array[]; overlays: Uint8Array[][]; reaction?: Reaction; tracks?: Record<number, Loop> };

export function validTiming(values: unknown, count: number): values is number[] {
  return Array.isArray(values) && values.length === count &&
    values.every(v => Number.isInteger(v) && v >= 50 && v <= 1000 && v % 10 === 0);
}

export const frameMs = (loop: Loop, i: number) => loop.durations?.[i] ?? loop.ms;
export function elapsedMs(loop: Loop, end = loop.frames.length) {
  if (!loop.durations) return end * loop.ms;
  let time = 0;
  for (let i = 0; i < end; i++) time += loop.durations[i];
  return time;
}

export function frameAt(loop: Loop, seconds: number) {
  let time = seconds * 1000 % elapsedMs(loop);
  let i = 0;
  while (i < loop.frames.length - 1 && time >= frameMs(loop, i)) {
    time -= frameMs(loop, i);
    i++;
  }
  return { i, amount: time / frameMs(loop, i) };
}

export function validReaction(value: unknown, keys: Key[]): value is Reaction {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Reaction;
  if (r.triggers !== undefined && (!Array.isArray(r.triggers) || !r.triggers.length ||
      r.triggers.length > keys.length || new Set(r.triggers).size !== r.triggers.length ||
      !r.triggers.every(slot => keys.some(k => k.slot === slot)))) return false;
  return Object.keys(r).length === (r.triggers ? 6 : 5) && typeof r.kernel === 'string' && Object.hasOwn(reactions, r.kernel) &&
    typeof r.colour === 'string' && /^#[0-9a-f]{6}$/i.test(r.colour) &&
    Number.isInteger(r.duration) && r.duration >= 150 && r.duration <= 1500 && r.duration % 50 === 0 &&
    Number.isInteger(r.intensity) && r.intensity >= 5 && r.intensity <= 150 &&
    Number.isInteger(r.base) && r.base >= 0 && r.base <= 100;
}
export const LIMIT = 96;
export const LAYER_LIMIT = 4;
export const SIZE = 75 * 3;
export const FILE_LIMIT = 165000;

type WireTrack = { blend: boolean; durations: number[]; frames: string };

// 225 bytes are exactly 300 base64 characters. Concatenating them needs no padding.
// The shared budget keeps a fully populated handoff below the loopback API's 64 KiB limit.
export function encodeTracks(project: Loop) {
  if (!project.tracks || !Object.keys(project.tracks).length) return undefined;
  return Object.fromEntries(Object.entries(project.tracks).map(([slot, track]) => [slot, {
    blend: track.blend,
    durations: track.frames.map((_, i) => frameMs(track, i)),
    frames: track.frames.map(f => btoa(String.fromCharCode(...f))).join(''),
  }]));
}

export function decodeTracks(value: unknown, keys: Key[]): Record<number, Loop> | undefined {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid key tracks');
  const tracks: Record<number, Loop> = {};
  const valid = new Set(keys.map(k => k.slot));
  let count = 0;
  for (const [id, wire] of Object.entries(value) as [string, WireTrack][]) {
    const slot = Number(id);
    if (String(slot) !== id || !valid.has(slot) || !wire || typeof wire.blend !== 'boolean' ||
        typeof wire.frames !== 'string' || !wire.frames.length || wire.frames.length % 300 ||
        !validTiming(wire.durations, wire.frames.length / 300) || Object.keys(wire).length !== 3 ||
        (count += wire.durations.length) > LIMIT || !/^[A-Za-z0-9+/]+$/.test(wire.frames)) throw Error('Invalid key track');
    const bytes = Uint8Array.from(atob(wire.frames), ch => ch.charCodeAt(0));
    if (bytes.some((v, i) => v !== 0 && !valid.has(Math.floor(i % SIZE / 3)))) throw Error('Invalid track slot');
    tracks[slot] = {
      name: id, blend: wire.blend, ms: wire.durations[0], durations: wire.durations, overlays: [],
      frames: wire.durations.map((_, i) => bytes.slice(i * SIZE, (i + 1) * SIZE)),
    };
  }
  if (!count) throw Error('Empty key tracks');
  return tracks;
}

export function encode(loop: Loop) {
  const { name, ms, durations, blend, frames, overlays, reaction } = loop;
  const tracks = encodeTracks(loop);
  if (!overlays.length) return JSON.stringify({ version: 1, name, ms, durations, blend, reaction, tracks, frames: frames.map(frame => Array.from(frame)) });
  const layers = [frames, ...overlays].map(layer => layer.map(frame => btoa(String.fromCharCode(...frame))));
  return JSON.stringify({ version: 2, name, ms, durations, blend, layers, reaction, tracks });
}

export function decode(text: string, keys: Key[]): Loop {
  if (typeof text !== 'string' || text.length > FILE_LIMIT) throw new Error('File too large');
  const data = JSON.parse(text);
  if (![1, 2].includes(data?.version) || typeof data.name !== 'string' || data.name.length > 40 ||
      !Number.isInteger(data.ms) || data.ms < 50 || data.ms > 1000 || data.ms % 10 !== 0 ||
      typeof data.blend !== 'boolean') throw new Error('Invalid animation');
  const layers = data.version === 1 ? [data.frames] : data.layers;
  if (!Array.isArray(layers) || !layers.length || layers.length > LAYER_LIMIT) throw new Error('Invalid layers');
  const [frames, ...overlays] = layers.map(layer => {
    if (!Array.isArray(layer) || !layer.length || layer.length > LIMIT || layer.length !== layers[0].length)
      throw new Error('Invalid frame count');
    return layer.map((row: unknown) => {
      let bytes: Uint8Array;
      if (data.version === 1 && Array.isArray(row) && row.length === SIZE &&
        row.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) bytes = new Uint8Array(row);
      else if (data.version === 2 && typeof row === 'string' && /^[a-zA-Z0-9+/]{300}$/.test(row))
        bytes = Uint8Array.from(atob(row), ch => ch.charCodeAt(0));
      else throw new Error('Invalid frame');
      const frame = new Uint8Array(SIZE);
      for (const { slot } of keys) frame.set(bytes.subarray(slot * 3, slot * 3 + 3), slot * 3);
      return frame;
    });
  });
  if (data.reaction !== undefined && !validReaction(data.reaction, keys)) throw new Error('Invalid reactive layer');
  if (data.durations !== undefined && !validTiming(data.durations, frames.length)) throw new Error('Invalid frame timing');
  return { name: data.name, ms: data.ms, durations: data.durations, blend: data.blend, frames, overlays, reaction: data.reaction, tracks: decodeTracks(data.tracks, keys) };
}

// An unlit LED on an overlay lets the layer beneath it show through.
export function flatten(loop: Loop, index: number) {
  if (!loop.overlays.length) return loop.frames[index];
  const frame = loop.frames[index].slice();
  for (const layer of loop.overlays) {
    const top = layer[index];
    for (let i = 0; i < SIZE; i += 3) {
      if (top[i] || top[i+1] || top[i+2]) frame.set(top.subarray(i, i+3), i);
    }
  }
  return frame;
}

export function thumbnail(keys: Key[], canvas: HTMLCanvasElement, frame: Uint8Array) {
  const ctx = canvas.getContext('2d')!;
  canvas.width = 128;
  canvas.height = 40;
  for (const k of keys) {
    const i = k.slot * 3;
    ctx.fillStyle = 'rgb(' + frame[i] + ',' + frame[i + 1] + ',' + frame[i + 2] + ')';
    ctx.fillRect(128 * k.x0, 40 * k.y0, 128 * (k.x1 - k.x0) - 1, 7);
  }
}

// Each digit encodes one row of a three-column, five-row LED glyph.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !?-';
const glyphs = '25755 65656 34443 65556 74647 74644 34553 55755 72227 11152 55655 44447 57755 57775 25552 65644 25573 65655 34216 72222 55557 55552 55775 55255 55222 71247 75557 26227 71247 71217 55711 74617 74757 71111 75757 75717 00000 22202 61202 00700'.split(' ');

export const templates = ['Neon tide', 'I love you', 'Heartbeat', 'Solar eclipse', 'Afterglow', 'Pixel rain'];

export function makeLoop(keys: Key[], name: string, brush = '#23e8f9', message?: string): Loop {
  const text = (message ?? '').toUpperCase().slice(0, 18);
  const love = name === 'I love you' && message === undefined;
  const marquee = message !== undefined || love;
  // Keep each word legible across the staggered rows and wide spacebar.
  const phrases = [
    ['.....#####.....','.......#.......','.......#......','......#......','...##.....'],
    ['#...###.#.#.###','#...#.#.#.#.#..','#...#.#.#.#.##','#..#.#.#.#.#.','#####..###'],
    ['..#.#.###.#.#..','..#.#.#.#.#.#..','...#..#.#.#.#.','..#..#.#.#.#.','..##.###..'],
  ];
  const rowSlot = new Map<number, number>();
  for (let r = 0; r < 5; r++) keys.filter(key => key.r === r).forEach((key, i) => rowSlot.set(key.slot, i));
  const n = love ? 60 : marquee ? text.length * 4 + 15 : name === 'Neon tide' ? 16 : 32;
  const ink = [1,3,5].map(i => parseInt(brush.slice(i, i+2), 16));
  const frames = Array.from({ length: n }, (_, i) => {
    const frame = new Uint8Array(SIZE);
    const phase = i / n * Math.PI * 2;
    for (const key of keys) {
      const x = key.slot % 15, y = key.r;
      const dx = (key.cx - .5) * 15, dy = (key.cy - .5) * 5;
      let colour = ink, power = 0;
      if (love) {
        const word = Math.floor(i / 20);
        const tick = i % 20;
        const mask = phrases[word][y][rowSlot.get(key.slot)!] === '#';
        const sweep = Math.max(0, 1 - Math.abs(tick - 15 - key.cx * 5) / 1.3);
        power = tick < 14 ? (mask ? .82 + .18 * Math.sin(tick * Math.PI / 13) : 0) : sweep;
        colour = tick >= 14 ? [22, 234, 255] : [198 + y * 12, 28 + y * 8, 255 - y * 22];
      } else if (marquee) {
        const column = x + ((i + 14) % n) - 14;
        const glyph = glyphs[alphabet.indexOf(text[Math.floor(column / 4)])];
        power = glyph && column % 4 < 3 && (Number(glyph[y]) & (4 >> (column % 4))) ? 1 : 0;

      } else if (name === 'Heartbeat') {
        const beat = Math.max(0, Math.cos(phase), .82 * Math.cos(phase - 1.65)) ** 6;
        const u = dx / (2.4 + beat), v = -dy / (1.65 + beat * .5);
        power = (u*u + v*v - 1) ** 3 < u*u * v ** 3 ? .38 + .62 * beat : 0;
        colour = [255, 30, 87];
      } else if (name === 'Solar eclipse') {
        const distance = Math.hypot(dx - 4 * Math.sin(phase), dy);
        power = Math.exp(-((distance - 2) ** 2) * 2);
        colour = [255, 110 + 110 * power, 34];
      } else if (name === 'Afterglow') {
        const trail = (i - x - y * 2 + 32) % 16;
        power = Math.exp(-trail * .38);
        colour = y < 2 ? [75,255,203] : [70,129,255];
      } else if (name === 'Pixel rain') {
        power = Math.exp(-((i * .5 + x * x + 8 - y) % 8));
        colour = [112,255,102];
      } else {
        const wave = Math.cos((key.cx - i / n - key.cy * .24) * Math.PI * 2);
        colour = wave > 0 ? [35,232,249] : [188,60,255];
        power = wave ** 6;
      }
      frame.set(colour.map(n => Math.round(n * power)), key.slot * 3);
    }
    return frame;
  });
  return { name: message === undefined ? name : text, ms: love ? 80 : marquee ? 110 : 130, blend: !marquee, frames, overlays: [] };
}
