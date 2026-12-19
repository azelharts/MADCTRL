import { decodeTracks, LIMIT, validReaction, validTiming, type Key } from './loops';

export const DAEMON_URL = 'http://127.0.0.1:8765';
type Endpoint = '/status' | '/config' | '/stop';
type Library = ReadonlyMap<string, { kind: string }>;
type Data = Record<string, unknown>;

function isRecord(value: unknown): value is Data {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function inRange(value: unknown, low: number, high: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
}

export function validDepth(value: unknown): value is number {
  return inRange(value, 20, 400) && value % 10 === 0;
}

function validSnapshot(cfg: unknown, keys: Key[], library: Library): cfg is Data {
  if (!isRecord(cfg) || typeof cfg.name !== 'string' || !cfg.name ||
      !inRange(cfg.brightness, 0, 100) || !inRange(cfg.fps, 5, 90) ||
      (cfg.lightingDepth !== undefined && !validDepth(cfg.lightingDepth))) return false;
  if (cfg.kind === 'animator') {
    if (cfg.name.length > 40 || typeof cfg.blend !== 'boolean' || !validTiming([cfg.ms], 1) ||
        !Array.isArray(cfg.frames) || !cfg.frames.length || cfg.frames.length > LIMIT ||
        (cfg.durations !== undefined && !validTiming(cfg.durations, cfg.frames.length)) ||
        (cfg.reaction !== undefined && !validReaction(cfg.reaction, keys))) return false;
    try {
      decodeTracks(cfg.tracks, keys);
    } catch {
      return false;
    }
    return cfg.frames.every(frame => typeof frame === 'string' && /^[a-zA-Z0-9+/]{300}$/.test(frame));
  }
  const entry = typeof cfg.id === 'string' && library.get(cfg.id);
  return !!entry && entry.kind === cfg.kind &&
    Array.isArray(cfg.palette) && cfg.palette.length > 0 && cfg.palette.length <= 6 &&
    cfg.palette.every(c => Array.isArray(c) && c.length === 3 && c.every(v => inRange(v, 0, 255)));
}

export function parseStatus(data: unknown, keys: Key[], library: Library) {
  if (!isRecord(data) || (data.state !== 'running' && data.state !== 'waiting' &&
      data.state !== 'idle' && data.state !== 'error')) throw Error('Invalid daemon state');
  const text = (value: unknown) => typeof value === 'string' ? value.slice(0, 160) : '';
  return {
    state: data.state, style: text(data.style), message: text(data.message),
    runtime: data.runtime === 'exe' || data.runtime === 'python' ? data.runtime : null,
    development: data.runtime === 'exe' && data.development === true,
    fps: inRange(data.fps, 0, 240) ? data.fps : undefined,
    capabilities: Array.isArray(data.capabilities) ?
      data.capabilities.filter((v): v is string => typeof v === 'string') : [],
    config: validSnapshot(data.config, keys, library) ? data.config : null,
  };
}

export function createDaemonClient(keys: Key[], library: Library) {
  function request(path: '/status', options?: RequestInit, timeoutMs?: number): Promise<ReturnType<typeof parseStatus>>;
  function request(path: '/config' | '/stop', options?: RequestInit, timeoutMs?: number): Promise<{
    ok: boolean; kind: unknown; lastFrame: unknown;
  }>;
  async function request(path: Endpoint, options: RequestInit = {}, timeoutMs = 1200) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(DAEMON_URL + path, {
        ...options, signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
      });
      const data: unknown = await response.json();
      if (!isRecord(data)) throw Error('Invalid daemon response');
      if (!response.ok) throw Error(typeof data.error === 'string' ? data.error : 'HTTP ' + response.status);
      if (path === '/status') return parseStatus(data, keys, library);
      return { ok: data.ok === true, kind: data.kind, lastFrame: data.lastFrame };
    } finally {
      clearTimeout(timer);
    }
  }
  return request;
}
