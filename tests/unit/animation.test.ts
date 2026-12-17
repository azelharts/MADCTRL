import assert from 'node:assert/strict';
import test from 'node:test';
import { perform, sampleLoop } from '../../src/engine/keyTracks';
import { decode, encode, encodeTracks, FILE_LIMIT, flatten, frameAt, SIZE, type Key, type Loop } from '../../src/engine/loops';
import { LAYOUT_ROWS } from '../../src/engine/layout';

const keys: Key[] = LAYOUT_ROWS.flatMap((row, r) => row.map(([c,,label]) => ({
  slot: 15*r + c, r, label, x0: 0, x1: 1, y0: 0, y1: 1, cx: .5, cy: .5,
})));
function led(r = 0, g = 0, b = 0) {
  const frame = new Uint8Array(SIZE);
  frame.set([r, g, b]);
  return frame;
}
function loop(...frames: Uint8Array[]): Loop {
  return { name: 'Loop', ms: 100, frames, blend: false, overlays: [] };
}

test('version 1 drafts and version 2 projects round-trip layers, custom tracks and trigger masks', () => {
  const project = loop(led(11), led(22));
  assert.deepEqual(decode(encode(project), keys).frames, project.frames);
  project.overlays = [[led(), led(33)]];
  project.tracks = { 31: loop(led(15), led()) };
  project.reaction = { duration: 500, intensity: 75, kernel: 'single', colour: '#65FE01', triggers: [31, 32], base: 30 };
  const loaded = decode(encode(project), keys);
  assert.deepEqual(loaded.reaction, project.reaction);
  assert.deepEqual(loaded.tracks?.[31].frames, project.tracks[31].frames);
  assert.equal(flatten(loaded, 0)[0], 11);
  assert.equal(flatten(loaded, 1)[0], 33);
  assert.equal(encode(loaded), encode(project));
});

test('variable timing and one-shot playback differ at the final blend', () => {
  const p = { ...loop(led(), led(200)), blend: true, durations: [100, 200] };
  assert.deepEqual(frameAt(p, .100), { i: 1, amount: 0 });
  assert.equal(sampleLoop(p, .2)[0], 100);
  assert.equal(sampleLoop(p, .2, true)[0], 200);
  assert.equal(sampleLoop(p, .3)[0], 0);
});

test('chords mix per channel, fresh presses restart one track, expired tracks reveal the base', () => {
  const base = led(9, 14, 19);
  const project = { ...loop(base), tracks: { 31: loop(led(199)), 32: loop(led(20, 111)) } };
  const hit = (slot: number, start: number) => ({ slot, start, r: 2, c: slot - 30 });
  const hits = [hit(31, 0), hit(32, .05), hit(31, .075)];
  const sample = (t: number) => perform(base, t, hits, project, () => assert.fail('No typing preset'));
  assert.deepEqual(sample(.125), led(199, 111));
  assert.equal(hits.length, 2);
  assert.deepEqual(sample(.16), led(199));
  assert.deepEqual(sample(.18), led(9, 14, 19));
  assert.equal(hits.length, 0);
});

test('bad timing, unknown slots, malformed colours and oversized files fail validation', () => {
  const input = JSON.parse(encode(loop(led())));
  const track = { durations: [100], blend: true, frames: 'A'.repeat(300) };
  for (const patch of [{ ms: 51 }, { frames: [] }, { durations: [100, 110] }, { durations: [0] },
    { frames: [Array(SIZE).fill(256)] }, { tracks: { 63: track } }, { tracks: { 31: { ...track, durations: [] } } },
    { reaction: { kernel: 'ripple', duration: 500, intensity: 75, colour: 'blue', base: 30 } }]) {
    assert.throws(() => decode(JSON.stringify({ ...input, ...patch }), keys));
  }
  assert.throws(() => decode(' '.repeat(FILE_LIMIT + 1), keys));
});

test('maximum project fits both the editor and the daemon handoff budget', () => {
  const frames = Array.from({ length: 96 }, () => led());
  const tracks = Object.fromEntries(keys.map((key, i) => [key.slot, loop(...frames.slice(0, i < 28 ? 2 : 1))]));
  const project = { ...loop(...frames), overlays: [frames, frames, frames], tracks, durations: frames.map(() => 1000) };
  const draft = encode(project);
  assert.equal(Object.keys(decode(draft, keys).tracks!).length, 68);
  const snapshot = JSON.stringify({ frames: frames.map(f => Buffer.from(f).toString('base64')),
    tracks: encodeTracks(project), durations: project.durations, transitionFrom: Array(SIZE).fill(255) });
  assert.ok(Buffer.byteLength(snapshot) < 65536 - 800);
  project.tracks[0].frames.push(led());
  assert.throws(() => decode(encode(project), keys));
});
