import type { GeneratedStyle, StyleEntry } from '../types/madctrl';
import { clamp, clamp255, hexToRgb } from './colour';

export const PALETTE_DEFAULTS = [
  [255, 45, 149], // #ff2d95
  [142, 92, 247], // #8e5cf7
  [50, 173, 230], // #32ade6
  [34, 211, 238], // #22d3ee
  [48, 209, 88], // #30d158
  [255, 214, 10], // #ffd60a
];

const DIRECTION_MODES = new Set([
  'wave',
  'chevron',
  'visor',
  'scanner',
  'windmill',
  'spiral',
  'snake',
]);
const ANIM_INFO = {
  rainbowWave: 'Classic full-spectrum rainbow wave. Ignores the palette.',
  wave: 'Flowing colour wave; palette colours cycle smoothly across the board. Direction applies.',
  chevron: 'V-shaped alternating bands stepping through palette colours. Direction applies.',
  gradient: 'Static gradient across the keyboard using the palette. 1 colour = solid colour.',
  colorShift: 'Static-style gradient that slowly drifts through the palette.',
  breathe:
    'Whole-board breathing in the palette colours (monochrome with 1 colour, gradient with 2+).',
  plasma: 'Flowing plasma field coloured by the palette.',
  watercolor: 'Soft, slow colour blobs blending palette colours together.',
  aurora: 'Layered waving curtains in palette colours.',
  fire: 'Flame heat map from the first palette colour (cool) to the last (hot). 1 colour = monochrome flames.',
  matrixRain: 'Falling digital trails; columns cycle through palette colours.',
  rain: 'Falling raindrop streaks; columns use palette colours.',
  rippleAuto: 'Random expanding ripples; each drop takes a palette colour.',
  starTwinkle: 'Twinkling stars in palette colours.',
  fireworks: 'Expanding bursts; each burst takes a palette colour.',
  scanner: 'Knight Rider style scanning bar with a hot white core. Direction applies.',
  visor: 'A bright scan bar sweeps across a dim gradient. Direction applies.',
  colorPulse: 'Concentric brightness pulses radiating from the centre.',
  windmill:
    'Rotating 4-blade windmill: 1 colour = monochrome, 2 / 3 / 4+ colours cycle across the blades. Left/Right reverses spin.',
  spiral: 'Rotating spiral arms that step through the palette along their length.',
  snake: 'Retro snake running across the keys; body segments cycle palette colours.',
  heartbeat: 'Heart-shaped double-beat glow over a dim palette background.',
};

// ---------------------------------------------------------------- procedural style library

export const STYLE_VARIANTS = 20; // 15 families x 20 = 300 styles
const STYLE_ADJ = [
  'Velvet',
  'Neon',
  'Frozen',
  'Crimson',
  'Solar',
  'Lunar',
  'Electric',
  'Ghostly',
  'Emerald',
  'Sapphire',
  'Amber',
  'Cosmic',
  'Silent',
  'Radiant',
  'Midnight',
  'Crystal',
  'Molten',
  'Pastel',
  'Toxic',
  'Royal',
  'Misty',
  'Burning',
  'Distant',
  'Glass',
  'Wild',
  'Soft',
  'Chrome',
  'Prism',
  'Dream',
  'Eventide',
];
const STYLE_NOUN = [
  'Tide',
  'Nova',
  'Prism',
  'Drift',
  'Pulse',
  'Bloom',
  'Echo',
  'Cascade',
  'Mirage',
  'Vortex',
  'Ember',
  'Horizon',
  'Lattice',
  'Current',
  'Aurora',
  'Storm',
  'Glimmer',
  'Ripple',
  'Spire',
  'Halo',
  'Comet',
  'Meadow',
  'Signal',
  'Orbit',
  'Shadow',
  'Blossom',
  'Flame',
  'Breeze',
  'Dusk',
  'Flare',
];

function makeRng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rand = (rng: () => number, lo: number, hi: number) => lo + (hi - lo) * rng();
const randInt = (rng: () => number, lo: number, hi: number) => Math.floor(lo + (hi - lo + 1) * rng());

export const STYLE_FAMILIES = [
  {
    id: 'wave_field',
    label: 'Wave Field',
    desc: 'layered sine waves rolling across an angled field',
    params(rng: () => number) {
      return {
        fx: rand(rng, 0.8, 2.4),
        fy: rand(rng, 1.2, 3.2),
        ang: rand(rng, 0, Math.PI),
        sp: rand(rng, 0.6, 2.2),
        shape: randInt(rng, 0, 2),
        cyc: rand(rng, 0.15, 0.5),
        drift: rand(rng, -0.18, 0.18),
        mix: rand(rng, 0.3, 0.8),
      };
    },
  },
  {
    id: 'radial',
    label: 'Radial Pulse',
    desc: 'pulses radiating from a drifting centre point',
    params(rng: () => number) {
      return {
        ax: rand(rng, 0.04, 0.22),
        ay: rand(rng, 0.04, 0.22),
        sx: rand(rng, 0.3, 1.2),
        sy: rand(rng, 0.3, 1.2),
        ph1: rand(rng, 0, Math.PI * 2),
        ph2: rand(rng, 0, Math.PI * 2),
        freq: rand(rng, 1.0, 4.0),
        sp: rand(rng, 0.6, 2.4),
        twist: rand(rng, -1.6, 1.6),
        shape: randInt(rng, 0, 1),
        colorMode: randInt(rng, 0, 1),
        phaseScale: rand(rng, 0.05, 0.25),
        drift: rand(rng, -0.1, 0.1),
        contrast: rand(rng, 0.8, 1.8),
      };
    },
  },
  {
    id: 'vortex',
    label: 'Vortex',
    desc: 'rotating spiral arms twisting around the keyboard centre',
    params(rng: () => number) {
      return {
        arms: randInt(rng, 2, 8),
        twist: rand(rng, 0.25, 1.5),
        spin: rand(rng, 0.8, 3.2),
        sharp: rand(rng, 1.5, 3.4),
        phaseTurns: rand(rng, 0.2, 0.9),
        radialMod: rand(rng, 0, 1.6),
        modSpeed: rand(rng, 0.8, 2.5),
        drift: rand(rng, -0.15, 0.15),
        colorMode: randInt(rng, 0, 1),
        colorSpread: rand(rng, 0.5, 2.2),
      };
    },
  },
  {
    id: 'plasma',
    label: 'Plasma',
    desc: 'interfering sine plasma field with organic colour flow',
    params(rng: () => number) {
      return {
        fx1: rand(rng, 1.2, 3.6),
        fy1: rand(rng, 0.8, 2.8),
        fx2: rand(rng, 0.6, 2.2),
        fy2: rand(rng, 0.8, 3.2),
        sp1: rand(rng, 0.4, 1.6),
        sp2: rand(rng, 0.4, 1.6),
        phaseFreq: rand(rng, 0.07, 0.22),
        drift: rand(rng, 0.02, 0.12),
        contrast: rand(rng, 1.2, 2.8),
        sharp: rand(rng, 0.8, 1.6),
      };
    },
  },
  {
    id: 'kaleido',
    label: 'Kaleidoscope',
    desc: 'mirrored geometric petals spinning in folded symmetry',
    params(rng: () => number) {
      return {
        segments: randInt(rng, 3, 8),
        ringFreq: rand(rng, 0.8, 4.5),
        petals: rand(rng, 1, 4),
        spin: rand(rng, 0.3, 2.2),
        pulseSp: rand(rng, 0.5, 2.2),
        sharp: rand(rng, 1.4, 3.2),
        colorTurns: rand(rng, 0.3, 1.5),
        drift: rand(rng, -0.1, 0.1),
        warp: rand(rng, 0, 2.5),
      };
    },
  },
  {
    id: 'rain_streaks',
    label: 'Rain Streaks',
    desc: 'falling or sideways rain streaks with bright heads',
    params(rng: () => number) {
      return {
        dir: randInt(rng, 0, 3),
        layers: randInt(rng, 1, 3),
        density: rand(rng, 0.35, 1),
        speedMin: rand(rng, 0.7, 1.8),
        speedRange: rand(rng, 0.2, 1.8),
        tailLen: rand(rng, 1.8, 4.5),
        colorMode: randInt(rng, 0, 1),
        headMix: rand(rng, 0.3, 0.85),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'ripples',
    label: 'Ripple Field',
    desc: 'overlapping ripples expanding from random keys',
    params(rng: () => number) {
      return {
        count: randInt(rng, 2, 8),
        width: rand(rng, 0.7, 1.7),
        periodBase: rand(rng, 1.8, 4.2),
        activeFrac: rand(rng, 0.55, 0.9),
        colorMode: randInt(rng, 0, 1),
        ringSharp: rand(rng, 1, 2.4),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'fire_gen',
    label: 'Flame',
    desc: 'flickering flame heat map in the palette',
    params(rng: () => number) {
      return {
        dir: randInt(rng, 0, 3),
        fx: rand(rng, 1.5, 4.5),
        fy: rand(rng, 1.5, 4.5),
        sp: rand(rng, 0.8, 2.4),
        sp2: rand(rng, 1.2, 3.2),
        contrast: rand(rng, 0.8, 1.8),
        noiseAmp: rand(rng, 0.28, 0.58),
        spread: rand(rng, 0.8, 1.6),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'starfield',
    label: 'Starfield',
    desc: 'twinkling stars scattered over an optional tinted sky',
    params(rng: () => number) {
      return {
        density: rand(rng, 0.25, 0.8),
        rate: rand(rng, 0.5, 2.8),
        sharp: rand(rng, 3, 10),
        colorMode: randInt(rng, 0, 1),
        bg: rand(rng, 0, 0.07),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'comet',
    label: 'Comet Trails',
    desc: 'glowing comets bouncing across the keys with trails',
    params(rng: () => number) {
      return {
        count: randInt(rng, 1, 3),
        speed: rand(rng, 0.7, 2.2),
        trailPts: randInt(rng, 4, 9),
        trailStep: rand(rng, 0.025, 0.07),
        width: rand(rng, 1.2, 3.0),
        hotMix: rand(rng, 0.3, 0.8),
        colorMode: randInt(rng, 0, 1),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'blocks',
    label: 'Blocks & Bands',
    desc: 'geometric moving stripes, checkerboards and lattice blocks',
    params(rng: () => number) {
      return {
        pattern: randInt(rng, 0, 3),
        cell: rand(rng, 0.9, 2.8),
        speed: rand(rng, 0.4, 2.0),
        ang: rand(rng, 0, Math.PI),
        duty: rand(rng, 0.38, 0.66),
        invert: randInt(rng, 0, 1),
        colorMode: randInt(rng, 0, 1),
        drift: rand(rng, -0.12, 0.12),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'snakes',
    label: 'Snake Trails',
    desc: 'retro snake bodies racing along serpentine key paths',
    params(rng: () => number) {
      return {
        count: randInt(rng, 1, 3),
        body: randInt(rng, 8, 24),
        speed: rand(rng, 4, 12),
        pathMode: randInt(rng, 0, 3),
        colorMode: randInt(rng, 0, 1),
        drift: rand(rng, -0.1, 0.1),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'curtains',
    label: 'Curtains',
    desc: 'layered aurora curtains rippling across the keyboard',
    params(rng: () => number) {
      return {
        layers: randInt(rng, 2, 5),
        bandWidth: rand(rng, 2.5, 7),
        waveFreq: rand(rng, 1.5, 4.5),
        waveAmp: rand(rng, 0.06, 0.28),
        speed: rand(rng, 0.3, 1.4),
        shimmer: rand(rng, 8, 26),
        colorSpread: rand(rng, 0.3, 1.6),
        drift: rand(rng, -0.08, 0.08),
        vertical: randInt(rng, 0, 1),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'liquid',
    label: 'Liquid',
    desc: 'slow domain-warped liquid colour blending',
    params(rng: () => number) {
      return {
        f1: rand(rng, 1.0, 3.5),
        f2: rand(rng, 1.0, 3.5),
        f3: rand(rng, 1.0, 3.5),
        f4: rand(rng, 1.0, 3.5),
        s1: rand(rng, 0.15, 0.5),
        s2: rand(rng, 0.15, 0.5),
        s3: rand(rng, 0.15, 0.5),
        s4: rand(rng, 0.15, 0.5),
        ph1: rand(rng, 0, Math.PI * 2),
        ph2: rand(rng, 0, Math.PI * 2),
        warp: rand(rng, 0.5, 2.6),
        phaseTurns: rand(rng, 0.12, 0.48),
        drift: rand(rng, -0.06, 0.06),
        valContrast: rand(rng, 1.5, 3.2),
        contrast: rand(rng, 0.8, 1.6),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
  {
    id: 'orbs',
    label: 'Glow Orbs',
    desc: 'wandering soft glowing orbs blending additively',
    params(rng: () => number) {
      return {
        count: randInt(rng, 3, 6),
        ampX: rand(rng, 0.12, 0.4),
        ampY: rand(rng, 0.12, 0.4),
        sx: rand(rng, 0.2, 0.9),
        sy: rand(rng, 0.2, 0.9),
        glow: rand(rng, 1.2, 4.5),
        colorMode: randInt(rng, 0, 1),
        baseDim: rand(rng, 0, 0.12),
        salt: randInt(rng, 1, 9999),
      };
    },
  },
];

const STYLES = (() => {
  const list = [];
  let gi = 0;
  for (const fam of STYLE_FAMILIES) {
    for (let v = 0; v < STYLE_VARIANTS; v++) {
      const seed = (Math.imul(gi + 1, 2654435761) + 0x9e3779b9) >>> 0;
      const rng = makeRng(seed);
      const params = fam.params(rng);
      const adj = STYLE_ADJ[gi % STYLE_ADJ.length];
      const noun = STYLE_NOUN[Math.floor(gi / STYLE_ADJ.length) % STYLE_NOUN.length];
      list.push({
        id: `${fam.id}-${v}`,
        family: fam.id,
        familyLabel: fam.label,
        familyDesc: fam.desc,
        variant: v,
        name: `${adj} ${noun}`,
        seed,
        params,
      });
      gi++;
    }
  }
  return list;
})();

const TOP_PICK_IDS = new Set([
  'wave_field-0',
  'wave_field-7',
  'vortex-2',
  'vortex-11',
  'plasma-1',
  'plasma-9',
  'kaleido-3',
  'kaleido-14',
  'curtains-0',
  'curtains-6',
  'comet-2',
  'comet-8',
  'orbs-1',
  'orbs-10',
  'ripples-4',
  'ripples-12',
  'liquid-2',
  'liquid-9',
  'blocks-5',
  'fire_gen-3',
  'snakes-1',
  'snakes-7',
  'starfield-4',
  'radial-6',
]);
const POPULAR_FAMILIES = new Set([
  'wave_field',
  'vortex',
  'plasma',
  'ripples',
  'fire_gen',
  'curtains',
  'orbs',
  'liquid',
  'comet',
]);
const UNIQUE_FAMILIES = new Set([
  'kaleido',
  'blocks',
  'snakes',
  'liquid',
  'comet',
  'fire_gen',
  'rain_streaks',
  'starfield',
]);
function styleTags(s: GeneratedStyle) {
  return {
    top: TOP_PICK_IDS.has(s.id),
    popular: POPULAR_FAMILIES.has(s.family) && s.variant % 2 === 0,
    unique: UNIQUE_FAMILIES.has(s.family) && s.variant % 2 === 1,
  };
}
// Curated host-rendered animations, now living inside the unified Style library.
export const CURATED_ANIMS = [
  {
    mode: 'rainbowWave',
    name: 'Rainbow wave',
    desc: ANIM_INFO.rainbowWave,
    top: true,
    popular: true,
  },
  { mode: 'wave', name: 'Color wave', desc: ANIM_INFO.wave, popular: true },
  { mode: 'chevron', name: 'Alternating chevron', desc: ANIM_INFO.chevron, popular: true },
  { mode: 'gradient', name: 'Static gradient', desc: ANIM_INFO.gradient },
  { mode: 'colorShift', name: 'Color shift', desc: ANIM_INFO.colorShift, popular: true },
  { mode: 'plasma', name: 'Plasma', desc: ANIM_INFO.plasma, top: true, popular: true },
  { mode: 'watercolor', name: 'Watercolor', desc: ANIM_INFO.watercolor, popular: true },
  { mode: 'aurora', name: 'Aurora curtains', desc: ANIM_INFO.aurora, top: true, popular: true },
  { mode: 'breathe', name: 'Breathing', desc: ANIM_INFO.breathe, top: true, popular: true },
  { mode: 'fire', name: 'Fire', desc: ANIM_INFO.fire, top: true, popular: true },
  {
    mode: 'matrixRain',
    name: 'Digital rain',
    desc: ANIM_INFO.matrixRain,
    top: true,
    popular: true,
  },
  { mode: 'rain', name: 'Raindrops falling', desc: ANIM_INFO.rain, popular: true },
  {
    mode: 'rippleAuto',
    name: 'Raindrop ripples',
    desc: ANIM_INFO.rippleAuto,
    top: true,
    popular: true,
  },
  {
    mode: 'starTwinkle',
    name: 'Star twinkle',
    desc: ANIM_INFO.starTwinkle,
    top: true,
    popular: true,
  },
  { mode: 'fireworks', name: 'Fireworks', desc: ANIM_INFO.fireworks, top: true, popular: true },
  {
    mode: 'scanner',
    name: 'Knight Rider scanner',
    desc: ANIM_INFO.scanner,
    top: true,
    popular: true,
  },
  { mode: 'visor', name: 'Visor scan bar', desc: ANIM_INFO.visor },
  { mode: 'colorPulse', name: 'Concentric pulse', desc: ANIM_INFO.colorPulse, popular: true },
  {
    mode: 'windmill',
    name: 'Rotating windmill',
    desc: ANIM_INFO.windmill,
    top: true,
    popular: true,
  },
  { mode: 'spiral', name: 'Spiral / vortex', desc: ANIM_INFO.spiral, popular: true },
  { mode: 'snake', name: 'Retro snake', desc: ANIM_INFO.snake, popular: true },
  { mode: 'heartbeat', name: 'Heartbeat', desc: ANIM_INFO.heartbeat, top: true, popular: true },
];

// Reactive typing styles: each press spawns an effect on the pressed key that
// fades completely back to the idle per-key base when it finishes.
export const REACTIVE_STYLES = [
  {
    id: 'crucifix',
    name: 'Crucifix',
    kernel: 'cross',
    params: {},
    desc: 'Cross through the pressed key row and column.',
    top: true,
    popular: true,
  },
  {
    id: 'crucifix-wide',
    name: 'Wide Crucifix',
    kernel: 'cross',
    params: { cellDelay: 0.06, rise: 0.09, fallPow: 1.35, centerBoost: 1.35 },
    desc: 'Slower, broader cross with a brighter core.',
    popular: true,
  },
  {
    id: 'crucifix-echo',
    name: 'Echo Cross',
    kernel: 'cross',
    params: { echo: true },
    desc: 'Cross that fires a second fading echo.',
    top: true,
    popular: true,
  },
  {
    id: 'cross-ripple',
    name: 'Cross + Ripple',
    kernel: 'crossRipple',
    params: {},
    desc: 'Cross combined with an expanding ring.',
    top: true,
    popular: true,
  },
  {
    id: 'ripple',
    name: 'Ripple',
    kernel: 'ripple',
    params: { rings: 1 },
    desc: 'Single ring expanding outward from the key.',
    top: true,
    popular: true,
  },
  {
    id: 'double-ripple',
    name: 'Double Ripple',
    kernel: 'ripple',
    params: { rings: 2 },
    desc: 'Two staggered rings chasing outward.',
    popular: true,
  },
  {
    id: 'diamond-wave',
    name: 'Diamond Wave',
    kernel: 'diamond',
    params: {},
    desc: 'Diamond-shaped ripple across the matrix.',
    popular: true,
  },
  {
    id: 'single-key',
    name: 'Single Key',
    kernel: 'single',
    params: {},
    desc: 'Only the pressed key glows and fades.',
    popular: true,
  },
  {
    id: 'key-flash',
    name: 'Key Flash',
    kernel: 'flash',
    params: {},
    desc: 'Quick flash on the key and its nearest neighbours.',
  },
  {
    id: 'firework',
    name: 'Firework',
    kernel: 'firework',
    params: {},
    desc: 'Radial burst of twinkling sparks.',
    top: true,
    popular: true,
  },
  {
    id: 'starburst',
    name: 'Starburst',
    kernel: 'starburst',
    params: {},
    desc: 'Fast expanding star with sharp sparkle.',
    popular: true,
  },
  {
    id: 'beam',
    name: 'Beam',
    kernel: 'beam',
    params: {},
    desc: 'Light races along the pressed key row.',
  },
  {
    id: 'pillar',
    name: 'Pillar',
    kernel: 'pillar',
    params: {},
    desc: 'Light sweeps up and down the pressed key column.',
  },
  {
    id: 'x-cross',
    name: 'X-Cross',
    kernel: 'xcross',
    params: {},
    desc: 'Diagonal cross spreading from the key.',
    top: true,
  },
  {
    id: 'asterisk',
    name: 'Asterisk',
    kernel: 'asterisk',
    params: {},
    desc: 'Row, column and both diagonals at once.',
    top: true,
    popular: true,
  },
  {
    id: 'web',
    name: 'Web',
    kernel: 'web',
    params: {},
    desc: 'Cross, diagonals and ring weaving together.',
    popular: true,
  },
  {
    id: 'cascade',
    name: 'Cascade',
    kernel: 'cascade',
    params: {},
    desc: 'Light falls down the column below the key.',
  },
  {
    id: 'echo-rings',
    name: 'Echo Rings',
    kernel: 'echo',
    params: {},
    desc: 'Square rings pulsing outward repeatedly.',
    popular: true,
  },
  {
    id: 'soft-bloom',
    name: 'Soft Bloom',
    kernel: 'bloom',
    params: {},
    desc: 'Soft radial glow blooming and disappearing.',
    unique: true,
  },
  {
    id: 'shockwave',
    name: 'Shockwave',
    kernel: 'shockwave',
    params: {},
    desc: 'Fast, wide ring sweeping across the board.',
    unique: true,
  },
  {
    id: 'pulse-hit',
    name: 'Pulse Hit',
    kernel: 'pulse',
    params: {},
    desc: 'Bright center hit with a short ring.',
    popular: true,
  },
  {
    id: 'spark-rain',
    name: 'Spark Rain',
    kernel: 'sparkRain',
    params: {},
    desc: 'Random sparks scatter around the pressed key.',
    unique: true,
  },
  {
    id: 'nebula',
    name: 'Nebula',
    kernel: 'nebula',
    params: {},
    desc: 'Swirling soft cloud that fades away.',
    unique: true,
  },
  {
    id: 'comet',
    name: 'Comet',
    kernel: 'comet',
    params: {},
    desc: 'Comet streak racing along the row with a tail.',
  },
];

export const LIBRARY: StyleEntry[] = [];
for (const a of CURATED_ANIMS) {
  LIBRARY.push({
    id: 'anim:' + a.mode,
    kind: 'anim',
    mode: a.mode,
    name: a.name,
    desc: a.desc,
    family: 'curated',
    familyLabel: 'Curated animations',
    familyDesc: 'hand-picked host-rendered animations',
    tags: { top: !!a.top, popular: !!a.popular, unique: false },
    hasDirection: DIRECTION_MODES.has(a.mode),
  });
}
for (const r of REACTIVE_STYLES) {
  LIBRARY.push({
    id: 'reactive:' + r.id,
    kind: 'reactive',
    reactive: r,
    name: r.name,
    desc: r.desc,
    family: 'reactive',
    familyLabel: 'Reactive typing',
    familyDesc: 'press-triggered effects that fade back to your per-key base',
    tags: { top: !!r.top, popular: !!r.popular, unique: !!r.unique },
    hasDirection: false,
  });
}
for (const s of STYLES) {
  const tags = styleTags(s);
  LIBRARY.push({
    id: s.id,
    kind: 'generated',
    style: s,
    name: s.name,
    desc: `${s.familyLabel}: ${s.familyDesc} — variant ${s.variant + 1}/${STYLE_VARIANTS}.`,
    family: s.family,
    familyLabel: s.familyLabel,
    familyDesc: s.familyDesc,
    tags,
    hasDirection: false,
  });
}
export const LIBRARY_BY_ID = new Map(LIBRARY.map((e) => [e.id, e]));
export const LIBRARY_COUNTS = (() => {
  let top = 0,
    popular = 0,
    unique = 0;
  for (const e of LIBRARY) {
    if (e.tags.top) top++;
    if (e.tags.popular) popular++;
    if (e.tags.unique) unique++;
  }
  return { top, popular, unique, total: LIBRARY.length };
})();

// ---------------------------------------------------------------- per-style default palettes

const THEME_PALETTES = [
  ['#ff3b30', '#ff9f0a', '#ffd60a'],
  ['#22d3ee', '#38bdf8', '#818cf8', '#e0f2fe'],
  ['#ff2d95', '#8e5cf7', '#32ade6', '#22d3ee'],
  ['#ff6b6b', '#ff9f43', '#ffd166', '#c44dff'],
  ['#16a34a', '#4ade80', '#a3e635', '#fde047'],
  ['#0ea5e9', '#14b8a6', '#67e8f9', '#a5f3fc'],
  ['#7c3aed', '#c084fc', '#f0abfc', '#fbcfe8'],
  ['#7f1d1d', '#dc2626', '#f97316', '#facc15'],
  ['#34d399', '#6ee7b7', '#a7f3d0', '#f0fdf4'],
  ['#f472b6', '#fb7185', '#fda4af', '#fef08a'],
  ['#00f5d4', '#00bbf9', '#9b5de5', '#fee440'],
  ['#ff2200', '#ff7b00', '#ffc300', '#fff3b0'],
  ['#1d4ed8', '#0891b2', '#22d3ee', '#a5f3fc'],
  ['#581c87', '#be185d', '#f43f5e', '#fb923c', '#fde047'],
  ['#84cc16', '#bef264', '#fef08a', '#22d3ee'],
  ['#9f1239', '#e11d48', '#fb7185', '#ffd6e0'],
  ['#10b981', '#22d3ee', '#6366f1', '#c084fc'],
  ['#b45309', '#f59e0b', '#fcd34d', '#fffbeb'],
  ['#0f766e', '#0891b2', '#7dd3fc', '#ffffff'],
  ['#6d28d9', '#db2777', '#fb7185', '#fdba74'],
  ['#65a30d', '#a3e635', '#22d3ee', '#f0abfc'],
  ['#ffffff'],
  ['#ffb000'],
  ['#22d3ee'],
  ['#f97316', '#fb923c', '#fde047', '#fffbeb'],
  ['#1e293b', '#3b82f6', '#93c5fd', '#e2e8f0'],
  ['#fb7185', '#fdba74', '#fde68a', '#fff1f2'],
  ['#4c1d95', '#7c3aed', '#ec4899', '#f9a8d4'],
  ['#4d7c0f', '#84cc16', '#d9f99d', '#fefce8'],
  ['#3f3f46', '#71717a', '#f97316', '#fdba74'],
];
const FAMILY_THEMES: Record<string, number[]> = {
  wave_field: [1, 5, 0, 26],
  radial: [2, 4, 11, 13],
  vortex: [2, 7, 20, 28],
  plasma: [3, 7, 11, 16],
  kaleido: [10, 14, 21, 27],
  rain_streaks: [4, 12, 25, 22],
  ripples: [5, 8, 15, 26],
  fire_gen: [0, 7, 12, 24],
  starfield: [25, 6, 17, 18],
  comet: [4, 10, 0, 25],
  blocks: [13, 29, 15, 16],
  snakes: [19, 14, 20, 21],
  curtains: [16, 9, 17, 27],
  liquid: [15, 20, 27, 28],
  orbs: [18, 27, 28, 29],
};
const CURATED_PALETTES: Record<string, string[]> = {
  rainbowWave: ['#ff2d95', '#8e5cf7', '#32ade6', '#ffd60a'],
  wave: ['#22d3ee', '#3b82f6', '#8b5cf6'],
  chevron: ['#ff9f0a', '#ff2d95'],
  gradient: ['#0ea5e9', '#14b8a6', '#a3e635', '#fde047'],
  colorShift: ['#8b5cf6', '#ec4899', '#f59e0b'],
  plasma: ['#8b5cf6', '#ec4899', '#22d3ee', '#facc15'],
  watercolor: ['#f0abfc', '#93c5fd', '#6ee7b7'],
  aurora: ['#10b981', '#22d3ee', '#6366f1', '#c084fc'],
  breathe: ['#ff7043', '#ffd166'],
  fire: ['#7f1d1d', '#dc2626', '#f97316', '#facc15'],
  matrixRain: ['#16a34a', '#a3e635'],
  rain: ['#38bdf8', '#818cf8'],
  rippleAuto: ['#22d3ee', '#818cf8', '#f472b6'],
  starTwinkle: ['#e2e8f0', '#93c5fd', '#fde68a'],
  fireworks: ['#fb7185', '#fbbf24', '#34d399', '#60a5fa'],
  scanner: ['#ff3b30', '#fff3b0'],
  visor: ['#22d3ee', '#0ea5e9', '#e0f2fe'],
  colorPulse: ['#a855f7', '#ec4899', '#fb923c'],
  windmill: ['#ff2d95', '#8e5cf7', '#32ade6', '#22d3ee'],
  spiral: ['#4ade80', '#22d3ee', '#8b5cf6', '#f472b6'],
  snake: ['#a3e635', '#22d3ee', '#f0abfc'],
  heartbeat: ['#ff3b5c', '#ff8fa3'],
};
const REACTIVE_PALETTES: Record<string, string[]> = {
  crucifix: ['#ffffff'],
  'crucifix-wide': ['#ffd166', '#ff9f1c'],
  'crucifix-echo': ['#22d3ee', '#818cf8', '#e0f2fe'],
  'cross-ripple': ['#ff2d95', '#ffd60a'],
  ripple: ['#22d3ee'],
  'double-ripple': ['#22d3ee', '#8b5cf6'],
  'diamond-wave': ['#f472b6', '#c084fc', '#93c5fd'],
  'single-key': ['#ffd60a'],
  'key-flash': ['#fff7cc', '#ffb703'],
  firework: ['#ff5e78', '#ffd166', '#22d3ee', '#a855f7'],
  starburst: ['#fef08a', '#fda4af', '#c4b5fd'],
  beam: ['#67e8f9', '#0ea5e9'],
  pillar: ['#4ade80', '#22d3ee'],
  'x-cross': ['#f43f5e', '#fb923c', '#fde047'],
  asterisk: ['#ffffff', '#22d3ee', '#8b5cf6', '#ff2d95'],
  web: ['#34d399', '#22d3ee', '#818cf8'],
  cascade: ['#38bdf8', '#2563eb', '#a5f3fc'],
  'echo-rings': ['#fb7185', '#f472b6', '#c084fc'],
  'soft-bloom': ['#f9a8d4', '#fbcfe8', '#fff1f2'],
  shockwave: ['#facc15', '#fb923c', '#f43f5e'],
  'pulse-hit': ['#a3e635', '#fef08a'],
  'spark-rain': ['#fde047', '#fb923c', '#f472b6', '#60a5fa'],
  nebula: ['#6366f1', '#a855f7', '#ec4899', '#22d3ee'],
  comet: ['#e0f2fe', '#7dd3fc', '#3b82f6'],
};

function rgbToHsl(rgb: number[]) {
  const r = rgb[0] / 255,
    g = rgb[1] / 255,
    b = rgb[2] / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  let h = 0,
    s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h * 360, s * 100, l * 100];
}
function hslToRgb(h: number, s: number, l: number) {
  h = (((h % 360) + 360) % 360) / 360;
  s = clamp(s, 0, 100) / 100;
  l = clamp(l, 0, 100) / 100;
  if (s === 0) {
    const v = clamp255(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [
    clamp255(hue2rgb(h + 1 / 3) * 255),
    clamp255(hue2rgb(h) * 255),
    clamp255(hue2rgb(h - 1 / 3) * 255),
  ];
}
function rotateRgbHue(rgb: number[], deg: number) {
  const [h, s, l] = rgbToHsl(rgb);
  return hslToRgb(h + deg, s, l);
}
export function padPaletteToSix(colors: number[][], count: number) {
  const out = colors.slice(0, count).map((c) => c.slice());
  let i = 0;
  while (out.length < 6) {
    const base = colors[i % colors.length];
    const deg = 35 * (i + 1);
    const [, s, l] = rgbToHsl(base);
    const nl = clamp(l + (i % 2 === 0 ? 8 : -8), 12, 92);
    const [h] = rgbToHsl(base);
    out.push(hslToRgb(h + deg, s, nl));
    i++;
  }
  return out;
}
function paletteSignature(count: number, colors: number[][]) {
  return (
    count +
    ':' +
    colors
      .slice(0, count)
      .map((c) => c.join(','))
      .join('|')
  );
}

const FAMILY_DEFAULTS: Record<string, number[]> = {
  wave_field: [1.0, 30],
  radial: [0.9, 38],
  vortex: [1.1, 36],
  plasma: [0.9, 32],
  kaleido: [1.0, 42],
  rain_streaks: [1.1, 40],
  ripples: [0.9, 38],
  fire_gen: [1.1, 45],
  starfield: [1.0, 34],
  comet: [1.2, 42],
  blocks: [1.0, 45],
  snakes: [1.1, 40],
  curtains: [0.9, 30],
  liquid: [0.8, 26],
  orbs: [0.9, 36],
};
const CURATED_DEFAULTS: Record<string, number[]> = {
  rainbowWave: [1.0, 30],
  wave: [1.0, 32],
  chevron: [1.0, 38],
  gradient: [1.0, 28],
  colorShift: [1.0, 28],
  plasma: [0.9, 32],
  watercolor: [0.8, 26],
  aurora: [1.0, 34],
  breathe: [1.0, 28],
  fire: [1.0, 40],
  matrixRain: [1.0, 40],
  rain: [1.0, 38],
  rippleAuto: [1.0, 36],
  starTwinkle: [1.0, 34],
  fireworks: [1.0, 36],
  scanner: [1.0, 36],
  visor: [1.0, 40],
  colorPulse: [1.0, 36],
  windmill: [1.0, 36],
  spiral: [1.0, 36],
  snake: [1.0, 38],
  heartbeat: [1.2, 34],
};
const REACTIVE_DEFAULTS: Record<string, number[]> = {
  crucifix: [0.65, 35, 1.0],
  'crucifix-wide': [0.8, 32, 1.05],
  'crucifix-echo': [0.85, 32, 0.95],
  'cross-ripple': [0.75, 35, 1.0],
  ripple: [0.65, 36, 1.0],
  'double-ripple': [0.8, 36, 0.95],
  'diamond-wave': [0.7, 38, 1.0],
  'single-key': [0.5, 30, 1.15],
  'key-flash': [0.4, 28, 1.2],
  firework: [0.8, 38, 1.0],
  starburst: [0.7, 40, 1.0],
  beam: [0.6, 36, 1.0],
  pillar: [0.6, 36, 1.0],
  'x-cross': [0.65, 36, 1.0],
  asterisk: [0.7, 38, 1.0],
  web: [0.8, 36, 1.0],
  cascade: [0.75, 36, 1.0],
  'echo-rings': [0.8, 38, 1.0],
  'soft-bloom': [0.9, 22, 1.0],
  shockwave: [0.65, 40, 1.1],
  'pulse-hit': [0.55, 36, 1.1],
  'spark-rain': [0.85, 38, 1.0],
  nebula: [0.95, 24, 1.0],
  comet: [0.65, 36, 1.0],
};

function assignDefaultPalettes() {
  const seen = new Set();
  const familyOrder = STYLE_FAMILIES.map((f) => f.id);
  for (const entry of LIBRARY) {
    let baseColors: number[][] = [];
    let count = 3;
    if (entry.kind === 'anim') {
      const hexes = CURATED_PALETTES[entry.mode] || ['#ffffff'];
      baseColors = hexes.map(hexToRgb);
      count = baseColors.length;
    } else if (entry.kind === 'reactive') {
      const hexes = REACTIVE_PALETTES[entry.reactive.id] || ['#ffffff'];
      baseColors = hexes.map(hexToRgb);
      count = baseColors.length;
    } else {
      const themeIds = FAMILY_THEMES[entry.family] || [0];
      const fidx = Math.max(0, familyOrder.indexOf(entry.family));
      const v = entry.style.variant;
      const theme = THEME_PALETTES[themeIds[v % themeIds.length] % THEME_PALETTES.length];
      const deg = (v * 17 + fidx * 23) % 360;
      baseColors = theme.map((h) => rotateRgbHue(hexToRgb(h), deg));
      count = baseColors.length;
      if (v % 2 === 1 && count > 3) count -= 1;
    }
    const varyColor = (c: number[], extra: number, idx: number) => {
      const [h, sat, l] = rgbToHsl(c);
      if (sat < 8) {
        const nl = clamp(l - 2 - ((extra + idx * 7) % 55), 8, 96);
        return hslToRgb(h, sat, nl);
      }
      return hslToRgb(h + extra, sat, l);
    };
    let colors = baseColors.slice(0, count).map((c) => c.slice());
    let extra = 0;
    let sig = paletteSignature(count, colors);
    let guard = 0;
    while (seen.has(sig) && guard < 720) {
      extra += 13;
      guard++;
      colors = baseColors.slice(0, count).map((c, i) => varyColor(c, extra, i));
      sig = paletteSignature(count, colors);
    }
    seen.add(sig);
    entry.defaultPalette = { count, colors: padPaletteToSix(colors, count) };
    entry.defaultBrightness = 100;
    if (entry.kind === 'anim') {
      const cd = CURATED_DEFAULTS[entry.mode] || [1.0, 32];
      entry.defaultSpeed = cd[0];
      entry.defaultSharpness = cd[1];
    } else if (entry.kind === 'reactive') {
      const rd = REACTIVE_DEFAULTS[entry.reactive.id] || [0.65, 35, 1.0];
      entry.defaultDuration = rd[0];
      entry.defaultSharpness = rd[1];
      entry.defaultIntensity = rd[2];
      entry.defaultSpeed = 1.0;
    } else {
      const fd = FAMILY_DEFAULTS[entry.family] || [1.0, 34];
      const v = entry.style.variant;
      entry.defaultSpeed = Number(clamp(fd[0] + ((v % 5) - 2) * 0.08, 0.4, 2.0).toFixed(1));
      entry.defaultSharpness = clamp(fd[1] + ((v % 3) - 1) * 3, 15, 60);
    }
  }
}

assignDefaultPalettes();
