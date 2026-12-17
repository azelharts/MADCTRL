"""No HID handles or running tray app needed. Storage is isolated per test."""
import base64
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "background"))
import render


def frame(red=0, green=0, blue=0):
    return bytes([red, green, blue]) + bytes(222)


def encode(*frames):
    return base64.b64encode(b"".join(frames)).decode("ascii")


def config():
    return dict(name="Timeline", kind="animator", fps=90, brightness=80, ms=100, blend=True,
                frames=[encode(frame()), encode(frame(200))], durations=[100, 200],
                tracks={"31": dict(blend=False, durations=[100], frames=encode(frame(190)))})


class PlaybackTests(unittest.TestCase):
    def test_variable_timing_and_final_blend(self):
        cfg = config()
        frames = render.decode_loop(cfg)
        for t, expected in [(0, 0), (.05, 100), (.1, 200), (.2, 100), (.3, 0)]:
            with self.subTest(t=t):
                self.assertEqual(render.render_loop(t, frames, 100, True, [100, 200])[0], expected)
        self.assertEqual(render.render_loop(.2, frames, 100, True, [100, 200], once=True)[0], 200)

    def test_two_tracks_and_retrigger_preserve_the_base(self):
        data = config()["tracks"]
        data["32"] = dict(blend=False, durations=[100], frames=encode(frame(20, 110)))
        tracks = render.decode_tracks(data)
        pulses = [dict(slot=31, start=0), dict(slot=32, start=.05), dict(slot=31, start=.075)]
        base = list(frame(10, 20, 30))
        for t, expected in [(.125, [190, 110, 0]), (.16, [190, 0, 0]), (.18, [10, 20, 30])]:
            result = render.render_performance(t, pulses, base, None, tracks)
            self.assertEqual(result[:3], expected)
        self.assertEqual(pulses, [])
        self.assertEqual(base[:3], [10, 20, 30])

    def test_invalid_project_is_rejected_before_playback(self):
        for key, bad in [("durations", [150]), ("ms", 53), ("fps", 91), ("brightness", -1),
                         ("blend", 1), ("frames", []), ("frames", ["A"*300]*97),
                         ("tracks", {"63": config()["tracks"]["31"]})]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                render.decode_loop({**config(), key: bad})

    def test_all_tracks_share_a_frame_budget(self):
        data = {"31": dict(durations=[60] * 96, blend=True, frames=encode(*[frame()] * 96))}
        self.assertEqual(len(render.decode_tracks(data)[31][2]), 96)
        with self.assertRaises(ValueError):
            render.decode_tracks({**data, **{"32": config()["tracks"]["31"]}})


@unittest.skipUnless(sys.platform == "win32", "Windows tray controller")
class DaemonTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        with patch.dict(os.environ, {"APPDATA": folder.name}):
            import mad68d
        state = patch.object(mad68d, "STATE_FILE", Path(folder.name) / "state.json")
        state.start()
        self.addCleanup(state.stop)
        self.device = mad68d.Daemon()
        self.module = mad68d
        self.root = Path(folder.name)

    def test_downloaded_config_uses_packaged_origin_and_restores_loop(self):
        origin = "https://studio.example"
        (self.root / "studio-url.txt").write_text(origin + "/", encoding="ascii")
        with patch.object(self.module, "__file__", str(self.root / "mad68d.py")):
            self.assertEqual(self.module.studio_origins(), {origin})
            with patch.object(self.module.ApiHandler, "daemon", self.device):
                self.exercise_local_handoff(origin)

    def exercise_local_handoff(self, origin):
        # Use a temporary port and an idle controller without a USB worker.
        with ThreadingHTTPServer(("127.0.0.1", 0), self.module.ApiHandler) as server:
            worker = Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                connection = HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                headers = {"Origin": origin, "Content-Type": "application/json"}
                connection.request("OPTIONS", "/config", headers=headers)
                response = connection.getresponse()
                self.assertEqual(response.status, 200)
                self.assertEqual(response.getheader("Access-Control-Allow-Origin"), origin)
                response.read()
                connection.request("POST", "/config", body=json.dumps(config()), headers=headers)
                response = connection.getresponse()
                self.assertEqual(response.status, 200)
                self.assertTrue(json.load(response)["ok"])
                connection.request("GET", "/status", headers=headers)
                restored = json.load(connection.getresponse())
                self.assertEqual(restored["config"]["tracks"], config()["tracks"])
                connection.close()
            finally:
                server.shutdown()
                worker.join(timeout=3)

    def test_press_requires_depth_and_release_before_retriggering(self):
        d = self.device
        d.baseline[31] = 5
        for i, depth in enumerate([10, 60, 199, 200, 201, 192, 220, 185, 210]):
            values = [0] * 75
            values[31] = depth + 5
            d._process_telemetry(values, i / 10, 200)
        self.assertEqual([p["start"] for p in d.pulses], [.3, .8])

    def test_invalid_update_preserves_snapshot_and_restart_drops_transient_frame(self):
        d = self.device
        d.set_config(dict(config(), lightingDepth=240, transitionFrom=[0] * 225))
        before = d.status()["config"]
        for bad in [dict(lightingDepth=0), dict(durations=[100]), dict(lightingDepth=255)]:
            with self.assertRaises(ValueError):
                d.set_config({**config(), **bad})
            self.assertEqual(d.status()["config"], before)
        restored = type(d)()
        restored._load_state()
        self.assertEqual(restored.status()["config"], before)
        self.assertNotIn("transitionFrom", before)
        self.assertIsNone(restored.transition_from)
