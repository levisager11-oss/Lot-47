"""Turns the painted plates (1280x720, cream paper) into the game's pictures.

Items: the paper is divided out so it becomes pure white (the game lays the picture over its
own paper with "multiply", so no edge shows), then the object is cut out square with a little
room around it. Faces: a square around the head, on flat paper. Usage:
  python3 tools/pictures.py <folder with the plates> public
"""
import glob, os, sys
import numpy as np
from PIL import Image, ImageFilter

PAPER = np.array([241, 230, 207], dtype=np.float32)


def flat(im):
    """The plate with its paper divided out: paper becomes 1.0."""
    a = np.asarray(im.convert("RGB"), dtype=np.float32)
    h, w, _ = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    x, y = xx / w - 0.5, yy / h - 0.5
    band = (np.abs(x) > 0.44) | (np.abs(y) > 0.44)
    basis = np.stack([np.ones_like(x), x, y, x * x, y * y, x * y], axis=-1)
    out = np.empty_like(a)
    for c in range(3):
        keep = band.copy()
        for _ in range(3):
            coef, *_ = np.linalg.lstsq(basis[keep], a[..., c][keep], rcond=None)
            fit = basis @ coef
            # Drop border pixels that are not paper (an object or shadow reaching the edge).
            keep = band & (np.abs(a[..., c] - fit) < 8)
        out[..., c] = a[..., c] / np.maximum(fit, 1)
    return np.clip(out, 0, 1)


def box(norm):
    """Where the object (with its shadow) is."""
    dark = (norm.min(axis=-1) < 0.90).astype(np.uint8) * 255
    m = Image.fromarray(dark).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    return m.getbbox()


def item(path, out, size=512):
    norm = flat(Image.open(path))
    h, w, _ = norm.shape
    x0, y0, x1, y1 = box(norm)
    side = int(max(x1 - x0, y1 - y0) * 1.08)
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    canvas = np.ones((side, side, 3), dtype=np.float32)
    sx0, sy0 = cx - side // 2, cy - side // 2
    ax0, ay0 = max(sx0, 0), max(sy0, 0)
    ax1, ay1 = min(sx0 + side, w), min(sy0 + side, h)
    canvas[ay0 - sy0:ay1 - sy0, ax0 - sx0:ax1 - sx0] = norm[ay0:ay1, ax0:ax1]
    # Fade the last pixels to white so the cut can never show.
    f = 10
    ramp = np.ones(side, dtype=np.float32)
    ramp[:f] = np.linspace(0, 1, f); ramp[-f:] = np.linspace(1, 0, f)
    fade = np.minimum.outer(ramp, ramp)[..., None]
    canvas = 1 - (1 - canvas) * fade
    im = Image.fromarray((canvas * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    im.save(out, "WEBP", quality=84, method=6)


def face(path, out, size=256):
    norm = flat(Image.open(path))
    h, w, _ = norm.shape
    x0, y0, x1, y1 = box(norm)
    side = min(h, int(h * 0.80))
    cx = (x0 + x1) // 2
    top = max(0, y0 - int(h * 0.03))
    left = min(max(cx - side // 2, 0), w - side)
    crop = norm[top:top + side, left:left + side] * (PAPER / 255)
    im = Image.fromarray((crop * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    im.save(out, "WEBP", quality=86, method=6)


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    for p in sorted(glob.glob(os.path.join(src, "*.png"))):
        name = os.path.basename(p)[:-4]
        if name.startswith("test"):
            continue
        if name == "cover":
            im = Image.open(p).convert("RGB")
            im.save(os.path.join(dst, "cover.jpg"), "JPEG", quality=88, optimize=True, progressive=True)
            im.resize((960, 540), Image.LANCZOS).save(os.path.join(dst, "stage.webp"), "WEBP", quality=72, method=6)
        elif name.startswith("bot-"):
            face(p, os.path.join(dst, "faces", name[4:] + ".webp"))
        else:
            item(p, os.path.join(dst, "items", name + ".webp"))
    print("done")
