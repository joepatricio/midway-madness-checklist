#!/usr/bin/env python3
"""
Generate souvenirs-cv.js from local in-game souvenir icons.

Reads:
  - assets/archive/souvenir-checklist.json  (slug -> icon filename mapping)
  - assets/<icon>                           (184 ground-truth icon PNGs)

Outputs:
  - souvenirs-cv.js  (window.SOUVENIRS_CV = { size, mask, items: [...] })
"""

import base64
import json
import math
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHECKLIST_PATH = os.path.join(ROOT, "assets", "archive", "souvenir-checklist.json")
ASSETS_DIR = os.path.join(ROOT, "assets")
OUT_PATH = os.path.join(ROOT, "souvenirs-cv.js")

GRID_SIZE = 16
# Circular mask radius in normalized [-1, 1] coords (excludes circular frame/rim)
MASK_RADIUS = 0.78


def get_mask_coords(size=GRID_SIZE, radius=MASK_RADIUS):
    coords = []
    half = size / 2.0
    for y in range(size):
        ny = (y + 0.5 - half) / half
        for x in range(size):
            nx = (x + 0.5 - half) / half
            if nx * nx + ny * ny <= radius * radius:
                coords.append((x, y))
    return coords


def extract_descriptor(img_path, coords, size=GRID_SIZE):
    im = Image.open(img_path).convert("RGB")
    w, h = im.size
    if w != h:
        side = min(w, h)
        left = (w - side) // 2
        top = (h - side) // 2
        im = im.crop((left, top, left + side, top + side))
    # Resize to GRID_SIZE x GRID_SIZE with LANCZOS
    im = im.resize((size, size), Image.Resampling.LANCZOS)
    px = im.load()

    vals = []
    for x, y in coords:
        r, g, b = px[x, y]
        # Standard Rec.709 luminance
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        vals.append(lum)

    mean = sum(vals) / len(vals)
    var = sum((v - mean) ** 2 for v in vals) / len(vals)
    std = math.sqrt(var) if var > 1e-6 else 1.0

    # Quantize z-scored values [-3, +3] into [0, 255]
    q = bytearray(len(vals))
    for i, v in enumerate(vals):
        z = (v - mean) / std
        z = max(-3.0, min(3.0, z))
        q[i] = int(round((z + 3.0) / 6.0 * 255.0))
    return base64.b64encode(bytes(q)).decode("ascii")


def main():
    with open(CHECKLIST_PATH, "r", encoding="utf-8") as f:
        cl = json.load(f)

    coords = get_mask_coords()
    items = []
    for entry in cl["items"]:
        icon_path = os.path.join(ASSETS_DIR, entry["icon"])
        if not os.path.exists(icon_path):
            raise FileNotFoundError(f"Missing icon: {icon_path}")
        desc = extract_descriptor(icon_path, coords)
        items.append({"slug": entry["slug"], "d": desc})

    payload = {
        "v": 1,
        "patch": cl.get("version", {}).get("patch", ""),
        "size": GRID_SIZE,
        "radius": MASK_RADIUS,
        "n": len(coords),
        "items": items,
    }

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        f.write("window.SOUVENIRS_CV = ")
        json.dump(payload, f, separators=(",", ":"))
        f.write(";\n")

    print(
        f"Wrote {OUT_PATH}: {len(items)} items, {len(coords)} pixels/item, "
        f"{os.path.getsize(OUT_PATH)} bytes"
    )


if __name__ == "__main__":
    main()
