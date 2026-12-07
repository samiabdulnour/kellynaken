# Kellyn a Ken: new characters for Ostrov (handover for ChatGPT)

Ostrov, Karlovy Vary and Jáchymov are about Monika, Kellyn and Kendrick's grandmother. These prompts turn your real
photos of her, and of anyone else in those levels, into pixel characters drawn like the ones already in the game.

You get **two images per person**, in the same layout as Mamka's, Alan's, Sami's and Žofia's:

1. **The standing row:** five standing figures, seen from five sides. The game uses these for standing, and the front
   one gives the face shown in the speech box.
2. **The moving sheet:** eight figures in two rows: the four sides again, then walking, running, a jump for joy and
   one pose of her own.

## What to attach

Three reference pictures come with this handover. Attach them to Step C0:

| File | What it shows ChatGPT |
|---|---|
| `ref-1-style.png` | The game's character sheet, the style guide |
| `ref-2-standing-row.png` | Mamka's standing row: the layout of image 1 |
| `ref-3-eight-figures.png` | Mamka's moving sheet: the layout of image 2 |

From you, for each person, 3 to 6 photos:

- a clear photo of the face, from the front, in good light;
- a full-length photo in clothes she typically wears;
- the hair from the side or back, if you have one;
- anything that makes her *her*: glasses, a scarf, jewellery, a hat, a bag.

Pets and other people stay off these sheets: each sheet must hold only her figures, or the cutting breaks. If she has a
dog or a cat the kids know, tell me. It gets a small sheet of its own later.

## How to use this

1. Start a **new** ChatGPT conversation. Don't use the one where the scenes were drawn: that one was told to draw no people.
2. Paste **Step C0** and attach the three reference pictures. Wait for "ready".
3. Attach Monika's photos, fill in the brackets in **C1** and paste it.
4. When the standing row looks right, paste **C2** in the same conversation.
5. Save the two images as `monika-stand.png` and `monika.png` and send them to me (see the end).

For another person, carry on in the same conversation. Use C1 and C2 again with their name, how they are related to
the children, and their own photos.

---

## Step C0: style setup (paste first, with the three reference pictures attached)

```text
I'm making a pixel-art adventure game for two children, Kendrick (10) and his sister Kellyn, who is a bit younger. Their family appears in the game as characters. I'll send you photos of a family member and ask for two character sheets of that person, one at a time.

REFERENCE. The first attached picture is the game's character sheet: it is the style guide. The second and third pictures show one finished grown-up: a row of five standing figures, and a sheet of eight figures in two rows. Every new person must look as if the same artist drew them, at the same pixel size, and their two sheets must follow exactly these two layouts.

STYLE. Grounded, classic pixel art with clearly visible square pixels on one consistent grid. Natural proportions, a slightly large head and a simple, friendly face like the examples: dark eyes, a small nose, a gentle smile. Every colour area has two or three flat tones: a base, a soft shadow and a small highlight. Crisp, hard pixel edges, with flat colour inside them.

OUTLINES. There are no black outlines anywhere. Each shape is edged with a darker shade of its own colour, exactly as on the character sheet: dark brown around hair and skin, dark blue around blue clothes.

PALETTE. Warm, natural and slightly muted, taken from the character sheet. The darkest colour in any image is a deep warm brown.

LIKENESS. Each person is drawn from my photos so that the children recognise them at once: face shape, hairstyle and hair colour, glasses, skin tone, build, and their typical clothes and accessories. Keep the face as simple as the faces in the examples.

LAYOUT. Every figure is full-body and separate, with clear space around it, nothing cut off at the edges, and the feet of each row on one straight line. Only the person: no pets, no other people, no objects standing on their own. Transparent background. No shadows, no ground, no text, no labels, no names, no border, no watermark.

Reply "ready" and wait for the photos.
```

## C1. The standing row (attach the person's photos)

```text
C1, Monika: standing, from five sides. Wide landscape image, 3:1 (for example 1536x512), transparent background.

The attached photos show Monika, the children's grandmother. Draw her as a character for this game, in the style set up above, laid out like the attached row of five standing figures. She must be recognisable from the photos. She is a grown-up next to the children: about a third taller than Kendrick on the character sheet.

What she looks like: [ONE OR TWO LINES, for example: short wavy silver hair, round glasses, a red cardigan over a white top, dark trousers, comfortable shoes, a silver necklace].

Five full-body standing figures in one row, all the same height, evenly spaced with clear space between them, feet on one straight line: facing the viewer with a warm smile; three-quarter view turned to the right; side view facing right; three-quarter view from behind; straight from behind.

Each figure separate, none touching another or cut off at the edges. No shadows, no ground, no text, no labels.
```

## C2. The moving sheet (same conversation, after C1 looks right)

```text
C2, Monika: moving. Tall portrait image, 2:3 (1024x1536), transparent background.

Draw exactly the Monika you just drew: the same face, hair, clothes, colours, proportions and pixel size. Lay the sheet out like the attached sheet of eight figures.

Eight full-body figures in two rows of four, all the same size, evenly spaced with clear space between them, the feet of each row on one straight line.
Top row: facing the viewer; three-quarter view turned to the right; side view facing right; from behind.
Bottom row, all facing right: walking, mid-step; running; jumping for joy with both arms up and a big smile; [HER OWN POSE, for example: raising a little porcelain spa cup from Karlovy Vary as if saying cheers].

Anything she holds is in her hand and touches her. Each figure separate, none touching another or cut off at the edges. No shadows, no ground, no text, no labels.
```

Ideas for her own pose, if nothing better comes to mind: the spa cup from Karlovy Vary, a watering can, a cake on a
plate, a book, a bunch of flowers, or the thing she is always doing when the kids visit. Whatever it is, she holds it: no
second person or animal in the pose.

---

## If a result is wrong

- **It looks like a portrait or a painting, not like the game:** reply `Same character, but as pixel art exactly like the attached character sheet: big square pixels, flat colours, a simple face, a slightly large head.`
- **It has black outlines:** reply `Same image, but with no black outlines: edge each shape with a darker shade of its own colour, like the character sheet.`
- **She doesn't look like herself:** say what is off in plain words (`her hair is shorter and lighter`, `she wears glasses`, `rounder face`) and ask for the same image again with that change, the rest unchanged.
- **The figures are different sizes, touch each other, or one is cut off:** ask for it again from scratch.
- **There is extra stuff** (a name, a shadow, a floor, a pet, a separate object floating next to her): reply `Same image, with only the figures on a transparent background: no text, no shadow, no ground, nothing else.`
- **The background isn't transparent:** ask for a plain bright magenta background (#FF00FF) instead. That works too, unless
  she wears pink or purple. Then keep asking for transparent.
- **C2 drifted from C1** (other clothes, other face): attach the C1 image again and say `Exactly this character.`

## Sending them back to me

- Send the two images per person **whole, as files**, named `monika-stand.png` and `monika.png` (or a zip). Please don't crop
  them or remove backgrounds: I cut the figures out myself.
- **Only the drawn sheets.** I don't need the photos, and they stay out of the game and its files.
- Tell me in a line or two:
  - how tall she is compared with Mamka (taller, shorter, about the same);
  - what the kids call her (Babička? Babi? Babi Monika?);
  - who else appears in Ostrov, Karlovy Vary and Jáchymov, and how they are related to the children.
