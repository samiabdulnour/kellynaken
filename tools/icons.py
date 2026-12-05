#!/usr/bin/env python3
"""Draw the game's home-screen icons from its own art: Kendrick and Kellyn, smiling at each other, on the warm ink.

    python3 tools/icons.py

Reads the heads the game shows in its talk boxes (game/assets/sprites/ken-heads.png and kel-heads.png, the
'smiling' frame) and writes game/assets/icons/:
  apple-touch-icon.png   180 x 180, for an iPhone or iPad (Safari: Share, Add to Home Screen)
  icon-192.png           192 x 192, the web app manifest and the browser tab
  icon-512.png           512 x 512, the web app manifest (Android's splash screen and app list)
  icon-512-maskable.png  512 x 512, the same for an Android launcher that cuts icons to a circle or a squircle:
                         the heads smaller, in the middle, all inside the circle every launcher keeps (80 % across)
The heads are put side by side at their own pixel size, a little heart over them, then made bigger by a whole
number (2x, 5x) with no smoothing, so every pixel stays a sharp square.
"""
import json, os, re
from PIL import Image

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITES = os.path.join(HERE, 'game', 'assets', 'sprites')
OUT = os.path.join(HERE, 'game', 'assets', 'icons')
INK = (0x2B, 0x1F, 0x1A, 255)          # the game's darkest colour (game.css --ink)
YELLOW = (0xFF, 0xD4, 0x3A, 255)
RED = (0xCC, 0x22, 0x33, 255)
HEART = ['.##.##.',
         '#######',
         '#######',
         '.#####.',
         '..###..',
         '...#...']
SMILING = 3                            # the frame order in the heads sheets: calm, laughing, surprised, smiling, eyes closed

def sheet():
    """What tools/sprites.py wrote about each character's heads (size of one frame, how many)."""
    js = open(os.path.join(HERE, 'game', 'assets', 'sprites.js'), encoding='utf8').read()
    return json.loads(re.search(r'window\.SPRITES = (\{.*\});?\s*$', js, re.S).group(1))

def head(who, info):
    f = info[who]['faces']
    im = Image.open(os.path.join(SPRITES, f['file'])).convert('RGBA')
    one = im.crop((SMILING * f['w'], 0, (SMILING + 1) * f['w'], f['h']))
    return one.crop(one.getbbox())

def picture():
    """Both heads on one small transparent picture: Kendrick on the left looking right, Kellyn on the right turned
    to look back at him, standing on the same line with a pixel between them, and a red heart above that gap."""
    info = sheet()
    ken, kel = head('ken', info), head('kel', info).transpose(Image.FLIP_LEFT_RIGHT)
    gap, top = 1, len(HEART) + 4
    w, h = ken.width + gap + kel.width, top + max(ken.height, kel.height)
    pic = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    pic.alpha_composite(ken, (0, h - ken.height))
    pic.alpha_composite(kel, (ken.width + gap, h - kel.height))
    x0 = ken.width + gap // 2 - len(HEART[0]) // 2
    for y, row in enumerate(HEART):
        for x, c in enumerate(row):
            if c == '#': pic.putpixel((x0 + x, y), RED)
    return pic

def icon(pic, size):
    """The picture as big as a whole-number scale allows (the hair may just touch the sides), standing on the bottom
    edge (cut at the shoulders, like a portrait), with a yellow line under it as in the game's bars."""
    scale = max(1, min(int(size * 1.06) // pic.width, (size * 7 // 8) // pic.height))
    big = pic.resize((pic.width * scale, pic.height * scale), Image.NEAREST)
    out = Image.new('RGBA', (size, size), INK)
    line = scale * 2
    canvas = Image.new('RGBA', (max(size, big.width), size), (0, 0, 0, 0))
    canvas.alpha_composite(big, ((canvas.width - big.width) // 2, size - line - big.height))
    out.alpha_composite(canvas.crop(((canvas.width - size) // 2, 0, (canvas.width - size) // 2 + size, size)))
    out.paste(YELLOW, (0, size - line, size, size))
    return out.convert('RGB')

def maskable(pic, size):
    """The picture as big as a whole-number scale allows with all of it inside the middle circle (80 % of the icon
    across), in the middle of the icon, the yellow line under it running out to both edges."""
    scale = max(1, int(size * 0.8) // int((pic.width ** 2 + pic.height ** 2) ** 0.5 + 1))
    big = pic.resize((pic.width * scale, pic.height * scale), Image.NEAREST)
    line = scale * 2
    out = Image.new('RGBA', (size, size), INK)
    y = (size - big.height - line) // 2
    out.alpha_composite(big, ((size - big.width) // 2, y))
    out.paste(YELLOW, (0, y + big.height, size, y + big.height + line))
    return out.convert('RGB')

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    pic = picture()
    for name, size in (('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)):
        icon(pic, size).save(os.path.join(OUT, name), optimize=True)
        print('wrote', os.path.relpath(os.path.join(OUT, name), HERE))
    maskable(pic, 512).save(os.path.join(OUT, 'icon-512-maskable.png'), optimize=True)
    print('wrote', os.path.relpath(os.path.join(OUT, 'icon-512-maskable.png'), HERE))
