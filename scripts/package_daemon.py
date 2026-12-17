"""Build both downloadable Windows daemon archives from the same source."""
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "background"
FILES = ("mad68d.py", "render.py", "requirements.txt", "start-daemon.vbs",
         "start-daemon.bat", "README.txt", "tray.png")
NAME = "MADCTRL-Background-Daemon.zip"


def package() -> bytes:
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        for name in FILES:
            contents = (SOURCE / name).read_bytes()
            if not name.endswith(".png"):
                contents = contents.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            entry = ZipInfo(name, (2025, 1, 1, 0, 0, 0))
            entry.create_system = 0
            archive.writestr(entry, contents, ZIP_DEFLATED)
    return data.getvalue()


if __name__ == "__main__":
    payload = package()
    for directory in (SOURCE, ROOT / "public" / "background"):
        directory.mkdir(parents=True, exist_ok=True)
        (directory / NAME).write_bytes(payload)
    print(f"Packaged {len(FILES)} files in both archives ({len(payload)} bytes each).")
