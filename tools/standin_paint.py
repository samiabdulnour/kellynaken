"""Stand-in pictures for Malování and the Christmas finale, until the real art comes (game/assets/bg/, 192 x 288):

    maruska-flat   praděda Václav and prababi Maruška's living room in Ostrov: a long glossy wooden wall unit with glass
                   cabinets of blue-patterned porcelain, a clock and a small TV; embossed flower tiles on the ceiling; a
                   window with net curtains over the radiator and the blocks of flats outside; a teal velvet wingback
                   armchair; a small framed mountain landscape; a laminate floor with a red rug. The easel and the
                   canvas are drawn by the game, over the middle of the room.
    monika-flat    Babi Monika's flat on Christmas evening: a white-painted brick wall, a big gilded mirror, a lit
                   Christmas tree with presents by the window (snowing outside: the game draws the snow), a table with
                   Christmas biscuits, a warm wooden floor. The kids' painting hangs on the wall (drawn by the game).

    python3 tools/standin_paint.py   draw both and list them with the rest of the art
"""
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG = ROOT / 'game/assets/bg'
W, H = 192, 288
INK = (43, 31, 26)
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def save(img, name):
    img.save(BG / f'{name}.png')
    man = ROOT / 'game/assets/manifest.js'                                  # list it with the rest of the art
    text = man.read_text(); data = json.loads(text[text.index('{'):text.rindex('}') + 1])
    data['bg'] = sorted(set(data['bg']) | {name})
    man.write_text(text[:text.index('window.ASSETS')] + 'window.ASSETS = ' + json.dumps(data, indent=2) + ';\n')
    print('saved', f'game/assets/bg/{name}.png')


def hx(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) if isinstance(c, str) else c


def mix(a, b, e):
    a, b = hx(a), hx(b)
    return tuple(round(a[i] + (b[i] - a[i]) * e) for i in range(3))


def shade(c, k):
    c = hx(c)
    return tuple(max(0, min(255, round(v * k))) for v in c)


class Pic:
    def __init__(self):
        self.img = Image.new('RGB', (W, H), INK)
        self.px = self.img.load()
        self.d = ImageDraw.Draw(self.img)

    def put(self, x, y, c):
        if 0 <= x < W and 0 <= y < H:
            self.px[x, y] = hx(c)

    def get(self, x, y):
        return self.px[min(W - 1, max(0, x)), min(H - 1, max(0, y))]

    def rect(self, x, y, w, h, c):
        if w > 0 and h > 0:
            self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=hx(c))

    def poly(self, pts, c):
        self.d.polygon(pts, fill=hx(c))

    def ellipse(self, x0, y0, x1, y1, c):
        self.d.ellipse([x0, y0, x1, y1], fill=hx(c))

    def line(self, pts, c, w=1):
        self.d.line(pts, fill=hx(c), width=w)

    def vgrad(self, x, y, w, h, stops, steps=10):
        """A gradient from top to bottom over the colour stops, dithered into a few bands, like painted pixel art."""
        for j in range(h):
            u = j / max(1, h - 1)
            for k in range(len(stops) - 1):
                a, ca = stops[k]; b, cb = stops[k + 1]
                if a <= u <= b:
                    e = (u - a) / (b - a) if b > a else 0
                    break
            for i in range(w):
                q = (math.floor(e * steps + BAYER[(y + j) % 4][(x + i) % 4] / 16) / steps)
                self.put(x + i, y + j, mix(ca, cb, min(1, q)))

    def tint(self, x, y, w, h, c, a):
        for j in range(y, y + h):
            for i in range(x, x + w):
                if 0 <= i < W and 0 <= j < H:
                    self.px[i, j] = mix(self.px[i, j], c, a)

    def light(self, cx, cy, r, c, a, flat=1.0):
        """A soft pool of warm light (or shadow, with a dark colour), dithered."""
        for j in range(max(0, int(cy - r * flat)), min(H, int(cy + r * flat) + 1)):
            for i in range(max(0, int(cx - r)), min(W, int(cx + r) + 1)):
                d = math.hypot(i - cx, (j - cy) / flat) / r
                if d < 1:
                    e = (1 - d) ** 1.5 * a
                    q = math.floor(e * 6 + BAYER[j % 4][i % 4] / 16) / 6
                    if q > 0:
                        self.px[i, j] = mix(self.px[i, j], c, min(1, q))


# ---------------------------------------------------------------- praděda Václav and prababi Maruška's living room
def maruska():
    p, R = Pic(), random.Random(7)
    V = (96, 150)                                                            # where the room's lines meet
    WALL, FLOOR = 34, 198                                                    # the ceiling's edge, the floor's
    # the ceiling: embossed polystyrene tiles, each with a flower
    p.rect(0, 0, W, WALL, '#EAE2CF')
    rows = [0, 13, 23, 30, WALL]
    def cx(x0, y):                                                           # a line on the ceiling going away to V
        return V[0] + (x0 - V[0]) * (V[1] - y) / V[1]
    for r in range(len(rows) - 1):
        y0, y1 = rows[r], rows[r + 1]
        for k in range(-8, 9):
            xa, xb = k * 22 + V[0] - 11, (k + 1) * 22 + V[0] - 11
            for y in range(y0, y1):
                l, rr = cx(xa, y), cx(xb, y)
                for x in range(max(0, int(l)), min(W, int(rr) + 1)):
                    edge = y == y0 or x == int(l)
                    low = y == y1 - 1 or x == int(rr)
                    p.put(x, y, '#F7F2E6' if edge else '#D2C8B2' if low else '#EAE2CF')
            fx, fy = (cx(xa, (y0 + y1) / 2) + cx(xb, (y0 + y1) / 2)) / 2, (y0 + y1) / 2   # the flower in the middle
            s = max(1, round((y1 - y0) / 5))
            for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)):
                p.rect(round(fx + dx * s * 1.5) - s // 2, round(fy + dy * s) - s // 2, s, s, '#F8F4EA')
                p.put(round(fx + dx * s * 1.5) + 1, round(fy + dy * s) + 1, '#CFC4AC')
            p.put(round(fx), round(fy), '#D8B86A')
    p.rect(0, WALL - 1, W, 3, '#F7F2E6'); p.rect(0, WALL + 2, W, 1, '#CFC3A8')   # the cornice
    # the wall: pale warm wallpaper with a small pattern
    p.vgrad(0, WALL + 3, W, FLOOR - WALL - 3, [(0, '#E9DEC5'), (1, '#DED0B2')], 8)
    for y in range(WALL + 7, FLOOR - 4, 10):
        for x in range((y // 10) % 2 * 6 + 3, W, 12):
            p.put(x, y, '#D3C29F'); p.put(x - 1, y + 1, '#D3C29F'); p.put(x + 1, y + 1, '#D3C29F'); p.put(x, y + 2, '#D3C29F')
    # the floor: laminate planks going away from us, and the skirting board
    for y in range(FLOOR, H):
        for x in range(W):
            u = (y - FLOOR) / (H - FLOOR)
            p.put(x, y, mix('#C99D66', '#B98A55', u))
    for k in range(-10, 11):                                                 # the planks' long edges, to V
        x0 = V[0] + k * 26
        p.line([(V[0] + (x0 - V[0]) * (FLOOR - V[1]) / (H - V[1]), FLOOR), (x0, H)], '#A9794A')
    for r, y in enumerate([206, 216, 229, 245, 265]):                        # and their ends, staggered
        for k in range(-10, 11):
            x0 = V[0] + (k + (0.5 if r % 2 else 0)) * 26
            xa = V[0] + (x0 - V[0]) * (y - V[1]) / (H - V[1])
            xb = V[0] + (x0 + 26 - V[0]) * (y - V[1]) / (H - V[1])
            if R.random() < 0.6:
                p.line([(round(xa), y), (round(xa + (xb - xa) * 0.5), y)], '#AE7F4E')
    p.rect(0, FLOOR - 5, W, 5, '#B98A55'); p.rect(0, FLOOR - 5, W, 1, '#D7AE78'); p.rect(0, FLOOR - 1, W, 1, '#8F663C')
    # the red rug in front, with its border
    rug = [(18, 226), (174, 226), (186, 284), (6, 284)]
    p.poly(rug, '#8E2A2E')
    p.poly([(23, 229), (169, 229), (179, 281), (13, 281)], '#C9A04A')
    p.poly([(26, 231), (166, 231), (175, 279), (17, 279)], '#2D3A66')
    p.poly([(30, 234), (162, 234), (170, 276), (22, 276)], '#9A2F33')
    for i in range(30, 166, 8):                                              # little patterns on the border
        p.put(i, 230, '#F0D9A0')
    p.poly([(96, 240), (122, 255), (96, 270), (70, 255)], '#C9A04A')          # the middle medallion
    p.poly([(96, 244), (115, 255), (96, 266), (77, 255)], '#2D3A66')
    p.poly([(96, 249), (106, 255), (96, 261), (86, 255)], '#E3C27A')
    for x in range(10, 184, 4):                                              # the fringe
        p.put(x, 285, '#E8DCC0')
    # the long glossy wall unit on the left: orange-brown veneer, glass cabinets of porcelain
    UX, UW, UT = 0, 100, 58
    p.rect(UX, UT, UW, FLOOR - UT - 2, '#A65A2A')
    for x in range(UX, UX + UW):                                             # the veneer's grain and gloss
        g = math.sin(x * 0.9) * 0.04 + math.sin(x * 0.23) * 0.05
        for y in range(UT, FLOOR - 2):
            c = p.get(x, y)
            p.put(x, y, shade(c, 1 + g + (0.12 if (x - y // 3) % 23 < 2 else 0)))
    p.rect(UX, UT - 4, UW + 2, 5, '#8A4A22'); p.rect(UX, UT - 4, UW + 2, 1, '#C77B44')   # its top
    cols = [(2, 32), (35, 30), (68, 30)]
    def glass(x, y, w, h, fill):
        p.rect(x - 1, y - 1, w + 2, h + 2, '#6A3416')
        p.rect(x, y, w, h, '#4C5A68')
        fill(x, y, w, h)
        p.tint(x, y, w, h, '#BFD6E6', 0.18)
        for k in range(-h, w, 9):                                            # reflections on the glass
            for t in range(3):
                for j in range(h):
                    i = k + t + j // 2
                    if 0 <= i < w:
                        p.put(x + i, y + j, mix(p.get(x + i, y + j), '#FFFFFF', 0.22 if t == 1 else 0.1))
        p.rect(x + w // 2, y, 1, h, '#6A3416')                               # two doors
    def plate(x, y, r):
        p.ellipse(x - r, y - r, x + r, y + r, '#F4F4F2')
        p.ellipse(x - r + 1, y - r + 1, x + r - 1, y + r - 1, '#2F5DA8')
        p.ellipse(x - r + 2, y - r + 2, x + r - 2, y + r - 2, '#F7F7F5')
        for a in range(0, 360, 60):
            p.put(round(x + math.cos(math.radians(a)) * (r - 2.5)), round(y + math.sin(math.radians(a)) * (r - 2.5)), '#2F5DA8')
        p.put(x, y, '#2F5DA8')
    def cup(x, y):
        p.rect(x, y - 4, 5, 4, '#F4F4F2'); p.rect(x, y - 3, 5, 1, '#2F5DA8'); p.put(x + 5, y - 3, '#F4F4F2'); p.put(x + 2, y - 1, '#2F5DA8')
    def china(x, y, w, h):                                                   # shelves of blue-patterned porcelain
        for s, sy in enumerate(range(y + h // 3, y + h + 1, h // 3)):
            p.rect(x, sy - 1, w, 1, '#8C5A30')
            if s % 2 == 0:
                for k in range(3):
                    plate(x + 5 + k * 10, sy - 7, 5)
            else:
                for k in range(4):
                    cup(x + 2 + k * 7, sy - 1)
    def figures(x, y, w, h):                                                 # little figurines, a vase, a plate
        for s, sy in enumerate(range(y + h // 3, y + h + 1, h // 3)):
            p.rect(x, sy - 1, w, 1, '#8C5A30')
            if s == 0:
                plate(x + 8, sy - 7, 6); p.rect(x + 18, sy - 9, 4, 8, '#F4F4F2'); p.rect(x + 19, sy - 11, 2, 2, '#F4F4F2'); p.rect(x + 18, sy - 7, 4, 1, '#2F5DA8')
            elif s == 1:
                for k, c in enumerate(['#E8C9A8', '#F4F4F2', '#D9A441']):
                    p.rect(x + 4 + k * 9, sy - 8, 4, 7, c); p.rect(x + 5 + k * 9, sy - 10, 2, 2, c)
            else:
                p.ellipse(x + 6, sy - 9, x + 14, sy - 1, '#F4F4F2'); p.rect(x + 9, sy - 11, 3, 3, '#F4F4F2'); p.rect(x + 7, sy - 6, 7, 1, '#2F5DA8')
                cup(x + 19, sy - 1)
    glass(cols[0][0] + 1, UT + 4, cols[0][1] - 2, 60, china)
    glass(cols[2][0] + 1, UT + 4, cols[2][1] - 2, 60, figures)
    # the middle: an open shelf with a clock, a niche with a small TV
    mx, mw = cols[1]
    p.rect(mx, UT + 4, mw, 26, '#5E3014'); p.rect(mx, UT + 29, mw, 1, '#C77B44')
    p.ellipse(mx + 9, UT + 8, mx + 21, UT + 20, '#D9A441'); p.ellipse(mx + 10, UT + 9, mx + 20, UT + 19, '#F7F1E1')
    p.line([(mx + 15, UT + 14), (mx + 15, UT + 10)], INK); p.line([(mx + 15, UT + 14), (mx + 18, UT + 14)], INK)
    p.rect(mx + 11, UT + 21, 8, 3, '#8A4A22')
    p.rect(mx, UT + 32, mw, 30, '#5E3014')
    p.rect(mx + 3, UT + 37, mw - 6, 23, '#8E8E92'); p.rect(mx + 4, UT + 38, mw - 15, 21, '#30363E')   # the TV
    p.tint(mx + 5, UT + 39, 8, 6, '#9FB4C8', 0.35)
    for k in range(3):
        p.rect(mx + mw - 9, UT + 41 + k * 5, 4, 2, '#C9C9CC')
    p.line([(mx + 9, UT + 37), (mx + 5, UT + 31)], '#BDBDC2'); p.line([(mx + 18, UT + 37), (mx + 22, UT + 31)], '#BDBDC2')
    # below: drawers and doors with little brass knobs
    for (x, w) in cols:
        top = UT + 66
        for k, (y, h) in enumerate([(top, 12), (top + 14, 12), (top + 28, FLOOR - 3 - top - 28)]):
            p.rect(x, y, w, h, '#B4652F'); p.rect(x, y, w, 1, '#D0874C'); p.rect(x, y + h - 1, w, 1, '#7A3F1A')
            if k < 2:
                p.rect(x + w // 2 - 2, y + 5, 4, 2, '#E3C27A')
            else:
                p.rect(x + w // 2 - 1, y + 2, 1, h - 4, '#7A3F1A'); p.rect(x + w // 2 - 4, y + h // 2, 2, 2, '#E3C27A'); p.rect(x + w // 2 + 2, y + h // 2, 2, 2, '#E3C27A')
    p.rect(UX, FLOOR - 3, UW, 3, '#5E3014')
    # a small framed mountain landscape on the wall
    fx, fy, fw, fh = 108, 62, 30, 22
    p.rect(fx - 3, fy - 3, fw + 6, fh + 6, '#7A4A22'); p.rect(fx - 2, fy - 2, fw + 4, fh + 4, '#D9A441'); p.rect(fx - 1, fy - 1, fw + 2, fh + 2, '#6A4020')
    p.vgrad(fx, fy, fw, fh, [(0, '#5E7BB8'), (0.6, '#C9D6EA'), (1, '#E9EEF6')], 6)
    p.poly([(fx, fy + 15), (fx + 9, fy + 5), (fx + 17, fy + 13), (fx + 23, fy + 7), (fx + fw - 1, fy + 14), (fx + fw - 1, fy + fh - 1), (fx, fy + fh - 1)], '#6C7AA8')
    p.poly([(fx + 7, fy + 7), (fx + 9, fy + 5), (fx + 11, fy + 7), (fx + 9, fy + 8)], '#F6F8FB'); p.poly([(fx + 21, fy + 9), (fx + 23, fy + 7), (fx + 25, fy + 9)], '#F6F8FB')
    p.rect(fx, fy + 17, fw, fh - 17, '#EEF2F7')
    for tx in (fx + 4, fx + 25):
        p.poly([(tx, fy + 13), (tx + 2, fy + 18), (tx - 2, fy + 18)], '#2E4A3A')
    p.put(fx + fw // 2, fy - 6, '#8A8078')                                   # the nail and the string
    p.line([(fx + 2, fy - 3), (fx + fw // 2, fy - 6), (fx + fw - 3, fy - 3)], '#8A8078')
    # the window: panel blocks outside, net curtains with a lace hem, the radiator under it
    wx, wy, ww, wh = 146, 46, 42, 100
    p.vgrad(wx, wy, ww, wh, [(0, '#BCD3E8'), (1, '#E6EEF5')], 8)
    for (bx, by, bw, bh) in [(wx - 4, wy + 36, 26, 70), (wx + 22, wy + 22, 30, 84)]:   # blocks of flats
        p.rect(bx, by, bw, bh, '#B7BCC4'); p.rect(bx, by, bw, 2, '#F4F6F8')
        for j in range(by + 5, by + bh, 7):
            for i in range(bx + 2, bx + bw - 2, 5):
                p.rect(i, j, 3, 4, '#7D8794')
    p.rect(wx, wy + wh - 14, ww, 14, '#EEF2F6')                              # snow down there
    p.rect(wx - 3, wy - 3, ww + 6, 3, '#F4F1EA'); p.rect(wx - 3, wy + wh, ww + 6, 4, '#F4F1EA'); p.rect(wx - 3, wy, 3, wh, '#F4F1EA'); p.rect(wx + ww, wy, 3, wh, '#F4F1EA')
    p.rect(wx + ww // 2 - 1, wy, 2, wh, '#F4F1EA'); p.rect(wx, wy + 26, ww, 2, '#F4F1EA')
    for x in range(wx - 4, wx + ww + 5):                                     # the net curtain, with its folds
        fold = 0.5 + 0.18 * math.sin(x * 0.9)
        for y in range(wy - 2, wy + wh - 4):
            p.put(x, y, mix(p.get(x, y), '#FBFAF6', fold))
        for y in range(wy + wh - 10, wy + wh - 1):                           # the lace hem: little arches and holes
            arch = (y - (wy + wh - 10)) > 6 - abs(((x - wx) % 6) - 3)
            hole = (x + y) % 3 == 0 and y < wy + wh - 4
            if not arch:
                p.put(x, y, mix(p.get(x, y), '#FFFFFF', 0.25 if hole else 0.85))
    p.rect(wx - 6, wy - 6, ww + 12, 2, '#C9B48A')                            # the curtain rod
    p.rect(wx - 3, wy + wh + 4, ww + 6, 2, '#D8CFBE')                        # the sill
    rx, ry, rw, rh = wx, wy + wh + 9, ww, 24                                 # the radiator
    p.rect(rx, ry, rw, rh, '#E9E5DC')
    for i in range(rx + 1, rx + rw, 3):
        p.rect(i, ry + 1, 1, rh - 2, '#C9C2B4')
    p.rect(rx, ry + rh, rw, 1, '#A8A090')
    # the teal velvet wingback armchair
    ax, ay = 128, 150
    TEAL, TL, TS, TD = '#2C8A87', '#52B2AB', '#1E6765', '#164C4B'
    p.rect(ax + 10, ay + 6, 38, 40, TS)                                      # the back
    p.vgrad(ax + 12, ay + 6, 34, 38, [(0, TL), (0.4, TEAL), (1, TS)], 6)
    p.poly([(ax + 2, ay + 10), (ax + 12, ay + 4), (ax + 14, ay + 30), (ax + 4, ay + 34)], TEAL)   # the wings
    p.poly([(ax + 56, ay + 10), (ax + 46, ay + 4), (ax + 44, ay + 30), (ax + 54, ay + 34)], TS)
    p.rect(ax + 2, ay + 30, 13, 30, TEAL); p.rect(ax + 2, ay + 30, 13, 3, TL)  # the arms
    p.rect(ax + 43, ay + 30, 13, 30, TS); p.rect(ax + 43, ay + 30, 13, 3, TEAL)
    p.rect(ax + 14, ay + 42, 30, 9, TL); p.rect(ax + 14, ay + 49, 30, 2, TEAL)   # the seat cushion
    p.rect(ax + 4, ay + 51, 50, 17, TEAL); p.vgrad(ax + 4, ay + 52, 50, 16, [(0, TEAL), (1, TD)], 5)
    for i in range(ax + 6, ax + 54, 4):                                      # the velvet's sheen
        p.put(i, ay + 56, TL)
    for (fxx, fyy) in [(ax + 6, ay + 68), (ax + 50, ay + 68)]:               # the wooden feet
        p.rect(fxx, fyy, 3, 5, '#6A4020')
    p.light(ax + 30, ay + 75, 30, '#7A5A3A', 0.35, 0.18)                     # its shadow on the floor
    # light from the window, and the corners a little darker
    p.light(160, 210, 60, '#FFF6DE', 0.25, 0.4)
    p.light(0, 140, 70, '#4A3426', 0.18, 1.6)
    return p.img


# ---------------------------------------------------------------- Babi Monika's flat on Christmas evening
def monika():
    p, R = Pic(), random.Random(11)
    V = (96, 140)
    FLOOR = 186
    # the white-painted brick wall, warm in the lamplight
    for y in range(0, FLOOR):
        row = y // 6
        for x in range(W):
            mortar = y % 6 == 5 or (x + (row % 2) * 7) % 14 == 13
            k = R.random()
            p.put(x, y, '#D9D1C3' if mortar else '#F4F0E8' if k < 0.7 else '#ECE6DA' if k < 0.9 else '#F8F6F1')
    p.light(70, 70, 120, '#FFE2A8', 0.3, 0.9)                                # warm lamplight
    p.light(0, 0, 70, '#6E5A4A', 0.1, 1.0)
    # the floor: warm wooden planks, and the white skirting
    for y in range(FLOOR, H):
        for x in range(W):
            p.put(x, y, mix('#A86C3C', '#9A5F33', (y - FLOOR) / (H - FLOOR)))
    for k in range(-12, 13):
        x0 = V[0] + k * 22
        p.line([(V[0] + (x0 - V[0]) * (FLOOR - V[1]) / (H - V[1]), FLOOR), (x0, H)], '#7E4A26')
    for r, y in enumerate([194, 205, 219, 237, 260]):
        for k in range(-12, 13):
            x0 = V[0] + (k + (0.5 if r % 2 else 0)) * 22
            xa = V[0] + (x0 - V[0]) * (y - V[1]) / (H - V[1]); xb = V[0] + (x0 + 22 - V[0]) * (y - V[1]) / (H - V[1])
            if R.random() < 0.6:
                p.line([(round(xa), y), (round(xa + (xb - xa) * 0.55), y)], '#865028')
    for y in range(FLOOR, H):                                                # warm sheen on the boards
        for x in range(W):
            if (x * 3 + y * 7) % 41 == 0:
                p.put(x, y, '#C08550')
    p.rect(0, FLOOR - 4, W, 4, '#F6F2EA'); p.rect(0, FLOOR - 1, W, 1, '#BDB2A0')
    # the big gilded mirror
    mx, my, mw, mh = 12, 40, 50, 92
    G, GL, GS = '#C99A3A', '#F2D27A', '#7E5A1E'
    p.rect(mx - 6, my - 6, mw + 12, mh + 12, GS); p.rect(mx - 5, my - 5, mw + 10, mh + 10, G)
    for i in range(mx - 5, mx + mw + 5, 3):                                  # a beaded edge
        p.put(i, my - 5, GL); p.put(i, my + mh + 4, GL)
    for j in range(my - 5, my + mh + 5, 3):
        p.put(mx - 5, j, GL); p.put(mx + mw + 4, j, GL)
    p.rect(mx - 2, my - 2, mw + 4, mh + 4, GS); p.rect(mx - 1, my - 1, mw + 2, mh + 2, GL)
    p.ellipse(mx + mw // 2 - 14, my - 16, mx + mw // 2 + 14, my - 2, G)       # the crest on top, with curls
    p.ellipse(mx + mw // 2 - 10, my - 13, mx + mw // 2 + 10, my - 4, GL)
    p.ellipse(mx + mw // 2 - 5, my - 11, mx + mw // 2 + 5, my - 5, G)
    for s in (-1, 1):
        cxx = mx + mw // 2 + s * 18
        p.ellipse(cxx - 4, my - 10, cxx + 4, my - 3, G); p.ellipse(cxx - 2, my - 8, cxx + 2, my - 5, GS)
        p.ellipse(mx + (0 if s < 0 else mw) - 5, my + mh - 6, mx + (0 if s < 0 else mw) + 5, my + mh + 6, G)
    p.ellipse(mx + mw // 2 - 8, my + mh + 2, mx + mw // 2 + 8, my + mh + 10, G); p.ellipse(mx + mw // 2 - 4, my + mh + 4, mx + mw // 2 + 4, my + mh + 8, GL)
    p.vgrad(mx, my, mw, mh, [(0, '#7C6C66'), (0.55, '#9A8C82'), (1, '#6A5A52')], 8)   # the glass: the warm room in it
    p.rect(mx, my + 62, mw, mh - 62, '#7A5638')
    for k, c in enumerate(['#FFD43A', '#FF5A6E', '#7FD3FF', '#FFF8E7']):      # the tree's lights, far in the mirror
        p.put(mx + 6 + k * 3, my + 40 + (k % 2) * 4, c)
    for t in range(4):
        for j in range(mh):
            i = 30 - j // 2 + t
            if 0 <= i < mw:
                p.put(mx + i, my + j, mix(p.get(mx + i, my + j), '#FFFFFF', 0.25 if t in (1, 2) else 0.1))
    # the picture lamp where the painting hangs (the game hangs it there), and its glow on the wall
    p.light(114, 72, 44, '#FFE9B8', 0.35, 1.1)
    p.rect(104, 36, 20, 3, '#B08A3A'); p.rect(106, 39, 16, 1, '#7E5A1E'); p.rect(113, 32, 2, 4, '#B08A3A')
    # the window, dark blue: the snowy roofs across the street, a lit window or two (the game lets it snow there)
    wx, wy, ww, wh = 152, 28, 36, 84
    p.vgrad(wx, wy, ww, wh, [(0, '#1C2650'), (1, '#3A4A84')], 8)
    p.rect(wx, wy + 52, ww, 32, '#2A2F48')
    p.poly([(wx, wy + 52), (wx + 14, wy + 42), (wx + 28, wy + 52)], '#EEF2F8'); p.poly([(wx + 20, wy + 54), (wx + 34, wy + 44), (wx + ww, wy + 50), (wx + ww, wy + 56)], '#E2E8F2')
    for (lx, ly) in [(wx + 5, wy + 60), (wx + 17, wy + 60), (wx + 26, wy + 68), (wx + 8, wy + 72)]:
        p.rect(lx, ly, 4, 5, '#FFD27A')
    p.put(wx + 28, wy + 12, '#FFF8E7'); p.put(wx + 7, wy + 20, '#FFF8E7')
    p.rect(wx - 3, wy - 3, ww + 6, 3, '#F6F2EA'); p.rect(wx - 3, wy + wh, ww + 6, 4, '#F6F2EA'); p.rect(wx - 3, wy, 3, wh, '#F6F2EA'); p.rect(wx + ww, wy, 3, wh, '#F6F2EA')
    p.rect(wx + ww // 2 - 1, wy, 2, wh, '#F6F2EA'); p.rect(wx, wy + 30, ww, 2, '#F6F2EA')
    for s, x0 in ((1, wx - 8), (-1, wx + ww + 1)):                           # red curtains at its sides
        for j in range(wy - 6, wy + wh + 14):
            wdt = 7 + (2 if j > wy + wh - 10 else 0)
            for i in range(wdt):
                x = x0 + i
                c = '#8E2430' if (i + j // 9) % 4 else '#B23A44'
                p.put(x, j, c if i not in (0, wdt - 1) else '#5E1820')
    p.rect(wx - 10, wy - 8, ww + 20, 2, '#C9A04A')
    # a small table with Christmas biscuits on the left
    tx, ty, tw = 2, 168, 54
    p.ellipse(tx, ty, tx + tw, ty + 12, '#7A4826'); p.ellipse(tx, ty - 2, tx + tw, ty + 10, '#A2683A')
    p.ellipse(tx + 8, ty, tx + tw - 8, ty + 8, '#F6F0E2')                     # a lace runner
    for (lx, ly) in [(tx + 6, ty + 8), (tx + tw - 8, ty + 8)]:
        p.rect(lx, ly, 3, FLOOR + 22 - ly, '#6A3E20')
    def biscuits(cx, cy):
        p.ellipse(cx - 9, cy - 3, cx + 9, cy + 3, '#E8E4DC'); p.ellipse(cx - 8, cy - 3, cx + 8, cy + 2, '#FBFAF6')
        for k in range(6):
            bx, by = cx - 6 + (k % 3) * 5, cy - 3 + (k // 3) * 2
            if k % 2:
                p.rect(bx, by, 4, 2, '#F2D9A0'); p.put(bx, by + 1, '#E0BC78')   # vanilla crescents
            else:
                p.rect(bx, by, 3, 3, '#D9A85E'); p.put(bx + 1, by + 1, '#C8303A')   # a biscuit with jam
    biscuits(tx + 18, ty + 2); biscuits(tx + 38, ty + 4)
    p.rect(tx + 27, ty - 9, 3, 8, '#F4EFE2'); p.rect(tx + 28, ty - 12, 1, 3, '#FFD43A'); p.put(tx + 28, ty - 13, '#FFF8E7')   # a candle
    p.light(tx + 28, ty - 10, 10, '#FFE29A', 0.4)
    # the Christmas tree by the window, lit, with presents under it
    cx, top, bottom = 168, 88, 200
    tiers = [(top, top + 30, 9), (top + 18, top + 58, 16), (top + 42, top + 88, 23), (top + 70, bottom - 6, 28)]
    for (y0, y1, hw) in tiers:
        for y in range(y0, y1):
            u = (y - y0) / (y1 - y0)
            half = round(2 + (hw - 2) * u)
            for x in range(cx - half, cx + half + 1):
                c = '#245A34' if x < cx - half * 0.35 else '#327A44' if x < cx + half * 0.4 else '#3F8E50'
                if y == y1 - 1 or (x - cx + y) % 7 == 0:
                    c = '#1C4A2A'
                p.put(x, y, c)
    for k in range(5):                                                       # a golden garland across it
        y0 = top + 26 + k * 20
        for x in range(cx - 8 - k * 5, cx + 9 + k * 5):
            y = round(y0 + ((x - cx) / (10 + k * 5)) ** 2 * 4)
            if p.get(x, y)[1] > 60:
                p.put(x, y, '#E8C04A')
    for (bx, by, c) in [(cx - 6, top + 34, '#CC2233'), (cx + 7, top + 46, '#3D7BD9'), (cx - 12, top + 64, '#E8C04A'), (cx + 13, top + 74, '#CC2233'),
                        (cx - 2, top + 82, '#3D7BD9'), (cx - 18, top + 96, '#CC2233'), (cx + 18, top + 100, '#E8C04A'), (cx + 4, top + 22, '#E8C04A')]:
        p.rect(bx - 1, by - 1, 3, 3, c); p.put(bx - 1, by - 1, '#FFFFFF')
    for k in range(40):                                                      # little lights, dim (the game makes them twinkle)
        y = R.randint(top + 8, bottom - 10)
        hw = max(3, (y - top) * 0.26)
        x = round(cx + R.uniform(-hw, hw))
        if p.get(x, y)[1] > 60:
            p.put(x, y, '#FFE9A0')
    p.poly([(cx, top - 7), (cx + 2, top - 2), (cx + 7, top - 2), (cx + 3, top + 1), (cx + 5, top + 6), (cx, top + 3), (cx - 5, top + 6), (cx - 3, top + 1), (cx - 7, top - 2), (cx - 2, top - 2)], '#FFD43A')
    p.rect(cx - 4, bottom - 6, 8, 10, '#8E2430'); p.rect(cx - 4, bottom - 6, 8, 2, '#B23A44')   # its pot
    for (gx, gy, gw, gh, c) in [(cx - 26, bottom - 2, 16, 12, '#CC2233'), (cx + 8, bottom, 18, 10, '#3D7BD9'), (cx - 9, bottom + 4, 12, 9, '#1FA463')]:
        p.rect(gx, gy, gw, gh, c); p.rect(gx + gw // 2 - 1, gy, 2, gh, '#FFD43A'); p.rect(gx, gy + gh // 2 - 1, gw, 2, '#FFD43A')
        p.rect(gx + gw // 2 - 3, gy - 2, 2, 2, '#FFD43A'); p.rect(gx + gw // 2 + 1, gy - 2, 2, 2, '#FFD43A')
    p.light(cx, top + 60, 50, '#FFE29A', 0.18, 1.2)                          # the tree's warm glow
    p.light(96, 220, 90, '#4A2A18', 0.12, 0.35)
    return p.img


if __name__ == '__main__':
    save(maruska(), 'maruska-flat')
    save(monika(), 'monika-flat')
