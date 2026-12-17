"""Frame renderer for the MAD68 background daemon.

Mirrors the JavaScript lighting engine (curated animations, generated styles
and reactive typing styles). Pure Python, no third-party dependencies.
"""
from __future__ import annotations

import base64
import math
import re

ROWS = 5
COLS = 15
TOTAL_SLOTS = ROWS * COLS

LAYOUT_ROWS = [
    [[0, 1, 'Esc'], [1, 1, '1'], [2, 1, '2'], [3, 1, '3'], [4, 1, '4'], [5, 1, '5'],
     [6, 1, '6'], [7, 1, '7'], [8, 1, '8'], [9, 1, '9'], [10, 1, '0'], [11, 1, '-'],
     [12, 1, '='], [13, 2, 'Bksp'], [14, 1, 'Del']],
    [[0, 1.5, 'Tab'], [1, 1, 'Q'], [2, 1, 'W'], [3, 1, 'E'], [4, 1, 'R'], [5, 1, 'T'],
     [6, 1, 'Y'], [7, 1, 'U'], [8, 1, 'I'], [9, 1, 'O'], [10, 1, 'P'], [11, 1, '['],
     [12, 1, ']'], [13, 1.5, '\\'], [14, 1, 'PgUp']],
    [[0, 1.75, 'Caps'], [1, 1, 'A'], [2, 1, 'S'], [3, 1, 'D'], [4, 1, 'F'], [5, 1, 'G'],
     [6, 1, 'H'], [7, 1, 'J'], [8, 1, 'K'], [9, 1, 'L'], [10, 1, ';'], [11, 1, "'"],
     [13, 2.25, 'Enter'], [14, 1, 'PgDn']],
    [[0, 2.25, 'Shift'], [2, 1, 'Z'], [3, 1, 'X'], [4, 1, 'C'], [5, 1, 'V'], [6, 1, 'B'],
     [7, 1, 'N'], [8, 1, 'M'], [9, 1, ','], [10, 1, '.'], [11, 1, '/'], [12, 1.75, 'Shift'],
     [13, 1, '↑'], [14, 1, 'End']],
    [[0, 1.25, 'Ctrl'], [1, 1.25, 'Win'], [2, 1.25, 'Alt'], [6, 6.25, 'Space'],
     [9, 1, 'Alt'], [10, 1, 'Fn'], [11, 1, 'Ctrl'], [12, 1, '←'], [13, 1, '↓'],
     [14, 1, '→']],
]

KEYS = []
for r, row in enumerate(LAYOUT_ROWS):
    cum = 0.0
    for c, w, label in row:
        x0 = cum / 16.0
        x1 = (cum + w) / 16.0
        y0 = r / 5.0
        y1 = (r + 1) / 5.0
        KEYS.append({
            'r': r, 'c': c, 'w': w, 'label': label,
            'x0': x0, 'x1': x1, 'y0': y0, 'y1': y1,
            'cx': (x0 + x1) / 2.0, 'cy': (y0 + y1) / 2.0,
            'slot': r * COLS + c,
        })
        cum += w

KEYS_BY_SLOT = {k['slot']: k for k in KEYS}


def validate_reaction(layer):
    if not isinstance(layer, dict) or set(layer) - {"triggers"} != {"kernel", "colour", "duration", "intensity", "base"}:
        raise ValueError("Invalid typing layer")
    if "triggers" in layer:
        slots = layer["triggers"]
        if (not isinstance(slots, list) or not 1 <= len(slots) <= len(KEYS)
                or any(type(s) is not int or s not in KEYS_BY_SLOT for s in slots)
                or len(set(slots)) != len(slots)):
            raise ValueError("Invalid typing triggers")
    if layer["kernel"] not in ("ripple", "single", "cross", "diamond", "beam", "pillar", "flash", "firework"):
        raise ValueError("Invalid typing effect")
    if not isinstance(layer["colour"], str) or not re.fullmatch(r"#[a-fA-F0-9]{6}", layer["colour"]):
        raise ValueError("Invalid typing colour")
    for key, low, high in (("duration", 150, 1500), ("intensity", 5, 150), ("base", 0, 100)):
        if type(layer[key]) is not int or not low <= layer[key] <= high:
            raise ValueError("Invalid typing " + key)
    if layer["duration"] % 50:
        raise ValueError("Invalid typing duration")


def decode_tracks(value):
    if not isinstance(value, dict) or not 1 <= len(value) <= len(KEYS):
        raise ValueError("Invalid key tracks")
    tracks = {}
    remaining = 96
    for key, track in value.items():
        if (not isinstance(key, str) or key not in {str(slot) for slot in KEYS_BY_SLOT}
                or not isinstance(track, dict) or set(track) != {"blend", "durations", "frames"}
                or type(track["blend"]) is not bool):
            raise ValueError("Invalid trigger")
        times, data = track["durations"], track["frames"]
        if (not isinstance(times, list) or not 1 <= len(times) <= remaining
                or any(type(d) is not int or not 50 <= d <= 1000 or d % 10 for d in times)
                or not isinstance(data, str) or len(data) != 300 * len(times)
                or not re.fullmatch(r"[a-zA-Z0-9+/]+", data)):
            raise ValueError("Invalid track frames")
        remaining -= len(times)
        raw = base64.b64decode(data, validate=True)
        if any(byte and (i // 3) % TOTAL_SLOTS not in KEYS_BY_SLOT for i, byte in enumerate(raw)):
            raise ValueError("Invalid track slot")
        tracks[int(key)] = (times, track["blend"], [raw[i:i+225] for i in range(0, len(raw), 225)])
    return tracks


def decode_loop(cfg):
    """Validate a flattened Animator snapshot before accepting it for playback."""
    if "reaction" in cfg:
        validate_reaction(cfg["reaction"])
    if "tracks" in cfg:
        decode_tracks(cfg["tracks"])
    frames, ms = cfg.get("frames"), cfg.get("ms")
    if not isinstance(frames, list) or not 1 <= len(frames) <= 96:
        raise ValueError("Expected 1 to 96 frames")
    if type(ms) is not int or not 50 <= ms <= 1000 or ms % 10 or type(cfg.get("blend")) is not bool:
        raise ValueError("Invalid loop timing")
    if "durations" in cfg:
        durations = cfg["durations"]
        if (not isinstance(durations, list) or len(durations) != len(frames)
                or any(type(d) is not int or not 50 <= d <= 1000 or d % 10 for d in durations)):
            raise ValueError("Invalid frame durations")
    if not isinstance(cfg.get("name"), str) or not 1 <= len(cfg["name"]) <= 40:
        raise ValueError("Invalid animation name")
    for field, low, high in (("fps", 5, 90), ("brightness", 0, 100)):
        number = cfg.get(field)
        if type(number) not in (int, float) or not low <= number <= high:
            raise ValueError("Invalid " + field)
    decoded = []
    for encoded in frames:
        if not isinstance(encoded, str) or len(encoded) != 300:
            raise ValueError("Invalid encoded frame")
        frame = base64.b64decode(encoded, validate=True)
        if len(frame) != TOTAL_SLOTS * 3:
            raise ValueError("Invalid RGB frame size")
        if any(any(frame[i*3:i*3+3]) for i in range(TOTAL_SLOTS) if i not in KEYS_BY_SLOT):
            raise ValueError("Unexpected colour outside the key layout")
        decoded.append(frame)
    return decoded


def render_loop(t, frames, ms, blend, durations=None, once=False):
    if durations:
        offset = t * 1000 % sum(durations)
        index = 0
        while index < len(frames) - 1 and offset >= durations[index]:
            offset -= durations[index]
            index += 1
        mix = offset / durations[index]
    else:
        position = (t * 1000 / ms) % len(frames)
        index = int(position)
        mix = position - index
    current = frames[index]
    if not blend or (once and index == len(frames) - 1):
        return current
    other = frames[(index + 1) % len(frames)]
    return [int(a + (b - a) * mix + 0.5) for a, b in zip(current, other)]


def render_reaction(t, pulses, frame, layer):
    if "triggers" in layer:
        pulses[:] = [p for p in pulses if p["slot"] in layer["triggers"]]
    base = [int(value * layer["base"] / 100 + 0.5) for value in frame]
    colour = list(bytes.fromhex(layer["colour"][1:]))
    return render_reactive(t, pulses, base, layer["kernel"], {}, layer["duration"] / 1000,
                           layer["intensity"] / 100, [colour])


def render_performance(t, pulses, frame, layer, tracks):
    hits, clips, seen = [], [], set()
    for i in range(len(pulses) - 1, -1, -1):
        pulse = pulses[i]
        age, slot = t - pulse["start"], pulse["slot"]
        if slot in tracks:
            times, blend, frames = tracks[slot]
            if slot in seen or age * 1000 >= sum(times):
                del pulses[i]
            elif age >= 0:
                clips.append(render_loop(age, frames, times[0], blend, times, once=True))
            seen.add(slot)
        elif not layer or age > layer["duration"] / 1000 * 2.25 + .25:
            del pulses[i]
        else:
            hits.append(pulse)
    out = list(render_reaction(t, hits, frame, layer) if layer else frame)
    lit = set()
    for clip in clips:
        for i in range(0, len(clip), 3):
            if any(clip[i:i+3]):
                for j in range(i, i + 3):
                    out[j] = max(out[j], clip[j]) if i in lit else clip[j]
                lit.add(i)
    return out


def _snake_maps():
    def to_map(lst):
        m = [0] * TOTAL_SLOTS
        for i, k in enumerate(lst):
            m[k['slot']] = i
        return m
    rows = []
    for r in range(ROWS):
        rk = sorted([k for k in KEYS if k['r'] == r], key=lambda k: k['c'])
        if r % 2 == 1:
            rk.reverse()
        rows.extend(rk)
    cols = []
    for c in range(COLS):
        ck = sorted([k for k in KEYS if k['c'] == c], key=lambda k: k['r'])
        if c % 2 == 1:
            ck.reverse()
        cols.extend(ck)
    radial = sorted(KEYS, key=lambda k: math.hypot((k['cx'] - .5) * 16, (k['cy'] - .5) * 5))
    return [to_map(rows), to_map(cols), to_map(radial), to_map(list(reversed(rows)))]

SNAKE_PATHS = _snake_maps()
SNAKE_LEN = len(KEYS)


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def clamp255(v):
    return max(0, min(255, int(round(v))))


def hash01(n):
    x = math.sin(n * 127.1 + 311.7) * 43758.5453
    return x - math.floor(x)


def hsv_to_rgb(h, s, v):
    h = h % 360.0
    c = v * s
    x = c * (1 - abs(((h / 60.0) % 2) - 1))
    m = v - c
    if h < 60: r, g, b = c, x, 0
    elif h < 120: r, g, b = x, c, 0
    elif h < 180: r, g, b = 0, c, x
    elif h < 240: r, g, b = 0, x, c
    elif h < 300: r, g, b = x, 0, c
    else: r, g, b = c, 0, x
    return [clamp255((r + m) * 255), clamp255((g + m) * 255), clamp255((b + m) * 255)]


def mix_rgb(a, b, t):
    return [
        clamp255(a[0] + (b[0] - a[0]) * t),
        clamp255(a[1] + (b[1] - a[1]) * t),
        clamp255(a[2] + (b[2] - a[2]) * t),
    ]


def scale_rgb(rgb, f):
    return [clamp255(rgb[0] * f), clamp255(rgb[1] * f), clamp255(rgb[2] * f)]


def palette_pick(pal, idx):
    n = len(pal)
    return pal[int(idx) % n]


def palette_gradient(pal, pos):
    n = len(pal)
    if n == 1:
        return pal[0]
    x = clamp(pos, 0, 1) * (n - 1)
    i = min(n - 2, int(math.floor(x)))
    return mix_rgb(pal[i], pal[i + 1], x - i)


def palette_cyclic(pal, pos):
    n = len(pal)
    if n == 1:
        return pal[0]
    p = pos % 1.0
    x = p * n
    i = int(math.floor(x)) % n
    return mix_rgb(pal[i], pal[(i + 1) % n], x - math.floor(x))


def write_rgb(buf, key, rgb, scale=1.0):
    off = key['slot'] * 3
    buf[off] = clamp255(rgb[0] * scale)
    buf[off + 1] = clamp255(rgb[1] * scale)
    buf[off + 2] = clamp255(rgb[2] * scale)


# ---------------------------------------------------------------- curated animations

def _dir_sign(direction):
    return -1 if direction in ('rl', 'bt') else 1


def _axis_coord(k, direction):
    if direction == 'rl': return 1 - k['cx']
    if direction == 'tb': return k['cy']
    if direction == 'bt': return 1 - k['cy']
    return k['cx']


def _perp_coord(k, direction):
    if direction in ('tb', 'bt'): return abs(k['cx'] - 0.5)
    return abs(k['cy'] - 0.5)


def render_anim(t_raw, mode, speed, direction, pal):
    buf = [0] * (TOTAL_SLOTS * 3)
    t = t_raw * speed
    if mode == 'rainbowWave':
        for k in KEYS:
            wave = 0.5 + 0.5 * math.sin((k['cx'] * 4.5 - k['cy'] * 2.2 - t * 0.9) * math.pi * 2)
            hue = (k['cx'] * 300 + k['cy'] * 40 + t * 45) % 360
            write_rgb(buf, k, hsv_to_rgb(hue, 0.92, 0.22 + 0.78 * wave))
    elif mode == 'wave':
        for k in KEYS:
            coord = _axis_coord(k, direction)
            rgb = palette_cyclic(pal, coord * 1.5 - t * 0.35)
            env = 0.55 + 0.45 * math.sin((coord * 2.2 - t * 0.75) * math.pi * 2)
            write_rgb(buf, k, rgb, clamp(env, 0.16, 1))
    elif mode == 'chevron':
        for k in KEYS:
            coord = _axis_coord(k, direction)
            perp = _perp_coord(k, direction) * 2.6
            b = coord * 4.2 + perp * 1.1 - t * 0.9
            idx = math.floor(b)
            frac = b - idx
            rgb = palette_pick(pal, idx)
            val = 0.32 + 0.68 * (0.5 + 0.5 * math.sin(frac * math.pi))
            write_rgb(buf, k, rgb, val)
    elif mode == 'gradient':
        for k in KEYS:
            write_rgb(buf, k, palette_gradient(pal, k['cx'] * 0.72 + k['cy'] * 0.28), 1)
    elif mode == 'colorShift':
        for k in KEYS:
            write_rgb(buf, k, palette_cyclic(pal, k['cx'] * 0.8 + k['cy'] * 0.35 + t * 0.15), 1)
    elif mode == 'breathe':
        breath = 0.5 + 0.5 * math.sin(t * 1.6)
        base = 0.16 + 0.84 * breath
        for k in KEYS:
            col = palette_cyclic(pal, k['cx'] * 0.6 + k['cy'] * 0.4)
            grad = 0.78 + 0.22 * math.sin(k['cx'] * math.pi)
            write_rgb(buf, k, col, base * grad)
    elif mode == 'plasma':
        for k in KEYS:
            field = (math.sin(k['cx'] * 7 + t * 0.6) +
                     math.sin(k['cy'] * 5 + t * 0.8 + k['cx'] * 3) +
                     math.sin((k['cx'] + k['cy']) * 4 - t * 1.1))
            phase = field * 0.16 + t * 0.05
            rgb = palette_cyclic(pal, phase)
            val = clamp(0.55 + 0.38 * math.sin(field * 2 + t), 0.18, 1)
            write_rgb(buf, k, rgb, val)
    elif mode == 'watercolor':
        for k in KEYS:
            a = math.sin(k['cx'] * 3.1 + t * 0.22 + math.sin(k['cy'] * 2.7 - t * 0.17) * 1.4)
            b = math.sin(k['cy'] * 3.4 - t * 0.19 + math.sin(k['cx'] * 2.4 + t * 0.13) * 1.3)
            f = a * 0.55 + b * 0.45
            rgb = palette_cyclic(pal, f * 0.22 + t * 0.015)
            val = clamp(0.62 + 0.38 * math.sin(f * 2.3 + t * 0.25), 0.22, 1)
            write_rgb(buf, k, rgb, val)
    elif mode == 'aurora':
        for k in KEYS:
            ar = ag = ab = 0.0
            for j in range(3):
                curve = (0.34 + j * 0.17 +
                         0.11 * math.sin(k['cx'] * 4.0 + t * (0.45 + j * 0.12) + j * 1.9) +
                         0.05 * math.sin(k['cx'] * 9.0 - t * 0.7 + j))
                dy = k['cy'] - curve
                band = math.exp(-dy * (4.3 + j * 1.2)) if dy > 0 else math.exp(dy * 32)
                rays = 0.3 + 0.7 * pow(0.5 + 0.5 * math.sin(k['cx'] * 22 + t * 1.1 + j * 2.3 + dy * 9), 1.5)
                shimmer = 0.72 + 0.28 * math.sin(k['cx'] * 6 - t * 1.4 + j)
                col = palette_cyclic(pal, j / 3 + k['cx'] * 0.35 + t * 0.03)
                inten = band * rays * shimmer * (0.95 - j * 0.22)
                ar += col[0] * inten; ag += col[1] * inten; ab += col[2] * inten
            write_rgb(buf, k, [ar, ag, ab], 1.45)
    elif mode == 'fire':
        for k in KEYS:
            n = (math.sin(k['cx'] * 13 + t * 1.4) * 0.5 +
                 math.sin(k['cy'] * 9 - t * 2.0 + k['cx'] * 9) * 0.35 +
                 math.sin(k['cx'] * 29 + k['cy'] * 11 + t * 3.1) * 0.15)
            heat = clamp(0.7 * (1 - k['cy']) + 0.42 * n, 0, 1)
            if len(pal) == 1:
                write_rgb(buf, k, pal[0], pow(heat, 0.9))
            else:
                write_rgb(buf, k, palette_gradient(pal, heat), 0.2 + 0.8 * pow(heat, 0.75))
    elif mode == 'matrixRain':
        heads = [0.0] * COLS
        for c in range(COLS):
            sp = 0.55 + 0.7 * hash01(c + 3)
            phase = hash01(c * 7 + 1) * 8
            heads[c] = ((t * sp + phase) % 8) - 1.8
        for k in KEYS:
            d = heads[k['c']] - k['r']
            if 0 <= d < 3.6:
                inten = 1 - d / 3.6
                base_col = palette_pick(pal, k['c'])
                if d < 0.55:
                    write_rgb(buf, k, mix_rgb(base_col, [255, 255, 255], 0.72), inten)
                else:
                    write_rgb(buf, k, base_col, inten * 0.95)
    elif mode == 'rain':
        for k in KEYS:
            best = 0.0; best_tail = 9.0; best_layer = 0
            for l in range(2):
                sp = 1.1 + 0.7 * hash01(k['c'] * 5 + l * 7 + 1)
                ph = hash01(k['c'] * 3 + l * 11 + 2) * 7
                pos = ((t * sp + ph) % 7) - 1.0
                tail = pos - k['r']
                if 0 <= tail < 2.7:
                    inten = pow(1 - tail / 2.7, 1.4)
                    if inten > best:
                        best, best_tail, best_layer = inten, tail, l
            if best <= 0.012: continue
            col = palette_pick(pal, k['c'] + best_layer)
            if best_tail < 0.55:
                write_rgb(buf, k, mix_rgb(col, [255, 255, 255], 0.62), min(1, best * 1.15))
            else:
                write_rgb(buf, k, col, min(1, best * 1.05))
    elif mode == 'rippleAuto':
        drops = []
        for d in range(5):
            period = 2.6 + hash01(d * 3 + 1) * 1.8
            offset = hash01(d * 9 + 4) * period
            age = (t + offset) % period
            active = period * 0.72
            if age > active: continue
            cyc = math.floor((t + offset) / period)
            seed = d * 97 + cyc * 131
            center_c = 1 + int(math.floor(hash01(seed) * 13))
            center_r = int(math.floor(hash01(seed + 7) * 5))
            drops.append((center_c, center_r, age * 9.5, pow(1 - age / active, 1.25), palette_pick(pal, d + cyc)))
        if drops:
            for k in KEYS:
                best = 0.0; best_col = None
                for c, r, radius, fade, col in drops:
                    dist = math.hypot(k['c'] - c, (k['r'] - r) * 0.85)
                    val = math.exp(-((dist - radius) / 1.15) ** 2) * fade
                    if val > best: best, best_col = val, col
                if best > 0.012 and best_col:
                    write_rgb(buf, k, best_col, min(1, best * 1.1))
    elif mode == 'starTwinkle':
        for k in KEYS:
            phase = hash01(k['slot'] * 3 + 1) * math.pi * 2
            rate = 0.5 + hash01(k['slot'] * 5 + 2) * 2.4
            tw = pow(max(0.0, math.sin(t * rate + phase)), 8)
            if tw < 0.02: continue
            pick = palette_pick(pal, int(math.floor(hash01(k['slot'] * 7 + 9) * len(pal))))
            write_rgb(buf, k, mix_rgb(pick, [255, 255, 255], 0.18), min(1, tw * 1.12))
    elif mode == 'fireworks':
        bursts = []
        base_period = 2.4
        for b in range(4):
            period = base_period + (hash01(b * 13 + 2) - 0.5) * 0.3
            offset = (b / 4) * base_period + hash01(b * 5 + 8) * 0.05
            age = ((t + offset) % period + period) % period
            active = period * 0.72
            if age > active: continue
            cyc = math.floor((t + offset) / period)
            seed = b * 71 + cyc * 157
            center_c = 1 + int(math.floor(hash01(seed) * 13))
            center_r = 1 + int(math.floor(hash01(seed + 5) * 3))
            bursts.append((center_c, center_r, age * (10.5 / max(0.2, active)), age,
                           pow(1 - age / active, 1.35), palette_pick(pal, b + cyc)))
        if bursts:
            for k in KEYS:
                best = 0.0; best_col = None
                for c, r, radius, age, fade, col in bursts:
                    dist = math.hypot(k['c'] - c, (k['r'] - r) * 0.85)
                    band = math.exp(-((dist - radius) / 1.5) ** 2)
                    twinkle = 0.55 + 0.45 * math.sin(age * 42 + k['slot'] * 2.1)
                    val = band * fade * twinkle
                    if val > best: best, best_col = val, col
                if best > 0.012 and best_col:
                    white = min(1, best * 0.5)
                    write_rgb(buf, k, mix_rgb(best_col, [255, 255, 255], white),
                              min(1, best * 1.05 + white * 0.55))
    elif mode == 'scanner':
        phase = (((t / 2.4) % 2) + 2) % 2
        pos = phase if phase < 1 else 2 - phase
        base_col = palette_cyclic(pal, pos * 0.85 + t * 0.02)
        for k in KEYS:
            d = abs(_axis_coord(k, direction) - pos)
            inten = max(0.0, 1 - d / 0.22) ** 2
            hot = max(0.0, 1 - d / 0.055)
            col = [base_col[0] * inten + 255 * hot * 0.55,
                   base_col[1] * inten + 255 * hot * 0.55,
                   base_col[2] * inten + 255 * hot * 0.55]
            write_rgb(buf, k, col, 1)
    elif mode == 'visor':
        phase = (((t * 0.45) % 2) + 2) % 2
        pos = phase if phase < 1 else 2 - phase
        band_col = palette_cyclic(pal, pos * 0.8 + t * 0.05)
        for k in KEYS:
            dc = abs(_axis_coord(k, direction) - pos)
            band = math.exp(-((dc / 0.075) ** 2))
            core = max(0.0, 1 - dc / 0.025)
            base_col = palette_cyclic(pal, k['cx'] * 0.6 + k['cy'] * 0.4)
            col = [base_col[0] * 0.14 + band_col[0] * band + 255 * core * 0.35,
                   base_col[1] * 0.14 + band_col[1] * band + 255 * core * 0.35,
                   base_col[2] * 0.14 + band_col[2] * band + 255 * core * 0.35]
            write_rgb(buf, k, col, 1)
    elif mode == 'colorPulse':
        for k in KEYS:
            dx = (k['cx'] - 0.5) * 16 * 0.42
            dy = (k['cy'] - 0.5) * 5 * 0.75
            dist = math.hypot(dx, dy)
            pulse = 0.5 + 0.5 * math.sin(dist * 1.5 - t * 2.6)
            val = 0.14 + 0.86 * pow(pulse, 2.2)
            rgb = palette_cyclic(pal, dist * 0.07 - t * 0.06)
            write_rgb(buf, k, rgb, val)
    elif mode == 'windmill':
        spin = t * 2.2 * _dir_sign(direction)
        blades = 4
        for k in KEYS:
            x = (k['cx'] - 0.5) * 16
            y = (k['cy'] - 0.5) * 5
            angle = math.atan2(y, x)
            pattern = angle * blades + spin
            val = 0.12 + 0.88 * pow(0.5 + 0.5 * math.sin(pattern), 2.2)
            sector_coord = angle + spin / blades
            sector = int(math.floor(((sector_coord % (math.pi * 2)) / (math.pi * 2)) * blades))
            write_rgb(buf, k, palette_pick(pal, sector), val)
    elif mode == 'spiral':
        sign = _dir_sign(direction)
        arms = 4
        for k in KEYS:
            x = (k['cx'] - 0.5) * 16
            y = (k['cy'] - 0.5) * 5
            angle = math.atan2(y, x)
            rad = math.hypot(x, y)
            phase = angle * arms + rad * 0.55 - t * 1.8 * sign
            val = 0.1 + 0.9 * pow(0.5 + 0.5 * math.sin(phase), 2.4)
            idx = math.floor(phase / (math.pi * 2))
            write_rgb(buf, k, palette_pick(pal, idx), val)
    elif mode == 'snake':
        mp = SNAKE_PATHS[3] if _dir_sign(direction) < 0 else SNAKE_PATHS[0]
        body_len = 18
        cycle_len = SNAKE_LEN + body_len
        head = ((t * 8) % cycle_len + cycle_len) % cycle_len
        for k in KEYS:
            diff = (head - mp[k['slot']]) % cycle_len
            if diff >= body_len: continue
            inten = pow(1 - diff / body_len, 0.75)
            col = palette_pick(pal, math.floor(diff / 3))
            if diff < 1.15:
                write_rgb(buf, k, mix_rgb(col, [255, 255, 255], 0.72), min(1, inten * 1.2))
            else:
                write_rgb(buf, k, col, inten)
    elif mode == 'heartbeat':
        cycle = t % 1.15
        def beat_at(t0):
            d = (cycle - t0) % 1.15
            return math.sin(d / 0.075 * math.pi / 2) ** 2 if d < 0.075 else math.exp(-(d - 0.075) * 9)
        pulse = clamp(beat_at(0) + 0.75 * beat_at(0.22), 0, 1)
        for k in KEYS:
            x = (k['cx'] - 0.5) * 2.8
            y_up = (0.52 - k['cy']) * 2.35
            inside = ((x * x + y_up * y_up - 1) ** 3 - x * x * y_up ** 3 <= 0.02) and abs(x) < 1.3
            col = palette_cyclic(pal, k['cx'] * 0.7 + 0.1)
            if inside:
                write_rgb(buf, k, col, 0.22 + 0.78 * pulse)
            else:
                write_rgb(buf, k, col, 0.08)
    return buf


# ---------------------------------------------------------------- generated styles

def render_generated(t_raw, family, P, speed, pal):
    buf = [0] * (TOTAL_SLOTS * 3)
    t = t_raw * (speed or 1.0)

    if family == 'wave_field':
        ca, sa = math.cos(P['ang']), math.sin(P['ang'])
        for k in KEYS:
            u = (k['cx'] - 0.5) * ca + (k['cy'] - 0.5) * sa
            v = -(k['cx'] - 0.5) * sa + (k['cy'] - 0.5) * ca
            w = (math.sin(u * P['fx'] * math.pi * 2 + v * P['fy'] * 1.6 - t * P['sp'] * 2) +
                 P['mix'] * math.sin(v * P['fy'] * math.pi * 2 - t * P['sp'] * 1.25 + 1.4))
            n = clamp(0.5 + 0.5 * w / (1 + P['mix']), 0, 1)
            if P['shape'] == 0: shape = n
            elif P['shape'] == 1: shape = pow(n, 2.6)
            else: shape = 1 - abs(n * 2 - 1)
            rgb = palette_cyclic(pal, u * P['cyc'] + v * 0.12 + t * P['drift'])
            write_rgb(buf, k, rgb, 0.12 + 0.88 * shape)
    elif family == 'radial':
        cx = 0.5 + P['ax'] * math.sin(t * P['sx'] + P['ph1'])
        cy = 0.5 + P['ay'] * math.cos(t * P['sy'] + P['ph2'])
        for k in KEYS:
            dx = (k['cx'] - cx) * 16 * 0.42
            dy = (k['cy'] - cy) * 5 * 0.75
            dist = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            base = dist * P['freq'] - t * P['sp']
            wave = math.sin(base + ang * P['twist'])
            u = min(1, (math.pi - abs(ang)) / 0.55)
            adjacent = ang - math.copysign(2 * math.pi, ang)
            wave += (math.sin(base + adjacent * P['twist']) - wave) * 0.5 * (1 - u*u*(3-2*u))
            weight = min(1, dist / 0.4)
            raw = 0.5 + 0.5 * (wave * weight + math.sin(base) * (1 - weight))
            shape = pow(raw, 2) if P['shape'] == 0 else max(0.0, math.sin(raw * math.pi))
            shape = pow(clamp(shape, 0, 1), P['contrast'])
            phase = dist * P['phaseScale'] + t * P['drift'] if P['colorMode'] == 0 else ang / (math.pi * 2) + t * P['drift']
            colour = palette_cyclic(pal, phase)
            if P['colorMode'] != 0 and weight < 1:
                centre = palette_cyclic(pal, t * P['drift'])
                colour = [a + (b - a) * weight for a, b in zip(centre, colour)]
            write_rgb(buf, k, colour, 0.14 + 0.86 * shape)
    elif family == 'vortex':
        for k in KEYS:
            x = (k['cx'] - 0.5) * 16
            y = (k['cy'] - 0.5) * 5
            ang = math.atan2(y, x)
            rad = math.hypot(x, y)
            phase = (ang * P['arms'] + rad * P['twist'] * 0.55 - t * P['spin'] +
                     math.sin(rad * 0.35 - t * P['modSpeed']) * P['radialMod'])
            val = 0.1 + 0.9 * pow(0.5 + 0.5 * math.sin(phase), P['sharp'])
            turns = phase / (math.pi * 2)
            rgb = palette_cyclic(pal, turns * P['phaseTurns'] + t * P['drift']) if P['colorMode'] == 0 \
                else palette_pick(pal, math.floor(turns * P['colorSpread']))
            write_rgb(buf, k, rgb, val)
    elif family == 'plasma':
        for k in KEYS:
            f = (math.sin(k['cx'] * P['fx1'] * math.pi * 2 + t * P['sp1']) +
                 math.sin(k['cy'] * P['fy1'] * math.pi * 2 + t * P['sp2'] + k['cx'] * P['fx2'] * 2) +
                 0.6 * math.sin((k['cx'] + k['cy']) * P['fy2'] * 4 - t * P['sp2'] * 1.2))
            phase = f * P['phaseFreq'] + t * P['drift']
            val = clamp(0.55 + 0.4 * math.sin(f * P['contrast'] + t * 0.5), 0.16, 1) * (0.9 + 0.1 * math.sin(f * P['sharp']))
            write_rgb(buf, k, palette_cyclic(pal, phase), val)
    elif family == 'kaleido':
        sector = (math.pi * 2) / P['segments']
        for k in KEYS:
            x = (k['cx'] - 0.5) * 16
            y = (k['cy'] - 0.5) * 5
            rad = math.hypot(x, y)
            ang = math.atan2(y, x) + t * P['spin']
            local = ang % sector
            if local > sector / 2: local = sector - local
            pattern = math.sin(rad * P['ringFreq'] + math.cos(local * P['petals'] * 3) * P['warp'] + t * P['pulseSp'])
            val = 0.12 + 0.88 * pow(0.5 + 0.5 * pattern, P['sharp'])
            rgb = palette_cyclic(pal, (local / sector) * P['colorTurns'] + rad * 0.05 + t * P['drift'])
            write_rgb(buf, k, rgb, val)
    elif family == 'rain_streaks':
        vertical = P['dir'] <= 1
        axis_units = ROWS if vertical else COLS
        for k in KEYS:
            if P['dir'] == 0: coord = k['cy']
            elif P['dir'] == 1: coord = 1 - k['cy']
            elif P['dir'] == 2: coord = k['cx']
            else: coord = 1 - k['cx']
            lateral = k['c'] if vertical else k['r']
            units = coord * axis_units
            write_rgb(buf, k, palette_pick(pal, lateral), 0.12)
            best = 0.0; best_tail = 9.0; best_layer = 0
            for l in range(P['layers']):
                if hash01(lateral * 7 + l * 13 + P['salt']) > P['density']: continue
                sp = P['speedMin'] + P['speedRange'] * hash01(lateral * 3 + l * 5 + P['salt'] + 1)
                period = axis_units + P['tailLen'] + 2
                ph = hash01(lateral * 11 + l * 17 + P['salt'] + 2) * period
                pos = ((t * sp * axis_units * 0.16 + ph) % period) - 1
                tail_dist = pos - units
                if 0 <= tail_dist < P['tailLen']:
                    inten = pow(1 - tail_dist / P['tailLen'], 1.25)
                    if inten > best:
                        best, best_tail, best_layer = inten, tail_dist, l
            if best <= 0.012: continue
            col = palette_pick(pal, lateral + best_layer * 3) if P['colorMode'] == 0 \
                else palette_cyclic(pal, (units / axis_units) * 0.75 + best_layer * 0.25 + lateral * 0.04)
            if best_tail < 0.6:
                write_rgb(buf, k, mix_rgb(col, [255, 255, 255], P['headMix']), min(1, best * 1.15))
            else:
                write_rgb(buf, k, col, min(1, best * 1.05))
    elif family == 'ripples':
        drops = []
        for d in range(P['count']):
            period = P['periodBase'] + (hash01(d * 3 + P['salt']) - 0.5) * 0.5
            offset = (d / P['count']) * P['periodBase'] + hash01(d * 7 + P['salt']) * 0.15
            age = ((t + offset) % period + period) % period
            active = period * P['activeFrac']
            if age > active: continue
            cyc = math.floor((t + offset) / period)
            seed = d * 91 + cyc * 173 + P['salt']
            center_c = 1 + int(math.floor(hash01(seed) * 13))
            center_r = int(math.floor(hash01(seed + 7) * 5))
            drops.append((center_c, center_r, age * (12 / max(0.6, active * 0.9)),
                          min(1, age / 0.065) * pow(1 - age / active, P['ringSharp']),
                          palette_pick(pal, d + cyc) if P['colorMode'] == 0 else None))
        for k in KEYS:
            write_rgb(buf, k, palette_cyclic(pal, k['cx'] * 0.4 + k['cy'] * 0.3 - t * 0.02), 0.12)
        for k in KEYS:
            best = 0.0; best_col = None; best_phase = 0
            for c, r, radius, fade, col in drops:
                dist = math.hypot(k['c'] - c, (k['r'] - r) * 0.85)
                val = math.exp(-((dist - radius) / P['width']) ** 2) * fade
                if val > best:
                    best, best_col, best_phase = val, col, dist * 0.09 - t * 0.08
            if best <= 0.012: continue
            col = best_col or palette_cyclic(pal, best_phase)
            write_rgb(buf, k, col, min(1, best * 1.1))
    elif family == 'fire_gen':
        for k in KEYS:
            if P['dir'] == 0: base = k['cy']
            elif P['dir'] == 1: base = 1 - k['cy']
            elif P['dir'] == 2: base = 1 - k['cx']
            else: base = k['cx']
            n = (math.sin(k['cx'] * P['fx'] * 6.28 + t * P['sp'] + P['salt'] * 0.01) * 0.5 +
                 math.sin(k['cy'] * P['fy'] * 6.28 - t * P['sp2'] + k['cx'] * 5 + P['salt']) * 0.35 +
                 math.sin((k['cx'] + k['cy']) * P['fx'] * 11 + t * P['sp'] * 1.7) * 0.15)
            heat = pow(clamp(base * P['spread'] + n * P['noiseAmp'], 0, 1), P['contrast'])
            if len(pal) == 1:
                write_rgb(buf, k, pal[0], pow(heat, 0.85))
            else:
                write_rgb(buf, k, palette_gradient(pal, heat), 0.18 + 0.82 * pow(heat, 0.75))
    elif family == 'starfield':
        for k in KEYS:
            if P['bg'] > 0.005:
                write_rgb(buf, k, palette_cyclic(pal, k['cx'] * 0.5 + k['cy'] * 0.35), P['bg'])
            h = hash01(k['slot'] * 3 + P['salt'])
            if h > P['density']: continue
            phase = hash01(k['slot'] * 7 + P['salt'] + 2) * math.pi * 2
            rate = P['rate'] * (0.5 + hash01(k['slot'] * 5 + P['salt'] + 1))
            tw = 0.08 + 0.92 * pow(max(0.0, math.sin(t * rate + phase)), P['sharp'])
            pick = palette_pick(pal, int(math.floor(hash01(k['slot'] * 11 + P['salt'] + 3) * len(pal)))) \
                if P['colorMode'] == 0 else palette_cyclic(pal, k['cx'] * 0.8 + k['cy'] * 0.4 + t * 0.05)
            write_rgb(buf, k, mix_rgb(pick, [255, 255, 255], 0.15), min(1, tw * 1.1))
    elif family == 'comet':
        span_x, span_y = 16.0, 5.0
        comets = []
        for c in range(P['count']):
            seed = P['salt'] + c * 37
            start_x = hash01(seed) * span_x
            start_y = hash01(seed + 1) * span_y
            ang = hash01(seed + 2) * math.pi * 2
            sp = P['speed'] * (0.7 + 0.6 * hash01(seed + 3))
            comets.append((start_x, start_y, math.cos(ang) * sp * 2.4, math.sin(ang) * sp * 1.6,
                           palette_pick(pal, c)))
        def bounce(start, vel, tt, mx):
            L = 2 * mx
            x = (start + vel * tt) % L
            return L - x if x > mx else x
        for k in KEYS:
            kx, ky = k['cx'] * span_x, k['cy'] * span_y
            best = 0.0; best_hot = 0.0; best_col = None
            for c, (sx, sy, vx, vy, col0) in enumerate(comets):
                for i in range(P['trailPts']):
                    tt = t - i * P['trailStep']
                    cx = bounce(sx, vx, tt, span_x)
                    cy = bounce(sy, vy, tt, span_y)
                    dx, dy = kx - cx, ky - cy
                    inten = math.exp(-(dx * dx + dy * dy) / (P['width'] ** 2)) * pow(1 - i / P['trailPts'], 1.6)
                    if inten > best:
                        best = inten
                        best_hot = 1.0 if i == 0 else max(0.0, 1 - i / 1.5)
                        best_col = col0 if P['colorMode'] == 0 else palette_pick(pal, c + i)
            if best <= 0.015 or not best_col: continue
            write_rgb(buf, k, mix_rgb(best_col, [255, 255, 255], best_hot * P['hotMix']), min(1, best * 1.2))
    elif family == 'blocks':
        ca, sa = math.cos(P['ang']), math.sin(P['ang'])
        for k in KEYS:
            X = (k['cx'] - 0.5) * 16
            Y = (k['cy'] - 0.5) * 5
            u = X * ca + Y * sa
            v = -X * sa + Y * ca
            on = False; idx = 0
            if P['pattern'] == 0:
                b = (u + t * P['speed'] * 3) / P['cell']
                idx = math.floor(b)
                on = (b - idx) < P['duty']
            elif P['pattern'] == 1:
                ix = math.floor((u + t * P['speed'] * 3) / P['cell'])
                iy = math.floor(v / P['cell'])
                idx = ix + iy
                on = ((ix + iy) & 1) == 0
            elif P['pattern'] == 2:
                b = (u + abs(v) * 1.2 + t * P['speed'] * 3) / P['cell']
                idx = math.floor(b)
                on = (b - idx) < P['duty']
            else:
                a = math.floor((u + v + t * P['speed'] * 2) / P['cell'])
                b = math.floor((u - v) / P['cell'])
                idx = a + b
                on = ((a + b) & 1) == 0
            if P['invert']: on = not on
            if not on: continue
            rgb = palette_pick(pal, idx) if P['colorMode'] == 0 \
                else palette_cyclic(pal, u * 0.06 + v * 0.05 + t * P['drift'])
            write_rgb(buf, k, rgb, 1)
    elif family == 'snakes':
        mp = SNAKE_PATHS[P['pathMode'] % len(SNAKE_PATHS)]
        cycle_len = SNAKE_LEN + P['body']
        for k in KEYS:
            p_idx = mp[k['slot']]
            best = 0.0; best_diff = 0.0; best_snake = 0
            for s in range(P['count']):
                start_offset = hash01(P['salt'] + s * 13) * SNAKE_LEN
                head = ((t * P['speed'] + start_offset) % cycle_len + cycle_len) % cycle_len
                diff = (head - p_idx) % cycle_len
                if diff < P['body']:
                    inten = pow(1 - diff / P['body'], 0.75)
                    if inten > best:
                        best, best_diff, best_snake = inten, diff, s
            if best <= 0: continue
            col = palette_pick(pal, math.floor(best_diff / 3) + best_snake) if P['colorMode'] == 0 \
                else palette_cyclic(pal, best_diff * 0.08 + best_snake * 0.33 + t * P['drift'])
            if best_diff < 1.1:
                write_rgb(buf, k, mix_rgb(col, [255, 255, 255], 0.72), min(1, best * 1.2))
            else:
                write_rgb(buf, k, col, best)
    elif family == 'curtains':
        for k in KEYS:
            x = k['cy'] if P['vertical'] else k['cx']
            y = k['cx'] if P['vertical'] else k['cy']
            ar = ag = ab = 0.0
            for j in range(P['layers']):
                base = (j + 1) / (P['layers'] + 1)
                curve = (base +
                         P['waveAmp'] * math.sin(x * P['waveFreq'] * 6.28 + t * P['speed'] * (0.6 + j * 0.13) + P['salt'] * 0.01 + j * 1.9) +
                         P['waveAmp'] * 0.35 * math.sin(x * P['waveFreq'] * 2.1 * 6.28 - t * P['speed'] * 0.7 + j * 0.8))
                dy = y - curve
                band = math.exp(-dy * (P['bandWidth'] + j * 0.6)) if dy > 0 else math.exp(dy * 26)
                rays = 0.3 + 0.7 * pow(0.5 + 0.5 * math.sin(x * P['shimmer'] * 6.28 + t * P['speed'] * 1.2 + j * 2.3 + dy * 8), 1.4)
                col = palette_cyclic(pal, (j / P['layers']) * P['colorSpread'] + x * 0.35 + t * P['drift'])
                inten = band * rays * (1 - j * 0.1)
                ar += col[0] * inten; ag += col[1] * inten; ab += col[2] * inten
            write_rgb(buf, k, [ar, ag, ab], 1.35)
    elif family == 'liquid':
        for k in KEYS:
            a = math.sin(k['cx'] * P['f1'] * 6.28 + t * P['s1'] + P['ph1'] +
                         math.sin(k['cy'] * P['f2'] * 6.28 - t * P['s2'] + P['salt'] * 0.01) * P['warp'])
            b = math.sin(k['cy'] * P['f3'] * 6.28 - t * P['s3'] + P['ph2'] +
                         math.sin(k['cx'] * P['f4'] * 6.28 + t * P['s4']) * P['warp'])
            f = a * 0.58 + b * 0.42
            val = clamp(0.58 + 0.42 * math.sin(f * P['valContrast'] * 2 + t * 0.3) * P['contrast'], 0.16, 1)
            write_rgb(buf, k, palette_cyclic(pal, f * P['phaseTurns'] + t * P['drift']), val)
    elif family == 'orbs':
        orbs = []
        for o in range(P['count']):
            seed = P['salt'] + o * 29
            ox = 0.5 + P['ampX'] * math.sin(t * P['sx'] * (0.7 + 0.4 * hash01(seed + 1)) + hash01(seed + 2) * 6.28)
            oy = 0.5 + P['ampY'] * math.sin(t * P['sy'] * (0.7 + 0.4 * hash01(seed + 3)) + hash01(seed + 4) * 6.28)
            col = palette_pick(pal, o) if P['colorMode'] == 0 else palette_cyclic(pal, o / P['count'] + t * 0.05)
            orbs.append((ox, oy, col))
        for k in KEYS:
            ar = ag = ab = 0.0
            if P['baseDim'] > 0.005:
                bg = palette_cyclic(pal, k['cx'] * 0.5 + k['cy'] * 0.35)
                ar += bg[0] * P['baseDim']; ag += bg[1] * P['baseDim']; ab += bg[2] * P['baseDim']
            for ox, oy, col in orbs:
                x = (k['cx'] - ox) * 16
                y = (k['cy'] - oy) * 5
                inten = math.exp(-(x * x + y * y) / (P['glow'] ** 2)) * 1.35
                ar += col[0] * inten; ag += col[1] * inten; ab += col[2] * inten
            write_rgb(buf, k, [ar, ag, ab], 1)
    return buf


# ---------------------------------------------------------------- reactive typing

def _pulse_shape(local, D, rise=0.06, fall_pow=1.7):
    if local < 0 or local > D:
        return 0.0
    r = min(1.0, local / rise)
    fall = max(0.0, 1 - (local - rise) / (D - rise)) ** fall_pow
    return r * fall


def reactive_hit(kernel, P, k, p, age, D):
    dc = k['c'] - p['c']
    dr = k['r'] - p['r']
    dy = dr * 0.9
    adc, adr = abs(dc), abs(dr)
    dist_r = math.hypot(dc, dy)
    inten = 0.0
    phase = 0.0

    if kernel == 'cross':
        if dr == 0 and dc == 0: dist = 0.0
        elif dr == 0: dist = adc
        elif dc == 0: dist = adr * 1.15
        else: return None
        cell_delay = D * P.get('cellDelay', 0.045)
        local = age - dist * cell_delay
        inten = _pulse_shape(local, D, P.get('rise', 0.06), P.get('fallPow', 1.7))
        if P.get('echo'):
            inten = max(inten, _pulse_shape(local - D * 0.42, D * 0.62, 0.05, 2.0) * 0.72)
        if k['slot'] == p['slot']:
            inten = min(1.45, inten * P.get('centerBoost', 1.25))
        phase = dist * 0.13 + age * 0.1
    elif kernel == 'crossRipple':
        c = 0.0
        if dr == 0 or dc == 0:
            dist = adc if dr == 0 else adr * 1.15
            c = _pulse_shape(age - dist * D * 0.045, D, 0.06, 1.7)
            if k['slot'] == p['slot']:
                c = min(1.4, c * 1.25)
        band = math.exp(-((dist_r - age * (13 / max(0.2, D))) / 1.25) ** 2) * (1 - age / D) ** 1.3 * 1.15 if age <= D else 0.0
        inten = max(c, band)
        phase = adc * 0.12 + age * 0.1 if dr == 0 else dist_r * 0.14
    elif kernel in ('ripple', 'diamond'):
        if age > D: return None
        rings = P.get('rings', 1)
        best = 0.0
        for i in range(rings):
            aa = age - i * D * 0.22
            if aa < 0: continue
            radius = aa * ((11 if kernel == 'diamond' else 13) / max(0.2, D))
            dist = max(adc, adr * 1.15) if kernel == 'diamond' else dist_r
            width = 0.85 if kernel == 'diamond' else 1.25
            band = math.exp(-((dist - radius) / width) ** 2) * (1 - min(1, aa / D)) ** 1.3 * (1 - i * 0.18) * 1.15
            if band > best: best = band
        inten = best
        phase = dist_r * 0.14 - age * 0.08
    elif kernel == 'single':
        if k['slot'] != p['slot'] or age > D: return None
        inten = (1 - age / D) ** 1.6 * 1.3
        phase = age * 0.5
    elif kernel == 'flash':
        fd = D * 0.45
        if age > fd or max(adc, adr * 1.1) > 1.2: return None
        inten = _pulse_shape(age, fd, 0.02, 2.0) * (1.35 if k['slot'] == p['slot'] else 0.5)
        phase = age * 0.8
    elif kernel in ('firework', 'starburst'):
        if age > D: return None
        speed = 14 if kernel == 'starburst' else 11
        radius = age * (speed / max(0.2, D))
        width = 1.15 if kernel == 'starburst' else 1.6
        band = math.exp(-((dist_r - radius) / width) ** 2)
        tw = 0.6 + 0.4 * math.sin(age * (50 if kernel == 'starburst' else 38) + k['slot'] * 1.7)
        inten = band * (1 - age / D) ** (1.7 if kernel == 'starburst' else 1.4) * tw * 1.2
        phase = dist_r * 0.14 + age * 0.4
    elif kernel == 'beam':
        if dr != 0: return None
        inten = _pulse_shape(age - adc * D * 0.04, D, 0.05, 1.6)
        if k['slot'] == p['slot']: inten = min(1.4, inten * 1.2)
        phase = adc * 0.16 + age * 0.1
    elif kernel == 'pillar':
        if dc != 0: return None
        dist = adr * 1.15
        inten = _pulse_shape(age - dist * D * 0.045, D, 0.05, 1.6)
        if k['slot'] == p['slot']: inten = min(1.4, inten * 1.2)
        phase = dist * 0.16 + age * 0.1
    elif kernel == 'comet':
        if dr != 0: return None
        local = age - adc * D * 0.03
        if local < 0 or local > D: return None
        inten = (1 - local / D) ** 1.9
        if k['slot'] == p['slot']: inten = min(1.4, inten * 1.2)
        phase = adc * 0.16
    elif kernel == 'xcross':
        dist = -1.0
        if dr == 0 and dc == 0: dist = 0.0
        elif adr > 0 and adc > 0 and abs(adc - adr * 1.35) <= 0.85:
            dist = max(adc, adr * 1.15)
        if dist < 0: return None
        inten = _pulse_shape(age - dist * D * 0.045, D, 0.06, 1.7)
        if k['slot'] == p['slot']: inten = min(1.4, inten * 1.2)
        phase = dist * 0.15 + age * 0.1
    elif kernel in ('asterisk', 'web'):
        cross_dist = -1.0
        if dr == 0 or dc == 0:
            cross_dist = adc if dr == 0 else adr * 1.15
        diag_dist = -1.0
        if dr == 0 and dc == 0: diag_dist = 0.0
        elif adr > 0 and adc > 0 and abs(adc - adr * 1.35) <= 0.85:
            diag_dist = max(adc, adr * 1.15)
        best = 0.0
        if cross_dist >= 0:
            best = max(best, _pulse_shape(age - cross_dist * D * 0.045, D, 0.06, 1.7))
        if diag_dist >= 0:
            best = max(best, _pulse_shape(age - diag_dist * D * 0.045, D, 0.06, 1.7) * 0.9)
        if kernel == 'web' and age <= D:
            radius = age * (13 / max(0.2, D))
            band = math.exp(-((dist_r - radius) / 1.3) ** 2) * (1 - age / D) ** 1.3 * 1.1
            best = max(best, band)
        if k['slot'] == p['slot']:
            best = min(1.4, best * 1.25)
        inten = best
        phase = (cross_dist if cross_dist >= 0 else diag_dist) * 0.14 + age * 0.1
    elif kernel == 'cascade':
        if dc != 0 or dr < 0: return None
        dist = adr * 1.15
        inten = _pulse_shape(age - dist * D * 0.075, D * 1.15, 0.05, 1.6)
        if k['slot'] == p['slot']: inten = min(1.4, inten * 1.2)
        phase = dist * 0.14 + age * 0.1
    elif kernel == 'echo':
        if age > D: return None
        cheb = max(adc, adr * 1.15)
        radius = age * (14 / max(0.2, D))
        best = 0.0
        for i in range(2):
            r = radius - i * 2.2
            if r <= 0: continue
            band = math.exp(-((cheb - r) / 0.95) ** 2) * (1 - age / D) ** 1.3 * (1 - i * 0.25) * 1.15
            if band > best: best = band
        inten = best
        phase = cheb * 0.15 + age * 0.1
    elif kernel == 'bloom':
        if age > D: return None
        radius = age * (5 / max(0.2, D)) + 0.6
        inten = math.exp(-(dist_r * dist_r) / (radius * radius * 1.4)) * (1 - age / D) ** 1.5 * 1.2
        phase = dist_r * 0.08 + age * 0.15
    elif kernel == 'shockwave':
        if age > D: return None
        radius = age * (20 / max(0.2, D))
        inten = math.exp(-((dist_r - radius) / 1.05) ** 2) * (1 - age / D) ** 1.8 * 1.25
        phase = dist_r * 0.12 + age * 0.2
    elif kernel == 'pulse':
        c = (1 - age / (D * 0.7)) ** 1.8 * 1.3 if age <= D * 0.7 and k['slot'] == p['slot'] else 0.0
        ring = 0.0
        if age <= D:
            radius = age * (12 / max(0.2, D))
            ring = math.exp(-((dist_r - radius) / 1.2) ** 2) * (1 - age / D) ** 1.4 * 1.15
        inten = max(c, ring)
        phase = dist_r * 0.13 + age * 0.1
    elif kernel == 'sparkRain':
        if age > D * 1.2 or max(adc, adr * 1.1) > 3.5: return None
        h = hash01(k['slot'] * 7.13 + p['slot'] * 3.7 + math.floor(p['start'] * 10) * 1.3 + 1)
        if h < 0.42: return None
        delay = D * 0.35 * hash01(k['slot'] * 5.1 + p['slot'] * 2.3 + 2)
        local = age - delay
        if local < 0 or local > D * 0.85: return None
        fade = (1 - local / (D * 0.85)) ** 1.7
        tw = 0.55 + 0.45 * math.sin(local * 40 + h * 20)
        inten = fade * tw * 1.2
        phase = h * 0.8 + age * 0.1
    elif kernel == 'nebula':
        if age > D * 1.25: return None
        ang = math.atan2(dy, dc)
        radius = age * (6 / max(0.2, D)) + 1.0
        inten = math.exp(-(dist_r * dist_r) / (radius * radius * 1.6)) * (1 - age / (D * 1.25)) ** 1.4 * 1.15
        phase = (ang / (math.pi * 2)) * 0.7 + dist_r * 0.06 + age * 0.25
    else:
        return None

    if inten <= 0.004:
        return None
    return inten, phase


def render_reactive(t, pulses, base, kernel, P, D, strength, pal):
    buf = list(base)
    if not pulses:
        return buf
    pulses[:] = [p for p in pulses if t - p['start'] <= D * 2.25 + 0.25]
    if not pulses:
        return buf
    ov = [0.0] * (TOTAL_SLOTS * 3)
    for p in pulses:
        age = t - p['start']
        if age < 0: continue
        for k in KEYS:
            hit = reactive_hit(kernel, P, k, p, age, D)
            if not hit: continue
            inten, phase = hit
            col = palette_cyclic(pal, phase)
            off = k['slot'] * 3
            ov[off] += min(255, col[0] * inten * strength)
            ov[off + 1] += min(255, col[1] * inten * strength)
            ov[off + 2] += min(255, col[2] * inten * strength)
    for k in KEYS:
        off = k['slot'] * 3
        sr = min(255, ov[off]); sg = min(255, ov[off + 1]); sb = min(255, ov[off + 2])
        if sr <= 0 and sg <= 0 and sb <= 0: continue
        br, bg, bb = buf[off], buf[off + 1], buf[off + 2]
        buf[off] = round(255 - ((255 - br) * (255 - sr)) / 255)
        buf[off + 1] = round(255 - ((255 - bg) * (255 - sg)) / 255)
        buf[off + 2] = round(255 - ((255 - bb) * (255 - sb)) / 255)
    return buf


def apply_sharpness(buf, amount):
    """Boost contrast and turn pixels below the sharpness cutoff black."""
    s = max(0.0, min(100.0, float(amount or 0))) / 100.0
    if s <= 0:
        return buf
    cutoff = s * 70.0
    gain = 1.0 + s * 1.25
    for i in range(0, len(buf), 3):
        r, g, b = buf[i], buf[i + 1], buf[i + 2]
        if max(r, g, b) <= cutoff:
            buf[i] = buf[i + 1] = buf[i + 2] = 0
        else:
            buf[i] = clamp255(r * gain)
            buf[i + 1] = clamp255(g * gain)
            buf[i + 2] = clamp255(b * gain)
    return buf


def apply_smoothing(frame, prev, amount):
    """One-frame temporal blend matching the browser renderer.

    Keep the raw current frame as the next 'prev' (like the web app); storing the
    already-smoothed output here caused exponential attenuation that made high
    smoothing values look frozen (especially on moving scanner-style effects).
    """
    s = max(0.0, min(90.0, float(amount or 0))) / 100.0
    if s <= 0 or prev is None or len(prev) != len(frame):
        return frame, list(frame)
    out = [clamp255(prev[i] * s + frame[i] * (1.0 - s)) for i in range(len(frame))]
    return out, list(frame)
