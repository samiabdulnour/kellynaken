"""Stand-in backgrounds for three Ostrov levels until ChatGPT's pictures arrive (art/CHATGPT-OSTROV.md):

    jachymov-hotel   S20  the blue hotel in Jáchymov and its empty raised terrace (Pergola)
    ostrov-sklep     S24  Babi Monika's cellar, two levels like the Sydney flat (Sklep)
    klinovec-slope   S23  the ski slope below Klínovec's tower, 432 wide, scrolls (Klínovec)

A picture listed in art/scenes.json is real art (tools/pixelate.py made it) and is never overwritten.

    python3 tools/standin_ostrov.py
"""
import json
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from maps import save, ROOT                                                     # noqa: E402  (writes the png and lists it in the manifest)


def rgb(c): return ImageColor.getrgb(c)


def real(name):
    return any(s['id'] == name for s in json.loads((ROOT / 'art/scenes.json').read_text()))


class Pic:
    def __init__(self, w=192, h=288, fill='#000000'):
        self.img = Image.new('RGB', (w, h), rgb(fill)); self.d = ImageDraw.Draw(self.img); self.w, self.h = w, h

    def r(self, x, y, w, h, c):
        if w > 0 and h > 0: self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(c))

    def p(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h: self.img.putpixel((x, y), rgb(c))

    def tri(self, pts, c): self.d.polygon(pts, fill=rgb(c))


def sky(P, top, bottom, y2):
    a, b = rgb(top), rgb(bottom)
    for y in range(y2):
        t = y / max(1, y2 - 1); P.r(0, y, P.w, 1, '#%02X%02X%02X' % tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)))


def spruce(P, x, y, s, dark='#2F6B4A', light='#3E7F57', snow='#F4F8FC'):
    for k in range(3):                                                           # three tiers, the top one smallest
        w = s - k * (s // 3); ty = y - k * (s // 2)
        P.tri([(x - w // 2, ty), (x + w // 2, ty), (x, ty - s // 2 - 2)], dark if k % 2 else light)
        P.r(x - 1, ty - s // 2 - 2, 3, 1, snow); P.r(x - w // 2 + 1, ty - 1, w // 3, 1, snow)
    P.r(x - 1, y, 2, 3, '#6B4A35')


def hotel():
    """Pergola: the terrace floor at y 206, the steps x 176-192 from 206 down to 236, the pavement at 236, the
    kitchen window's sill at (62, 104) where something can be hidden, plain snow bottom left for the pile."""
    P = Pic()
    sky(P, '#CFE6F5', '#E8F1F8', 120); P.r(0, 120, 192, 168, '#E8F1F8')
    rnd = random.Random(20)
    for _ in range(40): P.p(rnd.randrange(192), rnd.randrange(130), '#FFFFFF')
    P.d.ellipse([-40, 60, 260, 230], fill=rgb('#DCE8F2'))                        # the snowy hill behind
    for i, x in enumerate(range(-4, 200, 11)):
        spruce(P, x + rnd.randrange(-2, 3), 100 + (i * 7) % 18 + abs(x - 96) // 8, 12 + (i % 3) * 2)
    for i, x in enumerate(range(2, 200, 9)):
        spruce(P, x, 136 + (i * 5) % 12, 14 + (i % 2) * 3, '#2A5E42', '#36714E')
    # the hotel, x 0-122
    P.r(0, 56, 122, 150, '#A9CDE8'); P.r(118, 56, 4, 150, '#8DB8DA')
    P.tri([(-6, 56), (126, 56), (116, 44), (4, 44)], '#4A4F5A'); P.r(-6, 55, 132, 2, '#3A3E47')
    P.r(0, 43, 122, 2, '#F4F8FC')                                                # snow on the roof
    P.r(6, 58, 110, 26, '#F4F7FA')                                               # the glassed-in balcony
    for x in range(8, 114, 9): P.r(x, 60, 7, 20, '#BFE3F2'); P.r(x, 60, 7, 2, '#DDF1FA')
    P.r(4, 84, 114, 3, '#F4F7FA')
    for wy in (96, 134):
        for wx in (12, 36, 60, 84):
            P.r(wx - 2, wy - 2, 16, 20, '#F4F7FA'); P.tri([(wx - 3, wy - 3), (wx + 15, wy - 3), (wx + 6, wy - 8)], '#F4F7FA')
            P.r(wx, wy, 12, 16, '#6E8FAE'); P.r(wx + 5, wy, 2, 16, '#F4F7FA'); P.r(wx, wy + 7, 12, 1, '#F4F7FA'); P.r(wx + 1, wy + 1, 3, 3, '#9FBCD6')
    P.r(54, 108, 16, 2, '#FFFFFF'); P.r(54, 110, 16, 1, '#B8C0CC')               # the kitchen window's wide sill
    P.r(62, 164, 56, 6, '#F1E3BF')                                               # the awning
    for x in range(62, 118, 6): P.r(x, 169, 3, 2, '#D9C79A')
    P.tri([(14, 166), (58, 166), (36, 154)], '#F4F7FA'); P.r(18, 166, 36, 10, '#F4F7FA'); P.r(14, 152, 44, 2, '#F4F8FC')
    P.r(28, 176, 16, 30, '#6B4A35'); P.r(30, 178, 12, 26, '#7E5A42'); P.r(39, 192, 2, 2, '#D9A441')
    for wx in (66, 90):
        P.r(wx, 176, 22, 18, '#F4F7FA'); P.r(wx + 2, 178, 18, 14, '#FFD98A'); P.r(wx + 10, 178, 2, 14, '#F4F7FA')
    P.r(0, 198, 122, 8, '#7E8C9A')                                               # plinth
    # the terrace, x 84-192
    P.r(84, 200, 108, 7, '#D8D2C6'); P.r(84, 206, 92, 1, '#9E978A')
    P.r(84, 207, 92, 29, '#C9C3B8')
    for y in range(209, 236, 6):
        for x in range(84 + (y // 6 % 2) * 6, 176, 12): P.r(x, y, 11, 5, '#D2CCC1'); P.r(x, y + 5, 12, 1, '#ABA597')
    P.r(86, 190, 90, 2, '#F4F7FA'); P.r(86, 189, 90, 1, '#FFFFFF')               # the railing
    for x in range(86, 176, 4):
        P.r(x, 192, 1, 8, '#F4F7FA'); P.p(x + 1, 192, '#B8C0CC')
        if x % 12 == 2: P.r(x, 195, 3, 1, '#F4F7FA'); P.p(x + 1, 196, '#F4F7FA')
    for k in range(5):                                                           # the steps
        y = 206 + k * 6; P.r(176 + k * 0, y, 16, 6, '#C9C3B8'); P.r(176, y, 16, 1, '#F4F8FC'); P.r(176, y + 5, 16, 1, '#ABA597')
    P.r(176, 206, 1, 30, '#ABA597')
    # pavement and snow
    P.r(0, 236, 192, 10, '#C7CDD3'); P.r(0, 236, 192, 1, '#B3BAC2')
    P.r(0, 246, 192, 42, '#F4F8FC')
    for x in range(100, 192, 23): P.d.ellipse([x, 250 + x % 7, x + 18, 256 + x % 7], fill=rgb('#DCE8F2'))
    return P.img


def sklep():
    """Sklep, laid out like the Sydney flat: the upper corridor (floor y 98-136), the slab (137-148), the lower
    compartments (brick floor 229-282); the light switch at (144, 85); Babi's slatted door x 160-186, y 172-252."""
    P = Pic(fill='#EDE6D8')
    P.r(0, 0, 192, 12, '#D8CFBD'); P.r(0, 0, 192, 4, '#B9AE98')                  # the vault
    for x in range(0, 192, 32): P.d.arc([x - 4, 4, x + 36, 30], 180, 360, fill=rgb('#D8CFBD'))
    rnd = random.Random(24)
    for _ in range(60): P.p(rnd.randrange(192), rnd.randrange(12, 98), '#E2DACB')
    P.r(10, 20, 30, 24, '#6E4522'); P.r(12, 22, 26, 20, '#A8DCFF'); P.r(12, 36, 26, 6, '#E8EEF4')
    for x in range(16, 38, 6): P.r(x, 22, 2, 20, '#4F4740')
    P.r(96, 0, 1, 13, '#3A332E'); P.r(94, 13, 5, 5, '#FFF1A8'); P.r(95, 14, 3, 3, '#FFFFFF')
    P.r(140, 80, 9, 11, '#3A332E'); P.r(142, 83, 4, 4, '#F08A24')
    P.r(0, 98, 192, 39, '#9C948A')
    for y in range(104, 137, 8): P.r(0, y, 192, 1, '#8C847A')
    for k in range(13):                                                          # the stairs, up to the right
        x = 152 + k * 3; y = 98 - k * 8
        if y < -8: break
        P.r(x, y - 8, 192 - x, 8, '#B9AE98'); P.r(x, y - 1, 192 - x, 1, '#8C847A')
    P.r(0, 137, 192, 12, '#6B6259'); P.r(0, 137, 192, 1, '#8C847A')
    # the lower level
    P.r(0, 149, 192, 80, '#EDE6D8')
    for x in range(0, 156, 8): P.r(x, 152, 6, 77, '#A8763E'); P.r(x + 6, 152, 2, 77, '#3A2A1E'); P.r(x, 152, 1, 77, '#B98850')
    P.r(0, 160, 156, 3, '#8A5A2B'); P.r(0, 215, 156, 3, '#8A5A2B')
    P.r(80, 149, 1, 4, '#3A332E'); P.r(78, 153, 5, 5, '#FFF1A8')
    P.r(158, 170, 30, 84, '#6E4522')
    for x in range(160, 186, 5): P.r(x, 172, 4, 80, '#8A5A2B'); P.r(x, 172, 1, 80, '#9A6A38')
    P.d.line([(162, 180), (184, 180), (162, 244), (184, 244)], fill=rgb('#6E4522'), width=2)
    P.r(164, 182, 18, 14, '#2B1F1A')
    for y in (183, 188, 193): P.r(164, y, 18, 2, '#8A5A2B')
    P.r(181, 212, 3, 4, '#D9A441')
    P.r(0, 229, 192, 53, '#A0644A')
    for y in range(229, 282, 6):
        P.r(0, y, 192, 1, '#7E4C38')
        for x in range((y // 6 % 2) * 6, 192, 12): P.r(x, y, 1, 6, '#7E4C38')
    P.r(0, 282, 192, 6, '#4F4740')
    return P.img


def slope():
    """Klínovec: sky and far hills in the top 60%, groomed snow from y 173 down, nothing on it; 432 wide. The run
    level slides it by once, left to right, over the whole run: the summit with its tower in the left third, where the
    run starts, and Ostrov's roofs in a clearing at the right, where it ends. The key hangs in the near spruce at x 160."""
    W = 432; P = Pic(W, 288)
    sky(P, '#BFE0F7', '#E8F1F8', 173)
    def ridge(base, amp, col, seed, snow=None):
        for x in range(W):
            t = x / W * 2 * math.pi
            y = round(base - amp * (0.6 * math.sin(t * 2 + seed) + 0.4 * math.sin(t * 5 + seed * 2)))
            P.r(x, y, 1, 173 - y, col)
            if snow: P.p(x, y, snow)
    ridge(120, 14, '#C9D9E8', 1.0, '#FFFFFF')
    # the summit with its round stone tower, rising out of the ridge, and the chairlift going down to the right
    tx = 110; P.r(tx - 4, 84, 9, 20, '#9E978A'); P.r(tx - 5, 82, 11, 3, '#7A746A'); P.r(tx - 2, 88, 2, 3, '#4F4740')
    P.tri([(tx - 64, 136), (tx + 64, 136), (tx, 100)], '#C9D9E8')
    for x in range(tx - 64, tx + 65):
        if x != tx and abs(x - tx) > 4: P.p(x, round(100 + abs(x - tx) * 36 / 64), '#FFFFFF')   # snow along its edges
    P.d.line([(tx + 8, 103), (tx + 100, 150)], fill=rgb('#7A746A'))
    ridge(140, 10, '#9FB8CC', 2.0)
    rnd = random.Random(23)
    for x in range(0, W, 9): spruce(P, x + rnd.randrange(-2, 3), 156 + rnd.randrange(0, 8), 10 + rnd.randrange(0, 4), '#3E6B5A', '#4A7A66', '#E8F1F8')
    for x in range(4, W, 13):
        if not 326 <= x <= 412: spruce(P, x, 170, 14 + (x // 13) % 3 * 2, '#2F5E4A', '#3B6E56')
    # Ostrov in a clearing at the foot of the hills: white houses with red roofs (snow on them) and its church
    for i, x in enumerate(range(326, 408, 10)):
        h = 9 + (i * 5) % 7; top = 173 - h
        P.r(x, top, 9, h, '#F4EFE6'); P.r(x + 2, top + 3, 2, 2, '#5B6B7A'); P.r(x + 5, top + 3, 2, 2, '#5B6B7A')
        P.tri([(x - 1, top), (x + 9, top), (x + 4, top - 6)], ('#B5523B', '#8E3B2E', '#C46A3A')[i % 3])
        P.r(x + 2, top - 4, 5, 1, '#FFFFFF')
    cx = 366; P.r(cx, 141, 7, 32, '#F4EFE6'); P.r(cx + 2, 150, 3, 4, '#5B6B7A')
    P.tri([(cx - 1, 141), (cx + 7, 141), (cx + 3, 128)], '#4F6F5A'); P.r(cx + 3, 124, 1, 4, '#4F4740')
    P.r(0, 173, W, 115, '#F4F8FC')
    for y in range(176, 288, 5): P.r(0, y, W, 1, '#E3ECF4')
    for y, c in ((173, '#DCE8F2'), (174, '#E8F0F7')): P.r(0, y, W, 1, c)
    for k in range(14): P.d.ellipse([k * 31 + 5, 210 + (k * 13) % 50, k * 31 + 25, 213 + (k * 13) % 50], fill=rgb('#E8F0F7'))
    return P.img


def main():
    for name, draw in (('jachymov-hotel', hotel), ('ostrov-sklep', sklep), ('klinovec-slope', slope)):
        if real(name): print('kept the real picture', name); continue
        save(draw(), name)


if __name__ == '__main__':
    main()
