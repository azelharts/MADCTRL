"""Build the self-contained Windows download for the official MADCTRL studio."""
import argparse
from hashlib import sha256
from importlib.metadata import distribution
import os
from pathlib import Path
import platform
import subprocess
import sys
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "background"
STUDIO = "https://madctrl.pages.dev/"
NAME = "MADCTRL-Tray"


def write_notices(path: Path) -> None:
    sections = [
        "MADCTRL\nhttps://github.com/azelharts/MADCTRL",
        (ROOT / "LICENSE").read_text(encoding="utf-8"),
        f"CPython {platform.python_version()}\nhttps://www.python.org/",
        (Path(sys.base_prefix) / "LICENSE.txt").read_text(encoding="utf-8"),
    ]
    for name in ("Pillow", "pystray", "six", "PyInstaller"):
        package = distribution(name)
        notices = [file for file in package.files or []
                   if file.name.lower().startswith(("license", "copying"))]
        if not notices:
            raise RuntimeError(f"Missing notices for {name}")
        sections.append(f"{name} {package.version}\nhttps://pypi.org/project/{name}/{package.version}/")
        sections.extend(file.read_text(encoding="utf-8") for file in notices)
    path.write_text("\n\n".join(sections), encoding="utf-8")


def build(*, development: bool) -> None:
    if sys.platform != "win32" or platform.machine().lower() != "amd64" or sys.maxsize <= 2**32:
        raise SystemExit("Build the tray app with 64-bit Python on Windows x64.")
    # Never place a local development binary in the release artifact directory.
    name = NAME + ("-Dev" if development else "")
    output = ROOT / "artifacts" / ("windows-dev" if development else "windows")
    with TemporaryDirectory(prefix="madctrl-build-") as folder:
        work = Path(folder)
        url = work / "studio-url.txt"
        url.write_text(STUDIO, encoding="ascii")
        notices = work / "licenses.txt"
        write_notices(notices)
        flags = []
        if development:
            flag = work / "development.flag"
            flag.touch()
            flags = ["--add-data", f"{flag}{os.pathsep}."]
        icon = SOURCE / "tray.png"
        subprocess.run([
            sys.executable, "-m", "PyInstaller", "--onefile", "--windowed", "--noupx",
            "--log-level", "WARN", "--name", name, "--icon", str(icon), *flags,
            "--hidden-import", "pystray._win32", "--add-data", f"{notices}{os.pathsep}.",
            "--add-data", f"{icon}{os.pathsep}.", "--add-data", f"{url}{os.pathsep}.",
            str(SOURCE / "mad68d.py"),
        ], cwd=work, check=True)
        binary = work / "dist" / (name + ".exe")
        if binary.stat().st_size > 25 * 1024**2:
            raise SystemExit("Tray app exceeds the Pages asset limit.")
        subprocess.run([str(binary), "--check"], cwd=work, timeout=45,
                       env={**os.environ, "APPDATA": str(work / "profile")}, check=True)
        output.mkdir(parents=True, exist_ok=True)
        target = output / binary.name
        payload = binary.read_bytes()
        target.write_bytes(payload)
        (output / (binary.name + ".sha256")).write_text(
            f"{sha256(payload).hexdigest()}  {binary.name}\n", encoding="ascii", newline="\n")
        print(f"Built {target} ({len(payload):,} bytes)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dev", action="store_true", help="Also accept localhost and 127.0.0.1 on port 5173")
    build(development=parser.parse_args().dev)
