import type { Keycap } from '../types/madctrl';
import { duckBread68 } from './boards';

const { rows: LAYOUT_ROWS, columns: COLS } = duckBread68;
const ROWS = LAYOUT_ROWS.length;
const TOTAL_SLOTS = ROWS * COLS;

// 65% physical layout: [matrixCol, widthInUnits, label].

export const KEYS: Keycap[] = [];
LAYOUT_ROWS.forEach((row, r) => {
  let cum = 0;
  for (const [c, w, label, shift] of row) {
    const x0 = cum / 16;
    const x1 = (cum + w) / 16;
    const y0 = r / 5;
    const y1 = (r + 1) / 5;
    KEYS.push({
      r,
      c,
      w,
      label,
      shift: shift || '',
      x0,
      x1,
      y0,
      y1,
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      slot: r * COLS + c,
    });
    cum += w;
  }
});

// Zigzag path for the snake animation (row by row, reversing every row).
export const SNAKE_MAPS = (() => {
  const path = [];
  for (let r = 0; r < ROWS; r++) {
    const rowKeys = KEYS.filter((k) => k.r === r).sort((a, b) => a.c - b.c);
    if (r % 2 === 1) rowKeys.reverse();
    path.push(...rowKeys);
  }
  const fwd = new Uint8Array(TOTAL_SLOTS);
  const rev = new Uint8Array(TOTAL_SLOTS);
  path.forEach((k, i) => {
    fwd[k.slot] = i;
    rev[k.slot] = path.length - 1 - i;
  });
  return { fwd, rev, length: path.length };
})();
export const KEY_BY_SLOT = new Map(KEYS.map((k) => [k.slot, k]));

// KeyboardEvent.code -> matrix slot, fallback for reactive typing when the
// tab has focus (telemetry polling is primary and works in the background).
export const CODE_TO_SLOT = (() => {
  const m: Record<string, number> = {
    Escape: 0,
    Backspace: 13,
    Insert: 14,
    Tab: 15,
    Delete: 29,
    CapsLock: 30,
    Enter: 43,
    PageUp: 44,
    ShiftLeft: 45,
    ShiftRight: 57,
    ArrowUp: 58,
    PageDown: 59,
    ControlLeft: 60,
    MetaLeft: 61,
    OSLeft: 61,
    AltLeft: 62,
    Space: 66,
    AltRight: 69,
    ControlRight: 71,
    ArrowLeft: 72,
    ArrowDown: 73,
    ArrowRight: 74,
  };
  '1234567890'.split('').forEach((d, i) => {
    m['Digit' + d] = 1 + i;
  });
  m.Minus = 11;
  m.Equal = 12;
  'QWERTYUIOP'.split('').forEach((ch, i) => {
    m['Key' + ch] = 16 + i;
  });
  m.BracketLeft = 26;
  m.BracketRight = 27;
  m.Backslash = 28;
  "ASDFGHJKL;'".split('').forEach((ch, i) => {
    if (ch === ';') m.Semicolon = 40;
    else if (ch === "'") m.Quote = 41;
    else m['Key' + ch] = 31 + i;
  });
  'ZXCVBNM,./'.split('').forEach((ch, i) => {
    const code = ch === ',' ? 'Comma' : ch === '.' ? 'Period' : ch === '/' ? 'Slash' : 'Key' + ch;
    m[code] = 47 + i;
  });
  return m;
})();

// Path variants for the procedural snake styles: row zigzag, column zigzag,
// centre-out spiral order and reversed row zigzag.
export const SNAKE_PATHS = (() => {
  const toMap = (list: Keycap[]) => {
    const map = new Uint8Array(TOTAL_SLOTS);
    list.forEach((k, i) => {
      map[k.slot] = i;
    });
    return map;
  };
  const rowPath = [];
  for (let r = 0; r < ROWS; r++) {
    const keys = KEYS.filter((k) => k.r === r).sort((a, b) => a.c - b.c);
    if (r % 2 === 1) keys.reverse();
    rowPath.push(...keys);
  }
  const colPath = [];
  for (let c = 0; c < COLS; c++) {
    const keys = KEYS.filter((k) => k.c === c).sort((a, b) => a.r - b.r);
    if (c % 2 === 1) keys.reverse();
    colPath.push(...keys);
  }
  const radial = [...KEYS].sort(
    (a, b) =>
      Math.hypot((a.cx - 0.5) * 16, (a.cy - 0.5) * 5) -
      Math.hypot((b.cx - 0.5) * 16, (b.cy - 0.5) * 5)
  );
  const rowRev = [...rowPath].reverse();
  return [toMap(rowPath), toMap(colPath), toMap(radial), toMap(rowRev)];
})();
