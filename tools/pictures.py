"""Turns the painted plates (1280x720, cream paper) into the game's pictures.

Items: the paper is divided out so it becomes pure white (the game lays the picture over its
own paper with "multiply", so no edge shows), then the object is cut out square with a little
room around it. Faces: a square around the head, on flat paper. Usage:
  python3 tools/pictures.py <folder with the plates> public
The items new in 2.0 were painted six to a sheet (3 columns, 2 rows, 2048x1152); each is found
on the sheet by the empty paper around it and cut out the same way:
  python3 tools/pictures.py --sheet <sheet.png> <name1,...,name6> public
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


def runs(profile, gap):
    """Stretches where the profile is above zero, joining those closer than gap."""
    out, start, last = [], None, None
    for i, v in enumerate(profile):
        if v > 0:
            if start is None:
                start = i
            elif i - last > gap:
                out.append((start, last + 1))
                start = i
            last = i
    if start is not None:
        out.append((start, last + 1))
    return out


def sheet(path, names, dst, size=512):
    """Cuts the six objects out of a sheet, row by row, left to right."""
    norm = flat(Image.open(path))
    dark = (norm.min(axis=-1) < 0.90).astype(np.uint8) * 255
    mask = np.asarray(Image.fromarray(dark).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))) > 0
    cols = sorted(runs(mask.sum(axis=0), 40), key=lambda r: r[1] - r[0], reverse=True)[:3]
    grid = []
    for x0, x1 in sorted(cols):
        rows = sorted(runs(mask[:, x0:x1].sum(axis=1), 6), key=lambda r: r[1] - r[0], reverse=True)[:2]
        grid.append([(x0, y0, x1, y1) for y0, y1 in sorted(rows)])
    found = []
    for row in range(2):
        for col in grid:
            if row < len(col):
                x0, y0, x1, y1 = col[row]
                xs = np.nonzero(mask[y0:y1, x0:x1].any(axis=0))[0]
                found.append((x0 + xs[0], y0, x0 + xs[-1] + 1, y1))
    assert len(found) == len(names), (path, len(found))
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w]
    for name, (x0, y0, x1, y1) in zip(names, found):
        # Only this object: whatever lies beyond its box fades out to paper.
        out = np.maximum(np.maximum(x0 - xx, xx - x1 + 1), np.maximum(y0 - yy, yy - y1 + 1))
        keep = np.clip((48 - out) / 32, 0, 1)[..., None].astype(np.float32)
        own = 1 - (1 - norm) * keep
        cut(own, (x0, y0, x1, y1), os.path.join(dst, "items", name + ".webp"), size)


def item(path, out, size=512):
    norm = flat(Image.open(path))
    cut(norm, box(norm), out, size)


def cut(norm, bbox, out, size):
    h, w, _ = norm.shape
    x0, y0, x1, y1 = bbox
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
    if sys.argv[1] == "--sheet":
        sheet(sys.argv[2], sys.argv[3].split(","), sys.argv[4])
        print("done")
        sys.exit()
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
