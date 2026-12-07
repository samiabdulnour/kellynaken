# Kellyn a Ken – Rodinná mise

A continuing pixel-art adventure, in Czech: Kendrick and Kellyn travel the world rescuing people.
It is the site's front page. (It used to live at `/v2/`; that address now leads to the front page.)

It is always played by the two of them together, each on their own device: one is Kendrick, the other Kellyn.
Nothing starts until both are there; they travel, read the story and play every scene together, and share the lives,
the hits and the items. What they share lives in one room on the server (`server.mjs`, under `/api/`), so the
game has to be opened from the server's address. Each device also remembers the progress, so a restarted server is
told how far they had got. The server also says which version of the game it serves: a page left open from before an
update loads the new one by itself (not in the middle of a level) and comes back as the same hero; a page played alone
asks the server for it when it comes back into view and every two minutes. Adding `?solo` to
the address plays it alone on one device, for trying things out.

Levels are picked on maps, and each level is a pin at the spot where it happens. The game starts on the map of
Czechia; Prague, under a magnifying glass, opens the map of Prague with all its levels. "Svět" zooms out to a spinning
planet, where Austrálie opens the map of Australia (Sydney under a glass), and Česko zooms back in. Who is waiting to
be rescued is a surprise: the game never names them before they are free, and levels not reached yet show as ???.

`/v2/` is the same two-phone game with every level open (Ostrov too, before Christmas), for trying levels out
together: it has a room of its own on the server and its own save on the phones, so it never touches the real game.
`/v3/` is the same game for trying levels out: played alone on one device, every level open, with its own save.

| Place | Rescued there | Built so far |
|---|---|---|
| Domov (Praha 5, home) | nobody: someone is missing | shooting off the locks the kids were locked in with, a dash down the street after the trail |
| Kadeřnictví (Praha 5) | Mamka (Leila) | pexeso with hairdressing things in front of the locked salon (one turns the first card, the other the second; under the last pair is the key), running the salon together (wash, cut, dye, dry, take the money) |
| Strahov (Praha 6) | Alan | a dash up the hill, the locks on the stadium gate, repeating Alan's rhythms in the rehearsal room, the concert; the drumstick is this saga's item |
| Australia, where both great-grandfathers lived (Václav, who came on a refugee ship after the war, worked two years in the interior, became an Australian citizen and then lived in Brisbane, and Georges) | Sami and Žofia, who are in Australia because of Václav | a short film of Václav's story, the torn message on Bondi, surfing with the boomerang (a slalom between buoys), koalas hidden in the bush, the lifebuoys at the shark reef, building the house Sami designed in Sydney with the crane, then a concert with Alan by the harbour (Koncert u moře, opened by the stage passes from the flat) |
| Ostrov, Karlovy Vary, Jáchymov | later | opens on Christmas Day at 8:00 Prague time; until then its pin on the map of Czechia is a Christmas tree with presents and falling snow, counting down on the room's clock |
| Zimní stadion (Praha 7, Sparta) | later | on the map of Prague, locked |
| Cyprus, Lebanon, Thailand | later | on the planet, locked |

Kendrick shoots a puck with his hockey stick; Kellyn throws her white bunny and stars.
Some scenes hold an item to pick up, like a power-up. The drumstick is for hitting: in a dash the hero whacks whatever
comes at them for a few seconds, and in the drums every hit counts twice. The boomerang is for throwing: in a dash it gives
three throws that fly ahead, knock out the first thing in the way and come back.

The concerts come back: Strahov, Koncert u moře in Sydney and the Christmas concert on the square in Ostrov (the last
Ostrov level, opened by the songbook won at Malování, with the carol "Půjdem spolu do Betléma") are the same
game (`play: 'drums'`). Alan drums, and each phone shows only its own instrument: Kendrick's guitar on 5 lanes, Kellyn's
bass on 2 at Strahov and 3 at the later concerts (`drums.lanes` on the scene). The partner is seen playing on the stage.
A new concert is a scene with its own song in `game/world.js`; its picture prompt goes into `art/CHATGPT-KONCERTY.md`.

The walking levels (Ulice, Do kopce, Pláž Bondi, Nábytek) are about jumping and doing things together. The kids jump
onto benches, awnings, scaffolding, roofs and rocks. ▼, between the arrows, crouches: a bird flying low at head height
passes over (the ▼ lights up when one comes), and a throw from down there goes low. A wall too high for one is climbed by standing on the other's head,
and whoever gets up holds out a hand to pull the other up. Heavy things (a ladder, a log, a sofa, a bed) are lifted by
both ends and carried together: to lean against a house, to bridge a stream, to load onto the ute. In Byt the bed, the
sofa and the bookshelf need both kids too: one takes an end and waits until the other takes the other end. Alone
(`?solo`), a crate stands by each high wall, and the heavy things can be carried alone, slowly.

The two runs, Klínovec and Na vlně, are slaloms seen from above, with the walk's buttons: ◀ ▶ steer through the gates,
Skok jumps a trunk or a wave, ▼ ducks under the birds. (`mode: 'side'` in `game/world.js` brings back the old
side-view run with one jump button.)

A place can wait for a set moment (`opens` on a region in `game/world.js`, `xmas` for Christmas): the room keeps its
levels shut until then, on its own clock, and its pin on the map counts down; at that moment the map shows it open on
both phones, and its first level is new whatever has been played before it. So it can go live days early. Such a place
is a story of its own: its levels lead only to each other, and the save code carries it as four more digits
(`KOALA-9691-9903`) once some of it is won; older codes still work.

| Path | What it is |
|---|---|
| `game/world.js` | The world: the pins on both maps, every place, its scenes, the story lines. A new place is a new entry here plus its pictures. |
| `game/room.js` | The rules of a session, shared by the server and the page: who is here, where they are, lives and hits, what each scene throws at them. |
| `game/engine.js` | The pixel screen (192 x 288, scaled by whole numbers), scenes, input, saving, art loading. |
| `game/game.js` | Title, the map of Czechia, the planet, places, the games inside a scene, the album. Shows the room's state and reports what its own hero does. |
| `art/CHATGPT-PACK.md` | The prompts for drawing the scenes and objects in the style of the character sheets. |
| `art/CHATGPT-CHARACTERS.md` | The prompts for turning photos of a family member into a character in the same style: a row of five standing figures and a sheet of eight. |
| `art/scenes.json` | Which picture is which scene, and its size in the game. |
| `tools/maps.py` | Draws the maps: Czechia and Australia from the real borders and coast (`art/source/geo/`, Natural Earth), and a picture map of Prague. Prints where the pins go. |
| `art/source/` | The pictures as they come back from ChatGPT, named by code: `S3.png`. |
| `art/source/characters.webp` | The character sheet: six cards of standing figures, action poses and faces. |
| `tools/sprites.py` | Cuts the characters: the heroes' drawn poses from `art/source/poses/`, the grown-ups' sheets of eight figures from `art/source/people/`, the faces, and rows of objects from `art/source/objects/`. Dark outlines round the characters become darker shades of their own colours. | Praděda Václav has a sheet of his own (`art/source/people/vaclav-stand.png`), drawn through Figma from a description; his face is shown with the story lines about him. Monika, the kids' grandmother (for Ostrov), has hers too (`art/source/people/monika-stand.webp`, `monika.webp`), drawn by ChatGPT with `art/CHATGPT-CHARACTERS.md`.
| `tools/pixelate.py` | Shrinks those pictures to the game's true pixel size, keeping every colour and edge as painted. |
| `tools/font.py` | Makes the game's font, Kellyn Pixel, in `game/assets/fonts/`: Pixelify Sans (SIL Open Font License, the licence beside it) with C, c and Z drawn again on its own pixel grid, so that they cannot be read as O, o and 2. Needs fontTools, brotli and skia-pathops. |

All 14 scene backgrounds and all six characters are in. The objects (obstacles, targets, the puck, the bunny, the
hockey stick, the items) are still drawn stand-ins. Until a picture exists the game draws a stand-in for it, so everything is playable before the art arrives.
To add art: drop the pictures into `art/source/`, run `python3 tools/pixelate.py` (scenes) or `python3 tools/sprites.py`
(characters; needs numpy and Pillow), then `node build.mjs`.

## Build

```bash
node build.mjs
```

It needs Node 18 or newer and nothing else. It rewrites `docs/`: the game at its root and the try-out copies in `docs/v2/` and `docs/v3/`.
Every build gets a version made from the game's files, so phones fetch the new files at once after an update.

## Run it

```bash
node server.mjs
```

Then open `http://localhost:8080` on two devices on the same network, or in two browser windows, one as each hero.
`server.mjs` serves `docs/` and keeps the shared room; it has no dependencies.

### Hosting the server

The room lives in one process's memory, so whatever hosts it must run **one** instance.

**Render** (free plan, where the game lives now): `render.yaml` describes the service. A free service goes to sleep
after about 15 minutes without visitors and takes around a minute to wake. The page knocks on the server every few
minutes while it is open, so it stays awake while the kids play.

The site can also sit on GitHub Pages with the room on Render: `server` in `game/world.js` names where the room lives
when the page is served from somewhere else.

**Fly.io**: `Dockerfile` and `fly.toml` are there as an alternative. Deploy as a single machine.
