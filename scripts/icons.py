#!/usr/bin/env python3
"""Generate every app icon from assets/icon-source.png (needs Pillow). Outputs are committed.

  public/icon-192.png, icon-512.png, icon-maskable-512.png   (PWA / favicon)
  assets/android-icons/mipmap-*/ic_launcher*.png              (copied into the APK by scripts/android.py)
"""
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
BG = (59, 47, 214)  # adaptive-icon background colour (matches the artwork's gradient)


def load():
    im = Image.open(ROOT / "assets/icon-source.png").convert("RGBA")
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    dq = deque((x, y) for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)))
    mask = Image.new("L", im.size, 255)
    mp = mask.load()
    while dq:  # flood-fill the black rounded-corner background -> transparent
        x, y = dq.popleft()
        if not (0 <= x < w and 0 <= y < h) or seen[y * w + x]:
            continue
        seen[y * w + x] = 1
        if max(px[x, y][:3]) > 22:
            continue
        mp[x, y] = 0
        dq.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
    im.putalpha(mask.filter(ImageFilter.GaussianBlur(1.2)))
    return im


def on_canvas(icon, size, scale, bg=None):
    canvas = Image.new("RGBA", (size, size), bg or (0, 0, 0, 0))
    s = int(size * scale)
    ic = icon.resize((s, s), Image.LANCZOS)
    canvas.alpha_composite(ic, ((size - s) // 2, (size - s) // 2))
    return canvas


def circle(img):
    m = Image.new("L", img.size, 0)
    ImageDraw.Draw(m).ellipse((0, 0, *img.size), fill=255)
    out = img.copy()
    out.putalpha(m)
    return out


def main():
    icon = load()
    pub = ROOT / "public"
    for n in (192, 512):
        icon.resize((n, n), Image.LANCZOS).save(pub / f"icon-{n}.png", optimize=True)
    on_canvas(icon, 512, .72, BG + (255,)).save(pub / "icon-maskable-512.png", optimize=True)
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for d, px in densities.items():
        out = ROOT / "assets/android-icons" / f"mipmap-{d}"
        out.mkdir(parents=True, exist_ok=True)
        legacy = icon.resize((px, px), Image.LANCZOS)
        legacy.save(out / "ic_launcher.png", optimize=True)
        circle(on_canvas(icon, px, .86, BG + (255,))).save(out / "ic_launcher_round.png", optimize=True)
        fg = px * 108 // 48  # adaptive layer is 108dp; the visible safe zone is the middle 66dp
        on_canvas(icon, fg, .60).save(out / "ic_launcher_foreground.png", optimize=True)
    print("icons written")


if __name__ == "__main__":
    main()
