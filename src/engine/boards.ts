import { LAYOUT_ROWS } from './layout';

type UsbId = { vendorId: number; productId: number };
const vendorId = 0x373b;
const usagePage = 0xff60, usage = 0x61;
const reportSize = 32, columns = 15, packetKeys = 9;
const daemonIds = new Set([0x1123, 0x1124, 0x1125]);

function encodeFrame(wire: Uint8Array) {
  const slots = columns * LAYOUT_ROWS.length;
  if (wire.length !== slots * 3) throw new Error('Unexpected RGB frame size');
  const packets: Uint8Array<ArrayBuffer>[] = [];
  for (let base = 0; base < slots; base += packetKeys) {
    const count = Math.min(packetKeys, slots - base);
    const packet = new Uint8Array(reportSize);
    packet.set([0x07, 0x42, Math.floor(base / columns), base % columns, count]);
    packet.set(wire.subarray(base * 3, (base + count) * 3), 5);
    packets.push(packet);
  }
  return packets;
}

// Only devices with this matrix and lighting protocol share the same adapter.
export const duckBread68 = {
  protocol: 9, rows: LAYOUT_ROWS, columns, usagePage, usage, reportSize, encodeFrame,
} as const;

const boardNames: Record<number, string> = {
  0x1057: 'MAD68 HE', 0x1058: 'MAD68 HE RGB', 0x1059: 'MAD68 HE Ultra',
  0x105a: 'MAD68 HE Limited', 0x105c: 'MAD68 HE Limited',
  0x10d6: 'MAD68 Pro', 0x10d7: 'MAD68 Pro', 0x10ae: 'MAD68 Pro',
  0x10bd: 'MAD68 Pro', 0x1108: 'MAD68 Pro',
  0x10b8: 'MAD68 Light', 0x10b9: 'MAD68 Light', 0x10a7: 'MAD68 R',
  0x1123: 'MAD68 HE V2', 0x1124: 'MAD68 HE V2 RGB', 0x1125: 'MAD68 HE V2 Ultra',
  0x1144: 'MAD Light 68 HE', 0x1139: 'MAG68',
  0x1136: 'Z68', 0x1137: 'Z68', 0x1138: 'Z68',
  0x10a9: 'FIRE68', 0x10aa: 'FIRE68 Pro', 0x10ab: 'FIRE68 Ultra',
  0x1077: 'FIRE68 Ultra Limited',
  0x10a3: 'NANO68', 0x10c5: 'NANO68', 0x10a4: 'NANO68 Pro', 0x10a5: 'NANO68 Pro',
};

const models = new Map(Object.entries(boardNames).map(([id, name]) => {
  const productId = Number(id);
  return [productId, { vendorId, productId, name, background: daemonIds.has(productId), adapter: duckBread68 }];
}));

export function boardFor(device: UsbId | null) {
  return device?.vendorId === vendorId ? models.get(device.productId) : undefined;
}

// Recognition only. The TK68 has a vendor collection but no verified lighting transport.
const tk68 = { vendorId: 0x0603, productId: 0x0208 };
export function previewBoard(device: UsbId & { productName?: string }) {
  if (device.vendorId !== tk68.vendorId || device.productId !== tk68.productId ||
      (device.productName && !/\bTK[ -]?68\b/i.test(device.productName))) return undefined;
  return { name: 'Zifriend TK68', layout: '68' };
}

export function deviceFilters() {
  const lighting = Array.from(models.values(), ({ vendorId, productId, adapter }) =>
    ({ vendorId, productId, usagePage: adapter.usagePage, usage: adapter.usage }));
  return [...lighting, tk68];
}
