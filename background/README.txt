MADCTRL Background Daemon
=========================
Keeps a MADCTRL style or Animator loop streaming while the browser is closed.
Supported boards include MAD68 HE V2, V2 RGB and V2 Ultra with protocol v9.
Playback targets up to 90 fps. Actual output depends on USB speed and PC load.
Animator supports custom key tracks, per-frame timing and optional typing
presets. The daemon reads key travel locally. Background trigger controls
the depth needed to light a key (2.0 mm by default). It never changes the
keyboard's actuation settings or saves a history of presses. Use Run in
background again after adjusting this value or editing an animation.

This source ZIP needs Python 3.11 or later on Windows. The separate
MADCTRL-Tray.exe for Windows x64 includes its own runtime. Quit the
previous daemon before launching a new version.

Setup
1. Extract this folder somewhere permanent.
2. Open a terminal in this folder and run:
   pip install -r requirements.txt
3. Double-click start-daemon.vbs (or run: pythonw mad68d.py --tray).
4. MADCTRL enables "Start with Windows" by default on first launch. Toggle it from the tray icon menu if you want to turn it off.
5. In Style library or Animator, select "Run in background". Send again after editing a loop.
6. To upgrade, quit the old tray app, extract the entire new ZIP to your daemon folder and restart it.
7. Open lighting studio in the tray returns to the site you downloaded from.
   Keep studio-url.txt beside mad68d.py. Source checkouts without this file
   open the local Vite server at http://127.0.0.1:5173/.
   The packaged daemon accepts browser requests from that studio origin.
   If you move to another site, quit the tray app and download a fresh ZIP
   from the new studio. For local development without studio-url.txt,
   use 127.0.0.1 or localhost over HTTP on port 5173, 5174 or 4173.

Only one tray can listen on port 8765 at a time. Check the runtime above
Run in background or open http://127.0.0.1:8765/status. The source version
shows Python. The Windows release shows EXE. The developer EXE also accepts
http://127.0.0.1:5173 and http://localhost:5173.

The daemon listens on http://127.0.0.1:8765 and only sends volatile lighting
commands to the keyboard. It never flashes firmware or modifies performance,
keymap or actuation settings.

Files:
  mad68d.py            daemon, Win32 raw-HID transport, tray icon, local HTTP API
  render.py            Python renderer for styles and flattened Animator loops
  tray.png             MADCTRL tray icon
  start-daemon.vbs     hidden tray launcher
  start-daemon.bat     console tray launcher
  requirements.txt     pystray + Pillow
