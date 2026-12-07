"""Stand-in backgrounds for the concerts until ChatGPT's pictures arrive (art/CHATGPT-KONCERTY.md), made only from the
game's own pictures (strahov-concert.png from row 100 down, so the drums screen finds its stage where it expects it):

    sydney-concert   S29  the harbour stage at dusk (Koncert u moře)
    ostrov-concert   S30  the snowy square in Ostrov on Christmas evening (Vánoční koncert)

A picture listed in art/scenes.json is real art (tools/pixelate.py made it) and is never overwritten.

    python3 tools/standin_concert.py
"""
import json, math, random, sys
from collections import deque
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from maps import save, ROOT                                                     # noqa: E402  (writes the png and lists it in the manifest)
BG = ROOT / 'game/assets/bg'


def real(name):
    return any(s['id'] == name for s in json.loads((ROOT / 'art/scenes.json').read_text()))


def sydney():
    """Koncert u moře: the stage of strahov-concert.png (its roof, truss, lights, speakers and riser exactly as they are
    and where the drums game expects them, rows 100-287, and the wooden floor from row 196 down), and around it Sydney's
    harbour at dusk. Above row 100 the harbour of australia-sydney.png (the bridge, the towers and the white sails),
    turned to dusk: an indigo-to-orange sky, pink clouds, dark towers with lit windows, warm sails. Below it, where
    Strahov has its stadium, wall and grass, the harbour comes right up to the stage: the dusk water (the same picture's
    own ripples, the sunset glinting pink and orange in them) behind and above the roof, a crowd of dark violet heads and
    shoulders at both sides with the last light on their hair and a few phones held up, and dark wharf boards where the
    grass was, the sunset on their edges. No faces, no words, no signs."""
    W, H = 192, 288
    stage = Image.open(BG / 'strahov-concert.png').convert('RGB')
    city = Image.open(BG / 'australia-sydney.png').convert('RGB')
    CUT = 100          # from here down the stage picture as it is (the game's stage box starts at 103, the crowd row at 101)
    OFF = 63           # harbour row = our row + OFF: the sails' base lands just above the water strip
    WATER = (94, CUT)  # a strip of harbour between the sails and the crowd
    img = stage.copy()
    px, cp = img.load(), city.load()
    SKY = [(45, 147, 238), (46, 147, 240), (50, 151, 240)]
    near = lambda c, d: any(sum(abs(a - b) for a, b in zip(c, s)) < d for s in SKY)
    cloud = lambda c: min(c) > 205

    # 1. the sky of the city picture: flood from the top over sky blue and the clouds in it
    sky = set(); q = deque((x, 0) for x in range(W))
    while q:
        x, y = q.popleft()
        if (x, y) in sky or not (0 <= x < W and 0 <= y < CUT) or y + OFF >= H: continue
        c = cp[x, y + OFF]
        if not (near(c, 40) or cloud(c)): continue
        sky.add((x, y)); q.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)])

    def mix(a, b, t): return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))   # not clamped: the dither runs past the ends
    STOPS = [(0, (30, 26, 72)), (34, (84, 44, 108)), (62, (190, 86, 104)), (84, (246, 146, 86)), (CUT, (252, 190, 104))]

    def dusk(y):
        for (y0, c0), (y1, c1) in zip(STOPS, STOPS[1:]):
            if y <= y1: return mix(c0, c1, (y - y0) / (y1 - y0))
        return STOPS[-1][1]
    BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
    rnd = random.Random(7)
    for y in range(CUT):
        for x in range(W):
            c = cp[x, y + OFF]
            if (x, y) in sky:
                g = dusk(y + (BAYER[y % 4][x % 4] - 7.5) * 0.9)                 # a dithered gradient, like the other pictures
                px[x, y] = mix(g, (255, 196, 178), 0.55 * (sum(c) / 3 - 205) / 50 + 0.25) if cloud(c) else g
                continue
            lum = sum(c) / 3
            if c[0] > 200 and c[1] > 180 and x > 120:                           # the white sails, lit warm
                px[x, y] = mix(c, (255, 200, 150), 0.35)
            elif y >= WATER[0]:
                px[x, y] = c
            else:                                                               # towers and the bridge: dark against the sky, windows lit
                d = mix(c, (24, 22, 52), 0.62)
                if lum > 120 and rnd.random() < 0.16 and y > 8: d = (255, 214, 120) if rnd.random() < 0.8 else (255, 240, 190)
                px[x, y] = d
    # 2. the harbour comes up to the stage. Only what was Strahov's stadium, wall and grass changes; the stage (the roof
    #    down from its outline, the truss towers, the lights, the speakers, the riser) stays exactly as it is.
    sp = stage.load()
    bot = {}                                                                    # the roof's outline: its lowest grey row in each column
    for x in range(36, 157):
        y = int(102 + abs(x - 96) * 0.19) + 5
        while sum(sp[x, y]) < 114: y -= 1                                       # up through the dark roof to the outline
        bot[x] = y
    for x in list(range(36, 45)) + list(range(149, 157)): bot[x] = 116          # the eaves, where the outline meets the truss
    bot[96] = 103                                                               # the apex (the post under it is not the outline)
    grey = lambda c: max(c) - min(c) <= 25 and sum(c) >= 150
    beige = lambda c: c[0] > 140 and c[0] > c[2] + 30
    grass = lambda c: c[1] > c[0] + 12 and c[1] > c[2] + 4

    def kept(x, y):                                                             # a pixel of the stage, left as it is
        c = sp[x, y]
        if y >= 156: return not grass(c)
        if 36 <= x <= 156 and (y >= bot[x] - 1 or y == bot[x] - 2 and grey(c)): return True
        if y < 112: return False
        if 28 <= x <= 35 or 156 <= x <= 163: return not (y >= 145 and beige(c))   # the truss towers (the wall seen past them changes)
        if (25 <= x <= 27 or 164 <= x <= 166) and 116 <= y <= 123: return True   # the brackets that hold the roof's beam
        return y >= 142 and (12 <= x <= 27 or 164 <= x <= 179)                  # the upper speakers (the lower ones are under row 156)
    free = [[CUT <= y < 196 and not kept(x, y) for y in range(H)] for x in range(W)]

    def put(x, y, c):
        if 0 <= x < W and 0 <= y < H and free[x][y]: px[x, y] = c
    warm = lambda x: min(1.0, max(0.0, (x - 60) / 90))                          # the sunset's side: pink on the left, orange under the sails
    WY, FOOT = 94, 152                                                          # the water from the foot of the sails; the crowd's feet, the wharf's edge
    WSTOPS = [(WY, (34, 32, 80)), (97, (60, 46, 104)), (106, (76, 52, 112)), (118, (60, 44, 100)), (136, (42, 34, 82)), (FOOT, (34, 28, 70))]

    def wbase(y):
        for (y0, c0), (y1, c1) in zip(WSTOPS, WSTOPS[1:]):
            if y <= y1: return mix(c0, c1, max(0.0, (y - y0) / (y1 - y0)))
        return WSTOPS[-1][1]
    for y in range(WY, FOOT):                                                   # the ripples of the city picture's harbour (its rows 165-209)
        for x in range(W):
            if y >= CUT and not free[x][y]: continue
            d = (sum(cp[x, 165 + (y - WY) % 45]) - 344) / 3                     # how much lighter than its plain blue
            g = wbase(y + (BAYER[y % 4][x % 4] - 7.5) * 0.6)
            if d > 40: c = mix((236, 160, 184), (250, 188, 128), warm(x))       # a glint
            elif d > 20: c = mix((180, 94, 140), (222, 128, 92), warm(x))       # the sunset in a ripple
            elif d > 8: c = mix(g, (126, 84, 148), 0.5)
            elif d < -12: c = mix(g, (18, 16, 40), 0.5)
            else: c = g
            px[x, y] = c
    # 3. the crowd at both sides: rows of dark violet heads and shoulders against the water, each nearer row darker, the
    #    last light along their outline, a few phones held up (the game's own fans jump in front of them)
    crnd = random.Random(29)
    RIM, PHONE, GLOW = (232, 128, 138), (255, 238, 184), (255, 196, 112)
    BANDS = [(108, (48, 36, 80), 2, 0.45, 48), (119, (34, 26, 60), 3, 0.5, 34), (131, (22, 16, 40), 3, 0.55, 34), (142, (14, 10, 28), 4, 0.55, 30)]
    for side in (0, 1):                                                         # x counted from the picture's edge, mirrored on the right
        X = (lambda x: x) if side == 0 else (lambda x: W - 1 - x)
        for n, (top, col, hw, rim, reach) in enumerate(BANDS):
            band, heads, phones = set(), set(), []
            x = -2 + crnd.randrange(3)
            while x < reach:
                w = hw + (n and crnd.random() < 0.25)                           # a head, some a little bigger or taller
                y, h = top + crnd.randint(-1, 1), w + (crnd.random() < 0.3)
                heads |= {(x + i, y + j) for j in range(h) for i in range(w) if not (j == 0 and w >= 4 and i in (0, w - 1))}
                band |= {(x + i, j) for j in range(y + h, FOOT) for i in (range(-1, w + 1) if j == y + h else range(-2, w + 2))}
                if n in (1, 2) and crnd.random() < 0.14:                        # an arm up, a phone lit in the hand
                    band |= {(x + w + 1, j) for j in range(y - 3, y + h + 1)}
                    phones += [(x + w + 1, y - 5, PHONE), (x + w + 1, y - 4, GLOW)]
                x += w + 2 + crnd.randrange(4)
            band |= heads
            for (x, y) in band:                                                 # the light along the tops: full on the hair, a little on the shoulders
                put(X(x), y, col if (x, y - 1) in band else mix(col, RIM, rim if (x, y) in heads else rim * 0.35))
            for (x, y, c) in phones: put(X(x), y, c)
    # 4. the wharf: dark boards where the wall and the grass were, the sunset glinting on their edges, up to the floor
    brnd = random.Random(30)
    SEAMS = [FOOT, 156, 160, 164, 169, 174, 179, 184, 190]
    PLANK, EDGE, SEAM, GRAIN = [(60, 42, 48), (55, 39, 46)], (84, 56, 58), (34, 24, 34), (48, 34, 42)
    for y in range(FOOT, 196):
        s = max(i for i, v in enumerate(SEAMS) if v <= y)
        for x in range(W):
            if not free[x][y]: continue
            if y == SEAMS[s]: c = SEAM
            elif y == SEAMS[s] + 1:
                c = EDGE if brnd.random() >= 0.06 else mix((200, 108, 140), (236, 138, 96), warm(x))
            elif (x + s * 11) % 29 == 0: c = SEAM                                # where two boards meet
            else: c = GRAIN if brnd.random() < 0.1 else PLANK[s % 2]
            px[x, y] = c
    return img


def ostrov():
    """Vánoční koncert: the stage, the crowd and the floor are strahov-concert.png from row 100 down, untouched where the
    drums game draws on them (the stage box x 28-164, y 103-188, the board, the crowd rows, the floor), only turned to
    winter: the grass is snow, the stands' light rails are frosted, and snow lies on the stage roof. Above row 100 a
    winter night on the town square is drawn fresh: a starry sky with snow falling, the Krušné hory ridge with
    Klínovec's tower, a row of gabled houses with snow on the roofs and lit windows, the church tower with its green
    spire on the right, the big lit Christmas tree on the left, and a string of coloured bulbs across the square.
    No people, no words, no signs."""
    W, H, CUT = 192, 288, 100
    img = Image.open(BG / 'strahov-concert.png').convert('RGB')
    px = img.load()
    rnd = random.Random(25)
    BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]

    def mix(a, b, t):
        t = max(0.0, min(1.0, t)); return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))

    def put(x, y, c):
        if 0 <= x < W and 0 <= y < H: px[x, y] = c

    def rect(x, y, w, h, c):
        for j in range(y, y + h):
            for i in range(x, x + w): put(i, j, c)

    # 1. the sky: a dithered night gradient, stars
    TOP, LOW = (12, 16, 42), (44, 54, 104)
    for y in range(CUT):
        for x in range(W):
            px[x, y] = mix(TOP, LOW, (y + (BAYER[y % 4][x % 4] - 7.5) * 1.2) / 80)
    for _ in range(70):
        x, y = rnd.randrange(W), rnd.randrange(46)
        put(x, y, (255, 250, 220) if rnd.random() < 0.3 else (170, 180, 220))

    # 2. the ridge of the Krušné hory, snowy under the moonless sky, and Klínovec's tower with its lit top
    RIDGE, RIDGE_LIT = (78, 92, 140), (128, 142, 188)
    ridge = [round(60 - 7 * math.exp(-((x - 58) / 26) ** 2) + 2.2 * math.sin(x / 13) + 1.4 * math.sin(x / 5.3 + 1)) for x in range(W)]
    for x in range(W):
        for y in range(ridge[x], CUT):
            put(x, y, RIDGE_LIT if y - ridge[x] < 2 else mix(RIDGE, (60, 72, 118), (y - ridge[x]) / 30))
    TX = 57; top = ridge[TX]
    rect(TX - 2, top - 9, 5, 9, (52, 56, 84)); rect(TX - 3, top - 11, 7, 2, (70, 74, 104)); put(TX, top - 7, (255, 214, 120))
    for i in range(30):                                     # the cable car's wire down the slope
        put(TX + 3 + i, top - 2 + round(i * 0.42), (36, 42, 70))

    # 3. the houses round the square: gabled fronts, snow on the roofs and sills, warm windows (some dark)
    FRONTS = [(150, 116, 92), (138, 104, 120), (104, 128, 116), (156, 140, 104), (120, 110, 140), (148, 108, 88)]
    ROOF, SNOW, SNOW_SH = (70, 46, 50), (236, 242, 252), (176, 190, 222)
    LIT, LIT_HI, DARK = (255, 204, 110), (255, 236, 170), (38, 40, 66)
    x = 38
    while x < 146:
        w = rnd.choice([14, 16, 18, 20]); base = 99; hgt = rnd.choice([22, 26, 28]); y0 = base - hgt
        front = mix(rnd.choice(FRONTS), (30, 34, 70), 0.42)                     # night: the colours sink into blue
        rect(x, y0, w, hgt + 1, front)
        half = w // 2
        for j in range(half + 1):                                               # the gable (its point up), a snow line along it
            e = half - j
            for i in range(x + e, x + w - e): put(i, y0 - half + j, ROOF)
            put(x + e, y0 - half + j - 1, SNOW); put(x + w - 1 - e, y0 - half + j - 1, SNOW)
        rect(x + half - 1, y0 - half - 1, 2, 1, SNOW)
        rect(x + half - 1, y0 - half // 2, 2, 2, LIT if rnd.random() < 0.5 else DARK)   # an attic window
        rect(x - 1, y0, w + 2, 1, SNOW); rect(x - 1, y0 + 1, w + 2, 1, SNOW_SH)
        for wy in range(y0 + 4, base - 4, 7):
            for wx in range(x + 2, x + w - 3, 5):
                on = rnd.random() < 0.72
                rect(wx, wy, 3, 4, LIT if on else DARK)
                if on: put(wx, wy, LIT_HI)
                rect(wx, wy + 4, 3, 1, SNOW)
        rect(x + half - 2, base - 6, 4, 7, (58, 40, 40))                         # a door, a wreath on it
        put(x + half - 1, base - 4, (40, 140, 70)); put(x + half, base - 4, (204, 34, 51))
        x += w + 1

    # 4. the church on the right: a white tower, a clock, a green spire, a lit belfry window
    CX = 150
    rect(CX, 34, 14, 66, (196, 202, 222)); rect(CX + 12, 34, 2, 66, (150, 158, 190))
    for j in range(18):                                                         # the spire, copper green
        hw = max(0, 7 - j * 7 // 17)
        for i in range(CX + 7 - hw, CX + 7 + hw): put(i, 34 - j, (64, 140, 112) if i < CX + 7 else (44, 104, 86))
    rect(CX + 6, 12, 2, 4, (230, 196, 90))                                      # the cross on top, gilded
    rect(CX + 5, 13, 4, 1, (230, 196, 90))
    rect(CX - 1, 34, 16, 1, SNOW)
    rect(CX + 4, 40, 6, 6, (232, 200, 110)); put(CX + 7, 42, (60, 50, 40)); put(CX + 7, 43, (60, 50, 40)); put(CX + 8, 43, (60, 50, 40))
    rect(CX + 5, 52, 4, 8, LIT); rect(CX + 5, 66, 4, 8, LIT); rect(CX + 4, 89, 6, 11, (70, 48, 44))
    rect(164, 70, 28, 30, mix((150, 116, 92), (30, 34, 70), 0.45))             # the church's nave behind, to the edge
    for j in range(9): rect(164, 70 - j, 28, 1, ROOF if j else SNOW)
    rect(164, 61, 28, 1, SNOW)
    for wx in (168, 176, 184): rect(wx, 76, 4, 10, LIT); put(wx + 1, 75, LIT); put(wx + 2, 75, LIT)

    # 5. the Christmas tree on the left: tiers of fir, snow on the tips, coloured lights, a star
    TX0, TY0, TBASE = 20, 26, 99
    GREEN, GREEN_D = (34, 110, 66), (22, 76, 52)
    for y in range(TY0, TBASE - 4):
        k = (y - TY0) % 12; tier = (y - TY0) // 12
        hw = 2 + tier * 3 + k * (5 + tier) // 12
        for xx in range(TX0 - hw, TX0 + hw + 1): put(xx, y, GREEN if xx < TX0 + hw // 3 else GREEN_D)
        if k == 11: put(TX0 - hw, y, SNOW); put(TX0 + hw, y, SNOW); put(TX0 - hw + 1, y, SNOW_SH)
    rect(TX0 - 2, TBASE - 4, 5, 5, (88, 56, 40))
    BULBS = [(255, 70, 70), (255, 214, 58), (80, 150, 255), (240, 68, 143), (255, 250, 230)]
    for y in range(TY0 + 5, TBASE - 6, 4):
        hw = 2 + ((y - TY0) // 12) * 3 + ((y - TY0) % 12) * (5 + (y - TY0) // 12) // 12
        for xx in range(TX0 - hw + 1 + (y // 4) % 3, TX0 + hw, 4): put(xx, y, BULBS[(xx + y) % len(BULBS)])
    for (dx, dy) in [(0, -3), (0, -2), (-1, -2), (1, -2), (-2, -1), (2, -1), (-1, -1), (0, -1), (1, -1), (0, 0), (-1, 0), (1, 0), (-1, 1), (1, 1)]:
        put(TX0 + dx, TY0 + dy - 2, (255, 222, 80))
    put(TX0, TY0 - 3, (255, 250, 220))

    # 6. a string of bulbs across the square, from the tree to the church, sagging
    for x in range(TX0 + 8, CX):
        t = (x - TX0 - 8) / (CX - TX0 - 8); y = round(48 + 16 * 4 * t * (1 - t))
        put(x, y, (30, 30, 46))
        if (x - TX0) % 6 == 0: put(x, y + 1, BULBS[(x // 6) % 4]); put(x, y + 2, BULBS[(x // 6) % 4])

    # 7. winter below: the grass turns to snow, the stands' light rails are frosted, snow on the stage roof
    for y in range(CUT, 196):
        for x in range(W):
            r, g, b = px[x, y]
            if g > r + 12 and g > b + 4:                                        # grass
                px[x, y] = mix((206, 218, 240), (236, 242, 252), ((BAYER[y % 4][x % 4]) / 15) * 0.8 + (g - 70) / 80 * 0.2)
            elif r > 90 and r > b + 18 and not (28 <= x <= 164 and 103 <= y <= 188):   # the tan rails of the stands
                px[x, y] = mix((r, g, b), (200, 210, 232), 0.7)
    for x in range(36, 158):                                                    # the roof: apex (96, 102), eaves (38, 115) and (155, 115)
        ye = round(102 + abs(x - 96) * 13 / 58)
        put(x, ye - 1, SNOW); put(x, ye - 2, SNOW if (x * 7) % 5 else SNOW_SH)
        if (x * 13) % 11 == 0: put(x, ye, SNOW_SH)                              # a few drips over the edge

    # 8. snow falling over the square (the sky and the sides only, never in the stage box)
    for _ in range(220):
        x, y = rnd.randrange(W), rnd.randrange(150)
        if 28 <= x <= 164 and y >= 100: continue
        c = px[x, y]
        put(x, y, mix(c, (250, 252, 255), 0.85 if rnd.random() < 0.6 else 0.55))
    return img


def main():
    for name, draw in (('sydney-concert', sydney), ('ostrov-concert', ostrov)):
        if real(name): print('real art, kept:', name); continue
        save(draw(), name)


if __name__ == '__main__':
    main()
