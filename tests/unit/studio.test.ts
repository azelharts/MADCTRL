import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { boardFor, deviceFilters, duckBread68 } from '../../src/engine/boards';
import { createOutputBlend } from '../../src/engine/outputBlend';
import { SIZE } from '../../src/engine/loops';
import { pages, readRoute } from '../../src/routes';

test('all public routes accept the static hosting forms and legacy bookmarks', () => {
  for (const page of Object.keys(pages)) {
    for (const suffix of ['', '/', '/index.html']) assert.equal(readRoute('/' + page + suffix), page);
  }
  assert.equal(readRoute('/'), 'styles');
  assert.equal(readRoute('/presets/'), 'styles');
  assert.equal(readRoute('/other'), null);
  assert.equal(readRoute('/styles/nested'), null);
});

test('the chooser only lists supported MADLIONS lighting interfaces', () => {
  const filters = deviceFilters();
  assert.ok(filters.length > 0);
  for (const device of filters) {
    assert.equal(device.vendorId, 0x373b);
    assert.equal(device.usagePage, 0xff60);
    assert.equal(device.usage, 0x61);
    assert.equal(boardFor(device)?.adapter, duckBread68);
  }
  assert.equal(boardFor({ vendorId: 0x0603, productId: 0x0208 }), undefined);
  assert.equal(boardFor({ vendorId: 0x0603, productId: 0x1123 }), undefined);
  assert.equal(boardFor({ vendorId: 0x373b, productId: 0xff00 }), undefined);
  assert.deepEqual(filters.filter(d => boardFor(d)?.background).map(d => d.productId).sort(),
    [0x1123, 0x1124, 0x1125]);
});

test('lighting adapter preserves every RGB byte across nine 32-byte reports', () => {
  const bytes = Uint8Array.from({ length: SIZE }, (_, i) => i);
  const packets = duckBread68.encodeFrame(bytes);
  assert.equal(packets.length, 9);
  const output: number[] = [];
  for (const packet of packets) {
    assert.equal(packet.length, 32);
    assert.deepEqual([...packet.slice(0,2)], [7, 66]);
    assert.equal(packet[2] * 15 + packet[3], output.length / 3);
    output.push(...packet.slice(5, 5 + packet[4] * 3));
  }
  assert.deepEqual(output, [...bytes]);
  assert.throws(() => duckBread68.encodeFrame(bytes.slice(3)));
});

test('handoff only uses complete RGB frames and respects reduced motion', () => {
  const blend = createOutputBlend();
  assert.equal(blend.fromDaemon([3]), false);
  const frame = Array(SIZE).fill(10);
  assert.equal(blend.fromDaemon(frame), true);
  assert.equal(blend.fromDaemon(Array(SIZE).fill(256)), false);
  assert.deepEqual(blend.forDaemon(false), { transitionFrom: frame });
  assert.deepEqual(blend.forDaemon(true), { transitionFrom: false });
});

test('both daemon downloads match the source tree', () => {
  const bytes = readFileSync('background/MADCTRL-Background-Daemon.zip');
  assert.deepEqual(bytes, readFileSync('public/background/MADCTRL-Background-Daemon.zip'));
  const entries = unzipSync(bytes);
  const files = ['mad68d.py','render.py','requirements.txt','start-daemon.vbs','start-daemon.bat','README.txt','tray.png'];
  assert.deepEqual(Object.keys(entries).sort(), files.sort());
  for (const file of files) {
    const actual = Buffer.from(entries[file]), expected = readFileSync('background/' + file);
    if (file === 'tray.png') assert.ok(actual.equals(expected), file);
    else assert.equal(actual.toString().replaceAll('\r\n','\n'), expected.toString().replaceAll('\r\n','\n'), file);
  }
});
