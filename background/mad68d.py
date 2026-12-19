"""MAD68 HE V2 background lighting daemon.

Runs lighting animations / reactive typing in the background (system tray)
so they keep working after the browser is closed. The web UI sends the
currently selected style to this process over a local HTTP API on 127.0.0.1.

RAM-only lighting writes; never flashes firmware or changes performance
settings. Saved last style is remembered and resumed at login if the daemon
is started with Windows.
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import json
import os
import re
import sys
import threading
import time
import traceback
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import render

APP_NAME = "MAD68Lighting"
PORT = 8765
FROZEN = bool(getattr(sys, "frozen", False))
DEV_TRAY = FROZEN and Path(__file__).with_name("development.flag").is_file()
DEV_ORIGINS = frozenset(("http://127.0.0.1:5173", "http://localhost:5173"))
TRAY_LABEL = "EXE (dev)" if DEV_TRAY else "EXE" if FROZEN else "Python"
HID_GUID = "{4d1e55b2-f16f-11cf-88cb-001111000030}"
VENDOR_ID = 0x373B
PRODUCT_IDS = (0x1123, 0x1124, 0x1125)
REPORT_SIZE = 32
BRIGHTNESS_MAX = 210
TRIP_KEYS = 12
DEFAULT_LIGHTING_DEPTH = 200  # hundredths of a millimetre, independent of firmware actuation

GENERIC_READ = 0x80000000
GENERIC_WRITE = 0x40000000
FILE_SHARE_READ = 1
FILE_SHARE_WRITE = 2
OPEN_EXISTING = 3
FILE_FLAG_OVERLAPPED = 0x40000000
INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
k32.CreateFileW.restype = ctypes.c_void_p
k32.CreateFileW.argtypes = [wt.LPCWSTR, wt.DWORD, wt.DWORD, ctypes.c_void_p,
                            wt.DWORD, wt.DWORD, ctypes.c_void_p]
k32.WriteFile.argtypes = [ctypes.c_void_p, ctypes.c_void_p, wt.DWORD,
                          ctypes.POINTER(wt.DWORD), ctypes.c_void_p]
k32.ReadFile.argtypes = [ctypes.c_void_p, ctypes.c_void_p, wt.DWORD,
                         ctypes.POINTER(wt.DWORD), ctypes.c_void_p]
k32.GetOverlappedResult.argtypes = [ctypes.c_void_p, ctypes.c_void_p,
                                    ctypes.POINTER(wt.DWORD), wt.BOOL]
k32.WaitForSingleObject.argtypes = [ctypes.c_void_p, wt.DWORD]
k32.CreateEventW.restype = wt.HANDLE
k32.ResetEvent.argtypes = [wt.HANDLE]
k32.CloseHandle.argtypes = [ctypes.c_void_p]


class OVERLAPPED(ctypes.Structure):
    _fields_ = [
        ("Internal", ctypes.c_void_p),
        ("InternalHigh", ctypes.c_void_p),
        ("Offset", wt.DWORD),
        ("OffsetHigh", wt.DWORD),
        ("hEvent", wt.HANDLE),
    ]


def app_data_dir() -> Path:
    base = os.environ.get("APPDATA") or str(Path.home())
    d = Path(base) / APP_NAME
    d.mkdir(parents=True, exist_ok=True)
    return d


STATE_FILE = app_data_dir() / "background.json"

# The MAD68 LEDs are not colour-balanced at the factory. Scale the wire output
# so the board matches logical screen colours; matches OpenMAD LED_CHANNEL_GAIN.
DEFAULT_GAINS = {"r": 1.0, "g": 0.60, "b": 0.70}
GAINS_VERSION = 3


def normalize_gains(gains, version: int = GAINS_VERSION) -> dict:
    out = dict(DEFAULT_GAINS)
    if isinstance(gains, dict):
        for k in ("r", "g", "b"):
            if k in gains:
                try:
                    out[k] = max(0.0, min(1.0, float(gains[k])))
                except (TypeError, ValueError):
                    pass
    all_one = all(abs(out[k] - 1.0) < 1e-6 for k in ("r", "g", "b"))
    old_pink = (abs(out["r"] - 1.0) < 1e-6 and abs(out["g"] - 0.23) < 0.01 and abs(out["b"] - 0.27) < 0.01)
    if version < GAINS_VERSION and (all_one or old_pink):
        return dict(DEFAULT_GAINS)
    return out
SETTINGS_FILE = app_data_dir() / "settings.json"
LOG_FILE = app_data_dir() / "daemon.log"


def log(msg: str) -> None:
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except Exception:
        pass


def find_hid_path() -> str | None:
    """Find the vendor config interface symbolic link (MI_01) in registry."""
    import winreg
    key_path = r"SYSTEM\CurrentControlSet\Control\DeviceClasses" + "\\" + HID_GUID
    try:
        root = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, key_path)
    except OSError:
        return None
    try:
        i = 0
        while True:
            try:
                name = winreg.EnumKey(root, i)
                i += 1
            except OSError:
                break
            low = name.lower()
            if "vid_373b" not in low or "&mi_01" not in low:
                continue
            ok_pid = any(f"pid_{pid:04x}" in low for pid in PRODUCT_IDS)
            if not ok_pid:
                continue
            # Registry symbolic link: ##?#HID#VID_373B&PID_1125&MI_01#...#{guid}
            if name.startswith("##?#"):
                return "\\\\?\\" + name[4:]
            if name.startswith("\\\\?\\"):
                return name
            return "\\\\?\\" + name.replace("\\\\", "\\")
    finally:
        winreg.CloseKey(root)
    return None


class HidKeyboard:
    def __init__(self):
        path = find_hid_path()
        if not path:
            raise RuntimeError("Keyboard vendor interface not found (VID 0x373B, MI_01)")
        self.path = path
        self.h = k32.CreateFileW(path, GENERIC_READ | GENERIC_WRITE,
                                 FILE_SHARE_READ | FILE_SHARE_WRITE, None,
                                 OPEN_EXISTING, FILE_FLAG_OVERLAPPED, None)
        if not self.h or self.h == INVALID_HANDLE_VALUE:
            raise RuntimeError(f"Could not open keyboard interface (error {ctypes.get_last_error()})")
        self.ev = k32.CreateEventW(None, True, False, None)

    def close(self):
        try:
            if self.h and self.h != INVALID_HANDLE_VALUE:
                k32.CloseHandle(ctypes.c_void_p(self.h))
        except Exception:
            pass
        self.h = None

    def write_report(self, packet) -> None:
        out = bytes([0]) + bytes(packet)
        ov = OVERLAPPED()
        ov.hEvent = self.ev
        k32.ResetEvent(self.ev)
        written = wt.DWORD(0)
        ok = k32.WriteFile(ctypes.c_void_p(self.h), out, len(out),
                           ctypes.byref(written), ctypes.byref(ov))
        if not ok:
            err = ctypes.get_last_error()
            if err != 997:  # ERROR_IO_PENDING
                raise OSError(err, "WriteFile failed")
        r = k32.WaitForSingleObject(self.ev, 250)
        if r != 0:
            k32.CancelIo(ctypes.c_void_p(self.h))
            raise TimeoutError("HID write timed out")
        k32.GetOverlappedResult(ctypes.c_void_p(self.h), ctypes.byref(ov),
                                ctypes.byref(written), True)

    def read_report(self, timeout_ms: int = 50):
        ov = OVERLAPPED()
        ov.hEvent = self.ev
        k32.ResetEvent(self.ev)
        buf = ctypes.create_string_buffer(64)
        got = wt.DWORD(0)
        ok = k32.ReadFile(ctypes.c_void_p(self.h), buf, 64,
                          ctypes.byref(got), ctypes.byref(ov))
        if not ok:
            err = ctypes.get_last_error()
            if err != 997:
                return None
        r = k32.WaitForSingleObject(self.ev, max(0, int(timeout_ms)))
        if r != 0:
            try:
                k32.CancelIo(ctypes.c_void_p(self.h))
                g2 = wt.DWORD(0)
                k32.GetOverlappedResult(ctypes.c_void_p(self.h), ctypes.byref(ov),
                                        ctypes.byref(g2), True)
            except Exception:
                pass
            return None
        k32.GetOverlappedResult(ctypes.c_void_p(self.h), ctypes.byref(ov),
                                ctypes.byref(got), True)
        data = buf.raw[:got.value]
        if len(data) == REPORT_SIZE + 1 and data[0] == 0:
            data = data[1:]
        return data

    @staticmethod
    def packet(cmd: int, payload: bytes = b"") -> bytes:
        return bytes([cmd & 0xFF]) + bytes(payload) + bytes(31 - len(payload))

    def request(self, packet: bytes, match, timeout: float = 0.45):
        self.write_report(packet)
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            remaining = int((deadline - time.monotonic()) * 1000)
            data = self.read_report(max(1, min(60, remaining)))
            if data and match(data):
                return data
        raise TimeoutError("Timed out waiting for keyboard reply")

    def protocol_version(self) -> int:
        rep = self.request(self.packet(0x01), lambda d: d[0] == 0x01)
        return (rep[1] << 8) | rep[2]

    def set_custom_mode(self) -> None:
        # LightInfo: effect 1 = per-key Customization, brightness max 210.
        pkt = self.packet(0x07, bytes([0x41, 0x01, 0x00, 0x80, 255, 255, 255, BRIGHTNESS_MAX]))
        self.write_report(pkt)
        self.drain(1, 20)

    def drain(self, max_reads: int = 12, timeout_ms: int = 0) -> None:
        for _ in range(max_reads):
            data = self.read_report(timeout_ms)
            if not data:
                break

    def read_key_colors(self, gains) -> list[list[int]]:
        base = [0] * (render.TOTAL_SLOTS * 3)
        for off in range(0, render.TOTAL_SLOTS, 9):
            n = min(9, render.TOTAL_SLOTS - off)
            row, col = divmod(off, render.COLS)
            rep = self.request(
                self.packet(0x08, bytes([0x45, row, col, n])),
                lambda d: len(d) >= 2 and d[0] == 0x08 and d[1] == 0x45,
            )
            for i in range(n):
                p = 5 + i * 3
                raw = [rep[p], rep[p + 1], rep[p + 2]]
                gr, gg, gb = (normalize_gains(gains)[k] for k in ("r", "g", "b"))
                dec = [
                    render.clamp255(raw[0] / gr) if gr > 0 else raw[0],
                    render.clamp255(raw[1] / gg) if gg > 0 else raw[1],
                    render.clamp255(raw[2] / gb) if gb > 0 else raw[2],
                ]
                o = (off + i) * 3
                base[o], base[o + 1], base[o + 2] = dec
        return base

    def read_trip_sweep(self) -> list[int]:
        values = [0] * render.TOTAL_SLOTS
        for off in range(0, render.TOTAL_SLOTS, TRIP_KEYS):
            count = min(TRIP_KEYS, render.TOTAL_SLOTS - off)
            pkt = self.packet(0x02, bytes([
                0x96, 0x17, 0, 0, (off >> 8) & 0xFF, off & 0xFF, count,
            ]))
            rep = self.request(pkt, lambda d: len(d) >= 3 and d[0] == 0x02 and d[1] == 0x96 and d[2] == 0x17)
            for i in range(count):
                p = 8 + i * 2
                values[off + i] = (rep[p] << 8) | rep[p + 1]
        return values

    def write_frame(self, frame: list[int]) -> None:
        for base in range(0, render.TOTAL_SLOTS, 9):
            n = min(9, render.TOTAL_SLOTS - base)
            row, col = divmod(base, render.COLS)
            pkt = bytearray(REPORT_SIZE)
            pkt[0] = 0x07
            pkt[1] = 0x42
            pkt[2] = row
            pkt[3] = col
            pkt[4] = n
            pkt[5:5 + 3 * n] = bytes(frame[3 * base:3 * (base + n)])
            self.write_report(pkt)
        self.drain(9, 8)


class Daemon:
    def __init__(self):
        self.lock = threading.Lock()
        self.config = None
        self.last_wire = None
        self.transition_from = None
        self.generation = 0
        self.quit = False
        self.hid = None
        self.state = "idle"   # idle | running | waiting | error
        self.message = ""
        self.style_name = ""
        self.last_error = ""
        self.pulses = []
        self.base = [0] * (render.TOTAL_SLOTS * 3)
        self.baseline = [0] * render.TOTAL_SLOTS
        self.held = [0] * render.TOTAL_SLOTS
        self.frames = 0
        self.fps = 0.0
        self.worker = None
        self.idle_evt = threading.Event()
        self.idle_evt.set()

    # ---- control --------------------------------------------------------
    def start_worker(self):
        self.worker = threading.Thread(target=self._run, name="mad68-worker", daemon=True)
        self.worker.start()

    def set_config(self, cfg: dict):
        cfg = dict(cfg)
        depth = cfg.get("lightingDepth", DEFAULT_LIGHTING_DEPTH)
        if type(depth) is not int or not 20 <= depth <= 400 or depth % 10:
            raise ValueError("Invalid lighting depth")
        # A handoff frame is transient. Never persist it or replay it at login.
        origin = cfg.pop("transitionFrom", None)
        if origin is not None and origin is not False and not (
            isinstance(origin, list) and len(origin) == render.TOTAL_SLOTS * 3
            and all(type(value) is int and 0 <= value <= 255 for value in origin)
        ):
            raise ValueError("Invalid handoff frame")
        if cfg.get("kind") == "animator":
            # Keep the previous stream intact when a handoff is invalid.
            render.decode_loop(cfg)
            cfg = {key: cfg[key] for key in (
                "kind", "name", "frames", "ms", "durations", "blend", "brightness", "fps", "reaction",
                "gains", "gainsVersion", "tracks", "lightingDepth",
            ) if key in cfg}
        cfg["gains"] = normalize_gains(cfg.get("gains"), int(cfg.get("gainsVersion", 1) or 1))
        cfg["gainsVersion"] = GAINS_VERSION
        with self.lock:
            self.transition_from = origin if origin is not None else self.last_wire
            self.config = cfg
            self.style_name = cfg.get("name", "Custom")
            self.generation += 1
            self.state = "waiting"
            self.message = "Connecting to keyboard…"
        self._save_state()

    def stop(self, clear_saved: bool = True):
        with self.lock:
            active = self.config is not None
            self.config = None
            self.generation += 1
            self.state = "idle"
            self.message = "Background lighting stopped"
            self.style_name = ""
            self.pulses = []
        if clear_saved:
            self._save_state()
        # Wait briefly for the worker to leave its stream loop and release the
        # HID handle so the browser can take over without contention.
        if self.idle_evt.wait(0.6):
            with self.lock:
                if self.config is None:
                    frame, self.last_wire = self.last_wire, None
                    self.transition_from = None
                    return frame if active else None

    def status(self) -> dict:
        with self.lock:
            return {
                "state": self.state,
                "runtime": "exe" if FROZEN else "python",
                "development": DEV_TRAY,
                "message": self.message,
                "style": self.style_name,
                "capabilities": ["animator-v1", "animator-reactive-v1", "animator-timing-v1",
                                 "key-tracks-v1", "lighting-depth-v1"],
                "kind": (self.config or {}).get("kind"),
                "config": dict(self.config) if isinstance(self.config, dict) else None,
                "connected": self.hid is not None,
                "fps": round(self.fps, 1),
                "error": self.last_error,
            }

    def _save_state(self):
        try:
            with self.lock:
                cfg = self.config
            payload = {"active": cfg is not None, "config": cfg}
            tmp = STATE_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            tmp.replace(STATE_FILE)
        except Exception as e:
            log(f"save state failed: {e}")

    def _load_state(self):
        try:
            if STATE_FILE.exists():
                data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
                if data.get("active") and isinstance(data.get("config"), dict):
                    cfg = dict(data["config"])
                    cfg["gains"] = normalize_gains(cfg.get("gains"), int(cfg.get("gainsVersion", 1) or 1))
                    cfg["gainsVersion"] = GAINS_VERSION
                    self.set_config(cfg)
        except Exception as e:
            log(f"load state failed: {e}")

    # ---- worker ---------------------------------------------------------
    def _close_hid(self):
        if self.hid:
            try:
                self.hid.close()
            except Exception:
                pass
            self.hid = None

    def _run(self):
        while not self.quit:
            with self.lock:
                cfg = self.config
                gen = self.generation
            if not cfg:
                if self.hid is not None:
                    self._close_hid()
                self.idle_evt.set()
                time.sleep(0.1)
                continue
            self.idle_evt.clear()
            try:
                if self.hid is None:
                    self.hid = HidKeyboard()
                    version = self.hid.protocol_version()
                    if version != 9:
                        raise RuntimeError(f"Unsupported firmware protocol v{version} (expected v9)")
                    self.hid.drain(16)
                self._stream(cfg, gen)
            except Exception as e:
                self.last_error = str(e)
                log(f"worker error: {e}\n{traceback.format_exc()}")
                with self.lock:
                    self.state = "waiting"
                    self.message = f"Waiting for keyboard: {e}"
                self._close_hid()
                time.sleep(1.5)

    def _stream(self, cfg: dict, gen: int):
        kind = cfg.get("kind", "generated")
        loop = render.decode_loop(cfg) if kind == "animator" else None
        reaction = cfg.get("reaction") if loop is not None else None
        tracks = render.decode_tracks(cfg["tracks"]) if loop and "tracks" in cfg else {}
        monitor_keys = kind == "reactive" or reaction is not None or bool(tracks)
        depth = cfg.get("lightingDepth", DEFAULT_LIGHTING_DEPTH)
        if type(depth) is not int or not 20 <= depth <= 400 or depth % 10:
            raise ValueError("Invalid lighting depth")
        pal = cfg.get("palette") or [[255, 45, 149], [50, 173, 230]]
        pal = [[int(c[0]), int(c[1]), int(c[2])] for c in pal]
        speed = float(cfg.get("speed", 1.0) or 1.0)
        direction = cfg.get("direction", "lr")
        brightness = float(cfg.get("brightness", 100))
        gains = normalize_gains(cfg.get("gains"), int(cfg.get("gainsVersion", 1) or 1))
        factors = [max(0.0, min(100.0, brightness)) / 100.0 * gains[c] for c in "rgb"]
        fps = max(5, min(90, int(cfg.get("fps", 30) or 30)))

        self.hid.set_custom_mode()
        self.pulses = []
        if monitor_keys:
            self.base = [0] * (render.TOTAL_SLOTS * 3)
            try:
                self.baseline = self.hid.read_trip_sweep()
            except Exception:
                self.baseline = [0] * render.TOTAL_SLOTS
            self.held = [0] * render.TOTAL_SLOTS

        with self.lock:
            if self.generation != gen:
                return
            origin, self.transition_from = self.transition_from, None
            self.state = "running"
            self.message = "Running in background"
            self.last_error = ""

        stream_start = time.monotonic()
        interval = 1.0 / fps
        next_frame = stream_start
        last_poll = 0.0
        f_count = 0
        fps_stamp = time.monotonic()
        prev_frame = None
        smoothing = float(cfg.get("smoothing", 0) or 0)

        while not self.quit:
            with self.lock:
                if self.config is None or self.generation != gen:
                    return
            now = time.monotonic()
            t = now - stream_start
            if monitor_keys and now - last_poll >= 0.04:
                last_poll = now
                try:
                    self._process_telemetry(self.hid.read_trip_sweep(), t, depth)
                except Exception:
                    # Transient read misses should not kill the animation.
                    pass
            if loop is not None:
                frame = render.render_loop(t, loop, cfg["ms"], cfg["blend"], cfg.get("durations"))
                if monitor_keys:
                    frame = render.render_performance(t, self.pulses, frame, reaction, tracks)
            elif kind == "reactive":
                frame = render.render_reactive(
                    t, self.pulses, self.base,
                    cfg.get("kernel", "cross"), cfg.get("reactiveParams") or {},
                    float(cfg.get("duration", 0.65) or 0.65),
                    float(cfg.get("intensity", 1.0) or 1.0), pal,
                )
            elif kind == "anim":
                frame = render.render_anim(t, cfg.get("mode", "rainbowWave"), speed, direction, pal)
            else:
                frame = render.render_generated(
                    t, cfg.get("family", "wave_field"), cfg.get("params") or {}, speed, pal,
                )
            if loop is None:
                sharp = float(cfg.get("sharpness", 35) or 0)
                frame, prev_frame = render.apply_smoothing(frame, prev_frame, smoothing)
                render.apply_sharpness(frame, sharp)
            wire = [render.clamp255(value * factors[i % 3]) for i, value in enumerate(frame)]
            if origin and t < 0.3:
                u = t / 0.3
                mix = u * u * (3 - 2 * u)
                wire = [render.clamp255(a + (b - a) * mix) for a, b in zip(origin, wire)]
            self.hid.write_frame(wire)
            with self.lock:
                self.last_wire = wire
            f_count += 1
            if now - fps_stamp >= 0.5:
                with self.lock:
                    self.fps = f_count / max(0.001, now - fps_stamp)
                f_count = 0
                fps_stamp = now
            next_frame += interval
            sleep_for = next_frame - time.monotonic()
            if sleep_for > 0:
                time.sleep(sleep_for)
            else:
                # Fell behind; reset pacing rather than burst.
                next_frame = time.monotonic()

    def _process_telemetry(self, values: list[int], t_now: float, depth: int):
        for k in render.KEYS:
            slot = k["slot"]
            baseline = self.baseline[slot] if slot < len(self.baseline) else 0
            value = values[slot] if slot < len(values) else 0
            delta = value - baseline if value > baseline else 0
            pressed = delta >= depth
            if pressed and not self.held[slot]:
                self.held[slot] = 1
                self.pulses.append({
                    "slot": slot, "r": k["r"], "c": k["c"], "start": t_now,
                })
                if len(self.pulses) > len(render.KEYS):
                    self.pulses.pop(0)
            elif not pressed and delta <= depth - 15:
                self.held[slot] = 0


DAEMON = Daemon()


# ---------------------------------------------------------------- HTTP API

def studio_origins() -> frozenset[str]:
    """Only the separately built developer EXE also accepts Vite on port 5173."""
    if not Path(__file__).with_name("studio-url.txt").exists():
        if FROZEN:
            return frozenset()
        return frozenset(
            f"http://{host}:{port}"
            for host in ("127.0.0.1", "localhost") for port in (5173, 5174, 4173)
        )
    try:
        origin = studio_url().rstrip("/").lower()
        return DEV_ORIGINS.union((origin,)) if DEV_TRAY else frozenset((origin,))
    except (OSError, ValueError):
        return frozenset()


class ApiHandler(BaseHTTPRequestHandler):
    daemon = DAEMON

    def log_message(self, fmt, *args):
        pass

    def _allow_request(self) -> bool:
        port = self.server.server_port
        if self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}"):
            origin = self.headers.get("Origin")
            if origin is None:
                # Native clients and a direct visit to the local status page.
                if self.headers.get("Sec-Fetch-Site") in (None, "none", "same-origin"):
                    return True
            elif origin in studio_origins():
                return True
        self._send(403, {"error": "Use the studio packaged with this daemon"})
        return False

    def _send(self, code: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Vary", "Origin")
        origin = self.headers.get("Origin")
        if code != 403 and origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        if self._allow_request():
            self._send(200, {})

    def do_GET(self):
        if not self._allow_request():
            return
        path = urllib.parse.urlsplit(self.path).path
        if path == "/status":
            info = self.daemon.status()
            info["port"] = PORT
            self._send(200, info)
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        if not self._allow_request():
            return
        path = urllib.parse.urlsplit(self.path).path
        try:
            length = int(self.headers.get("Content-Length", 0) or 0)
            if not 0 <= length <= 65536:
                raise ValueError()
        except ValueError:
            self._send(400, {"error": "invalid message size"})
            return
        raw = self.rfile.read(length) if length else b""
        if path == "/config":
            try:
                cfg = json.loads(raw.decode("utf-8"))
                if not isinstance(cfg, dict) or "kind" not in cfg:
                    raise ValueError("invalid config")
                self.daemon.set_config(cfg)
                self._send(200, {"ok": True, **self.daemon.status()})
            except Exception as e:
                self._send(400, {"ok": False, "error": str(e)})
        elif path == "/stop":
            last = self.daemon.stop(True)
            self._send(200, {"ok": True, "lastFrame": last, **self.daemon.status()})
        elif path == "/quit":
            self.daemon.stop(True)
            self._send(200, {"ok": True})
            threading.Thread(target=self.server.shutdown, daemon=True).start()
        else:
            self._send(404, {"error": "not found"})


# ---------------------------------------------------------------- tray

AUTOSTART_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
AUTOSTART_NAME = "MAD68LightingDaemon"


def autostart_enabled() -> bool:
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, AUTOSTART_KEY) as k:
            winreg.QueryValueEx(k, AUTOSTART_NAME)
            return True
    except OSError:
        return False


def startup_command() -> str:
    if FROZEN:
        # sys.executable is the portable app. __file__ is in a temporary directory.
        return f'"{sys.executable}" --tray'
    pyw = Path(sys.executable).with_name("pythonw.exe")
    exe = pyw if pyw.exists() else Path(sys.executable)
    return f'"{exe}" "{Path(__file__).resolve()}" --tray'


def set_autostart(enabled: bool):
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, AUTOSTART_KEY, 0, winreg.KEY_SET_VALUE) as k:
        if enabled:
            winreg.SetValueEx(k, AUTOSTART_NAME, 0, winreg.REG_SZ, startup_command())
        else:
            try:
                winreg.DeleteValue(k, AUTOSTART_NAME)
            except FileNotFoundError:
                pass


def _load_settings() -> dict:
    try:
        return json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save_settings(data: dict) -> None:
    try:
        app_data_dir().mkdir(parents=True, exist_ok=True)
        tmp = SETTINGS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(SETTINGS_FILE)
    except Exception as e:
        log(f"settings save failed: {e}")


def ensure_default_autostart() -> None:
    """Enable Start with Windows by default on first run; honour tray toggle afterwards."""
    settings = _load_settings()
    if "autostart" not in settings:
        set_autostart(True)
        settings["autostart"] = True
        _save_settings(settings)
        log("autostart enabled by default")
    elif settings.get("autostart"):
        # Refresh the command path in case the folder or Python install moved.
        try:
            set_autostart(True)
        except Exception as e:
            log(f"autostart refresh failed: {e}")


def studio_url() -> str:
    """Read the download site's origin from the package, never from daemon requests."""
    file = Path(__file__).with_name("studio-url.txt")
    if not file.exists():
        return "http://127.0.0.1:5173/"
    url = file.read_text(encoding="ascii").strip()
    if len(url) > 300 or not re.fullmatch(
        r"(?:https://[A-Za-z0-9.-]+|http://(?:127\.0\.0\.1|localhost))(?::[0-9]{1,5})?/?", url
    ):
        raise ValueError("Invalid packaged studio address")
    parsed = urllib.parse.urlsplit(url)
    if not parsed.hostname or parsed.port == 0:
        raise ValueError("Invalid studio host or port")
    return url.rstrip("/") + "/"


def run_tray():
    try:
        import pystray
        from PIL import Image
    except Exception as e:
        log(f"tray unavailable: {e}")
        print("pystray/Pillow not installed — running headless. Ctrl+C to quit.")
        while not DAEMON.quit:
            time.sleep(0.5)
        return

    def make_icon():
        # Packaged from the same SVG as the studio and favicon.
        with Image.open(Path(__file__).with_name("tray.png")) as source:
            return source.convert("RGBA")

    def status_text(item):
        st = DAEMON.status()
        name = st.get("style") or "Idle"
        return f"MADCTRL {TRAY_LABEL} · {name}"

    def on_stop(icon, item):
        DAEMON.stop(True)

    def on_open(icon, item):
        try:
            webbrowser.open(studio_url())
        except Exception as e:
            log(f"open page failed: {e}")

    def on_licenses(icon, item):
        try:
            os.startfile(Path(__file__).with_name("licenses.txt"))
        except OSError as e:
            log(f"open licenses failed: {e}")

    def on_autostart(icon, item):
        enabled = not autostart_enabled()
        set_autostart(enabled)
        settings = _load_settings()
        settings["autostart"] = enabled
        _save_settings(settings)

    def on_quit(icon, item):
        DAEMON.quit = True
        DAEMON.stop(True)
        icon.stop()

    icon = pystray.Icon(
        "madctrl",
        make_icon(),
        f"MADCTRL Lighting · {TRAY_LABEL}",
        menu=pystray.Menu(
            pystray.MenuItem(status_text, None, enabled=False),
            pystray.MenuItem("Stop background lighting", on_stop),
            pystray.MenuItem("Open lighting studio", on_open),
            pystray.MenuItem("Start with Windows", on_autostart, checked=lambda item: autostart_enabled()),
            pystray.MenuItem("Licenses", on_licenses, visible=FROZEN),
            pystray.MenuItem("Quit daemon", on_quit),
        ),
    )
    icon.run()


def main():
    args = set(sys.argv[1:])
    if "--check" in args:
        # Offline diagnostic for packaged builds. Never bind the port or start a worker.
        import pystray
        from PIL import Image
        with Image.open(Path(__file__).with_name("tray.png")) as icon:
            icon.verify()
        if not pystray.Icon or studio_url().rstrip("/").lower() not in studio_origins():
            raise SystemExit(1)
        if FROZEN:
            if not Path(__file__).with_name("licenses.txt").is_file() or not studio_url().startswith("https://"):
                raise SystemExit(1)
            if startup_command() != f'"{sys.executable}" --tray':
                raise SystemExit(1)
        return
    log(f"daemon starting ({TRAY_LABEL})")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), ApiHandler)
        server.daemon_threads = True
    except OSError as e:
        log(f"HTTP port {PORT} unavailable: {e}")
        if FROZEN and "--headless" not in args and "--tray" not in args:
            ctypes.windll.user32.MessageBoxW(None,
                f"Port {PORT} is in use. Check the system tray and quit the previous MADCTRL app before updating.",
                "MADCTRL", 0x40)
        return
    DAEMON.start_worker()
    if "--no-restore" not in args:
        DAEMON._load_state()
    threading.Thread(target=server.serve_forever, name="mad68-http", daemon=True).start()
    if "--no-autostart" not in args:
        try:
            ensure_default_autostart()
        except Exception as e:
            log(f"autostart setup failed: {e}")
    if "--headless" in args:
        print(f"MADCTRL background daemon running on 127.0.0.1:{PORT} — Ctrl+C to quit")
        try:
            while not DAEMON.quit:
                time.sleep(0.5)
        except KeyboardInterrupt:
            DAEMON.quit = True
    else:
        run_tray()
    DAEMON.quit = True
    try:
        server.shutdown()
    except Exception:
        pass


if __name__ == "__main__":
    main()
