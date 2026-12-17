import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStatus, validDepth } from '../../src/engine/backgroundClient';
import { parsePalette } from '../../src/engine/palette';

test('palette paste expands shorthand, preserves order and caps the number of colours', () => {
  assert.deepEqual(parsePalette(' #Ab0, #011223; 23F\n001144 '), ['#aabb00', '#011223', '#2233ff', '#001144']);
  for (const input of ['', '#AA', '#3a3 Q90', '#aaaaaaff', 'fff '.repeat(7), ' '.repeat(161)]) {
    assert.equal(parsePalette(input), null);
  }
});

test('status snapshots require known styles and bounded RGB values', () => {
  const library = new Map([['known', { kind: 'anim' }]]);
  const parse = (config: unknown) => parseStatus({ state: 'running', fps: 60, config }, [], library);
  const style = { id: 'known', name: 'Rainbow', kind: 'anim', fps: 75, brightness: 100, palette: [[1, 2, 3]] };
  assert.deepEqual(parse(style).config, style);
  for (const change of [{ id: 'missing' }, { kind: 'reactive' }, { palette: [[0,-1,4]] }, { fps: 91 }]) {
    assert.equal(parse({ ...style, ...change }).config, null);
  }
  assert.equal(parse(null).config, null);
  assert.throws(() => parseStatus({ state: 'unknown' }, [], library));
});

test('animation snapshots preserve valid timings, filter metadata and enforce trigger depth', () => {
  const config = { kind: 'animator', name: 'Loop', frames: ['A'.repeat(300)], durations: [130], ms: 130,
    blend: true, fps: 60, brightness: 90, lightingDepth: 240 };
  const status = parseStatus({ state: 'waiting', fps: -1, capabilities: ['animator-v1', 8], config }, [], new Map());
  assert.deepEqual(status.config, config);
  assert.equal(status.fps, undefined);
  assert.deepEqual(status.capabilities, ['animator-v1']);
  assert.deepEqual([10, 20, 25, 400, 410, NaN].map(validDepth), [false,true,false,true,false,false]);
  for (const invalid of [{ lightingDepth: 19 }, { durations: [] }, { tracks: {} }, { frames: [null] }]) {
    assert.equal(parseStatus({ state: 'waiting', config: { ...config, ...invalid } }, [], new Map()).config, null);
  }
});
