import { elapsedMs, flatten, frameAt, SIZE, type Loop } from './loops';

export type Pulse = { slot: number; r: number; c: number; start: number };
export function interactive(project: Loop) {
  return !!(project.reaction || project.tracks);
}

export function sampleLoop(loop: Loop, seconds: number, once = false) {
  const { i, amount } = frameAt(loop, seconds);
  const current = flatten(loop, i);
  if (!loop.blend || (once && i === loop.frames.length - 1)) return current;
  const next = flatten(loop, (i + 1) % loop.frames.length);
  return current.map((v, n) => Math.round(v + (next[n] - v) * amount));
}

// A custom track replaces the preset on its trigger. Chords mix independently.
// A fresh press of the same key restarts only that track.
export function perform(frame: Uint8Array, t: number, pulses: Pulse[], project: Loop,
  preset: (events: Pulse[]) => Uint8Array) {
  const hits: Pulse[] = [];
  const clips = new Map<number, Uint8Array>();
  const seen = new Set<number>();
  for (let i = pulses.length - 1; i >= 0; i--) {
    const p = pulses[i], track = project.tracks?.[p.slot], age = t - p.start;
    if (track) {
      const expired = seen.has(p.slot) || age * 1000 >= elapsedMs(track);
      seen.add(p.slot);
      if (expired) pulses.splice(i, 1);
      else if (age >= 0) clips.set(p.slot, sampleLoop(track, age, true));
    } else if (!project.reaction || age > project.reaction.duration / 1000 * 2.25 + .25) {
      pulses.splice(i, 1);
    } else hits.push(p);
  }
  const base = project.reaction ? preset(hits) : frame;
  if (!clips.size) return base;
  const out = base.slice();
  const lit = new Set<number>();
  for (const clip of clips.values()) {
    for (let i = 0; i < SIZE; i += 3) {
      if (!(clip[i] || clip[i+1] || clip[i+2])) continue;
      for (let j = i; j < i+3; j++) out[j] = lit.has(i) ? Math.max(clip[j], out[j]) : clip[j];
      lit.add(i);
    }
  }
  return out;
}
