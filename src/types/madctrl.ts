import type { Key } from '../engine/loops';

export type StudioTab = 'styles' | 'animator' | 'saved';
export type StreamMode = 'anim' | 'style' | 'typing' | 'animator';
export type Keycap = Key & { c: number; w: number; shift: string };
export type Point = Pick<Keycap, 'r' | 'c' | 'cx' | 'cy' | 'slot'>;

export type Palette = { count: number; colors: number[][] };
export type Overrides = Partial<Record<'brightness' | 'speed' | 'sharpness' | 'duration' | 'intensity', number>>;
export type LightInfo = { effect: number; speed: number; rgb: number[]; brightness: number };
export type PendingReport = {
  match: (data: Uint8Array) => boolean;
  resolve: (data: Uint8Array) => void;
  reject: (error: Error) => void;
  timer: number;
};

export type ReactiveParams = {
  cellDelay?: number; rise?: number; fallPow?: number;
  centerBoost?: number; echo?: boolean; rings?: number;
};

export type ReactiveStyle = { id: string; kernel: string; params: ReactiveParams };
export type GeneratedStyle = {
  id: string;
  name: string;
  family: string;
  familyLabel: string;
  familyDesc: string;
  variant: number;
  seed: number;
  params: Record<string, number>;
};

type StyleInfo = {
  id: string;
  name: string;
  desc: string;
  family: string;
  familyLabel: string;
  familyDesc: string;
  tags: { top: boolean; popular: boolean; unique: boolean };
  hasDirection: boolean;
  defaultPalette?: Palette;
  defaultBrightness?: number;
  defaultSpeed?: number;
  defaultSharpness?: number;
  defaultDuration?: number;
  defaultIntensity?: number;
};

export type StyleEntry = StyleInfo & (
  | { kind: 'generated'; style: GeneratedStyle }
  | { kind: 'anim'; mode: string }
  | { kind: 'reactive'; reactive: ReactiveStyle }
);
