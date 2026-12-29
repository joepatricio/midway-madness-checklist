#!/usr/bin/env python3
"""Export the pixel-art Aseprite source into all web favicon formats."""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
DEFAULT_SRC = SCRIPT_DIR / "favicon-32x32-endesga32.aseprite"
ICO_SIZES = (16, 32, 48, 64)


def run(cmd, env=None):
    res = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if res.returncode != 0:
        sys.stderr.write(f"Command failed: {' '.join(map(str, cmd))}\n")
        if res.stdout:
            sys.stderr.write(res.stdout)
        if res.stderr:
            sys.stderr.write(res.stderr)
        sys.exit(res.returncode)


def export_favicons(src_path: Path, out_dir: Path) -> None:
    if not src_path.is_file():
        sys.exit(f"Source file not found: {src_path}")
    if not shutil.which("aseprite"):
        sys.exit("Required tool not found in PATH: aseprite")
    if not shutil.which("magick"):
        sys.exit("Required tool not found in PATH: magick (ImageMagick)")

    with tempfile.TemporaryDirectory(prefix="midway-favicon-") as tmp:
        tmp_dir = Path(tmp)
        raw_png = tmp_dir / "source.png"

        # Use an isolated HOME if the current HOME isn't writable (e.g. sandboxed builds)
        env = os.environ.copy()
        if not os.access(env.get("HOME", ""), os.W_OK):
            env["HOME"] = str(tmp_dir)

        run(["aseprite", "-b", str(src_path), "--save-as", str(raw_png)], env=env)

        im = Image.open(raw_png).convert("RGBA")
        if im.size != (32, 32):
            print(f"Warning: expected 32x32 source, got {im.size[0]}x{im.size[1]}")

        # 1. Native 32x32 PNG
        png_32 = out_dir / "favicon-32x32.png"
        im.resize((32, 32), Image.Resampling.NEAREST).save(png_32)

        # 2. Apple Touch Icon (180x180: crisp 5x integer scale = 160x160 centered)
        apple = Image.new("RGBA", (180, 180), (0, 0, 0, 0))
        scaled_160 = im.resize((160, 160), Image.Resampling.NEAREST)
        apple.paste(scaled_160, (10, 10), scaled_160)
        apple_path = out_dir / "apple-touch-icon.png"
        apple.save(apple_path)

        # 3. Multi-size ICO (16, 32, 48, 64 — all crisp nearest-neighbor)
        frame_paths = []
        for size in ICO_SIZES:
            fp = tmp_dir / f"ico_{size}.png"
            im.resize((size, size), Image.Resampling.NEAREST).save(fp)
            frame_paths.append(str(fp))

        ico_path = out_dir / "favicon.ico"
        run(["magick", *frame_paths, str(ico_path)])

    print(f"Exported from {src_path.relative_to(REPO_ROOT)}:")
    print(f"  - {ico_path.relative_to(REPO_ROOT)} ({', '.join(f'{s}x{s}' for s in ICO_SIZES)})")
    print(f"  - {png_32.relative_to(REPO_ROOT)} (32x32)")
    print(f"  - {apple_path.relative_to(REPO_ROOT)} (180x180)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build favicon assets from the Aseprite source.")
    parser.add_argument("-i", "--input", type=Path, default=DEFAULT_SRC, help="Path to .aseprite source file")
    parser.add_argument("-o", "--out-dir", type=Path, default=REPO_ROOT, help="Output directory (default: repo root)")
    args = parser.parse_args()
    export_favicons(args.input.resolve(), args.out_dir.resolve())


if __name__ == "__main__":
    main()
