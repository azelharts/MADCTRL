import { frameMs, LIMIT, type Loop } from './loops';

export type FrameAction =
  | { type: 'drop'; boundary: number }
  | { type: 'step'; direction: -1 | 1 }
  | { type: 'duplicate'; limit: number }
  | { type: 'delete' };

export type FrameOrder = { order: number[]; selection: number[] };

/** Index changes are planned before an undo snapshot is taken. Drop boundaries
 * refer to the original strip, including frames that will move. */
export function planFrames(count: number, selection: ReadonlySet<number>, action: FrameAction): FrameOrder | null {
  if (!Number.isInteger(count) || count < 1 || count > LIMIT || !selection.size) return null;
  const all = Array.from({ length: count }, (_, i) => i);
  const items = all.filter(i => selection.has(i));
  if (items.length !== selection.size) return null;
  const first = items[0], last = items[items.length - 1];
  switch (action.type) {
    case 'drop': {
      const { boundary } = action;
      if (!Number.isInteger(boundary) || boundary < 0 || boundary > count) return null;
      const order = all.filter(i => !selection.has(i));
      const at = boundary - items.filter(i => i < boundary).length;
      order.splice(at, 0, ...items);
      if (order.every((value, i) => value === i)) return null;
      return { order, selection: items.map((_, i) => at + i) };
    }
    case 'step': {
      const d = action.direction;
      if (first + d < 0 || last + d >= count) return null;
      for (const i of d === 1 ? [...items].reverse() : items) {
        [all[i], all[i+d]] = [all[i+d], all[i]];
      }
      return { order: all, selection: items.map(i => i + d) };
    }
    case 'duplicate': {
      if (count + items.length > Math.min(LIMIT, action.limit)) return null;
      all.splice(last + 1, 0, ...items);
      return { order: all, selection: items.map((_, i) => last + 1 + i) };
    }
    case 'delete': {
      const order = all.filter(i => !selection.has(i));
      return order.length ? { order, selection: [Math.min(first, order.length - 1)] } : null;
    }
  }
}

export function applyFrameOrder(loop: Loop, { order }: FrameOrder) {
  // Keep frame pixels, overlays and timing together. A duplicate owns its bytes.
  const remap = (layer: Uint8Array[]) => order.map(i => layer[i].slice());
  if (loop.durations) {
    const times = order.map(i => frameMs(loop, i));
    loop.ms = times[0];
    loop.durations = times.every(t => t === loop.ms) ? undefined : times;
  }
  loop.frames = remap(loop.frames);
  loop.overlays = loop.overlays.map(remap);
}
