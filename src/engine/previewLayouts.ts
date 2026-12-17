import type { Key } from './loops';
import { LAYOUT_ROWS } from './layout';

type Rect = { x: number; y: number; w: number; h: number; label: string; shift: string };
type Entry = string | [string, number, string?];

const special: Record<string, string> = {
  Esc: 'Escape', Prt: 'PrintScreen', Scr: 'ScrollLock', Ins: 'Insert', Del: 'Delete',
  PgUp: 'PageUp', PgDn: 'PageDown', Menu: 'ContextMenu', '`': 'Backquote',
};
const pad: Record<string, string> = {
  Num: 'NumLock', '/': 'NumpadDivide', '*': 'NumpadMultiply', '−': 'NumpadSubtract',
  '+': 'NumpadAdd', '.': 'NumpadDecimal', Ent: 'NumpadEnter',
};

// Geometry only. A preview reuses the nearest colour sample, never a hardware LED address.
export function createPreviewLayouts<T extends Key>(source: T[]) {
  function layout(size: '60' | '75' | '100') {
    const full = size === '100', compact = size === '75';
    const width = full ? 22.5 : compact ? 16 : 15;
    const top = full ? 1.35 : compact ? 1 : 0;
    const rects: Rect[] = [];
    function row(x: number, y: number, entries: Entry[]) {
      for (const item of entries) {
        const [label, w = 1, shift = ''] = typeof item === 'string' ? [item] : item;
        rects.push({ x, y, w, h: 1, label, shift });
        x += w;
      }
    }
    const fn = Array.from({ length: 12 }, (_, i) => 'F' + (i + 1));
    if (compact) {
      row(0, 0, ['Esc', ...fn, 'Prt', 'Del', 'End']);
    } else if (full) {
      row(0, 0, ['Esc']);
      for (let i = 0; i < 3; i++) row(2 + i * 4.5, 0, fn.slice(i * 4, i * 4 + 4));
      row(15.25, 0, ['Prt', 'Scr', 'Pause']);
      row(15.25, top, ['Ins', 'Home', 'PgUp']);
      row(15.25, top + 1, ['Del', 'End', 'PgDn']);
      row(16.25, top + 3, ['↑']);
      row(15.25, top + 4, ['←', '↓', '→']);
      row(18.5, top, ['Num', '/', '*', '−']);
      row(18.5, top + 1, ['7', '8', '9']);
      row(18.5, top + 2, ['4', '5', '6']);
      row(18.5, top + 3, ['1', '2', '3']);
      row(18.5, top + 4, [['0', 2], '.']);
      rects.push({ x: 21.5, y: top + 1, w: 1, h: 2, label: '+', shift: '' },
        { x: 21.5, y: top + 3, w: 1, h: 2, label: 'Ent', shift: '' });
    }
    LAYOUT_ROWS.forEach((keys, i) => {
      let entries: Entry[] = keys.map(([, w, label, shift]) => [label, w, shift]);
      if (i === 0 && top) entries[0] = ['`', 1, '~'];
      if (!compact) {
        if (i < 3) entries.pop();
        if (i === 3) entries.splice(-3, 3, ['Shift', 2.75]);
        if (i === 4) entries = ['Ctrl', 'Win', 'Alt', '', 'Alt', 'Win', 'Menu', 'Ctrl'].map(
          label => [label, label ? 1.25 : 6.25]);
      }
      row(0, top + i, entries);
    });
    const height = top + 5;
    const keys = rects.map(({ x, y, w, h, label, shift }) => {
      const cx = (x + w / 2) / width, cy = (y + h / 2) / height;
      const distance = (k: Key) => ((k.cx - cx) * 16) ** 2 + ((k.cy - cy) * 5) ** 2;
      const nearest = source.reduce((a, b) => distance(a) < distance(b) ? a : b);
      const original = source.find(k => k.label === label && (!['Shift','Ctrl','Win','Alt'].includes(label) ||
        (x < 8) === (k.cx < .5)));
      const code = x >= 18.5 ? pad[label] || 'Numpad' + label : label === 'Win' && x > 8 ? 'MetaRight'
        : special[label] ?? (original ? undefined : label);
      return { label, shift, code, pressSlot: original?.slot, slot: nearest.slot, x0: x / width, x1: (x + w) / width, y0: y / height, y1: (y + h) / height };
    });
    return { keys, width, height };
  }

  return { '60': layout('60'), '68': { keys: source, width: 16, height: 5 }, '75': layout('75'), '100': layout('100') };
}
