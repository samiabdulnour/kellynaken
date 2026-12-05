"""Babi Monika's cellar things, drawn in code until ChatGPT's picture (P27, art/CHATGPT-OSTROV.md) arrives
(game/assets/sprites/cellar.png). The Sklep level (play 'flat') drags them from the heap to their places.

Drawn at the characters' fine detail, two drawn pixels to a game pixel, each standing on the bottom middle of its
cell. No black lines: edges are darker colours. In the order P27 lists them:

    skrin       an old brown wardrobe with two doors and brass knobs      30 x 56 in the game
    regal       an open pine shelf unit, four boards (tops 3, 20, 37, 51)   36 x 52
    zavareniny  five jars of preserves on a short plank                     30 x 12
    jablka      a slatted crate of red and yellow apples                    28 x 12
    kolo        an old blue bicycle, front wheel on the right               44 x 28
    lyze        old wooden skis strapped upright with two poles             14 x 54
    sane        a wooden sledge, its red runners curling up at the right    30 x 14
    brambory    a tied sack of potatoes                                     18 x 20
    kun         a rocking horse, head on the right                          26 x 22

The level gives each its height in game pixels (world.js), so the real art, once cut by tools/sprites.py from
art/source/objects/P27.png, takes over without changing the level. Each drawing's own size is listed (`sizes`).

    python3 tools/cellar.py     draw the sheet and update its entry in game/assets/sprites.js
(tools/sprites.py calls this too, when it writes the whole sprite list and there is no P27 picture yet.)
"""
import json
import math
import os
import sys
from pathlib import Path

from PIL import Image, ImageColor

ROOT = Path(__file__).resolve().parent.parent
CW, CH = 88, 112                                 # the cell each drawing stands in
POSES = ['skrin', 'regal', 'zavareniny', 'jablka', 'kolo', 'lyze', 'sane', 'brambory', 'kun']
C = {k: ImageColor.getrgb(v) + (255,) for k, v in dict(
    wood='#8A5A2B', wood0='#6E4522', wood1='#9A6A38', panel='#A8763E', brass='#D9A441', brass1='#F2C86A',
    pine='#D9B47A', pine0='#B98850', pine1='#E8C892', glass='#DCE8F2', glass0='#A9BCCB', white='#FFFFFF', cream='#FFF8E7',
    cherry='#A4302A', plum='#5A3F7E', gherkin='#7FAE66', apricot='#E8A33C', honey='#E6D27A',
    red='#CC2233', red0='#9E1A28', yellow='#E8C23A', yellow0='#C9A02A', leaf='#5DA04A',
    blue='#2F5E9E', blue0='#244A7E', blue1='#4A7CC0', steel='#B8C0C8', steel0='#8C959E', tyre='#2B2B2B', tyre1='#45403C', seat='#3A332E',
    ski='#B98850', ski0='#8A5A2B', ski1='#D9B47A', pole='#E0C08A', grip='#3A332E',
    sled='#C9772F', sled0='#A85F22', sled1='#E39A52', rope='#E8D8B0',
    sack='#B89A6A', sack0='#8C7553', sack1='#CDB283', spud='#C9A16A', spud0='#A88452',
    horse='#E0C08A', horse0='#C9A16A', horse1='#F0D8A8', mane='#6E4522', eye='#2B1F1A').items()}


class Pic:
    def __init__(self, w, h):
        self.img = Image.new('RGBA', (w, h), (0, 0, 0, 0)); self.px = self.img.load(); self.w, self.h = w, h

    def p(self, x, y, c):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < self.w and 0 <= y < self.h: self.px[x, y] = C[c]

    def r(self, x, y, w, h, c):
        for j in range(int(h)):
            for i in range(int(w)): self.p(x + i, y + j, c)

    def line(self, x0, y0, x1, y1, c, t=1):
        n = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
        for k in range(n + 1):
            e = k / max(1, n); x = x0 + (x1 - x0) * e; y = y0 + (y1 - y0) * e
            self.r(round(x - (t - 1) / 2), round(y - (t - 1) / 2), t, t, c)

    def disc(self, cx, cy, rad, c):
        for y in range(int(cy - rad - 1), int(cy + rad + 2)):
            for x in range(int(cx - rad - 1), int(cx + rad + 2)):
                if (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad: self.p(x, y, c)

    def ring(self, cx, cy, rad, c, t=1):
        for y in range(int(cy - rad - 1), int(cy + rad + 2)):
            for x in range(int(cx - rad - 1), int(cx + rad + 2)):
                d = math.hypot(x - cx, y - cy)
                if rad - t < d <= rad: self.p(x, y, c)


def skrin():
    P = Pic(60, 112)
    P.r(0, 0, 60, 6, 'wood0'); P.r(1, 1, 58, 3, 'wood1'); P.r(0, 4, 60, 2, 'wood0')                     # the cornice
    P.r(2, 6, 56, 98, 'wood0'); P.r(4, 8, 52, 94, 'wood')                                                # the body, its edge darker
    P.r(29, 8, 2, 94, 'wood0')                                                                           # the gap between the doors
    for x0 in (8, 34):                                                                                   # two panels on each door
        for y0, h in ((14, 38), (58, 38)):
            P.r(x0, y0, 18, h, 'wood0'); P.r(x0 + 1, y0 + 1, 16, h - 2, 'panel'); P.r(x0 + 1, y0 + 1, 16, 1, 'wood1')
            for y in range(y0 + 6, y0 + h - 3, 9): P.r(x0 + 4, y, 9, 1, 'wood1')                         # a little grain
    for x in (24, 32): P.r(x, 52, 4, 4, 'brass'); P.p(x + 1, 52, 'brass1')                                # the brass knobs
    P.r(2, 102, 56, 6, 'wood0'); P.r(3, 103, 54, 1, 'wood1')                                             # the plinth
    for x in (4, 50): P.r(x, 108, 6, 4, 'wood0')                                                         # short feet
    return P


def regal():
    P = Pic(72, 104)
    P.line(8, 8, 62, 94, 'pine0', 2); P.line(62, 8, 8, 94, 'pine0', 2)                                    # cross braces at the back
    for x in (0, 66):                                                                                    # the posts
        P.r(x, 0, 6, 104, 'pine0'); P.r(x + 1, 0, 4, 104, 'pine'); P.r(x + 1, 0, 1, 104, 'pine1')
    for H in (6, 40, 74, 102):                                                                           # the boards: their tops so high above the foot
        y = 104 - H
        P.r(0, y, 72, 4, 'pine'); P.r(0, y, 72, 1, 'pine1'); P.r(0, y + 3, 72, 1, 'pine0')
    return P


def zavareniny():
    P = Pic(60, 24)
    P.r(0, 20, 60, 4, 'pine'); P.r(0, 20, 60, 1, 'pine1'); P.r(0, 23, 60, 1, 'pine0')                     # the plank
    for k, fill in enumerate(('cherry', 'plum', 'gherkin', 'apricot', 'honey')):
        x = 5 + k * 10
        P.r(x, 5, 10, 15, 'glass0'); P.r(x + 1, 5, 8, 15, 'glass')                                        # the glass
        P.r(x + 1, 8, 8, 11, fill)                                                                       # what is in it
        P.r(x + 2, 9, 1, 6, 'white')                                                                     # a glint
        if k == 2:                                                                                       # a checked cloth over one lid
            for j in range(4):
                for i in range(10): P.p(x + i, 1 + j, 'red' if (i // 2 + j // 2) % 2 else 'cream')
            P.r(x + 1, 5, 8, 1, 'red0')
        else: P.r(x + 1, 2, 8, 3, 'brass'); P.r(x + 1, 2, 8, 1, 'brass1')
    return P


def jablka():
    P = Pic(56, 24)
    rows = [(0, 5), (2, 4), (5, 3)]
    for j, (dx, n) in enumerate(rows):                                                                   # the apples, heaped up above the rim
        for i in range(n):
            x = 3 + dx * 2 + i * 9 + (j % 2) * 2; y = 5 - j * 4 + (2 if j == 2 else 0)
            c, c0 = ('red', 'red0') if (i + j) % 3 else ('yellow', 'yellow0')
            P.disc(x + 4, y + 4, 4.2, c0); P.disc(x + 4, y + 4, 3.4, c); P.r(x + 2, y + 2, 2, 2, 'cream'); P.p(x + 4, y, 'leaf')
    for y in range(10, 24, 5):                                                                           # the crate's slats
        P.r(0, y, 56, 4, 'pine'); P.r(0, y, 56, 1, 'pine1'); P.r(0, y + 4, 56, 1, 'pine0')
    for x in (0, 52): P.r(x, 10, 4, 14, 'pine0'); P.r(x + 1, 10, 2, 14, 'pine')
    return P


def kolo():
    P = Pic(88, 56)
    R, cy, rx, fx = 17, 38, 18, 69                                                                       # wheels: radius, axle height, rear and front axles
    for cx in (rx, fx):
        P.ring(cx, cy, R, 'tyre', 3); P.ring(cx, cy, R - 3, 'steel', 1)
        for k in range(6):                                                                               # six spokes
            a = k * math.pi / 3 + 0.3
            P.line(cx, cy, cx + math.cos(a) * (R - 4), cy + math.sin(a) * (R - 4), 'steel0')
        P.disc(cx, cy, 2, 'steel')
    crank, seat, head = (40, 38), (33, 14), (62, 13)
    P.line(rx, cy, crank[0], crank[1], 'blue0', 3); P.line(rx, cy, seat[0], seat[1] + 2, 'blue0', 3)      # the rear triangle
    P.line(seat[0], seat[1], crank[0], crank[1], 'blue', 3)                                              # the seat tube
    P.line(seat[0], seat[1] + 2, head[0], head[1] + 2, 'blue', 3); P.line(seat[0], seat[1] + 1, head[0], head[1] + 1, 'blue1')   # the top tube
    P.line(head[0], head[1] + 4, crank[0], crank[1], 'blue', 3)                                          # the down tube
    P.line(head[0], head[1], fx, cy, 'blue0', 3)                                                         # the fork
    P.ring(crank[0], crank[1], 5, 'steel0', 2); P.disc(crank[0], crank[1], 2, 'steel')                     # the chain ring
    P.line(crank[0], crank[1], crank[0] + 5, crank[1] + 7, 'steel0', 2); P.r(crank[0] + 3, crank[1] + 7, 6, 2, 'seat')   # crank and pedal
    P.line(seat[0], seat[1], seat[0] - 2, seat[1] - 6, 'steel0', 2); P.r(seat[0] - 9, seat[1] - 9, 13, 4, 'seat'); P.r(seat[0] - 9, seat[1] - 9, 13, 1, 'tyre1')   # the saddle
    P.line(head[0], head[1], head[0] - 1, head[1] - 8, 'steel0', 2)                                      # the stem and the bars
    P.line(head[0] - 1, head[1] - 8, head[0] + 8, head[1] - 10, 'steel', 2); P.r(head[0] + 6, head[1] - 12, 4, 3, 'seat')
    P.line(rx - 6, cy - R + 4, rx + 10, cy - R + 1, 'blue0', 2)                                          # mudguards
    P.line(fx - 8, cy - R + 1, fx + 8, cy - R + 4, 'blue0', 2)
    return P


def lyze():
    P = Pic(28, 108)
    for x in (2, 24):                                                                                    # the poles behind, their baskets near the foot
        P.r(x, 8, 2, 100, 'pole'); P.r(x, 4, 2, 6, 'grip'); P.r(x - 2, 96, 6, 2, 'mane'); P.r(x - 2, 96, 1, 4, 'mane'); P.r(x + 3, 96, 1, 4, 'mane')
    for k, x in enumerate((7, 14)):                                                                      # two skis, tips curling to the right at the top
        top = 6 + k * 2
        P.r(x, top, 7, 108 - top, 'ski0'); P.r(x + 1, top, 5, 108 - top, 'ski'); P.r(x + 2, top, 1, 108 - top, 'ski1')
        for j in range(6): P.r(x + 1 + j, top - j, 5, 2, 'ski')                                         # the curled tip
        P.r(x + 6, top - 6, 2, 2, 'ski0')
        P.r(x, 60 + k * 2, 7, 6, 'red'); P.r(x, 60 + k * 2, 7, 1, 'red0'); P.r(x + 1, 66 + k * 2, 5, 2, 'red0')   # the bindings
    P.r(1, 36, 26, 3, 'mane'); P.r(1, 36, 26, 1, 'wood1')                                                # the strap
    return P


def sane():
    P = Pic(60, 28)
    P.r(2, 24, 48, 3, 'red'); P.r(2, 26, 48, 1, 'red0')                                                  # the runner
    for k in range(10):                                                                                  # curling up at the front, on the right
        a = k / 9 * math.pi * 0.85
        P.r(49 + math.sin(a) * 7, 21 - (1 - math.cos(a)) * 8 + 4, 3, 3, 'red')
    P.r(0, 23, 4, 3, 'red0')
    for x in (8, 24, 40): P.r(x, 12, 3, 12, 'sled0'); P.r(x, 12, 1, 12, 'sled')                          # the legs
    P.r(4, 8, 46, 5, 'sled0'); P.r(4, 8, 46, 4, 'sled'); P.r(4, 8, 46, 1, 'sled1')                       # the slatted seat, from the side
    for x in range(10, 48, 8): P.r(x, 8, 1, 4, 'sled0')
    P.line(52, 10, 58, 4, 'rope'); P.line(58, 4, 59, 12, 'rope')                                         # its rope
    return P


def brambory():
    P = Pic(36, 40)
    for y in range(12, 38):                                                                              # the sack, bulging
        e = (y - 12) / 25; half = 9 + 7 * math.sin(min(1, e * 1.3) * math.pi / 2) - (2 if y > 34 else 0)
        P.r(18 - half, y, 2 * half, 1, 'sack'); P.p(18 - half, y, 'sack0'); P.p(17 + half, y, 'sack0')
    P.r(3, 37, 30, 1, 'sack0')
    for y in range(16, 36, 5): P.r(10 + (y % 3), y, 3, 1, 'sack1'); P.r(22 - (y % 2), y + 2, 2, 1, 'sack0')   # its weave
    P.r(13, 7, 10, 6, 'sack'); P.r(13, 7, 1, 6, 'sack0'); P.r(22, 7, 1, 6, 'sack0')                       # the neck
    for x, h in ((10, 5), (13, 7), (17, 6), (21, 7), (24, 5)): P.r(x, 7 - h + 1, 3, h, 'sack1' if x % 2 else 'sack')   # the tuft
    P.r(12, 10, 12, 2, 'mane')                                                                           # the string
    for cx, cy in ((4, 36), (31, 37)):                                                                   # two potatoes at its foot
        P.disc(cx, cy, 3.4, 'spud0'); P.disc(cx, cy, 2.6, 'spud'); P.p(cx - 1, cy - 1, 'sack1')
    return P


def kun():
    P = Pic(52, 44)
    for x in range(52):                                                                                  # the rockers, an arc
        y = 36 + 6 * (1 - ((x - 25.5) / 25.5) ** 2)
        P.r(x, round(y), 1, 3, 'wood'); P.p(x, round(y), 'wood1')
    for x0, x1 in ((12, 9), (17, 16), (33, 34), (38, 41)): P.line(x0, 22, x1, 39, 'horse0', 2)            # the legs
    P.r(2, 10, 3, 12, 'mane'); P.r(4, 9, 4, 3, 'mane')                                                    # the tail
    for y in range(11, 25):                                                                              # the body
        half = 16 * math.sqrt(max(0, 1 - ((y - 17.5) / 7.5) ** 2))
        P.r(24 - half, y, 2 * half, 1, 'horse')
    P.r(10, 11, 28, 1, 'horse1')
    for x, y in ((14, 16), (20, 19), (28, 15), (33, 20), (17, 22)): P.r(x, y, 2, 2, 'horse0')             # dapples
    P.line(35, 16, 41, 6, 'horse', 6)                                                                    # the neck
    P.r(38, 2, 10, 8, 'horse'); P.r(44, 5, 8, 6, 'horse'); P.r(46, 9, 6, 2, 'horse0')                     # the head, its muzzle to the right
    P.r(40, 0, 2, 3, 'horse0'); P.p(45, 4, 'eye'); P.p(50, 7, 'horse0')
    P.line(37, 1, 33, 13, 'mane', 3)                                                                     # the mane
    P.r(18, 9, 12, 4, 'red'); P.r(18, 12, 12, 1, 'red0'); P.r(22, 13, 2, 5, 'red0')                       # the saddle and its strap
    return P


DRAW = dict(skrin=skrin, regal=regal, zavareniny=zavareniny, jablka=jablka, kolo=kolo, lyze=lyze, sane=sane, brambory=brambory, kun=kun)


def sheet(out_dir):
    """Draw the whole sheet into out_dir/cellar.png and return its entry for sprites.js."""
    out, sizes = Image.new('RGBA', (CW * len(POSES), CH)), {}
    for k, name in enumerate(POSES):
        img = DRAW[name]().img
        img = img.crop(img.getbbox())                                                                    # its own size: the drawing, nothing round it
        sizes[name] = [img.width, img.height]
        out.paste(img, (k * CW + (CW - img.width) // 2, CH - img.height))
    out.save(os.path.join(out_dir, 'cellar.png'), optimize=True)
    poses = {p: [k] for k, p in enumerate(POSES)}; poses['stand'] = [0]
    return {'file': 'cellar.png', 'w': CW, 'h': CH, 'scale': 0.5, 'fps': 1, 'poses': poses, 'sizes': sizes}


if __name__ == '__main__':
    entry = sheet(ROOT / 'game/assets/sprites')
    js = ROOT / 'game/assets/sprites.js'
    text = js.read_text(); head, body = text[:text.index('window.SPRITES')], text[text.index('{'):text.rindex('}') + 1]
    info = json.loads(body); info['cellar'] = entry
    js.write_text(head + 'window.SPRITES = ' + json.dumps(info, indent=2) + ';\n')
    print('cellar', CW, 'x', CH, entry['sizes'])
    sys.exit(0)
