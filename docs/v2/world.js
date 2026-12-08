// The world: every place the kids can travel to, in the order they open, and the maps they are picked on.
// A new place is a new entry in `places`, a pin on one of the maps, and its pictures in art/. Nothing else needs to change.
//
// The maps nest. The planet (`planet`: art/source/S0, 384 x 192 in the game, wrapped around a ball) shows the world,
// with a pin for each country. The Česko pin zooms in to the map of Czechia (`map`), where Prague, under a
// magnifying glass, opens the map of Prague. Each region (`regions`: Praha, Austrálie) has a map of its own, and on
// it every level is a pin of its own at the spot where it happens: a scene's `at` is [x, y] on that picture and
// `label` the side its name goes. The maps are drawn by tools/maps.py, which also prints where things are on them.
// A pin with `later` is a place that opens in the future. A place's levels open one after another, and the next
// place opens once one is done; the version for trying levels out (/v3/) has everything open.
//
// Who is waiting to be rescued in a place (`saves`) is a surprise: the game never names them before they appear.
// Locked scenes show as ??? and the story lines only hint. Keep new texts that way. `cast` puts people into a
// scene once they have appeared. A story line can name a third thing, someone it tells of: their face is shown with
// the line. A fourth thing shows a picture instead of the scene while the line is read ('ship', 'photo',
// 'travellers': the opening of Australia, told like a short film, with the past in old-photo colours).
// A place with nobody to rescue (Domov) ends with its `done` lines on a card, and the next place opens.
//
// A place has a few scenes. A scene has a background (bg), some lines of story (talk), and a way to play.
// `ground` is how far down the picture feet stand, when it is not the usual 232 (the sea, the jetty).
// A scrolling picture is repeated with every other copy mirrored; `tile: 'repeat'` repeats it as it is.
//   run     a side-scrolling dash on surfboards, a little faster all the time: jump the fins, stay down under the parrots
//           `skin: 'ski'`: the same run on skis down a snowy slope (Klínovec): `art` per kind (rock, snowman, spruce, high), `say` its own words
//           `mode: 'slalom'`: seen from above, steered with ◀ ▶ through gates, Skok over what lies across, ▼ under birds
//           (game.js Slalom, room.js course.slalom); `slalom` holds its course numbers, `art` and `say`
//   drums   the concert: the band plays a song (`song`). Each phone shows only its own instrument, its notes falling down
//           its own lanes (`lanes`: Kendrick's guitar 5, Kellyn's bass 2 or 3): tap each as it reaches the line and it
//           sounds. Alan plays the drums; with two, Kendrick plays the guitar and Kellyn the easy bass; alone, your own
//           instrument, and the other's part plays itself. `crowd`: friends cheering at the sides; `winter`: fans in hats
//   echo    a rhythm is played on four drums and has to be played back, one stroke longer each round; each of them has two of the drums
//   find    koalas peek out of the trees: tap them while they show; drag to look around a wide picture
//   salon   customers want washing, cutting, dyeing, drying and paying: lead them from place to place and work there
//   memory  pexeso: one turns the first card over, the other turns the second looking for its pair; then they swap.
//           Whoever waits can point at a card on the partner's phone. `faces` are [sheet, pose, name said on a pair].
//           A lost game keeps the pairs found. With `key`, a key comes out from under the last pair: it opens the door to the next scene
//   rescue  throw lifebuoys to the people on the rock, then pull them across before the shark gets there
//   tower   build a house storey by storey: drive the crane to the stack, pick a storey up, bring it over the house and
//           let it go; with two, one drives the crane and the other works the hook. A crane standing still calms the swing.
//           With `parts` every piece has a place of its own (a pergola); with `officers`, officials from the building
//           office come from the start to take the newest piece off: one keeps them busy with káva and then baklava (with two,
//           Kellyn), the other builds alone
//   shoot   padlocks appear on the `spots` of the picture and slip away: tap one to shoot at it (with two, each has their own colour). Kendrick fires a puck with his hockey stick,
//           Kellyn throws her white bunny. One that blinks may be saved by either. The first waits until it is shot; then they
//           come from `every` to `fast` seconds apart; after `need` a big golden padlock comes down at `gold` [x, y], to be hit by both at once
//   flat    moving in: drag the furniture from the heap to its silhouette in the rooms, tap a piece to turn it round,
//           before the sun goes down in the windows (Byt), or before the vánočka upstairs burns (`clock: 'oven'`, Sklep).
//           `light`: the light is on a timer switch; in the dark nothing new can be taken up
//   kitchen cooking the great-grandmothers' dishes (`kitchen`, with the dishes in `cookbook` below). mode 'learn':
//           one dish after another, seen close up: read its card, pick what goes in from the shelf (with two, each sees
//           half of the shelf, so they have to tell each other), then cook it step by step as the recipe goes: chop,
//           pound, stir, roll, tear, squeeze, peel, knead, slice, spread, sprinkle from the right jar, carry, pour to the
//           line, fry pieces and turn them, take things out of the pot, pan or oven while the bar is green, lay a
//           chlebíček's toppings. With two a step is for both, or each has a job of their own at the same time in their
//           own close-up (Kendrick left, Kellyn right), and whoever is done may help. Never lost.
//           `book`: what the grown-up says before the first dish and before each next one: `open` and `next` (both);
//           or, for a cookbook, `acc` and `from` in "Otevřeme <acc>!", "Další recept <from>.". Only a kitchen with
//           a cookbook shows the grown-up holding it open at the card.
//           `free`: mistakes that still earn three stars (default 1); `jars`: the three spice jars on the counter.
//           mode 'serve': a busy kitchen, orders hang at the top; take food from a crate, carry it from station to
//           station (the hands do the work while one stands there, Pracuj held makes it quicker; pot, pan and oven
//           cook by themselves and burn if left), and put it on the pass.
//   paint   a winter picture painted together on an easel, layer by layer inside faint pencil lines (`paint`): drag to
//           paint, tap for trees, the window, the chimney and snowflakes. Calm: no clock, nothing to lose
//   stub    not built yet: shows a card and lets you carry on
//
// `pickup` puts one of the `items` into a scene, to grab like a power-up: jump into it in a dash, hit it in a shot,
// catch it on the line in the drums. Each item belongs to one saga: the drumstick to Strahov (the drumming),
// the boomerang to Australia. The drumstick is for hitting: in a dash the hero whacks whatever comes at them for a few
// seconds; at the concert it flies to Alan, who plays a fill with it, and for a while every hit counts twice.
// The boomerang is for throwing: in a dash it gives three throws that fly ahead, knock out the next thing in the way
// (for both of them) and come back. At a concert either one is caught on the line and flies to Alan: `acc` is its name
// as it is caught ("Chyť paličku!"), `drums` what is said then.
// Texts are drafts. The story of who or what is behind it all is still open.
const TRY = typeof window !== 'undefined' && !!window.INSPECT;   // the zkušební verze (/v3/) tries new things first
window.WORLD = {
  title: 'Kellyn a Ken',
  subtitle: 'Rodinná mise',
  credits: ['Hru vytvořili Samí a Žofka', 'Hudba: Alan'],     // under the name on the title screen
  server: 'https://kellynaken.onrender.com',     // where the room lives, when the page itself is served from somewhere else
  heroes: {
    ken: { name: 'Kendrick', shirt: '#33313A', legs: '#3F5E9E', badge: '#F08BA0', hair: '#8A5A2B' },
    kel: { name: 'Kellyn', shirt: '#BFE8D0', legs: '#F6C1D0', badge: '#F08BA0', hair: '#9A6535', tie: '#F3A6C0' },
  },
  items: {
    drumstick: { name: 'Palička', acc: 'paličku', art: ['strahov', 'sticks'], use: 'hit', dash: 'Palička! Chvíli praštíš do všeho, co ti stojí v cestě.', shot: 'Palička! Každá rána je dvojitá.', drums: 'Alan má paličku! Každá trefa dvakrát.' },
    boomerang: { name: 'Bumerang', acc: 'bumerang', art: ['aussie', 'boomerang'], use: 'throw', dash: 'Bumerang! Klepni na Hoď.', shot: 'Bumerang! Každá rána se vrací.', drums: 'Alan má bumerang! Každá trefa dvakrát.' },
  },
  // The things to find, as in the Polda games: one in every level but the last, kept in the bag. Each opens the level
  // after the one it is found in: that level waits at its lock (`lock` says what is shut) until the thing is taken out
  // of the bag and used on it. A level says where its thing is (`thing` in its scene): `at` [x, y] hidden somewhere
  // on its picture before it starts (tap it), `path` [x, y] lying on the way in a walk (walk into it), or `win`: it
  // comes with winning (the key under the last pair). The pictures are the 'loot' sheet (art/source/objects/P24).
  // One left behind is fetched from the lock: it lies there in that level's place, `at` or `path`, to be tapped
  // (game.js: Look), and the level is not played again for it.
  things: {
    klice: { name: 'Klíče od domu', lock: 'Dveře z domu jsou zamčené. Čím je otevřete?' },
    vizitka: { name: 'Vizitka kadeřnictví', lock: 'Kde je to kadeřnictví? Bez adresy ho nenajdete.' },
    klic: { name: 'Klíč od salonu', lock: 'Dveře salonu jsou zamčené.' },
    listky: { name: 'Vstupenky na koncert', lock: 'Na Strahov na koncert pustí jen se vstupenkou.' },
    propustka: { name: 'Propustka', lock: 'Brána stadionu je zavřená. Bez propustky ani krok.' },
    klicek: { name: 'Klíček od zkušebny', lock: 'Zkušebna je zamčená.' },
    trsatko: { name: 'Trsátko', lock: 'Kendrick nemá čím hrát na kytaru.' },
    letenky: { name: 'Letenky do Austrálie', lock: 'Do Austrálie se letí letadlem. Kde máte letenky?' },
    prkno: { name: 'Surfové prkno', lock: 'Na vlny se bez prkna nedá.' },
    dalekohled: { name: 'Dalekohled', lock: 'Koaly sedí vysoko ve stromech. Bez dalekohledu je neuvidíte.' },
    kruh: { name: 'Záchranný kruh', lock: 'K útesu se bez záchranného kruhu nevydávejte.' },
    plany: { name: 'Plány domu', lock: 'Jak má ten dům vypadat? Chybí plány.' },
    seznam: { name: 'Seznam nábytku', lock: 'Co všechno do bytu potřebujete? Chybí seznam.' },
    klicbyt: { name: 'Klíč od bytu', lock: 'Byt je zamčený.' },
    visacky: { name: 'Visačky na pódium', lock: 'Na pódium pustí jen s visačkou.' },
    // Ostrov, a story of its own: these open only each other's levels.
    receptar: { name: 'Pytlík cizrny', lock: 'Bez cizrny hummus neuděláte.' },   // the id stays 'receptar' so old saves still have it
    zastera: { name: 'Zástěra', lock: 'Do kuchyně se bez zástěry nechodí!' },
    skipas: { name: 'Skipas na Klínovec', lock: 'Na vlek na Klínovci pustí jen se skipasem.' },
    klicsklep: { name: 'Klíč od sklepa', lock: 'Dveře do sklepa jsou zamčené.' },
    kucharka: { name: 'Kuchařka prababi Marušky', lock: 'Jak se dělají chlebíčky? Chybí kuchařka.' },
    fotka: { name: 'Fotka z tábora', lock: 'Kde byl ten tábor? Bez staré fotky ho nenajdete.' },
    stetec: { name: 'Pradědův štětec', lock: 'Bez štětce se malovat nedá.' },
    zpevnik: { name: 'Zpěvník', lock: 'Alan čeká na náměstí. Bez zpěvníku nevíte, co hrát.' },
  },
  // People the story only remembers (they speak, or are spoken of, but are not rescued): their names for the lines.
  people: { vaclav: 'Praděda Václav', dalal: 'Prababi Dalal', maruska: 'Prababi Maruška' },
  // The dishes of both kitchens (play 'kitchen'): prababi Dalal's Lebanese ones and prababi Maruška's Czech ones.
  // `food`: what lies on a shelf or in a crate. Until there is a picture of it (a pose of the same name on a 'food'
  // sheet), it is drawn from `look`: [colour, shape], the shapes being round, pile, tomato, berry, lemon, leaf, long,
  // jar, bag, block, drop, flat, dough, meat, fish, bottle, bowl, loaf, disc, wedge, chive, bear, cone. `short`: a
  // shorter name, where a line lists several (a chlebíček's toppings).
  // `parts` (serve mode): what is made from one food out of a crate (`from`), by taking it through stations in order
  // (`steps`): by hand at a board, bowl, pound (a mortar, or a mallet for meat), roll or crumb; by itself in a pot, pan
  // or oven (which burn it if it is left there too long). `look` is its colour once ready, `name` what it is called. In one level no two parts on
  // the menu may come from the same crate.
  // `dishes`: what is ordered (serve: its parts, put together on one plate at the pass) and taught (learn): `with` goes
  // in (it is on the shelf with `not`, which does not; always 3 and 2), `also` what the steps use besides (shown on the
  // card, not on the shelf), `fact` one true line about it. `do` is the work, in order (Room.kitchen.steps): an entry is
  // a step for both ('bowl', or { k: 'bowl', ... }), or a pair [Kendrick's step, Kellyn's step] done at the same time
  // with two and one after the other alone. A step object: `k` the kind, `of` the food it works on (a list: one after
  // the other; default with[0]), `n` [alone, two] how much, `by` 'ken' or 'kel' (one child's own with two), `each` (with
  // two, one each: a slice each), `only: 'two'` (skipped alone), `tip` its words, `burnt` its words when left too long,
  // `look` a drawing of its own, `len` seconds of a cook bar, `turn` (fry: each piece turned once), `jar` (sprinkle: take
  // the right jar of the level's `jars` first), `pip` false (squeeze without a pip). `dips` the bowls a piece is dipped
  // in, in order (crumb). `lay`: a chlebíček, whose crumb step lays its `dips` on a slice of veka, one after another;
  // `top` all its layers, for its pictures (default `dips`). Dish-level `tip` (by kind) and `burnt` still work for a
  // dish written the old way (and `cook`: what goes into its pot, pan or oven, by station, when it is not `with[0]`).
  cookbook: {
    food: {
      cizrna: { name: 'cizrna', look: ['#E2C27A', 'pile'] }, tahini: { name: 'sezamová pasta', look: ['#C99A5B', 'jar'] },
      citron: { name: 'citron', look: ['#FFD43A', 'lemon'] }, petrzel: { name: 'petrželka', look: ['#1FA463', 'leaf'] },
      rajce: { name: 'rajče', look: ['#E0412F', 'tomato'] }, bulgur: { name: 'bulgur', look: ['#D9B26A', 'bag'] },
      chleb: { name: 'placka', look: ['#E6B873', 'flat'] }, okurka: { name: 'okurka', look: ['#4E9A3A', 'long'] },
      testo: { name: 'těsto', look: ['#F2DDB0', 'dough'] }, mouka: { name: 'mouka', look: ['#FFF8E7', 'bag'] },
      voda: { name: 'voda', look: ['#7CC6F2', 'drop'] }, drozdi: { name: 'droždí', look: ['#C9A46A', 'block'] },
      maso: { name: 'maso', look: ['#C4574A', 'meat'] }, cibule: { name: 'cibule', look: ['#E9D3A6', 'round'] },
      ryze: { name: 'rýže', look: ['#FFFDF5', 'bag'] }, skorice: { name: 'skořice', look: ['#8A5A2B', 'long'] },
      ryba: { name: 'ryba', look: ['#8A9AB0', 'fish'] }, jogurt: { name: 'jogurt', look: ['#FFFFFF', 'jar'] },
      sul: { name: 'sůl', look: ['#E8E8EE', 'jar'] }, olej: { name: 'olivový olej', look: ['#B8A33A', 'bottle'] },
      vejce: { name: 'vejce', look: ['#FFF1D6', 'round'] }, strouhanka: { name: 'strouhanka', look: ['#D9A441', 'bag'] },
      brambory: { name: 'brambory', look: ['#C99A5B', 'round'] }, mrkev: { name: 'mrkev', look: ['#E0862E', 'long'] },
      tvaroh: { name: 'tvaroh', look: ['#FFFDF5', 'block'] }, jahody: { name: 'jahody', look: ['#E2324A', 'berry'] },
      cukr: { name: 'cukr', look: ['#FFFFFF', 'bag'] }, mak: { name: 'mák', look: ['#3B3A55', 'bag'] },
      kakao: { name: 'kakao', look: ['#6B3F2A', 'jar'] }, orechy: { name: 'ořechy', look: ['#A4703A', 'pile'] },
      maslo: { name: 'máslo', look: ['#FFE58A', 'block'] }, mleko: { name: 'mléko', look: ['#F4F4FF', 'bottle'] },
      cokolada: { name: 'čokoláda', look: ['#5A3420', 'block'] }, banan: { name: 'banán', look: ['#FFE04A', 'long'] },
      kecup: { name: 'kečup', look: ['#D02A2A', 'bottle'] },          // the last three only ever as what does not belong
      // prababi Maruška's chlebíčky (vaclav-kuchyne); salat and pomazanka are also toppings, made earlier, laid on in `dips`
      veka: { name: 'veka', look: ['#E2B26A', 'loaf'] }, salat: { name: 'bramborový salát', look: ['#F0E2A0', 'bowl'] },
      pomazanka: { name: 'vajíčková pomazánka', look: ['#F6DD7A', 'bowl'] }, sunka: { name: 'šunka', look: ['#F2A0A8', 'meat'] },
      vysocina: { name: 'salám vysočina', short: 'salám', look: ['#B8434A', 'disc'] }, eidam: { name: 'eidam', look: ['#FFD45A', 'wedge'] },
      majoneza: { name: 'majonéza', look: ['#FFF6D8', 'jar'] }, pazitka: { name: 'pažitka', look: ['#3FA34D', 'chive'] },
      medvidci: { name: 'gumoví medvídci', look: ['#E2324A', 'bear'] }, zmrzlina: { name: 'zmrzlina', look: ['#F6B8D0', 'cone'] },   // these two never belong
      // the close-up kitchens: spices in their jars, the almonds, the gherkin from the jar
      sumak: { name: 'sumák', look: ['#7A2E3A', 'jar'] }, paprika: { name: 'sladká paprika', look: ['#C8442E', 'jar'] },
      mandle: { name: 'mandle', look: ['#E6C9A0', 'pile'] }, sterilka: { name: 'kyselá okurka', look: ['#6B7A2E', 'long'] },
    },
    parts: {
      hummus: { name: 'hummus', from: 'cizrna', steps: ['pound'], look: '#E2C27A' }, tabule: { name: 'tabule', from: 'petrzel', steps: ['board', 'bowl'], look: '#3DAA55' },
      chleb: { name: 'chleba', from: 'testo', steps: ['roll', 'oven'], look: '#E6B873' }, ryze: { name: 'rýže', from: 'ryze', steps: ['pot'], look: '#FFFDF5' },
      maso: { name: 'maso', from: 'maso', steps: ['pan'], look: '#8A4A32' },
      babovka: { name: 'bábovka', from: 'mouka', steps: ['bowl', 'oven'], look: '#B9783A' }, knedliky: { name: 'knedlíky', from: 'jahody', steps: ['roll', 'pot'], look: '#F4EEDC' },
      strudl: { name: 'štrúdl', from: 'mak', steps: ['pound', 'roll', 'oven'], look: '#D9A441' }, rizek: { name: 'řízek', from: 'maso', steps: ['pound', 'crumb', 'pan'], look: '#D99A3A' },
      salat: { name: 'salát', from: 'brambory', steps: ['pot', 'bowl'], look: '#F0E2A0' },
    },
    dishes: {
      hummus: { name: 'Hummus', parts: ['hummus'], learn: { with: ['cizrna', 'tahini', 'citron'], not: ['jahody', 'cokolada'], also: ['olej', 'paprika'],
        do: [
          [{ k: 'pot', of: 'cizrna', tip: 'Uvař cizrnu doměkka! Vytáhni ji, až bude ručička v zeleném.', burnt: 'Voda se vyvařila! Příště cizrnu vytáhni dřív.' },
           { k: 'squeeze', of: 'citron', tip: 'Vymačkej citron do misky! Klepej na něj.' }],
          { k: 'pound', of: 'cizrna', tip: 'Utluč cizrnu se sezamovou pastou a citronem! Ťuk, ťuk.' },
          { k: 'pour', of: 'olej', by: 'kel', look: 'well', tip: 'Nalij do hummusu olej! Drž prst na láhvi a pusť u čárky.' },
        ],
        fact: 'Cizrna se namočí přes noc a uvaří. Pak se utluče se sezamovou pastou.' } },
      tabule: { name: 'Tabule', parts: ['tabule'], learn: { with: ['petrzel', 'rajce', 'bulgur'], not: ['banan', 'cukr'], also: ['citron', 'olej'],
        do: [
          { k: 'board', of: 'petrzel', n: [16, 22], tip: 'Petrželku krájej hodně najemno! Klepej rychle na prkénko.' },
          [{ k: 'board', of: 'rajce', n: [8, 8], tip: 'Nakrájej rajče na kostičky! Klepej rychle na prkénko.' },
           { k: 'squeeze', of: 'citron', tip: 'Vymačkej citron na bulgur! Klepej na něj.' }],
          { k: 'pour', of: 'olej', by: 'kel', tip: 'Přilij olivový olej! Pusť, až bude u čárky.' },
          { k: 'bowl', tip: 'Všechno promíchej! Kruž prstem po míse dokola.' },
        ],
        fact: 'Tabule je salát a nejvíc je v něm petrželky. Krájí se hodně najemno.' } },
      fattus: { name: 'Fattúš', parts: ['fattus'], learn: { with: ['chleb', 'okurka', 'rajce'], not: ['cokolada', 'kakao'], also: ['citron', 'olej', 'sumak'],
        do: [
          [{ k: 'board', of: ['okurka', 'rajce'], tip: 'Nakrájej okurku a rajče na kousky! Klepej rychle na prkénko.' },
           { k: 'tear', of: 'chleb', tip: 'Natrhej placku na kousky! Táhni prstem dolů po čárce.' }],
          { k: 'fry', of: 'chleb', n: [4, 6], turn: true, tip: 'Opeč chleba na pánvi! Až kousek zezlátne, klepni a obrať ho.', burnt: 'Kousek chleba se spálil! Příště ho obrať dřív.' },
          [{ k: 'pour', of: 'olej', tip: 'Nalij do misky olivový olej! Pusť, až bude u čárky.' },
           { k: 'squeeze', of: 'citron', tip: 'Vymačkej do misky citron! Klepej na něj.' }],
          { k: 'sprinkle', of: 'sumak', jar: true, by: 'kel', n: [3, 3], tip: 'Posyp salát sumákem! Klepni na kolečka.' },
          { k: 'bowl', tip: 'Chleba až nakonec, ať křupe! Teď všechno promíchej dokola.' },
        ],
        fact: 'Fattúš se dělá ze včerejšího chleba. Opeče se na pánvi, aby křupal.' } },
      chleb: { name: 'Libanonský chléb', parts: ['chleb'], learn: { with: ['mouka', 'voda', 'drozdi'], not: ['kecup', 'jahody'],
        do: [
          { k: 'pour', of: 'voda', by: 'ken', tip: 'Nalij do mouky vlažnou vodu! Pusť, až bude u čárky.' },
          { k: 'knead', of: 'testo' },
          { k: 'rest', of: 'testo', tip: 'Těsto musí vykynout. Chvilku počkáme.' },
          { k: 'roll', of: 'testo', tip: 'Vyválej tenkou placku! Táhni prstem sem a tam.' },
          { k: 'oven', of: 'chleb', by: 'kel', look: 'puff', tip: 'Do horké trouby! Vytáhni placku, až se nafoukne jako balón.', burnt: 'Placka se spálila! Příště ji vytáhni dřív.' },
        ],
        fact: 'Je to tenká placka. V horké troubě se nafoukne jako balón.' } },
      kibbe: { name: 'Kibbe', parts: ['kibbe'], learn: { with: ['bulgur', 'maso', 'cibule'], not: ['banan', 'cukr'],
        do: [
          [{ k: 'board', of: 'cibule', tip: 'Nakrájej cibuli! Klepej rychle na prkénko.' },
           { k: 'pound', of: 'maso', n: [14, 14], tip: 'Utluč maso s bulgurem v hmoždíři! Ťuk, ťuk.' }],
          { k: 'fry', of: 'maso', n: [3, 4], turn: true, tip: 'Osmaž šišky! Až zhnědnou, klepni a obrať je.', burnt: 'Šiška se spálila! Příště ji obrať dřív.' },
        ],
        fact: 'Kibbe jsou šišky z bulguru a masa. Uvnitř je maso s cibulkou.' } },
      ryzesmasem: { name: 'Rýže s masem', parts: ['ryze', 'maso'], learn: { with: ['ryze', 'maso', 'mandle'], not: ['jahody', 'kakao'], also: ['cibule', 'skorice', 'voda'],
        do: [
          [{ k: 'pan', of: 'maso', tip: 'Osmaž maso s cibulkou! Až bude ručička v zeleném, klepni.', burnt: 'Maso se připálilo! Příště ho vytáhni dřív.' },
           { k: 'sprinkle', of: 'skorice', jar: true, n: [3, 3], tip: 'Okořeň maso skořicí! Klepni na kolečka.' }],
          { k: 'pour', of: 'voda', by: 'kel', look: 'fingers', tip: 'Zalij rýži vodou na dva prsty! Pusť, až voda zakryje prsty.' },
          [{ k: 'pot', of: 'ryze', look: 'lid', tip: 'Rýže se vaří pod pokličkou. Až bude ručička v zeleném, klepni.', burnt: 'Rýže se připálila! Příště ji vytáhni dřív.' },
           { k: 'pan', of: 'mandle', len: 5, tip: 'Opraž mandle! Rychle zezlátnou, tak je včas vytáhni.', burnt: 'Mandle zčernaly! Příště je vytáhni dřív.' }],
        ],
        fact: 'Rýže s masem voní skořicí. Navrch se sypou opražené mandle.' } },
      ryba: { name: 'Ryba', parts: ['ryba'], learn: { with: ['ryba', 'mouka', 'citron'], not: ['cokolada', 'banan'], also: ['sul'], dips: ['mouka'],
        do: [
          { k: 'sprinkle', of: 'sul', jar: true, by: 'kel', n: [3, 3], tip: 'Osol rybu! Klepni na kolečka.' },
          'crumb',
          { k: 'fry', of: 'ryba', n: [1, 1], turn: true, tip: 'Osmaž rybu! Až zezlátne, klepni a obrať ji.', burnt: 'Ryba se připálila! Příště ji obrať dřív.' },
          { k: 'squeeze', of: 'citron', by: 'kel', tip: 'Pokapej rybu citronem! Klepej na něj.' },
        ],
        fact: 'Libanon leží u moře. Ryba se osmaží a pokape citronem.' } },
      labne: { name: 'Labne', parts: ['labne'], learn: { with: ['jogurt', 'sul', 'olej'], not: ['kakao', 'jahody'],
        do: [
          { k: 'bowl', of: 'jogurt', tip: 'Vmíchej do jogurtu sůl! Kruž prstem po míse dokola.' },
          { k: 'rest', of: 'jogurt', look: 'drip', tip: 'Labne celou noc odkapává. Chvilku počkáme.' },
          { k: 'pour', of: 'olej', by: 'ken', tip: 'Pokapej labne olejem! Pusť, až bude u čárky.' },
        ],
        fact: 'Labne je jogurt, který celou noc odkapává. Je hustý jako sýr.' } },
      rizek: { name: 'Řízek', parts: ['rizek'], learn: { with: ['maso', 'vejce', 'strouhanka'], not: ['jahody', 'cukr'], do: ['pound', 'crumb', 'pan'], dips: ['mouka', 'vejce', 'strouhanka'], fact: 'Maso se naklepe a obalí v mouce, vejci a strouhance.' } },
      salat: { name: 'Bramborový salát', parts: ['salat'], learn: { with: ['brambory', 'mrkev', 'okurka'], not: ['cokolada', 'banan'], do: ['board', 'bowl'], fact: 'Na Štědrý večer se jí kapr nebo řízek s bramborovým salátem.' } },
      knedliky: { name: 'Ovocné knedlíky', parts: ['knedliky'], learn: { with: ['jahody', 'tvaroh', 'mouka'], not: ['kecup', 'cibule'], do: ['roll', 'pot'], fact: 'Ovoce se zabalí do těsta a uvaří. Knedlíky se sypou tvarohem s cukrem.' } },
      strudl: { name: 'Makový štrúdl', parts: ['strudl'], learn: { with: ['mak', 'mleko', 'cukr'], not: ['cibule', 'kecup'], do: ['pound', 'roll', 'oven'], fact: 'Mák se nejdřív umele. Pak se zabalí do těsta a upeče.' } },
      babovka: { name: 'Bábovka', parts: ['babovka'], learn: { with: ['mouka', 'vejce', 'kakao'], not: ['cibule', 'okurka'], do: ['bowl', 'oven'], fact: 'Mramorová bábovka je napůl světlá a napůl kakaová.' } },
      rohlicky: { name: 'Vanilkové rohlíčky', parts: ['rohlicky'], learn: { with: ['orechy', 'maslo', 'mouka'], not: ['cibule', 'kecup'], do: ['roll', 'oven'], fact: 'Vanilkové rohlíčky se pečou na Vánoce. Nakonec se obalí v cukru.' } },
      rizeksalat: { name: 'Řízek se salátem', parts: ['rizek', 'salat'] },                    // serve only: two parts on one plate
      // prababi Maruška's chlebíčky (vaclav-kuchyne, learn only): toppings laid on a slice of veka in order (`lay`)
      sunkovy: { name: 'Šunkový chlebíček', parts: ['sunkovy'], learn: { with: ['veka', 'salat', 'sunka'], not: ['jahody', 'cokolada'], also: ['sterilka'],
        do: [
          [{ k: 'slice', of: 'veka', look: 'diag', n: [3, 4], tip: 'Nakrájej veku našikmo! Táhni nožem po čárce.' },
           { k: 'slice', of: 'sterilka', n: [4, 5], tip: 'Nakrájej kyselou okurku na plátky! Táhni nožem po čárce.' }],
          { k: 'spread', of: 'salat', each: true, tip: 'Rozetři na chleba salát! Jezdi lžící, ať je všude.' },
          'crumb',
        ],
        dips: ['sunka', 'sterilka'], top: ['salat', 'sunka', 'sterilka'], lay: true,
        fact: 'Chlebíčky prý vymysleli v jedné pražské lahůdkárně před víc než sto lety.' } },
      vajickovy: { name: 'Vajíčkový chlebíček', parts: ['vajickovy'], learn: { with: ['vejce', 'majoneza', 'pazitka'], not: ['banan', 'kakao'],
        do: [
          [{ k: 'pot', of: 'vejce', tip: 'Vajíčka do hrnce! Vytáhni je, až bude ručička v zeleném.', burnt: 'Vajíčka se převařila! Příště je vytáhni dřív.' },
           { k: 'board', of: 'pazitka', n: [8, 8], only: 'two', tip: 'Nasekej pažitku najemno! Klepej rychle na prkénko.' }],
          { k: 'peel', of: 'vejce', each: true, tip: 'Oloupej vajíčko! Ťukni na něj a pak stahuj skořápku.' },
          [{ k: 'slice', of: 'vejce', look: 'harfa', n: [2, 2], tip: 'Nakrájej dvě vajíčka na kolečka! Stáhni kráječ dolů.' },
           { k: 'pound', of: 'vejce', look: 'fork', n: [10, 10], tip: 'Rozmačkej vajíčka vidličkou s majonézou! Ťuk, ťuk.' }],
          { k: 'spread', of: 'pomazanka', each: true, tip: 'Namaž pomazánku na chleba! Jezdi nožem, ať je všude.' },
          'crumb',
        ],
        dips: ['vejce', 'pazitka'], top: ['pomazanka', 'vejce', 'pazitka'], lay: true,
        fact: 'Vajíčka se vaří natvrdo asi deset minut. Pak se oloupou a rozmačkají.' } },
      syrovy: { name: 'Sýrový chlebíček', parts: ['syrovy'], learn: { with: ['eidam', 'maslo', 'rajce'], not: ['medvidci', 'banan'],
        do: [
          { k: 'spread', of: 'maslo', each: true, tip: 'Namaž chleba máslem! Jezdi nožem, ať je všude.' },
          [{ k: 'slice', of: 'eidam', n: [4, 4], tip: 'Nakrájej sýr na plátky! Táhni nožem po čárce.' },
           { k: 'slice', of: 'rajce', n: [2, 2], tip: 'Nakrájej rajče na kolečka! Táhni nožem po čárce.' }],
          'crumb',
        ],
        dips: ['eidam', 'rajce'], top: ['maslo', 'eidam', 'rajce'], lay: true,
        fact: 'Eidam se jmenuje podle městečka Edam v Holandsku.' } },
      salamovy: { name: 'Salámový chlebíček', parts: ['salamovy'], learn: { with: ['vysocina', 'vejce', 'sterilka'], not: ['zmrzlina', 'cokolada'], also: ['salat'],
        do: [
          [{ k: 'slice', of: 'sterilka', look: 'fan', n: [3, 3], tip: 'Udělej z okurky vějířek! Krájej jen po červenou čárku.' },
           { k: 'slice', of: 'vysocina', n: [3, 3], tip: 'Nakrájej salám na kolečka! Táhni nožem po čárce.' }],
          { k: 'spread', of: 'salat', each: true, tip: 'Rozetři na chleba salát! Jezdi lžící, ať je všude.' },
          'crumb',
        ],
        dips: ['vysocina', 'vejce', 'sterilka'], top: ['salat', 'vysocina', 'vejce', 'sterilka'], lay: true,
        fact: 'Salám vysočina poprvé udělali v jedné vesnici na Vysočině.' } },
      sevsim: { name: 'Chlebíček se vším', parts: ['sevsim'], learn: { with: ['sunka', 'eidam', 'vejce'], not: ['medvidci', 'zmrzlina'], also: ['salat', 'sterilka', 'majoneza'],
        do: [
          { k: 'spread', of: 'salat', each: true, tip: 'Rozetři na chleba salát! Jezdi lžící, ať je všude.' },
          'crumb',
          { k: 'sprinkle', of: 'majoneza', look: 'mayo', n: [3, 6], tip: 'Ozdob chlebíček kopečky majonézy! Klepni na kolečka.' },
          { k: 'move', look: 'tray', tip: 'Všechny chlebíčky na slavnostní tác! Přetáhni je tam.' },
        ],
        dips: ['sunka', 'eidam', 'vejce', 'sterilka'], top: ['salat', 'sunka', 'eidam', 'vejce', 'sterilka', 'majoneza'], lay: true,
        fact: 'Chlebíčky se dělají na oslavy, na Vánoce i na Silvestra.' } },
    },
  },
  // Czechia, close up: Prague under the glass (tapping anywhere on the glass opens it), and Ostrov.
  map: {
    bg: 'czech-map', name: 'Česko',
    pins: [
      { region: 'praha', at: [96, 208], label: 'below', glass: [96, 202, 52] },
      { region: 'ostrov', at: [29, 65], label: 'below' },
    ],
  },
  planet: {
    bg: 'world-map',
    pins: [
      { name: 'Česko', at: [198, 52], map: true },          // zooms in to the map of Czechia
      { name: 'Austrálie', at: [352, 145], region: 'australia' },
      { name: 'Kypr', at: [215, 69], later: ['kypr'] },
      { name: 'Libanon', at: [228, 73], later: ['libanon'] },
      { name: 'Thajsko', at: [290, 93], later: ['thajsko'] },
    ],
  },
  // The maps the levels are picked on. `up` is the map one goes back out to; `later` puts places that are not
  // open yet on the map, locked.
  regions: {
    praha: { name: 'Praha', bg: 'praha-map', up: 'map', later: [{ id: 'zimni', at: [156, 94], label: 'below' }] },
    australia: { name: 'Austrálie', bg: 'australia-map', up: 'planet' },
    // Babi Monika's corner of Czechia, in winter (tools/maps.py: ostrov). It opens on Christmas Day at 8 in the
    // morning, Prague time (7:00 UTC): until then the room keeps all its levels shut and its pin on the map of Czechia
    // is a Christmas tree counting down; at that moment it opens on both phones, and its first level is new whatever
    // has been played before. Its places are a story of their own (see `opens` below).
    ostrov: { name: 'Ostrov', bg: 'ostrov-map', up: 'map', opens: '2026-12-25T07:00:00Z', xmas: true },
  },
  // Places that will open later. They show on the maps, locked, with their names. To open one, give it scenes
  // and move it into `places` (and on its pin from `later` to `place`, or `places` on the planet).
  // `opens` makes a place wait for its moment, on the room's clock: its pin counts down to it, and `xmas` makes the
  // pin a Christmas tree till Tři králové. Here, with no levels yet, it only counts down. Put on a region in `regions`
  // (or on a place), the room also keeps every level there shut until that moment, and then its first level is new
  // whatever has been played before: so the region can go live early and open by itself on both phones (Ostrov).
  later: [
    { id: 'zimni', name: 'Zimní stadion', area: 'Praha 7' },
    { id: 'kypr', name: 'Kypr' },
    { id: 'libanon', name: 'Libanon' },
    { id: 'thajsko', name: 'Thajsko' },
  ],
  places: [
    // Home in Praha 5: someone is missing, and somebody has locked the kids in. The trail leads down the street.
    {
      id: 'domov', name: 'Domov', area: 'Praha 5', region: 'praha',
      saves: [],
      look: { sky: '#8FD3F4', far: '#F2C078', far2: '#E7A6B5', ground: '#A39B96', line: '#7A6F6A' },
      scenes: [
        { id: 'praha-home', name: 'Doma', at: [22, 234], label: 'below', bg: 'praha-home', play: 'shoot', code: 'ZAMEK', thing: { id: 'klice', at: [166, 122] },
          shoot: { need: 16, every: 1.5, fast: 1.0, stay: 3.4, sway: 2, gold: [96, 104], target: 'zámek',   // padlocks on the lamp, the three portraits, the shelves and baskets, the sofa, the TV and its cabinet
            spots: [[96, 30], [60, 76], [94, 76], [128, 76], [9, 46], [8, 112], [70, 138], [126, 142], [176, 110], [168, 42], [180, 74], [178, 162]] },
          talk: [['', 'Doma je divné ticho. Někdo tu chybí…'], ['', 'A někdo vás zamkl! Na dveřích, na skříních, všude visí zámky.'], ['hero', 'Ty zámky sestřelím!']] },
        // A walk down the street to the salon (play 'platform', see Room.course.platform): ◀ ▶ walk, Skok, Hoď.
        // blocks [x, width, height, kind] stand on the pavement and can be climbed; foes [kind, from, to, height,
        // speed, every]; items [kind, x, height]. Heights are above the pavement, in game pixels. Flyers swoop 12 up and
        // down, and fly 60 above whatever is under them: they only catch someone who jumps into them.
        { id: 'praha-street', name: 'Ulice', at: [52, 250], label: 'right', bg: 'praha-street', scroll: true, play: 'platform', music: 'street', code: 'HOLUB', thing: { id: 'vizitka', path: [2040, 4] },
          // More up than along: an awning, scaffolding up to a builders' fence (the only way over it), a tram shelter's
          // roof, balconies. And two places for the two of them together: the garages (too high to jump: one climbs onto
          // the other's head and jumps up, then holds a hand down to pull the other up) and a house wall too high even
          // for that, with a ladder lying in the street to carry to it together. The comb lies on the garages, the hair
          // clip on top of the house.
          platform: { length: 2640, goal: 2552, gate: 'salon',
            blocks: [[170, 40, 13, 'bench'], [330, 30, 28, 'bin'], [470, 50, 24, 'car1'], [700, 18, 74, 'fence'],
              [880, 30, 28, 'bin'], [1010, 60, 24, 'car2'], [1160, 104, 88, 'garage'],
              [1330, 40, 13, 'bench'], [1456, 50, 24, 'car1'], [1560, 48, 26, 'wall'], [1820, 70, 112, 'house'],
              [1960, 40, 13, 'bench'], [2080, 60, 24, 'car2'], [2200, 30, 28, 'bin'], [2330, 50, 24, 'car1'], [2470, 48, 26, 'wall']],
            ledges: [[244, 44, 46, 'awning'], [560, 56, 26, 'plank'], [612, 56, 50, 'plank'], [664, 40, 74, 'plank'], [900, 46, 50, 'roof'],
              [1380, 32, 44, 'balcony'], [1420, 32, 70, 'balcony'], [1990, 40, 48, 'awning'], [2140, 40, 52, 'awning'], [2256, 40, 70, 'balcony']],
            heavy: [['ladder', 1680, 1790, 'ramp']],
            foes: [['pigeon', 90, 150, 0, 14], ['pigeon', 230, 310, 0, 18], ['puddle', 400], ['pigeon', 476, 514, 24, 12],
              ['flyer', 760, 860, 44, 24], ['pigeon', 940, 1000, 0, 20], ['flyer', 1040, 1130, 84, 24],
              ['pigeon', 1300, 1440, 0, 22], ['flyer', 1520, 1600, 90, 26], ['pigeon', 1606, 1636, 0, 16],
              ['flyer', 2050, 2120, 84, 28], ['pigeon', 2010, 2070, 0, 24], ['puddle', 2160], ['pigeon', 2240, 2320, 0, 26],
              ['flyer', 2330, 2440, 92, 30], ['pigeon', 2416, 2462, 0, 28], ['pigeon', 2520, 2550, 0, 20]],
            items: [['coin', 178, 30], ['coin', 190, 30], ['coin', 202, 30], ['coin', 256, 56], ['coin', 266, 56], ['coin', 276, 56], ['coin', 345, 46],
              ['coin', 480, 40], ['coin', 495, 40], ['coin', 510, 40], ['coin', 578, 36], ['coin', 592, 36], ['coin', 630, 60], ['coin', 645, 60],
              ['heart', 680, 86], ['coin', 709, 86], ['coin', 912, 60], ['coin', 924, 60], ['coin', 936, 60], ['coin', 1025, 40], ['coin', 1040, 40], ['coin', 1055, 40],
              ['coin', 1180, 98], ['coin', 1195, 98], ['coin', 1210, 98], ['comb', 1236, 100], ['coin', 1252, 98],
              ['coin', 1345, 30], ['coin', 1395, 54], ['coin', 1436, 80], ['coin', 1468, 40], ['coin', 1483, 40], ['coin', 1584, 44],
              ['coin', 1836, 122], ['clip', 1856, 124], ['coin', 1876, 122], ['heart', 1975, 30],
              ['coin', 2002, 58], ['coin', 2016, 58], ['coin', 2095, 40], ['coin', 2110, 40], ['coin', 2152, 62], ['coin', 2166, 62], ['coin', 2215, 46],
              ['coin', 2270, 80], ['coin', 2282, 80], ['coin', 2345, 40], ['coin', 2360, 40], ['coin', 2494, 44], ['coin', 2515, 10], ['coin', 2535, 10]] },
          talk: [['', 'Venku na chodníku leží hřeben a kousek dál sponka do vlasů. Stopa vede ulicí!'], ['', 'Šipkami jdeš, Skok skáče, Hoď hází. Na holuby skoč, nebo je traf!'],
            ['', ['Kam je moc vysoko, tam si pomozte: jeden vyleze druhému na hlavu a nahoře podá ruku.', 'Kam je moc vysoko, tam najdeš bednu. A kde nestačí ani ta, přines žebřík.']]] },
      ],
      done: [['', 'Stopa končí před kadeřnictvím. Najdete ho na mapě.']],
    },
    // The salon, also in Praha 5: locked, and the key is under the pexeso cards. Inside, someone is waiting.
    {
      id: 'kadernictvi', name: 'Kadeřnictví', area: 'Praha 5', region: 'praha',
      saves: [{ id: 'leila', name: 'Mamka' }],           // Leila on the character sheet; in the game she is Mamka
      look: { sky: '#8FD3F4', far: '#F2C078', far2: '#E7A6B5', ground: '#A39B96', line: '#7A6F6A' },
      scenes: [
        { id: 'praha-door', name: 'Před salonem', at: [62, 284], label: 'right', bg: 'praha-door', play: 'memory', code: 'KLIC',
          thing: { id: 'klic', win: true },
          memory: { pairs: 8, miss: 10, key: true, won: 'A pod poslední dvojicí byl klíč od salonu. Šup s ním do batohu!',
            faces: [['salonkit', 'scissors', 'Nůžky'], ['salonkit', 'comb', 'Hřeben'], ['salonkit', 'brush', 'Kartáč'], ['salonkit', 'dryer', 'Fén'], ['salonkit', 'spray', 'Lak na vlasy'], ['salonkit', 'dye', 'Barva'], ['salonkit', 'curlers', 'Natáčky'], ['salonkit', 'mirror', 'Zrcátko']] },
          talk: [['', 'Kadeřnictví je zamčené. Na dveřích visí cedulka: Klíč dostane, kdo najde všechny dvojice.'], ['', 'Na lavičce před dveřmi leží kartičky. Samé kadeřnické věci.'], ['hero', 'Pexeso! Jeden otočí první kartičku, druhý k ní hledá dvojici.']] },
        // From here on she is found: the salon is full and she cannot get away until every customer is done.
        { id: 'praha-salon', name: 'V salonu', at: [44, 262], label: 'right', bg: 'praha-salon', play: 'salon', code: 'NUZKY', thing: { id: 'listky', at: [96, 104] }, cast: ['leila'],
          salon: {
            seconds: 180, need: 7, patience: 36, every: [11, 15],
            // along the back wall: the basin, the picture's own two chairs at the mirrors (cutting, dyeing) and the dryer;
            // `chair` means the picture already has it. The till stands in front. `side` is where the hairdresser stands.
            stations: [{ k: 'wash', x: 18, y: 142, side: 20 }, { k: 'cut', x: 58, y: 142, chair: true, side: 20 }, { k: 'dye', x: 133, y: 142, chair: true, side: -20 },
              { k: 'dry', x: 174, y: 142, side: -36 }, { k: 'pay', x: 120, y: 262, side: -18 }],
            work: { wash: 3, cut: 4, dye: 4, dry: 3, pay: 1.2 },
            orders: [['cut', 'pay'], ['wash', 'cut', 'dry', 'pay'], ['wash', 'dye', 'dry', 'pay'], ['wash', 'cut', 'dye', 'dry', 'pay'], ['wash', 'dry', 'pay']],
          },
          talk: [['', 'Klíč pasuje! Uvnitř je plno. Zákazníci čekají až ke dveřím a kadeřnice nestíhá.'], ['leila', 'Konečně! Dokud tu někdo čeká, nemůžu odejít.'], ['leila', 'Umýt, ostříhat, obarvit, vyfoukat a nakonec zaplatit. Hurá do práce!']] },
      ],
      done: [['leila', 'Děkuju! A teď už mi tu NELÍTEJTE!']],
    },
    {
      id: 'praha6', name: 'Strahov', area: 'Praha 6', region: 'praha',
      saves: [{ id: 'alan', name: 'Alan' }],
      look: { sky: '#BFE3F2', far: '#A9A6A0', far2: '#8A9A72', ground: '#7FAE66', line: '#5C8650' },
      scenes: [
        // Up the hill to the stadium, on foot: stone stairs with cones rolling down them, crows overhead, and the drumstick.
        { id: 'strahov-hill', name: 'Do kopce', at: [40, 196], label: 'right', bg: 'strahov-hill', scroll: true, play: 'platform', music: 'street', code: 'SISKA', thing: { id: 'propustka', path: [2140, 4] }, pickup: 'drumstick',
          platform: { length: 2640, goal: 2552, gate: 'stadium',
            // Terraces of stone (any size), boulders, piles of logs (P18), branches to jump up onto. Two places for the two of
            // them together: a brook too wide to jump, with a log lying by it to carry and lay across, and a rock face too
            // high to jump (one on the other's head, then a hand down; alone, a crate) with notes on top.
            blocks: [[260, 380, 8, 'stones'], [300, 340, 16, 'stones'], [340, 300, 24, 'stones'], [470, 30, 46, 'boulder'],
              [760, 40, 22, 'logs'], [860, 360, 8, 'stones'], [900, 320, 16, 'stones'], [940, 280, 24, 'stones'], [980, 240, 32, 'stones'], [1080, 40, 54, 'logs'],
              [1500, 30, 22, 'boulder'], [1640, 110, 92, 'cliff'], [1750, 56, 60, 'stones'], [1806, 50, 30, 'stones'],
              [2040, 40, 22, 'logs'], [2200, 40, 13, 'bench'], [2330, 30, 22, 'boulder'], [2440, 40, 22, 'logs']],
            ledges: [[150, 40, 44, 'branch'], [600, 36, 58, 'branchl'], [1130, 40, 84, 'branch'], [1960, 36, 40, 'branch'], [2090, 36, 64, 'branchl'], [2260, 40, 48, 'branch']],
            streams: [[1370, 1434]],
            heavy: [['log', 1290, 1340, 'bridge']],
            foes: [['crow', 200, 330, 60, 24], ['cone', 240, 636, 0, 40, 4.4], ['crow', 660, 744, 44, 24],
              ['crow', 700, 860, 60, 28], ['cone', 840, 1216, 0, 44, 3.8], ['crow', 940, 1040, 92, 30], ['pigeon', 1440, 1490, 0, 22],
              ['crow', 1380, 1520, 64, 30], ['cone', 1870, 2030, 0, 46, 3.4], ['crow', 1874, 1942, 44, 22], ['crow', 1770, 1880, 132, 32], ['pigeon', 1900, 2030, 0, 26],
              ['crow', 2145, 2200, 60, 32], ['cone', 2100, 2490, 0, 48, 3.2], ['crow', 2320, 2400, 60, 34], ['pigeon', 2370, 2430, 0, 28], ['crow', 2400, 2540, 60, 36]],
            items: [['note', 158, 56], ['note', 172, 56], ['note', 370, 40], ['note', 390, 40], ['note', 410, 40], ['pickup', 485, 62], ['note', 560, 40],
              ['note', 580, 40], ['note', 610, 70], ['note', 626, 70], ['note', 700, 12], ['note', 720, 12], ['note', 780, 36], ['note', 1000, 48], ['note', 1020, 48], ['note', 1040, 48],
              ['note', 1100, 68], ['note', 1140, 96], ['note', 1156, 96], ['note', 1190, 44], ['heart', 1250, 14], ['note', 1390, 16], ['note', 1412, 16], ['note', 1515, 34],
              ['note', 1670, 104], ['note', 1700, 104], ['note', 1730, 104], ['note', 1778, 72], ['note', 1830, 42], ['note', 1966, 52], ['note', 1982, 52],
              ['heart', 2060, 36], ['note', 2100, 76], ['note', 2116, 76], ['note', 2215, 28], ['note', 2270, 60], ['note', 2345, 36], ['note', 2460, 36], ['note', 2500, 12]] },
          talk: [['', 'Z kopce nad městem někdo volá o pomoc.'], ['', 'Nahoru se musí pěšky. Pozor na šišky a vrány!'], ['', 'Když najdeš paličku, chvíli smeteš všechno v cestě.'],
            ['', ['Přes potok postavte most z klády. Je těžká, neste ji spolu, každý za jeden konec.', 'Přes potok postav most z klády. Je těžká, ale uneseš ji.']]] },
        { id: 'strahov-gate', name: 'Brána stadionu', at: [62, 149], label: 'below', bg: 'strahov-gate', play: 'shoot', code: 'BRANA', thing: { id: 'klicek', at: [126, 176] },
          shoot: { need: 16, every: 1.3, fast: 0.85, stay: 3.2, sway: 3, gold: [96, 132], target: 'zámek',   // padlocks on the gates under the stands, the stair railing and the rail above
            spots: [[52, 186], [70, 186], [88, 186], [106, 186], [124, 186], [140, 186], [164, 160], [180, 150], [120, 150], [96, 152]] },
          talk: [['', 'Velký strahovský stadion. Všechny vchody jsou zavřené a na mřížích visí zámky.']] },
        // From here on he is found: he shows the rhythm, and at the concert he plays along.
        { id: 'strahov-drums', name: 'Zkušebna', at: [18, 136], label: 'below', bg: 'strahov-drums', play: 'echo', code: 'BUBEN', thing: { id: 'trsatko', at: [22, 136] }, cast: ['alan'],
          // 2 strokes, then one more each round up to 7; a drum lights up as a hint after `hint` seconds of waiting
          echo: { rounds: 6, first: 2, beat: 0.62, hint: { first: 1, ken: 3, kel: 2 } },
          talk: [['', 'Pod tribunou je zkušebna. A v ní někdo bubnuje!'], ['alan', 'Večer hraju na stadionu a kapela nikde. Zahrajete to se mnou?'], ['alan', 'Nejdřív zkouška. Já zahraju, vy to po mně zopakujete. A pokaždé přidám jeden úder.']] },
        // The band plays a song of its own: Alan the drums, Kendrick the guitar, Kellyn the bass.
        { id: 'strahov-concert', name: 'Koncert', at: [42, 125], label: 'right', bg: 'strahov-concert', play: 'drums', code: 'PODIUM', thing: { id: 'letenky', at: [16, 132] }, pickup: 'drumstick', cast: ['alan'],
          drums: { pass: 0.6, passKel: 0.55, lanes: { ken: 5, kel: 2 }, song: {   // the share of the notes that wins (Kellyn alone a little less); Kellyn's easy bass has two notes a phrase: two lanes
            // "Hrajeme spolu!" in C major. The hook is Kendrick's rising "la la do, ti ti re, do do mi" over F G C G:
            // heard slowly in the intro, plainly in the first chorus, with quick answers in the second and once more
            // at the end. Kellyn's easy bass (played when they are two) is only the root of each chord: once a bar,
            // then twice, then every beat. Her full bass (played alone) adds fifths, octaves and walks into each chord.
            title: 'Hrajeme spolu!', bpm: 104, beats: 96,
            // [beat, what the section is, what is cheered as it comes]
            sections: [[0, 'Intro'], [16, 'Sloka'], [32, 'Refrén', 'Refrén!'], [48, 'Sloka 2', 'Teď víc not!'], [64, 'Refrén 2', 'Refrén!'], [80, 'Ještě jednou!', 'Ještě jednou!'], [88, 'Finále', 'Finále!']],
            big: 80,                                      // from the last chorus on, a note on a bar's first beat sends the kids up in the air
            // Lead sheets, bar by bar: a note and its octave, and its length in beats when it is not one.
            guitar: 'A4:2 C5:2 | B4:2 D5:2 | C5:2 E5:2 | D5:2 G4:2 |' +
              'E4 G4 C5 G4 | A4 G4 E4:2 | F4 A4 C5 A4 | B4 A4 G4:2 |' +
              'A4 A4 C5:2 | B4 B4 D5:2 | C5 C5 E5:2 | D5:2 B4 G4 |' +
              'E4 G4 C5:.5 D5:.5 C5:.5 G4:.5 | A4 G4 E4 D4:.5 E4:.5 | F4 A4 C5:.5 D5:.5 C5:.5 A4:.5 | B4 A4 G4:1.5 G4:.5 |' +
              'A4 A4 C5 D5:.5 C5:.5 | B4 B4 D5 E5:.5 D5:.5 | C5 C5 E5 G5 | E5:1.5 D5:.5 C5 B4:.5 G4:.5 |' +
              'A4 A4 C5 D5:.5 C5:.5 | B4 B4 D5 E5:.5 D5:.5 | C5:.5 D5:.5 E5:.5 F5:.5 G5 E5:.5 C5:.5 | D5:.5 E5:.5 D5:.5 B4:.5 G4:.5 A4:.5 B4:.5 D5:.5 |' +
              'C5:4 |',
            bass: 'F2:2 C3:2 | G2:2 D3:2 | C3:2 G2:2 | G2:2 B2:2 |' +
              'C3:2 G2 C3 | A2:2 E2 G2 | F2:2 C3 A2 | G2 G2 D2 E2 |' +
              'F2 F2 C3 F2 | G2 G2 D3 B2 | C3 C3 G2 A2 | G2 G2 D2 B1 |' +
              'C2 C3 G2:.5 G2:.5 C3 | A1 A2 E2 G2 | F1 F2 C2:.5 C2:.5 F2 | G1 G2 D2 E2 |' +
              'F2 F2:.5 F2:.5 C3 F2 | G2 G2:.5 G2:.5 D3 G2:.5 B2:.5 | C3 C3:.5 C3:.5 G2 C3:.5 B2:.5 | A2 A2:.5 A2:.5 E2 G2 |' +
              'F2 F2:.5 F2:.5 C3 F2 | G2 G2:.5 G2:.5 D2 G1:.5 B1:.5 | C2:.5 C2:.5 E2:.5 E2:.5 G2:.5 G2:.5 C3:.5 C3:.5 | G2:.5 G2:.5 F2:.5 F2:.5 D2:.5 D2:.5 B1:.5 B1:.5 |' +
              'C2:4 |',
            easy: 'F2:4 | G2:4 | C3:4 | G2:4 |' +
              'C3:2 C3:2 | A2:2 A2:2 | F2:2 F2:2 | G2:2 G2:2 |' +
              'F2:2 F2:2 | G2:2 G2:2 | C3:2 C3:2 | G2:2 G2:2 |' +
              'C3 C3 C3 C3 | A2 A2 A2 A2 | F2 F2 F2 F2 | G2 G2 G2 G2 |' +
              'F2 F2 F2 F2 | G2 G2 G2 G2 | C3 C3 C3 C3 | A2 A2 A2 A2 |' +
              'F2 F2 F2 F2 | G2 G2 G2 G2 | C3 C3 C3 C3 | G2 G2 G2 G2 |' +
              'C2:4 |',
            // Alan's kit, bar by bar: where in the bar (beats) and what is hit there: k kick, s snare, h hi-hat, t tom, c crash.
            drums: '0:khc 1:h 2:sh 3:h | 0:kh 1:h 2:sh 3:h 3.5:k |' +
              '0:kh 1:h 2:sh 3:h | 0:kh 1:h 2:s 3:t 3.5:t |' +
              '0:khc .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:t 3.5:t |' +
              '0:khc .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:khc .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:s 3.5:t 3.75:t |' +
              '0:khc .5:h 1:sh 1.5:kh 2:kh 2.5:h 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:h 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:h 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:h 3:s 3.25:s 3.5:t 3.75:t |' +
              '0:khc .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:khc .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:t 3.25:t 3.5:t 3.75:t |' +
              '0:khc .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:s 3.5:t 3.75:t |' +
              '0:kc .5:s 1:s 1.5:s 2:ks 2.5:s 3:s 3.5:s | 0:kt .5:t 1:t 1.5:t 2:kt 2.5:t 3:s 3.25:s 3.5:s 3.75:s |' +
              '0:kc |',
          } },
          say: { won: ['Stadion zpívá s vámi!', 'Takový koncert tu dlouho nebyl.'] },
          talk: [['', 'Stadion je plný. Světla, pódium a vy tři.'], ['alan', 'Bubny nechte mně. Kendricku, ty vezmi kytaru. Kellyn, ty basu!'],
            ['alan', 'Naše písnička se jmenuje Hrajeme spolu. Hrajte noty, až dojedou na čáru. Raz, dva, tři, čtyři!']] },
      ],
      done: [['alan', 'To byl koncert! Díky, parťáci.']],
    },
    {
      id: 'australia', name: 'Austrálie', region: 'australia',
      saves: [{ id: 'sami', name: 'Sami' }, { id: 'zofia', name: 'Žofia' }],
      look: { sky: '#FFE2B0', far: '#D9622B', far2: '#C98A4B', ground: '#F5D7A1', line: '#D9A441' },
      scenes: [
        // Bondi Beach on foot (play 'platform', like Ulice): the torn message from a bottle lies about the sand in pieces
        // ('scrap' items, picked up by touching them), on top of things and, twice, under a seagull that swoops down and
        // takes it as somebody comes near (the item's fourth field is where it then flies to and fro, [from, to], round where it lay, so it stays in sight); hit
        // the gull, or jump into it, and it lets go. `note`: the message, filled in on the torn note under the bar; `torn`
        // says how many of its letters each piece holds, in the order the pieces lie; the rest is in the bottle at the
        // end, on top of the rocks (the goal, `gate: 'bottle'`), which opens once every piece is found and everyone still
        // walking stands at it. `waves`: now and then a wave floods the sand (room.js: course.wave), seen coming for a
        // few seconds; whoever is still standing on the sand is washed back a little and soaked (no heart is lost).
        // The first comes when somebody reaches `from` (the first big sandcastle) or `first` seconds in.
        // Things to climb (art/source/objects/P23, the 'bondi' sheet): a small sandcastle 14 high, a big one (two towers
        // 26, the wall between 15), rocks 21 (stacked at the end), a cool box 17, the lifeguard's chair 37 (with a cool
        // box in front to climb it by), a boat 19. `springs`: a beach umbrella to bounce on [x, width, top]. Crabs
        // ['crab', from, to, 0, speed, every] scuttle to and fro and every `every` seconds dig in for a moment, eyes out;
        // jellyfish ['jelly', x] lie on the sand, to be jumped over (never where a jump off something high comes down).
        // Shells are the coins; an arc of them over a jellyfish shows the jump. No step is taller than 23.
        { id: 'australia-beach', name: 'Pláž Bondi', at: [120, 244], label: 'below', bg: 'bondi-walk', scroll: true, play: 'platform', music: 'street', code: 'LAHEV', thing: { id: 'prkno', path: [790, 4] }, ground: 230,
          platform: { length: 2720, goal: 2590, gate: 'bottle', forgiving: true,
            note: { text: 'POMOC! JSME NA|SKÁLE ZA ÚTESEM', torn: [2, 2, 2, 2, 2, 2, 2, 3], won: 'Na vzkazu stojí: „Pomoc! Jsme na skále za útesem.“' },
            waves: { from: 228, first: 22, every: [14, 13, 12, 11, 10, 10, 9], warn: [3.6, 2.8] },
            blocks: [[176, 14, 14, 'castle2'], [262, 34, 26, 'castle'], [430, 14, 14, 'castle2'], [520, 26, 21, 'rocks'], [700, 20, 17, 'esky'],
              [850, 34, 26, 'castle'], [1000, 14, 14, 'castle2'], [1180, 14, 14, 'castle2'], [1290, 20, 17, 'esky'], [1310, 20, 37, 'chair'],
              [1450, 50, 19, 'boat'], [1650, 26, 21, 'rocks'], [1760, 70, 84, 'bigrock'], [1880, 14, 14, 'castle2'], [1960, 34, 26, 'castle'],
              [2270, 26, 21, 'rocks'], [2420, 14, 14, 'castle2'],
              [2530, 26, 21, 'rocks'], [2556, 30, 21, 'rocks'], [2556, 30, 42, 'rocks'], [2586, 34, 21, 'rocks'], [2586, 34, 42, 'rocks'], [2620, 26, 21, 'rocks']],
            springs: [[1600, 34, 38]],
            // Two places for the two of them: a big rock too high to jump (one on the other's head, a hand down; alone, a
            // crate), with a piece of the message on top, and a channel of sea across the sand, with driftwood to lay over it.
            ledges: [[1336, 44, 62, 'deck']],
            streams: [[2160, 2224, 'channel']],
            heavy: [['log', 2075, 2130, 'bridge']],
            foes: [['flyer', 900, 980, 44, 24], ['crab', 326, 400, 0, 12], ['jelly', 632], ['crab', 750, 820, 0, 16, 4], ['jelly', 1100], ['crab', 1210, 1270, 0, 18, 3.5],
              ['crab', 1530, 1580, 0, 20, 3], ['jelly', 1716], ['crab', 1898, 1952, 0, 22, 3], ['jelly', 2262],
              ['crab', 2320, 2390, 0, 22, 2.6], ['crab', 2450, 2510, 0, 20]],
            items: [['shell', 64, 8], ['shell', 78, 8], ['shell', 92, 8], ['scrap', 124, 2], ['scrap', 183, 16], ['shell', 212, 8], ['shell', 226, 8],
              ['shell', 267, 34], ['shell', 279, 24], ['shell', 291, 34], ['shell', 340, 8], ['shell', 360, 8], ['shell', 437, 24], ['scrap', 480, 2],
              ['shell', 533, 29], ['shell', 620, 18], ['shell', 632, 28], ['shell', 644, 18], ['shell', 710, 25], ['shell', 867, 24],
              ['scrap', 940, 2, [902, 990]], ['shell', 1007, 22], ['shell', 1088, 18], ['shell', 1100, 28], ['shell', 1112, 18], ['heart', 1187, 34],
              ['shell', 1300, 25], ['scrap', 1320, 39], ['shell', 1350, 74], ['shell', 1366, 74], ['shell', 1390, 8], ['shell', 1410, 8], ['shell', 1475, 31],
              ['shell', 1617, 70], ['shell', 1617, 86], ['heart', 1617, 104], ['shell', 1663, 29], ['shell', 1780, 96], ['scrap', 1795, 86], ['shell', 1810, 96],
              ['shell', 1887, 22], ['scrap', 1910, 2, [1872, 1950]], ['shell', 1977, 24], ['shell', 2090, 8], ['shell', 2213, 18], ['shell', 2225, 28],
              ['shell', 2237, 18], ['shell', 2283, 29], ['heart', 2355, 34], ['scrap', 2427, 16], ['shell', 2543, 29], ['shell', 2571, 50]] },
          // The saga opens like a short film: the voyage, his photograph, and today's two travellers seen from behind.
          talk: [['', 'Po válce utekl praděda Václav z Československa. Na lodi s uprchlíky plul přes celý oceán až do Austrálie.', null, 'ship'],
            ['', 'Byl to skvělý chlap. Dva roky pracoval ve vnitrozemí, získal australské občanství a pak žil v Brisbane.', null, 'photo'],
            ['', 'Na fotce je i jeho malý pejsek Filip. Bydlel s pradědou v jeho posledních letech.', null, 'photo'],
            ['', 'A nějaký čas tu žil i váš druhý praděda, Georges.', null, 'photo'],
            ['', 'Kvůli pradědovi Václavovi jsou dnes v Austrálii dva cestovatelé.', null, 'travellers'],
            ['', 'Na pláži Bondi vyplavilo moře láhev se vzkazem. Papír je roztrhaný a vítr rozfoukal kousky po celé pláži.'], ['hero', 'Posbíráme je! A až přijde vlna, vylezeme nahoru.'],
            ['', ['Kousek vzkazu je na velkém kameni. Tam vylezete jen spolu: jeden druhému na hlavu, nahoře podá ruku.', 'Kousek vzkazu je na velkém kameni. Vylez tam po bedně.']]] },
        // Byron Bay: the bulge of the east coast north of Sydney, the easternmost point of the mainland
        { id: 'australia-sea', name: 'Na vlně', at: [167, 106], label: 'below', bg: 'australia-sea', scroll: true, play: 'run', code: 'SURF', thing: { id: 'dalekohled', at: [150, 150] }, ground: 200, tile: 'repeat', pickup: 'boomerang',
          // `speed`: how fast the sea goes by at the start and at the end, in pixels a second; `heart`: when a heart floats by, to
          // jump into for one back (room.js: course.run lays the course out, or course.slalom for the slalom)
          // A slalom between buoys, seen from above, like Klínovec. (mode 'side', seconds 40, speed [70, 105] and the two old
          // sentences below `talk` bring back the old side-view surf, if ever wanted.)
          run: { mode: 'slalom', seconds: 45, speed: [64, 96], heart: 0.62, low: 'žralok', high: 'papoušek', board: true,
            art: { low: ['aussie', 'fin', 'fin2'], high: ['parrot', 'parrot1', 'parrot2'] },
            slalom: { gate: [56, 46], swing: [24, 38], gap: [1.8, 1.25], pairs: [0.34, 0.5, 0.7], gold: [0.4, 0.58, 0.78], edge: [10, 182],
              things: { tall: ['reef'], low: ['fin'] }, rows: { jump: 'wave', duck: 'parrot' },
              art: { fin: ['aussie', 'fin', 'fin2'], parrot: ['parrot', 'parrot1', 'parrot2'] },
              say: { start: 'Šipkami zatáčíš a skrčíš se, Skok skáče.', gate: 'Projeď mezi bójkami!', path: 'Jeď po bílé stopě!', jump: 'Skoč přes vlnu!', duck: 'Papoušci! Skrč se.',
                low: { fin: 'Žraloka přeskoč, nebo ho objeď!' }, tall: 'Skálu objeď!', heart: 'Jeď pro srdíčko!', pick: 'Najeď na bumerang!', pair: 'Každý svou brankou!',
                gold: 'Zlaté bójky! Trefíš je?', half: 'Půlka cesty!', last: 'Poslední bójky!', best: 'Mistr vln!', ride: 'Házej bumerang!', back: 'Zase na prkně!',
                oops: 'Žbluňk!', won: ['Jste zpátky na pláži!', 'Jsi zpátky na pláži!'] } } },
          talk: [['', ['V Byron Bay se zvedají pořádné vlny. Vy to na prkně zvládnete!', 'V Byron Bay se zvedají pořádné vlny. Ty to na prkně zvládneš!']],
              ['', ['Šipkami zatáčíte. Projeďte mezi bójkami!', 'Šipkami zatáčíš. Projeď mezi bójkami!']],
              ['', ['Přes vlnu skočte, pod papoušky se skrčte, žraloky a skály objeďte.', 'Přes vlnu skoč, pod papoušky se skrč, žraloky a skály objeď.']],
              ['', ['Kde jsou dvě branky vedle sebe, jeďte každý svou: Kellyn růžovou, Kendrick modrou.', 'Na vodě je bílá stopa. Když nevíš kudy, jeď po ní.']],
              ['', ['Když někomu dojdou srdíčka, svezete se spolu na jednom prkně.', 'Pozor na srdíčka! Když dojdou, jedeš znovu.']]]
          // the side view's: [['', 'V Byron Bay se zvedají pořádné vlny. Vy to zvládnete na prkně!'], ['', 'Na prkno! Žraloka přeskoč, pod papouškem zůstaň dole.']]
          },
        // Koalas sit still, small, in the forks and on the trunks of the bush picture (S15). A hiding place is [x, y, pose]:
        // where its feet are on the picture, and whether it hugs the trunk (branch), looks round it (side) or peeks over leaves (peek).
        { id: 'australia-outback', name: 'Buš', at: [151, 102], label: 'left', bg: 'australia-bush', play: 'find', code: 'KOALA', thing: { id: 'kruh', at: [60, 112] }, ground: 284,
          // Alone 10 of the 21 hiding places have a koala in them, with two 14.
          find: { seconds: 100, need: 10, needTwo: 14, hidden: true, size: 0.28, show: 0.45, every: [6, 10],     // a wide bush, four and a half screens
            spots: [[78, 130, 'branch'], [36, 94, 'peek'], [132, 80, 'peek'], [205, 140, 'branch'], [262, 88, 'side'], [190, 52, 'peek'], [152, 170, 'side'],
              [314, 160, 'side'], [352, 140, 'branch'], [402, 62, 'peek'], [418, 160, 'side'], [505, 160, 'side'], [472, 76, 'peek'], [560, 86, 'peek'],
              [640, 150, 'branch'], [606, 40, 'peek'], [706, 160, 'branch'], [766, 112, 'peek'], [820, 150, 'branch'], [792, 60, 'peek'], [742, 176, 'side']] },
          talk: [['', 'Cesta vede buší. Ve stromech se něco hýbe…'], ['hero', 'Koaly! Najdeme je všechny.']] },
        // From here on they are found: stranded on the rock, waving.
        { id: 'australia-reef', name: 'Žraločí útes', at: [147, 63], label: 'left', bg: 'australia-reef', play: 'rescue', code: 'ZRALOK', thing: { id: 'plany', at: [178, 182] }, ground: 246, cast: ['sami', 'zofia'],
          // hits: buoys to land on the rock (half as many again for two); lives: buoys each may lose, alone and with two;
          // swing: how fast the needle goes (a share of the meter a second), at the first throw and at the last; lunge: seconds
          // between the shark's dashes at the jetty; pull: taps to bring the raft over (four fifths more for two), in `seconds`,
          // while the shark drags it back at `drain` taps a second now and then. green: where the needle sends a buoy into the ring (land.x ± land.w).
          rescue: { hits: 4, lives: [4, 3], swing: [0.5, 0.95], lunge: [8, 11], pull: 36, seconds: 24, drain: 3, land: { x: 92, y: 140, w: 18 }, green: [0.18, 0.44], jetty: 206 },
          talk: [['', 'Támhle někdo mává! Na skále uprostřed moře, a kolem krouží žralok.'], ['hero', 'Hodíme jim záchranné kruhy!']] },
        // After the rescue: Sami is an architect, and the building he designed in Sydney is waiting to be built.
        { id: 'australia-sydney', name: 'Sydney', at: [98, 228], label: 'left', bg: 'australia-sydney', play: 'tower', music: 'crane', code: 'JERAB', thing: { id: 'seznam', at: [16, 134] }, cast: ['sami', 'zofia'],
          // 14 storeys on the lobby (two: 16), the last one the crown; the higher, the harder (room.js: course.sway, course.slack).
          // `stack`: where the storeys wait on the ground, to be picked up one by one (clear of the picture's edge);
          // `check`: every so many storeys a flag, where a lost game goes on from.
          tower: { need: 15, two: 17, slack: 15, stack: 24, check: 5 },
          talk: [['sami', 'Díky, že jste nás zachránili! Víte, že jsem architekt?'], ['sami', 'Navrhl jsem v Sydney nový dům. Jenže stavba se zasekla a sám ho nepostavím.'],
            ['zofia', 'Kendrick bude řídit jeřáb a Kellyn bude pouštět patra. Spolu to zvládnete!'], ['hero', 'Jdeme stavět!']] },
        // The new flat is empty. In Sydney people put furniture they no longer need out on the kerb: walk the street of
        // terrace houses and find everything on the list (play 'platform', with `list`: the door of the flat opens only
        // when all of it is found). Ibises walk the footpath, magpies swoop.
        // The pieces on the list are items named like their pictures, standing where `h` says (on the footpath, or on top
        // of a pile); touching one takes it. The junk to climb is kerbside rubbish: a box 18 high, an old TV 23, a bin 23
        // (each fitted to its width: 34, 30, 24), stacked by putting one over another. Magpies ['magpie', from, to, height,
        // speed, every] glide high and every few seconds dive at whoever is near (game.js); only a dive can hurt, and it
        // is seen coming. `forgiving`: the gentler controls (a jump pressed a moment early or late still counts, a knock
        // pushes you back off what hurt you, one who stops to free the other from a bubble is not dived at).
        // No step is taller than 23 (a short press of Skok), from either side, so a child going back is never stuck.
        // `later`: a piece a neighbour puts out only once another is found (the plant, once the shelf is): it turns up a
        // little way back, so it is found by turning round. The rug in the dip between two TVs can be jumped over too.
        { id: 'sydney-kerb', name: 'Nábytek', at: [112, 204], label: 'left', bg: 'sydney-street', scroll: true, play: 'platform', music: 'street', code: 'GAUC', thing: { id: 'klicbyt', path: [1250, 4] }, cast: ['sami', 'zofia'], ground: 228,
          platform: { length: 2640, goal: 2552, gate: 'flat', forgiving: true, list: ['sofa', 'armchair', 'lamp', 'table', 'chair', 'shelf', 'rugroll', 'plant', 'bed'], later: { plant: 'shelf' },
            blocks: [[400, 34, 18, 'box'], [490, 34, 18, 'box'], [524, 34, 18, 'box'],
              [720, 34, 18, 'box'], [754, 30, 23, 'tv'], [752, 34, 41, 'box'], [786, 34, 18, 'box'], [1010, 24, 23, 'bin'], [1090, 34, 18, 'box'],
              [1310, 34, 18, 'box'], [1344, 30, 23, 'tv'], [1420, 30, 23, 'tv'], [1452, 34, 18, 'box'],
              [1620, 24, 23, 'bin'], [1644, 24, 23, 'bin'], [1740, 34, 18, 'box'], [1774, 30, 23, 'tv'], [1772, 34, 41, 'box'], [1806, 30, 23, 'tv'], [1806, 30, 46, 'tv'], [1836, 30, 23, 'tv'],
              [2080, 24, 23, 'bin'],
              [2200, 34, 18, 'box'], [2234, 30, 23, 'tv'], [2232, 34, 41, 'box'], [2266, 30, 23, 'tv'], [2266, 30, 46, 'tv'], [2296, 30, 23, 'tv'], [2296, 30, 46, 'tv'],
              [2326, 30, 23, 'tv'], [2326, 30, 46, 'tv'], [2356, 30, 23, 'tv']],
            // Awnings and balconies of the terrace houses to jump up onto; the sofa and the bed are heavy: lifted by both ends
            // together (alone, slowly, over the head) and carried to the ute, which drives on to wait by the next one.
            ledges: [[840, 36, 30, 'awning'], [880, 44, 60, 'balcony'], [1500, 40, 44, 'awning'], [1540, 40, 72, 'balcony']],
            heavy: [['sofa', 1180, 1260, 'ute'], ['bed', 2430, 2490, 'ute']],
            foes: [['flyer', 100, 220, 44, 24], ['ibis', 250, 330, 0, 10], ['ibis', 600, 670, 0, 14], ['magpie', 680, 900, 116, 20, 7], ['ibis', 920, 990, 0, 18], ['ibis', 1022, 1022, 23, 0],
              ['magpie', 960, 1120, 112, 22, 6], ['ibis', 1376, 1416, 0, 12], ['ibis', 1590, 1610, 0, 22], ['ibis', 1630, 1658, 23, 10],
              ['magpie', 1560, 1730, 120, 24, 5], ['ibis', 1900, 1990, 0, 24], ['flyer', 1990, 2060, 44, 24], ['flyer', 2120, 2184, 44, 22], ['magpie', 1880, 2100, 112, 26, 4.5],
              ['ibis', 2272, 2290, 46, 8], ['magpie', 2200, 2310, 130, 26, 4]],   // none by the door, which pushes back whoever comes too soon, or by the heavy pieces
            items: [['armchair', 170, 0], ['table', 524, 18], ['lamp', 769, 41], ['chair', 902, 60], ['heart', 1107, 34], ['sofa', 1180, 0],
              ['rugroll', 1398, 0], ['heart', 1560, 84], ['shelf', 1789, 41], ['plant', 1712, 0], ['heart', 2092, 38], ['heart', 2311, 58], ['bed', 2430, 0]] },
          talk: [['sami', 'Dům stojí, jenže náš nový byt je úplně prázdný.'], ['zofia', 'V Sydney lidi dávají nábytek, který už nechtějí, ven na chodník. Kdo chce, ten si ho vezme!'],
            ['sami', 'Seznam máte nahoře. Najděte všechno, co na něm je.'],
            ['zofia', ['Gauč a postel jsou těžké. Ty unesete jen spolu, každý za jeden konec. Naložte je na auto!', 'Gauč a postel jsou těžké. Uneseš je, ale pomalu. Naložíme je na auto!']],
            ['', 'Pozor na ibisy a straky!']] },
        // Moving in before night: the flat seen like a dollhouse, two rooms; drag every piece to its place (play 'flat').
        // A place is [piece, x, y, size, facing, after]: where the piece's feet stand on the picture (the bedroom floor is
        // y 98-136, the living room's 229-282; the heap lies along the bottom, so nothing stands below 256 there), how big
        // it is drawn (of its picture in the furniture or kerb sheet), which way round it must stand (1 as drawn, -1
        // turned round, 0 either way; shown by its silhouette) and which piece must be down first. The rug ('rugroll',
        // rolled up in the heap) lies flat; the sofa and the coffee table stand on it. Two get a fifth more time.
        { id: 'sydney-flat', name: 'Byt', at: [80, 240], label: 'below', bg: 'sydney-flat', play: 'flat', code: 'BYT', cast: ['sami', 'zofia'], ground: 274, thing: { id: 'visacky', win: true, from: [170, 240], after: 1800 },
          flat: { seconds: 120, heavy: ['bed', 'sofa', 'shelf'], say: { won: ['Nastěhováno!', 'Žofia dává visačky na koncert.'] },   // with two, these are carried together, one end each
            places: [['bed', 50, 114, 0.62, 1], ['shelf', 104, 100, 0.55, 0], ['chair', 153, 124, 0.42, 0],
              ['rugroll', 98, 251, 0.62, 0], ['sofa', 98, 239, 0.45, 0, 'rugroll'], ['table', 98, 252, 0.4, 0, 'rugroll'],
              ['lamp', 62, 236, 0.42, 0], ['armchair', 141, 247, 0.42, 0], ['plant', 25, 254, 0.36, -1]] },
          talk: [['zofia', 'Všechno máme! Teď to rychle nastěhovat, než se setmí.'], ['', 'Táhni věci na svá místa. Klepnutím je otočíš.'],
            ['', ['Postel, gauč a knihovna jsou těžké. Chyťte je oba, každý z jedné strany, a neste spolu.', 'Postel, gauč a knihovna jsou těžké, ale ty je zvládneš.']]] },
      ],
      done: [['sami', 'Díky! Dům stojí a byt je zařízený. Sám bych to nikdy nezvládl.'], ['zofia', 'Juchůů! Zachránili jste nás, postavili mrakodrap a ještě nás nastěhovali!']],
    },
    // Sydney again, one evening: Alan plays by the harbour, and again his band has not come. A place of its own after
    // Austrálie, so whoever has finished Austrálie gets it as the next level, and nothing of theirs moves. Opened by the
    // visačky that come with winning Byt.
    {
      id: 'pristav', name: 'Koncert u moře', region: 'australia',
      saves: [],
      look: { sky: '#3A2A5E', far: '#D9622B', far2: '#C98A4B', ground: '#5A4030', line: '#3A2A20' },
      scenes: [
        { id: 'sydney-concert', name: 'Koncert', at: [114, 222], label: 'right', bg: 'sydney-concert', play: 'drums', code: 'KLOKAN', pickup: 'boomerang', cast: ['alan', 'sami', 'zofia'],
          drums: { pass: 0.6, passKel: 0.55, lanes: { ken: 5, kel: 3 }, crowd: ['sami', 'zofia'], song: {
            // "Klokaní skok" in A: a surf verse in A minor (Am G F E, the toms galloping), a bright A major chorus
            // whose hook jumps up a fifth on "Hop, hop!", a two-bar wave over F and G that climbs across all the
            // lanes, and the last chorus with leaps. Kellyn's easy bass is only the root of each chord (once a bar,
            // twice, then every beat); her full bass is straight root eighths with fifths, pub-rock style.
            title: 'Klokaní skok', bpm: 112, beats: 104,
            sections: [[0, 'Intro'], [16, 'Sloka'], [32, 'Refrén', 'Hop, hop!'], [48, 'Sloka 2', 'Teď víc not!'], [64, 'Refrén 2', 'Refrén!'],
              [80, 'Vlna', 'Vlna!'], [88, 'Finále', 'Klokaní skok!']],
            big: 88,
            guitar: 'A4:2 C5 E5 | D5:2 B4 G4 | F4:2 C5 A4 | E4:2 G#4 B4 |' +
              'E5 E5 C5 A4 | D5 D5 G4 B4 | C5 C5 A4 F4 | B4 B4 G#4 E4 |' +
              'A4 E5 C#5:.5 C#5:.5 E5 | F#5:2 G#4 B4 | A4 E5 C#5:.5 E5:.5 A5 | F#5:2 E5 B4 |' +
              'E5:.5 E5:.5 C5 A4:.5 C5:.5 E5 | D5:.5 D5:.5 B4 G4:.5 B4:.5 D5 | C5:.5 C5:.5 A4 F4:.5 A4:.5 C5 | B4:.5 B4:.5 G#4 E4:.5 G#4:.5 B4 |' +
              'A4 E5 C#5:.5 C#5:.5 E5 | F#5:2 E5:.5 B4:.5 G#4:.5 E4:.5 | A4 E5 C#5:.5 E5:.5 A5 | F#5 D5 E5:.5 B4:.5 G#4:.5 E4:.5 |' +
              'F4:.5 A4:.5 C5:.5 F5:.5 A5 F5 | G4:.5 B4:.5 D5:.5 G5:2.5 | A4 E5 C#5:.5 C#5:.5 E5:.5 A5:.5 | F#5:2 E5:.5 B4:.5 G#4:.5 E4:.5 |' +
              'A4 E5 C#5:.5 E5:.5 A5 | F#5 D5 E4:.5 G#4:.5 B4:.5 E5:.5 | A5:4 |',
            bass: 'A2:2 E2:2 | G2:2 D2:2 |' +
              'F2:2 C3:2 | E2:2 B1:2 |' +
              'A2 A2:.5 A2:.5 E2 A2 | G2 G2:.5 G2:.5 D2 G2 |' +
              'F2 F2:.5 F2:.5 C3 F2 | E2 E2:.5 E2:.5 B1 E2 |' +
              'A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 E3:.5 E3:.5 | D3:.5 D3:.5 D3:.5 D3:.5 E3:.5 E3:.5 B2:.5 B2:.5 |' +
              'A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 E3:.5 E3:.5 | D3:.5 D3:.5 D3:.5 D3:.5 E3:.5 E3:.5 B2:.5 B2:.5 |' +
              'A2:.5 A2:.5 A2:.5 A2:.5 E2:.5 E2:.5 A2 | G2:.5 G2:.5 G2:.5 G2:.5 D2:.5 D2:.5 G2 |' +
              'F2:.5 F2:.5 F2:.5 F2:.5 C3:.5 C3:.5 F2 | E2:.5 E2:.5 E2:.5 E2:.5 B1:.5 B1:.5 E2 |' +
              'A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 E3:.5 E3:.5 | D3:.5 D3:.5 D3:.5 D3:.5 E3:.5 E3:.5 B2:.5 B2:.5 |' +
              'A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 A2:.5 E3:.5 E3:.5 | D3:.5 D3:.5 D3:.5 D3:.5 E3:.5 E3:.5 B2:.5 B2:.5 |' +
              'F2:.5 F2:.5 C3:.5 C3:.5 F3:.5 F3:.5 C3:.5 C3:.5 | G2:.5 G2:.5 D3:.5 D3:.5 G3:2 |' +
              'A2:.5 A2:.5 A2:.5 A2:.5 A3:.5 A3:.5 E3:.5 E3:.5 | D3:.5 D3:.5 A2:.5 A2:.5 E3:.5 E3:.5 B2:.5 B2:.5 |' +
              'A2:.5 A2:.5 A2:.5 A2:.5 A3:.5 A3:.5 E3:.5 E3:.5 | D3:.5 D3:.5 A2:.5 A2:.5 E3:.5 E3:.5 B2:.5 B2:.5 |' +
              'A1:4 |',
            easy: 'A2:4 | G2:4 | F2:4 | E2:4 |' +
              'A2:2 A2:2 | G2:2 G2:2 | F2:2 F2:2 | E2:2 E2:2 |' +
              'A2:2 A2:2 | D3:2 E3:2 | A2:2 A2:2 | D3:2 E3:2 |' +
              'A2 A2 A2 A2 | G2 G2 G2 G2 | F2 F2 F2 F2 | E2 E2 E2 E2 |' +
              'A2 A2 A2 A2 | D3 D3 E3 E3 | A2 A2 A2 A2 | D3 D3 E3 E3 |' +
              'F2 F2 F2 F2 | G2 G2 G2 G2 | A2 A2 A2 A2 | D3 D3 E3 E3 |' +
              'A2 A2 A2 A2 | D3 D3 E3 E3 | A2:4 |',
            drums: '0:kc 1:t 1.5:t 2:k 3:t 3.5:t | 0:k 1:t 1.5:t 2:k 3:t 3.5:t |' +
              '0:k 1:t 1.5:t 2:k 3:t 3.5:t | 0:k 1:t 1.5:t 2:k 2.5:t 3:s 3.25:s 3.5:s 3.75:s |' +
              '0:khc .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:t 3.5:t |' +
              '0:khc .5:h 1:ksh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:khc .5:h 1:ksh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:s 3.5:t 3.75:t |' +
              '0:khc .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:h 2:kh 2.5:kh 3:t 3.25:t 3.5:t 3.75:t |' +
              '0:khc .5:h 1:ksh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:khc .5:h 1:ksh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h | 0:kh .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:s 3.25:s 3.5:t 3.75:t |' +
              '0:kc .5:t 1:t 1.5:t 2:kt 2.5:t 3:t 3.5:t | 0:kc 1:s 1.5:s 2:ks 2.5:s 3:s 3.25:s 3.5:s 3.75:s |' +
              '0:khc .5:h 1:ksh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h | 0:khc .5:h 1:sh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:khc .5:h 1:ksh 1.5:kh 2:kh 2.5:kh 3:sh 3.5:h | 0:khc .5:t 1:st 1.5:t 2:kt 2.5:t 3:s 3.25:s 3.5:t 3.75:t |' +
              '0:kc |',
          } },
          say: { won: ['Celé Sydney tančí!', 'Hop, hop! I klokani by tleskali.'] },
          talk: [['', 'Večer v Sydney. U moře stojí pódium a celé město svítí.'],
            ['alan', ['Ahoj, parťáci! Přiletěl jsem hrát do Sydney a kapela zase nedorazila.', 'Ahoj! Přiletěl jsem hrát do Sydney a kapela zase nedorazila.']],
            ['zofia', 'Pódium navrhl Sami! My dva budeme tancovat úplně vepředu.'],
            ['alan', 'Zahrajeme si spolu? Kendricku, ty vezmi kytaru. Kellyn, ty basu!'],
            ['alan', 'Nová písnička se jmenuje Klokaní skok. Hop, hop! Raz, dva, tři, čtyři!']] },
      ],
      done: [['alan', 'Díky, parťáci! Bez vás by to nešlo.'], ['zofia', 'Juchů! Kde zahrajete příště?']],
    },
    // ---- Ostrov (region 'ostrov', opens on Christmas morning) ----
    // Jáchymov: the family's small hotel, the blue house under the spruce hill, where prababi Dalal cooked Lebanese
    // food and lived with prastrýc Fadi and prateta Kladis. Levels not built yet are stubs ('kitchen'): a card, and on.
    {
      id: 'jachymov', name: 'Hotel v Jáchymově', area: 'Jáchymov', region: 'ostrov',
      saves: [{ id: 'fadi', name: 'Prastrýc Fadi' }, { id: 'kladis', name: 'Prateta Kladis' }],
      look: { sky: '#BFD8EE', far: '#E8F0F8', far2: '#9DB6CF', ground: '#EEF3F9', line: '#B9C9DB' },
      scenes: [
        // Fadi's "hotel upgrade": a pergola over the terrace, without a permit (play 'tower' with `parts` and `officers`).
        // Kendrick drives the crane and lets each piece go; Kellyn keeps the officials from the building office busy
        // (alone: one does both, and Kladis hands things out). `parts`: [piece, x, where its feet stand] in the order they
        // go up; a piece that lands within `slack` of its x clicks into place. `officers` (room.js course.cop), every
        // number per mode (ken, kel: alone as Kendrick or as Kellyn; two: on two phones): official i sets off up the steps
        // at `at[i]` seconds, climbs to the newest piece, glances at it, reaches up and unscrews it (`go`: walk, look,
        // reach, unscrew; from his chair half the walk; with nothing built yet he waits with his clipboard). A tap on him
        // on his round gives him káva: he sits `sit` s (the walk to his chair included); a tap on him at the table gives
        // him baklava: he stays `eat` s longer. Having taken a piece he is away `away` s; after `most` pieces he goes home,
        // and once `cap` pieces are taken in all every official does, at least `gap` s apart. With two, Kendrick may serve
        // too once Kellyn has served nothing for `idle` s. They never cost a heart, so the level always ends. `say.won`:
        // the card for the win. A little sack of chickpeas lies on the kitchen window sill.
        { id: 'jachymov-pergola', name: 'Pergola', at: [84, 102], label: 'right', bg: 'jachymov-hotel', play: 'tower', music: 'crane', code: 'PERGOLA', thing: { id: 'receptar', at: [62, 104] },
          cast: ['fadi', 'kladis'], ground: 246,
          tower: { need: 10, slack: 16, stack: 24, check: 5,
            parts: [['post', 104, 206], ['post', 164, 206], ['beam', 134, 160], ['slat', 106, 154], ['slat', 125, 154], ['slat', 144, 154], ['slat', 163, 154], ['lights', 134, 148], ['sign', 134, 144]],
            officers: { at: { ken: [0.5, 5], kel: [1, 20], two: [0.5, 4, 8] },
              go: { ken: [2.5, 0.5, 0.5, 3], kel: [4, 1.5, 0.5, 3.5], two: [3, 0.5, 0.5, 3] },
              sit: { ken: 5, kel: 8, two: 6 }, eat: { ken: 6, kel: 12, two: 7 }, away: { ken: 5, kel: 8, two: 5 },
              most: 2, cap: { ken: 3, kel: 3, two: 4 }, gap: 3, idle: 15 },
            say: { won: ['Pergola stojí!', 'Fadi: „Hotovo! A papíry? Ty se nějak udělají…“'] } },
          talk: [['', 'Jáchymov v horách. Všude je sníh a před modrým hotelem stojí jeřáb.'],
            ['fadi', 'Hotel potřebuje vylepšit! Nad terasu postavíme pergolu.'],
            ['kladis', 'Fadi, a máš na to povolení?'],
            ['fadi', 'Povolení… to počká. Hlavně rychle! Úředníci ze stavebního úřadu už jdou!'],
            ['fadi', ['Kendrick bude řídit jeřáb a pouštět díly. Kellyn, ty hlídej úředníky!', 'Ty budeš řídit jeřáb a pouštět díly. A hlídej úředníky!']],
            ['kladis', ['Kellyn, klepni na úředníka a dostane kávu. Až si sedne, klepni na něj znovu: dostane baklavu a chvíli si posedí.',
              'Klepni na úředníka a dostane kávu. Až si sedne, klepni na něj znovu: dostane baklavu a chvíli si posedí.']],
            ['fadi', 'Káva ho zastaví, baklava ho usadí!'],
            ['hero', 'Jdeme stavět!']] },
        // Prababi Dalal's Lebanese dishes, one after another (play 'kitchen', mode 'learn'), with prateta Kladis showing
        // how. It opens with a short film of Dalal in her kitchen, in old-photo colours ('dalal', game.js).
        // TODO: the user will send two or three sentences of Dalal's story; they replace the two film lines below, which
        // say only what is known so far.
        { id: 'jachymov-dalal', name: 'Dalalina kuchyně', at: [62, 92], label: 'left', bg: 'jachymov-kitchen', play: 'kitchen', code: 'TABULE', thing: { id: 'zastera', win: true }, cast: ['kladis'],
          kitchen: { mode: 'learn', dishes: ['hummus', 'chleb', 'ryzesmasem', 'fattus'], free: 2, jars: ['sumak', 'skorice', 'sul'], book: { open: 'Uvaříme první jídlo!', next: 'A teď další jídlo!' } },
          say: { won: ['Hostina!', 'Uvařili jste čtyři libanonská jídla.'] },
          talk: [['', 'Prababi Dalal vařila v malém rodinném hotelu tady v Jáchymově.', 'dalal', 'dalal'],
            ['', 'Vařila libanonská jídla. Bydlela tu s prastrýcem Fadim a pratetou Kladis.', 'dalal', 'dalal'],
            ['kladis', 'Díky za cizrnu! Uvaříme spolu čtyři libanonská jídla!'],
            ['kladis', ['Co do jídla patří, je na poličce. Každý z vás vidí jen půlku, tak si to řekněte!', 'Co do jídla patří, je na poličce. Vyber to správné!']],
            ['kladis', ['Pak každý dělá svou práci: Kendrick vlevo, Kellyn vpravo. Kdo má hotovo, pomůže!', 'Pak uvaříš celé jídlo krok za krokem. Prstem ti ukážu jak.']]] },
        // The hotel full of guests (mode 'serve'): their orders come in from the restaurant (the bar built like a ship's
        // bow, the white stone chimney over the brick fireplace) through the hatch at the top, which is the pass.
        // Stations are drawn in the game (game.js), wherever they stand: `x`, `y` the middle of the top of a crate, a
        // unit of the stove along the right wall (the cook stands to its left), or a place on the island worktop (the
        // cook stands behind it); [sx, sy] moves where the cook stands. Kellyn's corner is the crates and the island (by
        // hand, nothing burns); Kendrick's the stove and the pass; the counters at the island's end, by the stove, are
        // where they hand things over. `host`: who keeps an eye on the restaurant above the pass. The skipas lies on the bar.
        { id: 'jachymov-hoste', name: 'Hotel plný hostů', at: [70, 112], label: 'below', bg: 'jachymov-restaurant', play: 'kitchen', code: 'HUMMUS', thing: { id: 'skipas', at: [34, 54], px: 10 }, cast: ['kladis', 'fadi'],
          kitchen: { mode: 'serve', seconds: 210, need: [7, 11], lives: [3, 4], tickets: [3, 4], patience: 50, every: [15, 21], host: ['kladis', 'fadi'],
            first: ['hummus', 'hummus'], menu: [['hummus', 0], ['tabule', 0], ['chleb', 30], ['ryzesmasem', 70]],
            stations: [
              { k: 'pass', x: 140, y: 90 },
              { k: 'crate', of: 'cizrna', x: 14, y: 122 }, { k: 'crate', of: 'petrzel', x: 36, y: 122 }, { k: 'crate', of: 'testo', x: 58, y: 122 },
              { k: 'crate', of: 'ryze', x: 80, y: 122 }, { k: 'crate', of: 'maso', x: 102, y: 122 },
              { k: 'pot', x: 176, y: 128 }, { k: 'pan', x: 176, y: 160 }, { k: 'oven', x: 176, y: 196 },
              { k: 'pound', x: 18, y: 192 }, { k: 'board', x: 40, y: 192 }, { k: 'bowl', x: 62, y: 192 }, { k: 'roll', x: 84, y: 192 },
              { k: 'counter', x: 106, y: 192 }, { k: 'counter', x: 128, y: 192 }] },
          say: { won: ['Všichni se najedli!', 'Hosté odcházejí spokojení.'] },
          talk: [['', 'Hotel je plný hostů a všichni mají hlad!'], ['kladis', 'Co si hosté objednali, visí nahoře. Hotové jídlo dejte na okénko.'],
            ['fadi', 'Hosté čekají! Rychle, rychle!'],
            ['', ['Kellyn bere věci z beden a připravuje je. Kendrick hlídá sporák a nosí na okénko.', 'Ber věci z beden, připrav je a nos hotové na okénko.']]] },
      ],
      done: [['', 'Hotel je zachráněný!']],
    },
    // Babi Monika, the kids' grandmother, in Ostrov: down from Klínovec on skis, and into her cellar, full to the ceiling.
    {
      id: 'babi', name: 'Babi Monika', area: 'Ostrov', region: 'ostrov',
      saves: [{ id: 'monika', name: 'Babi Monika' }],
      look: { sky: '#BFD8EE', far: '#E8F0F8', far2: '#9DB6CF', ground: '#EEF3F9', line: '#B9C9DB' },
      scenes: [
        // Down Klínovec on skis, seen from above, a slalom (game.js Slalom, room.js course.slalom): ◀ ▶ through the gates,
        // Skok over a fallen trunk, ▼ under the crows, round the spruces, rocks and snowmen. S23 is the story picture and
        // the finish view: the summit with its tower (left) while the story is told, Ostrov's roofs (right) at the bottom.
        // The key hangs in a spruce of the near forest (measured on the stand-in: measure it again when S23 comes).
        // `slalom`: the course's numbers, `art` ([sheet, pose] from the 'slope' sheet, P33; drawn in code until it comes)
        // and `say`. The keys outside it are the side view's (game.js Runner, room.js course.run): `mode: 'side'` brings it back.
        { id: 'babi-klinovec', name: 'Klínovec', at: [120, 68], label: 'right', bg: 'klinovec-slope', scroll: true, play: 'run', code: 'LYZE', thing: { id: 'klicsklep', at: [160, 158] }, ground: 196,
          run: { mode: 'slalom', seconds: 50, speed: [60, 92], heart: 0.6, low: 'kámen', high: 'vrána', skin: 'ski',
            art: { rock: ['slope', 'rock'], snowman: ['slope', 'snowman'], spruce: ['slope', 'spruce2'], high: ['slope', 'crow'] },
            say: { fin: { rock: 'Skoč přes kámen!', snowman: 'Skoč přes sněhuláka!', spruce: 'Skoč přes stromek!' }, high: 'Vrána! Zůstaň dole.',
              back: 'Zase na lyžích!', last: 'Poslední skoky!', best: 'Mistr sjezdu!', oops: 'Bác!', won: ['Jste dole. Ostrov je kousek!', 'Jsi dole. Ostrov je kousek!'] },
            slalom: { gate: [52, 42], swing: [24, 38], gap: [1.8, 1.25], pairs: [0.3, 0.46, 0.66], gold: [0.36, 0.56, 0.76], edge: [14, 178], balls: 3,
              things: { tall: ['spruce'], low: ['rock', 'snowman'] }, rows: { jump: 'log', duck: 'crow' },
              art: { spruce: ['slope', 'spruce'], rock: ['slope', 'rock'], snowman: ['slope', 'snowman'], broken: ['slope', 'snowman2'], crow: ['slope', 'crow'], log: ['slope', 'log'] },
              say: { start: 'Šipkami zatáčíš a skrčíš se, Skok skáče.', gate: 'Projeď brankou!', path: 'Jeď po stopě!', jump: 'Skoč přes kmen!', duck: 'Vrány! Skrč se.',
                low: { rock: 'Kámen přeskoč, nebo ho objeď!', snowman: 'Sněhuláka přeskoč, nebo ho objeď!' }, tall: 'Stromek objeď!', heart: 'Jeď pro srdíčko!',
                pair: 'Každý svou brankou!', gold: 'Zlatá branka! Trefíš ji?', half: 'Půlka trati!', last: 'Poslední branky!', best: 'Mistr slalomu!',
                ride: 'Házej sněhové koule!', back: 'Zase na lyžích!', oops: 'Bác!', won: ['Jste dole. Ostrov je kousek!', 'Jsi dole. Ostrov je kousek!'] } } },
          talk: [['', 'Z Klínovce vede sjezdovka dolů k Ostrovu.'], ['', ['Někdo tam dole na vás čeká!', 'Někdo tam dole na tebe čeká!']],
            ['hero', ['Na lyže! Sjedeme to slalomem.', 'Na lyže! Sjedu to slalomem.']],
            ['', ['Šipkami zatáčíte. Projeďte každou brankou.', 'Šipkami zatáčíš. Projeď každou brankou.']],
            ['', ['Přes kmen skočte, pod vránami se skrčte a stromky objeďte.', 'Přes kmen skoč, pod vránami se skrč a stromky objeď.']],
            ['', ['Kde jsou dvě branky vedle sebe, jeďte každý svou: Kellyn růžovou, Kendrick modrou.', 'Ve sněhu je stopa. Když nevíš kudy, jeď po ní.']],
            ['', ['Když někomu dojdou srdíčka, svezete se spolu.', 'Pozor na srdíčka! Když dojdou, jedeš znovu.']]] },
        // Her cellar on Christmas morning (play 'flat', like Byt): she went down for the Christmas decorations, everything
        // stored came down, and she is shut in her slatted compartment behind it. The cellar is seen like Byt's
        // dollhouse: the corridor above (floor y 98-136), the compartments below (229-282), the heap on an old canvas
        // sheet along the bottom (nothing stands below 256). A place is [piece, x, y, height, facing, after, z]: as in
        // Byt, but a size above 1 is the height in game pixels (the cellar sheet, tools/cellar.py, or its real art), and
        // z 1 draws a piece in front of the one it stands on (the jars and the apples on the shelf unit). The sledge
        // always waits the wrong way round (`wrong`). The light is on a timer switch by the stairs (`light`: seconds with
        // two / alone, `at` the switch): in the dark nothing new can be taken up. Upstairs the vánočka bakes instead of
        // the sun going down (`clock: 'oven'`, no `evening`). Won: the door opens and the one inside walks out (`rescue`),
        // with the thing in her hands (`from`, `after`: where and when it flies into the bag). The texts are in `say`;
        // `calls` are what she calls through the door as the pieces go in (after 3, 6, 8). A text given as a pair is
        // [with two, alone], as in the talk.
        { id: 'babi-sklep', name: 'Sklep', at: [54, 176], label: 'left', bg: 'ostrov-sklep', play: 'flat', code: 'SKLEP', ground: 274,
          thing: { id: 'kucharka', win: true, from: [150, 226], after: 2000 },
          flat: { seconds: 150, heavy: ['skrin', 'regal', 'kolo'], sheet: 'cellar', wrong: 'sane',
            evening: false, clock: 'oven', comfort: null, glance: [1, 1], start: { x: { ken: 180, kel: 168 }, y: 104 },
            light: { two: 20, one: 30, at: [144, 85] }, bulbs: [[96, 15], [80, 155]], window: [12, 22, 38, 42],
            rescue: 'monika', door: [160, 172, 186, 252], pile: true,
            mat: ['#7A6548', '#9C8562', '#5C4A33', '#8C7553'],
            names: { regal: 'regál' }, held: { skrin: 'skříň', regal: 'regál', kolo: 'kolo' },
            list: { ken: ['kolo', 'skrin', 'regal', 'lyze', 'zavareniny', 'jablka', 'sane', 'brambory', 'kun'],
              kel: ['brambory', 'kun', 'sane', 'lyze', 'regal', 'zavareniny', 'jablka', 'skrin', 'kolo'] },
            say: { start: 'Táhni věci na svá místa.', dusk: ['Vánočka voní! Pospěšte!', 'Vánočka voní! Pospěš si!'], lost: 'Vánočka se připálila!',
              won: ['Uklizeno!', 'Babi je volná!'], dark: 'Je tma! Klepni na vypínač.', out: ['Zhaslo! Klepněte na vypínač.', 'Zhaslo! Klepni na vypínač.'],
              free: ['„Děkuju, zlatíčka! Jste moji hrdinové!“', '„Děkuju, zlatíčko! Ty jsi ale šikula!“'],
              calls: [[3, ['„Slyším vás! Jen tak dál!“', '„Slyším tě! Jen tak dál!“']], [6, '„Už vidím světlo!“'], [8, '„Ještě kousek!“']] },
            places: [['lyze', 22, 104, 54, 0], ['kolo', 72, 108, 28, 0], ['sane', 116, 126, 14, 1],
              ['regal', 32, 236, 52, 0], ['zavareniny', 32, 199, 12, 0, 'regal', 1], ['jablka', 32, 216, 12, 0, 'regal', 1],
              ['skrin', 78, 234, 56, 0], ['brambory', 110, 246, 20, 0], ['kun', 136, 252, 22, -1]] },
          talk: [['', 'Ve sklepě je hromada věcí. Za dveřmi někdo volá: „Jsem v pořádku, jen nemůžu ven!“'], ['hero', ['Nebojte se! Uklidíme to.', 'Nebojte se! Uklidím to.']],
            ['', 'Táhni věci na svá místa. Klepnutím je otočíš.'],
            ['', ['Skříň, regál a kolo jsou těžké. Chyťte je oba, každý z jedné strany.', 'Skříň, regál a kolo jsou těžké, ale ty je zvládneš.']],
            ['', ['Světlo svítí jen chvilku. Když zhasne, klepněte na vypínač.', 'Světlo svítí jen chvilku. Když zhasne, klepni na vypínač.']],
            ['', ['Nahoře se peče vánočka. Pospěšte, ať se nepřipálí!', 'Nahoře se peče vánočka. Pospěš si, ať se nepřipálí!']]] },
      ],
      done: [['monika', 'Děkuju, zlatíčka! Bez vás bych tam seděla až do Silvestra.'],
        ['monika', 'Šla jsem pro ozdoby na stromeček. A v krabici jsem našla kuchařku prababi Marušky!'],
        ['monika', 'Pojďte, uděláme podle ní chlebíčky!']],
    },
    // Praděda Václav, the same Václav as in Australia's film, came back and lived in Ostrov with prababi Maruška, who
    // cooked Czech food, and for the kids' summer camp in Manětín too. He painted. Both are remembered, not met.
    // The place ends with the Christmas concert on the square, and then Christmas evening at Babi Monika's (its `done` lines).
    {
      id: 'vaclav', name: 'Praděda a prababi', area: 'Ostrov', region: 'ostrov',
      saves: [],
      look: { sky: '#BFD8EE', far: '#E8F0F8', far2: '#9DB6CF', ground: '#EEF3F9', line: '#B9C9DB' },
      scenes: [
        // Prababi Maruška's chlebíčky from her kuchařka (mode 'learn'), read out by Babi Monika at Christmas. Maruška is
        // remembered: an old photo of her kitchen opens it ('maruska', game.js; there is no picture of her yet).
        { id: 'vaclav-kuchyne', name: 'Maruščina kuchyně', at: [108, 180], label: 'below', bg: 'maruska-kitchen', play: 'kitchen', code: 'CHLEBA', thing: { id: 'fotka', win: true }, cast: ['monika'],
          kitchen: { mode: 'learn', dishes: ['sunkovy', 'vajickovy', 'syrovy', 'salamovy', 'sevsim'], jars: ['sul', 'paprika', 'skorice'], book: { acc: 'kuchařku prababi Marušky', from: 'z kuchařky prababi Marušky' } },
          say: { won: ['Plný tác!', 'Udělali jste všech pět chlebíčků z kuchařky prababi Marušky.'] },
          talk: [['', 'Prababi Maruška vařila v Ostrově česká jídla.', 'maruska', 'maruska'],
            ['', 'A v létě vařila pro celý dětský tábor v Manětíně.', 'maruska', 'maruska'],
            ['monika', 'Tohle je kuchařka prababi Marušky. Na Vánoce vždycky dělala chlebíčky. Uděláme je podle ní!'],
            ['monika', ['Co na chlebíček patří, je na poličce. Každý z vás vidí jen půlku, tak si to řekněte!', 'Co na chlebíček patří, je na poličce. Vyber to správné!']],
            ['monika', ['Pak oba krájíte, mažete a obkládáte. Každý svůj chlebíček!', 'Pak budeš krájet, mazat a obkládat. Jako v lahůdkách!']]] },
        // The summer camp in Manětín, as an old photo comes to life (mode 'serve'): hungry campers at the tables in
        // the meadow, the field kitchen under its canopy, prababi Maruška's dishes on the menu.
        { id: 'vaclav-tabor', name: 'Tábor v Manětíně', at: [148, 252], label: 'left', bg: 'manetin-camp', play: 'kitchen', code: 'TABOR', thing: { id: 'stetec', win: true }, cast: ['monika'],
          kitchen: { mode: 'serve', seconds: 240, need: [6, 10], lives: [3, 4], tickets: [3, 4], patience: 55, every: [17, 23], guests: 'campers',
            first: ['babovka', 'babovka'], menu: [['babovka', 0], ['knedliky', 0], ['strudl', 40], ['rizeksalat', 80]],
            stations: [
              { k: 'pass', x: 140, y: 90 },
              { k: 'crate', of: 'mouka', x: 14, y: 122 }, { k: 'crate', of: 'jahody', x: 36, y: 122 }, { k: 'crate', of: 'mak', x: 58, y: 122 },
              { k: 'crate', of: 'maso', x: 80, y: 122 }, { k: 'crate', of: 'brambory', x: 102, y: 122 },
              { k: 'pot', x: 176, y: 118 }, { k: 'pot', x: 176, y: 146 }, { k: 'pan', x: 176, y: 174 }, { k: 'oven', x: 176, y: 204 }, { k: 'oven', x: 176, y: 236 },
              { k: 'pound', x: 18, y: 192 }, { k: 'crumb', x: 40, y: 192 }, { k: 'bowl', x: 62, y: 192 }, { k: 'roll', x: 84, y: 192 },
              { k: 'counter', x: 106, y: 192 }, { k: 'counter', x: 128, y: 192 }] },
          say: { won: ['Tábor je najedený!', 'Táborníci volají: Ještě! Ještě!'] },
          talk: [['', 'Stará fotka z léta: dětský tábor v Manětíně.', '', 'tabor'],
            ['', 'Hlavní kuchařkou tábora byla prababi Maruška.', 'maruska', 'tabor'],
            ['monika', 'Táborníci přišli z lesa a mají hlad jako vlci! Pomozte v kuchyni.'],
            ['', ['Kellyn bere věci z beden a připravuje je. Kendrick hlídá sporák a nosí na okénko.', 'Ber věci z beden, připrav je a nos hotové na okénko.']]] },
        // In their living room, on an easel: a winter landscape painted wet on wet, one layer after another, inside
        // faint pencil lines (play 'paint', Room.course.paint). The picture is made in code from the shapes below, on
        // a canvas of 176 x 176 (`canvas`: where it stands on the screen) cut into cells of 4 x 4: the room counts the
        // cells painted. Each layer (`steps`) has its colours (shown on the palette), brushes (`r`: Kellyn's, Kendrick's,
        // alone) and tips (Kendrick's and Kellyn's with two, alone). A layer can be called done from `enough` of it
        // painted (Hotovo, both of them), closes by itself at `auto`, and earns a gold dot from `gold`. With two,
        // Kellyn has the big easy parts (the upper sky, the big mountain, the mist, the snow), Kendrick the fiddly ones.
        // Trees are tapped onto the snow (`trees.band`, rows of the canvas) and tapped again to grow: `need` alone and
        // with two, `most` at most, `gap` apart. The painting is kept in the save (S.save.paint) and hangs at the end.
        { id: 'vaclav-malovani', name: 'Malování', at: [128, 180], label: 'right', bg: 'maruska-flat', play: 'paint', code: 'OBRAZ', thing: { id: 'zpevnik', win: true }, cast: ['monika'],
          paint: { canvas: [8, 26, 176, 176], cell: 4, enough: 0.6, auto: 0.92, gold: 0.85, horizon: 108, split: 54,
            // back to front: the far mountain, the big one on the left, the little near one; right of a ridge is in the light
            mountains: [{ poly: [[60, 108], [96, 62], [108, 56], [124, 46], [146, 64], [176, 74], [176, 108]], ridge: [[124, 46], [128, 64], [124, 84], [131, 108]] },
              { poly: [[0, 108], [0, 90], [16, 78], [30, 60], [46, 40], [60, 56], [72, 64], [92, 76], [110, 108]], ridge: [[46, 40], [50, 58], [47, 78], [53, 108]] },
              { poly: [[120, 108], [150, 86], [160, 80], [176, 88], [176, 108]], ridge: [[160, 80], [163, 94], [161, 108]] }],
            caps: [[[46, 40], [57, 55], [52, 53], [49, 57], [45, 51], [40, 54], [37, 52]], [[124, 46], [137, 59], [132, 57], [128, 61], [124, 55], [118, 56], [113, 52]]],
            mist: [90, 108], lake: [84, 124, 66, 13],
            cabin: { walls: [134, 142, 24, 18], roof: [[130, 143], [146, 129], [162, 143]], chimney: [151, 130, 4, 8], window: [139, 147, 6, 6], door: [149, 149, 6, 11] },
            trees: { band: [113, 174], need: [4, 6], most: 12, gap: 8 },
            steps: [
              { k: 'sky', name: 'Nebe', colors: ['#2C3E78', '#BB9DC2', '#F6D9A6'], r: [8, 6, 10],
                tip: ['Nebe! Ty maluješ dole u hor, Kellyn nahoře.', 'Nebe! Ty maluješ nahoře, Kendrick dole u hor.', 'Nebe! Nahoře tmavě modré, dole u hor růžové.'] },
              { k: 'hills', name: 'Hory', colors: ['#8591BE', '#56638F'], r: [8, 6, 10],
                tip: ['Hory! Ty maluješ vpravo, Kellyn tu velkou vlevo.', 'Hory! Ty tu velkou vlevo, Kendrick vpravo.', 'Hory! Maluj uvnitř tužkové čáry.'] },
              { k: 'peaks', name: 'Sníh na horách', colors: ['#F6F8FB', '#BCC6DC'], r: [8, 4, 7],
                tip: ['Na vrcholky bílý sníh! Kellyn dělá mlhu.', 'Pod horami je mlha. Maluj dole bílou.', 'Na vrcholky sníh a pod hory mlhu.'] },
              { k: 'snow', name: 'Jezero a sníh', colors: ['#B8D0E2', '#F1F3F7'], r: [8, 6, 10],
                tip: ['Zamrzlé jezero! Ty led, Kellyn sníh kolem.', 'Kolem jezera je sníh. Maluj všude bílou!', 'Zamrzlé jezero a kolem dokola sníh.'] },
              { k: 'trees', name: 'Stromečky', colors: ['#3F6B4F', '#2E4A3A'],
                tip: ['Šťastné stromečky! Klepni na sníh.', 'Šťastné stromečky! Klepni na sníh.', 'Šťastné stromečky! Klepni na sníh.'] },
              { k: 'cabin', name: 'Chaloupka', colors: ['#8A5A34', '#FFD27A'], r: [4, 4, 5],
                tip: ['Chaloupka! Namaluj ji. Kellyn klepne na okno a na komín.', 'Klepni na okýnko, ať svítí. Pak na komín.', 'Chaloupka! Namaluj ji, pak klepni na okno a na komín.'] },
            ] },
          say: { won: ['Obraz je hotový!', 'Babi Monika ho pověsí na zeď. A dává zpěvník na koncert!'] },   // the zpěvník flies into the bag just before (thing.win)
          talk: [['', 'Praděda Václav rád maloval.', 'vaclav'],
            ['', 'Malovat se dá i mokrou barvou do mokré. Barvy se pak na plátně samy míchají.', 'vaclav'],
            ['monika', ['Namalujete spolu zimní krajinu? Předkreslila jsem vám ji tužkou.', 'Namaluješ zimní krajinu? Předkreslila jsem ti ji tužkou.']],
            ['hero', ['Jasně! Každý jedním štětcem.', 'Jasně, to zvládnu!']],
            ['monika', 'Pěkně pomalu, vrstvu po vrstvě. Nikam nespěcháme.'],
            ['', ['Táhněte prstem po plátně. Kde se vaše barvy potkají, samy se smíchají.', 'Táhni prstem po plátně. Barvy se samy smíchají.']]] },
        // Christmas evening on the square in Ostrov: the band plays a carol (play 'drums', as at Strahov), and then the
        // place ends with the finale at Babi Monika's. Opened by the zpěvník, won at Malování.
        { id: 'vaclav-koncert', name: 'Vánoční koncert', at: [102, 152], label: 'right', bg: 'ostrov-concert', play: 'drums', code: 'KOLEDA', pickup: 'drumstick', cast: ['alan', 'monika'],
          drums: { pass: 0.55, passKel: 0.5, lanes: { ken: 5, kel: 3 }, crowd: ['monika', 'fadi', 'kladis'], winter: true, song: {   // a little easier than Strahov: the carol is denser
            // "Půjdem spolu do Betléma", a Czech carol (traditional, public domain), in G major. The guitar plays the tune
            // as it is sung, in the game's 4-beat bars (two sung 2/4 bars to a |). A note written X^Y (a run) is one tap:
            // one pick, the other pitches hammered on or pulled off, sharing its length (room.js sheet()). The carol's
            // quick sixteenths ("duj-daj", "Je-žíš-ku", "bu-du") sound true without a tap every 0.16 s.
            title: 'Půjdem spolu do Betléma', bpm: 92, beats: 96,
            // [beat, what the section is, what is cheered as it comes]
            sections: [[0, 'Předehra'], [8, 'Sloka', 'Zpívejte s námi!'], [16, 'Refrén', 'Refrén!'], [32, 'Sloka 2', 'Rolničky!'], [40, 'Refrén 2', 'Refrén!'], [56, 'Sloka 3', 'A teď basa!'], [64, 'Refrén 3'], [80, 'Ještě jednou!', 'Ještě jednou!'], [92, 'Finále', 'Finále!']],
            big: 80,                                      // the last refrain: a note on a bar's first beat sends the kids up in the air
            // předehra; three stanzas (verse, refrain); the refrain once more; "ko-lé-bat" broadened, the last held
            guitar:
              'G4 D4 B4 G4 | C#5^D5^E5^D5 C#5^D5^E5^D5 C#5^D5^E5^C#5 D5 |' +
              'G4:.5 G4:.5 D4:.5 D4:.5 B4:.5 B4:.5 G4:.5 G4:.5 | C#5^D5^E5^D5 C#5^D5^E5^D5 C#5^D5^E5^C#5 D5 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4:.5 B4:.5 G4:.5 B4:.5 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4:.5 B4:.5 G4 |' +
              'G4:.5 G4:.5 D4:.5 D4:.5 B4:.5 B4:.5 G4:.5 G4:.5 | C#5^D5^E5^D5 C#5^D5^E5^D5 C#5^D5^E5^C#5 D5 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4:.5 B4:.5 G4:.5 B4:.5 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4:.5 B4:.5 G4 |' +
              'G4:.5 G4:.5 D4:.5 D4:.5 B4:.5 B4:.5 G4:.5 G4:.5 | C#5^D5^E5^D5 C#5^D5^E5^D5 C#5^D5^E5^C#5 D5 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4:.5 B4:.5 G4:.5 B4:.5 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4:.5 B4:.5 G4 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4:.5 B4:.5 G4:.5 B4:.5 |' +
              'C5:.5 C5^E5:.5 A4 B4:.5 B4^D5:.5 G4 | A4:.5 A4:.5 G4^F#4^E4^D4 G4 B4 |' +
              'G4:4 |',
            // Kellyn alone: roots and fifths, G held under "dujdaj" like the bagpipes' drone; twins in stanza 2, all twins in stanza 3
            bass:
              'G2:2 D2:2 | G2:2 A2 D2 |' +
              'G2 D2 G2 D2 | G2:2 A2 D2 |' +
              'A2 D2 G2 E2 | A2 D2 G2 E2 |' +
              'A2 D2 G2 E2 | A2 D2 G2 D2 |' +
              'G2 D2:.5 D2:.5 G2 D2 | G2 G2:.5 G2:.5 A2 D2 |' +
              'A2 D2:.5 D2:.5 G2 E2 | A2 D2:.5 D2:.5 G2 E2 |' +
              'A2 D2:.5 D2:.5 G2 E2 | A2 D2 G2 D2 |' +
              'G2:.5 G2:.5 D2:.5 D2:.5 G2:.5 G2:.5 D2:.5 D2:.5 | G2:.5 G2:.5 G2:.5 G2:.5 A2:.5 A2:.5 D2 |' +
              'A2:.5 A2:.5 D2:.5 D2:.5 G2:.5 G2:.5 E2:.5 E2:.5 | A2:.5 A2:.5 D2:.5 D2:.5 G2:.5 G2:.5 E2:.5 E2:.5 |' +
              'A2:.5 A2:.5 D2:.5 D2:.5 G2:.5 G2:.5 E2:.5 E2:.5 | A2:.5 A2:.5 D2:.5 D2:.5 G2 D2 |' +
              'A2 D3 G2 E2:.5 E2:.5 | A2 D3 G2 E2:.5 E2:.5 |' +
              'A2 D3 G2 E2:.5 E2:.5 | A2 D3 G2:2 |' +
              'G1:4 |',
            // Kellyn with two: only the root. Stanza 1 once a sung bar, then the refrains every beat, stanza 3 all every beat
            easy:
              'G2:4 | G2:2 A2 D3 |' +
              'G2:2 G2:2 | G2:2 A2 D3 |' +
              'A2:2 G2:2 | A2:2 G2:2 |' +
              'A2:2 G2:2 | A2:2 G2:2 |' +
              'G2:2 D3:2 | G2:2 A2 D3 |' +
              'A2 D3 G2 E2 | A2 D3 G2 E2 |' +
              'A2 D3 G2 E2 | A2 D3 G2:2 |' +
              'G2 D3 G2 D3 | G2 G2 A2 D3 |' +
              'A2 D3 G2 E2 | A2 D3 G2 E2 |' +
              'A2 D3 G2 E2 | A2 D3 G2 D3 |' +
              'A2 D3 G2 E2 | A2 D3 G2 E2 |' +
              'A2 D3 G2 E2 | A2 D3 G2:2 |' +
              'G2:4 |',
            // Alan: hi-hat eighths for sleigh bells, a polka "um-pa"; the bells shaken in stanza 2, the kick doubled in stanza 3, crashes at the end
            drums:
              '0:khc .5:h 1:h 1.5:h 2:kh 2.5:h 3:h 3.5:h |' +
              '0:kh .5:h 1:h 1.5:h 2:kh 2.5:h 3:t 3.5:t |' +
              '0:khc .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:s 3.5:t |' +
              '0:khc .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:sh 3.5:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:s 3.25:s 3.5:t 3.75:t |' +
              '0:khc .5:h .75:h 1:sh 1.5:h 1.75:h 2:kh 2.5:h 2.75:h 3:sh 3.5:h 3.75:h |' +
              '0:kh .5:h .75:h 1:sh 1.5:h 1.75:h 2:kh 2.5:h 3:s 3.5:t |' +
              '0:khc .5:h .75:h 1:sh 1.5:h 1.75:h 2:kh 2.5:h 2.75:h 3:sh 3.5:h 3.75:h |' +
              '0:kh .5:h .75:h 1:sh 1.5:h 1.75:h 2:kh 2.5:h 2.75:h 3:sh 3.5:h 3.75:h |' +
              '0:kh .5:h .75:h 1:sh 1.5:h 1.75:h 2:kh 2.5:h 2.75:h 3:sh 3.5:h 3.75:h |' +
              '0:kh .5:h 1:sh 1.5:h 2:kh 2.5:h 3:s 3.25:s 3.5:t 3.75:t |' +
              '0:khc .5:kh 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:kh .5:kh 1:sh 1.5:h 2:kh 2.5:kh 3:s 3.5:t |' +
              '0:khc .5:kh 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:kh .5:kh 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:kh .5:kh 1:sh 1.5:h 2:kh 2.5:kh 3:sh 3.5:h |' +
              '0:kh .5:kh 1:sh 1.5:h 2:kh 2.5:kh 3:t 3.25:t 3.5:t 3.75:t |' +
              '0:khc .5:h .75:h 1:sh 1.5:kh 2:kh 2.5:kh 2.75:h 3:sh 3.5:h 3.75:h |' +
              '0:khc .5:h .75:h 1:sh 1.5:kh 2:kh 2.5:kh 2.75:h 3:sh 3.5:h 3.75:h |' +
              '0:khc .5:h .75:h 1:sh 1.5:kh 2:kh 2.5:kh 2.75:h 3:sh 3.5:h 3.75:h |' +
              '0:khc .5:h 1:sh 1.5:h 2:kc 3:ks 3.25:s 3.5:t 3.75:t |' +
              '0:kc |',
          } },
          say: { won: ['Celé náměstí zpívá s vámi!', 'Takové Vánoce Ostrov dlouho neviděl.'] },
          talk: [['', 'Večer na náměstí v Ostrově. Svítí velký vánoční strom a padá sníh.'],
            ['alan', ['Veselé Vánoce, parťáci! Mám tu koncert, a zase bez kapely!', 'Veselé Vánoce! Mám tu koncert, a zase bez kapely!']],
            ['hero', ['My jsme tvoje kapela!', 'Já budu tvoje kapela!']],
            ['monika', 'Ve zpěvníku je krásná koleda. Zahrajte nám ji!'],
            ['alan', 'Bubny nechte mně. Kendricku, ty vezmi kytaru. Kellyn, ty basu!'],
            ['alan', ['Naše koleda se jmenuje Půjdem spolu do Betléma. Hrajte noty, až dojedou na čáru. Raz, dva, tři, čtyři!', 'Naše koleda se jmenuje Půjdem spolu do Betléma. Hraj noty, až dojedou na čáru. Raz, dva, tři, čtyři!']]] },
      ],
      // The end of Ostrov: Christmas evening at Babi Monika's flat (`finale`: its picture), with the painting on her wall.
      done: [['', 'Po koncertě jdou všichni k Babi Monice. Svítí stromeček a voní cukroví.'],
        ['monika', ['Váš obraz už visí na zdi. Krásnější dárek jsem ještě nedostala!', 'Tvůj obraz už visí na zdi. Krásnější dárek jsem ještě nedostala!']],
        ['hero', 'Veselé Vánoce, Babi!'], ['monika', ['Veselé Vánoce, děti!', 'Veselé Vánoce!']]],
      finale: 'monika-flat',
    },
  ],
};
