/* MAD68 HE V2 — local WebHID lighting driver
 * Protocol for DuckBread controllers (32-byte VIA/HID reports).
 * Only lighting commands, including explicit saves to keyboard memory.
 */
import type { GeneratedStyle, LightInfo, Overrides, Palette, PendingReport, Point,
  ReactiveParams, ReactiveStyle, StreamMode, StudioTab, StyleEntry } from '../types/madctrl';
import type { Pulse } from './keyTracks';
import { studioElement as $, studioInput } from './studioElements';
import { clamp, clamp255, hexToRgb, rgbToHex, hsvToRgb, hash01, mixRgb, rgbToHsv } from './colour';
import { KEYS, SNAKE_MAPS, KEY_BY_SLOT, CODE_TO_SLOT, SNAKE_PATHS } from './keyGeometry';
import { PALETTE_DEFAULTS, STYLE_VARIANTS, STYLE_FAMILIES, CURATED_ANIMS, REACTIVE_STYLES,
  LIBRARY, LIBRARY_BY_ID, LIBRARY_COUNTS, padPaletteToSix } from './styleLibrary';
import { pageInfo, readRoute, visit } from '../routes';
import { createSavedLibrary, MAX_PRESETS, readLibrary, storeLibrary, type Snapshot } from './savedLibrary';
import { LEGACY_EFFECTS, PREFS_KEY, finite, isRecord, normalizePaletteColors, readOverrides,
  readPalettes, readPresets, readStoredPrefs } from './preferences';
import { encodeTracks, elapsedMs, flatten, type Loop, type Reaction } from './loops';
import { createDaemonClient, DAEMON_URL, validDepth } from './backgroundClient';
import { parsePalette } from './palette';
import { tourSteps } from './tour';
import { createChoices } from './choices';
import gsap from 'gsap';
import { boardFor, deviceFilters, duckBread68 } from './boards';
import { createPreviewLayouts } from './previewLayouts';
import { perform, interactive } from './keyTracks';
import { createAnimator } from './animator';
import { createDisplayBlend } from './displayBlend';
import { setStageTitle, updateRangeFill } from './controlMotion';
import { createOutputBlend } from './outputBlend';
import { createDotField } from './dotField';
import { createKeyTravel } from './keyTravel';
import { createPreviewClock } from './previewClock';

export function initMadctrlEngine() {
  'use strict';

  // ---------------------------------------------------------------- constants

  const {
    rows: LAYOUT_ROWS,
    columns: COLS,
    reportSize: REPORT_SIZE,
    protocol: KNOWN_PROTOCOL_VERSION,
  } = duckBread68;
  const CUSTOM_SET_VALUE = 0x07;
  const CUSTOM_GET_VALUE = 0x08;
  const GET_PROTOCOL_VERSION = 0x01;
  const SET_KEYBOARD_VALUE = 0x03;
  const VENDOR_CUSTOM_CHANNEL = 0x96;
  const SAVE_LAMPLIGHT = 0x12;
  const LIGHT_INFO = 0x41;
  const BRIGHTNESS_MAX = 210;
  const ROWS = LAYOUT_ROWS.length;
  const TOTAL_SLOTS = ROWS * COLS;

  const GET_KEYBOARD_VALUE = 0x02;
  const VENDOR_REALTIME_TRIP_BUFFER = 0x17;
  // The telemetry register measures travel, not switch actuation.
  const focusedStudio = () => !document.hidden && document.hasFocus();
  const RELEASE_GAP = 15;
  const TELEMETRY_CHUNK_KEYS = 12; // (32 - 8) / 2
  // Factory LED channel balance for MAD68 HE boards. The LEDs are not
  // colour-balanced out of the box (green/blue overwhelm red), so the driver
  // holds green/blue back. OpenMAD documents the expected range as roughly
  // (1.0, 0.6, 0.7); its much lower 0.23/0.27 eye-tuned value turned white
  // pink on MAD68 HE V2 Ultra boards, so v3 uses the neutral-leaning values.
  const DEFAULT_GAINS = { r: 1.0, g: 0.6, b: 0.7 };
  const GAINS_VERSION = 3;

  function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ---------------------------------------------------------------- state

  const state = {
    device: null as HIDDevice | null,
    unplugged: '',
    connected: false,
    boardName: '',
    protocolVersion: null as number | null,
    writesAllowed: false,
    protoReason: '',
    pending: [] as PendingReport[],
    gains: { ...DEFAULT_GAINS },
    brightnessPercent: 100,
    sharpness: 35,
    smoothing: 0,
    targetFps: 60,

    // animations
    animMode: 'rainbowWave',
    animSpeed: 1,
    animDirection: 'lr',
    paletteCount: 4,
    palette: PALETTE_DEFAULTS.map((c) => c.slice()),

    // style library
    styleFamilyFilter: 'all',
    styleSearch: '',
    styleFiltered: [] as StyleEntry[],
    selectedStyleId: LIBRARY[0].id,
    activeStyle: null as GeneratedStyle | null,
    activeReactive: null as ReactiveStyle | null,
    styleSpeed: 1,
    theme: 'dark',
    activeTab: 'styles' as StudioTab,
    customPalettes: {} as Record<string, Palette>,
    styleOverrides: {} as Record<string, Overrides>,
    savedPresets: [] as Snapshot[],
    keepStylePreset: false,
    smoothBuf: null as Float32Array | null,
    tutorialStep: 0,
    cp: { anchor: null as HTMLElement | null, targetId: null as string | null, h: 0, s: 1, v: 1, rgb: [255, 45, 149] },
    actionBusy: false,
    paused: false,
    pauseStarted: 0,
    previewOnly: false,
    previewStart: 0,
    lastPreviewTs: 0,
    previewPauseStarted: 0,
    bgRunning: false,
    bgWasRunning: false,
    bgDirty: false,
    bgNeedsRestore: false,
    bgLastConfig: null as Record<string, unknown> | null,
    bgRestoreSent: false,
    subpage: null as string | null,
    tourActive: false,
    tourIndex: 0,
    tourRaf: 0,
    lastModalFocus: null as Element | null,
    hasSavedPrefs: false,

    // reactive typing overlay
    typingBase: new Uint8Array(TOTAL_SLOTS * 3),
    typingPulses: [] as Pulse[],
    typingOverlay: new Float32Array(TOTAL_SLOTS * 3),
    lightingDepth: 200,
    typingDuration: 0.65,
    typingIntensity: 1.0,
    held: new Uint8Array(TOTAL_SLOTS),
    tripBaseline: new Uint16Array(TOTAL_SLOTS),
    lastTrigger: new Float32Array(TOTAL_SLOTS),
    pollPrimed: false,
    pollBusy: false,
    pollFails: 0,
    lastPollAt: 0,
    telemetryDisabled: false,

    // streaming
    streaming: false,
    streamMode: null as StreamMode | null,
    streamGen: 0,
    inflightSend: null as Promise<void> | null,
    tickWorker: null as Worker | null,
    fallbackTimer: 0,
    frameBusy: false,
    streamStart: 0,
    lastFrameTs: 0,
    frameBuf: new Uint8Array(TOTAL_SLOTS * 3),
    lastFrame: null as Uint8Array | null,
    browseFrame: null as Uint8Array | null,
    fpsFrames: 0,
    fpsStamp: 0,
    assertCounter: 0,
  };

  // ---------------------------------------------------------------- colour helpers

  const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

  function activePalette() {
    return state.palette.slice(0, state.paletteCount);
  }
  function palettePick(pal: number[][], idx: number) {
    const n = pal.length;
    return pal[((idx % n) + n) % n];
  }
  // Smooth non-cyclic gradient between palette stops for pos 0..1.
  function paletteGradient(pal: number[][], pos: number) {
    const n = pal.length;
    if (n === 1) return pal[0];
    const x = clamp(pos, 0, 1) * (n - 1);
    const i = Math.min(n - 2, Math.floor(x));
    return mixRgb(pal[i], pal[i + 1], x - i);
  }
  // Smooth cyclic gradient for pos in any range (wraps last -> first).
  function paletteCyclic(pal: number[][], pos: number) {
    const n = pal.length;
    if (n === 1) return pal[0];
    const p = ((pos % 1) + 1) % 1;
    const x = p * n;
    const i = Math.floor(x) % n;
    return mixRgb(pal[i], pal[(i + 1) % n], x - Math.floor(x));
  }

  function writeRgb(buf: Uint8Array, key: Point, rgb: number[], scale = 1) {
    const off = key.slot * 3;
    buf[off] = clamp255(rgb[0] * scale);
    buf[off + 1] = clamp255(rgb[1] * scale);
    buf[off + 2] = clamp255(rgb[2] * scale);
  }

  // LED gain calibration defaults.
  function applyGain(v: number, gain: number) {
    return clamp255(v * gain);
  }
  function encodeLogicalRgb(rgb: number[]) {
    const g = state.gains;
    return [applyGain(rgb[0], g.r), applyGain(rgb[1], g.g), applyGain(rgb[2], g.b)];
  }
  function decodeWireRgb(raw: number[]) {
    const g = state.gains;
    return [
      g.r > 0 ? clamp255(raw[0] / g.r) : clamp255(raw[0]),
      g.g > 0 ? clamp255(raw[1] / g.g) : clamp255(raw[1]),
      g.b > 0 ? clamp255(raw[2] / g.b) : clamp255(raw[2]),
    ];
  }

  const THEME_ICONS = {
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/></svg>',
  };

  function applyTheme(theme: string, persist = true) {
    const t = theme === 'dark' ? 'dark' : 'light';
    state.theme = t;
    if (document.documentElement) document.documentElement.dataset.theme = t;
    const btn = $('themeToggle');
    if (btn) {
      btn.innerHTML = t === 'dark' ? THEME_ICONS.sun : THEME_ICONS.moon;
      const label = t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
      btn.title = label;
      btn.setAttribute('aria-label', label);
    }
    if (persist) {
      try {
        localStorage.setItem('mad68-theme', t);
      } catch (_) {
        /* noop */
      }
    }
  }

  let noticeTimer = 0;
  function showNotice(title: string, detail: string, tone = 'ok') {
    const panel = $('studioNotice');
    clearTimeout(noticeTimer);
    panel.dataset.tone = tone;
    panel.hidden = false;
    $('noticeTitle').textContent = title;
    $('noticeMessage').textContent = detail;
    if (!prefersReducedMotion())
      panel.animate(
        [
          { transform: 'translateY(-8px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 220, easing: 'ease-out' }
      );
    noticeTimer = window.setTimeout(
      () => {
        panel.hidden = true;
      },
      tone === 'ok' ? 5200 : 8500
    );
  }

  function setStatus(msg: string, cls = '') {
    const el = $('status');
    if (!el) return;
    const changed = el.textContent !== msg;
    if (changed) el.textContent = msg;
    el.className = 'status' + (cls ? ' ' + cls : '');
  }

  // ---------------------------------------------------------------- WebHID protocol

  function makePacket(cmd: number, payload: number[] = []) {
    const buf = new Uint8Array(REPORT_SIZE);
    buf[0] = cmd & 0xff;
    for (let i = 0; i < payload.length && i + 1 < REPORT_SIZE; i++) {
      buf[i + 1] = payload[i] & 0xff;
    }
    return buf;
  }

  function onInputReport(event: HIDInputReportEvent) {
    let raw = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
    // Windows may deliver the report-ID byte (0x00) in front of the 32-byte payload.
    if (raw.length === REPORT_SIZE + 1 && (raw[0] === 0 || raw[0] === event.reportId)) {
      raw = raw.subarray(1);
    }
    if (raw.length !== REPORT_SIZE) return;
    for (let i = 0; i < state.pending.length; i++) {
      const p = state.pending[i];
      if (p.match(raw)) {
        state.pending.splice(i, 1);
        clearTimeout(p.timer);
        p.resolve(raw);
        return;
      }
    }
  }

  function requestReply(packet: Uint8Array<ArrayBuffer>, match: PendingReport['match'], timeoutMs = 600) {
    return new Promise<Uint8Array>((resolve, reject) => {
      if (!state.device) {
        reject(new Error('Keyboard is not connected'));
        return;
      }
      const entry = { match, resolve, reject, timer: 0 };
      entry.timer = setTimeout(() => {
        const idx = state.pending.indexOf(entry);
        if (idx >= 0) state.pending.splice(idx, 1);
        reject(new Error('Timed out waiting for a reply from the keyboard'));
      }, timeoutMs);
      state.pending.push(entry);
      state.device.sendReport(0, packet).catch((err) => {
        const idx = state.pending.indexOf(entry);
        if (idx >= 0) state.pending.splice(idx, 1);
        clearTimeout(entry.timer);
        reject(err);
      });
    });
  }

  async function send(packet: Uint8Array<ArrayBuffer>) {
    if (!state.device) throw new Error('Keyboard is not connected');
    await state.device.sendReport(0, packet);
  }

  async function readProtocolVersion() {
    const reply = await requestReply(
      makePacket(GET_PROTOCOL_VERSION),
      (d) => d[0] === GET_PROTOCOL_VERSION
    );
    return (reply[1] << 8) | reply[2];
  }

  async function readLightInfo() {
    const reply = await requestReply(
      makePacket(CUSTOM_GET_VALUE, [LIGHT_INFO]),
      (d) => d[0] === CUSTOM_GET_VALUE && d[1] === LIGHT_INFO
    );
    const rawRgb = [reply[5], reply[6], reply[7]];
    return {
      effect: reply[2],
      speed: reply[4],
      rawRgb,
      logicalRgb: decodeWireRgb(rawRgb),
      rawBrightness: reply[8],
    };
  }

  function buildLightInfoPacketRaw({ effect, speed, rgb, brightness }: LightInfo) {
    const payload = new Array(8).fill(0);
    payload[0] = LIGHT_INFO;
    payload[1] = effect & 0xff;
    payload[3] = speed & 0xff;
    payload[4] = clamp255(rgb[0]);
    payload[5] = clamp255(rgb[1]);
    payload[6] = clamp255(rgb[2]);
    payload[7] = clamp(Math.round(brightness), 0, BRIGHTNESS_MAX);
    return makePacket(CUSTOM_SET_VALUE, payload);
  }

  const output = createOutputBlend();
  let lastLight: LightInfo | null = null;
  const customLight = { effect: 1, speed: 128, rgb: [255, 255, 255], brightness: BRIGHTNESS_MAX };

  function rememberLight(info: LightInfo) {
    lastLight = info;
    if (info.effect === 1) return;
    if (info.effect === 2 || info.effect === 0) {
      const frame = new Uint8Array(TOTAL_SLOTS * 3);
      if (info.effect === 2) {
        for (const key of KEYS) {
          frame.set(
            info.rgb.map((v) => clamp255((v * info.brightness) / BRIGHTNESS_MAX)),
            key.slot * 3
          );
        }
      }
      output.reset(frame);
    } else output.reset();
  }

  async function writeLightInfo({ effect, speed, r, g, b, brightness }: Omit<LightInfo, 'rgb'> & { r: number; g: number; b: number }) {
    await writeLightInfoRaw({ effect, speed, rgb: encodeLogicalRgb([r, g, b]), brightness });
  }

  async function writeLightInfoRaw({ effect, speed, rgb, brightness }: LightInfo) {
    const info = { effect, speed, rgb, brightness };
    const dev = state.device;
    await send(buildLightInfoPacketRaw(info));
    if (dev === state.device) rememberLight(info);
  }

  // Commit the current lighting state to keyboard flash:
  // [SET_KEYBOARD_VALUE, CUSTOM_CHANNEL, SAVE_LAMPLIGHT].
  function buildSaveLightingPacket() {
    return makePacket(SET_KEYBOARD_VALUE, [VENDOR_CUSTOM_CHANNEL, SAVE_LAMPLIGHT]);
  }

  // Read the board's stored per-key colour table (75 slots, linear 15-wide).
  // Key-travel telemetry: GET_KEYBOARD_VALUE, vendor 0x96/0x17, bulk header
  // offset u16be at raw[5..6], count at raw[7], data at raw[8] as u16be per key.
  function buildTripPacket(offset: number, count: number) {
    const payload = [
      VENDOR_CUSTOM_CHANNEL,
      VENDOR_REALTIME_TRIP_BUFFER,
      0,
      0,
      (offset >> 8) & 0xff,
      offset & 0xff,
      count,
    ];
    return makePacket(GET_KEYBOARD_VALUE, payload);
  }

  async function readTripSweep() {
    const values = new Uint16Array(TOTAL_SLOTS);
    for (let off = 0; off < TOTAL_SLOTS; off += TELEMETRY_CHUNK_KEYS) {
      const count = Math.min(TELEMETRY_CHUNK_KEYS, TOTAL_SLOTS - off);
      const reply = await requestReply(
        buildTripPacket(off, count),
        (d) =>
          d[0] === GET_KEYBOARD_VALUE &&
          d[1] === VENDOR_CUSTOM_CHANNEL &&
          d[2] === VENDOR_REALTIME_TRIP_BUFFER,
        300
      );
      for (let i = 0; i < count; i++) {
        const p = 8 + i * 2;
        values[off + i] = (reply[p] << 8) | reply[p + 1];
      }
    }
    return values;
  }

  // Stream a full 75-slot frame as 9 reports of 9 RGB triples (linear, 15-wide).
  async function sendFrame(frame: Uint8Array, gen?: number) {
    const dev = state.device;
    if (!dev || !dev.opened) throw new Error('Keyboard disconnected');
    if (gen !== undefined && gen !== state.streamGen) return;
    const bf = outputGain() / 100;
    const gains = state.gains;
    const wire = new Uint8Array(TOTAL_SLOTS * 3);
    for (let i = 0; i < wire.length; i += 3) {
      wire[i] = applyGain(frame[i] * bf, gains.r);
      wire[i + 1] = applyGain(frame[i + 1] * bf, gains.g);
      wire[i + 2] = applyGain(frame[i + 2] * bf, gains.b);
    }
    // Explicit flash saves use the selected frame even mid-transition.
    if (gen !== undefined) output.mix(wire, performance.now());
    const board = boardFor(dev);
    if (!board || state.protocolVersion !== board.adapter.protocol)
      throw new Error('Unsupported lighting protocol');
    const packets = board.adapter.encodeFrame(wire);
    if (gen !== undefined && gen !== state.streamGen) return;
    await Promise.all(packets.map((pkt) => dev.sendReport(0, pkt)));
    if (state.device === dev) output.remember(wire);
  }

  async function settleInflight() {
    const p = state.inflightSend;
    if (!p) return;
    try {
      await p;
    } catch (_) {
      /* reported elsewhere */
    }
  }

  // ---------------------------------------------------------------- connection

  async function openConfigDevice(devices: HIDDevice[]) {
    for (const d of devices) {
      const board = boardFor(d);
      if (!board) continue;
      let opened = d.opened;
      try {
        if (!opened) await d.open();
        opened = d.opened;
        if (!opened) continue;
        const cols = d.collections || [];
        const hasVendorCollection = cols.some(
          (c) => c.usagePage === board.adapter.usagePage && c.usage === board.adapter.usage
        );
        if (hasVendorCollection || cols.length === 0) {
          return d;
        }
        await d.close();
      } catch (err) {
        // try the next candidate
      }
    }
    return null;
  }

  async function connectDevice(dev: HIDDevice) {
    const profile = boardFor(dev);
    if (!profile) throw new Error('Select a supported MADLIONS keyboard.');
    if (state.device) await disconnectDevice(true);
    if (!dev.opened) await dev.open();
    if (!dev.opened) throw new Error('Could not open the keyboard interface');

    const reconnected = !!state.unplugged;
    state.unplugged = '';
    state.device = dev;
    state.connected = true;
    previewClock.setRunning(false);
    state.smoothBuf = null;
    state.pending = [];
    dev.addEventListener('inputreport', onInputReport);

    let version = null;
    try {
      version = await readProtocolVersion();
    } catch (err) {
      version = null;
    }
    if (state.device !== dev) return;
    state.protocolVersion = version;
    state.writesAllowed = version === profile.adapter.protocol;
    state.protoReason = state.writesAllowed
      ? ''
      : `This driver was verified against protocol v${KNOWN_PROTOCOL_VERSION}; the keyboard reported ${
          version === null ? 'no version' : 'v' + version
        }. Lighting writes require protocol v9.`;

    let info = null;
    try {
      info = await readLightInfo();
    } catch (err) {
      info = null;
    }

    if (state.device !== dev) return;
    if (info) {
      rememberLight({
        effect: info.effect,
        speed: info.speed,
        rgb: info.rawRgb,
        brightness: info.rawBrightness,
      });
      if (!state.hasSavedPrefs) {
        state.brightnessPercent = clamp(Math.round(info.rawBrightness * 100 / BRIGHTNESS_MAX), 0, 100);
        $('brightness').value = String(state.brightnessPercent);
        $('brightnessVal').textContent = state.brightnessPercent + '%';
        refreshRangeFills();
        scheduleSavePrefs();
      }
    }
    previewSelectedStyle();

    const boardName = profile.name;
    if (reconnected) showNotice('Keyboard reconnected', boardName + ' · Lighting unchanged.');
    state.boardName = boardName;
    updateUi();
    redrawPreview();
    document.title = `${boardName} — MADCTRL`;
    const name = dev.productName || boardName;
    const pid = '0x' + dev.productId.toString(16).toUpperCase().padStart(4, '0');
    if (state.writesAllowed) {
      setStatus(`Connected: ${name} (PID ${pid}) · protocol v${version}. Ready.`, 'ok');
      // Reconnect is read-only. Only an explicit playback action takes over from the daemon.
      if (state.bgRunning)
        setStatus(
          'Background lighting is still running. Choose a style or use Run in background to replace it.'
        );
      else if (state.activeTab === 'styles')
        setStatus('Connected. Press play to send the selected style to your keyboard.', 'ok');
    } else {
      setStatus(`Connected: ${name} (PID ${pid}) · ${state.protoReason}`, 'warn');
    }
  }

  async function disconnectDevice(silent = false) {
    output.reset();
    lastLight = null;
    stopPreviewOnly(false);
    if (state.streaming) stopStreaming(true);
    state.frameBusy = false;
    state.inflightSend = null;
    state.smoothBuf = null;
    const dev = state.device;
    state.device = null;
    state.connected = false;
    state.boardName = '';
    state.writesAllowed = false;
    if (typeof document !== 'undefined')
      document.title = pageInfo[readRoute() ?? 'styles'].title;
    state.protocolVersion = null;
    for (const p of state.pending) {
      clearTimeout(p.timer);
      try {
        p.reject(new Error('Disconnected'));
      } catch (_) {
        /* noop */
      }
    }
    state.pending = [];
    updateUi();
    previewSelectedStyle();
    if (dev) {
      try {
        dev.removeEventListener('inputreport', onInputReport);
      } catch (_) {
        /* noop */
      }
      try {
        if (dev.opened) await dev.close();
      } catch (_) {
        /* noop */
      }
    }
    if (!silent) setStatus('');
  }

  // ---------------------------------------------------------------- UI state

  const WRITE_BUTTONS = ['btnSave', 'btnReset'] as const;
  const ICON_PLAY =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const ICON_PAUSE =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>';

  let actionQueue: Promise<unknown> = Promise.resolve();

  function settingsEditable() {
    return !state.connected || state.writesAllowed;
  }

  // A transient HID lock should neither move focus nor apply the disconnected theme.
  function syncActionButton(id: `btn${string}` | 'promptConnect', unavailable: boolean) {
    const button = $(id);
    button.disabled = unavailable;
    if (state.actionBusy && !unavailable) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  }

  function updateBgDirtyUi() {
    const btn = $('btnBackground');
    const note = $('bgDirtyNotice');
    syncActionButton('btnBackgroundStop', !(state.bgRunning || state.previewOnly));
    if (btn) btn.classList.toggle('is-dirty', state.writesAllowed && !!state.bgDirty);
    if (note) note.classList.toggle('hidden', !state.bgDirty || !state.writesAllowed);
  }

  function markBackgroundDirty() {
    if (!state.writesAllowed || !boardFor(state.device)?.background) return;
    if (!(state.bgRunning || state.bgWasRunning)) return;
    if (state.bgDirty) return;
    state.bgDirty = true;
    updateBgDirtyUi();
    showNotice(
      'Background changes pending',
      'Run in background again to keep the new look.',
      'warn'
    );
  }

  function syncSettingsDisabled() {
    const enabled = settingsEditable();
    const ids = [
      'brightness',
      'fps',
      'smoothing',
      'styleSpeed',
      'sharpness',
      'typingDuration',
      'typingIntensity',
      'paletteCount',
      'styleFamily',
      'styleSearch',
      'styleSelect',
      'keepStylePreset',
      'animDirection',
      'styleFamilyBtn',
      'btnPaletteReset',
      'pastePalette', 'applyPalette', 'btnImagePalette',
      'btnOpenSavePreset',
    ] as const;
    for (const id of ids) {
      const el = $(id);
      if (el) el.disabled = !enabled;
    }
    if (typeof document.querySelectorAll === 'function') {
      document
        .querySelectorAll(
          '.pal-hex, #paletteGrid .remove-colour, .style-option, .saved-apply:not([data-animation])'
        )
        .forEach((el) => {
          if ('disabled' in el) el.disabled = !enabled;
        });
      document.querySelectorAll<HTMLButtonElement>('[data-color-target]').forEach((el) => {
        el.disabled = !enabled;
      });
    }
    for (let i = 0; i < 6; i++) {
      const el = $(`pal${i}`);
      if (el) el.disabled = !enabled;
    }
    for (const id of ['gainR', 'gainG', 'gainB', 'btnGainReset'] as const) {
      $(id).disabled = !state.connected || !state.writesAllowed;
    }
    const list = $('styleCustomList');
    if (list) {
      list.classList.toggle('disabled', !enabled);
      list.setAttribute('aria-disabled', enabled ? 'false' : 'true');
    }
    if (!enabled) {
      document.querySelector<HTMLDialogElement>('#imagePalette[open]')?.close();
      closeColorPicker();
      closeCollectionMenu();
    }
  }

  function enqueueAction(task: () => unknown) {
    if (state.actionBusy) return Promise.resolve();
    state.actionBusy = true;
    updateUi();
    const run = actionQueue.then(async () => {
      try {
        return await task();
      } catch (err) {
        setStatus('Action failed: ' + errorMessage(err), 'err');
      } finally {
        state.actionBusy = false;
        updateUi();
      }
    });
    actionQueue = run.catch(() => {
      /* keep queue alive */
    });
    return run;
  }

  let choices: ReturnType<typeof createChoices>;

  function refreshRangeFills() {
    choices?.sync();
    if (typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) => updateRangeFill(el));
  }

  function updateUi() {
    const pill = $('devicePill');
    const connBtn = $('btnConnect');
    const hint = $('connHint');
    const brandModel = $('brandModel');
    if (state.connected && state.device) {
      const board =
        state.boardName || boardFor(state.device)?.name || state.device.productName || 'Keyboard';
      if (pill.textContent !== 'Disconnect') pill.textContent = 'Disconnect';
      if (connBtn) {
        connBtn.setAttribute('aria-pressed', 'true');
        connBtn.title = 'Disconnect ' + board;
      }
      if (hint) hint.textContent = 'Connected';
      if (brandModel) brandModel.textContent = board;
    } else {
      if (pill.textContent !== 'Connect keyboard') pill.textContent = 'Connect keyboard';
      if (connBtn) {
        connBtn.setAttribute('aria-pressed', 'false');
        connBtn.title = 'Connect keyboard';
      }
      if (hint) hint.textContent = 'Disconnected';
      if (brandModel) brandModel.textContent = 'Preview mode';
    }
    for (const id of WRITE_BUTTONS) syncActionButton(id, !state.connected || !state.writesAllowed);
    $('btnStop').disabled = !state.streaming || state.actionBusy;
    const background = state.activeTab === 'animator' || hasStyleControls();
    const supportsDaemon = boardFor(state.device)?.background;
    syncActionButton('btnBackground', !background || !supportsDaemon || !state.writesAllowed);
    $('btnBackground').title = !state.connected
      ? 'Connect a supported keyboard to run in the background'
      : !supportsDaemon
        ? 'Background playback requires a MAD68 HE V2, V2 RGB or V2 Ultra'
        : 'Keep playing after closing the browser';
    $('btnStop').classList.toggle('hidden', !state.streaming);
    $('btnStop').textContent = !showLiveOutput() ? 'Stop style' : state.streamMode === 'animator' ? 'Stop loop' : 'Stop';
    syncActionButton('btnConnect', !('hid' in navigator));
    syncActionButton('promptConnect', false);

    const warn = $('protoWarn');
    if (state.connected && !state.writesAllowed) {
      warn.classList.remove('hidden');
      $('protoWarnText').textContent = state.protoReason;
    } else {
      warn.classList.add('hidden');
    }

    syncStage();
    const ss = $('streamState');
    if (state.activeTab === 'animator') {
      ss.textContent = showLiveOutput() ? 'Loop streaming' : animator.testing ? 'Testing project' :
        animator.playing ? 'Playing loop' : 'Animation editor';
    } else if (state.streaming) {
      const what =
        state.streamMode === 'style'
          ? 'Style'
          : state.streamMode === 'typing'
            ? 'Reactive typing'
            : 'Animation';
      ss.textContent = what + ' streaming';
    } else if (state.previewOnly) {
      ss.textContent = state.paused
        ? 'Live preview paused · daemon running'
        : 'Live preview · daemon running';
    } else {
      ss.textContent = state.connected ? (state.bgRunning ? 'Background active' : 'Ready') : 'Local preview';
    }
    if (!state.streaming && !state.previewOnly) $('fpsMeter').textContent = '';
    $('fpsMeter').hidden = !showLiveOutput();
    const paused = !showLiveOutput() ? animator.paused :
      state.streaming || state.previewOnly
        ? state.paused
        : isLocalStyle()
          ? localPaused
          : state.activeTab === 'animator' && animator.paused;
    if (hasStyleControls() && currentSelectedEntry()?.kind === 'reactive' && !paused)
      ss.textContent = state.connected && !state.streaming && !state.previewOnly ? 'Press play, then type' : 'Type to see the effect';
    if (paused) {
      ss.textContent = 'Paused';
      $('fpsMeter').textContent = '';
    }
    ss.parentElement?.classList.toggle('paused', !!paused);
    const pp = $('btnPlayPause');
    if (pp) {
      const canPlay =
        isLocalStyle() ||
        state.streaming ||
        state.previewOnly ||
        (state.connected && state.writesAllowed && hasStyleControls() && !!state.selectedStyleId);
      pp.disabled = !canPlay || state.actionBusy;
      const showPause = isLocalStyle()
        ? !localPaused
        : (state.streaming || state.previewOnly) && !state.paused;
      const icon = showPause ? 'pause' : 'play';
      if (pp.dataset.icon !== icon) {
        pp.dataset.icon = icon;
        pp.innerHTML = showPause ? ICON_PAUSE : ICON_PLAY;
      }
      const label = isLocalStyle()
        ? localPaused
          ? 'Play preview'
          : 'Pause preview'
        : showPause
          ? state.previewOnly
            ? 'Pause live preview'
            : 'Pause animation'
          : (state.streaming || state.previewOnly) && state.paused
            ? state.previewOnly
              ? 'Resume live preview'
              : 'Resume animation'
            : 'Play selected style';
      pp.title = label;
      pp.setAttribute('aria-label', label);
      pp.setAttribute('aria-pressed', showPause ? 'true' : 'false');
    }
    refreshRangeFills();
    syncColorSwatches();
    syncSettingsDisabled();
    choices?.sync();
    updateBgDirtyUi();
  }

  function updatePaletteUi() {
    const count = state.paletteCount;
    $('paletteGrid').toggleAttribute('data-single', count === 1);
    $('paletteSample').style.background = paletteStrip(state.palette.slice(0, count));
    $('paletteCount').value = String(count);
    choices?.sync();
    for (let i = 0; i < 6; i++) {
      const hex = rgbToHex(state.palette[i]);
      const input = $(`pal${i}`);
      input.value = hex;
      const hexInput = $(`palhex${i}`);
      if (hexInput) hexInput.value = hex;
      const item = input.closest('.pal-item');
      if (item) item.classList.toggle('hidden', i >= count);
    }
    syncColorSwatches();
  }

  // ---------------------------------------------------------------- sharpness / per-style palettes / prefs

  let prefsTimer = 0;

  function applySharpnessInPlace(buf: Uint8Array, amount: number) {
    const s = clamp(Number(amount) || 0, 0, 100) / 100;
    if (s <= 0) return buf;
    const cutoff = s * 70;
    const gain = 1 + s * 1.25;
    for (let i = 0; i < buf.length; i += 3) {
      const r = buf[i],
        g = buf[i + 1],
        b = buf[i + 2];
      const m = Math.max(r, g, b);
      if (m <= cutoff) {
        buf[i] = 0;
        buf[i + 1] = 0;
        buf[i + 2] = 0;
      } else {
        buf[i] = clamp255(r * gain);
        buf[i + 1] = clamp255(g * gain);
        buf[i + 2] = clamp255(b * gain);
      }
    }
    return buf;
  }

  function currentSelectedEntry() {
    return LIBRARY_BY_ID.get(state.selectedStyleId) || null;
  }

  function applyPaletteForStyle(entry: StyleEntry | null) {
    if (!entry) return;
    const custom = state.customPalettes[entry.id];
    const src =
      custom && Array.isArray(custom.colors) && custom.colors.length
        ? custom
        : entry.defaultPalette || { count: 4, colors: PALETTE_DEFAULTS };
    state.paletteCount = clamp(Number(src.count) || 1, 1, 6);
    state.palette = normalizePaletteColors(src.colors);
    updatePaletteUi();
    const nameEl = $('paletteStyleName');
    if (nameEl) {
      nameEl.textContent = `${entry.name} · ${custom ? 'custom palette' : 'default palette'}`;
    }
  }

  function storeCustomPalette() {
    const entry = currentSelectedEntry();
    if (!entry) return;
    $('paletteSample').style.background = paletteStrip(activePalette());
    state.customPalettes[entry.id] = {
      count: state.paletteCount,
      colors: state.palette.map((c) => c.slice()),
    };
    const nameEl = $('paletteStyleName');
    if (nameEl) nameEl.textContent = `${entry.name} · custom palette`;
    scheduleSavePrefs();
  }

  function resetPaletteToDefault() {
    const entry = currentSelectedEntry();
    if (!entry) return;
    delete state.customPalettes[entry.id];
    applyPaletteForStyle(entry);
    scheduleSavePrefs();
    previewSelectedStyle();
  }

  function updateStyleParamDom() {
    $('styleSpeed').value = String(state.styleSpeed);
    $('styleSpeedVal').textContent = Number(state.styleSpeed).toFixed(1) + '×';
    $('sharpness').value = String(Math.round(state.sharpness));
    $('sharpnessVal').textContent = String(Math.round(state.sharpness));
    $('typingDuration').value = String(state.typingDuration);
    $('typingDurationVal').textContent = Number(state.typingDuration).toFixed(2) + ' s';
    $('typingIntensity').value = String(Math.round(state.typingIntensity * 100));
    $('typingIntensityVal').textContent = Math.round(state.typingIntensity * 100) + '%';
  }

  function applyStyleDefaultsForEntry(entry: StyleEntry | null) {
    if (!entry) return;
    const ov = state.styleOverrides[entry.id] || {};
    const speed = Number.isFinite(ov.speed) ? ov.speed : entry.defaultSpeed;
    state.styleSpeed = clamp(Number(speed) || 1, 0.1, 3);
    state.animSpeed = state.styleSpeed;
    const sharp = Number.isFinite(ov.sharpness) ? ov.sharpness : entry.defaultSharpness;
    state.sharpness = clamp(finite(sharp) ? sharp : 35, 0, 100);
    const dur = Number.isFinite(ov.duration) ? ov.duration : entry.defaultDuration;
    state.typingDuration = clamp(finite(dur) ? dur : 0.65, 0.15, 1.5);
    const inten = Number.isFinite(ov.intensity) ? ov.intensity : entry.defaultIntensity;
    state.typingIntensity = clamp(finite(inten) ? inten : 1, 0.2, 1.5);
    const bright = Number.isFinite(ov.brightness)
      ? ov.brightness
      : (entry.defaultBrightness ?? 100);
    state.brightnessPercent = clamp(Number(bright), 0, 100);
    $('brightness').value = String(Math.round(state.brightnessPercent));
    $('brightnessVal').textContent = Math.round(state.brightnessPercent) + '%';
    updateStyleParamDom();
  }

  function storeStyleOverride(key: keyof Overrides, value: number) {
    const entry = currentSelectedEntry();
    if (!entry) return;
    const ov = state.styleOverrides[entry.id] || {};
    ov[key] = value;
    state.styleOverrides[entry.id] = ov;
    scheduleSavePrefs();
  }

  const previewPulses: Pulse[] = [];
  function renderEntryFrame(entry: StyleEntry | null, timeSec: number) {
    const tmp = new Uint8Array(TOTAL_SLOTS * 3);
    if (!entry) return tmp;
    if (entry.kind === 'generated') {
      renderGeneratedStyle(tmp, timeSec, entry.style, state.styleSpeed);
    } else if (entry.kind === 'anim') {
      const prev = state.animMode;
      state.animMode = entry.mode;
      renderAnimation(tmp, timeSec);
      state.animMode = prev;
    } else {
      const base = new Uint8Array(TOTAL_SLOTS * 3);
      const prevReactive = state.activeReactive;
      const prevDuration = state.typingDuration;
      state.activeReactive = entry.reactive;
      state.typingDuration = parseFloat($('typingDuration').value) || state.typingDuration;
      renderReactiveFrame(tmp, timeSec, previewPulses, base, entry.reactive);
      state.activeReactive = prevReactive;
      state.typingDuration = prevDuration;
    }
    return applySharpnessInPlace(tmp, state.sharpness);
  }

  let libraryMigrated = false;
  function serializePrefs() {
    return {
      version: 2,
      theme: state.theme,
      brightnessPercent: state.brightnessPercent,
      loopBrightnessPercent: loopGain(),
      sharpness: state.sharpness,
      smoothing: state.smoothing,
      targetFps: state.targetFps,
      gains: { ...state.gains },
      gainsVersion: GAINS_VERSION,
      paletteCount: state.paletteCount,
      palette: state.palette.map((c) => c.slice()),
      customPalettes: state.customPalettes,
      styleOverrides: state.styleOverrides,
      keepStylePreset: state.keepStylePreset,
      selectedStyleId: state.selectedStyleId,
      styleFamilyFilter: state.styleFamilyFilter,
      styleSpeed: state.styleSpeed,
      animDirection: state.animDirection,
      lightingDepth: state.lightingDepth,
      typingDuration: state.typingDuration,
      typingIntensity: state.typingIntensity,
      activeTab: state.activeTab,
      savedPresets: libraryMigrated ? undefined : state.savedPresets,
    };
  }

  function savePrefsNow() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(serializePrefs()));
    } catch (_) {
      /* storage may be unavailable */
    }
  }

  function scheduleSavePrefs() {
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(savePrefsNow, 120);
  }

  function applyStoredPrefs(prefs: Record<string, unknown>) {
    if (!prefs) return false;
    if (prefs.theme === 'dark' || prefs.theme === 'light') state.theme = prefs.theme;
    if (isRecord(prefs.gains)) {
      const loaded = {
        r: prefs.gains.r !== undefined ? Number(prefs.gains.r) : DEFAULT_GAINS.r,
        g: prefs.gains.g !== undefined ? Number(prefs.gains.g) : DEFAULT_GAINS.g,
        b: prefs.gains.b !== undefined ? Number(prefs.gains.b) : DEFAULT_GAINS.b,
      };
      const ver = finite(prefs.gainsVersion) ? prefs.gainsVersion : 1;
      const legacyNeutral =
        ver < GAINS_VERSION &&
        Math.abs(loaded.r - 1) < 1e-6 &&
        Math.abs(loaded.g - 1) < 1e-6 &&
        Math.abs(loaded.b - 1) < 1e-6;
      const legacyPink =
        ver < GAINS_VERSION &&
        Math.abs(loaded.r - 1) < 1e-6 &&
        Math.abs(loaded.g - 0.23) < 0.01 &&
        Math.abs(loaded.b - 0.27) < 0.01;
      state.gains = legacyNeutral || legacyPink ? { ...DEFAULT_GAINS } : loaded;
    }
    if (finite(prefs.brightnessPercent))
      state.brightnessPercent = clamp(prefs.brightnessPercent, 0, 100);
    if (finite(prefs.loopBrightnessPercent))
      setLoopGain(clamp(prefs.loopBrightnessPercent, 0, 100));
    if (finite(prefs.sharpness)) state.sharpness = clamp(prefs.sharpness, 0, 100);
    if (finite(prefs.smoothing)) state.smoothing = clamp(prefs.smoothing, 0, 90);
    if (finite(prefs.targetFps) && finite(prefs.version) && prefs.version >= 2) {
      state.targetFps = clamp(prefs.targetFps, 15, 90);
    } else {
      state.targetFps = 60;
    }
    if (finite(prefs.paletteCount)) state.paletteCount = clamp(prefs.paletteCount, 1, 6);
    if (Array.isArray(prefs.palette) && prefs.palette.length) {
      state.palette = normalizePaletteColors(prefs.palette);
    }
    state.customPalettes = readPalettes(prefs.customPalettes);
    state.styleOverrides = readOverrides(prefs.styleOverrides);
    state.keepStylePreset = prefs.keepStylePreset === true;
    if (typeof prefs.selectedStyleId === 'string' && LIBRARY_BY_ID.has(prefs.selectedStyleId)) {
      state.selectedStyleId = prefs.selectedStyleId;
    }
    const validFilters = new Set([
      'all',
      'top',
      'popular',
      'unique',
      'curated',
      'reactive',
      ...STYLE_FAMILIES.map((f) => f.id),
    ]);
    if (typeof prefs.styleFamilyFilter === 'string' && validFilters.has(prefs.styleFamilyFilter)) {
      state.styleFamilyFilter = prefs.styleFamilyFilter;
    }
    if (finite(prefs.styleSpeed)) state.styleSpeed = clamp(prefs.styleSpeed, 0.1, 3);
    if (
      typeof prefs.animDirection === 'string' &&
      ['lr', 'rl', 'tb', 'bt'].includes(prefs.animDirection)
    ) {
      state.animDirection = prefs.animDirection;
    }
    if (validDepth(prefs.lightingDepth)) state.lightingDepth = prefs.lightingDepth;
    if (finite(prefs.typingDuration))
      state.typingDuration = clamp(prefs.typingDuration, 0.15, 1.5);
    if (finite(prefs.typingIntensity))
      state.typingIntensity = clamp(prefs.typingIntensity, 0.2, 1.5);
    if (
      prefs.activeTab === 'styles' || prefs.activeTab === 'saved' || prefs.activeTab === 'animator'
    ) {
      state.activeTab = prefs.activeTab;
    }
    if (Array.isArray(prefs.savedPresets)) state.savedPresets = readPresets(prefs.savedPresets);
    state.hasSavedPrefs = true;
    return true;
  }

  function syncPrefsToDom() {
    $('brightness').value = String(state.brightnessPercent);
    $('brightnessVal').textContent = Math.round(state.brightnessPercent) + '%';
    $('sharpness').value = String(state.sharpness);
    $('sharpnessVal').textContent = String(Math.round(state.sharpness));
    $('fps').value = String(state.targetFps);
    $('fpsVal').textContent = Math.round(state.targetFps) + ' fps';
    $('smoothing').value = String(state.smoothing);
    $('smoothingVal').textContent = Math.round(state.smoothing) + '%';
    $('keepStylePreset').checked = !!state.keepStylePreset;
    $('gainR').value = String(state.gains.r);
    $('gainG').value = String(state.gains.g);
    $('gainB').value = String(state.gains.b);
    $('gainRVal').textContent = Number(state.gains.r).toFixed(2);
    $('gainGVal').textContent = Number(state.gains.g).toFixed(2);
    $('gainBVal').textContent = Number(state.gains.b).toFixed(2);
    $('animDirection').value = state.animDirection;
    $('styleSpeed').value = String(state.styleSpeed);
    $('styleSpeedVal').textContent = Number(state.styleSpeed).toFixed(1) + '×';
    $('typingDuration').value = String(state.typingDuration);
    $('typingDurationVal').textContent = Number(state.typingDuration).toFixed(2) + ' s';
    $('typingIntensity').value = String(Math.round(state.typingIntensity * 100));
    $('typingIntensityVal').textContent = Math.round(state.typingIntensity * 100) + '%';
  }

  function updateTabVisibility() {
    const isStyles = hasStyleControls();
    const editing = state.activeTab === 'animator';
    $('timeline').classList.toggle('hidden', !editing);
    if (!$('loopGain').textContent) setLoopGain(state.brightnessPercent);
    document.querySelector('.adjustments')?.classList.toggle('hidden', editing);
    $('styleControls').classList.toggle('hidden', !isStyles);
    document.querySelector('[data-section="palette"]')?.classList.toggle('hidden', !isStyles);
    const fragment = location.hash.slice(1);
    const valid =
      fragment === 'device' || fragment === 'calibration' || (fragment === 'palette' && isStyles);
    showSection(valid && !editing && !state.tourActive ? fragment : 'controls', false);
    syncStage();
    if (!showLiveOutput() || (!state.previewOnly && !state.streaming)) previewSelectedStyle();
    else redrawPreview();
  }

  function applyActiveTabUi() {
    const tabs = document.querySelectorAll<HTMLElement>('.tab[data-tab]');
    const panels = document.querySelectorAll<HTMLElement>('.tab-panel');
    tabs.forEach((t) => {
      const on = t.dataset.tab === state.activeTab;
      t.id = 'mode-' + t.dataset.tab;
      t.setAttribute('aria-controls', 'tab-' + t.dataset.tab);
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.setAttribute('tabindex', on ? '0' : '-1');
    });
    panels.forEach((p) => {
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', 'mode-' + p.id.slice(4));
      p.classList.toggle('active', p.id === 'tab-' + state.activeTab);
    });
    updateTabVisibility();
  }

  // ---------------------------------------------------------------- preview canvas

  const canvas = $('preview');
  const previewLayouts = createPreviewLayouts(KEYS);
  let visibleLayout: (typeof previewLayouts)[keyof typeof previewLayouts] = previewLayouts['68'];
  function syncDevicePrompt() {
    const available = !!navigator.hid;
    const editing = state.activeTab === 'animator';
    const manual = !state.connected && !editing;
    const layout = manual ? $('previewLayout').value : '68';
    visibleLayout = layout === '60' || layout === '75' || layout === '100' ? previewLayouts[layout] : previewLayouts['68'];
    canvas.dataset.layout = layout;
    canvas.setAttribute(
      'aria-label',
      (state.boardName || visibleLayout.keys.length + '-key') + ' lighting preview'
    );
    $('devicePrompt').hidden = state.connected;
    $('layoutPicker').hidden = !manual;
    $('devicePrompt').dataset.mode = state.unplugged ? 'unplugged' : 'local';
    const heading = !available ? 'WebHID unavailable' : state.unplugged ? 'Keyboard unplugged' : 'Preview mode';
    const detail = !available
      ? 'Use Chrome or Edge over HTTPS or localhost.'
      : state.unplugged
        ? state.unplugged + ' disconnected. Your edits are still here.'
        : editing
          ? 'Edit 68 keys locally or connect for live output.'
          : 'Connect a supported MADLIONS keyboard to send lighting.';
    if ($('promptHeading').textContent !== heading) $('promptHeading').textContent = heading;
    if ($('promptDetail').textContent !== detail) $('promptDetail').textContent = detail;
    $('promptConnect').textContent =
      !available ? 'Setup guide' : state.unplugged ? 'Reconnect' : 'Connect';
  }
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas rendering is unavailable');
  const ctx = context;
  const drawDots = createDotField($('dotField'), canvas, KEYS, (points, output, seconds) => {
    const live = showLiveOutput() && (state.streaming || state.previewOnly);
    const entry = currentSelectedEntry();
    const mode = live ? state.streamMode : hasStyleControls() ? entry?.kind : null;
    const style = live ? state.activeStyle : entry?.kind === 'generated' ? entry.style : null;
    const animation = live ? state.animMode : entry?.kind === 'anim' ? entry.mode : null;
    // Snake paths use physical slots, so project those from the actual RGB frame.
    if ((mode === 'generated' || mode === 'style') && style && style.family !== 'snakes') {
      renderGeneratedStyle(output, seconds, style, state.styleSpeed, points);
    } else if (mode === 'anim' && animation && animation !== 'snake') {
      renderAnimation(output, seconds, points, animation);
    } else return false;
    return true;
  });
  const display = createDisplayBlend(paintKeyboard, drawDots);
  const drawPreviewFrame = display.show;
  const animator = createAnimator(
    KEYS,
    (frame) => drawPreviewFrame(frame, loopGain() / 100),
    updateRangeFill,
    updateUi,
    display.transition,
    renderPerformance,
    markBackgroundDirty
  );

  function fitCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(320, canvas.clientWidth);
    const w = Math.round(cssW * dpr);
    const h = Math.round(w * (330 / 960));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    redrawPreview();
  }

  function roundRectPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    if (typeof c.roundRect === 'function') {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      return;
    }
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  const slotCodes = new Map(Object.entries(CODE_TO_SLOT).reverse().map(([code, slot]) => [slot, code]));
  const travel = createKeyTravel(() => display.redraw(), prefersReducedMotion);
  function paintKeyboard(frame: Uint8Array | null, brightnessFactor: number) {
    const now = performance.now();
    const nativeLayout = visibleLayout === previewLayouts['68'];
    const telemetry = !focusedStudio() && nativeLayout && state.streaming && usesTyping() && !state.telemetryDisabled && !state.paused;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (!frame) return;

    const padX = W * 0.018;
    const padY = H * 0.055;
    const unitW = (W - padX * 2) / visibleLayout.width;
    const unitH = (H - padY * 2) / visibleLayout.height;
    const inset = Math.min(unitW, unitH) * 0.035;
    const depth = Math.max(2, unitH * 0.12);
    const fontPx = Math.max(8, Math.min(unitH * 0.285, unitW * 0.36));

    const rowFaces = new Map<number, CanvasGradient>();
    for (const k of visibleLayout.keys) {
      const idx = k.slot * 3;
      const lr = clamp255(frame[idx] * brightnessFactor);
      const lg = clamp255(frame[idx + 1] * brightnessFactor);
      const lb = clamp255(frame[idx + 2] * brightnessFactor);
      const lit = Math.max(lr, lg, lb);

      const x = padX + k.x0 * (W - padX * 2) + inset;
      const y = padY + k.y0 * (H - padY * 2) + inset;
      const w = (k.x1 - k.x0) * (W - padX * 2) - inset * 2;
      const h = (k.y1 - k.y0) * (H - padY * 2) - inset * 2;
      const radius = Math.min(unitW, unitH) * 0.14;
      const sideW = Math.max(1.25, unitW * 0.078);

      // Translucent skirt and a narrow bevel. Keep wide keys on the same bevel as 1U.
      const glow = 'rgb(' + lr + ',' + lg + ',' + lb + ')';
      if (lit > 8) {
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = glow;
        ctx.fillRect(x - inset, y - inset, w + inset * 2, h + inset * 2);
        ctx.globalAlpha = 1;
      }
      roundRectPath(ctx, x, y, w, h, radius);
      ctx.fillStyle =
        'rgb(' + (14 + lr * 0.86) + ',' + (15 + lg * 0.86) + ',' + (17 + lb * 0.86) + ')';
      ctx.fill();
      const slot = 'pressSlot' in k ? k.pressSlot : k.slot;
      const code = ('code' in k ? k.code : undefined) ?? (slot === undefined ? undefined : slotCodes.get(slot));
      const pressed = telemetry && state.held[k.slot] ? 1 : code ? travel.depth(code, now) : 0;
      if (pressed) {
        ctx.save();
        if (!prefersReducedMotion()) ctx.translate(0, depth * .8 * pressed);
      }
      const topH = h - depth;
      const faceId = y + (topH > unitH ? H : 0);
      let face = rowFaces.get(faceId);
      if (!face) {
        face = ctx.createLinearGradient(0, y, 0, y + topH);
        face.addColorStop(0, '#48494c');
        face.addColorStop(0.09, '#35363a');
        face.addColorStop(0.8, '#212226');
        face.addColorStop(1, '#2d2e33');
        rowFaces.set(faceId, face);
      }
      roundRectPath(ctx, x + sideW, y + 1, w - sideW * 2, topH - 1, radius * 0.82);
      ctx.fillStyle = face;
      ctx.fill();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(0.75, unitW * 0.014);
      if (pressed) {
        ctx.fillStyle = 'rgba(255,255,255,' + .25 * pressed + ')';
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,' + (.24 + .66 * pressed) + ')';
      ctx.stroke();

      // Legends: bold condensed white; dual legends = shift symbol top-left, base bottom-right.
      ctx.fillStyle = 'rgba(248,247,243,0.95)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cLeft = x + sideW;
      const topFaceW = w - sideW * 2;
      if (k.label && k.shift) {
        const mainPx = fontPx * 0.98;
        const shiftPx = fontPx * 0.7;
        ctx.font = `700 ${mainPx}px "Barlow Semi Condensed", "Barlow", "Segoe UI", sans-serif`;
        ctx.fillText(k.label, cLeft + topFaceW * 0.69, y + topH * 0.66);
        ctx.font = `600 ${shiftPx}px "Barlow Semi Condensed", "Barlow", "Segoe UI", sans-serif`;
        ctx.fillStyle = 'rgba(248,247,243,0.88)';
        ctx.fillText(k.shift, cLeft + topFaceW * 0.31, y + topH * 0.34);
      } else if (k.label) {
        const isArrow = k.label === '←' || k.label === '↑' || k.label === '↓' || k.label === '→';
        const labelPx = isArrow ? fontPx * 1.28 : fontPx;
        ctx.font = `700 ${labelPx}px "Barlow Semi Condensed", "Barlow", "Segoe UI", sans-serif`;
        ctx.fillText(k.label, x + w / 2, y + 0.5 + (topH - 1) / 2 + labelPx * 0.02);
      }
      if (pressed) ctx.restore();
    }
  }

  function loopGain() { return Number($('loopBrightness').value); }
  function setLoopGain(value: number) {
    $('loopBrightness').value = String(value);
    $('loopGain').textContent = Math.round(value) + '%';
    updateRangeFill($('loopBrightness'));
  }
  function outputGain() {
    return state.streaming && state.streamMode === 'animator' ? loopGain() : state.brightnessPercent;
  }
  function showLiveOutput() {
    return state.activeTab !== 'animator' || (state.streaming && state.streamMode === 'animator');
  }
  function previewFrame() {
    if (!showLiveOutput()) return animator.frame;
    return state.streaming || state.previewOnly ? state.lastFrame : state.browseFrame || state.lastFrame;
  }
  function redrawPreview() {
    if (state.activeTab === 'animator' && !showLiveOutput()) return animator.redraw();
    drawPreviewFrame(previewFrame(), outputGain() / 100);
  }

  // ---------------------------------------------------------------- streaming engine

  function ensureWritable() {
    if (!state.connected) {
      setStatus('Connect your keyboard first.', 'err');
      return false;
    }
    if (!state.writesAllowed) {
      setStatus(
        'Writes are disabled for this protocol version. Reconnect a supported keyboard.',
        'err'
      );
      return false;
    }
    return true;
  }

  // Background tick worker: requestAnimationFrame stops completely when the tab
  // is hidden, so the stream is clocked by a dedicated Worker timer instead.
  const TICK_WORKER_SRC = `
let timer = null;
self.onmessage = function (e) {
  const d = e.data || {};
  if (d.type === 'start') {
    if (timer) clearInterval(timer);
    // High-frequency ticker; main thread paces frames to the chosen FPS.
    timer = setInterval(function () { self.postMessage(0); }, 6);
  } else if (d.type === 'stop') {
    if (timer) clearInterval(timer);
    timer = null;
  }
};`;

  function ensureTickWorker() {
    if (state.tickWorker) return state.tickWorker;
    try {
      const blob = new Blob([TICK_WORKER_SRC], { type: 'text/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch (_) {
          /* noop */
        }
      }, 1500);
      worker.onmessage = () => tickLoop();
      state.tickWorker = worker;
    } catch (_) {
      state.tickWorker = null;
    }
    return state.tickWorker;
  }

  function startTicking() {
    const worker = ensureTickWorker();
    if (worker) {
      worker.postMessage({ type: 'start', fps: state.targetFps });
    } else {
      if (state.fallbackTimer) clearInterval(state.fallbackTimer);
      state.fallbackTimer = setInterval(() => tickLoop(), Math.max(8, 1000 / state.targetFps));
    }
  }

  function stopTicking() {
    if (state.tickWorker) {
      try {
        state.tickWorker.postMessage({ type: 'stop' });
      } catch (_) {
        /* noop */
      }
    }
    if (state.fallbackTimer) {
      clearInterval(state.fallbackTimer);
      state.fallbackTimer = 0;
    }
  }

  function tickLoop() {
    if (state.streaming) streamTick();
    else if (state.previewOnly) previewTick();
  }

  function beginBackgroundPreview() {
    const entry = LIBRARY_BY_ID.get(state.selectedStyleId);
    if (!entry) return;
    state.previewOnly = true;
    state.paused = false;
    state.pauseStarted = 0;
    state.previewPauseStarted = 0;
    state.streamMode =
      entry.kind === 'anim' ? 'anim' : entry.kind === 'reactive' ? 'typing' : 'style';
    if (entry.kind === 'anim') {
      state.animMode = entry.mode;
      state.animDirection = $('animDirection').value || state.animDirection;
    } else if (entry.kind === 'reactive') {
      state.activeReactive = entry.reactive;
    } else {
      state.activeStyle = entry.style;
    }
    state.previewStart = performance.now();
    state.lastPreviewTs = 0;
    state.fpsFrames = 0;
    state.fpsStamp = performance.now();
    state.frameBuf = new Uint8Array(TOTAL_SLOTS * 3);
    state.smoothBuf = null;
    state.typingPulses = [];
    state.typingOverlay.fill(0);
    state.lastTrigger.fill(-999);
    startTicking();
    updateUi();
  }

  function stopPreviewOnly(update = true) {
    if (!state.previewOnly) return;
    state.previewOnly = false;
    state.paused = false;
    state.previewPauseStarted = 0;
    if (!state.streaming) stopTicking();
    if (update && !state.actionBusy) {
      if ($('fpsMeter')) $('fpsMeter').textContent = '— fps';
      updateUi();
    }
  }

  // Keep the fractional part of the worker interval, but don't replay a backlog after a stall.
  function nextTick(last: number, now: number, interval: number) {
    return !last || now - last >= 2 * interval ? now : last + interval;
  }
  function previewTick() {
    if (!state.previewOnly || state.paused) return;
    const nowMs = performance.now();
    const interval = 1000 / state.targetFps;
    if (state.lastPreviewTs && nowMs - state.lastPreviewTs < interval - 1) return;
    state.lastPreviewTs = nextTick(state.lastPreviewTs, nowMs, interval);
    const t = (nowMs - state.previewStart) / 1000;
    let frame;
    try {
      frame = renderCurrentFrame(t);
    } catch (_) {
      return;
    }
    if (!frame) return;
    state.lastFrame = frame.slice();
    if (!document.hidden && showLiveOutput()) drawPreviewFrame(frame, outputGain() / 100, t);
    state.fpsFrames++;
    const elapsed = nowMs - state.fpsStamp;
    if (elapsed >= 500) {
      const fps = (state.fpsFrames * 1000) / elapsed;
      if ($('fpsMeter')) $('fpsMeter').textContent = `Preview ${fps.toFixed(1)} fps`;
      state.fpsFrames = 0;
      state.fpsStamp = nowMs;
    }
  }

  function stopStreaming(silent = false) {
    state.streaming = false;
    state.paused = false;
    state.pauseStarted = 0;
    state.streamGen++;
    state.frameBusy = false;
    state.typingPulses = [];
    state.held.fill(0);
    stopTicking();
    if (!silent || !state.actionBusy) updateUi();
    if (!silent) {
      setStatus(
        'Animation stopped. The keyboard is holding the last frame — choose another style or press Reset lighting.'
      );
    }
  }

  async function beginStream(mode: StreamMode) {
    if (!ensureWritable()) {
      updateUi();
      return false;
    }
    const device = state.device;
    await settleInflight();
    if (state.device !== device || !state.writesAllowed) return false;
    try {
      if (lastLight?.effect !== 1 || lastLight.brightness !== BRIGHTNESS_MAX)
        await writeLightInfo({
          effect: 1,
          speed: 128,
          r: 255,
          g: 255,
          b: 255,
          brightness: BRIGHTNESS_MAX,
        });
    } catch (err) {
      setStatus('Could not enter per-key mode: ' + errorMessage(err), 'err');
      updateUi();
      return false;
    }

    if (state.device !== device || !state.writesAllowed) return false;
    output.begin(prefersReducedMotion());
    state.streamGen++;
    state.previewOnly = false;
    state.streamMode = mode;
    state.streaming = true;
    state.paused = false;
    state.pauseStarted = 0;
    state.frameBusy = false;
    state.lastFrameTs = 0;
    state.streamStart = performance.now();
    state.fpsFrames = 0;
    state.fpsStamp = performance.now();
    state.assertCounter = 0;
    state.frameBuf = new Uint8Array(TOTAL_SLOTS * 3);
    state.smoothBuf = null;
    state.browseFrame = null;
    state.typingPulses = [];
    state.typingOverlay.fill(0);
    state.held.fill(0);
    state.lastTrigger.fill(-999);
    if (!usesTyping()) state.tripBaseline.fill(0);
    state.pollPrimed = false;
    state.pollBusy = false;
    state.pollFails = 0;
    state.lastPollAt = 0;
    state.telemetryDisabled = false;

    updateUi();
    startTicking();
    return true;
  }

  function streamTick() {
    if (!state.streaming || state.paused) return;
    if (usesTyping()) maybePollTelemetry();
    if (state.frameBusy) return;

    const nowMs = performance.now();
    const interval = 1000 / state.targetFps;
    if (state.lastFrameTs && nowMs - state.lastFrameTs < interval - 1) return;

    const gen = state.streamGen;
    state.frameBusy = true;
    state.lastFrameTs = nextTick(state.lastFrameTs, nowMs, interval);
    const t = (nowMs - state.streamStart) / 1000;

    let frame;
    try {
      frame = renderCurrentFrame(t);
    } catch (err) {
      state.frameBusy = false;
      setStatus('Render error: ' + errorMessage(err), 'err');
      stopStreaming(true);
      return;
    }
    if (!frame) {
      state.frameBusy = false;
      return;
    }

    state.lastFrame = frame.slice();
    if (!document.hidden && showLiveOutput()) drawPreviewFrame(frame, outputGain() / 100, t);

    const p = sendFrame(frame, gen);
    state.inflightSend = p;
    p.then(() => {
      if (gen !== state.streamGen) return;
      state.frameBusy = false;
      state.inflightSend = null;
      countFps();
    }).catch((err) => {
      if (gen !== state.streamGen) return;
      state.frameBusy = false;
      state.inflightSend = null;
      if (!state.streaming) return;
      setStatus('HID write failed: ' + errorMessage(err) + ' — stopping.', 'err');
      stopStreaming(true);
    });
  }

  function countFps() {
    state.fpsFrames++;
    const now = performance.now();
    const elapsed = now - state.fpsStamp;
    if (elapsed >= 500) {
      const fps = (state.fpsFrames * 1000) / elapsed;
      $('fpsMeter').textContent = `${fps.toFixed(1)} / ${state.targetFps} fps`;
      state.fpsFrames = 0;
      state.fpsStamp = now;
    }
    // Periodically re-assert per-key Customization mode so the official hub or
    // another app switching effects does not leave our frames hidden.
    state.assertCounter++;
    const every = Math.max(15, Math.round(state.targetFps * 1.5));
    if (state.assertCounter >= every) {
      state.assertCounter = 0;
      if (state.streaming && state.connected && state.writesAllowed) {
        writeLightInfo({
          effect: 1,
          speed: 128,
          r: 255,
          g: 255,
          b: 255,
          brightness: BRIGHTNESS_MAX,
        }).catch(() => {
          /* next frame will retry */
        });
      }
    }
  }

  function pauseStreaming() {
    if (!state.streaming || state.paused) return;
    state.paused = true;
    state.pauseStarted = performance.now();
    stopTicking();
    updateUi();
    setStatus('Paused on the last frame. Press play to resume.');
  }

  function resumeStreaming() {
    if (!state.streaming || !state.paused) return;
    if (state.pauseStarted) {
      state.streamStart += performance.now() - state.pauseStarted;
      state.pauseStarted = 0;
    }
    state.paused = false;
    state.lastFrameTs = 0;
    startTicking();
    updateUi();
    setStatus('Animation resumed.', 'ok');
  }

  function togglePlayPause() {
    if (state.streaming) {
      if (state.paused) resumeStreaming();
      else pauseStreaming();
      return;
    }
    if (state.previewOnly) {
      if (state.paused) {
        if (state.previewPauseStarted) {
          state.previewStart += performance.now() - state.previewPauseStarted;
          state.previewPauseStarted = 0;
        }
        state.paused = false;
        state.lastPreviewTs = 0;
        startTicking();
        updateUi();
        setStatus('Live preview resumed. Background daemon keeps running on the keyboard.', 'ok');
      } else {
        state.paused = true;
        state.previewPauseStarted = performance.now();
        stopTicking();
        updateUi();
        setStatus('Live preview paused. Background daemon keeps running on the keyboard.');
      }
      return;
    }
    if (state.connected && state.writesAllowed && hasStyleControls() && state.selectedStyleId) {
      autoPlaySelected();
    } else {
      setStatus('Choose a style in Style library to play.', 'err');
    }
  }

  function applyFrameSmoothing(buf: Uint8Array) {
    const s = clamp(Number(state.smoothing) || 0, 0, 90) / 100;
    if (s <= 0) return buf;
    if (!state.smoothBuf || state.smoothBuf.length !== buf.length) {
      state.smoothBuf = new Float32Array(buf.length);
      for (let i = 0; i < buf.length; i++) state.smoothBuf[i] = buf[i];
      return buf;
    }
    const prev = state.smoothBuf;
    for (let i = 0; i < buf.length; i++) {
      const v = prev[i] * s + buf[i] * (1 - s);
      state.smoothBuf[i] = buf[i];
      buf[i] = clamp255(v);
    }
    return buf;
  }

  function renderCurrentFrame(t: number) {
    let buf;
    if (state.streamMode === 'animator') {
      const frame = animator.sample(t);
      return interactive(animator.sequence) ? renderPerformance(frame, t, state.typingPulses, animator.sequence) : frame;
    }
    if (state.streamMode === 'typing') buf = renderTyping(state.frameBuf, t);
    else if (state.streamMode === 'style' && state.activeStyle) {
      buf = renderGeneratedStyle(state.frameBuf, t, state.activeStyle, state.styleSpeed);
    } else buf = renderAnimation(state.frameBuf, t);
    buf = applyFrameSmoothing(buf);
    return applySharpnessInPlace(buf, state.sharpness);
  }

  // ---------------------------------------------------------------- reactive typing overlay

  function usesTyping() {
    return (
      state.streamMode === 'typing' ||
      (state.streamMode === 'animator' && interactive(animator.sequence))
    );
  }

  function maybePollTelemetry() {
    if (focusedStudio() || !usesTyping() || state.pollBusy || state.telemetryDisabled) return;
    const now = performance.now();
    if (now - state.lastPollAt < 38) return;
    state.lastPollAt = now;
    state.pollBusy = true;
    pollTelemetryOnce()
      .catch(() => {
        /* handled inside */
      })
      .finally(() => {
        state.pollBusy = false;
      });
  }

  async function pollTelemetryOnce() {
    const generation = state.streamGen;
    let values;
    try {
      values = await readTripSweep();
    } catch (err) {
      if (generation !== state.streamGen) return;
      state.pollFails++;
      if (state.pollFails >= 3 && !state.telemetryDisabled) {
        state.telemetryDisabled = true;
        updateTypingInfo(
          'Key telemetry is not answering — using in-page key events as a fallback (keep this tab focused).'
        );
      }
      return;
    }
    state.pollFails = 0;
    if (focusedStudio() || generation !== state.streamGen || !state.streaming || state.paused || !usesTyping()) return;

    if (!state.pollPrimed) {
      for (const k of KEYS) state.held[k.slot] = 0;
      state.pollPrimed = true;
      updateTypingInfo(null);
      return;
    }

    const tNow = (performance.now() - state.streamStart) / 1000;
    for (const k of KEYS) {
      const baseline = state.tripBaseline[k.slot] || 0;
      const value = values[k.slot];
      const delta = value > baseline ? value - baseline : 0;
      const pressed = delta >= state.lightingDepth;
      if (pressed && !state.held[k.slot]) {
        triggerKey(k.slot, tNow);
        state.held[k.slot] = 1;
      } else if (!pressed && delta <= state.lightingDepth - RELEASE_GAP) {
        state.held[k.slot] = 0;
      }
    }
  }

  function triggerKey(slot: number, tNow: number) {
    if ((!state.streaming && !state.previewOnly) || !usesTyping()) return;
    const key = KEY_BY_SLOT.get(slot);
    if (!key) return;
    if (tNow - state.lastTrigger[slot] < .015) return;
    state.lastTrigger[slot] = tNow;
    state.typingPulses.push({
      slot,
      r: key.r,
      c: key.c,
      start: tNow,
    });
    if (state.typingPulses.length > KEYS.length) state.typingPulses.shift();
  }

  function pulseShape(local: number, D: number, rise = 0.06, fallPow = 1.7) {
    if (local < 0 || local > D) return 0;
    const r = Math.min(1, local / rise);
    const fall = Math.pow(Math.max(0, 1 - (local - rise) / (D - rise)), fallPow);
    return r * fall;
  }

  function reactiveHit(kernel: string, P: ReactiveParams, k: Point, p: Pulse, age: number, D: number) {
    const dc = k.c - p.c;
    const dr = k.r - p.r;
    const dy = dr * 0.9;
    const adc = Math.abs(dc);
    const adr = Math.abs(dr);
    const distR = Math.sqrt(dc * dc + dy * dy);
    let inten = 0;
    let phase = 0;

    switch (kernel) {
      case 'cross': {
        let dist = -1;
        if (dr === 0 && dc === 0) dist = 0;
        else if (dr === 0) dist = adc;
        else if (dc === 0) dist = adr * 1.15;
        else return null;
        const cellDelay = D * (P.cellDelay ?? 0.045);
        const local = age - dist * cellDelay;
        inten = pulseShape(local, D, P.rise ?? 0.06, P.fallPow ?? 1.7);
        if (P.echo) {
          inten = Math.max(inten, pulseShape(local - D * 0.42, D * 0.62, 0.05, 2.0) * 0.72);
        }
        if (k.slot === p.slot) inten = Math.min(1.45, inten * (P.centerBoost ?? 1.25));
        phase = dist * 0.13 + age * 0.1;
        break;
      }
      case 'crossRipple': {
        let c = 0;
        if (dr === 0 || dc === 0) {
          const dist = dr === 0 ? adc : adr * 1.15;
          const local = age - dist * D * 0.045;
          c = pulseShape(local, D, 0.06, 1.7);
          if (k.slot === p.slot) c = Math.min(1.4, c * 1.25);
        }
        const band =
          age <= D
            ? Math.exp(-Math.pow((distR - age * (13 / Math.max(0.2, D))) / 1.25, 2)) *
              Math.pow(1 - age / D, 1.3) *
              1.15
            : 0;
        inten = Math.max(c, band);
        phase = dr === 0 ? adc * 0.12 + age * 0.1 : distR * 0.14;
        break;
      }
      case 'ripple':
      case 'diamond': {
        if (age > D) return null;
        const rings = P.rings || 1;
        let best = 0;
        for (let i = 0; i < rings; i++) {
          const aa = age - i * D * 0.22;
          if (aa < 0) continue;
          const radius = aa * ((kernel === 'diamond' ? 11 : 13) / Math.max(0.2, D));
          const dist = kernel === 'diamond' ? Math.max(adc, adr * 1.15) : distR;
          const width = kernel === 'diamond' ? 0.85 : 1.25;
          const band =
            Math.exp(-Math.pow((dist - radius) / width, 2)) *
            Math.pow(1 - Math.min(1, aa / D), 1.3) *
            (1 - i * 0.18) *
            1.15;
          if (band > best) best = band;
        }
        inten = best;
        phase = distR * 0.14 - age * 0.08;
        break;
      }
      case 'single': {
        if (k.slot !== p.slot || age > D) return null;
        inten = Math.pow(1 - age / D, 1.6) * 1.3;
        phase = age * 0.5;
        break;
      }
      case 'flash': {
        const fd = D * 0.45;
        if (age > fd) return null;
        if (Math.max(adc, adr * 1.1) > 1.2) return null;
        const base = pulseShape(age, fd, 0.02, 2.0);
        inten = base * (k.slot === p.slot ? 1.35 : 0.5);
        phase = age * 0.8;
        break;
      }
      case 'firework':
      case 'starburst': {
        if (age > D) return null;
        const speed = kernel === 'starburst' ? 14 : 11;
        const radius = age * (speed / Math.max(0.2, D));
        const width = kernel === 'starburst' ? 1.15 : 1.6;
        const band = Math.exp(-Math.pow((distR - radius) / width, 2));
        const tw = 0.6 + 0.4 * Math.sin(age * (kernel === 'starburst' ? 50 : 38) + k.slot * 1.7);
        inten = band * Math.pow(1 - age / D, kernel === 'starburst' ? 1.7 : 1.4) * tw * 1.2;
        phase = distR * 0.14 + age * 0.4;
        break;
      }
      case 'beam': {
        if (dr !== 0) return null;
        const local = age - adc * D * 0.04;
        inten = pulseShape(local, D, 0.05, 1.6);
        if (k.slot === p.slot) inten = Math.min(1.4, inten * 1.2);
        phase = adc * 0.16 + age * 0.1;
        break;
      }
      case 'pillar': {
        if (dc !== 0) return null;
        const dist = adr * 1.15;
        const local = age - dist * D * 0.045;
        inten = pulseShape(local, D, 0.05, 1.6);
        if (k.slot === p.slot) inten = Math.min(1.4, inten * 1.2);
        phase = dist * 0.16 + age * 0.1;
        break;
      }
      case 'comet': {
        if (dr !== 0) return null;
        const local = age - adc * D * 0.03;
        if (local < 0 || local > D) return null;
        inten = Math.pow(1 - local / D, 1.9);
        if (k.slot === p.slot) inten = Math.min(1.4, inten * 1.2);
        phase = adc * 0.16;
        break;
      }
      case 'xcross': {
        let dist = -1;
        if (dr === 0 && dc === 0) dist = 0;
        else if (adr > 0 && adc > 0 && Math.abs(adc - adr * 1.35) <= 0.85) {
          dist = Math.max(adc, adr * 1.15);
        }
        if (dist < 0) return null;
        const local = age - dist * D * 0.045;
        inten = pulseShape(local, D, 0.06, 1.7);
        if (k.slot === p.slot) inten = Math.min(1.4, inten * 1.2);
        phase = dist * 0.15 + age * 0.1;
        break;
      }
      case 'asterisk':
      case 'web': {
        let crossDist = -1;
        if (dr === 0 || dc === 0) crossDist = dr === 0 ? adc : adr * 1.15;
        let diagDist = -1;
        if (dr === 0 && dc === 0) diagDist = 0;
        else if (adr > 0 && adc > 0 && Math.abs(adc - adr * 1.35) <= 0.85) {
          diagDist = Math.max(adc, adr * 1.15);
        }
        let best = 0;
        if (crossDist >= 0) {
          best = Math.max(best, pulseShape(age - crossDist * D * 0.045, D, 0.06, 1.7));
        }
        if (diagDist >= 0) {
          best = Math.max(best, pulseShape(age - diagDist * D * 0.045, D, 0.06, 1.7) * 0.9);
        }
        if (kernel === 'web' && age <= D) {
          const radius = age * (13 / Math.max(0.2, D));
          const band =
            Math.exp(-Math.pow((distR - radius) / 1.3, 2)) * Math.pow(1 - age / D, 1.3) * 1.1;
          best = Math.max(best, band);
        }
        if (k.slot === p.slot) best = Math.min(1.4, best * 1.25);
        inten = best;
        phase = (crossDist >= 0 ? crossDist : diagDist) * 0.14 + age * 0.1;
        break;
      }
      case 'cascade': {
        if (dc !== 0 || dr < 0) return null;
        const dist = adr * 1.15;
        const local = age - dist * D * 0.075;
        inten = pulseShape(local, D * 1.15, 0.05, 1.6);
        if (k.slot === p.slot) inten = Math.min(1.4, inten * 1.2);
        phase = dist * 0.14 + age * 0.1;
        break;
      }
      case 'echo': {
        if (age > D) return null;
        const cheb = Math.max(adc, adr * 1.15);
        const radius = age * (14 / Math.max(0.2, D));
        let best = 0;
        for (let i = 0; i < 2; i++) {
          const r = radius - i * 2.2;
          if (r <= 0) continue;
          const band =
            Math.exp(-Math.pow((cheb - r) / 0.95, 2)) *
            Math.pow(1 - age / D, 1.3) *
            (1 - i * 0.25) *
            1.15;
          if (band > best) best = band;
        }
        inten = best;
        phase = cheb * 0.15 + age * 0.1;
        break;
      }
      case 'bloom': {
        if (age > D) return null;
        const radius = age * (5 / Math.max(0.2, D)) + 0.6;
        inten =
          Math.exp(-(distR * distR) / (radius * radius * 1.4)) * Math.pow(1 - age / D, 1.5) * 1.2;
        phase = distR * 0.08 + age * 0.15;
        break;
      }
      case 'shockwave': {
        if (age > D) return null;
        const radius = age * (20 / Math.max(0.2, D));
        inten = Math.exp(-Math.pow((distR - radius) / 1.05, 2)) * Math.pow(1 - age / D, 1.8) * 1.25;
        phase = distR * 0.12 + age * 0.2;
        break;
      }
      case 'pulse': {
        let c = 0;
        if (age <= D * 0.7 && k.slot === p.slot) c = Math.pow(1 - age / (D * 0.7), 1.8) * 1.3;
        let ring = 0;
        if (age <= D) {
          const radius = age * (12 / Math.max(0.2, D));
          ring = Math.exp(-Math.pow((distR - radius) / 1.2, 2)) * Math.pow(1 - age / D, 1.4) * 1.15;
        }
        inten = Math.max(c, ring);
        phase = distR * 0.13 + age * 0.1;
        break;
      }
      case 'sparkRain': {
        if (age > D * 1.2) return null;
        if (Math.max(adc, adr * 1.1) > 3.5) return null;
        const h = hash01(k.slot * 7.13 + p.slot * 3.7 + Math.floor(p.start * 10) * 1.3 + 1);
        if (h < 0.42) return null;
        const delay = D * 0.35 * hash01(k.slot * 5.1 + p.slot * 2.3 + 2);
        const local = age - delay;
        if (local < 0 || local > D * 0.85) return null;
        const fade = Math.pow(1 - local / (D * 0.85), 1.7);
        const tw = 0.55 + 0.45 * Math.sin(local * 40 + h * 20);
        inten = fade * tw * 1.2;
        phase = h * 0.8 + age * 0.1;
        break;
      }
      case 'nebula': {
        if (age > D * 1.25) return null;
        const ang = Math.atan2(dy, dc);
        const radius = age * (6 / Math.max(0.2, D)) + 1.0;
        inten =
          Math.exp(-(distR * distR) / (radius * radius * 1.6)) *
          Math.pow(1 - age / (D * 1.25), 1.4) *
          1.15;
        phase = (ang / (Math.PI * 2)) * 0.7 + distR * 0.06 + age * 0.25;
        break;
      }
      default:
        return null;
    }
    if (inten <= 0.004) return null;
    return { inten, phase };
  }

  function renderPerformance(frame: Uint8Array, t: number, pulses: Pulse[], project: Loop) {
    const { reaction } = project;
    return perform(frame, t, pulses, project, hits =>
      reaction ? renderReaction(frame, t, hits, reaction) : frame
    );
  }

  function renderReaction(frame: Uint8Array, t: number, pulses: Pulse[], reaction: Reaction) {
    const base = frame.map((v) => Math.round((v * reaction.base) / 100));
    return renderReactiveFrame(base, t, pulses, base, reaction, reaction);
  }

  function renderReactiveFrame(buf: Uint8Array, t: number, pulses: Pulse[], base: Uint8Array, entry: ReactiveStyle | Reaction | null, layer?: Reaction) {
    buf.set(base);
    if (!pulses.length || !entry) return buf;

    const D = layer ? layer.duration / 1000 : state.typingDuration;
    const strength = layer ? layer.intensity / 100 : state.typingIntensity;
    const pal = layer ? [hexToRgb(layer.colour)] : activePalette();
    const kernel = entry.kernel;
    const P = 'params' in entry ? entry.params : {};

    for (let i = pulses.length - 1; i >= 0; i--) {
      if (t - pulses[i].start > D * 2.25 + 0.25) pulses.splice(i, 1);
    }
    if (!pulses.length) return buf;

    const ov = state.typingOverlay;
    ov.fill(0);

    for (const p of pulses) {
      const age = t - p.start;
      if (age < 0 || (layer?.triggers && !layer.triggers.includes(p.slot))) continue;
      for (const k of KEYS) {
        const hit = reactiveHit(kernel, P, k, p, age, D);
        if (!hit) continue;
        const col = paletteCyclic(pal, hit.phase);
        const off = k.slot * 3;
        ov[off] += Math.min(255, col[0] * hit.inten * strength);
        ov[off + 1] += Math.min(255, col[1] * hit.inten * strength);
        ov[off + 2] += Math.min(255, col[2] * hit.inten * strength);
      }
    }

    for (const k of KEYS) {
      const off = k.slot * 3;
      const sr = Math.min(255, ov[off]);
      const sg = Math.min(255, ov[off + 1]);
      const sb = Math.min(255, ov[off + 2]);
      if (sr <= 0 && sg <= 0 && sb <= 0) continue;
      const br = buf[off],
        bg = buf[off + 1],
        bb = buf[off + 2];
      buf[off] = Math.round(255 - ((255 - br) * (255 - sr)) / 255);
      buf[off + 1] = Math.round(255 - ((255 - bg) * (255 - sg)) / 255);
      buf[off + 2] = Math.round(255 - ((255 - bb) * (255 - sb)) / 255);
    }
    return buf;
  }

  function renderTyping(buf: Uint8Array, t: number) {
    return renderReactiveFrame(buf, t, state.typingPulses, state.typingBase, state.activeReactive);
  }

  function updateTypingInfo(message: string | null) {
    const el = $('typingInfo');
    if (!el) return;
    if (message) {
      el.textContent = message;
      return;
    }
    if (state.telemetryDisabled) {
      el.textContent =
        'No background · key telemetry unavailable — using in-page key events only (keep this tab focused).';
    } else if (state.streaming && state.streamMode === 'typing') {
      el.textContent =
        'Type to light the keys. Each effect fades back to black.';
    } else {
      el.textContent =
        'Type on your keyboard to see this effect. Keys stay dark between presses.';
    }
  }

  async function startTypingOverlay(entry: Extract<StyleEntry, { kind: 'reactive' }>) {
    if (!ensureWritable()) return;
    if (state.streaming) stopStreaming(true);
    blurActiveControl();
    state.activeReactive = entry.reactive;
    state.typingDuration = parseFloat($('typingDuration').value) || 0.65;
    state.typingIntensity = (Number($('typingIntensity').value) || 100) / 100;
    state.typingBase.fill(0);
    // Capture each key's resting travel value so offset/noisy sensors don't
    // look permanently pressed or retrigger.
    try {
      const base = await readTripSweep();
      state.tripBaseline.set(base);
    } catch (_) {
      state.tripBaseline.fill(0);
    }
    const ok = await beginStream('typing');
    if (ok) {
      updateTypingInfo(null);
      setStatus(
        `Reactive ${entry.name} running — keyboard stays dark; press keys and each effect fades out.`,
        'ok'
      );
    }
  }

  function blurActiveControl() {
    try {
      const el = document.activeElement;
      if (el instanceof HTMLElement) el.blur();
    } catch (_) {
      /* noop */
    }
  }

  // ---------------------------------------------------------------- animations

  function dirSign() {
    const d = state.animDirection;
    return d === 'rl' || d === 'bt' ? -1 : 1;
  }
  function axisCoord(k: Point) {
    switch (state.animDirection) {
      case 'rl':
        return 1 - k.cx;
      case 'tb':
        return k.cy;
      case 'bt':
        return 1 - k.cy;
      default:
        return k.cx;
    }
  }
  function perpendicularCoord(k: Point) {
    const d = state.animDirection;
    if (d === 'tb' || d === 'bt') return Math.abs(k.cx - 0.5);
    return Math.abs(k.cy - 0.5);
  }

  function renderAnimation(buf: Uint8Array, t: number, points: Point[] = KEYS, mode = state.animMode) {
    buf.fill(0);
    const speed = state.animSpeed;
    const tScaled = t * speed;
    const pal = activePalette();

    switch (mode) {
      case 'rainbowWave': {
        for (const k of points) {
          const wave =
            0.5 + 0.5 * Math.sin((k.cx * 4.5 - k.cy * 2.2 - tScaled * 0.9) * Math.PI * 2);
          const hue = (k.cx * 300 + k.cy * 40 + tScaled * 45) % 360;
          writeRgb(buf, k, hsvToRgb(hue, 0.92, 0.22 + 0.78 * wave));
        }
        break;
      }
      case 'wave': {
        for (const k of points) {
          const coord = axisCoord(k);
          const phase = coord * 1.5 - tScaled * 0.35;
          const rgb = paletteCyclic(pal, phase);
          const env = 0.55 + 0.45 * Math.sin((coord * 2.2 - tScaled * 0.75) * Math.PI * 2);
          writeRgb(buf, k, rgb, clamp(env, 0.16, 1));
        }
        break;
      }
      case 'chevron': {
        for (const k of points) {
          const coord = axisCoord(k);
          const perp = perpendicularCoord(k) * 2.6;
          const b = coord * 4.2 + perp * 1.1 - tScaled * 0.9;
          const idx = Math.floor(b);
          const frac = b - idx;
          const rgb = palettePick(pal, idx);
          const val = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(frac * Math.PI));
          writeRgb(buf, k, rgb, val);
        }
        break;
      }
      case 'gradient': {
        for (const k of points) {
          const rgb = paletteGradient(pal, k.cx * 0.72 + k.cy * 0.28);
          writeRgb(buf, k, rgb, 1);
        }
        break;
      }
      case 'colorShift': {
        for (const k of points) {
          const phase = k.cx * 0.8 + k.cy * 0.35 + tScaled * 0.15;
          writeRgb(buf, k, paletteCyclic(pal, phase), 1);
        }
        break;
      }
      case 'breathe': {
        const breath = 0.5 + 0.5 * Math.sin(tScaled * 1.6);
        const base = 0.16 + 0.84 * breath;
        for (const k of points) {
          const color = paletteCyclic(pal, k.cx * 0.6 + k.cy * 0.4);
          const grad = 0.78 + 0.22 * Math.sin(k.cx * Math.PI);
          writeRgb(buf, k, color, base * grad);
        }
        break;
      }
      case 'plasma': {
        for (const k of points) {
          const field =
            Math.sin(k.cx * 7 + tScaled * 0.6) +
            Math.sin(k.cy * 5 + tScaled * 0.8 + k.cx * 3) +
            Math.sin((k.cx + k.cy) * 4 - tScaled * 1.1);
          const phase = field * 0.16 + tScaled * 0.05;
          const rgb = paletteCyclic(pal, phase);
          const val = clamp(0.55 + 0.38 * Math.sin(field * 2 + tScaled), 0.18, 1);
          writeRgb(buf, k, rgb, val);
        }
        break;
      }
      case 'watercolor': {
        for (const k of points) {
          const a = Math.sin(
            k.cx * 3.1 + tScaled * 0.22 + Math.sin(k.cy * 2.7 - tScaled * 0.17) * 1.4
          );
          const b = Math.sin(
            k.cy * 3.4 - tScaled * 0.19 + Math.sin(k.cx * 2.4 + tScaled * 0.13) * 1.3
          );
          const f = a * 0.55 + b * 0.45;
          const phase = f * 0.22 + tScaled * 0.015;
          const rgb = paletteCyclic(pal, phase);
          const val = clamp(0.62 + 0.38 * Math.sin(f * 2.3 + tScaled * 0.25), 0.22, 1);
          writeRgb(buf, k, rgb, val);
        }
        break;
      }
      case 'aurora': {
        for (const k of points) {
          let ar = 0,
            ag = 0,
            ab = 0;
          for (let j = 0; j < 3; j++) {
            const curve =
              0.34 +
              j * 0.17 +
              0.11 * Math.sin(k.cx * 4.0 + tScaled * (0.45 + j * 0.12) + j * 1.9) +
              0.05 * Math.sin(k.cx * 9.0 - tScaled * 0.7 + j);
            const dy = k.cy - curve;
            const band = dy > 0 ? Math.exp(-dy * (4.3 + j * 1.2)) : Math.exp(dy * 32);
            const rays =
              0.3 +
              0.7 *
                Math.pow(0.5 + 0.5 * Math.sin(k.cx * 22 + tScaled * 1.1 + j * 2.3 + dy * 9), 1.5);
            const shimmer = 0.72 + 0.28 * Math.sin(k.cx * 6 - tScaled * 1.4 + j);
            const col = paletteCyclic(pal, j / 3 + k.cx * 0.35 + tScaled * 0.03);
            const inten = band * rays * shimmer * (0.95 - j * 0.22);
            ar += col[0] * inten;
            ag += col[1] * inten;
            ab += col[2] * inten;
          }
          writeRgb(buf, k, [ar, ag, ab], 1.45);
        }
        break;
      }
      case 'fire': {
        for (const k of points) {
          const n =
            Math.sin(k.cx * 13 + tScaled * 1.4) * 0.5 +
            Math.sin(k.cy * 9 - tScaled * 2.0 + k.cx * 9) * 0.35 +
            Math.sin(k.cx * 29 + k.cy * 11 + tScaled * 3.1) * 0.15;
          const rise = 1 - k.cy;
          const heat = clamp(0.7 * rise + 0.42 * n, 0, 1);
          if (pal.length === 1) {
            writeRgb(buf, k, pal[0], Math.pow(heat, 0.9));
          } else {
            const rgb = paletteGradient(pal, heat);
            writeRgb(buf, k, rgb, 0.2 + 0.8 * Math.pow(heat, 0.75));
          }
        }
        break;
      }
      case 'matrixRain': {
        const colHeads = new Float32Array(COLS);
        for (let c = 0; c < COLS; c++) {
          const sp = 0.55 + 0.7 * hash01(c + 3);
          const phase = hash01(c * 7 + 1) * 8;
          colHeads[c] = ((tScaled * sp + phase) % 8) - 1.8;
        }
        for (const k of points) {
          const head = colHeads[k.c];
          const d = head - k.r;
          if (d >= 0 && d < 3.6) {
            const inten = 1 - d / 3.6;
            const baseCol = palettePick(pal, k.c);
            if (d < 0.55) {
              writeRgb(buf, k, mixRgb(baseCol, [255, 255, 255], 0.72), inten);
            } else {
              writeRgb(buf, k, baseCol, inten * 0.95);
            }
          }
        }
        break;
      }
      case 'rain': {
        for (const k of points) {
          let best = 0;
          let bestTail = 9;
          let bestLayer = 0;
          for (let l = 0; l < 2; l++) {
            const sp = 1.1 + 0.7 * hash01(k.c * 5 + l * 7 + 1);
            const ph = hash01(k.c * 3 + l * 11 + 2) * 7;
            const pos = ((tScaled * sp + ph) % 7) - 1.0;
            const tail = pos - k.r;
            if (tail >= 0 && tail < 2.7) {
              const inten = Math.pow(1 - tail / 2.7, 1.4);
              if (inten > best) {
                best = inten;
                bestTail = tail;
                bestLayer = l;
              }
            }
          }
          if (best <= 0.012) continue;
          const col = palettePick(pal, k.c + bestLayer);
          if (bestTail < 0.55)
            writeRgb(buf, k, mixRgb(col, [255, 255, 255], 0.62), Math.min(1, best * 1.15));
          else writeRgb(buf, k, col, Math.min(1, best * 1.05));
        }
        break;
      }
      case 'rippleAuto': {
        const drops = [];
        const DROP_COUNT = 5;
        for (let d = 0; d < DROP_COUNT; d++) {
          const period = 2.6 + hash01(d * 3 + 1) * 1.8;
          const offset = hash01(d * 9 + 4) * period;
          const age = (tScaled + offset) % period;
          const active = period * 0.72;
          if (age > active) continue;
          const cyc = Math.floor((tScaled + offset) / period);
          const seed = d * 97 + cyc * 131;
          const centerC = 1 + Math.floor(hash01(seed) * 13);
          const centerR = Math.floor(hash01(seed + 7) * 5);
          drops.push({
            c: centerC,
            r: centerR,
            radius: age * 9.5,
            fade: Math.pow(1 - age / active, 1.25),
            color: palettePick(pal, d + cyc),
          });
        }
        if (!drops.length) break;
        for (const k of points) {
          let best = 0;
          let bestColor = null;
          for (const d of drops) {
            const dx = k.c - d.c;
            const dy = (k.r - d.r) * 0.85;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const ring = Math.exp(-Math.pow((dist - d.radius) / 1.15, 2));
            const val = ring * d.fade;
            if (val > best) {
              best = val;
              bestColor = d.color;
            }
          }
          if (best <= 0.012 || !bestColor) continue;
          writeRgb(buf, k, bestColor, Math.min(1, best * 1.1));
        }
        break;
      }
      case 'starTwinkle': {
        for (const k of points) {
          const phase = hash01(k.slot * 3 + 1) * Math.PI * 2;
          const rate = 0.5 + hash01(k.slot * 5 + 2) * 2.4;
          const tw = Math.pow(Math.max(0, Math.sin(tScaled * rate + phase)), 8);
          if (tw < 0.02) continue;
          const pick = palettePick(pal, Math.floor(hash01(k.slot * 7 + 9) * pal.length));
          const col = mixRgb(pick, [255, 255, 255], 0.18);
          writeRgb(buf, k, col, Math.min(1, tw * 1.12));
        }
        break;
      }
      case 'fireworks': {
        const bursts = [];
        const BURST_COUNT = 4;
        const basePeriod = 2.4;
        for (let b = 0; b < BURST_COUNT; b++) {
          const period = basePeriod + (hash01(b * 13 + 2) - 0.5) * 0.3;
          const offset = (b / BURST_COUNT) * basePeriod + hash01(b * 5 + 8) * 0.05;
          const age = (((tScaled + offset) % period) + period) % period;
          const active = period * 0.72;
          if (age > active) continue;
          const cyc = Math.floor((tScaled + offset) / period);
          const seed = b * 71 + cyc * 157;
          const centerC = 1 + Math.floor(hash01(seed) * 13);
          const centerR = 1 + Math.floor(hash01(seed + 5) * 3);
          bursts.push({
            c: centerC,
            r: centerR,
            radius: age * (10.5 / Math.max(0.2, active)),
            age,
            fade: Math.pow(1 - age / active, 1.35),
            color: palettePick(pal, b + cyc),
          });
        }
        if (!bursts.length) break;
        for (const k of points) {
          let best = 0;
          let bestColor = null;
          for (const b of bursts) {
            const dx = k.c - b.c;
            const dy = (k.r - b.r) * 0.85;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const band = Math.exp(-Math.pow((dist - b.radius) / 1.5, 2));
            const twinkle = 0.55 + 0.45 * Math.sin(b.age * 42 + k.slot * 2.1);
            const val = band * b.fade * twinkle;
            if (val > best) {
              best = val;
              bestColor = b.color;
            }
          }
          if (best <= 0.012 || !bestColor) continue;
          const white = Math.min(1, best * 0.5);
          writeRgb(
            buf,
            k,
            mixRgb(bestColor, [255, 255, 255], white),
            Math.min(1, best * 1.05 + white * 0.55)
          );
        }
        break;
      }
      case 'scanner': {
        const phase = (((tScaled / 2.4) % 2) + 2) % 2;
        const pos = phase < 1 ? phase : 2 - phase;
        const hotColor = [255, 255, 255];
        const baseCol = paletteCyclic(pal, pos * 0.85 + tScaled * 0.02);
        for (const k of points) {
          const d = Math.abs(axisCoord(k) - pos);
          let inten = Math.max(0, 1 - d / 0.22);
          inten *= inten;
          const hot = Math.max(0, 1 - d / 0.055);
          const col = [
            baseCol[0] * inten + hotColor[0] * hot * 0.55,
            baseCol[1] * inten + hotColor[1] * hot * 0.55,
            baseCol[2] * inten + hotColor[2] * hot * 0.55,
          ];
          writeRgb(buf, k, col, 1);
        }
        break;
      }
      case 'visor': {
        const phase = (((tScaled * 0.45) % 2) + 2) % 2;
        const pos = phase < 1 ? phase : 2 - phase;
        const bandCol = paletteCyclic(pal, pos * 0.8 + tScaled * 0.05);
        for (const k of points) {
          const coord = axisCoord(k);
          const dc = Math.abs(coord - pos);
          const band = Math.exp(-Math.pow(dc / 0.075, 2));
          const core = Math.max(0, 1 - dc / 0.025);
          const baseCol = paletteCyclic(pal, k.cx * 0.6 + k.cy * 0.4);
          const col = [
            baseCol[0] * 0.14 + bandCol[0] * band + 255 * core * 0.35,
            baseCol[1] * 0.14 + bandCol[1] * band + 255 * core * 0.35,
            baseCol[2] * 0.14 + bandCol[2] * band + 255 * core * 0.35,
          ];
          writeRgb(buf, k, col, 1);
        }
        break;
      }
      case 'colorPulse': {
        for (const k of points) {
          const dx = (k.cx - 0.5) * 16 * 0.42;
          const dy = (k.cy - 0.5) * 5 * 0.75;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const pulse = 0.5 + 0.5 * Math.sin(dist * 1.5 - tScaled * 2.6);
          const val = 0.14 + 0.86 * Math.pow(pulse, 2.2);
          const rgb = paletteCyclic(pal, dist * 0.07 - tScaled * 0.06);
          writeRgb(buf, k, rgb, val);
        }
        break;
      }
      case 'windmill': {
        const sign = dirSign();
        const spin = tScaled * 2.2 * sign;
        const blades = 4;
        for (const k of points) {
          const x = (k.cx - 0.5) * 16;
          const y = (k.cy - 0.5) * 5;
          const angle = Math.atan2(y, x);
          const pattern = angle * blades + spin;
          const bladeVal = 0.5 + 0.5 * Math.sin(pattern);
          const val = 0.12 + 0.88 * Math.pow(bladeVal, 2.2);
          const sectorCoord = angle + spin / blades;
          const sector = Math.floor(
            ((((sectorCoord % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) *
              blades
          );
          const rgb = palettePick(pal, sector);
          writeRgb(buf, k, rgb, val);
        }
        break;
      }
      case 'spiral': {
        const sign = dirSign();
        const arms = 4;
        for (const k of points) {
          const x = (k.cx - 0.5) * 16;
          const y = (k.cy - 0.5) * 5;
          const angle = Math.atan2(y, x);
          const radius = Math.sqrt(x * x + y * y);
          const phase = angle * arms + radius * 0.55 - tScaled * 1.8 * sign;
          const wave = 0.5 + 0.5 * Math.sin(phase);
          const val = 0.1 + 0.9 * Math.pow(wave, 2.4);
          const idx = Math.floor(phase / (Math.PI * 2));
          writeRgb(buf, k, points === KEYS ? palettePick(pal, idx) : [235, 235, 235], val);
        }
        break;
      }
      case 'snake': {
        const map = dirSign() < 0 ? SNAKE_MAPS.rev : SNAKE_MAPS.fwd;
        const pathLen = SNAKE_MAPS.length;
        const bodyLen = 18;
        const cycleLen = pathLen + bodyLen;
        const head = (((tScaled * 8) % cycleLen) + cycleLen) % cycleLen;
        for (const k of points) {
          const pathIdx = map[k.slot];
          let diff = (head - pathIdx) % cycleLen;
          if (diff < 0) diff += cycleLen;
          if (diff >= bodyLen) continue;
          const inten = Math.pow(1 - diff / bodyLen, 0.75);
          const col = palettePick(pal, Math.floor(diff / 3));
          if (diff < 1.15)
            writeRgb(buf, k, mixRgb(col, [255, 255, 255], 0.72), Math.min(1, inten * 1.2));
          else writeRgb(buf, k, col, inten);
        }
        break;
      }
      case 'heartbeat': {
        const cycle = tScaled % 1.15;
        const beatAt = (t0: number) => {
          const d = (cycle - t0 + 1.15) % 1.15;
          return d < 0.075 ? Math.sin(d / 0.075 * Math.PI / 2) ** 2 : Math.exp(-(d - 0.075) * 9);
        };
        const pulse = clamp(beatAt(0) + 0.75 * beatAt(0.22), 0, 1);
        for (const k of points) {
          const x = (k.cx - 0.5) * 2.8;
          const yUp = (0.52 - k.cy) * 2.35;
          const inside =
            Math.pow(x * x + yUp * yUp - 1, 3) - x * x * yUp * yUp * yUp <= 0.02 &&
            Math.abs(x) < 1.3;
          const color = paletteCyclic(pal, k.cx * 0.7 + 0.1);
          if (inside) writeRgb(buf, k, color, 0.22 + 0.78 * pulse);
          else writeRgb(buf, k, color, 0.08);
        }
        break;
      }
      default:
        break;
    }
    return buf;
  }

  // ---------------------------------------------------------------- generated style renderer

  function renderGeneratedStyle(buf: Uint8Array, tRaw: number, style: GeneratedStyle, speedScale: number, points: Point[] = KEYS) {
    buf.fill(0);
    if (!style) return buf;
    const t = tRaw * (speedScale || 1);
    const pal = activePalette();
    const P = style.params;

    switch (style.family) {
      case 'wave_field': {
        const ca = Math.cos(P.ang),
          sa = Math.sin(P.ang);
        for (const k of points) {
          const u = (k.cx - 0.5) * ca + (k.cy - 0.5) * sa;
          const v = -(k.cx - 0.5) * sa + (k.cy - 0.5) * ca;
          const w =
            Math.sin(u * P.fx * Math.PI * 2 + v * P.fy * 1.6 - t * P.sp * 2) +
            P.mix * Math.sin(v * P.fy * Math.PI * 2 - t * P.sp * 1.25 + 1.4);
          const n = clamp(0.5 + (0.5 * w) / (1 + P.mix), 0, 1);
          const shape =
            P.shape === 0 ? n : P.shape === 1 ? Math.pow(n, 2.6) : 1 - Math.abs(n * 2 - 1);
          const rgb = paletteCyclic(pal, u * P.cyc + v * 0.12 + t * P.drift);
          writeRgb(buf, k, rgb, 0.12 + 0.88 * shape);
        }
        break;
      }
      case 'radial': {
        const cx = 0.5 + P.ax * Math.sin(t * P.sx + P.ph1);
        const cy = 0.5 + P.ay * Math.cos(t * P.sy + P.ph2);
        for (const k of points) {
          const dx = (k.cx - cx) * 16 * 0.42;
          const dy = (k.cy - cy) * 5 * 0.75;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const ang = Math.atan2(dy, dx);
          const base = dist * P.freq - t * P.sp;
          let wave = Math.sin(base + ang * P.twist);
          // Fractional twists are discontinuous across atan2's negative X axis.
          // Blend across the seam on the dot field and on each LED.
          if (Math.abs(ang) > Math.PI - 0.55) {
            const u = (Math.PI - Math.abs(ang)) / 0.55;
            const blend = 0.5 * (1 - u * u * (3 - 2 * u));
            const adjacent = ang - Math.sign(ang) * 2 * Math.PI;
            wave += (Math.sin(base + adjacent * P.twist) - wave) * blend;
          }
          const weight = Math.min(1, dist / 0.4);
          const raw = 0.5 + 0.5 * (wave * weight + Math.sin(base) * (1 - weight));
          let shape = P.shape === 0 ? Math.pow(raw, 2) : Math.max(0, Math.sin(raw * Math.PI));
          shape = Math.pow(clamp(shape, 0, 1), P.contrast);
          const phase =
            P.colorMode === 0
              ? dist * P.phaseScale + t * P.drift
              : ang / (Math.PI * 2) + t * P.drift;
          let colour = points === KEYS ? paletteCyclic(pal, phase) : [235, 235, 235];
          if (points === KEYS && P.colorMode !== 0 && weight < 1)
            colour = mixRgb(paletteCyclic(pal, t * P.drift), colour, weight);
          writeRgb(buf, k, colour, 0.14 + 0.86 * shape);
        }
        break;
      }
      case 'vortex': {
        for (const k of points) {
          const x = (k.cx - 0.5) * 16;
          const y = (k.cy - 0.5) * 5;
          const ang = Math.atan2(y, x);
          const rad = Math.sqrt(x * x + y * y);
          const phase =
            ang * P.arms +
            rad * P.twist * 0.55 -
            t * P.spin +
            Math.sin(rad * 0.35 - t * P.modSpeed) * P.radialMod;
          const wave = 0.5 + 0.5 * Math.sin(phase);
          const val = 0.1 + 0.9 * Math.pow(wave, P.sharp);
          const turns = phase / (Math.PI * 2);
          const rgb =
            P.colorMode === 0
              ? paletteCyclic(pal, turns * P.phaseTurns + t * P.drift)
              : palettePick(pal, Math.floor(turns * P.colorSpread));
          writeRgb(buf, k, points === KEYS ? rgb : [235, 235, 235], val);
        }
        break;
      }
      case 'plasma': {
        for (const k of points) {
          const f =
            Math.sin(k.cx * P.fx1 * Math.PI * 2 + t * P.sp1) +
            Math.sin(k.cy * P.fy1 * Math.PI * 2 + t * P.sp2 + k.cx * P.fx2 * 2) +
            0.6 * Math.sin((k.cx + k.cy) * P.fy2 * 4 - t * P.sp2 * 1.2);
          const phase = f * P.phaseFreq + t * P.drift;
          const val =
            clamp(0.55 + 0.4 * Math.sin(f * P.contrast + t * 0.5), 0.16, 1) *
            (0.9 + 0.1 * Math.sin(f * P.sharp));
          writeRgb(buf, k, paletteCyclic(pal, phase), val);
        }
        break;
      }
      case 'kaleido': {
        const sector = (Math.PI * 2) / P.segments;
        for (const k of points) {
          const x = (k.cx - 0.5) * 16;
          const y = (k.cy - 0.5) * 5;
          const rad = Math.sqrt(x * x + y * y);
          const ang = Math.atan2(y, x) + t * P.spin;
          let local = ((ang % sector) + sector) % sector;
          if (local > sector / 2) local = sector - local;
          const pattern = Math.sin(
            rad * P.ringFreq + Math.cos(local * P.petals * 3) * P.warp + t * P.pulseSp
          );
          const wave = 0.5 + 0.5 * pattern;
          const val = 0.12 + 0.88 * Math.pow(wave, P.sharp);
          const rgb = paletteCyclic(
            pal,
            (local / sector) * P.colorTurns + rad * 0.05 + t * P.drift
          );
          writeRgb(buf, k, rgb, val);
        }
        break;
      }
      case 'rain_streaks': {
        const vertical = P.dir <= 1;
        const axisUnits = vertical ? ROWS : COLS;
        for (const k of points) {
          const coord = P.dir === 0 ? k.cy : P.dir === 1 ? 1 - k.cy : P.dir === 2 ? k.cx : 1 - k.cx;
          const lateral = vertical ? k.c : k.r;
          const units = coord * axisUnits;
          // Faint backdrop keeps the board from ever going fully dark between streaks.
          writeRgb(buf, k, palettePick(pal, lateral), 0.12);
          let best = 0,
            bestTail = 9,
            bestLayer = 0;
          for (let l = 0; l < P.layers; l++) {
            if (hash01(lateral * 7 + l * 13 + P.salt) > P.density) continue;
            const sp = P.speedMin + P.speedRange * hash01(lateral * 3 + l * 5 + P.salt + 1);
            const period = axisUnits + P.tailLen + 2;
            const ph = hash01(lateral * 11 + l * 17 + P.salt + 2) * period;
            const pos = ((t * sp * axisUnits * 0.16 + ph) % period) - 1;
            const tailDist = pos - units;
            if (tailDist >= 0 && tailDist < P.tailLen) {
              const inten = Math.pow(1 - tailDist / P.tailLen, 1.25);
              if (inten > best) {
                best = inten;
                bestTail = tailDist;
                bestLayer = l;
              }
            }
          }
          if (best <= 0.012) continue;
          const col =
            P.colorMode === 0
              ? palettePick(pal, lateral + bestLayer * 3)
              : paletteCyclic(pal, (units / axisUnits) * 0.75 + bestLayer * 0.25 + lateral * 0.04);
          if (bestTail < 0.6) {
            writeRgb(buf, k, mixRgb(col, [255, 255, 255], P.headMix), Math.min(1, best * 1.15));
          } else {
            writeRgb(buf, k, col, Math.min(1, best * 1.05));
          }
        }
        break;
      }
      case 'ripples': {
        const drops = [];
        for (let d = 0; d < P.count; d++) {
          const period = P.periodBase + (hash01(d * 3 + P.salt) - 0.5) * 0.5;
          const offset = (d / P.count) * P.periodBase + hash01(d * 7 + P.salt) * 0.15;
          const age = (((t + offset) % period) + period) % period;
          const active = period * P.activeFrac;
          if (age > active) continue;
          const cyc = Math.floor((t + offset) / period);
          const seed = d * 91 + cyc * 173 + P.salt;
          const centerC = 1 + Math.floor(hash01(seed) * 13);
          const centerR = Math.floor(hash01(seed + 7) * 5);
          drops.push({
            c: centerC,
            r: centerR,
            radius: age * (12 / Math.max(0.6, active * 0.9)),
            fade: Math.min(1, age / 0.065) * Math.pow(1 - age / active, P.ringSharp),
            color: P.colorMode === 0 ? palettePick(pal, d + cyc) : null,
          });
        }
        // Faint backdrop so sparse moments between ripples never go fully dark.
        for (const k of points) {
          writeRgb(buf, k, paletteCyclic(pal, k.cx * 0.4 + k.cy * 0.3 - t * 0.02), 0.12);
        }
        if (!drops.length) break;
        for (const k of points) {
          let best = 0,
            bestColor = null,
            bestPhase = 0;
          for (const d of drops) {
            const dx = k.c - d.c;
            const dy = (k.r - d.r) * 0.85;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const ring = Math.exp(-Math.pow((dist - d.radius) / P.width, 2));
            const val = ring * d.fade;
            if (val > best) {
              best = val;
              bestColor = d.color;
              bestPhase = dist * 0.09 - t * 0.08;
            }
          }
          if (best <= 0.012) continue;
          const col = bestColor || paletteCyclic(pal, bestPhase);
          writeRgb(buf, k, col, Math.min(1, best * 1.1));
        }
        break;
      }
      case 'fire_gen': {
        for (const k of points) {
          const baseCoord =
            P.dir === 0 ? k.cy : P.dir === 1 ? 1 - k.cy : P.dir === 2 ? 1 - k.cx : k.cx;
          const n =
            Math.sin(k.cx * P.fx * 6.28 + t * P.sp + P.salt * 0.01) * 0.5 +
            Math.sin(k.cy * P.fy * 6.28 - t * P.sp2 + k.cx * 5 + P.salt) * 0.35 +
            Math.sin((k.cx + k.cy) * P.fx * 11 + t * P.sp * 1.7) * 0.15;
          const heat = Math.pow(clamp(baseCoord * P.spread + n * P.noiseAmp, 0, 1), P.contrast);
          if (pal.length === 1) {
            writeRgb(buf, k, pal[0], Math.pow(heat, 0.85));
          } else {
            writeRgb(buf, k, paletteGradient(pal, heat), 0.18 + 0.82 * Math.pow(heat, 0.75));
          }
        }
        break;
      }
      case 'starfield': {
        for (const k of points) {
          if (P.bg > 0.005) {
            writeRgb(buf, k, paletteCyclic(pal, k.cx * 0.5 + k.cy * 0.35), P.bg);
          }
          const h = hash01(k.slot * 3 + P.salt);
          if (h > P.density) continue;
          const phase = hash01(k.slot * 7 + P.salt + 2) * Math.PI * 2;
          const rate = P.rate * (0.5 + hash01(k.slot * 5 + P.salt + 1));
          const tw = 0.08 + 0.92 * Math.pow(Math.max(0, Math.sin(t * rate + phase)), P.sharp);
          const pick =
            P.colorMode === 0
              ? palettePick(pal, Math.floor(hash01(k.slot * 11 + P.salt + 3) * pal.length))
              : paletteCyclic(pal, k.cx * 0.8 + k.cy * 0.4 + t * 0.05);
          const col = mixRgb(pick, [255, 255, 255], 0.15);
          writeRgb(buf, k, col, Math.min(1, tw * 1.1));
        }
        break;
      }
      case 'comet': {
        const spanX = 16,
          spanY = 5;
        const comets = [];
        for (let c = 0; c < P.count; c++) {
          const seed = P.salt + c * 37;
          const startX = hash01(seed) * spanX;
          const startY = hash01(seed + 1) * spanY;
          const ang = hash01(seed + 2) * Math.PI * 2;
          const sp = P.speed * (0.7 + 0.6 * hash01(seed + 3));
          comets.push({
            startX,
            startY,
            vx: Math.cos(ang) * sp * 2.4,
            vy: Math.sin(ang) * sp * 1.6,
            color: palettePick(pal, c),
          });
        }
        const bounce = (start: number, vel: number, tt: number, max: number) => {
          const L = 2 * max;
          let x = (((start + vel * tt) % L) + L) % L;
          if (x > max) x = L - x;
          return x;
        };
        for (const k of points) {
          const kx = k.cx * spanX,
            ky = k.cy * spanY;
          let best = 0,
            bestHot = 0,
            bestColor = null;
          for (let c = 0; c < comets.length; c++) {
            const cm = comets[c];
            for (let i = 0; i < P.trailPts; i++) {
              const tt = t - i * P.trailStep;
              const cx = bounce(cm.startX, cm.vx, tt, spanX);
              const cy = bounce(cm.startY, cm.vy, tt, spanY);
              const dx = kx - cx,
                dy = ky - cy;
              const d2 = dx * dx + dy * dy;
              const decay = Math.pow(1 - i / P.trailPts, 1.6);
              const inten = Math.exp(-d2 / (P.width * P.width)) * decay;
              if (inten > best) {
                best = inten;
                bestHot = i === 0 ? 1 : Math.max(0, 1 - i / 1.5);
                bestColor = P.colorMode === 0 ? cm.color : palettePick(pal, c + i);
              }
            }
          }
          if (best <= 0.015 || !bestColor) continue;
          writeRgb(
            buf,
            k,
            mixRgb(bestColor, [255, 255, 255], bestHot * P.hotMix),
            Math.min(1, best * 1.2)
          );
        }
        break;
      }
      case 'blocks': {
        const ca = Math.cos(P.ang),
          sa = Math.sin(P.ang);
        for (const k of points) {
          const X = (k.cx - 0.5) * 16;
          const Y = (k.cy - 0.5) * 5;
          const u = X * ca + Y * sa;
          const v = -X * sa + Y * ca;
          let on = false,
            idx = 0,
            phaseVal = 0;
          if (P.pattern === 0) {
            const b = (u + t * P.speed * 3) / P.cell;
            idx = Math.floor(b);
            const f = b - idx;
            on = f < P.duty;
          } else if (P.pattern === 1) {
            const ix = Math.floor((u + t * P.speed * 3) / P.cell);
            const iy = Math.floor(v / P.cell);
            idx = ix + iy;
            on = ((ix + iy) & 1) === 0;
          } else if (P.pattern === 2) {
            const b = (u + Math.abs(v) * 1.2 + t * P.speed * 3) / P.cell;
            idx = Math.floor(b);
            on = b - idx < P.duty;
          } else {
            const a = Math.floor((u + v + t * P.speed * 2) / P.cell);
            const b = Math.floor((u - v) / P.cell);
            idx = a + b;
            on = ((a + b) & 1) === 0;
          }
          if (P.invert) on = !on;
          if (!on) continue;
          const rgb =
            P.colorMode === 0
              ? palettePick(pal, idx)
              : paletteCyclic(pal, u * 0.06 + v * 0.05 + t * P.drift + phaseVal * 0.1);
          writeRgb(buf, k, rgb, 1);
        }
        break;
      }
      case 'snakes': {
        const map = SNAKE_PATHS[P.pathMode % SNAKE_PATHS.length];
        const pathLen = SNAKE_MAPS.length;
        const cycleLen = pathLen + P.body;
        for (const k of points) {
          const pIdx = map[k.slot];
          let best = 0,
            bestDiff = 0,
            bestSnake = 0;
          for (let s = 0; s < P.count; s++) {
            const startOffset = hash01(P.salt + s * 13) * pathLen;
            const head = (((t * P.speed + startOffset) % cycleLen) + cycleLen) % cycleLen;
            let diff = (head - pIdx) % cycleLen;
            if (diff < 0) diff += cycleLen;
            if (diff < P.body) {
              const inten = Math.pow(1 - diff / P.body, 0.75);
              if (inten > best) {
                best = inten;
                bestDiff = diff;
                bestSnake = s;
              }
            }
          }
          if (best <= 0) continue;
          const col =
            P.colorMode === 0
              ? palettePick(pal, Math.floor(bestDiff / 3) + bestSnake)
              : paletteCyclic(pal, bestDiff * 0.08 + bestSnake * 0.33 + t * P.drift);
          if (bestDiff < 1.1) {
            writeRgb(buf, k, mixRgb(col, [255, 255, 255], 0.72), Math.min(1, best * 1.2));
          } else {
            writeRgb(buf, k, col, best);
          }
        }
        break;
      }
      case 'curtains': {
        for (const k of points) {
          const x = P.vertical ? k.cy : k.cx;
          const y = P.vertical ? k.cx : k.cy;
          let ar = 0,
            ag = 0,
            ab = 0;
          for (let j = 0; j < P.layers; j++) {
            const base = (j + 1) / (P.layers + 1);
            const curve =
              base +
              P.waveAmp *
                Math.sin(
                  x * P.waveFreq * 6.28 + t * P.speed * (0.6 + j * 0.13) + P.salt * 0.01 + j * 1.9
                ) +
              P.waveAmp *
                0.35 *
                Math.sin(x * P.waveFreq * 2.1 * 6.28 - t * P.speed * 0.7 + j * 0.8);
            const dy = y - curve;
            const band = dy > 0 ? Math.exp(-dy * (P.bandWidth + j * 0.6)) : Math.exp(dy * 26);
            const rays =
              0.3 +
              0.7 *
                Math.pow(
                  0.5 + 0.5 * Math.sin(x * P.shimmer * 6.28 + t * P.speed * 1.2 + j * 2.3 + dy * 8),
                  1.4
                );
            const col = paletteCyclic(pal, (j / P.layers) * P.colorSpread + x * 0.35 + t * P.drift);
            const inten = band * rays * (1 - j * 0.1);
            ar += col[0] * inten;
            ag += col[1] * inten;
            ab += col[2] * inten;
          }
          writeRgb(buf, k, [ar, ag, ab], 1.35);
        }
        break;
      }
      case 'liquid': {
        for (const k of points) {
          const a = Math.sin(
            k.cx * P.f1 * 6.28 +
              t * P.s1 +
              P.ph1 +
              Math.sin(k.cy * P.f2 * 6.28 - t * P.s2 + P.salt * 0.01) * P.warp
          );
          const b = Math.sin(
            k.cy * P.f3 * 6.28 - t * P.s3 + P.ph2 + Math.sin(k.cx * P.f4 * 6.28 + t * P.s4) * P.warp
          );
          const f = a * 0.58 + b * 0.42;
          const phase = f * P.phaseTurns + t * P.drift;
          const val = clamp(
            0.58 + 0.42 * Math.sin(f * P.valContrast * 2 + t * 0.3) * P.contrast,
            0.16,
            1
          );
          writeRgb(buf, k, paletteCyclic(pal, phase), val);
        }
        break;
      }
      case 'orbs': {
        const orbs = [];
        for (let o = 0; o < P.count; o++) {
          const seed = P.salt + o * 29;
          const ox =
            0.5 +
            P.ampX * Math.sin(t * P.sx * (0.7 + 0.4 * hash01(seed + 1)) + hash01(seed + 2) * 6.28);
          const oy =
            0.5 +
            P.ampY * Math.sin(t * P.sy * (0.7 + 0.4 * hash01(seed + 3)) + hash01(seed + 4) * 6.28);
          const color =
            P.colorMode === 0 ? palettePick(pal, o) : paletteCyclic(pal, o / P.count + t * 0.05);
          orbs.push({ ox, oy, color });
        }
        for (const k of points) {
          let ar = 0,
            ag = 0,
            ab = 0;
          if (P.baseDim > 0.005) {
            const bg = paletteCyclic(pal, k.cx * 0.5 + k.cy * 0.35);
            ar += bg[0] * P.baseDim;
            ag += bg[1] * P.baseDim;
            ab += bg[2] * P.baseDim;
          }
          for (const orb of orbs) {
            const x = (k.cx - orb.ox) * 16;
            const y = (k.cy - orb.oy) * 5;
            const inten = Math.exp(-(x * x + y * y) / (P.glow * P.glow)) * 1.35;
            ar += orb.color[0] * inten;
            ag += orb.color[1] * inten;
            ab += orb.color[2] * inten;
          }
          writeRgb(buf, k, [ar, ag, ab], 1);
        }
        break;
      }
      default:
        break;
    }
    return buf;
  }

  function updateSelectedEntryUi(entry: StyleEntry | null) {
    const isReactive = !!entry && entry.kind === 'reactive';
    const isAnim = !!entry && entry.kind === 'anim';
    $('settings-palette').toggleAttribute('data-fixed-spectrum', entry?.id === 'anim:rainbowWave');
    $('playSpeedField').classList.toggle('hidden', isReactive);
    $('playSpeedLabel').textContent = isAnim ? 'Animation speed' : 'Style speed';
    $('animDirectionField').classList.toggle('hidden', !(isAnim && entry.hasDirection));
    $('reactiveFields').classList.toggle('hidden', !isReactive);
    if (isReactive) updateTypingInfo(null);
  }

  const ICON_PATHS: Record<string, string> = {
    grid: '<rect x="3" y="3" width="7.5" height="7.5"/><rect x="13.5" y="3" width="7.5" height="7.5"/><rect x="3" y="13.5" width="7.5" height="7.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    flame:
      '<path d="M12 2.5c1.4 3.8 4.8 5.2 4.8 8.8a4.8 4.8 0 0 1-9.6 0c0-1.5.6-2.9 1.7-4.3.2 1.5 1 2.3 2 2.6-.4-2.6.1-5 1.1-7.1z"/>',
    sparkle:
      '<path d="M12 2.5l1.8 6.1 6.2 1.9-6.2 1.9L12 18.5l-1.8-6.1L4 10.5l6.2-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    play: '<path d="M7 4.5l12.5 7.5L7 19.5z"/>',
    zap: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 16.5l9 5 9-5"/>',
  };

  function iconSvg(name: string) {
    const path = ICON_PATHS[name] || ICON_PATHS.grid;
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${path}</svg>`;
  }

  function collectionOptions() {
    return [
      { value: 'all', label: 'All styles', icon: 'grid', count: LIBRARY_COUNTS.total },
      { value: 'top', label: 'Top picks', icon: 'star', count: LIBRARY_COUNTS.top },
      { value: 'popular', label: 'Popular', icon: 'flame', count: LIBRARY_COUNTS.popular },
      { value: 'unique', label: 'Unique & unusual', icon: 'sparkle', count: LIBRARY_COUNTS.unique },
      { value: 'curated', label: 'Curated animations', icon: 'play', count: CURATED_ANIMS.length },
      { value: 'reactive', label: 'Reactive typing', icon: 'zap', count: REACTIVE_STYLES.length },
      ...STYLE_FAMILIES.map((fam) => ({
        value: fam.id,
        label: fam.label,
        icon: 'layers',
        count: STYLE_VARIANTS,
        family: true,
      })),
    ];
  }

  function paletteStrip(colors: number[][]) {
    const stops = colors.map(rgbToHex);
    return stops.length > 1 ? 'linear-gradient(105deg, ' + stops.join(', ') + ')' : stops[0];
  }

  function updateStyleFamilyButton() {
    const btnLabel = $('styleFamilyBtnLabel');
    const btnIcon = $('styleFamilyBtnIcon');
    if (!btnLabel) return;
    const opt =
      collectionOptions().find((o) => o.value === state.styleFamilyFilter) ||
      collectionOptions()[0];
    btnLabel.textContent = `${opt.label} (${opt.count})`;
    if (btnIcon) btnIcon.innerHTML = iconSvg(opt.icon);
  }

  function renderCollectionList() {
    const list = $('collectionMenu');
    if (!list) return;
    list.innerHTML = '';
    let sepAdded = false;
    for (const opt of collectionOptions()) {
      if ('family' in opt && opt.family && !sepAdded) {
        sepAdded = true;
        const sep = document.createElement('div');
        sep.className = 'collection-sep';
        sep.textContent = 'Style families';
        list.appendChild(sep);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'collection-option';
      btn.setAttribute('role', 'option');
      btn.dataset.value = opt.value;
      const selected = opt.value === state.styleFamilyFilter;
      if (selected) btn.classList.add('selected');
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      const icon = document.createElement('span');
      icon.className = 'opt-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = iconSvg(opt.icon);
      const label = document.createElement('span');
      label.className = 'collection-label';
      label.textContent = opt.label;
      const count = document.createElement('span');
      count.className = 'collection-count';
      count.textContent = String(opt.count);
      btn.appendChild(icon);
      btn.appendChild(label);
      btn.appendChild(count);
      btn.addEventListener('click', () => {
        const sel = $('styleFamily');
        if (sel) sel.value = opt.value;
        closeCollectionMenu();
        onStyleFamilyChange(opt.value);
      });
      list.appendChild(btn);
    }
  }

  function openCollectionMenu() {
    if (!settingsEditable()) return;
    const menu = $('collectionMenu');
    const btn = $('styleFamilyBtn');
    if (!menu) return;
    renderCollectionList();
    menu.classList.remove('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    menu.querySelector<HTMLElement>('.selected')?.focus({ preventScroll: true });
    if (gsap && !prefersReducedMotion()) {
      try {
        gsap.fromTo(
          menu,
          { autoAlpha: 0, y: -6 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.2,
            ease: 'power2.out',
            clearProps: 'opacity,visibility,transform',
          }
        );
      } catch (_) {
        /* noop */
      }
    }
  }

  function closeCollectionMenu() {
    const menu = $('collectionMenu');
    const btn = $('styleFamilyBtn');
    if (menu?.contains(document.activeElement)) btn?.focus({ preventScroll: true });
    if (menu) menu.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function toggleCollectionMenu() {
    const menu = $('collectionMenu');
    if (menu && !menu.classList.contains('hidden')) closeCollectionMenu();
    else openCollectionMenu();
  }

  function onStyleFamilyChange(value: string) {
    state.styleFamilyFilter = value;
    updateStyleFamilyButton();
    populateStyleList();
    scheduleSavePrefs();
  }

  function renderStyleCustomList(filtered: StyleEntry[]) {
    const list = $('styleCustomList');
    if (!list) return;
    list.innerHTML = '';
    list.removeAttribute('aria-activedescendant');
    list.scrollTop = 0;
    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'style-empty';
      empty.textContent = 'No styles match that filter.';
      list.appendChild(empty);
      return;
    }
    for (const e of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'style-option';
      btn.tabIndex = -1;
      btn.dataset.styleId = e.id;
      btn.setAttribute('role', 'option');
      const selected = e.id === state.selectedStyleId;
      if (selected) btn.classList.add('selected');
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      const icon = document.createElement('span');
      icon.className = 'style-spectrum';
      icon.setAttribute('aria-hidden', 'true');
      const colours = e.defaultPalette?.colors.slice(0, e.defaultPalette.count) ?? PALETTE_DEFAULTS;
      icon.style.background = paletteStrip(colours);
      icon.style.setProperty('--spectrum', paletteStrip([...colours, colours[0]]));
      btn.disabled = !settingsEditable();
      btn.id = 'option-' + e.id;
      if (selected) list.setAttribute('aria-activedescendant', btn.id);
      btn.title = e.name;
      const name = document.createElement('span');
      name.className = 'opt-name';
      name.textContent = e.name;
      const meta = document.createElement('span');
      meta.className = 'opt-meta';
      meta.textContent =
        e.kind === 'anim' ? 'Animation' : e.kind === 'reactive' ? 'Reactive' : e.familyLabel;
      btn.appendChild(icon);
      btn.appendChild(name);
      btn.appendChild(meta);
      btn.addEventListener('click', () => {
        chooseStyle(e.id);
        if (e.kind === 'reactive') blurActiveControl();
        autoPlaySelected();
      });
      list.appendChild(btn);
    }
  }

  function syncCustomStyleSelection() {
    const list = $('styleCustomList');
    if (!list || !list.children) return;
    Array.from(list.querySelectorAll<HTMLElement>(':scope > *')).forEach((el) => {
      if (!el.dataset || !el.dataset.styleId) return;
      const selected = el.dataset.styleId === state.selectedStyleId;
      el.classList.toggle('selected', selected);
      el.classList.remove('active');
      if (selected) list.setAttribute('aria-activedescendant', el.id);
      el.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
  }

  function presetEntryLabel(p: Snapshot) {
    if (p.tab === 'animator') return 'Animator';
    if (p.tab === 'presets') {
      const eff = LEGACY_EFFECTS.find((e) => e.id === Number(p.effect));
      return 'Archived · ' + (eff ? eff.name : 'Effect ' + p.effect);
    }
    const entry = LIBRARY_BY_ID.get(p.selectedStyleId);
    return entry ? `${entry.familyLabel} · ${entry.name}` : 'Style preset';
  }

  const renderSavedPresets = createSavedLibrary(
    KEYS,
    () => state.savedPresets,
    presetEntryLabel,
    (id) => enqueueAction(() => applySavedPreset(id)),
    (items) => {
      if (!storeLibrary(items)) {
        $('savedHint').textContent = 'Could not update local storage. Check browser space.';
        return;
      }
      state.savedPresets = items;
      libraryMigrated = true;
      renderSavedPresets();
    },
    settingsEditable
  );

  function presetName() {
    if (state.activeTab === 'animator') return animator.name;
    return currentSelectedEntry()?.name || 'My preset';
  }

  function renderSavePresetSummary() {
    const wrap = $('savePresetSummary');
    if (!wrap) return;
    wrap.innerHTML = '';
    const entry = LIBRARY_BY_ID.get(state.selectedStyleId);
    const title = document.createElement('div');
    title.className = 'save-summary-title';
    title.textContent = presetName();
    const sub = document.createElement('div');
    sub.className = 'save-summary-sub';
    if (state.activeTab === 'animator') {
      const loop = animator.sequence;
      const tracks = Object.keys(loop.tracks ?? {}).length;
      const layers = loop.overlays.length + 1;
      sub.textContent = [
        'Animator', loop.frames.length + (loop.frames.length === 1 ? ' frame' : ' frames'),
        layers + (layers === 1 ? ' layer' : ' layers'), (elapsedMs(loop) / 1000).toFixed(2) + ' s',
        tracks && tracks + (tracks === 1 ? ' key track' : ' key tracks'),
      ].filter(Boolean).join(' · ');
      wrap.append(title, sub);
      return;
    }
    if (entry) {
      const kind =
        entry.kind === 'reactive'
          ? 'Reactive typing'
          : entry.kind === 'anim'
            ? 'Animation'
            : 'Generated style';
      sub.textContent = `${entry.familyLabel} · ${kind}`;
    } else {
      sub.textContent = 'Style library';
    }
    wrap.appendChild(title);
    wrap.appendChild(sub);
    const swatches = document.createElement('div');
    swatches.className = 'save-summary-swatches';
    const pal = activePalette();
    for (const rgb of pal) {
      const chip = document.createElement('span');
      chip.className = 'save-summary-chip';
      chip.title = rgbToHex(rgb);
      if (chip.style) chip.style.background = rgbToHex(rgb);
      swatches.appendChild(chip);
    }
    wrap.appendChild(swatches);
    const grid = document.createElement('div');
    grid.className = 'save-summary-grid';
    const rows = [
      ['Brightness', Math.round(state.brightnessPercent) + '%'],
      ['Palette', state.paletteCount + (state.paletteCount === 1 ? ' colour' : ' colours')],
      ['Speed', Number(state.styleSpeed).toFixed(1) + '×'],
      ['Sharpness', String(Math.round(state.sharpness))],
      ['Smoothing', Math.round(state.smoothing) + '%'],
      ['Frame rate', state.targetFps + ' fps'],
    ];
    if (entry && entry.kind === 'reactive') {
      rows.push(['Duration', Number(state.typingDuration).toFixed(2) + ' s']);
      rows.push(['Intensity', Math.round(state.typingIntensity * 100) + '%']);
    } else if (entry && entry.kind === 'anim') {
      rows.push(['Direction', String(state.animDirection).toUpperCase()]);
    }
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      row.className = 'save-summary-row';
      const a = document.createElement('span');
      a.textContent = label;
      const b = document.createElement('span');
      b.textContent = value;
      row.appendChild(a);
      row.appendChild(b);
      grid.appendChild(row);
    }
    wrap.appendChild(grid);
  }

  function openSavePresetModal() {
    $('presetError').textContent = '';
    if (state.activeTab !== 'animator' && !settingsEditable()) {
      setStatus('Connect a keyboard first.', 'err');
      return;
    }
    renderSavePresetSummary();
    const input = $('savedPresetName');
    if (input) {
      input.value = presetName();
    }
    closeCollectionMenu();
    closeColorPicker();
    openModal('savePresetModal');
    if (input && input.focus) {
      setTimeout(() => {
        try {
          input.focus();
          input.select();
        } catch (_) {
          /* noop */
        }
      }, 60);
    }
  }

  function saveCurrentPreset() {
    const input = $('savedPresetName');
    const name = input.value.trim() || presetName();
    const baseTab = state.activeTab === 'animator' ? 'animator' : 'styles';
    if (state.savedPresets.length >= MAX_PRESETS) {
      $('presetError').textContent = 'All 40 slots are full. Delete a saved preset to make space.';
      return false;
    }
    const snapshot: Snapshot = {
      animation: baseTab === 'animator' ? animator.serialize() : undefined,
      id: 'sp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name.slice(0, 48),
      createdAt: Date.now(),
      tab: baseTab,
      selectedStyleId: state.selectedStyleId,
      targetFps: state.targetFps,
      paletteCount: state.paletteCount,
      palette: state.palette.map((c) => rgbToHex(c)),
      styleSpeed: clamp(parseFloat($('styleSpeed').value) || state.styleSpeed || 1, 0.1, 3),
      animDirection: $('animDirection').value || state.animDirection || 'lr',
      typingDuration: clamp(
        parseFloat($('typingDuration').value) || state.typingDuration || 0.65,
        0.15,
        1.5
      ),
      typingIntensity: clamp((Number($('typingIntensity').value) || 100) / 100, 0.2, 1.5),
      brightnessPercent: baseTab === 'animator' ? loopGain() : state.brightnessPercent,
      sharpness: state.sharpness,
      smoothing: state.smoothing,
    };
    const items = [snapshot, ...state.savedPresets];
    if (!storeLibrary(items)) {
      $('presetError').textContent = 'Could not save. Check available browser storage.';
      return false;
    }
    libraryMigrated = true;
    state.savedPresets = items;
    input.value = '';
    renderSavedPresets(true);
    choices.sync();
    savePrefsNow();
    setStatus('Saved preset: ' + snapshot.name, 'ok');
    return true;
  }

  function restoreSavedLookControls(p: Snapshot) {
    if (finite(p.targetFps)) {
      state.targetFps = p.targetFps;
      $('fps').value = String(p.targetFps);
      $('fpsVal').textContent = p.targetFps + ' fps';
    }
    state.brightnessPercent = clamp(
      Number.isFinite(p.brightnessPercent) ? p.brightnessPercent : 100,
      0,
      100
    );
    state.sharpness = clamp(Number.isFinite(p.sharpness) ? p.sharpness : 35, 0, 100);
    state.smoothing = clamp(Number(p.smoothing) || 0, 0, 90);
    if ($('brightness')) {
      $('brightness').value = String(state.brightnessPercent);
      $('brightnessVal').textContent = Math.round(state.brightnessPercent) + '%';
    }
    if ($('sharpness')) {
      $('sharpness').value = String(state.sharpness);
      $('sharpnessVal').textContent = String(Math.round(state.sharpness));
    }
    if ($('smoothing')) {
      $('smoothing').value = String(state.smoothing);
      $('smoothingVal').textContent = Math.round(state.smoothing) + '%';
    }
    refreshRangeFills();
  }

  async function applySavedPreset(id: string) {
    const p = state.savedPresets.find((x) => x.id === id);
    if (!p || p.tab === 'presets') return;

    display.transition();
    if (p.tab === 'animator') {
      setLoopGain(p.brightnessPercent);
      visit('animator');
      $('workbench').scrollTop = document.querySelector<HTMLElement>('.desk-left')!.scrollTop = 0;
      if (window.innerWidth <= 1140) window.scrollTo(0, 0);
      state.activeTab = 'animator';
      animator.open(p.animation ?? '');
      applyActiveTabUi();
      scheduleSavePrefs();
      setStatus('Opened ' + p.name + '. Undo restores the previous draft.', 'ok');
      return;
    }
    restoreSavedLookControls(p);
    if (p.selectedStyleId && LIBRARY_BY_ID.has(p.selectedStyleId)) {
      state.selectedStyleId = p.selectedStyleId;
    }
    state.styleFamilyFilter = 'all';
    state.styleSearch = '';
    if ($('styleFamily')) $('styleFamily').value = 'all';
    if ($('styleSearch')) $('styleSearch').value = '';
    updateStyleFamilyButton();
    populateStyleList();
    updateStyleSelection();
    // Restore the saved look after applying style defaults.
    state.paletteCount = clamp(Number(p.paletteCount) || 1, 1, 6);
    if (Array.isArray(p.palette) && p.palette.length) {
      state.palette = padPaletteToSix(
        p.palette.map((h) => hexToRgb(h)),
        state.paletteCount
      );
    }
    state.sharpness = clamp(Number.isFinite(p.sharpness) ? p.sharpness : 35, 0, 100);
    state.smoothing = clamp(Number(p.smoothing) || 0, 0, 90);
    state.styleSpeed = clamp(Number(p.styleSpeed) || 1, 0.1, 3);
    state.animSpeed = state.styleSpeed;
    state.animDirection = ['lr', 'rl', 'tb', 'bt'].includes(p.animDirection)
      ? p.animDirection
      : 'lr';
    state.typingDuration = clamp(Number(p.typingDuration) || 0.65, 0.15, 1.5);
    state.typingIntensity = clamp(Number(p.typingIntensity) || 1, 0.2, 1.5);
    if ($('styleSpeed')) {
      $('styleSpeed').value = String(state.styleSpeed);
      $('styleSpeedVal').textContent = Number(state.styleSpeed).toFixed(1) + '×';
    }
    if ($('animDirection')) $('animDirection').value = state.animDirection;
    if ($('typingDuration')) {
      $('typingDuration').value = String(state.typingDuration);
      $('typingDurationVal').textContent = Number(state.typingDuration).toFixed(2) + ' s';
    }
    if ($('typingIntensity')) {
      $('typingIntensity').value = String(Math.round(state.typingIntensity * 100));
      $('typingIntensityVal').textContent = Math.round(state.typingIntensity * 100) + '%';
    }
    restoreSavedLookControls(p);
    updatePaletteUi();
    syncColorSwatches();
    const entry = LIBRARY_BY_ID.get(state.selectedStyleId);
    if (entry) {
      updateSelectedEntryUi(entry);
      $('paletteStyleName').textContent = entry.name + ' / saved palette';
    }
    applyActiveTabUi();
    if (state.connected && state.writesAllowed) {
      await startSelectedEntry();
      setStatus(`Applied saved preset “${p.name}”.`, 'ok');
    } else {
      previewSelectedStyle();
      setStatus(`Loaded saved preset “${p.name}”. Previewing locally.`, 'ok');
    }
    for (const row of document.querySelectorAll<HTMLElement>('.library-row')) {
      row.classList.toggle('applied', row.dataset.presetId === id);
    }
    scheduleSavePrefs();
  }

  function buildStyleOptions() {
    const famSel = $('styleFamily');
    famSel.innerHTML = '';
    const addOpt = (value: string, label: string) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      famSel.appendChild(opt);
      return opt;
    };
    for (const opt of collectionOptions()) {
      addOpt(opt.value, `${opt.label} (${opt.count})`);
      if (opt.value === 'reactive') {
        const sep = addOpt('__sep', 'Style families');
        sep.disabled = true;
      }
    }
    famSel.value = state.styleFamilyFilter;
    updateStyleFamilyButton();
    renderCollectionList();
    populateStyleList();
  }

  function populateStyleList() {
    const fam = state.styleFamilyFilter;
    const q = state.styleSearch.trim().toLowerCase();
    const filtered = LIBRARY.filter((e) => {
      if (fam === 'top' && !e.tags.top) return false;
      if (fam === 'popular' && !e.tags.popular) return false;
      if (fam === 'unique' && !e.tags.unique) return false;
      if (fam === 'curated' && e.kind !== 'anim') return false;
      if (fam === 'reactive' && e.kind !== 'reactive') return false;
      if (
        fam !== 'all' &&
        fam !== 'top' &&
        fam !== 'popular' &&
        fam !== 'unique' &&
        fam !== 'curated' &&
        fam !== 'reactive'
      ) {
        if (e.kind !== 'generated' || e.family !== fam) return false;
      }
      if (!q) return true;
      return (e.name + ' ' + e.familyLabel + ' ' + (e.desc || '')).toLowerCase().includes(q);
    });
    state.styleFiltered = filtered;

    const sel = $('styleSelect');
    sel.innerHTML = '';
    for (const e of filtered) {
      const opt = document.createElement('option');
      opt.value = e.id;
      opt.textContent = `${e.name} — ${e.familyLabel}`;
      sel.appendChild(opt);
    }
    $('styleCount').textContent = `${filtered.length} of ${LIBRARY.length}`;
    // Filtering changes the list only. Keep playback, palette and edits until a pick.
    sel.value = state.selectedStyleId;
    renderStyleCustomList(filtered);
    for (const id of ['prevStyle', 'nextStyle', 'shuffleStyle'] as const) {
      $(id).disabled = !filtered.length || !settingsEditable();
    }
  }

  function updateStyleSelection() {
    const entry = LIBRARY_BY_ID.get(state.selectedStyleId);
    if (!entry) return;
    previewPulses.length = 0;
    if (entry.kind === 'generated') {
      $('styleHint').textContent =
        `${entry.familyLabel}: ${entry.familyDesc} — variant ${entry.style.variant + 1}/${STYLE_VARIANTS}.`;
    } else {
      $('styleHint').textContent = `${entry.familyLabel}: ${entry.desc}`;
    }
    if (!state.keepStylePreset) {
      applyPaletteForStyle(entry);
      applyStyleDefaultsForEntry(entry);
    } else {
      const nameEl = $('paletteStyleName');
      if (nameEl) nameEl.textContent = `${entry.name} · current palette kept`;
    }
    updateSelectedEntryUi(entry);
    refreshRangeFills();
    syncCustomStyleSelection();
    if (isLocalStyle()) updateUi();
    else syncStage();
  }

  let localPaused = prefersReducedMotion();
  const previewClock = createPreviewClock(
    (time) => applyFrameSmoothing(renderEntryFrame(currentSelectedEntry(), time)),
    (frame) => {
      state.browseFrame = frame;
      drawPreviewFrame(frame, state.brightnessPercent / 100, previewClock.time);
    },
    () => state.targetFps
  );

  function hasStyleControls() {
    return state.activeTab === 'styles' || state.activeTab === 'saved';
  }

  function isLocalStyle() {
    return !state.connected && !state.streaming && !state.previewOnly && hasStyleControls();
  }

  function syncStage() {
    syncDevicePrompt();
    const styles = state.activeTab === 'styles';
    const editing = state.activeTab === 'animator';
    animator.sync(
      editing && !state.subpage,
      state.streaming && state.streamMode === 'animator',
      state.connected && state.writesAllowed,
      state.actionBusy
    );
    const label = editing
      ? animator.name
      : currentSelectedEntry()?.name || 'Style library';
    setStageTitle($('nowPlaying'), label);
    for (const id of ['prevStyle', 'nextStyle', 'shuffleStyle'] as const) {
      $(id).classList.toggle('hidden', !styles);
      $(id).disabled = !settingsEditable() || !state.styleFiltered.length || state.actionBusy;
    }
    $('btnPlayPause').classList.toggle(
      'hidden',
      !showLiveOutput() || (!hasStyleControls() && !state.streaming && !state.previewOnly)
    );
    const running = isLocalStyle() && !localPaused;
    previewClock.setRunning(running && !document.hidden && !state.subpage,
      editing && !state.connected && !localPaused && !document.hidden && !state.subpage);
    $('streamState').parentElement?.classList.toggle(
      'playing',
      running || animator.playing || (showLiveOutput() && (state.streaming || state.previewOnly) && !state.paused)
    );
  }

  function stepStyle(step: -1 | 0 | 1) {
    const entries = state.styleFiltered;
    const n = entries.length;
    if (!n) return;
    const current = entries.findIndex((e) => e.id === state.selectedStyleId);
    const delta = step || 1 + Math.floor(Math.random() * Math.max(1, n - 1));
    const next = current < 0 && step ? (step < 0 ? n - 1 : 0) : (current + delta + n) % n;
    chooseStyle(entries[next].id);
    const list = $('styleCustomList');
    const row = list.children[next];
    if (row instanceof HTMLElement) list.scrollTop = row.offsetTop - (list.clientHeight - row.clientHeight) / 2;
    autoPlaySelected();
  }

  function showSection(name: string, animate = true) {
    document.querySelectorAll<HTMLButtonElement>('[data-section]').forEach((button) => {
      const active = button.dataset.section === name;
      const section = $(button.getAttribute('aria-controls')!);
      const changed = section.classList.contains('hidden');
      section.classList.toggle('hidden', !active);
      button.setAttribute('aria-pressed', String(active));
      if (changed && active && animate) revealSections([section]);
    });
    closeColorPicker();
  }

  function previewSelectedStyle() {
    if (state.activeTab === 'animator') {
      redrawPreview();
      return;
    }
    const entry = LIBRARY_BY_ID.get(state.selectedStyleId);
    if (!entry || state.streaming) return;
    const tmp = renderEntryFrame(entry, isLocalStyle() ? previewClock.time : 0.8);
    state.browseFrame = tmp;
    drawPreviewFrame(tmp, state.brightnessPercent / 100, isLocalStyle() ? previewClock.time : 0.8);
  }

  function chooseStyle(id: string) {
    if (!LIBRARY_BY_ID.has(id)) return;
    if (state.selectedStyleId !== id) display.transition();
    if (isLocalStyle()) state.smoothBuf = null;
    if (!state.connected && $('status').classList.contains('ok')) setStatus('');
    state.selectedStyleId = id;
    $('styleSelect').value = id;
    updateStyleSelection();
    if (!isLocalStyle() || localPaused) previewSelectedStyle();
    scheduleSavePrefs();
  }

  async function startSelectedEntry() {
    if (!ensureWritable()) return;
    if (state.streaming) stopStreaming(true);
    await settleInflight();
    await stopDaemonForLocalWrites();
    blurActiveControl();
    const entry = LIBRARY_BY_ID.get(state.selectedStyleId);
    if (!entry) {
      setStatus('Choose a style first.', 'err');
      return;
    }
    state.styleSpeed = parseFloat($('styleSpeed').value) || 1;
    state.animSpeed = state.styleSpeed;
    if (entry.kind === 'reactive') {
      await startTypingOverlay(entry);
      return;
    }
    if (entry.kind === 'anim') {
      state.animMode = entry.mode;
      state.animDirection = $('animDirection').value;
      const ok = await beginStream('anim');
      if (ok) setStatus(`Running animation: ${entry.name}.`, 'ok');
      return;
    }
    state.activeStyle = entry.style;
    const ok = await beginStream('style');
    if (ok) setStatus(`Running style: ${entry.name} (${entry.familyLabel}).`, 'ok');
  }

  // ---------------------------------------------------------------- save / reset

  async function resumeStreamAfterSave(resume: { mode: StreamMode; elapsed: number } | null) {
    if (!resume) return false;
    const ok = await beginStream(resume.mode);
    if (ok) {
      // Continue from where the animation was before the flash write paused it.
      state.streamStart = performance.now() - resume.elapsed * 1000;
    }
    return ok;
  }

  async function saveLightingToFlash() {
    if (!state.connected || !state.writesAllowed) {
      setStatus('Connect a supported keyboard first.', 'err');
      return;
    }
    // Capture the visible frame before releasing a daemon preview or pausing a stream.
    const frameToSave = previewFrame()?.slice();
    if (!frameToSave) {
      setStatus('Choose a style to preview before saving a frame.', 'warn');
      return;
    }
    const wasStreaming = state.streaming;
    const modeBefore = state.streamMode;
    await stopDaemonForLocalWrites();
    const resume = wasStreaming && modeBefore
      ? { mode: modeBefore, elapsed: (performance.now() - state.streamStart) / 1000 }
      : null;
    if (wasStreaming) stopStreaming(true);
    await settleInflight();
    try {
      setStatus('Saving lighting to keyboard flash…');
      await sendFrame(frameToSave, undefined);
      await writeLightInfoRaw(customLight);
      await send(buildSaveLightingPacket());
      await delay(300);
      $('saveInfo').textContent =
        `Saved a still frame at ${new Date().toLocaleTimeString()}. It stays on the keyboard after unplugging.`;
      if (resume) {
        const ok = await resumeStreamAfterSave(resume);
        if (ok) {
          const modeName =
            resume.mode === 'style'
              ? 'style'
              : resume.mode === 'typing'
                ? 'reactive typing'
                : 'animation';
          setStatus(
            `Saved still frame to keyboard flash. ${modeName} is running again while this page stays open; once the browser closes the keyboard shows that frame.`,
            'ok'
          );
        } else {
          setStatus('Saved still frame to keyboard flash, but could not resume streaming.', 'warn');
        }
      } else {
        setStatus('Still frame saved to keyboard. Use Run in background to keep an animation playing.', 'ok');
      }
    } catch (err) {
      setStatus('Save failed: ' + errorMessage(err), 'err');
      if (resume) {
        const ok = await resumeStreamAfterSave(resume);
        if (ok) setStatus('Save failed: ' + errorMessage(err) + ' — animation resumed.', 'warn');
      }
    }
  }

  function resetControls() {
    state.animMode = 'rainbowWave';
    state.animSpeed = 1;
    state.animDirection = 'lr';
    state.styleSpeed = 1;
    state.styleFamilyFilter = 'all';
    state.styleSearch = '';
    state.typingDuration = 0.65;
    state.typingIntensity = 1;
    state.sharpness = 35;
    state.smoothing = 0;
    state.targetFps = 60;
    state.activeReactive = null;
    $('smoothing').value = '0';
    $('smoothingVal').textContent = '0%';
    $('fps').value = '60';
    $('fpsVal').textContent = '60 fps';
    state.smoothBuf = null;
    const entry = currentSelectedEntry();
    if (entry) {
      delete state.customPalettes[entry.id];
      delete state.styleOverrides[entry.id];
    }
    $('animDirection').value = 'lr';
    $('styleFamily').value = 'all';
    updateStyleFamilyButton();
    $('styleSearch').value = '';
    updatePaletteUi();
    populateStyleList();
    updateStyleSelection();
    refreshRangeFills();
    scheduleSavePrefs();
  }

  async function resetLighting() {
    if (!state.connected || !state.writesAllowed) {
      setStatus('Connect a supported keyboard first.', 'err');
      return;
    }
    await stopDaemonForLocalWrites();
    if (state.streaming) stopStreaming(true);
    await settleInflight();
    resetControls();

    state.brightnessPercent = 100;
    $('brightness').value = '100';
    $('brightnessVal').textContent = '100%';

    try {
      setStatus('Resetting lighting to default and saving…');
      await writeLightInfo({
        effect: 2,
        speed: 128,
        r: 255,
        g: 255,
        b: 255,
        brightness: BRIGHTNESS_MAX,
      });
      state.browseFrame = new Uint8Array(TOTAL_SLOTS * 3).fill(255);
      redrawPreview();
      await send(buildSaveLightingPacket());
      await delay(300);
      $('saveInfo').textContent =
        `Lighting reset to default static white and saved to flash at ${new Date().toLocaleTimeString()}.`;
      setStatus('Lighting reset to default static white and saved to keyboard flash.', 'ok');
      savePrefsNow();
    } catch (err) {
      setStatus('Reset failed: ' + errorMessage(err), 'err');
    }
  }

  // ---------------------------------------------------------------- background daemon

  const fetchDaemon = createDaemonClient(KEYS, LIBRARY_BY_ID);

  function buildBackgroundConfig() {
    const entry = LIBRARY_BY_ID.get(state.selectedStyleId);
    if (!entry) return null;
    const cfg: { name: string } & Record<string, unknown> = {
      id: entry.id,
      name: entry.name,
      kind: entry.kind,
      palette: activePalette().map((c) => c.slice()),
      brightness: state.brightnessPercent,
      sharpness: state.sharpness,
      smoothing: state.smoothing,
      fps: state.targetFps,
      gains: { ...state.gains },
      gainsVersion: GAINS_VERSION,
      speed: parseFloat($('styleSpeed').value) || 1,
      direction: $('animDirection').value,
    };
    if (entry.kind === 'generated') {
      cfg.family = entry.style.family;
      cfg.params = entry.style.params;
    } else if (entry.kind === 'anim') {
      cfg.mode = entry.mode;
    } else {
      cfg.lightingDepth = state.lightingDepth;
      cfg.kernel = entry.reactive.kernel;
      cfg.reactiveParams = entry.reactive.params || {};
      cfg.duration = parseFloat($('typingDuration').value) || 0.65;
      cfg.intensity = (Number($('typingIntensity').value) || 100) / 100;
    }
    return cfg;
  }

  function bgStatusText(msg: string) {
    const el = $('bgStatus');
    if (el) {
      el.textContent = msg;
      el.title = msg;
    }
  }

  let pendingBackground = '';
  async function refreshBackgroundStatus() {
    const previous = state.bgRunning;
    const pending = pendingBackground;
    if (typeof fetch !== 'function') return;
    try {
      const st = await fetchDaemon('/status', {}, 700);
      if (pending !== pendingBackground) return;
      $('daemonDock').dataset.state = st.state;
      const tray = st.runtime === 'exe' ? (st.development ? 'EXE (dev)' : 'EXE')
        : st.runtime === 'python' ? 'Python' : 'Tray';
      if (st.state === 'running') {
        output.reset();
        lastLight = null;
        state.bgRunning = true;
        state.bgWasRunning = true;
        state.bgLastConfig = st.config || null;
        const rate = st.fps ? Math.round(st.fps) + ' fps' + (st.config ? ' · target ' + st.config.fps : '') : 'Starting';
        bgStatusText('Playing · ' + (st.style || 'Background playback') + '\n' + tray + ' · ' + rate);
        if (pendingBackground && st.style === pendingBackground) {
          showNotice(
            'Running in background',
            st.style + ' will keep playing after you close the browser.'
          );
          pendingBackground = '';
        }
      } else if (st.state === 'waiting') {
        state.bgRunning = true;
        state.bgWasRunning = true;
        state.bgLastConfig = st.config || null;
        bgStatusText(tray + ' · Waiting for keyboard');
        if (pendingBackground) {
          showNotice(
            'Waiting for a keyboard',
            'The daemon saved ' + pendingBackground + '. Check the USB connection.',
            'warn'
          );
          pendingBackground = '';
        }
      } else {
        state.bgRunning = false;
        if (!state.bgDirty) state.bgWasRunning = false;
        bgStatusText(tray + (st.state === 'error' ? ' · Error' : ' · Idle'));
        if (pending) {
          showNotice(
            'Playback did not start',
            'Check your USB connection and the daemon in the system tray.',
            'warn'
          );
          pendingBackground = '';
        }
      }
    } catch (_) {
      if (pending !== pendingBackground) return;
      $('daemonDock').dataset.state = 'offline';
      if (pending) {
        showNotice(
          'Could not confirm playback',
          'Check the Windows tray before closing the browser.',
          'warn'
        );
        pendingBackground = '';
      }
      state.bgRunning = false;
      if (!state.bgDirty) state.bgWasRunning = false;
      bgStatusText('Tray unavailable');
    }
    if (previous !== state.bgRunning && !state.actionBusy) updateUi();
    else updateBgDirtyUi();
  }

  async function releaseDaemon(timeoutMs: number) {
    const device = state.device;
    const result = await fetchDaemon('/stop', { method: 'POST' }, timeoutMs);
    if (device && device === state.device && output.fromDaemon(result.lastFrame))
      lastLight = customLight;
  }

  function backgroundPayload(cfg: object) {
    return JSON.stringify({ ...cfg, ...output.forDaemon(prefersReducedMotion()) });
  }

  async function stopDaemonForLocalWrites() {
    if (typeof fetch !== 'function') return;
    pendingBackground = '';
    stopPreviewOnly();
    if (state.bgRunning || state.bgWasRunning) {
      markBackgroundDirty();
      if (!state.bgLastConfig) {
        try {
          const st = await fetchDaemon('/status', {}, 700);
          if (st && st.config && typeof st.config === 'object') state.bgLastConfig = st.config;
        } catch (_) {
          /* daemon not reachable */
        }
      }
      if (state.bgLastConfig) state.bgNeedsRestore = true;
    }
    try {
      await releaseDaemon(650);
      await delay(25);
    } catch (_) {
      /* daemon not running or already stopped */
    }
    refreshBackgroundStatus();
  }

  function restoreBackgroundOnUnload() {
    if (!state.bgNeedsRestore || !state.bgLastConfig || state.bgRestoreSent) return;
    state.bgRestoreSent = true;
    const payload = backgroundPayload(state.bgLastConfig);
    // Keep an explicit CORS origin for the packaged daemon even with a
    // no-referrer policy. A keepalive request can finish after navigation.
    try {
      if (typeof fetch === 'function' && 'keepalive' in Request.prototype) {
        void fetch(DAEMON_URL + '/config', {
          method: 'POST',
          mode: 'cors', credentials: 'omit', redirect: 'error',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      } else {
        navigator.sendBeacon?.(DAEMON_URL + '/config', new Blob([payload], { type: 'application/json' }));
      }
    } catch {
      // Best effort during page teardown.
    }
  }

  async function handOffLoop(capabilities: string[]) {
    if (!capabilities.includes('animator-v1')) {
      setStatus(
        'Download the updated daemon and restart it to run Animator loops in the background.',
        'warn'
      );
      return;
    }
    if (state.activeTab !== 'animator' || !ensureWritable()) return;
    const loop = animator.sequence;
    if (loop.reaction && !capabilities.includes('animator-reactive-v1')) {
      setStatus('Update the Windows daemon to play reactive loops in the background.', 'warn');
      return;
    }
    if ((loop.durations || loop.reaction?.triggers) && !capabilities.includes('animator-timing-v1')) {
      setStatus('Update the Windows daemon for per-frame timing and selected typing triggers.', 'warn');
      return;
    }
    if ((loop.tracks && !capabilities.includes('key-tracks-v1')) ||
        (interactive(loop) && !capabilities.includes('lighting-depth-v1'))) {
      setStatus('Update the Windows daemon to use key tracks and background trigger depth.', 'warn');
      return;
    }
    const cfg = {
      kind: 'animator',
      tracks: encodeTracks(loop),
      lightingDepth: interactive(loop) ? state.lightingDepth : undefined,
      durations: loop.durations,
      name: animator.name,
      ms: loop.ms,
      blend: loop.blend,
      reaction: loop.reaction,
      frames: loop.frames.map((_, i) => btoa(String.fromCharCode(...flatten(loop, i)))),
      fps: state.targetFps,
      brightness: loopGain(),
      gains: { ...state.gains },
      gainsVersion: GAINS_VERSION,
    };
    if (state.streaming) stopStreaming(true);
    stopPreviewOnly(false);
    await settleInflight();
    try {
      const result = await fetchDaemon(
        '/config',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: backgroundPayload(cfg),
        },
        2500
      );
      if (result?.ok !== true || result.kind !== 'animator') throw new Error('No acknowledgement');
    } catch {
      setStatus('The daemon did not confirm playback. Check its tray status and try again.', 'err');
      return;
    }
    output.reset();
    lastLight = null;
    state.bgRunning = state.bgWasRunning = true;
    state.bgDirty = state.bgNeedsRestore = state.bgRestoreSent = false;
    state.bgLastConfig = cfg;
    pendingBackground = cfg.name;
    bgStatusText('Starting ' + cfg.name);
    showNotice('Sent to the Windows daemon', 'Starting ' + cfg.name + '…');
    setStatus('Sent ' + cfg.name + ' to the Windows daemon. Run again to send edits.', 'ok');
    setTimeout(refreshBackgroundStatus, 450);
  }

  async function startInBackground() {
    if (!ensureWritable()) return;
    if (!boardFor(state.device)?.background) {
      setStatus(
        'The Windows daemon supports MAD68 HE V2, RGB and Ultra. Use direct playback for this model.',
        'warn'
      );
      return;
    }
    // Check reachability before stopping either stream. The tray may belong to another site.
    const tab = state.activeTab;
    const device = state.device;
    const status = await fetchDaemon('/status').catch(() => null);
    if (!status) {
      setStatus('Cannot reach the tray. Start it and choose “Open lighting studio” from its menu, or check the Setup guide for this site.', 'err');
      return;
    }
    if (state.activeTab !== tab || state.device !== device || !ensureWritable()) return;
    if (tab === 'animator') return handOffLoop(status.capabilities);
    const cfg = buildBackgroundConfig();
    if (!cfg) {
      setStatus('Choose a style in Style library first.', 'err');
      return;
    }
    if (cfg.kind === 'reactive' && !status.capabilities.includes('lighting-depth-v1')) {
      setStatus('Start the updated Windows daemon to use background trigger depth.', 'warn');
      return;
    }
    blurActiveControl();
    const wasStreaming = state.streaming;
    const wasPreviewOnly = state.previewOnly;
    const modeBefore = state.streamMode;
    const elapsedBefore = wasStreaming ? (performance.now() - state.streamStart) / 1000 : 0;
    if (wasPreviewOnly) stopPreviewOnly(false);
    if (wasStreaming) stopStreaming(true);
    await settleInflight();
    await delay(30);
    try {
      // Cleanly stop any previous daemon stream first; the updated daemon waits
      // for its worker to release the HID handle before replying.
      let stoppedOld = false;
      try {
        await releaseDaemon(700);
        stoppedOld = true;
      } catch (_) {
        /* not running yet */
      }
      if (stoppedOld) await delay(45);
      const result = await fetchDaemon('/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: backgroundPayload(cfg),
      });
      if (result.ok !== true) throw new Error('Daemon rejected the style');
      output.reset();
      lastLight = null;
      state.bgRunning = true;
      state.bgWasRunning = true;
      state.bgDirty = false;
      state.bgNeedsRestore = false;
      state.bgRestoreSent = false;
      state.bgLastConfig = cfg;
      updateBgDirtyUi();
      bgStatusText(`Daemon: starting ${cfg.name}…`);
      pendingBackground = cfg.name;
      showNotice('Sent to the Windows daemon', 'Starting ' + cfg.name + '…');
      if (state.connected) beginBackgroundPreview();
      setStatus('Sent ' + cfg.name + ' to the Windows daemon.', 'ok');
      setTimeout(refreshBackgroundStatus, 500);
    } catch (err) {
      bgStatusText('Daemon offline');
      let resumed = false;
      if (wasStreaming && modeBefore) {
        const ok = await beginStream(modeBefore);
        if (ok) {
          state.streamStart = performance.now() - elapsedBefore * 1000;
          resumed = true;
        }
      } else if (wasPreviewOnly) {
        beginBackgroundPreview();
        resumed = true;
      }
      setStatus(
        resumed
          ? 'The animation is still running here. Start the Windows tray app, then choose “Run in background” again.'
          : 'Start the Windows tray app, then choose “Run in background” again. See the setup guide for installation help.',
        'err'
      );
    }
  }

  async function stopBackground() {
    pendingBackground = '';
    let daemonStopped = false;
    try {
      await releaseDaemon(800);
      daemonStopped = true;
    } catch (_) {
      /* daemon not running */
    }
    const wasStreaming = state.streaming;
    stopPreviewOnly(false);
    if (wasStreaming) {
      stopStreaming(true);
      await settleInflight();
    }
    if (wasStreaming) updateUi();
    state.bgRunning = false;
    state.bgWasRunning = false;
    state.bgDirty = false;
    state.bgNeedsRestore = false;
    state.bgRestoreSent = false;
    state.bgLastConfig = null;
    updateBgDirtyUi();
    if (daemonStopped) {
      $('daemonDock').dataset.state = 'idle';
      showNotice('Background playback stopped', 'The daemon is idle.');
      bgStatusText('Daemon: stopped');
      setStatus(
        wasStreaming
          ? 'Lighting stopped (browser stream and background daemon).'
          : 'Background lighting stopped.'
      );
    } else {
      showNotice('Could not confirm stop', 'The Windows daemon did not respond.', 'warn');
      bgStatusText('Daemon: not running');
      setStatus(
        wasStreaming
          ? 'Browser lighting stream stopped. Background daemon was not running.'
          : 'Background daemon is not running.',
        wasStreaming ? 'ok' : 'warn'
      );
    }
  }

  // ---------------------------------------------------------------- UI bindings

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function revealSections(sections: Element[]) {
    if (!sections.length || prefersReducedMotion() || document.hidden) return;
    gsap.fromTo(
      sections,
      { opacity: 0, y: 6 },
      {
        opacity: 1,
        y: 0,
        duration: 0.32,
        stagger: 0.028,
        ease: 'power3.out',
        overwrite: 'auto',
        clearProps: 'opacity,transform',
      }
    );
  }

  function activateTab(tab: Element | null, { focus = false, animate = true, fromHistory = false } = {}) {
    if (!(tab instanceof HTMLElement)) return;
    if (state.actionBusy && (state.activeTab === 'animator' || tab.dataset.tab === 'animator')) {
      if (fromHistory)
        actionQueue.then(() => {
          if (readRoute() === tab.dataset.tab) activateTab(tab, { fromHistory: true });
        });
      return;
    }
    const returning = Boolean(state.subpage);
    choices.close();
    closeSubpage();
    const prevTab = state.activeTab;
    if (window.innerWidth <= 1140) window.scrollTo(0, 0);
    if (!state.connected && $('status').classList.contains('ok')) setStatus('');
    closeCollectionMenu();
    const nextTab = tab.dataset.tab === 'animator' || tab.dataset.tab === 'saved' ? tab.dataset.tab : 'styles';
    if (prevTab !== nextTab && !state.tourActive) display.transition();
    if (prevTab !== nextTab && (prevTab === 'animator' || nextTab === 'animator')) {
      if (state.streaming && state.streamMode === 'animator') stopStreaming(true);
      if (state.streaming && nextTab === 'animator') {
        setStatus('Editing locally. ' + (currentSelectedEntry()?.name ?? 'Style') +
          (state.paused ? ' is paused on your keyboard.' : ' stays on your keyboard until you send the loop.'));
      } else setStatus('');
    }
    state.activeTab = nextTab;
    if (!state.tourActive) visit(nextTab, !fromHistory);
    if (returning || prevTab !== nextTab) {
      document.querySelector<HTMLElement>('.desk-left')!.scrollTop = 0;
      $('workbench').scrollTop = 0;
    }
    applyActiveTabUi();
    updateUi();
    if (focus) {
      try {
        tab.focus();
      } catch (_) {
        /* noop */
      }
    }
    const panel = $('tab-' + state.activeTab);
    if (animate && returning) initUiMotion();
    else if (animate && panel && prevTab !== state.activeTab) {
      const changed = Array.from(panel.children).filter((el) => el.getClientRects().length);
      if (state.activeTab === 'animator') changed.unshift($('timeline'));
      else if (prevTab === 'animator') changed.unshift(document.querySelector('.adjustments')!);
      else changed.unshift($('settings-controls'));
      revealSections(changed);
    }
    closeMobileMenu();
    scheduleSavePrefs();
  }

  function initUiMotion() {
    revealSections(
      Array.from(
        document.querySelectorAll<HTMLElement>('.stage-title, .stage-readout, .adjustments, .workbench')
      )
    );
  }

  function autoPlaySelected() {
    if (!state.connected || !state.writesAllowed) return;
    if (!hasStyleControls()) return;
    enqueueAction(() => startSelectedEntry());
  }

  function openSubpage(name: string, push = true) {
    if (name !== 'setup' && name !== 'privacy') return;
    const desk = $('desk');
    const view = $('subpageView');
    if (!desk || !view) return;
    choices.close();
    const changed = state.subpage !== name;
    state.subpage = name;
    visit(name, push);
    if (window.innerWidth <= 1140) window.scrollTo(0, 0);
    desk.classList.add('subpage-open');
    view.classList.remove('hidden');
    const setupEl = $('subpage-setup');
    const privacyEl = $('subpage-privacy');
    if (setupEl) setupEl.classList.toggle('hidden', name !== 'setup');
    if (privacyEl) privacyEl.classList.toggle('hidden', name !== 'privacy');
    view.scrollTop = 0;
    document.querySelectorAll<HTMLElement>('.rail [data-subpage], .subpage-tab').forEach((el) => {
      el.classList.toggle('active', el.dataset.subpage === name);
      el.setAttribute('aria-current', el.dataset.subpage === name ? 'page' : 'false');
    });
    // A transform on the scroll container moves its fixed ASCII watermark.
    // Animate only the foreground, leaving the watermark in viewport space.
    if (changed)
      revealSections(
        Array.from(view.querySelectorAll('.subpage-doc:not(.hidden) > :not(.doc-ascii)')).slice(
          0,
          4
        )
      );
    syncStage();
    closeMobileMenu();
    closeCollectionMenu();
    closeColorPicker();
  }

  function closeSubpage() {
    if (!state.subpage) return;
    state.subpage = null;
    syncStage();
    const desk = $('desk');
    const view = $('subpageView');
    if (desk) desk.classList.remove('subpage-open');
    if (view) view.classList.add('hidden');
    document.querySelectorAll<HTMLElement>('.rail [data-subpage], .subpage-tab').forEach((el) => {
      el.classList.remove('active');
      el.removeAttribute('aria-current');
    });
    if (window.innerWidth <= 1140) window.scrollTo(0, 0);
  }

  function initHelpButtons() {
    if (typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll<HTMLElement>('.field > label[data-help]').forEach((label) => {
      const field = label.parentElement;
      if (!field || field.querySelector('.help-dot')) return;
      const head = document.createElement('div');
      head.className = 'field-head';
      field.insertBefore(head, label);
      head.appendChild(label);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'help-dot';
      btn.textContent = '?';
      btn.setAttribute('aria-label', label.dataset.help ?? '');
      const bubble = document.createElement('span');
      bubble.className = 'help-bubble';
      bubble.setAttribute('role', 'tooltip');
      bubble.textContent = label.dataset.help ?? '';
      btn.appendChild(bubble);
      head.appendChild(btn);
    });
  }

  function openModal(id: string) {
    choices.close();
    const el = $(id);
    if (!el) return;
    const panel = el.querySelector ? el.querySelector<HTMLElement>('.modal-panel') : null;
    const reduce = prefersReducedMotion();
    if (gsap && panel && !reduce) {
      try {
        gsap.killTweensOf([el, panel]);
        el.style.opacity = '';
        el.classList.remove('hidden');
        gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out' });
        gsap.fromTo(
          panel,
          { autoAlpha: 0, y: 24, scale: 0.972 },
          {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            duration: 0.4,
            ease: 'power3.out',
            clearProps: 'opacity,visibility,transform',
          }
        );
      } catch (_) {
        el.classList.remove('hidden');
      }
    } else {
      el.classList.remove('hidden');
    }
    state.lastModalFocus = document.activeElement;
    if (panel && panel.focus) {
      try {
        panel.focus();
      } catch (_) {
        /* noop */
      }
    }
  }

  function closeModal(id: string) {
    const el = $(id);
    if (!el || el.classList.contains('hidden')) return;
    const panel = el.querySelector ? el.querySelector<HTMLElement>('.modal-panel') : null;
    const finish = () => {
      el.classList.add('hidden');
      if (el.style) el.style.opacity = '';
      if (panel && panel.style) {
        panel.style.opacity = '';
        panel.style.visibility = '';
        panel.style.transform = '';
      }
    };
    if (gsap && panel && !prefersReducedMotion()) {
      try {
        gsap.killTweensOf([el, panel]);
        gsap.to(panel, { autoAlpha: 0, y: 14, scale: 0.98, duration: 0.18, ease: 'power2.in' });
        gsap.to(el, { opacity: 0, duration: 0.2, ease: 'power2.in', onComplete: finish });
      } catch (_) {
        finish();
      }
    } else {
      finish();
    }
    if (state.lastModalFocus instanceof HTMLElement) {
      try {
        state.lastModalFocus.focus();
      } catch (_) {
        /* noop */
      }
    }
  }

  function closeAllModals() {
    closeModal('helpModal');
    closeModal('feedbackModal');
    closeModal('savePresetModal');
    document.querySelector<HTMLDialogElement>('#imagePalette[open]')?.close();
  }

  let TOUR_STEPS: ReturnType<typeof tourSteps> = [];
  let tourOrigin: { tab: string; section?: string; guide: string | null; left: number; right: number; y: number } | null = null;

  function ensureTourDom() {
    const blockers = $('tourBlockers');
    if (
      blockers &&
      blockers.childNodes &&
      blockers.childNodes.length === 0 &&
      document.createElement
    ) {
      blockers.innerHTML = '';
      for (let i = 0; i < 4; i++) {
        const strip = document.createElement('div');
        blockers.appendChild(strip);
      }
    }
    const progress = $('tourProgress');
    if (progress && (!progress.childNodes || progress.childNodes.length !== TOUR_STEPS.length)) {
      progress.innerHTML = '';
      for (let i = 0; i < TOUR_STEPS.length; i++)
        progress.appendChild(document.createElement('span'));
    }
  }

  function styleBox(el: HTMLElement, top: number, left: number, width: number, height: number) {
    if (!el || !el.style) return;
    el.style.top = top + 'px';
    el.style.left = left + 'px';
    el.style.width = Math.max(0, width) + 'px';
    el.style.height = Math.max(0, height) + 'px';
  }

  function updateTourLayout() {
    if (!state.tourActive) return;
    const step = TOUR_STEPS[state.tourIndex];
    if (!step) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    let target = null;
    if (typeof document.querySelector === 'function') {
      try {
        target = document.querySelector(step.target);
      } catch (_) {
        target = null;
      }
    }
    let rect = null;
    if (target && typeof target.getBoundingClientRect === 'function') {
      const r = target.getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < vh) {
        const pad = 7;
        const top = Math.max(0, r.top - pad);
        const left = Math.max(0, r.left - pad);
        const right = Math.min(vw, r.right + pad);
        const bottom = Math.min(vh, r.bottom + pad);
        rect = { top, left, width: right - left, height: bottom - top, right, bottom };
      }
    }
    const spotlight = $('tourSpotlight');
    const blockers = $('tourBlockers');
    if (spotlight && spotlight.style) {
      if (rect) {
        spotlight.style.display = 'block';
        styleBox(spotlight, rect.top, rect.left, rect.width, rect.height);
      } else {
        spotlight.style.display = 'none';
      }
    }
    if (blockers && blockers.children) {
      const strips = Array.from(blockers.querySelectorAll<HTMLElement>(':scope > *'));
      if (!rect) {
        strips.forEach((el, i) => {
          if (i === 0) styleBox(el, 0, 0, vw, vh);
          else styleBox(el, 0, 0, 0, 0);
        });
      } else {
        const boxes = [
          [0, 0, vw, rect.top],
          [0, rect.bottom, vw, vh - rect.bottom],
          [0, rect.top, rect.left, rect.height],
          [rect.right, rect.top, vw - rect.right, rect.height],
        ];
        strips.forEach((el, i) => {
          const b = boxes[i] || [0, 0, 0, 0];
          styleBox(el, b[0], b[1], b[2], b[3]);
        });
      }
    }
    const tip = $('tourTooltip');
    const arrow = $('tourArrow');
    if (!tip || !tip.style) return;
    if (vw <= 680) {
      // CSS pins the tooltip as a bottom sheet on phones.
      tip.style.top = '';
      tip.style.left = '';
      tip.dataset.placement = '';
      tip.dataset.mobile = 'true';
      tip.classList.toggle(
        'tour-at-top',
        !!rect && rect.top > vh / 2 && rect.bottom > vh - tip.offsetHeight - 16
      );
      return;
    }
    tip.classList.remove('tour-at-top');
    tip.dataset.mobile = 'false';
    const tw = tip.offsetWidth || 360;
    const th = tip.offsetHeight || 190;
    const gap = 16;
    const edge = 12;
    const headerH = 64;
    let placement = step.placement || 'bottom';
    if (!rect) {
      tip.style.top = Math.max(headerH, (vh - th) / 2) + 'px';
      tip.style.left = Math.max(edge, (vw - tw) / 2) + 'px';
      tip.dataset.placement = '';
      if (arrow && arrow.style) arrow.style.display = 'none';
      return;
    }
    if (arrow && arrow.style) arrow.style.display = 'block';
    const fitsBottom = rect.bottom + gap + th <= vh - edge;
    const fitsTop = rect.top - gap - th >= headerH;
    const fitsRight = rect.right + gap + tw <= vw - edge;
    const fitsLeft = rect.left - gap - tw >= edge;
    if (placement === 'bottom' && !fitsBottom) placement = fitsTop ? 'top' : placement;
    else if (placement === 'top' && !fitsTop) placement = fitsBottom ? 'bottom' : placement;
    else if (placement === 'right' && !fitsRight) placement = fitsLeft ? 'left' : 'bottom';
    else if (placement === 'left' && !fitsLeft) placement = fitsRight ? 'right' : 'bottom';
    let top = 0;
    let left = 0;
    if (placement === 'bottom') {
      top = rect.bottom + gap;
      left = rect.left + rect.width / 2 - tw / 2;
      if (top + th > vh - edge) top = vh - th - edge;
    } else if (placement === 'top') {
      top = rect.top - gap - th;
      left = rect.left + rect.width / 2 - tw / 2;
      if (top < headerH) top = headerH;
    } else if (placement === 'right') {
      top = rect.top + rect.height / 2 - th / 2;
      left = rect.right + gap;
      if (left + tw > vw - edge) left = vw - tw - edge;
    } else if (placement === 'left') {
      top = rect.top + rect.height / 2 - th / 2;
      left = rect.left - gap - tw;
      if (left < edge) left = edge;
    } else {
      top = rect.bottom + gap;
      left = rect.left + rect.width / 2 - tw / 2;
    }
    left = Math.max(edge, Math.min(left, vw - tw - edge));
    top = Math.max(headerH, Math.min(top, vh - th - edge));
    tip.style.top = top + 'px';
    tip.style.left = left + 'px';
    tip.dataset.placement = placement;
    if (arrow && arrow.style) {
      const tcx = rect.left + rect.width / 2;
      const tcy = rect.top + rect.height / 2;
      if (placement === 'bottom' || placement === 'top') {
        const ax = Math.max(18, Math.min(tw - 18, tcx - left));
        arrow.style.left = ax - 5 + 'px';
        arrow.style.top = placement === 'bottom' ? '-6px' : th - 5 + 'px';
      } else {
        const ay = Math.max(18, Math.min(th - 18, tcy - top));
        arrow.style.left = placement === 'right' ? '-6px' : tw - 5 + 'px';
        arrow.style.top = ay - 5 + 'px';
      }
    }
  }

  function tourFrame() {
    if (!state.tourActive) return;
    updateTourLayout();
    if (typeof window.requestAnimationFrame === 'function') {
      state.tourRaf = window.requestAnimationFrame(tourFrame);
    }
  }

  function showTourStep(index: number) {
    const steps = TOUR_STEPS;
    const i = Math.max(0, Math.min(steps.length - 1, index));
    state.tourIndex = i;
    const step = steps[i];
    if (step.tab && state.activeTab !== step.tab) {
      const tabEl = document.querySelectorAll
        ? Array.from(document.querySelectorAll<HTMLElement>('.tab')).find(
            (t) => t.dataset && t.dataset.tab === step.tab
          )
        : null;
      if (tabEl) activateTab(tabEl, { animate: false });
    }
    if (step.section) showSection(step.section, false);
    let target = null;
    if (typeof document.querySelector === 'function') {
      try {
        target = document.querySelector(step.target);
      } catch (_) {
        target = null;
      }
    }
    if (step.tab === 'animator' && window.innerWidth <= 980) {
      if (target?.closest('#workbench')) $('showInspector').click();
      if (target?.closest('#timeline')) $('showTimeline').click();
    }
    const inRail = !!(target && target.closest && target.closest('#rail'));
    if ((window.innerWidth || 1280) <= 1140) {
      if (inRail) openMobileMenu();
      else closeMobileMenu();
    }
    if (target && !inRail) target.scrollIntoView({ block: 'center', behavior: 'instant' });
    $('tourStepLabel').textContent = `Step ${i + 1} / ${steps.length}`;
    $('tourTitle').textContent = step.title;
    $('tourBody').textContent = step.body;
    $('tourPrev').disabled = i === 0;
    $('tourNext').textContent = i === steps.length - 1 ? 'Finish' : 'Next';
    const progress = $('tourProgress');
    if (progress && progress.children) {
      Array.from(progress.children).forEach((span, n) => span.classList.toggle('active', n <= i));
    }
    updateTourLayout();
    animateTourStep();
  }

  function animateTourStep() {
    if (!gsap || prefersReducedMotion()) return;
    const tip = $('tourTooltip');
    try {
      // Only animate the tooltip. Never fade the spotlight: it casts the dark
      // overlay via box-shadow, so fading it makes the whole page blink.
      if (tip) {
        gsap.killTweensOf(tip);
        gsap.fromTo(
          tip,
          { autoAlpha: 0, y: 10 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.28,
            ease: 'power3.out',
            clearProps: 'opacity,visibility,transform',
          }
        );
      }
    } catch (_) {
      /* noop */
    }
  }

  function startTour() {
    if (state.actionBusy) return;
    tourOrigin = {
      tab: state.activeTab,
      guide: state.subpage,
      section: document.querySelector<HTMLElement>('[data-section][aria-pressed=true]')?.dataset.section,
      left: document.querySelector<HTMLElement>('.desk-left')!.scrollTop,
      right: $('workbench').scrollTop,
      y: window.scrollY,
    };
    TOUR_STEPS = tourSteps(state.streaming || state.previewOnly, state.activeTab);
    closeAllModals();
    closeSubpage();
    closeMobileMenu();
    const overlay = $('tourOverlay');
    if (!overlay) return;
    state.lastModalFocus = document.activeElement;
    state.tourActive = true;
    state.tourIndex = 0;
    overlay.classList.remove('hidden');
    ensureTourDom();
    showTourStep(0);
    if (typeof window.requestAnimationFrame === 'function') {
      if (state.tourRaf) window.cancelAnimationFrame(state.tourRaf);
      state.tourRaf = window.requestAnimationFrame(tourFrame);
    }
    try {
      $('tourNext').focus();
    } catch (_) {
      /* noop */
    }
  }

  function endTour() {
    if (!state.tourActive) return;
    if (tourOrigin) {
      activateTab(document.querySelector('[data-tab="' + tourOrigin.tab + '"]'), {
        animate: false,
      });
      if (tourOrigin.section) showSection(tourOrigin.section, false);
      if (tourOrigin.guide) openSubpage(tourOrigin.guide, false);
      document.querySelector<HTMLElement>('.desk-left')!.scrollTop = tourOrigin.left;
      $('workbench').scrollTop = tourOrigin.right;
      window.scrollTo(0, tourOrigin.y);
      tourOrigin = null;
    }
    state.tourActive = false;
    scheduleSavePrefs();
    if (state.tourRaf && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(state.tourRaf);
    }
    state.tourRaf = 0;
    const overlay = $('tourOverlay');
    if (overlay) overlay.classList.add('hidden');
    closeMobileMenu();
    if (state.lastModalFocus instanceof HTMLElement) {
      try {
        state.lastModalFocus.focus();
      } catch (_) {
        /* noop */
      }
    }
  }

  function nextTourStep() {
    if (!state.tourActive) return;
    if (state.tourIndex >= TOUR_STEPS.length - 1) endTour();
    else showTourStep(state.tourIndex + 1);
  }

  function syncColorSwatches() {
    if (typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll<HTMLButtonElement>('[data-color-target]').forEach((btn) => {
      const input = btn.dataset.colorTarget && studioInput(btn.dataset.colorTarget);
      if (!input) return;
      const chip = btn.querySelector ? btn.querySelector<HTMLElement>('.swatch-chip') : null;
      if (chip && chip.style) chip.style.background = input.value;
    });
  }

  function updateColorPickerUi() {
    const cp = state.cp;
    const rgb = hsvToRgb(cp.h, cp.s, cp.v);
    cp.rgb = rgb;
    const sv = $('cpSv');
    if (sv && sv.style) {
      const saturation = Math.round(cp.s * 100);
      sv.setAttribute('aria-valuenow', String(saturation));
      sv.setAttribute('aria-valuetext', `Saturation ${saturation}%, brightness ${Math.round(cp.v * 100)}%`);
      sv.style.background = `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, hsl(${Math.round(cp.h)}, 100%, 50%))`;
    }
    const cursor = $('cpSvCursor');
    if (cursor && cursor.style) {
      cursor.style.left = (cp.s * 100).toFixed(2) + '%';
      cursor.style.top = ((1 - cp.v) * 100).toFixed(2) + '%';
    }
    const preview = $('cpPreview');
    if (preview && preview.style) preview.style.background = rgbToHex(rgb);
    const hue = $('cpHue');
    if (hue) {
      hue.value = String(Math.round(cp.h));
      updateRangeFill(hue);
    }
    const hueVal = $('cpHueVal');
    if (hueVal) hueVal.textContent = Math.round(cp.h) + '°';
    const hex = $('cpHex');
    if (hex && document.activeElement !== hex) hex.value = rgbToHex(rgb);
    const fields = [
      ['cpR', rgb[0]],
      ['cpG', rgb[1]],
      ['cpB', rgb[2]],
    ] as const;
    for (const [id, value] of fields) {
      const input = studioInput(id);
      if (input && document.activeElement !== input) input.value = String(value);
    }
  }

  function commitColorPickerLive() {
    const cp = state.cp;
    const input = cp.targetId ? studioInput(cp.targetId) : null;
    if (!input) return;
    const rgb = hsvToRgb(cp.h, cp.s, cp.v);
    input.value = rgbToHex(rgb);
    try {
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (_) {
      /* noop */
    }
    try {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (_) {
      /* noop */
    }
    syncColorSwatches();
  }

  function positionColorPicker() {
    const pop = $('colorPicker');
    if (!pop) return;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight || 800;
    const pw = pop.offsetWidth || 360;
    const ph = pop.offsetHeight || 420;
    const edge = 12;
    let left = edge;
    let top = edge;
    const anchor = state.cp.anchor;
    if (anchor && typeof anchor.getBoundingClientRect === 'function') {
      const r = anchor.getBoundingClientRect();
      left = r.left;
      if (left + pw > vw - edge) left = vw - pw - edge;
      if (left < edge) left = edge;
      if (r.bottom + 8 + ph <= vh - edge) top = r.bottom + 8;
      else if (r.top - 8 - ph >= edge) top = r.top - 8 - ph;
      else top = Math.max(edge, Math.min(vh - ph - edge, r.bottom + 8));
    } else {
      left = Math.max(edge, (vw - pw) / 2);
      top = Math.max(edge, (vh - ph) / 2);
    }
    if (pop.style) {
      pop.style.left = Math.round(left) + 'px';
      pop.style.top = Math.round(top) + 'px';
    }
  }

  let screenPick: AbortController | null = null;

  function closeColorPicker() {
    screenPick?.abort();
    const pop = $('colorPicker');
    if (pop) {
      const returnFocus = pop.contains(document.activeElement);
      pop.classList.add('hidden');
      if (returnFocus) state.cp.anchor?.focus({ preventScroll: true });
      if (pop.style) {
        pop.style.left = '';
        pop.style.top = '';
      }
    }
    if (state.cp.anchor && state.cp.anchor.setAttribute) {
      state.cp.anchor.setAttribute('aria-expanded', 'false');
    }
    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll<HTMLButtonElement>('[data-color-target]').forEach((b) => {
        if (b.setAttribute) b.setAttribute('aria-expanded', 'false');
      });
    }
  }

  function openColorPicker(targetId: string, anchor: HTMLElement) {
    if (!settingsEditable()) return;
    const input = studioInput(targetId);
    if (!input) return;
    const rgb = hexToRgb(input.value);
    const [h, s, v] = rgbToHsv(rgb[0], rgb[1], rgb[2]);
    state.cp = { targetId, h, s, v, rgb: rgb.slice(), anchor: anchor || null };
    updateColorPickerUi();
    const pop = $('colorPicker');
    if (!pop) return;
    pop.classList.remove('hidden');
    positionColorPicker();
    if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'true');
    if (gsap && !prefersReducedMotion()) {
      try {
        gsap.killTweensOf(pop);
        gsap.fromTo(
          pop,
          { opacity: 0, y: -6, scale: 0.985 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.18,
            ease: 'power2.out',
            clearProps: 'opacity,visibility,transform',
          }
        );
      } catch (_) {
        /* noop */
      }
    }
  }

  function initColorPicker() {
    const sv = $('cpSv');
    if (sv) {
      let dragging = false;
      const pick = (e: PointerEvent) => {
        if (typeof sv.getBoundingClientRect !== 'function') return;
        const r = sv.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
        state.cp.s = x;
        state.cp.v = 1 - y;
        updateColorPickerUi();
        commitColorPickerLive();
      };
      sv.addEventListener('pointerdown', (e) => {
        dragging = true;
        if (sv.setPointerCapture && e.pointerId !== undefined) {
          try {
            sv.setPointerCapture(e.pointerId);
          } catch (_) {
            /* noop */
          }
        }
        pick(e);
        e.preventDefault();
      });
      sv.addEventListener('pointermove', (e) => {
        if (dragging) pick(e);
      });
      const stop = () => {
        dragging = false;
      };
      sv.addEventListener('pointerup', stop);
      sv.addEventListener('pointercancel', stop);
      sv.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? 0.1 : 0.03;
        if (e.key === 'ArrowLeft') state.cp.s = clamp(state.cp.s - step, 0, 1);
        else if (e.key === 'ArrowRight') state.cp.s = clamp(state.cp.s + step, 0, 1);
        else if (e.key === 'ArrowUp') state.cp.v = clamp(state.cp.v + step, 0, 1);
        else if (e.key === 'ArrowDown') state.cp.v = clamp(state.cp.v - step, 0, 1);
        else if (e.key === 'Home') state.cp.s = 0;
        else if (e.key === 'End') state.cp.s = 1;
        else return;
        e.preventDefault();
        updateColorPickerUi();
        commitColorPickerLive();
      });
    }
    $('cpHue').addEventListener('input', () => {
      state.cp.h = clamp(Number($('cpHue').value) || 0, 0, 360);
      updateColorPickerUi();
      commitColorPickerLive();
    });
    const setFromRgb = () => {
      const rgb = [
        clamp(Number($('cpR').value) || 0, 0, 255),
        clamp(Number($('cpG').value) || 0, 0, 255),
        clamp(Number($('cpB').value) || 0, 0, 255),
      ];
      const [h, s, v] = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      state.cp.h = h;
      state.cp.s = s;
      state.cp.v = v;
      updateColorPickerUi();
      commitColorPickerLive();
    };
    ['cpR', 'cpG', 'cpB'].forEach((id) => $(id).addEventListener('input', setFromRgb));
    function applyPickedHex(raw: string) {
      if (!/^#?[0-9a-fA-F]{6}$/.test(raw)) return;
      const [r, g, b] = hexToRgb(raw);
      [state.cp.h, state.cp.s, state.cp.v] = rgbToHsv(r, g, b);
      updateColorPickerUi();
      commitColorPickerLive();
    }
    $('cpHex').addEventListener('input', () => applyPickedHex($('cpHex').value.trim()));
    const EyeDropper = (window as Window & {
      EyeDropper?: new () => { open(options: { signal: AbortSignal }): Promise<{ sRGBHex: string }> };
    }).EyeDropper;
    if (EyeDropper && window.isSecureContext) {
      const pick = $('btnEyeDropper');
      pick.hidden = false;
      pick.onclick = async () => {
        if (screenPick || !settingsEditable()) return;
        const current = state.cp;
        const style = state.selectedStyleId;
        const controller = new AbortController();
        screenPick = controller;
        pick.disabled = true;
        try {
          const { sRGBHex } = await new EyeDropper().open({ signal: controller.signal });
          if (!controller.signal.aborted && settingsEditable() && state.cp === current &&
              style === state.selectedStyleId && current.anchor?.getClientRects().length) applyPickedHex(sRGBHex);
        } catch (error) {
          if (!controller.signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) {
            showNotice('Could not sample the screen', 'Try entering a hex value or sampling an image.', 'warn');
          }
        } finally {
          screenPick = null;
          pick.disabled = false;
        }
      };
    }
    $('cpClose').addEventListener('click', closeColorPicker);
    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll<HTMLButtonElement>('[data-color-target]').forEach((btn) => {
        btn.setAttribute('aria-expanded', 'false');
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (btn.dataset.colorTarget) {
            openColorPicker(btn.dataset.colorTarget, btn);
            if (e.detail === 0) $('cpSv').focus({ preventScroll: true });
          }
        });
      });
      document.addEventListener('click', (e) => {
        const pop = $('colorPicker');
        if (!pop || pop.classList.contains('hidden')) return;
        if (e.target === pop || (pop.contains && pop.contains(e.target instanceof Node ? e.target : null))) return;
        if (e.target instanceof Element && e.target.closest('[data-color-target]')) return;
        closeColorPicker();
      });
      window.addEventListener('resize', () => {
        const pop = $('colorPicker');
        if (pop && !pop.classList.contains('hidden')) positionColorPicker();
      });
      window.addEventListener(
        'scroll',
        () => {
          const pop = $('colorPicker');
          if (pop && !pop.classList.contains('hidden')) positionColorPicker();
        },
        true
      );
    }
  }

  function initModals() {
    document.querySelectorAll<HTMLElement>('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => btn.dataset.closeModal && closeModal(btn.dataset.closeModal));
    });
    ['helpModal', 'feedbackModal', 'savePresetModal'].forEach((id) => {
      const modal = $(id);
      if (!modal) return;
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal(id);
      });
    });
    initColorPicker();
    $('btnHelp').addEventListener('click', () => {
      closeMobileMenu();
      openModal('helpModal');
      $('faqSearch').focus();
    });
    $('faqSearch').addEventListener('input', () => {
      const query = $('faqSearch').value.toLowerCase().trim();
      const rows = [...$('faqPane').querySelectorAll('details')];
      for (const row of rows) row.hidden = !row.textContent.toLowerCase().includes(query);
      $('faqEmpty').hidden = rows.some((row) => !row.hidden);
    });
    $('btnFeedback').addEventListener('click', () => {
      closeMobileMenu();
      openModal('feedbackModal');
      $('feedbackStatus').textContent =
        'Copy your message and paste it on Ko-fi. Nothing is sent automatically.';
    });
    $('btnTour').addEventListener('click', () => startTour());
    $('tourNext').addEventListener('click', () => nextTourStep());
    $('tourPrev').addEventListener('click', () => showTourStep(state.tourIndex - 1));
    $('tourSkip').addEventListener('click', () => endTour());
    $('btnCopyFeedback').addEventListener('click', async () => {
      const text = $('feedbackText').value.trim();
      const status = $('feedbackStatus');
      if (!text) {
        status.textContent = 'Write something first.';
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = 'Copied. Paste your message on Ko-fi to send it.';
      } catch (_) {
        try {
          $('feedbackText').select();
          if (!document.execCommand('copy')) throw new Error();
          status.textContent = 'Copied. Paste your message on Ko-fi to send it.';
        } catch (__) {
          status.textContent = 'Could not copy automatically — select the text and copy manually.';
        }
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        const dialog = document.querySelector(
          '.modal-backdrop:not(.hidden), .tour-root:not(.hidden)'
        );
        if (dialog) {
          const controls = [
            ...dialog.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input,textarea,summary'),
          ].filter((el) => el.getClientRects().length);
          const first = controls[0],
            last = controls.at(-1);
          if (
            !controls.some(control => control === document.activeElement) ||
            document.activeElement === (e.shiftKey ? first : last)
          ) {
            e.preventDefault();
            (e.shiftKey ? last : first)?.focus();
          }
        }
      }
      if (state.tourActive) {
        if (e.key === 'Escape') {
          endTour();
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          nextTourStep();
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          showTourStep(state.tourIndex - 1);
          return;
        }
      }
      if (e.key !== 'Escape') return;
      closeMobileMenu();
      closeCollectionMenu();
      if ($('helpModal') && !$('helpModal').classList.contains('hidden')) closeModal('helpModal');
      if ($('feedbackModal') && !$('feedbackModal').classList.contains('hidden'))
        closeModal('feedbackModal');
      if ($('savePresetModal') && !$('savePresetModal').classList.contains('hidden'))
        closeModal('savePresetModal');
      closeColorPicker();
    });
  }

  async function onConnectionSwitch() {
    if (state.actionBusy) return;
    if (state.connected) {
      await disconnectDevice();
      return;
    }
    if (!navigator.hid) {
      setStatus('WebHID is not available. Open this page in Chrome or Edge.', 'err');
      return;
    }
    try {
      setStatus('Choose your keyboard in the browser dialog…');
      const devices = await navigator.hid.requestDevice({ filters: deviceFilters() });
      if (!devices || !devices.length) {
        setStatus('No device was selected.');
        return;
      }
      const dev = await openConfigDevice(devices);
      if (!dev) {
        setStatus('Select a supported MADLIONS keyboard with a lighting interface.', 'err');
        return;
      }
      await connectDevice(dev);
    } catch (err) {
      if (err && /cancel/i.test(errorMessage(err) || '')) {
        setStatus('Selection cancelled.');
      } else {
        setStatus('Connection failed: ' + errorMessage(err), 'err');
      }
    }
  }

  function openMobileMenu() {
    const rail = $('rail');
    const backdrop = $('railBackdrop');
    const btn = $('btnMenu');
    if (!rail) return;
    rail.inert = false;
    rail.classList.add('open');
    if (backdrop) backdrop.classList.remove('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (!state.tourActive) rail.querySelector<HTMLElement>('.tab.active')?.focus({ preventScroll: true });
  }

  function closeMobileMenu() {
    const rail = $('rail');
    const backdrop = $('railBackdrop');
    const btn = $('btnMenu');
    if (!rail) return;
    if (window.innerWidth <= 1140 && rail.contains(document.activeElement))
      btn.focus({ preventScroll: true });
    rail.inert = window.innerWidth <= 1140;
    rail.classList.remove('open');
    if (backdrop) backdrop.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function toggleMobileMenu() {
    const rail = $('rail');
    if (rail && rail.classList.contains('open')) closeMobileMenu();
    else openMobileMenu();
  }

  function bindUi() {
    const tabButtons = Array.from(document.querySelectorAll<HTMLElement>('.tab')).filter(
      (tab) => tab.dataset && tab.dataset.tab
    );
    tabButtons.forEach((tab, idx) => {
      tab.setAttribute('role', 'tab');
      tab.addEventListener('click', (event) => {
        if (tab instanceof HTMLAnchorElement && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
        event.preventDefault();
        activateTab(tab);
      });
      tab.addEventListener('keydown', (e) => {
        if (e.key === ' ' && tab instanceof HTMLAnchorElement) {
          e.preventDefault();
          activateTab(tab);
          return;
        }
        let next = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight')
          next = tabButtons[(idx + 1) % tabButtons.length];
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
          next = tabButtons[(idx - 1 + tabButtons.length) % tabButtons.length];
        else if (e.key === 'Home') next = tabButtons[0];
        else if (e.key === 'End') next = tabButtons[tabButtons.length - 1];
        if (next) {
          e.preventDefault();
          activateTab(next, { focus: true });
        }
      });
    });

    document.querySelectorAll<HTMLElement>('[data-section]').forEach((button) => {
      button.addEventListener('click', () => {
        const name = button.dataset.section;
        if (!name) return;
        const url = '/' + state.activeTab + (name === 'controls' ? '' : '#' + name);
        if (url !== location.pathname + location.hash) history.pushState(null, '', url);
        showSection(name);
      });
    });
    $('loopBrightness').addEventListener('input', () => {
      markBackgroundDirty();
      setLoopGain(loopGain());
      redrawPreview();
    });
    $('sendLoop').addEventListener('click', () =>
      enqueueAction(async () => {
        if (state.activeTab !== 'animator' || !ensureWritable()) return;
        if (state.streaming && state.streamMode === 'animator') {
          stopStreaming(true);
          await settleInflight();
          setStatus('Stopped. The keyboard holds the last frame.');
          return;
        }
        animator.stop();
        if (state.streaming) stopStreaming(true);
        stopPreviewOnly(false);
        await settleInflight();
        await stopDaemonForLocalWrites();
        if (interactive(animator.sequence)) {
          try {
            state.tripBaseline.set(await readTripSweep());
          } catch {
            state.tripBaseline.fill(0);
          }
        }
        if (state.activeTab !== 'animator' || !state.connected || !state.writesAllowed) return;
        if (await beginStream('animator')) {
          if (interactive(animator.sequence)) blurActiveControl();
          setStatus('Playing the loop on your keyboard.', 'ok');
        }
      })
    );
    $('prevStyle').addEventListener('click', () => stepStyle(-1));
    $('nextStyle').addEventListener('click', () => stepStyle(1));
    $('shuffleStyle').addEventListener('click', () => stepStyle(0));
    function refreshPlayback() {
      state.held.fill(0);
      syncStage();
      if (document.hidden || state.paused || !(state.streaming || state.previewOnly)) return;
      startTicking();
      tickLoop();
    }
    document.addEventListener('visibilitychange', refreshPlayback);
    window.addEventListener('pageshow', refreshPlayback);
    window.addEventListener('focus', () => state.held.fill(0));
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
      localPaused = event.matches;
      updateUi();
    });
    $('btnConnect').addEventListener('click', onConnectionSwitch);
    $('promptConnect').onclick = () => {
      if (state.actionBusy) return;
      if (!navigator.hid) openSubpage('setup');
      else onConnectionSwitch();
    };
    $('previewLayout').onchange = () => {
      syncDevicePrompt();
      previewSelectedStyle();
    };
    $('closeNotice').onclick = () => {
      $('studioNotice').hidden = true;
    };
    $('btnMenu').addEventListener('click', toggleMobileMenu);
    $('railBackdrop').addEventListener('click', closeMobileMenu);
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1140 || !$('rail').classList.contains('open')) closeMobileMenu();
    });

    $('btnRecheckProtocol').addEventListener('click', () =>
      enqueueAction(async () => {
        const dev = state.device;
        const version = await readProtocolVersion();
        if (dev !== state.device) return;
        state.protocolVersion = version;
        state.writesAllowed = version === boardFor(dev)?.adapter.protocol;
        if (state.writesAllowed) setStatus('Protocol verified. Ready.', 'ok');
        else
          setStatus(
            'Unsupported keyboard protocol v' + version + '. Lighting writes are disabled.',
            'warn'
          );
      })
    );

    $('brightness').addEventListener('input', () => {
      state.brightnessPercent = Number($('brightness').value);
      $('brightnessVal').textContent = state.brightnessPercent + '%';
      const frame = previewFrame();
      if (frame) drawPreviewFrame(frame, state.brightnessPercent / 100);
      if (hasStyleControls()) storeStyleOverride('brightness', state.brightnessPercent);
    });

    $('sharpness').addEventListener('input', () => {
      state.sharpness = clamp(Number($('sharpness').value) || 0, 0, 100);
      $('sharpnessVal').textContent = String(Math.round(state.sharpness));
      storeStyleOverride('sharpness', state.sharpness);
      if (!state.streaming) previewSelectedStyle();
      else {
        const fr = previewFrame();
        if (fr) drawPreviewFrame(fr, state.brightnessPercent / 100);
      }
    });

    $('fps').addEventListener('input', () => {
      state.targetFps = clamp(Number($('fps').value) || 60, 15, 90);
      $('fpsVal').textContent = Math.round(state.targetFps) + ' fps';
      if (state.streaming) startTicking();
      updateUi();
    });
    $('smoothing').addEventListener('input', () => {
      state.smoothing = clamp(Number($('smoothing').value) || 0, 0, 90);
      $('smoothingVal').textContent = Math.round(state.smoothing) + '%';
    });
    $('keepStylePreset').addEventListener('change', () => {
      state.keepStylePreset = $('keepStylePreset').checked;
      const entry = currentSelectedEntry();
      if (entry && !state.keepStylePreset) {
        applyPaletteForStyle(entry);
        applyStyleDefaultsForEntry(entry);
        if (!state.streaming) previewSelectedStyle();
      }
      scheduleSavePrefs();
    });

    function syncDepth() {
      for (const id of ['styleDepth', 'loopDepth'] as const) {
        $(id).value = String(state.lightingDepth);
        const text = (state.lightingDepth / 100).toFixed(1) + ' mm';
        $(id + 'Value').textContent = text;
        $(id).setAttribute('aria-valuetext', text);
        updateRangeFill($(id));
      }
    }
    syncDepth();
    for (const id of ['styleDepth', 'loopDepth'] as const) {
      $(id).oninput = () => {
        const value = $(id).valueAsNumber;
        if (!validDepth(value)) return;
        state.lightingDepth = value;
        syncDepth();
        markBackgroundDirty();
      };
    }
    // Reactive typing controls (shown when a reactive style is selected)
    $('typingDuration').addEventListener('input', () => {
      state.typingDuration = parseFloat($('typingDuration').value) || 0.65;
      $('typingDurationVal').textContent = state.typingDuration.toFixed(2) + ' s';
      storeStyleOverride('duration', state.typingDuration);
      if (!state.streaming) previewSelectedStyle();
    });
    $('typingIntensity').addEventListener('input', () => {
      state.typingIntensity = (Number($('typingIntensity').value) || 100) / 100;
      $('typingIntensityVal').textContent = $('typingIntensity').value + '%';
      storeStyleOverride('intensity', state.typingIntensity);
      if (!state.streaming) previewSelectedStyle();
    });
    $('btnStop').addEventListener('click', () => enqueueAction(() => stopStreaming(false)));
    $('btnPlayPause').addEventListener('click', () => {
      if (!isLocalStyle()) return enqueueAction(() => togglePlayPause());
      localPaused = !localPaused;
      updateUi();
    });

    // Theme
    $('themeToggle').addEventListener('click', () => {
      const swap = () => {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
        scheduleSavePrefs();
        redrawPreview();
      };
      if (typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
        try {
          document.startViewTransition(swap);
        } catch (_) {
          swap();
        }
      } else {
        swap();
      }
    });

    // Style library (generated styles, curated animations, reactive typing)
    $('styleFamily').addEventListener('change', () => {
      onStyleFamilyChange($('styleFamily').value);
    });
    $('styleFamilyBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCollectionMenu();
    });
    for (const id of ['btnOpenSavePreset', 'saveLoopPreset']) {
      $(id).addEventListener('click', openSavePresetModal);
    }
    $('btnConfirmSavePreset').addEventListener('click', () => {
      if (saveCurrentPreset()) closeModal('savePresetModal');
    });
    $('savedPresetName').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (saveCurrentPreset()) closeModal('savePresetModal');
      }
    });
    const markDirtyFromSettings = (e: Event) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest('.adjustments') && !t.closest('#imagePalette')) markBackgroundDirty();
    };
    document.addEventListener('input', markDirtyFromSettings);
    document.addEventListener('change', markDirtyFromSettings);
    if ($('btnPaletteReset')) $('btnPaletteReset').addEventListener('click', markBackgroundDirty);
    if ($('btnGainReset')) $('btnGainReset').addEventListener('click', markBackgroundDirty);
    if ($('btnDismissBgNotice'))
      $('btnDismissBgNotice').addEventListener('click', () => {
        state.bgDirty = false;
        updateBgDirtyUi();
      });
    document.addEventListener('click', (e) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-subpage]') : null;
      if (!el || (el instanceof HTMLAnchorElement && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey))) return;
      e.preventDefault();
      const target = el.dataset.subpage;
      if (target === 'studio') {
        activateTab(document.querySelector('.tab[data-tab].active'));
      } else if (target === 'setup' || target === 'privacy') openSubpage(target);
    });
    document.addEventListener('click', (e) => {
      const menu = $('collectionMenu');
      const btn = $('styleFamilyBtn');
      if (!menu || menu.classList.contains('hidden')) return;
      if (e.target === menu || (menu.contains && menu.contains(e.target instanceof Node ? e.target : null))) return;
      if (btn && (e.target === btn || (btn.contains && btn.contains(e.target instanceof Node ? e.target : null)))) return;
      closeCollectionMenu();
    });
    $('collectionMenu').addEventListener('keydown', (event: KeyboardEvent) => {
      const options = Array.from(
        $('collectionMenu').querySelectorAll('button')
      ) as HTMLButtonElement[];
      const current = options.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Tab') {
        closeCollectionMenu();
        return;
      }
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? options.length - 1
            : (current + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
      options[index]?.focus();
    });
    $('styleCustomList').addEventListener('keydown', (e) => {
      if (!settingsEditable() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const list = $('styleCustomList');
      const opts =
        list && list.children
          ? Array.from(list.querySelectorAll<HTMLElement>(':scope > *')).filter((el) => el.dataset && el.dataset.styleId)
          : [];
      if (!opts.length) return;
      let idx = opts.findIndex((el) => el.classList.contains('active'));
      if (idx < 0) idx = opts.findIndex((el) => el.dataset.styleId === state.selectedStyleId);
      if (idx < 0) idx = e.key === 'ArrowDown' ? -1 : 0;
      const setActive = (i: number) => {
        opts.forEach((el, n) => el.classList.toggle('active', n === i));
        list.setAttribute('aria-activedescendant', opts[i].id);
        if (opts[i] && typeof opts[i].scrollIntoView === 'function') {
          opts[i].scrollIntoView({ block: 'nearest' });
        }
        return i;
      };
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive(Math.min(opts.length - 1, idx + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(Math.max(0, idx - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActive(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActive(opts.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const cur = opts.findIndex((el) => el.classList.contains('active'));
        const pick = opts[cur >= 0 ? cur : idx];
        if (pick) {
          if (pick.dataset.styleId) chooseStyle(pick.dataset.styleId);
          if (currentSelectedEntry()?.kind === 'reactive') blurActiveControl();
          autoPlaySelected();
        }
      }
    });
    $('styleSearch').addEventListener('input', () => {
      state.styleSearch = $('styleSearch').value;
      populateStyleList();
    });
    $('styleSelect').addEventListener('change', () => {
      chooseStyle($('styleSelect').value);
      autoPlaySelected();
    });
    $('styleSpeed').addEventListener('input', () => {
      state.styleSpeed = parseFloat($('styleSpeed').value) || 1;
      state.animSpeed = state.styleSpeed;
      $('styleSpeedVal').textContent = state.styleSpeed.toFixed(1) + '×';
      storeStyleOverride('speed', state.styleSpeed);
      previewSelectedStyle();
    });
    $('animDirection').addEventListener('change', () => {
      state.animDirection = $('animDirection').value;
      if (!state.streaming) previewSelectedStyle();
      scheduleSavePrefs();
    });

    // Save / reset
    $('btnSave').addEventListener('click', () => enqueueAction(saveLightingToFlash));
    $('btnReset').addEventListener('click', () => enqueueAction(resetLighting));
    $('btnBackground').addEventListener('click', () =>
      enqueueAction(async () => {
        await startInBackground();
        if ($('status').matches('.err,.warn')) {
          showNotice('Background playback unavailable', $('status').textContent, 'warn');
        }
      })
    );
    $('btnBackgroundStop').addEventListener('click', () => enqueueAction(stopBackground));
    document.addEventListener('input', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'range') updateRangeFill(e.target, true);
    });

    // Palette (per selected style)
    $('paletteCount').addEventListener('change', () => {
      state.paletteCount = clamp(Number($('paletteCount').value) || 1, 1, 6);
      updatePaletteUi();
      storeCustomPalette();
      if (!state.streaming) previewSelectedStyle();
    });
    for (let i = 0; i < 6; i++) {
      $(`pal${i}`).addEventListener('input', () => {
        state.palette[i] = hexToRgb($(`pal${i}`).value);
        const hexInput = $(`palhex${i}`);
        if (hexInput) hexInput.value = $(`pal${i}`).value;
        syncColorSwatches();
        storeCustomPalette();
        if (!state.streaming) previewSelectedStyle();
      });
      const hexInput = $(`palhex${i}`);
      if (hexInput) {
        const applyHex = () => {
          const m = /^#?([0-9a-fA-F]{6})$/.exec(hexInput.value.trim());
          if (!m) return;
          const rgb = hexToRgb(m[1]);
          state.palette[i] = rgb;
          $(`pal${i}`).value = '#' + m[1].toLowerCase();
          syncColorSwatches();
          storeCustomPalette();
          if (!state.streaming) previewSelectedStyle();
        };
        hexInput.addEventListener('input', applyHex);
        hexInput.addEventListener('change', () => {
          applyHex();
          hexInput.value = rgbToHex(state.palette[i]);
        });
      }
    }
    $('btnPaletteReset').addEventListener('click', resetPaletteToDefault);
    const pasteBox = $('pasteBox'), paletteInput = $('paletteInput');
    function togglePaste(open: boolean, value = '') {
      pasteBox.hidden = !open;
      $('pastePalette').setAttribute('aria-expanded', String(open));
      $('pasteMessage').textContent = '';
      paletteInput.value = value;
      (open ? paletteInput : $('pastePalette')).focus({ preventScroll: true });
      if (open) pasteBox.scrollIntoView({ block: 'nearest' });
    }
    function commitPalette() {
      updatePaletteUi();
      storeCustomPalette();
      markBackgroundDirty();
      if (!state.streaming) previewSelectedStyle();
    }
    function applyColours(values: string[]) {
      if (!settingsEditable() || !hasStyleControls() || state.subpage) return;
      display.transition();
      values.forEach((hex, i) => { state.palette[i] = hexToRgb(hex); });
      state.paletteCount = values.length;
      commitPalette();
      showNotice('Palette applied', values.join(', ').toUpperCase());
    }
    function removeColour(index: number) {
      if (!settingsEditable() || !hasStyleControls() || state.subpage) return;
      const count = activePalette().length;
      if (count <= 1 || !Number.isInteger(index) || index < 0 || index >= count) return;
      closeColorPicker();
      display.transition();
      const [removed] = state.palette.splice(index, 1);
      state.paletteCount = count - 1;
      // Keep the removed value in the first inactive slot so increasing Colours restores it.
      state.palette.splice(state.paletteCount, 0, removed);
      commitPalette();
      $('paletteFeedback').textContent = `Removed ${rgbToHex(removed)}. ${state.paletteCount} of 6 colours active.`;
      const next = Math.min(index, state.paletteCount - 1);
      $('paletteGrid').querySelector<HTMLButtonElement>(`[data-color-target="pal${next}"]`)?.focus({ preventScroll: true });
    }
    $('paletteGrid').addEventListener('click', event => {
      const button = event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-remove-colour]');
      if (button) removeColour(Number(button.dataset.removeColour));
    });
    $('paletteGrid').addEventListener('keydown', event => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
          !['Backspace', 'Delete'].includes(event.key) || !(event.target instanceof HTMLButtonElement)) return;
      const item = event.target.closest<HTMLElement>('[data-pal]');
      if (!item) return;
      event.preventDefault();
      event.stopPropagation();
      removeColour(Number(item.dataset.pal));
    });
    $('imagePaletteForm').addEventListener('submit', event => {
      const values = parsePalette($('imagePaletteValue').value);
      if (!values || !settingsEditable() || !hasStyleControls() || state.subpage) {
        event.preventDefault();
        return;
      }
      applyColours(values);
      if (!pasteBox.hidden) togglePaste(false);
    });
    function pasteColours() {
      const values = parsePalette(paletteInput.value);
      if (!values) {
        $('pasteMessage').textContent = 'Use 1–6 hex colours, e.g. #FF6332, #23E8F9.';
        paletteInput.focus();
        return;
      }
      applyColours(values);
      togglePaste(false);
    }
    $('pastePalette').onclick = () => togglePaste(!!pasteBox.hidden);
    $('cancelPalette').onclick = () => togglePaste(false);
    $('applyPalette').onclick = pasteColours;
    paletteInput.onkeydown = e => {
      if (e.isComposing || !['Escape', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') togglePaste(false);
      else pasteColours();
    };
    document.addEventListener('paste', e => {
      if ($('settings-palette').classList.contains('hidden') || !hasStyleControls() || state.subpage ||
          state.tourActive || !settingsEditable() || document.querySelector('.modal-backdrop:not(.hidden), dialog[open]')) return;
      const text = e.clipboardData?.getData('text/plain')?.trim();
      if (!text || text.length > 160 || e.target === paletteInput) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]') &&
          (!e.target.matches('.pal-hex') || !/[,\s;]/.test(text))) return;
      e.preventDefault();
      togglePaste(true, text);
    });
    $('copyPalette').addEventListener('click', async () => {
      const values = activePalette().map(rgbToHex).join(', ');
      try {
        await navigator.clipboard.writeText(values);
        showNotice('Palette copied', values.toUpperCase());
      } catch {
        showNotice('Copy these colours', values.toUpperCase(), 'warn');
      }
    });

    // LED calibration
    const gainIds = [
      ['gainR', 'r', 'gainRVal'],
      ['gainG', 'g', 'gainGVal'],
      ['gainB', 'b', 'gainBVal'],
    ] as const;
    for (const [id, key, labelId] of gainIds) {
      $(id).addEventListener('input', () => {
        state.gains[key] = Number($(id).value);
        $(labelId).textContent = state.gains[key].toFixed(2);
        if (!state.streaming) redrawPreview();
      });
    }
    $('btnGainReset').addEventListener('click', () => {
      state.gains = { ...DEFAULT_GAINS };
      $('gainR').value = String(DEFAULT_GAINS.r);
      $('gainG').value = String(DEFAULT_GAINS.g);
      $('gainB').value = String(DEFAULT_GAINS.b);
      $('gainRVal').textContent = DEFAULT_GAINS.r.toFixed(2);
      $('gainGVal').textContent = DEFAULT_GAINS.g.toFixed(2);
      $('gainBVal').textContent = DEFAULT_GAINS.b.toFixed(2);
      refreshRangeFills();
      scheduleSavePrefs();
      setStatus('LED colour calibration reset to factory-balanced defaults.');
    });

    document.addEventListener('input', scheduleSavePrefs);
    document.addEventListener('change', scheduleSavePrefs);
    window.addEventListener('pagehide', savePrefsNow);
    window.addEventListener('beforeunload', savePrefsNow);
    window.addEventListener('pagehide', restoreBackgroundOnUnload);
    window.addEventListener('beforeunload', restoreBackgroundOnUnload);

    window.addEventListener('resize', fitCanvas);
    if (typeof ResizeObserver !== 'undefined') {
      try {
        new ResizeObserver(() => fitCanvas()).observe(canvas);
      } catch (_) {
        /* noop */
      }
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        savePrefsNow();
      } else {
        redrawPreview();
      }
    });

    // Focused page only. Keep shortcuts, form input and keyboard navigation native.
    window.addEventListener('keydown', (e) => {
      if (state.tourActive || state.subpage || document.hidden || e.isComposing ||
          document.querySelector('.modal-backdrop:not(.hidden), dialog[open]') ||
          e.target instanceof Element && e.target.closest('input, select, textarea, [contenteditable], #colorPicker')) return;
      if (e.code && !e.repeat) travel.press(e.code);
      const slot = CODE_TO_SLOT[e.code];
      if (state.activeTab === 'animator' && !showLiveOutput()) return animator.keydown(e, slot);
      if (e.defaultPrevented || !showLiveOutput() || !(e.target instanceof Element) || e.target?.closest?.('a:not([role=tab]),[role=listbox],[role=combobox]') ||
          (e.target?.closest?.('button,summary,[role=tab]') && ['Space', 'Enter'].includes(e.code))) return;
      const key = KEY_BY_SLOT.get(slot);
      if (!key) return;
      const local = isLocalStyle() && !localPaused && currentSelectedEntry()?.kind === 'reactive';
      if (!local && (!(state.streaming || state.previewOnly) || !usesTyping() || state.paused)) return;
      if (!e.ctrlKey && !e.altKey && !e.metaKey && ['Space','PageUp','PageDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (local) {
        previewPulses.push({ slot, c: key.c, r: key.r, start: previewClock.time });
        if (previewPulses.length > 32) previewPulses.shift();
      } else {
        const start = state.streaming ? state.streamStart : state.previewStart;
        triggerKey(slot, (performance.now() - start) / 1000);
      }
    });
  }

  async function init() {
    const prefs = readStoredPrefs() || {};
    const library = readLibrary();
    if (library) {
      prefs.savedPresets = library;
      libraryMigrated = true;
    }
    if (Object.keys(prefs).length) applyStoredPrefs(prefs);
    if (!libraryMigrated && state.savedPresets.length)
      libraryMigrated = storeLibrary(state.savedPresets);
    const route = readRoute() || 'styles';
    const guide = route === 'setup' || route === 'privacy';
    if (!guide) state.activeTab = route;
    visit(route, false);
    history.scrollRestoration = 'manual';
    window.addEventListener('popstate', () => {
      const page = readRoute();
      if (!page) return;
      if (state.tourActive) endTour();
      closeAllModals();
      if (page === 'setup' || page === 'privacy') openSubpage(page, false);
      else activateTab(document.querySelector('[data-tab="' + page + '"]'), { fromHistory: true });
    });
    {
      let savedTheme = state.theme;
      try {
        savedTheme = localStorage.getItem('mad68-theme') || savedTheme;
      } catch (_) {
        /* noop */
      }
      state.theme = savedTheme === 'dark' ? 'dark' : 'light';
    }
    applyTheme(state.theme, false);
    choices = createChoices();
    bindUi();
    closeMobileMenu();
    initHelpButtons();
    initModals();
    syncPrefsToDom();
    updatePaletteUi();
    buildStyleOptions();
    updateStyleSelection();
    renderSavedPresets();
    applyActiveTabUi();
    updateUi();
    fitCanvas();
    previewSelectedStyle();
    if (guide) openSubpage(route, false);
    else initUiMotion();
    savePrefsNow();
    state.hasSavedPrefs = true;
    refreshBackgroundStatus();
    setInterval(() => {
      if (!document.hidden) refreshBackgroundStatus();
    }, 2500);

    if (!('hid' in navigator)) {
      $('btnConnect').disabled = true;
      setStatus(
        'WebHID is not available in this browser. Open this page in Chrome or Edge (over https, localhost, file://, or as an extension).',
        'err'
      );
      return;
    }

    navigator.hid.addEventListener('disconnect', (e) => {
      if (e.device !== state.device) return;
      state.unplugged = state.boardName || 'your keyboard';
      disconnectDevice(true);
      setStatus('');
      showNotice(
        'Keyboard unplugged',
        'Local preview is available. Your edits are still here.',
        'warn'
      );
    });
    navigator.hid.addEventListener('connect', async ({ device }) => {
      if (!state.unplugged || state.connected || state.actionBusy) return;
      if (boardFor(device)?.name !== state.unplugged) return;
      try {
        const next = await openConfigDevice([device]);
        if (next && !state.device) await connectDevice(next);
      } catch {
        setStatus('Use Reconnect to select your keyboard again.', 'warn');
      }
    });

    try {
      const granted = await navigator.hid.getDevices();
      if (state.device) return;
      const dev = await openConfigDevice(granted);
      if (dev && !state.device) {
        setStatus('Reconnecting to previously authorised keyboard…');
        await connectDevice(dev);
      }
    } catch (_) {
      /* auto-reconnect is best-effort */
    }
  }

  init();
}
