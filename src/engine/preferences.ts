import { clamp, clamp255, hexToRgb, rgbToHex } from './colour';
import { KEYS } from './keyGeometry';
import { LIBRARY_BY_ID } from './styleLibrary';
import { decode } from './loops';
import { MAX_PRESETS, type Snapshot } from './savedLibrary';
import type { Palette, Overrides } from '../types/madctrl';

export const PREFS_KEY = 'mad68-prefs-v1';
type Data = Record<string, unknown>;

export function isRecord(value: unknown): value is Data {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function numeric(value: unknown) {
  return typeof value === 'string' || finite(value) ? Number(value) : NaN;
}

export function readStoredPrefs(): Data | null {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const obj: unknown = JSON.parse(raw);
    return isRecord(obj) ? obj : null;
  } catch (_) {
    return null;
  }
}

export function normalizePaletteColors(colors: unknown) {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const c =
      Array.isArray(colors) && Array.isArray(colors[i]) && colors[i].length === 3
        ? colors[i].map((v: unknown) => finite(v) ? clamp255(v) : 0)
        : [255, 255, 255];
    out.push(c.length === 3 ? c : [255, 255, 255]);
  }
  return out;
}

export function readPalettes(value: unknown) {
  const palettes: Record<string, Palette> = {};
  if (!isRecord(value)) return palettes;
  for (const id of LIBRARY_BY_ID.keys()) {
    const palette = value[id];
    if (!isRecord(palette) || !finite(palette.count) || !Array.isArray(palette.colors)) continue;
    palettes[id] = {
      count: clamp(Math.round(palette.count), 1, 6),
      colors: normalizePaletteColors(palette.colors),
    };
  }
  return palettes;
}

export function readOverrides(value: unknown) {
  const overrides: Record<string, Overrides> = {};
  if (!isRecord(value)) return overrides;
  for (const id of LIBRARY_BY_ID.keys()) {
    const source = value[id];
    if (!isRecord(source)) continue;
    const style: Overrides = {};
    for (const field of ['brightness', 'speed', 'duration', 'intensity', 'sharpness'] as const) {
      if (finite(source[field])) style[field] = source[field];
    }
    overrides[id] = style;
  }
  return overrides;
}

// Names retained only to identify archived presets from earlier versions.
export const LEGACY_EFFECTS = [
  { id: 0, name: 'Close (off)' },
  { id: 1, name: 'Customization (per-key RGB)' },
  { id: 2, name: 'Monochromatic constant brightness' },
  { id: 3, name: 'Focus' },
  { id: 4, name: 'Rainbow static — up/down' },
  { id: 5, name: 'Rainbow static — left/right' },
  { id: 6, name: 'Monochromatic breathing' },
  { id: 7, name: 'Ribbon fluttering 1' },
  { id: 8, name: 'Ribbon fluttering 2' },
  { id: 9, name: 'Rotating belt 1' },
  { id: 11, name: 'Rotating belt 2' },
  { id: 13, name: 'Spectrum cycle' },
  { id: 19, name: 'Colorful swirls 1' },
  { id: 23, name: 'Colorful swirls 2' },
  { id: 25, name: 'Christmas' },
  { id: 26, name: 'Spectrum breathing' },
  { id: 28, name: 'Spectrum floating' },
  { id: 30, name: 'Digital rain' },
  { id: 31, name: 'Monochromatic lighting up' },
  { id: 36, name: 'Crucifix' },
  { id: 39, name: 'Fingertip rainbow' },
];

export function readPresets(items: unknown[]): Snapshot[] {
  return items
    .filter((p): p is Data & { id: string; name: string } =>
      isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string')
    .slice(0, MAX_PRESETS)
    .filter((p) => {
      if (p.tab === 'animator') {
        try {
          if (typeof p.animation !== 'string') return false;
          decode(p.animation, KEYS);
          return true;
        } catch {
          return false;
        }
      }
      return p.tab === 'presets'
        ? LEGACY_EFFECTS.some((e) => e.id === p.effect)
        : typeof p.selectedStyleId === 'string' && LIBRARY_BY_ID.has(p.selectedStyleId);
    })
    .map((p) => ({
      animation: p.tab === 'animator' && typeof p.animation === 'string' ? p.animation : undefined,
      id: p.id,
      name: p.name.slice(0, 48),
      createdAt: numeric(p.createdAt) || Date.now(),
      tab: p.tab === 'animator' ? 'animator' : p.tab === 'presets' ? 'presets' : 'styles',
      ...(p.tab === 'presets' && {
        effect: finite(p.effect) ? p.effect : undefined,
        presetColor: rgbToHex(hexToRgb(typeof p.presetColor === 'string' ? p.presetColor : '')),
        presetSpeed: clamp(numeric(p.presetSpeed) || 128, 1, 255),
      }),
      selectedStyleId: typeof p.selectedStyleId === 'string' ? p.selectedStyleId : '',
      paletteCount: clamp(numeric(p.paletteCount) || 1, 1, 6),
      palette: Array.isArray(p.palette)
        ? p.palette
            .slice(0, 6)
            .map((h: unknown) => rgbToHex(hexToRgb(typeof h === 'string' ? h : '')))
        : [],
      styleSpeed: clamp(numeric(p.styleSpeed) || 1, 0.1, 3),
      animDirection: typeof p.animDirection === 'string' && ['lr', 'rl', 'tb', 'bt'].includes(p.animDirection)
        ? p.animDirection
        : 'lr',
      typingDuration: clamp(numeric(p.typingDuration) || 0.65, 0.15, 1.5),
      typingIntensity: clamp(numeric(p.typingIntensity) || 1, 0.2, 1.5),
      targetFps: finite(p.targetFps) ? clamp(p.targetFps, 15, 90) : undefined,
      brightnessPercent: clamp(
        finite(p.brightnessPercent) ? p.brightnessPercent : 100,
        0,
        100
      ),
      sharpness: clamp(finite(p.sharpness) ? p.sharpness : 35, 0, 100),
      smoothing: clamp(numeric(p.smoothing) || 0, 0, 90),
    }));
}
