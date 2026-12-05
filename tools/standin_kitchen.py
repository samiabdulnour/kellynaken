"""Stand-in pictures for the kitchen levels (play 'kitchen'), in the game's colours (game/assets/bg/, 192 x 288 each),
until drawn ones come. The stations, the food and the people are drawn by the game itself; these are the rooms.

    jachymov-kitchen     prababi Dalal's kitchen in the hotel in Jáchymov (learning her recipes): blue and white tiles,
                         copper pans, a window onto the snowy spruce hill, the shelf for what goes in, the counter,
                         and the table at the front for everything cooked.
    maruska-kitchen      prababi Maruška's kitchen in Ostrov: green walls, a window with checked curtains, a wall clock,
                         painted plates, the shelf, a cream counter and a table with a checked cloth.
    jachymov-restaurant  the hotel full of guests: the restaurant at the top (the bar built like a ship's bow with a
                         canvas sail over it, the white stone chimney over the brick fireplace), the pass under it,
                         and the kitchen's tiled wall and floor.
    manetin-camp         the summer camp in Manětín: tents, a flag, tables on the meadow under the wooded hills, the
                         serving table, and the field kitchen's canvas and wooden floor.

The learning kitchens keep to one plan the game knows: the shelf's plank at y 66, the counter's top edge at y 198 and
its front down to y 240 (drawn again over whoever stands behind it), the table at the front from y 256. The serving
kitchens: the pass along y 86 to 98, the kitchen's wall to y 132, the floor below.

    python3 tools/standin_kitchen.py      draw all four and list them with the rest of the art
"""
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG = ROOT / 'game/assets/bg'
W, H = 192, 288

C = dict(ink='#2B1F1A', paper='#F2E4BE', white='#FFF8E7', soft='#7A6F6A', red='#CC2233', gold='#FFD43A', gold2='#B8862A',
         blue='#3E7BD6', blue2='#7CC6F2', blue3='#2A5BA8', navy='#24365E', green='#1FA463', green2='#2E8B4E', leaf='#5FA85A',
         wood='#8A5A34', wood2='#6B4423', wood3='#B98850', wood4='#D9A86A', plank='#C99A5B', cream='#F4EEDC', copper='#C46A3A',
         copper2='#E0925A', steel='#B8BEC6', steel2='#8D8C96', dark='#3B3A42', tile='#EEF0EC', grout='#C9CCC8', terra='#C9754A',
         terra2='#B0623C', snow='#EEF3F9', snow2='#C9D8E8', sky='#BFD8EE', sky2='#9EC3E6', spruce='#2E5B45', spruce2='#244A39',
         mint='#CFE3C0', mint2='#A9C99A', lino='#D9C9A0', lino2='#BFA978', brick='#B4483A', brick2='#8E3A30', stone='#ECEAE4',
         stone2='#CFCBC2', canvas='#EDE3C8', canvas2='#D6C8A2', khaki='#C8B98A', meadow='#8CC65F', meadow2='#7AB654', hill='#4A8F4E',
         fire='#FF8A3A', fire2='#FFD43A', glow='#FFE3A8')
C = {k: ImageColor.getrgb(v) for k, v in C.items()}


def save(img, name):
    img.save(BG / f'{name}.png')
    man = ROOT / 'game/assets/manifest.js'                                  # list it with the rest of the art
    text = man.read_text(); data = json.loads(text[text.index('{'):text.rindex('}') + 1])
    data['bg'] = sorted(set(data['bg']) | {name})
    man.write_text(text[:text.index('window.ASSETS')] + 'window.ASSETS = ' + json.dumps(data, indent=2) + ';\n')
    print('saved', f'game/assets/bg/{name}.png')


class Pic:
    """A picture to draw on with a few pixel-art strokes: boxes (x, y, w, h), single pixels, an outlined box."""
    def __init__(self, fill):
        self.img = Image.new('RGB', (W, H), C[fill]); self.px = self.img.load(); self.d = ImageDraw.Draw(self.img)

    def box(self, x, y, w, h, col):
        if w > 0 and h > 0: self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=C[col] if isinstance(col, str) else col)

    def dot(self, x, y, col):
        if 0 <= x < W and 0 <= y < H: self.px[x, y] = C[col] if isinstance(col, str) else col

    def framed(self, x, y, w, h, col, edge='ink'):
        self.box(x, y, w, h, edge); self.box(x + 1, y + 1, w - 2, h - 2, col)


def window(p, x, y, w, h, night=False):
    """A window onto the snowy hill with spruces (Jáchymov's, Ostrov's)."""
    p.framed(x, y, w, h, 'white')
    for j in range(h - 4):                                                      # the sky, lighter towards the hill
        p.box(x + 2, y + 2 + j, w - 4, 1, 'navy' if night else ('sky2' if j < (h - 4) // 2 else 'sky'))
    rnd = random.Random(x * 7 + y)
    base = y + h - 3
    for i in range(w - 4):                                                      # the snowy hill
        top = base - 6 - int(4 * math.sin((i + x) / 9))
        p.box(x + 2 + i, top, 1, base - top + 1, 'snow')
    for k in range(5):                                                          # spruces on it
        tx = x + 5 + k * (w - 10) // 4 + rnd.randint(-1, 1); ty = base - 7 - int(4 * math.sin((tx - 2) / 9)) - rnd.randint(0, 2)
        for r in range(7): p.box(tx - r // 2, ty - 7 + r, r // 2 * 2 + 1, 1, 'spruce' if r % 2 else 'spruce2')
        p.dot(tx, ty - 8, 'snow')
    p.box(x + w // 2, y + 1, 1, h - 2, 'white'); p.box(x + 1, y + h // 2, w - 2, 1, 'white')   # the frame's cross
    p.box(x - 2, y + h, w + 4, 2, 'ink'); p.box(x - 1, y + h, w + 2, 1, 'white')                  # the sill


def shelf(p, y=66):
    """The shelf for what goes in a dish: a plank on two brackets (the food stands on its top, y)."""
    p.box(8, y, 144, 5, 'ink'); p.box(9, y, 142, 3, 'wood4'); p.box(9, y + 3, 142, 1, 'wood2')
    for bx in (20, 132):
        p.box(bx, y + 5, 3, 8, 'ink'); p.box(bx + 1, y + 5, 1, 6, 'wood3'); p.box(bx - 4, y + 5, 7, 2, 'ink')


def counter(p, top, front, knob='gold', tops=('stone', 'stone2')):
    """The counter across the room: its top edge at y 198, its front of cupboards down to y 240."""
    p.box(0, 197, W, 1, 'ink'); p.box(0, 198, W, 5, tops[0]); p.box(0, 202, W, 1, tops[1]); p.box(0, 203, W, 1, 'ink')
    p.box(0, 204, W, 36, front)
    for k in range(6):                                                          # cupboard doors
        x = 2 + k * 32
        p.box(x, 207, 28, 30, 'ink'); p.box(x + 1, 208, 26, 28, front); p.box(x + 1, 208, 26, 1, top)
        p.box(x + 22 if k % 2 else x + 4, 220, 2, 4, knob)
    p.box(0, 239, W, 1, 'ink')


def table(p, cloth, cloth2, pattern):
    """The table at the front, for everything cooked: a cloth over it, hanging down."""
    p.box(2, 254, 188, 1, 'ink'); p.box(2, 255, 188, 33, cloth)
    for x in range(2, 190):
        for y in range(255, 288):
            if pattern(x, y): p.dot(x, y, cloth2)
    p.box(2, 274, 188, 1, 'ink')                                                # the edge of the top; the cloth hangs below
    for x in range(4, 190, 12): p.box(x, 275, 1, 13, cloth2)


def floor_tiles(p, y0, a, b, size=12):
    for y in range(y0, H):
        for x in range(W):
            p.dot(x, y, a if ((x // size) + ((y - y0) // size)) % 2 else b)


def dalal():
    p = Pic('paper')
    for y in range(0, 100): p.box(0, y, W, 1, 'paper' if y % 6 else 'cream')    # a warm wall
    window(p, 44, 8, 64, 38)
    # blue and white tiles behind the counter, each with a little star
    for ty in range(0, 98, 12):
        for tx in range(0, W, 12):
            y = 100 + ty; p.box(tx, y, 12, 12, 'white'); p.box(tx, y, 12, 1, 'grout'); p.box(tx, y, 1, 12, 'grout')
            c = 'blue' if (tx // 12 + ty // 12) % 2 else 'blue3'
            p.box(tx + 5, y + 2, 2, 8, c); p.box(tx + 2, y + 5, 8, 2, c); p.box(tx + 4, y + 4, 4, 4, c); p.dot(tx + 5, y + 5, 'gold'); p.dot(tx + 6, y + 6, 'gold')
    p.box(0, 99, W, 2, 'blue3')
    shelf(p)
    # copper pans hanging on a rail by the window, and a brass coffee pot with a long spout on the sill
    p.box(118, 104, 34, 2, 'ink')
    for k, (r, h) in enumerate([(6, 14), (5, 12), (4, 10)]):
        cx = 124 + k * 11; p.box(cx, 106, 1, 4, 'ink')
        p.box(cx - r, 110, 2 * r + 1, r + 2, 'ink'); p.box(cx - r + 1, 111, 2 * r - 1, r, 'copper'); p.box(cx - r + 1, 111, 2, r - 1, 'copper2')
        p.box(cx, 110 + r + 2, 1, h - r, 'ink')
    p.box(14, 40, 9, 8, 'ink'); p.box(15, 41, 7, 6, 'gold2'); p.box(16, 41, 3, 2, 'gold'); p.box(17, 36, 3, 4, 'ink'); p.box(18, 37, 1, 3, 'gold'); p.box(23, 40, 5, 1, 'ink'); p.box(27, 37, 1, 3, 'ink')
    p.box(10, 47, 22, 1, 'ink')                                                 # (its little shelf)
    counter(p, 'wood4', 'wood')
    floor_tiles(p, 240, 'terra', 'terra2', 12)
    table(p, 'white', 'blue', lambda x, y: (x // 4) % 6 == 0 or y in (258, 259))
    save(p.img, 'jachymov-kitchen')


def maruska():
    p = Pic('mint')
    for y in range(100): p.box(0, y, W, 1, 'mint')
    for y in range(100, 198): p.box(0, y, W, 1, 'tile' if (y - 100) % 10 else 'grout')   # white tiles behind the counter
    for y in range(100, 198, 10):
        for x in range(0, W, 10):
            p.box(x, y, 1, 10, 'grout')
            if (x // 10 + y // 10) % 5 == 0:                                    # now and then a painted one: a blue flower
                p.box(x + 4, y + 3, 3, 5, 'blue'); p.box(x + 3, y + 4, 5, 3, 'blue'); p.dot(x + 5, y + 5, 'gold')
    p.box(0, 98, W, 2, 'mint2')
    # a window with red and white checked curtains
    window(p, 46, 6, 60, 40)
    for side in (40, 100):
        for y in range(4, 50):
            for x in range(side, side + 12):
                p.dot(x, y, 'red' if ((x // 3) + (y // 3)) % 2 else 'white')
        p.box(side, 4, 12, 1, 'ink'); p.box(side + (0 if side == 40 else 11), 4, 1, 46, 'ink')
    p.box(36, 2, 80, 3, 'ink'); p.box(37, 3, 78, 1, 'wood3')
    # a round wall clock, painted plates
    p.framed(10, 10, 20, 20, 'white'); p.box(19, 13, 2, 8, 'ink'); p.box(19, 19, 6, 2, 'ink')
    for k, c in enumerate(('blue', 'red', 'green2')):
        cx, cy = 128 + k * 14, 114
        p.box(cx - 5, cy - 5, 11, 11, 'ink'); p.box(cx - 4, cy - 4, 9, 9, 'white'); p.box(cx - 2, cy - 2, 5, 5, c); p.dot(cx, cy, 'gold')
    shelf(p)
    counter(p, 'white', 'cream', knob='red', tops=('steel', 'steel2'))
    floor_tiles(p, 240, 'lino', 'lino2', 10)
    table(p, 'white', 'red', lambda x, y: ((x // 4) + (y // 4)) % 2 == 0)
    save(p.img, 'maruska-kitchen')


def kitchen_back(p, floor_a, floor_b, wall='tile', grout='grout'):
    """A serving kitchen under the pass: its tiled back wall (y 98 to 132), the floor, and the tiles round the stove."""
    for y in range(98, 133): p.box(0, y, W, 1, grout if (y - 98) % 8 == 0 else wall)
    for y in range(98, 133, 8):
        for x in range((y // 8 % 2) * 6, W, 12): p.box(x, y, 1, 8, grout)
    floor_tiles(p, 133, floor_a, floor_b, 12)
    p.box(0, 132, W, 1, 'ink')
    p.box(156, 98, 36, 14, 'ink'); p.box(157, 99, 34, 12, 'steel'); p.box(157, 108, 34, 2, 'steel2')        # the hood over the stove


def restaurant():
    p = Pic('wood')
    # the restaurant: wooden walls under beams, warm lamps
    for y in range(0, 86):
        for x in range(W): p.dot(x, y, 'wood3' if (x // 16) % 2 else 'plank')
    for x in range(0, W, 16): p.box(x, 0, 1, 86, 'wood')
    p.box(0, 10, W, 4, 'wood2'); p.box(0, 14, W, 1, 'ink')
    for lx in (84, 116):
        p.box(lx, 15, 1, 10, 'ink'); p.box(lx - 4, 25, 9, 4, 'ink'); p.box(lx - 3, 25, 7, 3, 'gold'); p.box(lx - 2, 29, 5, 1, 'glow')
    window(p, 82, 34, 40, 30, night=True)
    # a table with a candle under the window
    p.box(84, 72, 36, 3, 'ink'); p.box(85, 72, 34, 2, 'white'); p.box(88, 75, 2, 11, 'ink'); p.box(114, 75, 2, 11, 'ink'); p.box(101, 67, 2, 5, 'white'); p.dot(101, 66, 'fire2')
    # the bar, built like a ship's bow: its planked hull rounding to a prow on the left, the bar top on it, a mast and a canvas sail over it
    for y in range(56, 86):
        u = (y - 56) / 30; left = int(4 + 16 * (1 - math.sqrt(max(0.0, 1 - u * u)))) if y < 70 else 4 + int((y - 70) * 0.3)
        p.box(left, y, 76 - left, 1, 'wood2' if (y - 56) % 5 == 0 else 'wood')
        p.dot(left, y, 'ink')
    p.box(2, 54, 76, 3, 'ink'); p.box(3, 54, 74, 2, 'wood4')                    # the bar top
    for x in (30, 52): p.box(x, 60, 3, 3, 'gold2')                              # portholes' brass
    p.box(40, 8, 3, 46, 'ink'); p.box(41, 8, 1, 46, 'wood4')                    # the mast
    for y in range(14, 46):                                                     # the sail: a canvas trapezium with seams
        a = 18 + (y - 14) // 3; b = 66 - (y - 14) // 5
        p.box(a, y, b - a, 1, 'canvas' if (y - 14) % 8 else 'canvas2'); p.dot(a, y, 'ink'); p.dot(b, y, 'ink')
    p.box(18, 13, 49, 1, 'ink'); p.box(28, 46, 31, 1, 'ink')
    for x in range(26, 64, 9): p.box(x, 15, 1, 30, 'canvas2')
    p.box(66, 8, 1, 6, 'ink')                                                   # a rope to the top
    # the white stone chimney over the brick fireplace, the fire glowing
    rnd = random.Random(5)
    for y in range(16, 60, 5):
        x = 140 + (y // 5 % 2) * 4
        while x < 180:
            w = rnd.randint(6, 10); p.box(x, y, min(w, 180 - x), 4, 'stone' if rnd.random() < 0.7 else 'stone2'); x += w + 1
    p.box(139, 16, 1, 44, 'ink'); p.box(180, 16, 1, 44, 'ink')
    p.box(130, 58, 60, 28, 'ink')
    for y in range(59, 86, 4):
        for x in range(131 + (y // 4 % 2) * 4, 189, 8): p.box(x, y, 7, 3, 'brick' if (x + y) % 3 else 'brick2')
    p.box(144, 66, 32, 20, 'ink'); p.box(145, 67, 30, 19, 'dark')
    for k in range(5): p.box(150 + k * 5, 76 - (k % 2) * 3, 4, 10 + (k % 2) * 3, 'fire' if k % 2 else 'fire2')
    p.box(128, 56, 64, 3, 'stone2'); p.box(128, 55, 64, 1, 'ink')               # its mantelpiece
    # the pass: a steel counter all along, the hatch onto the restaurant
    p.box(0, 86, W, 1, 'ink'); p.box(0, 87, W, 4, 'steel'); p.box(0, 87, W, 1, 'white'); p.box(0, 91, W, 1, 'ink'); p.box(0, 92, W, 6, 'steel2'); p.box(0, 97, W, 1, 'ink')
    kitchen_back(p, 'stone', 'stone2')
    save(p.img, 'jachymov-restaurant')


def camp():
    p = Pic('sky')
    for y in range(0, 40): p.box(0, y, W, 1, 'sky2' if y < 22 else 'sky')
    for x in range(W):                                                          # wooded hills behind the meadow
        top = 30 + int(5 * math.sin(x / 13) + 3 * math.sin(x / 5.3))
        p.box(x, top, 1, 52 - top, 'hill')
        if (x * 7) % 5 == 0: p.dot(x, top, 'spruce')
    for y in range(50, 86): p.box(0, y, W, 1, 'meadow' if (y // 3) % 2 else 'meadow2')
    rnd = random.Random(9)
    for _ in range(60): p.dot(rnd.randrange(W), rnd.randrange(52, 86), rnd.choice(['white', 'gold', 'meadow2']))   # flowers in the grass
    for k, tx in enumerate((14, 44)):                                           # tents
        for r in range(18):
            half = r * 2 // 3; p.box(tx - half - 1, 46 + r, 2 * half + 3, 1, 'ink'); p.box(tx - half, 46 + r, 2 * half + 1, 1, 'khaki' if r % 4 else 'canvas2')
        p.box(tx - 2, 54, 5, 10, 'dark')
    p.box(70, 14, 2, 50, 'ink'); p.box(72, 15, 16, 9, 'red'); p.box(72, 15, 16, 4, 'white'); p.box(72, 14, 16, 1, 'ink')   # the Czech flag
    for j in range(9): p.box(72, 15 + j, 1 + min(j, 8 - j), 1, 'blue')
    for k, x in enumerate((96, 140)):                                           # tables and benches on the meadow
        p.box(x, 70, 36, 3, 'ink'); p.box(x + 1, 70, 34, 2, 'wood4'); p.box(x + 3, 73, 2, 13, 'ink'); p.box(x + 31, 73, 2, 13, 'ink')
        p.box(x - 2, 80, 40, 2, 'wood2')
    p.box(180, 20, 4, 66, 'white')                                              # a birch
    for y in range(24, 84, 7): p.box(180 + (y % 3), y, 2, 1, 'ink')
    p.box(170, 10, 24, 14, 'leaf'); p.box(174, 6, 16, 6, 'leaf')
    # the serving table along the front of the field kitchen
    p.box(0, 86, W, 1, 'ink'); p.box(0, 87, W, 5, 'wood4'); p.box(0, 87, W, 1, 'white'); p.box(0, 92, W, 1, 'ink'); p.box(0, 93, W, 5, 'wood'); p.box(0, 97, W, 1, 'ink')
    # the field kitchen: canvas behind (striped), a wooden floor
    for y in range(98, 133):
        for x in range(W): p.dot(x, y, 'canvas' if (x // 8) % 2 else 'canvas2')
    for x in range(0, W, 48): p.box(x, 98, 2, 35, 'wood2')                      # its poles
    for y in range(133, H):
        for x in range(W): p.dot(x, y, 'plank' if (y - 133) % 9 else 'wood3')
    for y in range(133, H, 9):
        for x in range(((y - 133) // 9 % 3) * 21, W, 64): p.box(x, y, 1, 9, 'wood3')
    p.box(0, 132, W, 1, 'ink')
    p.box(156, 98, 36, 14, 'ink'); p.box(157, 99, 34, 12, 'steel'); p.box(157, 108, 34, 2, 'steel2')        # a hood over the field stove
    save(p.img, 'manetin-camp')


if __name__ == '__main__':
    dalal(); maruska(); restaurant(); camp()
