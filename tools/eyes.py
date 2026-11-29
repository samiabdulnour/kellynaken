"""Kellyn's eyes, made crisp.

Her far eye (the one at the edge of her face, in three-quarter view) is thinner in the drawings than one pixel of the
pose sheet, so shrinking the drawings leaves it as a grey-brown smudge beside the crisp near eye, and she looks blurry
around the eyes. A few frames also come out with a muddy near eye (a dark stroke with grey on both sides), and the two
idle frames (holding the bunny) have brown, speckled eyes unlike every other frame.

crisp_eyes() puts that right on one frame, the way Kendrick's eyes are drawn: the near eye a white glint and two dark
columns, the far eye one dark column with its grey-brown shade beside it. idle_like() gives the idle frames the eyes of
a standing frame, matched to where the face is. tools/sprites.py calls both when it builds kel-poses.png; run this file
to apply them to the sheet and the speech-box faces already built:  python3 tools/eyes.py
"""
import os, sys
import numpy as np
from PIL import Image


def _masks(a):
    rgb = a[..., :3].astype(int)
    lum = (rgb[..., 0] * 3 + rgb[..., 1] * 6 + rgb[..., 2]) // 10
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    on = a[..., 3] > 0
    dark = on & (lum < 45)
    white = on & (lum > 235) & (sat < 40)
    grey = on & (lum >= 45) & (lum < 150) & (sat < 95)
    skin = on & (lum > 160) & (rgb[..., 0] > 230)
    return dark, white, grey, skin


def _near_eye(a):
    """The near eye: the leftmost column of 3+ dark pixels in the head with its white glint one or two pixels to the
    left. Returns (x of that column, top row, rows)."""
    dark, white, _, _ = _masks(a)
    h, w = dark.shape
    for x in range(2, w - 4):
        for y in range(int(h * 0.08), int(h * 0.62)):
            if not dark[y, x] or dark[y - 1, x]: continue
            run = 0
            while y + run < h and dark[y + run, x]: run += 1
            if run < 3: continue
            if white[y:y + run + 1, x - 2:x].sum() >= 2:
                return x, y, run
    return None


def crisp_eyes(img):
    a = np.array(img.convert('RGBA'))
    found = _near_eye(a)
    if not found: return img                                          # no open eyes in this frame (dizzy, say)
    dark, white, grey, skin = _masks(a)
    x, top, run = found
    ink = np.median(a[top:top + run, x, :3], axis=0).astype(np.uint8)    # the eye's own near-black
    rows = [y for y in range(top - 1, top + run + 1) if dark[y, x] or dark[y, x + 1] or dark[y, x - 1]]
    # the near eye: white, dark, dark. A grey column between the glint and the dark stroke becomes dark, and a grey
    # column after it, skin (the stroke had come out one pixel wide, smudged on both sides)
    if white[rows[0]:rows[-1] + 1, x - 2].any() and grey[rows[0]:rows[-1] + 1, x - 1].sum() >= len(rows) - 2:
        for y in rows:
            if grey[y, x - 1]: a[y, x - 1, :3] = ink
            if grey[y, x + 1] and not dark[y, x + 1]:
                s = next((a[y, k, :3] for k in (x + 2, x + 3, x + 4) if skin[y, k]), None)
                if s is not None: a[y, x + 1, :3] = s
        x -= 1
    right = x + 1                                                     # the near eye's second dark column
    # the far eye: the first column 5 to 11 pixels on with grey or dark in (nearly) every row of the eye
    body = [y for y in rows if dark[y, x] or dark[y, right]]
    for fx in range(right + 5, min(right + 12, a.shape[1] - 1)):
        hits = sum(1 for y in body if grey[y, fx] or dark[y, fx])
        if hits >= len(body) - 1:
            for y in body:
                if grey[y, fx]: a[y, fx, :3] = ink
            break
    return Image.fromarray(a, 'RGBA')


def _box(a):
    ys, xs = np.nonzero(a[..., 3])
    return xs.min(), ys.min()


def idle_like(idle, stand):
    """The idle frame with the standing frame's eyes: the face found where it best matches the standing one (skin and
    brows, a few pixels either way), then both eyes copied across as a block."""
    i, s = np.array(idle.convert('RGBA')), np.array(stand.convert('RGBA'))
    eye = _near_eye(s)
    if not eye: return idle
    x, top, run = eye
    x0, x1, y0, y1 = x - 3, min(x + 13, s.shape[1]), top - 2, top + run + 2     # both eyes, the glint and a pixel of skin round them
    patch = s[y0:y1, x0:x1].astype(int)
    best = None
    for dy in range(-12, 13):
        for dx in range(-12, 13):
            ys, xs = y0 + dy, x0 + dx
            if ys < 0 or xs < 0 or ys + patch.shape[0] > i.shape[0] or xs + patch.shape[1] > i.shape[1]: continue
            # compare the face round the eyes (a frame above and below them), not the eyes themselves
            ring = np.concatenate([s[y0 - 4:y0, x0:x1], s[y1:y1 + 4, x0:x1]]).astype(int)
            them = np.concatenate([i[ys - 4:ys, xs:xs + patch.shape[1]], i[ys + patch.shape[0]:ys + patch.shape[0] + 4, xs:xs + patch.shape[1]]]).astype(int)
            if ring.shape != them.shape: continue
            both = (ring[..., 3] > 0) & (them[..., 3] > 0)
            if both.sum() < ring[..., 3].astype(bool).sum() * 0.8: continue
            d = np.abs(ring[..., :3] - them[..., :3]).sum(axis=2)[both].mean()
            if best is None or d < best[0]: best = (d, dx, dy)
    if not best or best[0] > 40: return idle
    _, dx, dy = best
    out = i.copy()
    region = out[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
    if region.shape != patch.shape: return idle
    keep = (patch[..., 3] > 0) & (region[..., 3] > 0)                     # only over her face: the bunny and the air stay as they are
    region[keep] = patch[keep]
    # her face is a little wider here than standing: what is left of the old far eye beyond the new one becomes skin,
    # and the face's edge pixel in those rows takes the colour of the edge just above the eyes
    dark, _, grey, skin = _masks(out)
    far = x0 + dx + max(k for k in range(patch.shape[1]) if (patch[:, k, 3] > 0).any() and (patch[:, k, :3].astype(int).sum(axis=1) < 150).any())
    for y in range(y0 + dy + 1, y1 + dy - 1):
        xs = np.nonzero(out[y, :, 3])[0]
        if not len(xs): continue
        edge = xs.max()
        tint = next((out[y, k, :3].copy() for k in range(far - 3, far - 8, -1) if skin[y, k]), None)
        for k in range(far + 1, edge):
            if (dark[y, k] or grey[y, k]) and tint is not None: out[y, k, :3] = tint
        above = out[y0 + dy - 2, edge, :3]
        if (dark[y, edge] or grey[y, edge]) and edge > far and out[y0 + dy - 2, edge, 3]: out[y, edge, :3] = above
    return Image.fromarray(out, 'RGBA')


def fix_sheet(path, w, poses):
    """The built sheet, frame by frame (each frame a cell w wide)."""
    sheet = Image.open(path).convert('RGBA')
    n = sheet.width // w
    cells = [crisp_eyes(sheet.crop((k * w, 0, k * w + w, sheet.height))) for k in range(n)]
    stand = cells[poses['stand'][0]]
    for k in poses.get('idle', []): cells[k] = idle_like(cells[k], stand)
    out = Image.new('RGBA', sheet.size)
    for k, c in enumerate(cells): out.paste(c, (k * w, 0))
    out.save(path, optimize=True)


def fix_tiles(path, n):
    """A row of n equal tiles (the speech-box faces)."""
    sheet = Image.open(path).convert('RGBA')
    w = sheet.width // n
    out = Image.new('RGBA', sheet.size)
    for k in range(n): out.paste(crisp_eyes(sheet.crop((k * w, 0, k * w + w, sheet.height))), (k * w, 0))
    out.save(path, optimize=True)


if __name__ == '__main__':
    import json, re
    here = os.path.dirname(os.path.abspath(__file__))
    sprites = os.path.join(here, '..', 'game', 'assets', 'sprites')
    js = open(os.path.join(here, '..', 'game', 'assets', 'sprites.js')).read()
    kel = json.loads(re.search(r'"kel": (\{.*?\n  \})', js, re.S).group(1))
    fix_sheet(os.path.join(sprites, kel['file']), kel['w'], kel['poses'])
    fix_tiles(os.path.join(sprites, kel['faces']['file']), kel['faces']['n'])
    print('Kellyn: eyes made crisp in', kel['file'], 'and', kel['faces']['file'])
