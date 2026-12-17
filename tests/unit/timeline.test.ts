import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFrameOrder, planFrames } from '../../src/engine/timeline';
import { LIMIT, SIZE, type Loop } from '../../src/engine/loops';

function project(): Loop {
  const layer = (offset: number) => [1, 2, 3, 4].map(n => new Uint8Array(SIZE).fill(n + offset));
  return {
    name: 'Four layers', blend: true, ms: 100, durations: [100, 200, 300, 400],
    frames: layer(0), overlays: [layer(10), layer(20), layer(30)],
  };
}

test('dragging a non-contiguous group moves four layers and the original durations together', () => {
  const loop = project();
  const plan = planFrames(4, new Set([3, 1]), { type: 'drop', boundary: 0 });
  assert.ok(plan);
  applyFrameOrder(loop, plan);
  assert.deepEqual(plan.selection, [0, 1]);
  assert.deepEqual(loop.durations, [200, 400, 100, 300]);
  for (const [n, layer] of [loop.frames, ...loop.overlays].entries()) {
    assert.deepEqual(layer.map(f => f[0]), [2, 4, 1, 3].map(v => v + n * 10));
  }
});

test('duplicate preserves order and never aliases source buffers', () => {
  const loop = project();
  const plan = planFrames(4, new Set([2, 0]), { type: 'duplicate', limit: 6 });
  assert.ok(plan);
  applyFrameOrder(loop, plan);
  assert.deepEqual(plan.selection, [3, 4]);
  assert.deepEqual(loop.durations, [100, 200, 300, 100, 300, 400]);
  for (const [i, layer] of [loop.frames, ...loop.overlays].entries()) {
    layer[3].fill(255);
    assert.equal(layer[0][0], 1 + 10 * i);
  }
});

test('drop always preserves a permutation, selection order and contiguity at every boundary', () => {
  for (let count = 1; count <= 8; count++) {
    const original = Array.from({ length: count }, (_, i) => i);
    for (let mask = 1; mask < 2 ** count; mask++) {
      const picked = original.filter(i => mask & (1 << i));
      const selected = new Set(picked);
      for (let boundary = 0; boundary <= count; boundary++) {
        const plan = planFrames(count, selected, { type: 'drop', boundary });
        const order = plan?.order ?? original;
        const rest = original.filter(i => !selected.has(i));
        assert.deepEqual(order.filter(i => !selected.has(i)), rest);
        const start = rest.filter(i => i < boundary).length;
        assert.deepEqual(order.slice(start, start + picked.length), picked);
        assert.equal(order.length, count);
        if (plan) assert.deepEqual(plan.selection.map(i => order[i]), picked);
      }
    }
  }
});

test('keyboard arrows step sparse selections without joining them', () => {
  const step = (direction: -1 | 1) => planFrames(5, new Set([1,3]), { type: 'step', direction });
  assert.deepEqual(step(-1)?.order, [1, 0, 3, 2, 4]);
  assert.deepEqual(step(1)?.order, [0, 2, 1, 4, 3]);
});

test('no-op, invalid, over-budget and last-frame edits do not create history', () => {
  assert.equal(planFrames(1, new Set([0]), { type: 'delete' }), null);
  assert.equal(planFrames(4, new Set([1, 2]), { type: 'drop', boundary: 2 }), null);
  assert.equal(planFrames(4, new Set([0]), { type: 'step', direction: -1 }), null);
  assert.equal(planFrames(4, new Set([3]), { type: 'step', direction: 1 }), null);
  assert.equal(planFrames(4, new Set([9]), { type: 'delete' }), null);
  assert.equal(planFrames(4, new Set([0]), { type: 'drop', boundary: 5 }), null);
  assert.equal(planFrames(4, new Set([0, 1]), { type: 'duplicate', limit: 5 }), null);
  assert.equal(planFrames(LIMIT, new Set([0]), { type: 'duplicate', limit: 99 }), null);
});
