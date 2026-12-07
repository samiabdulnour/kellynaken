// The rules of a game session, shared by the server and the page.
//
// The game is always played by the two of them together, each on their own device. One room holds what they share:
// who is here, how far they have got, where they are, and the scene being played. Each device shows its own hero
// and reports what happens to it; the room counts lives and hits and decides when a scene is won or lost.
// On the server this file runs for real (server.mjs). With ?solo in the address the page runs it by itself,
// for trying things out on one device.
//
// Messages a device sends:
//   zoom {to}           go to another map: 'planet', 'map' (Czechia) or a region ('praha', 'australia')
//   play {place, index} start a level from its pin on a region's map
//   next                the next line of the story               done             leave a scene that has no game yet
//   ev {e, ...}         something that counts: hurt, hit, miss, pick, finish, pad, find, flip, grab, pull, crane, drop (a storey, a salon customer let go,
//                       or a piece of the message a seagull lets fall), beat (an enemy), got (a coin, a clue, a piece on the list or of the message),
//                       revive (a partner out of their bubble), place (a piece of furniture put in), wave (the first wave on the beach), steal (a seagull's),
//                       light (the cellar's switch pressed: its light is on again for a while),
//                       coffee {id} (a tap on an official from the building office, Pergola: káva on his round, baklava at the table),
//                       gate {i, ok} (a slalom gate ridden through, or missed), ko {i} (a thing or a row of birds knocked out:
//                       by the boomerang, or in the slalom by a snowball thrown by the one riding along)
//   fx {...}            something only to show on the other device (a jump, a shot, a drum tap)
//   cont / retry        after a scene is won / lost              home             back to the map after a rescue
//   back                up one level: from a level to its map, from a region's map to the map around it
//   pause / resume      stop a game for both of them, and carry on from exactly where it stopped
//   gate {place, index} the lock of the new level              use {id}         a thing from the bag, used on the lock
//   thing {id}          a thing picked up (on a level's picture, on its way, or at the old level's place)
//   look                from a lock whose thing was left behind in the level before: to that level's place, where it
//                       still lies, to pick it up (thing, from: 'look'); then back to the lock (back, from: 'look')
// The room answers everyone with its whole state after every change.
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

  // A song's parts, as written in world.js. A lead sheet ('A4:2 C5 ...': a note and its octave, then its length in
  // beats when it is not one; the bars between | are only there to read it by) becomes [beat, midi, length], one
  // note after another. A run ('C#5^D5^E5^D5', its length written as usual) is one note and one tap: its pitches share
  // its length, the first picked and the others hammered on or pulled off. It becomes [beat, midi, length, run]:
  // `midi` is where it lands (that sets its lane), `run` every pitch (for the sound). A drum tab (bar by bar: where in
  // the bar and what is hit there, '0:kh 1:sh') becomes [beat, kind].
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, KIT = { k: 'kick', s: 'snare', h: 'hat', t: 'tom', c: 'cymbal' };
  function sheet(text) {
    const out = []; let b = 0;
    for (const tok of text.split(/[\s|]+/)) {
      const m = /^([A-G]#?\d(?:\^[A-G]#?\d)*)(?::([\d.]+))?$/.exec(tok); if (!m) continue;
      const len = m[2] ? +m[2] : 1, run = m[1].split('^').map((p) => 12 * (+p[p.length - 1] + 1) + STEP[p[0]] + (p[1] === '#' ? 1 : 0));
      out.push(run.length > 1 ? [b, run[run.length - 1], len, run] : [b, run[0], len]); b += len;
    }
    return out;
  }
  function tab(text) {
    const out = [];
    text.split('|').forEach((bar, i) => { for (const tok of bar.trim().split(/\s+/)) { const [at, what] = tok.split(':'); if (what) for (const k of what) if (KIT[k]) out.push([i * 4 + +at, KIT[k]]); } });
    return out.sort((x, y) => x[0] - y[0]);
  }

  // What a scene throws at the players, made from a seed so both devices get exactly the same.
  const course = {
    // `at` is when a thing reaches the surfer. A gentle start to learn on: three far apart (a fin, a fin, a parrot).
    // Then they come ever closer together, and the last few come in a quick row, the finale. A jump lasts about
    // 0.7 s, so even the closest leave time to land before the next. Up in the air: the pick-up, and a heart.
    run(seed, sc) {
      const cfg = sc.run, r = rng(seed), obs = [], pickAt = sc.pickup ? cfg.seconds * 0.3 : null, end = cfg.seconds - 2;
      const heartAt = cfg.heart ? cfg.seconds * cfg.heart : null, clear = [pickAt, heartAt].filter((p) => p !== null);
      const FIRST = [3, 5.6, 8.2], FINALE = 5, from = FIRST[2] + 2.2, last = end - FINALE + 1;
      FIRST.forEach((at, i) => obs.push({ at, high: !!cfg.high && i === 2 }));
      for (let at = from; at < last - 1;) {
        const near = clear.find((p) => Math.abs(at - p) < 0.9); if (near !== undefined) { at = near + 1; continue; }   // keep the way to a pick-up clear
        const kinds = obs.slice(-3).map((o) => o.high), roll = r() < 0.4;                // a good mix: never four fins or three parrots in a row
        obs.push({ at, high: !!cfg.high && (kinds.every((h) => !h) || (roll && !(kinds[1] && kinds[2]))) });
        at += 1.95 - 0.85 * ((at - from) / (last - from)) + r() * 0.35;
      }
      for (let k = 0; k < FINALE; k++) obs.push({ at: last + k, high: !!cfg.high && k % 2 === 1, finale: true });   // jump, stay, jump, stay, jump
      return { obs, pickAt, heartAt, finale: last };
    },
    // The slalom (`run.mode: 'slalom'`, game.js Slalom): the run seen from above, steered side to side through gates.
    // One list of rows, sorted by `at` (when a row reaches the riders' line) and numbered by `i`:
    //   gate  {x, w, c}       two poles (two buoys) to ride between; c 'a' or 'b', the two colours taking turns
    //   pair  {x, xs, w}      two doors side by side (Kellyn's pink on the left, Kendrick's blue on the right); any door counts
    //   gold  {x, w}          Kendrick's extra gate, out to the side: on his phone only, it changes no stars
    //   thing {kind, x, hw, tall, move, inside}   to steer round (hw: its half width); a low one may be jumped, a tall
    //                         one never. `inside`: on the straight line between two gates (else just outside a gate,
    //                         where it only catches one who swings too wide). A fin slides to and fro (`move`).
    //   jump  {kind}          across the whole width (a trunk, a wave): Skok over it
    //   duck  {kind, n}       a row of n birds at head height: ▼ under them
    //   heart {x}, pick {x}   on the line, to ride into; half {show}   the halfway banner (looks only; drawn at `show`)
    // The gates: four to learn on, the main part (ever closer, ever further out), a quick finale. Between two gates
    // (from the fourth on) one thing at most: first the pick-up, the heart and the gold gates; then each new kind once,
    // on its own (a tree outside a gate, a row of birds, a row to jump, a low thing on the line); then a mix. A
    // young child (80 px/s sideways after 0.4 s to react) can reach every gate from the one before. The room keeps
    // the rows (never in the state it sends round); both phones make exactly the same from the seed.
    slalom(seed, sc) {
      const R = sc.run, C = R.slalom, r = rng(seed), T = R.seconds, MID = 96, [E0, E1] = C.edge;
      const ms = (v) => Math.round(v * 1000) / 1000, prog = (at) => clamp(at / T, 0, 1), any = (list) => list[Math.floor(r() * list.length)];
      const width = (at) => Math.round(C.gate[0] + (C.gate[1] - C.gate[0]) * prog(at));
      const HW = { spruce: 9, rock: 8, snowman: 7, reef: 10, fin: 6 }, TALL = C.things.tall, LOW = C.things.low;
      // INSIDE: the shortest gap with a thing on the line in its middle (0.75 s from both gates); ROW: the shortest with a
      // row across it (0.67 s from both); AWAY: an outside thing comes this long after its gate, and CLEAR: at least this
      // far beyond the gate's outer pole; LEAST: the fewest things in a run, MOST: the most rows of each kind
      const LEARN = [[3.0, 12], [4.8, 16], [6.6, 20], [8.4, 24]], FIN = 6, FGAP = 1.2, FSWING = 34, DOOR = 30;
      const INSIDE = 1.5, ROW = 1.35, AWAY = 0.4, CLEAR = 4, LEAST = 8, MOST = { jump: 5, duck: 6 };
      const finFrom = T - 1.5 - (FIN - 1) * FGAP;
      // 1. the gates
      const gates = []; let side = 1;
      for (const [at, a] of LEARN) { gates.push({ at, x: MID + side * a, learn: true }); side = -side; }
      for (let at = 10.4; at <= finFrom - FGAP + 1e-9;) {                              // the finale starts at least 1.2 s after the last main gate
        const u = (at - 10.4) / (finFrom - 10.4);
        gates.push({ at: ms(at), x: Math.round(MID + side * (C.swing[0] + (C.swing[1] - C.swing[0]) * u + r() * 8 - 4)) }); side = -side;
        at += C.gap[0] + (C.gap[1] - C.gap[0]) * u + r() * 0.15;
      }
      for (let k = 0; k < FIN; k++) { gates.push({ at: ms(finFrom + k * FGAP), x: MID + side * FSWING, fin: true }); side = -side; }
      gates.forEach((g, k) => { g.k = 'gate'; g.w = width(g.at); g.c = k % 2 ? 'b' : 'a'; });
      // 2. three pair gates: the main-part gate nearest each time (never a learning or finale gate, never two side by side)
      const nextToPair = (k) => (gates[k - 1] && gates[k - 1].k === 'pair') || (gates[k + 1] && gates[k + 1].k === 'pair');
      for (const p of C.pairs) {
        let best = -1;
        gates.forEach((q, k) => { if (!q.learn && !q.fin && q.k === 'gate' && !nextToPair(k) && (best < 0 || Math.abs(q.at - p * T) < Math.abs(gates[best].at - p * T))) best = k; });
        if (best >= 0) Object.assign(gates[best], { k: 'pair', x: MID, xs: [MID - DOOR, MID + DOOR] });
      }
      // 3. on the piste, and each gate within reach of the one before (a pair: from and to each of its doors)
      for (const g of gates) if (g.k === 'gate') g.x = Math.round(clamp(g.x, E0 + g.w / 2 + 10, E1 - g.w / 2 - 10));
      const doors = (g) => (g.k === 'pair' ? g.xs : [g.x]);
      for (let k = 1; k < gates.length; k++) {
        const a = gates[k - 1], b = gates[k], can = 80 * (b.at - a.at - 0.4);
        if (b.k === 'pair') continue;                                                 // its doors stay where they are
        for (const xa of doors(a)) {
          const over = Math.abs(b.x - xa) - (a.w + b.w) / 2 + 12 - can;
          if (over > 0) b.x = Math.round(b.x + Math.sign(xa - b.x) * Math.ceil(over));
        }
      }
      // 4. what lies between two gates. gaps[j] runs from gate a to gate b; the finale's own gaps come last.
      const gaps = [];
      for (let k = 3; k < gates.length - 1; k++) { const a = gates[k], b = gates[k + 1]; gaps.push({ a, b, gap: b.at - a.at, mid: (a.at + b.at) / 2, fin: !!a.fin, use: null, calm: false }); }
      const line = (G, f) => G.a.x + (G.b.x - G.a.x) * f;                            // the straight line between the two gate centres
      const rows = [], put = (G, o) => { rows.push(o); G.use = o.k; G.row = o; return o; };
      const thing = (kind, at, x, on) => {
        const o = { k: 'thing', kind, at: ms(at), x: Math.round(clamp(x, E0 + HW[kind] + 2, E1 - HW[kind] - 2)), hw: HW[kind], tall: TALL.includes(kind) };
        if (on) o.inside = true;
        if (kind === 'fin') o.move = { a: 8 + Math.round(10 * prog(at)), p: 2.6 };      // it sits at x itself at its own `at`
        return o;
      };
      // inside: low, on the line in the middle of a long gap: jumped, or passed before or after it. outside: 0.4 s
      // after gate a, beyond its outer pole, clear of a rider going straight through any part of the gate.
      const inside = (G, kind) => (G.gap >= INSIDE - 1e-9 ? thing(kind, G.mid, line(G, 0.5), true) : null);
      const outside = (G, kind) => {
        const a = G.a, out = Math.sign(a.x - MID) || 1, o = thing(kind, a.at + AWAY, a.x + out * (a.w / 2 + 14 + (HW[kind] - 6)));
        return a.k !== 'pair' && Math.abs(o.x - a.x) >= a.w / 2 + o.hw + CLEAR ? o : null;   // no room out there: a gate far out by the edge
      };
      const row = (k, G, n) => (k === 'duck' ? { k, kind: C.rows.duck, at: ms(G.mid), n: n || (C.rows.duck === 'crow' ? 4 + (r() < 0.5 ? 1 : 0) : 4) } : { k, kind: C.rows.jump, at: ms(G.mid) });
      const free = (G) => G && !G.fin && !G.use, quiet = (G) => !G || (G.use !== 'jump' && G.use !== 'duck' && !(G.row && G.row.inside));
      const first = (at) => { const j = gaps.findIndex((G) => at < G.b.at); return j < 0 ? gaps.length : j; };
      const claim = (at, ok) => { for (let j = first(at); j < gaps.length; j++) if (free(gaps[j]) && !gaps[j].calm && ok(gaps[j], j)) return j; return -1; };
      // the specials take a gap's place: the pick-up (to jump into), the heart, the gold gates (never next to a pair gate)
      let pickJ = -1;
      if (sc.pickup) { pickJ = claim(0.3 * T, () => true); if (pickJ >= 0) put(gaps[pickJ], { k: 'pick', at: ms(gaps[pickJ].mid), x: Math.round(line(gaps[pickJ], 0.5)) }); }
      if (R.heart) { const j = claim(R.heart * T, () => true); if (j >= 0) put(gaps[j], { k: 'heart', at: ms(gaps[j].mid), x: Math.round(line(gaps[j], 0.5)) }); }
      for (const p of C.gold) {
        const j = claim(p * T, (G) => G.a.k !== 'pair' && G.b.k !== 'pair'); if (j < 0) continue;
        const G = gaps[j], out = Math.sign(G.a.x - MID) || 1;
        put(G, { k: 'gold', at: ms(G.mid), x: Math.round(clamp(line(G, 0.5) + out * 34, E0 + 18, E1 - 18)), w: 28 });
      }
      // each new kind once, in this order: a tree outside a gate (after the fourth), the first row of birds (after 12 s)
      // and the first row to jump (after 15 s), each on its own: no row just before it, and nothing to do in the gap
      // after it (`calm`: an outside thing at most, which a rider on the line never meets); then the first low thing on
      // the line (after 18 s, in a gap of 1.5 s). Before its first, no kind comes in the mix.
      const known = { tall: 0, duck: Infinity, jump: Infinity, low: Infinity };      // from when on each kind may come (seconds)
      const isRow = (H) => !!H && (H.use === 'jump' || H.use === 'duck'), count = (k) => rows.filter((o) => o.k === k).length;
      const alone = (j) => { if (!gaps[j + 1].use) gaps[j + 1].calm = true; };
      const intro = (after, j0, ok) => claim(after, (G, j) => j > j0 && G.mid > after && !isRow(gaps[j - 1]) && gaps[j + 1] && !gaps[j + 1].fin && quiet(gaps[j + 1]) && ok(G));
      const tree = outside(gaps[0], any(TALL)); if (tree) put(gaps[0], tree);          // a tree just outside the fourth gate
      const duckJ = intro(12, 0, (G) => G.gap >= ROW - 1e-9);
      if (duckJ >= 0) { put(gaps[duckJ], row('duck', gaps[duckJ])); alone(duckJ); known.duck = gaps[duckJ].mid; }
      const jumpJ = intro(15, Math.max(0, duckJ), (G) => G.gap >= ROW - 1e-9);
      if (jumpJ >= 0) { put(gaps[jumpJ], row('jump', gaps[jumpJ])); alone(jumpJ); known.jump = gaps[jumpJ].mid; }
      const lowJ = claim(18, (G, j) => j > jumpJ && G.mid > 18 && G.gap >= INSIDE - 1e-9);
      if (lowJ >= 0) { put(gaps[lowJ], inside(gaps[lowJ], any(LOW))); known.low = gaps[lowJ].mid; }
      // the surf: after the boomerang is caught, the next two gaps open to it hold a fin to throw it at
      if (pickJ >= 0) {
        for (let j = pickJ + 1, n = 0; j < gaps.length && n < 2; j++) {
          const G = gaps[j]; if (!free(G) || G.calm || G.mid < known.low) continue;
          const o = G.a.k === 'pair' || G.gap >= INSIDE - 1e-9 ? inside(G, any(LOW)) : outside(G, any(LOW));
          if (o) { put(G, o); n++; }
        }
      }
      // the finale: a row to jump in its second gap, a row of birds in its fourth, nothing else
      const fins = gaps.filter((G) => G.fin);
      if (fins[1]) put(fins[1], row('jump', fins[1]));
      if (fins[3]) put(fins[3], row('duck', fins[3], C.rows.duck === 'crow' ? 5 : 4));
      // Then a mix: a thing 45%, a row to jump 20%, a row of birds 15%, nothing 20%. A row needs a gap of 1.35 s and
      // never comes next to another row (else a thing 60%, or nothing). A thing for gap G (low ones only once one has
      // come on the line): on the line 30% of the time before 0.4 T, 50% after, if the gap is 1.5 s; else outside (tall
      // or low, half and half; another kind if that one has no room, the smallest first); else on the line after all.
      // After a pair gate (the two come out of their doors far apart) only a thing on the line, or nothing.
      const place = (G, low) => {
        const lows = low ? LOW : [], onLine = () => (lows.length && !G.calm ? inside(G, any(lows)) : null);
        if (G.a.k === 'pair') return onLine();
        if (lows.length && !G.calm && G.gap >= INSIDE - 1e-9 && r() < (G.mid < 0.4 * T ? 0.3 : 0.5)) return onLine();
        const want = r() < 0.5 || !lows.length ? any(TALL) : any(lows), rest = [...TALL, ...lows].filter((k) => k !== want).sort((p, q) => HW[p] - HW[q]);
        for (const k of [want, ...rest]) { const o = outside(G, k); if (o) return o; }
        return onLine();
      };
      gaps.forEach((G, j) => {
        if (!free(G) || j === 0) return;
        const p = r(); let want = p < 0.45 ? 'thing' : p < 0.65 ? 'jump' : p < 0.8 ? 'duck' : null;
        const rowOk = (k) => !G.calm && known[k] < G.mid && G.gap >= ROW - 1e-9 && !isRow(gaps[j - 1]) && !isRow(gaps[j + 1]) && count(k) < MOST[k];
        if ((want === 'jump' || want === 'duck') && !rowOk(want)) want = r() < 0.6 ? 'thing' : null;
        if (want === 'thing') { const o = place(G, known.low < G.mid); if (o) put(G, o); }
        else if (want) { put(G, row(want, G)); G.mixed = true; }
      });
      // never fewer than LEAST things: a gap that drew nothing gets one, from the end of the run backwards; if that is
      // still too few (a short run, its gates far out), a row of the mix gives its gap up to one
      for (const swap of [false, true]) for (let j = gaps.length - 1; j > 0 && count('thing') < LEAST; j--) {
        const G = gaps[j]; if (swap ? !G.mixed : !free(G)) continue;
        const o = place(G, known.low < G.mid); if (!o) continue;
        if (swap) { rows.splice(rows.indexOf(G.row), 1); G.mixed = false; }
        put(G, o);
      }
      // the halfway banner: what counts is T/2 (a lost run past it starts again there); its flags are drawn there too
      // (`show`), or a little later, at the first moment (in steps of 0.05 s, 3 s at most) clear of a row to jump or duck
      // under by 0.6 s (the flags would look like one more thing to duck under), of a gate by 0.38 s, and of a thing or
      // something to ride into by 0.2-0.25 s (they would be lost in each other)
      const ROOM = { jump: 0.6, duck: 0.6, gold: 0.38, thing: 0.2, heart: 0.25, pick: 0.25 };
      const busy = (at) => rows.some((o) => Math.abs(o.at - at) < ROOM[o.k]) || gates.some((g) => Math.abs(g.at - at) < 0.38);
      let show = T / 2;
      while (busy(show) && show < T / 2 + 3) show = ms(show + 0.05);
      if (busy(show)) show = T / 2;
      rows.push(...gates, { k: 'half', at: T / 2, show });
      rows.sort((p, q) => p.at - q.at); rows.forEach((o, i) => { o.i = i; });
      return { rows, T, gates: gates.length, finale: finFrom };
    },
    // A walk along a street (or up a hill): what stands in the way, who walks and flies about, and what lies there
    // to collect. Laid out by hand in world.js, so the level gets harder towards its end; nothing here is random.
    // Enemies move by the clock, so both phones see them in the same place without telling each other.
    platform(sc) {
      const cfg = sc.platform;
      // A big sandcastle is two towers with a low wall between them: three blocks to stand on, drawn as one (the
      // first carries the picture, `whole` wide; the other two are 'part').
      const blocks = cfg.blocks.flatMap(([x, w, h, kind]) => (kind === 'castle'
        ? [{ x, w: w * 0.3, h, kind, whole: w }, { x: x + w * 0.3, w: w * 0.4, h: Math.round(h * 15 / 26), kind: 'part' }, { x: x + w * 0.7, w: w * 0.3, h, kind: 'part' }]
        : [{ x, w, h, kind }]));
      const top = (x, half) => blocks.reduce((m, b) => (x + (half || 0) > b.x && x - (half || 0) < b.x + b.w ? Math.max(m, b.h) : m), 0);   // what you stand on, there
      const foes = cfg.foes.map(([kind, x0, x1, h, speed, every], id) => ({ id, kind, x0, x1: x1 === undefined ? x0 : x1, h: h || 0, speed: speed || 0, every: every || 0 }));
      // `gull`: a piece a seagull swoops down on, and where it flies to and fro with it afterwards, [from, to]
      const items = cfg.items.map(([kind, x, h, gull], id) => ({ id, kind, x, h, gull: gull || null }));
      // A crab scuttles to and fro, and every `every` seconds digs itself into the sand for a while (HIDE) where it
      // stands, eyes out; it pops up again where it went in. Hidden, it neither bites nor can be hit.
      const HIDE = 2.2;
      function crab(f, t) {
        const c = f.every + HIDE, k = (Math.max(0, t) + f.id * 1.7) / c, n = Math.floor(k), u = (k - n) * c;
        const walked = f.every ? n * f.every + Math.min(u, f.every) : Math.max(0, t), len = Math.max(1, f.x1 - f.x0);
        const d = (walked * f.speed + (f.id * 37) % len) % (2 * len), out = d < len, hid = !!f.every && u >= f.every;
        return { id: String(f.id), x: f.x0 + (out ? d : 2 * len - d), y: f.h, dir: out ? 1 : -1, hidden: hid, rising: hid && u > c - 0.55, sank: hid ? u - f.every : null, popped: !hid && f.every && n > 0 ? u : null };
      }
      // Where an enemy is at time t: walkers and flyers go to and fro; a rolling cone comes down again and again, each
      // one an enemy of its own (id "foe.round"); a puddle and a jellyfish stay put.
      function at(f, t) {
        if (f.kind === 'puddle' || f.kind === 'jelly') return { id: String(f.id), x: f.x0, y: 0, dir: 0 };
        if (f.kind === 'crab') return crab(f, t);
        if (f.kind === 'cone') {                                                       // drops out of a pine tree, then rolls downhill
          const DROP = 0.6, n = Math.floor(t / f.every), u = t - n * f.every;
          if (t < 0 || f.x1 <= f.x0) return null;
          if (u < DROP) return { id: f.id + '.' + n, x: f.x1, y: top(f.x1, 3) + 40 * (1 - u / DROP), dir: -1, spin: 0, falling: true };
          const x = f.x1 - (u - DROP) * f.speed;
          return x < f.x0 ? null : { id: f.id + '.' + n, x, y: top(x, 3), dir: -1, spin: (u - DROP) * f.speed / 5 };
        }
        const len = Math.max(1, f.x1 - f.x0), d = ((Math.max(0, t) * f.speed + (f.id * 37) % len) % (2 * len)), out = d < len;
        const x = f.x0 + (out ? d : 2 * len - d);
        // flyers swoop low and up again (one flying low, at head height, keeps level: to crouch under); a magpie keeps
        // high (its dives are the phone's, game.js)
        const bob = f.kind === 'flyer' || f.kind === 'crow' ? Math.sin(t * 1.6 + f.id) * (f.h < 56 ? 2 : 12) : f.kind === 'magpie' ? Math.sin(t * 2.2 + f.id) * 5 : 0;
        return { id: String(f.id), x, y: f.h + bob, dir: out ? 1 : -1 };
      }
      // umbrellas to bounce on: [x, width, height of the top]; walked under, they are not in the way
      const springs = (cfg.springs || []).map(([x, w, h]) => ({ x, w, h }));
      // Ledges to jump up onto from below and stand on (an awning, a balcony, a plank of scaffolding, a branch):
      // [x, width, height of the top, kind]. Walked under, they are not in the way.
      const ledges = (cfg.ledges || []).map(([x, w, h, kind]) => ({ x, w, h, kind }));
      // Water across the way (a stream, a channel on the beach): [from, to]. Too wide to jump; stepped in, it washes
      // you back to the bank. A log laid across it (see heavy) is a bridge.
      const streams = (cfg.streams || []).map(([x0, x1, kind]) => ({ x0, x1, kind: kind || 'stream' }));
      // Things too heavy for one (with two): [kind, x, to, as]. They lie at x; both lift them (one at each end), carry
      // them together and put them down at `to`, where they become what `as` says: 'ramp' (a ladder against the wall
      // that starts just past `to`), 'bridge' (a log across the stream round `to`), 'ute' (furniture into the truck).
      const heavy = (cfg.heavy || []).map(([kind, x, to, as], id) => ({ id, kind, x, to, as }));
      return { blocks, foes, items, springs, ledges, streams, heavy, top, at, length: cfg.length, goal: cfg.goal };
    },
    // A walk with a list (Nábytek): what on it nobody has found yet; on the beach (`note`), the pieces of the message
    // nobody has picked up yet. `got` holds the found items by their number.
    missing(sc, got) {
      const { list, items, note } = sc.platform || {};
      if (note) return items.map((it, id) => id).filter((id) => items[id][0] === 'scrap' && !got.includes(id));
      return list ? list.filter((k) => !got.some((id) => items[id] && items[id][0] === k)) : [];
    },
    // The beach's waves (`waves` in world.js): the first starts to come in at `first` (seconds into the walk, or
    // whenever the room hears that someone has reached `from`); then one every `every` seconds (a little sooner each
    // time). Each is seen coming for `warn` seconds (the first one longer), then the water floods up the sand (`f`:
    // seconds since it reached the sand) and runs back off it. Returns the last one begun at t, or null.
    wave(cfg, first, t) {
      if (first === null || first === undefined || t < first) return null;
      let at = first, k = 0;
      for (;;) {
        const next = at + cfg.every[Math.min(k, cfg.every.length - 1)];
        if (t < next) break;
        at = next; k++;
      }
      const warn = cfg.warn[k ? 1 : 0];
      return { k, at, warn, u: t - at, f: t - at - warn, next: at + cfg.every[Math.min(k, cfg.every.length - 1)] };
    },
    // The song at the concert (world.js: the scene's drums.song). As "Start!" goes, Alan counts it in with four clicks
    // of his sticks; then the band plays it. Every note keeps its pitch, its length and its part ('guitar' or 'bass').
    // Each phone shows only its own instrument, on lanes of its own (`lanes`: Kendrick's guitar five, Kellyn's bass two,
    // or as the scene's drums.lanes says; Kendrick 1-5, Kellyn 1-3). With two, Kendrick plays the guitar and Kellyn the
    // easy bass; alone (`lead`: who it is), you play your own instrument and the other one's part comes back as `auto`,
    // for the game to play. Kellyn alone plays the full bass, but a quick note played twice in a row (two eighths of the
    // same pitch) is one longer note for her to play: she is the younger. The lane follows the tune: within each phrase of two
    // bars the higher notes go further right and the same note always to the same lane; a phrase of fewer notes than
    // lanes still reaches both ends, and leaves a lane out where the tune leaps furthest; one note all phrase long goes
    // down the middle. Never more than two lanes over in under 0.3 s. The last note is big: it lies across all of a
    // phone's lanes. A note's `who` says whose it is (alone too). A run (see sheet) keeps its pitches in `run`. `kit` is
    // Alan's drums, the count-in first. Both phones and the room make exactly the same lists (the phones tell each other
    // which note was hit by its place in `notes`).
    drums(seed, sc, two, lead) {
      const song = sc.drums.song, beat = 60 / song.bpm, n = song.beats, start = 0.6 + 4 * beat, end = start + n * beat;
      const at = (b) => start + b * beat, last = Math.ceil(n / 8) - 1, phrase = (b) => Math.min(Math.floor(b / 8), last);
      const asked = { ken: 5, kel: 2, ...(sc.drums.lanes || {}) }, lanes = { ken: clamp(asked.ken | 0, 1, 5), kel: clamp(asked.kel | 0, 1, 3) };
      const notes = [], auto = [];
      // a part on lanes 0 .. k - 1, by pitch within its phrase
      const lay = (part, name, who, k, calm) => {
        const list = sheet(song[name]).reduce((out, q) => { const p = out[out.length - 1];                  // calm: the same note twice, quickly, played once
          if (calm && p && p[2] === 0.5 && q[2] === 0.5 && p[1] === q[1] && p[0] % 1 === 0) p[2] = 1; else out.push(q.slice()); return out; }, []);
        const laneOf = (b, midi) => {
          const tune = [...new Set(list.filter((q) => q[0] < n && phrase(q[0]) === phrase(b)).map((q) => q[1]))].sort((x, y) => x - y), N = tune.length, r = tune.indexOf(midi);
          if (N >= k) return Math.min(k - 1, Math.floor((r + 0.5) * k / N));                     // enough notes: every lane, the lowest left
          if (N === 1) return Math.floor(k / 2);                                              // one note all phrase long: the middle
          const leaps = tune.slice(1).map((x, i) => ({ i, d: x - tune[i], c: Math.abs(i + 0.5 - (N - 1) / 2) })).sort((a, b) => b.d - a.d || a.c - b.c || b.i - a.i);
          let lane = r;                                                                       // fewer: both ends, a lane left out at each widest leap
          for (let j = 0; j < k - N; j++) if (leaps[j % leaps.length].i < r) lane++;
          return lane;
        };
        let prev = null;
        for (const [b, midi, len, run] of list) {
          const big = b >= n; let lane = big ? Math.floor(k / 2) : laneOf(b, midi);
          if (!big && prev && (b - prev.b) * beat < 0.3 && Math.abs(lane - prev.lane) > 2) lane = prev.lane + Math.sign(lane - prev.lane) * 2;   // never too far too fast
          notes.push({ at: at(b), lane, who, big, part, midi, len: len * beat, beat: b, ...(run ? { run } : {}) });
          prev = { b, lane };
        }
      };
      if (two) { lay('guitar', 'guitar', 'ken', lanes.ken); lay('bass', 'easy', 'kel', lanes.kel); }
      else {
        const me = lead === 'kel' ? 'kel' : 'ken', mine = me === 'kel' ? 'bass' : 'guitar', theirs = mine === 'bass' ? 'guitar' : 'bass';
        lay(mine, mine, me, lanes[me], mine === 'bass');
        for (const [b, midi, len, run] of sheet(song[theirs])) auto.push({ at: at(b), part: theirs, midi, len: len * beat, beat: b, ...(run ? { run } : {}) });
      }
      notes.sort((a, b) => a.at - b.at || (a.who === b.who ? a.lane - b.lane : a.who === 'ken' ? -1 : 1));   // the same order on both phones
      const kit = [0, 1, 2, 3].map((k) => ({ at: at(k - 4), kind: 'stick', count: k + 1 }));
      for (const [b, kind] of tab(song.drums)) kit.push({ at: at(b), kind, beat: b });
      const sections = song.sections.map(([b, name, cheer]) => ({ at: at(b), beat: b, name, cheer: cheer || '' }));
      // the pick-up falls between two notes, about a third of the way in: to Kellyn with two, else to the one playing; on
      // a lane with none of their notes near it, within reach of the notes around it, as near the middle as can be.
      // Kellyn's (she is the younger) is never squeezed in between her notes: it falls on the beat or half beat nearest that
      // with none of her notes within half a second, on the lane of her next note or the one beside it nearer the middle
      let pick = null;
      if (sc.pickup) {
        const who = two ? 'kel' : lead === 'kel' ? 'kel' : 'ken', k = lanes[who], own = notes.filter((q) => q.who === who && !q.big), side = (l) => Math.abs(l - (k - 1) / 2);
        let t = at(Math.floor(n * 0.3) + 0.5);
        if (who === 'kel') {
          const roomy = [...Array(2 * n).keys()].map((i) => i / 2).filter((x) => own.every((q) => Math.abs(q.at - at(x)) >= 0.5 - 1e-9));
          if (roomy.length) t = at(roomy.reduce((a, x) => (Math.abs(x - n * 0.3) < Math.abs(a - n * 0.3) ? x : a)));
        }
        const before = own.filter((q) => q.at < t).pop(), after = own.find((q) => q.at > t);
        const free = (l) => !own.some((q) => q.lane === l && Math.abs(q.at - t) < 0.6);
        const reach = (l) => [before, after].every((q) => !q || Math.abs(q.at - t) >= 0.6 || Math.abs(l - q.lane) <= 2);
        const order = who === 'kel' && after ? [after.lane, after.lane - 1, after.lane + 1].filter((l) => l >= 0 && l < k).sort((a, b) => side(a) - side(b))
          : [...Array(k).keys()].sort((a, b) => side(a) - side(b) || b - a);
        const lane = order.find((l) => free(l) && reach(l)) ?? order.find(free) ?? order[0];
        pick = { who, lane, at: t };
      }
      return { notes, auto, kit, sections, beat, start, end, lanes, title: song.title, big: at(song.big || n), pick };
    },
    // Koalas in the trees: which of the scene's hiding places are used (as many as are to be found), and when each
    // one peeks out.
    find(seed, sc, need) {
      const cfg = sc.find, r = rng(seed), spots = cfg.spots.map((at, i) => ({ at, i, k: r() })).sort((a, b) => a.k - b.k).slice(0, need || cfg.need);
      return { koalas: spots.map((sp, id) => ({ id, x: sp.at[0], y: sp.at[1], pose: sp.at[2] || 'side', first: 1.5 + r() * cfg.every[1], period: cfg.every[0] + r() * (cfg.every[1] - cfg.every[0]) })) };
    },
    // Who comes into the salon and when: what each wants done, in order, and how they look.
    salon(seed, sc, two) {
      const cfg = sc.salon, r = rng(seed), list = [];
      const HAIR = ['#3B2A20', '#7A4A22', '#C99A5B', '#E2C27A', '#2B2F38', '#8A8F9C'], SHIRT = ['#3E7BD6', '#1FA463', '#E0862E', '#8E5BC8', '#CC2233', '#2FA7A0'], DYE = ['#F0448F', '#8E5BC8', '#2FA7A0', '#E0862E'];
      for (let id = 0, at = 1; id < 40; id++) {
        const order = cfg.orders[id < 2 ? id : Math.floor(r() * cfg.orders.length)];        // the first two are easy ones, to learn on
        list.push({ id, arrive: at, order, hair: HAIR[Math.floor(r() * HAIR.length)], shirt: SHIRT[Math.floor(r() * SHIRT.length)], dye: DYE[Math.floor(r() * DYE.length)], long: r() < 0.5 });
        at += (cfg.every[0] + r() * (cfg.every[1] - cfg.every[0])) / (two ? 1.45 : 1);
      }
      return list;
    },
    // Pexeso: the cards on the table, face down, in a shuffled order.
    memory(seed, sc) {
      const r = rng(seed), faces = sc.memory.faces.slice(0, sc.memory.pairs), deck = faces.flatMap((f, i) => [i, i]);
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      return deck;
    },
    // Sami's tower gets harder as it grows; n is how many storeys already stand on the lobby. The storey on the hook
    // swings further (and a little faster), from the ninth storey the wind pushes it slowly to one side and back (the
    // crane has to lean against it), and it has to land ever closer to the middle of the one below. `amp` (0 to 1) is
    // how hard it swings just now: driving the crane makes it swing, standing still calms it (game.js); the phase
    // comes from the shared clock, so both phones see it swing alike.
    swing(n) { return { a: 5 + n * 1.1, w: 1.5 + n * 0.04 }; },
    sway(t, n, amp = 1) { const g = course.swing(n); return amp * g.a * Math.sin(t * g.w) + course.wind(t, n); },
    wind(t, n) { return n >= 8 ? (n - 7) * 1.6 * Math.sin(t * 0.35 + 1) : 0; },
    slack(base, n) { return Math.max(9, base - n * 0.4); },
    // Pergola (world.js tower.officers): where an official from the building office is in his round at t (seconds into
    // the game), the same in the room and on both phones. `mode`: 'ken' or 'kel' (alone, as whom) or 'two' (true and
    // false still mean two and Kendrick alone); every number in `cfg` may be given per mode ({ ken, kel, two }).
    // 'go': walking to the newest piece (from the street, or half as far from his chair), a look at it with his
    // clipboard, reaching up, unscrewing it; at `due` he takes it off (`hold`: nothing to take yet, he keeps looking).
    // 'sit': at the table till `due`: `sit` after his káva (the walk to the chair included), `eat` more once he has had
    // his baklava. 'away': gone, back at `due`. 'done': gone home for good. `want`: what a tap on him gives now.
    copMode(mode) { return mode === true ? 'two' : mode === 'kel' || mode === 'two' ? mode : 'ken'; },
    copVal(v, mode) { return v && typeof v === 'object' && !Array.isArray(v) ? (v[course.copMode(mode)] ?? v.ken) : v; },
    cop(cfg, c, t, mode) {
      const u = t - c.at, pick = (v) => course.copVal(v, mode);
      if (c.ph === 'sit') return { sub: u < 1.2 ? 'tosit' : 'sit', u, len: 1.2, due: c.at + pick(cfg.sit) + (c.ate ? pick(cfg.eat) : 0), want: u >= 1.2 && !c.ate ? 'baklava' : null };
      if (c.ph === 'away' || c.ph === 'done') return { sub: u < 3 ? 'leave' : 'gone', u, len: 3, due: c.ph === 'done' ? Infinity : c.at + pick(cfg.away), want: null };
      const [walk, look, reach, take] = pick(cfg.go), w = c.from >= 0 ? walk / 2 : walk, ends = [w, w + look, w + look + reach, w + look + reach + take];
      if (c.hold) return { sub: 'look', u: u - w, len: look, due: Infinity, want: 'kava', hold: true };
      let i = ends.findIndex((e) => u < e); if (i < 0) i = 3;
      return { sub: ['walk', 'look', 'reach', 'take'][i], u: u - (i ? ends[i - 1] : 0), len: i ? ends[i] - ends[i - 1] : w, due: c.at + ends[3], want: 'kava' };
    },
    // The shark at the reef, the same on both phones. During the throws it circles and now and then dashes at the jetty
    // (`lunges`, seconds into the game; a buoy thrown just then is knocked away): only once a buoy has been caught,
    // and more often for the last one (`late`). During the pull it bites the raft and drags it back (`surges`,
    // seconds after the pull starts, each `len` long), the last one longest; `drain` is how fast it drags, in taps a second.
    rescue(seed, sc, two) {
      const cfg = sc.rescue, r = rng(seed), lunges = [], surges = [];
      for (let at = 5 + r() * 2; at < 600; at += cfg.lunge[0] + r() * (cfg.lunge[1] - cfg.lunge[0])) {
        lunges.push({ at, late: false });
        lunges.push({ at: at + cfg.lunge[0] / 2, late: true });                       // in between, only for the last buoy
      }
      for (let at = 4.5 + r() * 1.5; at < cfg.seconds - 4; at += 5.5 + r() * 1.5) surges.push({ at, len: 2.2 });
      if (surges.length) surges[surges.length - 1].len = 3;                              // the finale: the longest tug
      return { lunges, surges, drain: cfg.drain * (two ? 1.2 : 1) };
    },
    // How far the shark has dragged the raft back between two moments (ms of the room's clock), with the pull begun at `from`.
    dragged(plan, from, a, b) {
      return plan.surges.reduce((sum, q) => sum + Math.max(0, Math.min(b, from + (q.at + q.len) * 1000) - Math.max(a, from + q.at * 1000)), 0) / 1000 * plan.drain;
    },
    // Padlocks: on the picture's spots, never two on one spot at the same time (or anywhere, for a picture without spots).
    // The first one (with two, one each) waits until it is shot, so nobody loses before they have found out what to do;
    // the rest come `after` seconds after the first one opens. The first of them come slowly; then they come quicker
    // (from `every` to `fast` seconds apart, over the padlocks it takes to win) and sway a little more. With two, every
    // other one is Kellyn's, and hers stay a little longer: she is the younger, and the team must not lose only because
    // she is slower. A spot stays taken a little after its padlock is gone, while it slips away.
    shoot(seed, sc, every, need, two) {
      const cfg = sc.shoot, r = rng(seed), targets = [], spots = cfg.spots, fast = (cfg.fast || cfg.every) / cfg.every, wait = two ? 2 : 1;
      for (let at = 1, id = 0; id < 160; id++) {
        const k = Math.min(1, id / Math.max(1, need || 16)), owner = two ? (id % 2 ? 'kel' : 'ken') : null, first = id < wait;
        const t = { id, wait: first, born: first ? 1.2 : Infinity, after: first ? 0 : at, owner, stay: cfg.stay * (owner === 'kel' ? 1.2 : 1), sway: (cfg.sway || 0) * (1 + 0.5 * k) };
        if (spots) {
          const busy = new Set(targets.filter((o) => o.after + o.stay + 0.8 > t.after).map((o) => o.spot));
          const free = spots.map((p, i) => i).filter((i) => !busy.has(i)), i = free.length ? free[Math.floor(r() * free.length)] : Math.floor(r() * spots.length);
          targets.push({ ...t, x: spots[i][0], y: spots[i][1], spot: i, phase: r() * 6 });
        } else targets.push({ ...t, x: 74 + r() * 100, y: 56 + r() * 130, phase: r() * 6 });
        if (!first) at += every * (1 - (1 - fast) * k) * (0.8 + r() * 0.4) + (id === wait ? every * 0.5 : 0);
      }
      return { targets };
    },
    // Moving into the flat: each piece with its place (world.js) and the piece that must be down before it (`after`,
    // an index, or -1); which way round it waits in the heap (the bed always the wrong way, so turning is learnt on
    // it; the others as it falls; `wrong` names another piece for that); and the order the heap lies in, left to right.
    flat(seed, sc) {
      const r = rng(seed), list = sc.flat.places, wrong = sc.flat.wrong || 'bed';         // the one always the wrong way (Sklep: the sledge)
      const pieces = list.map(([k, x, y, size, face, after, z], id) => ({ id, k, x, y, size, face: face || 0, after: after ? list.findIndex((q) => q[0] === after) : -1, ...(z ? { z } : {}) }));   // z: drawn in front of what it stands on
      for (const p of pieces) p.f = p.face ? (p.k === wrong || r() < 0.5 ? -p.face : p.face) : r() < 0.5 ? 1 : -1;
      const order = pieces.map((p) => [p.id, r()]).sort((a, b) => a[1] - b[1]).map((o) => o[0]);
      return { pieces, order };
    },
    // The kitchen's orders (serve): which dish each guest wants and when they come. The first ones (`first`) are the
    // easy dish, to learn on; then any dish already on the menu at that moment (`menu`: a dish and from which second;
    // alone a quarter later), never two dishes of two parts in a row. They come `every` seconds apart (quicker with
    // two), a little quicker towards the end.
    kitchen(seed, sc, two, book) {
      const cfg = sc.kitchen, r = rng(seed), list = [];
      let at = 2, twoParts = false;
      for (let id = 0; id < 40; id++) {
        let dish = cfg.first[id];
        if (!dish) {
          const all = cfg.menu.filter(([, from]) => at >= from * (two ? 1 : 1.25)).map(([d]) => d), ok = all.filter((d) => !(twoParts && book.dishes[d].parts.length > 1));
          const pool = ok.length ? ok : all; dish = pool[Math.floor(r() * pool.length)];
        }
        twoParts = book.dishes[dish].parts.length > 1;
        list.push({ id, dish, arrive: at });
        at += (cfg.every[0] + r() * (cfg.every[1] - cfg.every[0])) / (two ? 1.45 : 1) * (1 - 0.2 * Math.min(1, at / cfg.seconds));
      }
      return list;
    },
    // Malování (world.js: the scene's `paint`). The picture's shapes as tests on a point of the canvas, and for each
    // layer the cells the room counts (4 x 4 pixels; a cell counts by its middle) and whose they are with two. The
    // sky leaves out what the mountains will cover, so nobody has to paint what is hidden later. The phones make the
    // picture pixel by pixel with the same tests (game.js: PAINT), so the room and both phones always agree.
    paint(sc) {
      const cfg = sc.paint; if (PAINTED.has(cfg)) return PAINTED.get(cfg);
      const S = cfg.canvas[2], C = cfg.cell, N = Math.floor(S / C), HOR = cfg.horizon;
      const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [x1, y1] = P[i], [x2, y2] = P[j]; if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) c = !c; } return c; };
      const inRect = (x, y, R) => x >= R[0] && x < R[0] + R[2] && y >= R[1] && y < R[1] + R[3];
      const ridgeX = (R, y) => { if (y <= R[0][1]) return R[0][0]; for (let k = 1; k < R.length; k++) { const [x1, y1] = R[k - 1], [x2, y2] = R[k]; if (y <= y2) return x1 + ((x2 - x1) * (y - y1)) / (y2 - y1); } return R[R.length - 1][0]; };
      const mountain = (x, y) => { let m = -1; cfg.mountains.forEach((M, i) => { if (inPoly(x, y, M.poly)) m = i; }); return m; };   // the one in front
      const lit = (x, y, m) => x > ridgeX(cfg.mountains[m].ridge, y) + Math.sin(y * 0.8 + m * 2) * 1.3;
      const cap = (x, y) => cfg.caps.some((P) => inPoly(x, y, P));
      const [lx, ly, lw, lh] = cfg.lake, lake = (x, y) => ((x - lx) / lw) ** 2 + ((y - ly) / lh) ** 2 <= 1;
      const cb = cfg.cabin, cabin = (x, y) => inRect(x, y, cb.walls) || inPoly(x, y, cb.roof) || inRect(x, y, cb.chimney);
      const steps = cfg.steps.map((st) => ({ k: st.k, cells: [], who: [] }));
      const put = (k, c, w) => { const s = steps.find((q) => q.k === k); if (s) { s.cells.push(c); s.who.push(w); } };
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = i * C + C / 2, y = j * C + C / 2, m = mountain(x, y), c = j * N + i;
        if (y < HOR - 2 && m < 0) put('sky', c, y < cfg.split ? 'kel' : 'ken');
        if (m >= 0 && !cap(x, y) && y < HOR - 8) put('hills', c, m === 1 ? 'kel' : 'ken');
        if (cap(x, y)) put('peaks', c, 'ken'); else if (m >= 0 && y >= HOR - 10) put('peaks', c, 'kel');   // the snow caps; the mist at the mountains' feet
        if (y >= HOR && !cabin(x, y)) put('snow', c, lake(x, y) ? 'ken' : 'kel');
        if (cabin(x, y)) put('cabin', c, 'ken');
      }
      for (const s of steps) s.at = new Map(s.cells.map((c, n) => [c, n]));
      // where a tree may stand (its foot): on the snow in the band, off the ice, off the cabin and out of its way, `gap` from every other
      const T = cfg.trees, near = (x, y, R, d) => x >= R[0] - d && x < R[0] + R[2] + d && y >= R[1] - d && y < R[1] + R[3] + d;
      const treeOk = (x, y, trees) => Number.isFinite(x) && Number.isFinite(y) && x >= 4 && x <= S - 4 && y >= T.band[0] && y <= T.band[1]
        && ((x - lx) / (lw + 4)) ** 2 + ((y - ly) / (lh + 3)) ** 2 > 1 && !near(x, y, [cb.roof[0][0], cb.roof[1][1], cb.roof[2][0] - cb.roof[0][0], S], 6)
        && !(trees || []).some((t) => Math.hypot(t.x - x, t.y - y) < T.gap);
      const out = { S, C, N, HOR, steps, mountain, lit, cap, lake, cabin, inPoly, inRect, treeOk };
      PAINTED.set(cfg, out);
      return out;
    },
    // How far the layer being painted is (the room's `paint` state): `pct` for the bar, `enough` to be called done
    // (Hotovo), `auto` to close by itself, `gold` for its dot. Trees: enough grown (`need`), gold when every one planted
    // has grown. The cabin: painted, and the window lit; gold with smoke from the chimney too.
    paintStep(sc, sn) {
      const cfg = sc.paint, st = cfg.steps[sn.step]; if (!st) return { pct: 1, enough: false, auto: false, gold: false };
      if (st.k === 'trees') {
        const need = cfg.trees.need[sn.two ? 1 : 0], grown = sn.trees.filter((t) => t.n >= 4).length, all = grown === sn.trees.length;
        return { pct: Math.min(1, grown / need), enough: grown >= need, auto: sn.trees.length >= cfg.trees.most && all, gold: grown >= need && all, grown, need };
      }
      const total = course.paint(sc).steps[sn.step].cells.length, pct = total ? sn.n / total : 1;
      if (st.k === 'cabin') return { pct, enough: pct >= cfg.enough && sn.lit, auto: pct >= cfg.auto && sn.lit && sn.smoke, gold: pct >= cfg.gold && sn.lit && sn.smoke };
      return { pct, enough: pct >= cfg.enough, auto: pct >= cfg.auto, gold: pct >= cfg.gold };
    },
    // Cells as a string: one hexadecimal digit for every four of a layer's counted cells, in their order.
    hex(bits) { let s = ''; for (let i = 0; i < bits.length; i += 4) s += ((bits[i] ? 8 : 0) | (bits[i + 1] ? 4 : 0) | (bits[i + 2] ? 2 : 0) | (bits[i + 3] ? 1 : 0)).toString(16); return s; },
    unhex(s, n) { const bits = new Uint8Array(n), t = String(s || ''); for (let i = 0; i < n; i++) { const d = parseInt(t[i >> 2] || '0', 16) || 0; bits[i] = (d >> (3 - (i & 3))) & 1; } return bits; },
  };

  // ---- the kitchen (play 'kitchen'), the rules the room and both phones share ----
  // Stations worked by hand (someone stands there with empty hands; Pracuj held is half as quick again, two at one
  // station twice as quick) and stations that cook by themselves (and burn what is left in them too long: good for
  // KEEP seconds, then smoking for WARN, then burnt). WORK is how long each takes. In the learn mode: how many taps
  // (board, pound), turns of the spoon (bowl) or strokes of the rolling pin (roll) a step takes, alone and with two;
  // and the cook bar, COOKLEN seconds long, with its green part (Kellyn's a little wider: she is the younger).
  const KITCHEN = {
    HAND: ['board', 'bowl', 'pound', 'roll', 'crumb'], COOK: ['pot', 'pan', 'oven'],
    WORK: { board: 3, bowl: 2.5, pound: 3, roll: 3, crumb: 2.5, pot: 7, pan: 6, oven: 9 }, KEEP: 8, WARN: 6,
    LEARN: { board: [12, 16], pound: [14, 20], bowl: [4, 6], roll: [6, 8] }, COOKLEN: 6, GREEN: { ken: [0.6, 0.9], kel: [0.55, 0.93] }, IDLE: 15,
    work: (sc, k) => (sc.kitchen.work && sc.kitchen.work[k]) || KITCHEN.WORK[k],
    // where something being cooked goes next: a station kind, or 'pass' once all its steps are done
    next: (book, it) => { const steps = book.parts[it.part].steps; return it.step < steps.length ? steps[it.step] : 'pass'; },
    // the part on the menu that is made from what a crate holds
    partFrom(book, sc, food) { for (const [d] of sc.kitchen.menu) for (const p of book.dishes[d].parts) if (book.parts[p].from === food) return p; return null; },
    // how much a step of a dish being learnt takes (crumb: every piece through every bowl; with two, a piece each)
    amount: (k, two, learn) => (k === 'crumb' ? ((learn && learn.dips) || ['mouka']).length * (two ? 2 : 1) : KITCHEN.LEARN[k][two ? 1 : 0]),
    // Learning, close up. A dish's work is done in phases (see steps): one step, or with two a step each at the same
    // time. Each kind of step has its rule, and how much it takes [alone, two at a step for both] (a step may give its
    // own `n`):
    //   count   taps, strokes or turns, up to `need` (a squeeze also has a pip to fish out; a knead goes left, right)
    //   order   the crumbing bowls in turn (a chlebíček's toppings)
    //   bar     the pot, pan or oven: out while the needle is in the green (COOKLEN long, or the step's `len`)
    //   set     each of `need` places once: cells to spread, rings to sprinkle (after the right jar), things to carry
    //   fill    poured up to one's band on a gauge (POUR: a full gauge is `len` seconds of pouring, `max` at most at once)
    //   pieces  several things frying, each on its own clock (PIECE: in one after another, `gap` apart; a side is
    //           ready from `len` × one's band and black at `len`; with `turn` each is turned once)
    //   rest    nobody does anything: done after REST seconds
    // With two, one's own step may be helped by the other HELP.after seconds after it began, or once its owner has made
    // a start on it and then done nothing for HELP.quiet; a moment for one hand (a bar, a pour, choosing the jar) only once the owner is offline or
    // has done nothing for IDLE.
    KINDS: {
      board: { rule: 'count', n: [12, 16] }, pound: { rule: 'count', n: [14, 20] }, bowl: { rule: 'count', n: [4, 6] }, roll: { rule: 'count', n: [6, 8] },
      tear: { rule: 'count', n: [6, 6] }, squeeze: { rule: 'count', n: [5, 6] }, peel: { rule: 'count', n: [5, 5] }, knead: { rule: 'count', n: [12, 16] },
      slice: { rule: 'count', n: [3, 3] }, crumb: { rule: 'order' }, pot: { rule: 'bar' }, pan: { rule: 'bar' }, oven: { rule: 'bar' },
      spread: { rule: 'set', n: [8, 8] }, sprinkle: { rule: 'set', n: [3, 5] }, move: { rule: 'set', n: [1, 1] },
      pour: { rule: 'fill' }, fry: { rule: 'pieces', n: [4, 6] }, rest: { rule: 'rest' },
    },
    HELP: { after: 8, quiet: 3 }, REST: 3,
    // a timed tap is judged by when it was made (`at`, up to LAG seconds back); so what ends by itself (a bar run out, a
    // piece gone black) ends only LAG seconds later, and a tap still on its way is not lost to it
    LAG: 2,
    POUR: { len: 2.5, max: 3, ken: [0.62, 0.86], kel: [0.56, 0.92] },
    PIECE: { len: 6, gap: 0.9, ken: 0.45, kel: 0.4 },
    // A dish's work as phases, each a list of steps with who does it (`by`: 'ken', 'kel' or 'both') and how much it
    // takes (`need`). An entry of `learn.do` is a step for both ('bowl', or { k: 'bowl', ... }; `by` makes it one
    // child's own with two), or a pair [Kendrick's step, Kellyn's step]: with two at the same time, alone one after
    // the other. `each`: with two a pair of the same step, one each. `only: 'two'`: left out alone. Alone every step is
    // the player's. A dish written the old way (kinds as strings, the tips and the burnt line for the whole dish)
    // comes out as one step for both in each phase, as before. The same on the room and both phones.
    steps(learn, two, cfg) {
      const out = [], norm = (x) => {
        const s = typeof x === 'string' ? { k: x } : { ...x }, K = KITCHEN.KINDS[s.k] || { rule: 'count', n: [1, 1] };
        s.rule = K.rule; if (s.of === undefined) s.of = learn.with[0];
        if (s.tip === undefined && learn.tip && learn.tip[s.k]) s.tip = learn.tip[s.k];
        if (s.burnt === undefined && learn.burnt) s.burnt = learn.burnt;
        if (s.k === 'crumb') s.dips = learn.dips || ['mouka'];
        return s;
      };
      for (const e of learn.do) {
        if (Array.isArray(e)) {
          const lanes = e.map((x, i) => ({ ...norm(x), by: i ? 'kel' : 'ken' }));
          if (two) out.push(lanes); else for (const l of lanes) if (l.only !== 'two') out.push([{ ...l, by: 'both' }]);
        } else {
          const s = norm(e); if (s.only === 'two' && !two) continue;
          if (two && s.each) out.push([{ ...s, by: 'ken' }, { ...s, by: 'kel' }]);
          else out.push([{ ...s, by: two ? s.by || 'both' : 'both' }]);
        }
      }
      for (const ph of out) for (const s of ph) s.need = KITCHEN.need(s, two, cfg);
      return out;
    },
    need(s, two, cfg) {
      const n = s.n || (KITCHEN.KINDS[s.k] || {}).n || [1, 1];
      if (s.k === 'crumb') return s.dips.length * (two && s.by === 'both' ? 2 : 1);
      if (s.k === 'move' && s.look === 'tray') return cfg.dishes.length;
      if (s.rule === 'bar' || s.rule === 'fill' || s.rule === 'rest') return 1;
      if (s.each) return n[0];                                                          // one each: as much as alone
      if (s.n) return n[two ? 1 : 0];
      return n[two && s.by === 'both' ? 1 : 0];
    },
    // Whether `who` may act on step p of the phase now (t: seconds into the game; online: who is connected). The room
    // takes a move only then, and a phone shows the step as theirs only then.
    may(sn, who, p, t, online) {
      const st = sn.m && sn.m[p]; if (!st || st.done || st.rule === 'rest') return false;
      if (!sn.two || st.by === 'both' || st.by === who) return true;
      const owner = st.by, quiet = t - Math.max(st.at, (sn.busy && sn.busy[owner]) || 0);
      if (online && !online[owner]) return true;
      if (st.rule === 'bar' || st.rule === 'fill' || st.jar === false) return quiet > KITCHEN.IDLE;   // a moment for one hand (st.jar false: the jar not chosen yet)
      return t - st.at >= KITCHEN.HELP.after || (st.went != null && quiet >= KITCHEN.HELP.quiet);   // quiet counts only once its owner has started on it (st.went)
    },
    // Where a sprinkle's rings lie round the middle of the dish (in the close-up's units), the order its jars stand in,
    // and after which squeeze the lemon's pip drops in: from the seed, so both phones see the same (the room only
    // counts which ring, which jar, and whether the pip is out).
    spots(seed, d, s, p, n) {
      const r = rng((seed + d * 7919 + s * 131 + p * 17) >>> 0), out = [];
      for (let i = 0; i < n; i++) {
        let got = null;
        for (let k = 0; k < 40 && !got; k++) {
          const a = r() * Math.PI * 2, u = Math.sqrt(r()), q = { x: Math.round(Math.cos(a) * 14 * u), y: Math.round(Math.sin(a) * 6 * u) };
          if (out.every((o) => Math.hypot(o.x - q.x, o.y - q.y) >= 7)) got = q;
        }
        if (!got) return Array.from({ length: n }, (_, j) => ({ x: Math.round(Math.cos((j / n) * Math.PI * 2) * 14), y: Math.round(Math.sin((j / n) * Math.PI * 2) * 6) }));   // no room: round the edge
        out.push(got);
      }
      return out;
    },
    jarOrder(seed, d, s, p, jars) {
      const r = rng((seed + d * 7919 + s * 131 + p * 17) >>> 0), out = (jars || []).slice();
      for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
      return out;
    },
    pipAt(seed, d, s) { const r = rng((seed + d * 7919 + s * 131) >>> 0); r(); return r() < 0.5 ? 2 : 3; },
    // The shelf of a dish being learnt: what goes in and what does not, shuffled by the seed (the same on both phones).
    // With two each sees only half of it (`who`), and each half has at least one thing that goes in. One who has done
    // nothing for IDLE seconds while their half still holds something that goes in: the room opens the whole shelf
    // to both (`open`, whose half it was), so the other one is never stuck waiting. In the same way the recipe card
    // goes on without one who has not tapped Dál for twice as long while the other has (they may be reading); from
    // then on (`gone`) the next cards wait for them only a moment, until they do something again.
    shelf(seed, d, learn, two) {
      const r = rng((seed + d * 7919) >>> 0), foods = [...learn.with, ...learn.not].map((f) => [f, r()]).sort((a, b) => a[1] - b[1]).map((q) => q[0]);
      const who = foods.map((f, i) => (!two ? null : i % 2 ? 'kel' : 'ken'));
      if (two) for (const w of ['ken', 'kel']) if (!foods.some((f, i) => who[i] === w && learn.with.includes(f))) who[foods.findIndex((f, i) => who[i] !== w && learn.with.includes(f))] = w;
      return foods.map((food, i) => ({ food, who: who[i] }));
    },
    // Is the level put together right? Every step on the menu has a station, and no two parts come from one crate.
    check(book, sc) {
      const kinds = new Set(sc.kitchen.stations.map((s) => s.k)), parts = [...new Set(sc.kitchen.menu.flatMap(([d]) => book.dishes[d].parts))], out = [];
      for (const p of parts) { for (const k of book.parts[p].steps) if (!kinds.has(k)) out.push(`${p}: no ${k}`); if (!sc.kitchen.stations.some((s) => s.k === 'crate' && s.of === book.parts[p].from)) out.push(`${p}: no crate of ${book.parts[p].from}`); }
      const froms = parts.map((p) => book.parts[p].from); froms.forEach((f, i) => { if (froms.indexOf(f) !== i) out.push(`two parts from ${f}`); });
      return out;
    },
  };
  const PAINTED = new WeakMap();                                                  // each painting's shapes, worked out once

  // The levels in the order they are played, one after another through every place: { p, i, sc, g }.
  function chain(world) { const out = []; for (const p of world.places) p.scenes.forEach((sc, i) => out.push({ p, i, sc, g: out.length })); return out; }
  // What every level is now, for a save (the same rule on the server and on both phones):
  //   'done'   won before: it can be played again at any time;
  //   'todo'   the one new level, open to play;
  //   'gate'   the one new level, still locked: it opens with the thing found in the level before it (its `thing`),
  //            taken out of the bag and used on the lock (see 'use');
  //   'locked' later;
  //   'soon'   in a place that opens on a set day (`opens`), before that moment.
  // A place that opens on its day (Ostrov at Christmas) is a story of its own: from that moment its first level is new,
  // whatever has been played before it, and needs nothing from the bag; in it, one level leads to the next as usual.
  // Before that moment nothing opens it, not even progress brought along from elsewhere. `now` is the room's clock.
  // `open` (the version for trying levels out): everything is open.
  function status(world, save, open, now) {
    const L = chain(world), used = (save && save.used) || [], prog = (id) => (save && save.places && save.places[id]) || { scene: 0, done: false };
    const next = {};                                                                    // for each story: whether its next level is still to be found
    return L.map((l, g) => {
      const pr = prog(l.p.id), at = opensOf(world, l.p), b = branchOf(world, l.p);
      if (!open && at && !(now >= at)) return 'soon';
      if (pr.done || l.i < (pr.scene | 0)) return 'done';
      if (open) return 'todo';
      if (next[b] === false) return 'locked';
      next[b] = false;
      const need = needOf(L, g, world);
      return need && !used.includes(need) ? 'gate' : 'todo';
    });
  }
  // When a place opens, if on a set day: its own `opens`, or its region's (a time such as '2026-12-25T07:00:00Z').
  function opensOf(world, p) { const r = world.regions && world.regions[p.region], at = p.opens || (r && r.opens); return at ? Date.parse(at) || 0 : 0; }
  // Which story a level's place belongs to: '' for the main one, or its own if it opens on its day.
  function branchOf(world, p) { return !opensOf(world, p) ? '' : p.opens ? 'place:' + p.id : 'region:' + p.region; }
  // The levels just before and just after level g in its own story (null at either end).
  function prevOf(world, L, g) { const b = branchOf(world, L[g].p); for (let k = g - 1; k >= 0; k--) if (branchOf(world, L[k].p) === b) return L[k]; return null; }
  function nextOf(world, L, g) { const b = branchOf(world, L[g].p); for (let k = g + 1; k < L.length; k++) if (branchOf(world, L[k].p) === b) return L[k]; return null; }
  // The thing that opens level g: the one found in the level before it in its story.
  function needOf(L, g, world) { const prev = world ? prevOf(world, L, g) : g > 0 ? L[g - 1] : null, t = prev && prev.sc.thing; return t ? t.id : null; }

  // `open`: every level may be played in any order (the version for trying levels out).
  function create({ world, solo, now, emit, open }) {
    const places = world.places, GAMES = ['run', 'platform', 'drums', 'shoot', 'echo', 'find', 'salon', 'memory', 'rescue', 'tower', 'flat', 'kitchen'];
    GAMES.push('paint');                                                              // Malování (see paintAct)
    const owner = (pad) => (pad < 2 ? 'ken' : 'kel');                                 // in the echo game each of them has two of the four drums
    // The slalom's rows (course.slalom), made once per scene and seed and kept here, never in the state sent round.
    // Its clock: seconds into the course (a retry from halfway starts at `from`).
    const rowsMemo = new Map();
    const rowsOf = (sn, sc) => {
      const key = sn.key + ':' + sn.seed;
      if (!rowsMemo.has(key)) { rowsMemo.set(key, course.slalom(sn.seed, sc)); while (rowsMemo.size > 2) rowsMemo.delete(rowsMemo.keys().next().value); }
      return rowsMemo.get(key);
    };
    const courseClock = (sn) => (now() - sn.startAt) / 1000 + (sn.from || 0);
    const S = { online: { ken: false, kel: false }, save: fresh(0), where: { screen: 'map' }, scene: null };
    let serial = 0;
    function fresh(round) { return { places: {}, album: [], round, stars: {}, things: [], used: [] }; }   // things: found, in the bag; used: used on a lock (kept, as a collection)
    const L = chain(world), level = (p, i) => L.find((l) => l.p === p && l.i === i), states = () => status(world, S.save, open, now());
    const prog = (id) => (S.save.places[id] = S.save.places[id] || { scene: 0, done: false });
    const stateOf = (l) => states()[l.g];                                                   // see status(): done, todo, gate, locked, soon
    const playable = (l) => { const s8 = stateOf(l); return s8 === 'done' || s8 === 'todo'; };
    const both = () => S.online.ken && S.online.kel;
    const ready = () => !!solo || both();
    const place = () => places.find((p) => p.id === S.where.place);
    const regionOf = (p) => ({ screen: 'region', region: p.region });                       // the map a place's levels are on
    const SCREENS = ['planet', 'map', ...Object.keys(world.regions || {})];
    const push = () => { settle(); record(); emit('all', { type: 'state', now: now(), ready: ready(), solo: !!solo, online: S.online, save: S.save, where: S.where, scene: S.scene, opened: S.opened || null }); };
    const gateOf = (l) => ({ screen: 'gate', place: l.p.id, index: l.i, region: l.p.region });   // the lock of level l, as the screen both are on

    // Praha 5 used to be one place of four scenes (pexeso, street, padlocks, salon). It is now two on the map of
    // Czechia: Domov (padlocks, street) and Kadeřnictví (pexeso, salon). Carry what was played over.
    function upgrade(saved) {
      const old = saved && saved.praha5;
      if (!old || saved.domov) return saved;
      const n = old.done ? 4 : old.scene | 0;
      return { ...saved, domov: { scene: n >= 2 ? 2 : 0, done: n >= 2 }, kadernictvi: { scene: n >= 4 ? 2 : n >= 1 ? 1 : 0, done: n >= 4 } };
    }
    // Two devices may each remember a different amount: keep whichever got further. `round` counts new games: a
    // device that was away when they started a new game still remembers the old one, and that is forgotten;
    // a device that started one while this room was asleep brings the new game with it.
    function merge(save) {
      if (!save || typeof save !== 'object') return;
      const round = Math.max(0, save.round | 0), ours = S.save.round | 0;
      if (round < ours) return;
      if (round > ours) S.save = fresh(round);
      const saved = upgrade(save.places);
      for (const p of places) {
        const theirs = saved && saved[p.id];
        if (!theirs) continue;
        const mine = prog(p.id);
        mine.scene = Math.max(mine.scene, Math.min(p.scenes.length, theirs.scene | 0));
        mine.done = mine.done || !!theirs.done;
      }
      for (const p of places) if (prog(p.id).done) for (const s of p.saves) if (!S.save.album.includes(s.id)) S.save.album.push(s.id);
      // the bag: whatever either of them found or used, each thing once; a thing used is no longer in the bag
      const known = (id) => L.some((l) => l.sc.thing && l.sc.thing.id === id), list = (a) => (Array.isArray(a) ? a.filter((id) => typeof id === 'string' && known(id)) : []);
      S.save.used = [...new Set([...list(S.save.used), ...list(save.used)])];
      S.save.things = [...new Set([...list(S.save.things), ...list(save.things)])].filter((id) => !S.save.used.includes(id));
      if (!Array.isArray(save.used)) legacy(save.places);
      const painted = cleanPainting(save.paint);                                       // the newest painting either of them has
      if (painted && (!S.save.paint || painted.at > (S.save.paint.at || 0))) S.save.paint = painted;
      S.save.stars = S.save.stars || {};                                                 // the best stars each level has been won with
      for (const [key, n] of Object.entries((save.stars && typeof save.stars === 'object') ? save.stars : {}))
        if (/^[a-z0-9]+:\d+$/.test(key) && (n | 0) >= 1 && (n | 0) <= 3) S.save.stars[key] = Math.max(S.save.stars[key] || 0, n | 0);
    }

    // A save from before there were things to find (or a save code, which only says how far): the level it had got to
    // stays open, so nobody is stopped at a lock they never had the chance to open. Earlier things can still be found
    // by playing the earlier levels again (they go straight to the collection).
    function legacy(theirs) {
      const theirStates = status(world, { places: upgrade(theirs) || {}, used: [] }, false, now()), mine = states();
      theirStates.forEach((x, g) => {                                                      // one lock in each story at most
        if (x !== 'gate' || mine[g] !== 'gate') return;
        const need = needOf(L, g, world);
        S.save.used.push(need); S.save.things = S.save.things.filter((id) => id !== need);
      });
    }

    function start(index, skipTalk) {
      const p = place(), sc = p.scenes[index];
      S.scene = { key: `${p.id}:${index}:${++serial}`, index, seed: (Math.random() * 2147483647) | 0, phase: 'talk', line: 0 };
      S.where = { screen: 'scene', place: p.id, region: p.region };
      if (skipTalk || !(sc.talk || []).length) begin();
    }
    // The talking is over: set up the game, counted for one player or two.
    function begin() {
      const sn = S.scene, sc = place().scenes[sn.index], two = both();
      if (!GAMES.includes(sc.play)) { sn.phase = 'stub'; return; }
      Object.assign(sn, { phase: 'play', startAt: now() + 1600, fin: {}, picked: false, power: 0 });
      // hearts of one's own; out of them, a ride on the partner's board (`ride`: obstacles they have passed since)
      // The slalom: the gates each has ridden through (`gok`) and missed (`gmiss`), the rows that hurt each (`hit`), the
      // pair gates both made (`pairs`), the snowballs thrown on this ride (`balls`), where the course started (`from`:
      // halfway after a lost run that got that far, `half`), and when the first said they were at the finish (`finAt`).
      if (sc.play === 'run' && sc.run.mode === 'slalom') Object.assign(sn, { two, hp: { ken: 3, kel: 3 }, max: 3, out: {}, outAt: {}, ride: {}, passed: {}, ko: [], healed: {}, hurts: 0, outs: 0,
        startAt: now() + 2600, gok: { ken: [], kel: [] }, gmiss: { ken: [], kel: [] }, hit: { ken: [], kel: [] }, pairs: [], balls: { ken: 0, kel: 0 }, from: 0, half: false, finAt: 0 });
      else if (sc.play === 'run') Object.assign(sn, { two, hp: { ken: 3, kel: 3 }, max: 3, out: {}, outAt: {}, ride: {}, passed: {}, ko: [], healed: {}, hurts: 0, outs: 0 });
      if (sc.play === 'platform') Object.assign(sn, { two, hp: { ken: 3, kel: 3 }, max: 3, out: {}, beaten: [], got: [] });   // hearts of one's own; out of them, a bubble
      if (sc.play === 'shoot') Object.assign(sn, { lives: two ? 4 : 3, hits: 0, need: Math.round(sc.shoot.need * (two ? 1.6 : 1)), every: sc.shoot.every / (two ? 1.4 : 1), two, hit: [], missed: [], item: null, gold: null, go: null });
      if (sc.play === 'find') { const n = (two && sc.find.needTwo) || sc.find.need; Object.assign(sn, { found: [], need: n, koalas: n, two, lastFind: { ken: 0, kel: 0 } }); }   // two have more koalas to find
      if (sc.play === 'memory') { const first = two ? (Math.random() < 0.5 ? 'ken' : 'kel') : null; Object.assign(sn, { deck: course.memory(sn.seed, sc), open: [], done: [], misses: 0, maxMiss: sc.memory.miss + (two ? 2 : 0), first, turn: first, hideAt: 0 }); }
      // the tower: two build a little higher (`two`), and a flag every `check` storeys is where a lost game goes on from (see 'retry')
      if (sc.play === 'tower') Object.assign(sn, { floors: [96], crane: 96, need: two ? sc.tower.two || sc.tower.need : sc.tower.need, lives: two ? 5 : 4, n: 0, last: null, busyUntil: 0, endAt: 0, endPhase: null, holding: false, lifts: 0, check: 0, from: 0 });
      // Pergola: whose numbers (course.cop: alone as Kendrick or Kellyn, or two), the officials who have come so far, the
      // pieces they took, the káva and baklava given (`helped`: by Kendrick with two), when Kellyn last served (`kelAt`)
      if (sc.play === 'tower' && sc.tower.officers) Object.assign(sn, { two, mode: two ? 'two' : S.online.kel && !S.online.ken ? 'kel' : 'ken', cops: [], taken: 0, served: 0, ate: 0, helped: 0, kelAt: 0, took: null });
      // the reef: each has lifebuoys of their own to lose (`left`), so one who runs out leaves the throwing to the other;
      // `lives` is all of them together. The pull: `tugs` counts each one's taps, `pull` how far the raft has come by `pullT`.
      if (sc.play === 'rescue') { const n = sc.rescue.lives[two ? 1 : 0]; Object.assign(sn, { two, stage: 'throw', hits: 0, needHits: Math.round(sc.rescue.hits * (two ? 1.5 : 1)), left: { ken: n, kel: n }, lives: two ? 2 * n : n, misses: 0,
        pull: 0, pullAt: 0, pullT: 0, needPull: Math.round(sc.rescue.pull * (two ? 1.8 : 1)), tugs: { ken: 0, kel: 0 }, tugAt: { ken: 0, kel: 0 }, lastTug: null, lastTugAt: 0, turns: 0, combo: 0, comboAt: 0 }); }
      if (sc.play === 'salon') Object.assign(sn, { lives: two ? 4 : 3, need: Math.round(sc.salon.need * (two ? 1.6 : 1)), served: 0, coins: 0, cust: [], next: 0, tt: 0, workers: { ken: null, kel: null }, hold: { ken: false, kel: false } });
      // the flat: every piece in the heap, nobody holding anything; two get a fifth more time before night
      if (sc.play === 'flat') Object.assign(sn, { seconds: Math.round(sc.flat.seconds * (two ? 1.2 : 1)), no: null, wonAt: 0,
        pieces: course.flat(sn.seed, sc).pieces.map((p) => ({ f: p.f, by: null, with: null, till: 0, till2: 0, rest: null, done: false, who: null })) });
      // the cellar (flat.light): the light is on a timer switch; it goes out lightFor seconds after the last press
      if (sc.play === 'flat' && sc.flat.light) { const lf = two ? sc.flat.light.two : sc.flat.light.one; Object.assign(sn, { lightFor: lf, lightTill: sn.startAt + lf * 1000, lights: 0 }); }
      if (sc.play === 'echo') { Object.assign(sn, { two, lives: two ? 4 : 3, round: 0, rounds: sc.echo.rounds, n: 0, last: null, tune: tune(sc.echo.first + sc.echo.rounds - 1, two), attempt: 0, slips: 0, misses: 0, hints: 0 }); teach(sc.echo.first, 2200); }
      // the heavy things: who holds which end (`hold`: { id, side }), what is up in the air (`carry`: { id, side:
      // { who: -1 | 1 | 0 } }, 0 alone), where each was put down (`heavyAt`) and which are in their place (`set`)
      if (sc.play === 'platform') Object.assign(sn, { hurts: 0, outs: 0, hold: { ken: null, kel: null }, carry: null, heavyAt: {}, set: [] });
      // let out of the bubble: where each comes out (`freed`: where the one who freed them stood, as their phone says);
      // `float`: who is in a bubble of their own, floating after the other because they could not go on alone, and
      // `floats`: how many times each has floated (a phone's word to float says how many it knows of: see event)
      if (sc.play === 'platform') Object.assign(sn, { freed: {}, float: {}, floats: { ken: 0, kel: 0 } });
      // the beach: when the first wave comes (seconds into the walk), and the pieces the seagulls have taken and let fall
      if (sc.play === 'platform' && sc.platform.waves) sn.wave0 = null;
      if (sc.play === 'platform' && sc.platform.note) Object.assign(sn, { stolen: {}, dropped: {} });
      // With two, only a third of Kellyn's notes go into what is needed: Kendrick playing well wins it even on a day she
      // misses them all, and every note she does hit still helps. Alone, a share of one's own notes. `by`: what each has
      // played; `notes`: how many. `marks`: how many hits win (one star), and earn two and three stars: most of the whole
      // song, the two of them.
      if (sc.play === 'drums') {
        sn.lead = two ? null : S.online.kel && !S.online.ken ? 'kel' : 'ken';              // alone: whose instrument is played (see course.drums)
        const song = course.drums(sn.seed, sc, two, sn.lead), his = song.notes.filter((q) => q.who === 'ken').length, hers = song.notes.filter((q) => q.who === 'kel').length, all = his + hers;
        const need = Math.ceil((two ? his + hers / 3 : all) * ((sn.lead === 'kel' && sc.drums.passKel) || sc.drums.pass || 0.6));   // Kellyn alone (the younger) may need a little less
        Object.assign(sn, { two, hits: 0, by: { ken: 0, kel: 0 }, notes: all, need, marks: [need, Math.max(need + 1, Math.ceil(all * 0.68)), Math.max(need + 2, Math.ceil(all * 0.8))] });
      }
      // The kitchen. Serving: the orders open now (`orders`, at most `tickets`), what lies on each station (`st`) and in
      // each hand (`hand`), where each works (`at`), when each last did something (`last`, for fairness), what went
      // wrong (`no`: the refusal, for the phone that asked). Learning: which dish and which phase of its work (`stage`:
      // its card, picking from the shelf, the work, done), what is in the bowl, the steps of the phase being worked
      // (`m`, see learnOn), how the last of them came out (`res`), when each last did something (`busy`), when the card
      // came up (`cardAt`). A learn kitchen left half done goes on from the next dish's card (learnResume).
      if (sc.play === 'kitchen' && sc.kitchen.mode === 'serve') {
        const cfg = sc.kitchen, k = two ? 1 : 0;
        Object.assign(sn, { mode: 'serve', two, lives: cfg.lives[k], need: cfg.need[k], served: 0, burnt: 0, left: 0, trash: 0, tt: 0, next: 0, serial: 0, orders: [],
          st: cfg.stations.map(() => null), hand: { ken: null, kel: null }, at: { ken: null, kel: null }, hold: { ken: false, kel: false }, last: { ken: 0, kel: 0 }, no: null, fed: null });
      }
      if (sc.play === 'kitchen' && sc.kitchen.mode !== 'serve') {
        Object.assign(sn, { mode: 'learn', two, dish: 0, stage: 'card', step: 0, m: [], in: [], doneAt: 0, wrong: 0, burnt: 0, ok: {}, no: null, got: null, res: null,
          by: { ken: 0, kel: 0 }, lastTug: null, lastTugAt: 0, tugAt: { ken: 0, kel: 0 }, turns: 0, combo: 0, comboAt: 0, made: [], busy: { ken: 0, kel: 0 }, cardAt: 0, pickAt: 0, open: null, gone: null });
        learnResume(sn, sc);
      }
      if (sn.lives !== undefined) sn.maxLives = sn.lives;                                   // for the stars: how many they started with
      if (sc.play === 'paint') paintBegin(sn, two);
    }
    // Malování: calm, so no countdown (it starts at once) and nothing to lose. `step` is the layer being painted, `cov`
    // its cells painted so far (Room.course.hex) and `n` how many; `done`, `gold` and `pct` are the finished layers;
    // `ok` who has said Hotovo; `stepAt` when the last layer has dried (the next one waits till then); the trees, the
    // window, the smoke and the snowflakes are the last two layers'. A painting left half done (one of them dropped
    // out, or they went back to the map) is kept in the room's memory and picked up again (`resumed`).
    function paintBegin(sn, two) {
      const key = place().id + ':' + sn.index, d = draftOf(key);
      Object.assign(sn, { startAt: now(), two, step: 0, cov: '', n: 0, done: [], gold: [], pct: [], ok: {}, trees: [], lit: false, smoke: false, flakes: [], stepAt: 0, treeAt: 0, by: { ken: 0, kel: 0 } });
      if (d && d.sn.kind === 'paint') { const { kind, ...was } = JSON.parse(JSON.stringify(d.sn)); Object.assign(sn, was, { resumed: true, ok: {}, stepAt: 0, treeAt: now() }); }   // the trees: a while to add more before the layer closes by itself
      delete drafts[key];
    }
    // A learn kitchen left half done (a phone went to sleep, or they went back to the map) goes on from the card of
    // the dish they were on, with the dishes made and what went wrong so far.
    function learnResume(sn, sc) {
      const key = place().id + ':' + sn.index, d = draftOf(key), q = d && d.sn, cfg = sc.kitchen;
      if (q && q.kind === 'learn' && q.dish < cfg.dishes.length && q.made.every((id) => cfg.dishes.includes(id))) Object.assign(sn, { dish: q.dish, made: q.made.slice(), wrong: q.wrong | 0, burnt: q.burnt | 0, resumed: true });
      delete drafts[key];
    }
    const drafts = {}, draftOf = (key) => { const d = drafts[key]; return d && now() - d.at < 4 * 3600e3 ? d : null; };   // kept for four hours
    function keepDraft() {
      const sn = S.scene, p = place(), sc = sn && p && p.scenes[sn.index], key = sc && p.id + ':' + sn.index;
      if (!sc || sn.phase !== 'play') return;
      if (sc.play === 'paint') {
        const sn2 = { kind: 'paint' }; for (const k of ['step', 'cov', 'n', 'done', 'gold', 'pct', 'trees', 'lit', 'smoke', 'flakes', 'by']) sn2[k] = sn[k];
        drafts[key] = { at: now(), sn: JSON.parse(JSON.stringify(sn2)) };
      }
      if (sc.play === 'kitchen' && sc.kitchen.mode === 'learn' && sn.mode === 'learn') {          // a dish just finished counts as made
        const fin = sn.stage === 'done', dish = sn.dish + (fin ? 1 : 0), made = fin ? [...sn.made, sc.kitchen.dishes[sn.dish]] : sn.made.slice();
        if (dish < sc.kitchen.dishes.length) drafts[key] = { at: now(), sn: { kind: 'learn', dish, made, wrong: sn.wrong, burnt: sn.burnt } };
        else delete drafts[key];                                                              // nothing left to cook
      }
    }
    // The echo game: a rhythm to repeat, Simon-style. `tune` makes the whole rhythm once; each round plays one stroke
    // more of it, so a round only ever asks for one new stroke. Never three of a kind in a row and the first two
    // strokes differ; with two, both play from the first round, turns change often (never three running for one),
    // and in no round (2 strokes and longer) does Kellyn, the younger, have more strokes than Kendrick.
    function tune(len, two) {
      for (;;) {
        const pat = [];
        while (pat.length < len) {
          const p = Math.floor(Math.random() * 4), n = pat.length;
          if ((n === 1 && pat[0] === p) || (n > 1 && pat[n - 1] === p && pat[n - 2] === p)) continue;
          if (two && n > 1 && owner(pat[n - 1]) === owner(p) && owner(pat[n - 2]) === owner(p)) continue;
          pat.push(p);
        }
        if (!two) return pat;
        const fair = pat.every((_, i) => i < 1 || pat.slice(0, i + 1).filter((p) => owner(p) === 'kel').length <= Math.floor((i + 1) / 2));
        if (owner(pat[0]) !== owner(pat[1]) && fair) return pat;
      }
    }
    // `teach` sets the part of the rhythm for this round (or the same again after a slip), when it is shown and from
    // when the players may answer. `attempt` counts the showings: a stroke meant for an earlier one is dropped.
    function teach(len, wait) {
      const sn = S.scene, sc = place().scenes[sn.index];
      Object.assign(sn, { pattern: sn.tune.slice(0, len), step: 0, got: [], attempt: sn.attempt + 1 });
      sn.beat = Math.max(0.5, sc.echo.beat - sn.round * 0.02);                         // a little quicker every round
      sn.showAt = now() + wait;
      sn.listenAt = sn.since = sn.showAt + len * sn.beat * 1000 + 300;                // `since`: from when the next stroke is waited for (for the hints)
    }
    // The salon runs on its own between messages: customers come in, work gets done where someone stands, patience runs out.
    // Each pair of hands at a place works at speed 1, or 1.5 while its owner holds the Pracuj button down; someone
    // being worked on is happy and loses no patience.
    const QUEUE = 3, AWAY = -1, WAITING = -2;                                       // three chairs to wait on by the door
    function salonTick() {
      const sn = S.scene; if (!sn || sn.phase !== 'play') return false;
      const sc = place().scenes[sn.index]; if (sc.play !== 'salon') return false;
      const cfg = sc.salon, t = (now() - sn.startAt) / 1000; if (t < 0) return false;
      const dt = Math.min(0.5, t - sn.tt); sn.tt = t;
      const plan = course.salon(sn.seed, sc, both());
      while (plan[sn.next] && plan[sn.next].arrive <= t && sn.cust.filter((c) => c.at === WAITING).length < QUEUE) {
        const p = plan[sn.next++], max = cfg.patience + p.order.length * 8;
        sn.cust.push({ ...p, step: 0, work: 0, at: WAITING, by: null, pat: max, max, no: 0 });
      }
      for (const c of sn.cust) {
        let tended = false;
        if (c.at >= 0) {
          const st = cfg.stations[c.at], hands = ['ken', 'kel'].filter((w) => sn.workers[w] === c.at);
          if (st.k === c.order[c.step] && hands.length) {
            tended = true;
            c.work += dt * hands.reduce((a, w) => a + (sn.hold && sn.hold[w] ? 1.5 : 1), 0);
            if (c.work >= cfg.work[st.k]) {
              c.work = 0; c.step++; c.pat = Math.min(c.max, c.pat + 8);
              if (c.step >= c.order.length) { c.gone = 'happy'; sn.served++; sn.coins += 50 + c.order.length * 30; }
              else {                                                                    // done here: whoever did it takes them by the hand, on to the next thing
                // (with two at it, the one who brought them here: a helper does not walk off with the other's customer)
                const w = [c.led, 'ken', 'kel'].find((q) => q && sn.workers[q] === c.at && !sn.cust.some((o) => o.by === q));
                if (w) { c.by = w; c.at = AWAY; sn.workers[w] = null; }
              }
            }
          }
        }
        if (!c.gone && !tended && (c.pat -= dt) <= 0) { c.gone = 'angry'; sn.lives--; }
      }
      sn.cust = sn.cust.filter((c) => !c.gone);
      if (sn.served >= sn.need) sn.phase = 'won';
      else if (sn.lives <= 0 || t >= cfg.seconds) sn.phase = 'lost';
      return true;
    }
    // The kitchen runs on its own between messages. Serving: guests order (at most `tickets` at a time), the work gets
    // done where someone stands with empty hands, the pot, pan and oven cook (and burn what is left in them), patience
    // runs out (half as fast once some of the food is on the plate: the guest sees it coming). With two, while one of
    // them has done nothing for 20 s, patience runs out slower and each dish served brings the goal one nearer, down to
    // what one alone needs: one who wanders off is never the only reason they lose. Learning: the food in the pot
    // comes out by itself at the end of its bar (burnt), a piece left in the pan too long goes black (both LAG seconds
    // later, for a tap still on its way), a rest is over after its while, and after a dish is done the next one's card
    // comes up.
    function kitchenTick() {
      const sn = S.scene; if (!sn || sn.phase !== 'play') return false;
      const sc = place().scenes[sn.index]; if (sc.play !== 'kitchen') return false;
      const t = (now() - sn.startAt) / 1000; if (t < 0) return false;
      const cfg = sc.kitchen, book = world.cookbook, K8 = KITCHEN;
      if (sn.mode === 'learn') {
        if (sn.stage === 'card' && sn.two) {                                                   // one has read the card, the other has gone quiet
          const late = ['ken', 'kel'].find((w) => !sn.ok[w] && sn.ok[w === 'ken' ? 'kel' : 'ken'] && t - Math.max(sn.cardAt, sn.busy[w]) > (sn.gone === w ? 4 : K8.IDLE * 2));
          if (late) { Object.assign(sn, { stage: 'pick', ok: {}, pickAt: t, open: late, gone: late }); return true; }
        }
        if (sn.stage === 'pick' && sn.two && !sn.open) {                                       // one has gone quiet with their half still full
          const learn = book.dishes[cfg.dishes[sn.dish]].learn, half = K8.shelf(sn.seed, sn.dish, learn, true);
          const gone = ['ken', 'kel'].find((w) => t - Math.max(sn.pickAt, sn.busy[w]) > K8.IDLE && half.some((q) => q.who === w && learn.with.includes(q.food) && !sn.in.includes(q.food)));
          if (gone) { sn.open = gone; return true; }
        }
        if (sn.stage === 'work') {                                                             // what nobody took out in time, and the rest that ends by itself
          const ph = sn.m; let moved = false;
          for (let p = 0; p < ph.length && sn.m === ph; p++) {
            const st = ph[p]; if (st.done) continue;
            if (st.rule === 'bar' && t >= st.cookAt + st.len + K8.LAG) { slip(sn, st); stepDone(sc, sn, p, t, 'late', { auto: true }); moved = true; }
            if (st.rule === 'rest' && t >= st.at + K8.REST) { stepDone(sc, sn, p, t, 'done'); moved = true; }
            if (st.rule === 'pieces') {
              let black = -1;
              st.pcs.forEach((pc, i) => { if (!pc.out && t - pc.from >= K8.PIECE.len + K8.LAG) { pc.burnt = pc.out = true; slip(sn, st); black = i; } });
              if (black >= 0) { moved = true; if (st.pcs.every((pc) => pc.out)) stepDone(sc, sn, p, t, 'burnt', { i: black, auto: true }); else post(sn, p, 'burnt', { i: black, auto: true }); }
            }
          }
          if (moved) return true;
        }
        if (sn.stage === 'done' && t >= sn.doneAt + 2.5) {
          sn.made.push(cfg.dishes[sn.dish]);
          if (sn.dish + 1 >= cfg.dishes.length) sn.phase = 'won';
          else Object.assign(sn, { dish: sn.dish + 1, stage: 'card', step: 0, m: [], in: [], ok: {}, got: null, open: null, cardAt: t });
          return true;
        }
        return false;
      }
      const dt = Math.min(0.5, t - sn.tt); sn.tt = t;
      const plan = course.kitchen(sn.seed, sc, sn.two, book), lazy = sn.two && ['ken', 'kel'].some((w) => t - sn.last[w] > 20);
      while (plan[sn.next] && plan[sn.next].arrive <= t && sn.orders.length < cfg.tickets[sn.two ? 1 : 0]) {
        const p = plan[sn.next++], parts = book.dishes[p.dish].parts, max = cfg.patience + 8 * parts.reduce((a, q) => a + book.parts[q].steps.length + 1, 0);
        sn.orders.push({ id: p.id, dish: p.dish, plate: parts.map(() => false), pat: max, max });
      }
      cfg.stations.forEach((st, i) => {
        const it = sn.st[i]; if (!it || it.burnt) return;
        if (K8.HAND.includes(st.k)) {
          const hands = ['ken', 'kel'].filter((w) => sn.at[w] === i && !sn.hand[w]);
          if (K8.next(book, it) !== st.k || !hands.length) return;
          it.work += dt * hands.reduce((a, w) => a + (sn.hold[w] ? 1.5 : 1), 0);
          if (it.work < K8.work(sc, st.k)) return;
          it.step++; it.work = 0;
          const w = [it.led, 'ken', 'kel'].find((q) => q && sn.at[q] === i && !sn.hand[q]);         // done: into the hands of whoever brought it (or works there)
          if (w) { sn.hand[w] = it; sn.st[i] = null; sn.at[w] = null; }
        } else if (K8.COOK.includes(st.k)) {
          if (it.ready === null || it.ready === undefined) {
            if (K8.next(book, it) !== st.k) return;
            it.work += dt;
            if (it.work >= K8.work(sc, st.k)) { it.step++; it.work = 0; it.ready = t; }
          } else if (t - it.ready > K8.KEEP + K8.WARN) { it.burnt = true; sn.burnt++; }
        }
      });
      for (const o of sn.orders) if ((o.pat -= dt * (o.plate.some(Boolean) ? 0.5 : 1) * (lazy ? 0.7 : 1)) <= 0) { o.gone = true; sn.lives--; sn.left++; }
      sn.orders = sn.orders.filter((o) => !o.gone);
      if (sn.served >= sn.need) sn.phase = 'won';
      else if (sn.lives <= 0 || t >= cfg.seconds) sn.phase = 'lost';
      return true;
    }
    // Learning: on to the dish's next phase (after the shelf, its first), or done. `m` holds each step of the phase:
    // its kind and rule, whose it is (`by`), how much it takes and how much is done (`need`, `n`), `done`, `slip` (one
    // mistake at most per step), when it began (`at`), and by rule: the cook bar's start and length (`cookAt`: the food
    // goes in a second later; `len`), the crumbing dips so far (`dips`, which says the next bowl), the places set
    // (`bits`) and the jar (`jar`: false until the right one is chosen; `bad`: the wrong ones tried), how full it is
    // poured (`fill`; `q`: the newest press counted from each, a phone counts on from it), a knead's last side
    // (`lastSide`), the lemon's pip (`pip`: -1 none, 0 not yet, 1 in, 2 fished out; it drops in at count `pipAt`), and
    // the pieces frying (`pcs`: when each side started, which side, out, burnt; `turn`: each is turned once).
    function learnOn(sc, sn, t) {
      const cfg = sc.kitchen, learn = world.cookbook.dishes[cfg.dishes[sn.dish]].learn, ph = KITCHEN.steps(learn, sn.two, cfg);
      sn.step = sn.stage === 'pick' ? 0 : sn.step + 1;
      Object.assign(sn, { turns: 0, lastTug: null, tugAt: { ken: now(), kel: now() } });
      if (sn.step >= ph.length) { sn.stage = 'done'; sn.m = []; sn.doneAt = t; return; }
      sn.stage = 'work';
      sn.m = ph[sn.step].map((s) => ({
        k: s.k, rule: s.rule, by: s.by, need: s.need, n: 0, done: false, slip: false, at: t,
        cookAt: t + 1, len: s.len || KITCHEN.COOKLEN, dips: 0, bits: 0, jar: !s.jar, bad: [], fill: 0, q: { ken: 0, kel: 0 }, qs: { ken: [], kel: [] }, lastSide: null,
        pip: s.k === 'squeeze' && s.pip !== false ? 0 : -1, pipAt: KITCHEN.pipAt(sn.seed, sn.dish, sn.step),
        pcs: s.rule === 'pieces' ? Array.from({ length: s.need }, (_, i) => ({ from: t + 1 + i * KITCHEN.PIECE.gap, side: 0, out: false, burnt: false })) : null,
        turn: !!s.turn,
      }));
    }
    // How a step came out, for both phones (`n` counts these): 'done', 'ok' (out in the green, poured to the band, a
    // piece out), 'late', 'spill', 'burnt' (a piece black), 'turn' (a piece turned), 'pip' (the pip dropped in), 'jar'
    // (the right jar). A step done; once all of its phase are, on to the next.
    function post(sn, p, how, more) { sn.res = { n: (sn.res ? sn.res.n : 0) + 1, d: sn.dish, s: sn.step, p, how, ...more }; }
    function stepDone(sc, sn, p, t, how, more) {
      sn.m[p].done = true; post(sn, p, how, more);
      if (sn.m.every((st) => st.done)) learnOn(sc, sn, t);
    }
    function slip(sn, st) { if (!st.slip) { st.slip = true; sn.burnt++; } }                 // left too long, poured too much: once a step
    // Games that move on by themselves between messages: pexeso cards turning back over, the shark closing in.
    function clockTick() {
      const sn = S.scene; if (!sn || sn.phase !== 'play') return false;
      const sc = place().scenes[sn.index];
      if (sc.play === 'memory' && sn.open.length === 2 && sn.hideAt && now() >= sn.hideAt) {
        sn.open = []; sn.hideAt = 0;
        if (sn.misses >= sn.maxMiss) sn.phase = 'lost';
        return true;
      }
      if (sc.play === 'rescue' && sn.stage === 'pull' && now() > sn.pullAt + sc.rescue.seconds * 1000) { sn.phase = 'lost'; return true; }
      // the slalom: one is at the finish and the other's phone has not said so within 1.5 s (its word was lost, or it is slow)
      if (sc.play === 'run' && sc.run.mode === 'slalom' && sn.finAt && now() - sn.finAt > 1500 && (sn.two ? ['ken', 'kel'] : Object.keys(sn.fin)).some((w) => !sn.out[w])) { sn.phase = 'won'; return true; }
      if (sc.play === 'tower' && sc.tower.officers && !sn.endAt && copsTick(sc, sn)) return true;   // Pergola: the officials come and go by the clock
      if (sc.play === 'tower' && sn.endAt && now() >= sn.endAt) { sn.phase = sn.endPhase; return true; }   // once the last storey has landed (or fallen)
      if (sc.play === 'paint') {                                                      // enough trees, all grown, and a while with no new one: on to the cabin
        const st = sc.paint.steps[sn.step], q = st && st.k === 'trees' && course.paintStep(sc, sn);
        if (q && q.gold && now() >= sn.stepAt && now() - sn.treeAt > 12000) { paintClose(sc, sn); return true; }
        return false;
      }
      if (sc.play === 'flat') {
        if (now() >= sn.startAt + sn.seconds * 1000) { sn.phase = 'lost'; return true; }   // night fell first
        let freed = false;
        for (const p of sn.pieces) {                                                  // a phone that went quiet lets go of what it held
          if (p.with && now() > p.till2) { p.with = null; freed = true; }
          if (p.by && now() > p.till) { p.by = p.with; p.till = p.till2; p.with = null; freed = true; }
        }
        return freed;
      }
      return false;
    }
    // An official at the end of his round, about to take the newest piece: the hook waits for him (no pick-up till he has it).
    // Not while the gap since the last piece taken still holds him back: a pick goes first then, and he waits for its
    // piece to land (see copsTick), so the hook never waits longer than a take that can happen now.
    function copWaits(sc, sn) {
      const cfg = sc.tower.officers, t = (now() - sn.startAt) / 1000;
      if (sn.took && t < sn.took.t + (course.copVal(cfg.gap, sn.mode) || 0.9)) return false;
      return sn.cops.some((c) => c.ph === 'go' && t >= course.cop(cfg, c, t, sn.mode).due);
    }
    // Official i sets off at `at[i]` exactly (a phone draws him from then on, before the room has ticked: see game.js
    // copsUpdate), so he is added the moment the clock passes it: on a tick, or on a tap that serves him first.
    function copsCome(sc, sn, t) {
      const cfg = sc.tower.officers, M = sn.mode, list = course.copVal(cfg.at, M), cap = course.copVal(cfg.cap, M) || Infinity;
      let changed = false;
      while (sn.cops.length < list.length && t >= list[sn.cops.length] && sn.taken < cap) { sn.cops.push({ id: sn.cops.length, ph: 'go', at: list[sn.cops.length], from: -1, got: 0, ate: false, hold: false }); changed = true; }
      return changed;
    }
    // Pergola: the officials come and go by the clock. Official i sets off up the steps `at[i]` seconds into the game.
    // With nothing built yet he waits by the terrace with his clipboard (`hold`) till a piece lands, and then reaches
    // up at once (see 'drop'). At the end of his round he takes the newest piece off, back onto the pile, and goes away;
    // never while a piece hangs on the hook or is falling (he waits for it), so the piece let go always lands where it
    // was aimed; and one piece at a time, at least `gap` s apart, so both phones show each one fly back. After `most`
    // pieces he goes home for good, and once `cap` pieces are taken in all, every official does (and no more come):
    // the level always ends. From the table (with his baklava or without), or back from away, he starts a new round.
    // A flag whose piece he took is gone too.
    function copsTick(sc, sn) {
      const cfg = sc.tower.officers, t = (now() - sn.startAt) / 1000; if (t < 0) return false;
      const M = sn.mode, pick = (v) => course.copVal(v, M), cap = pick(cfg.cap) || Infinity, built = () => sn.floors.length - 1;
      let changed = copsCome(sc, sn, t);
      for (const c of sn.cops) {
        if (c.ph === 'go' && !c.hold && built() <= 0 && t >= c.at) { const r = course.cop(cfg, c, t, M); if (r.sub === 'reach' || r.sub === 'take') { c.hold = true; changed = true; continue; } }
        if (c.ph === 'done' || t < course.cop(cfg, c, t, M).due) continue;
        if (c.ph === 'go') {
          if (now() < sn.busyUntil || sn.holding || (sn.took && t < sn.took.t + (pick(cfg.gap) || 0.9))) continue;
          const b = built();
          if (b > 0) {
            sn.floors.pop(); sn.taken++; c.got++;
            sn.took = { n: (sn.took ? sn.took.n : 0) + 1, i: b, by: c.id, t };       // for both phones: it flies back onto the pile
            const every = sc.tower.check || 5; if (sn.check > b - 1) sn.check = Math.floor((b - 1) / every) * every;
          }
          Object.assign(c, { ph: c.got >= pick(cfg.most) ? 'done' : 'away', at: t, from: -1, ate: false, hold: false });
          if (sn.taken >= cap) for (const o of sn.cops) if (o.ph !== 'done') Object.assign(o, { ph: 'done', at: t, from: -1, hold: false });   // enough: they all go home
        } else Object.assign(c, { ph: 'go', at: t, from: c.ph === 'sit' ? c.id : -1, ate: false, hold: false });
        changed = true;
      }
      return changed;
    }
    // A heavy thing on a walk (course.platform: heavy). Each phone says when its hero takes hold of an end ('grab',
    // with the side: -1 the left end, 1 the right), lets go ('let'), puts it down ('drop', where) or has carried it to
    // its place ('set'). With two it goes up only once both hold it, one at each end; alone (or with the other out of
    // hearts) one lifts it by themselves. A thing that is in place stays there; on Nábytek, one put into the truck
    // counts as found.
    function heavyAct(sc, sn, m, who, other) {
      if (!['grab', 'let', 'drop', 'set'].includes(m.e)) return;
      const L = course.platform(sc), h = L.heavy[m.id | 0];
      if (!h || sn.set.includes(h.id) || !sn.hold) return;
      const team = sn.two && !sn.out[other], up = sn.carry && sn.carry.id === h.id;
      if (m.e === 'grab' && !sn.out[who] && !sn.carry) {
        sn.hold[who] = { id: h.id, side: m.side === 1 ? 1 : -1 };
        const a = sn.hold[who], b = sn.hold[other];
        if (!team) sn.carry = { id: h.id, side: { [who]: 0 } };
        else if (b && b.id === h.id && b.side !== a.side) sn.carry = { id: h.id, side: { [who]: a.side, [other]: b.side } };
      }
      if (m.e === 'let' && !up) sn.hold[who] = null;
      if ((m.e === 'drop' || (m.e === 'let' && up)) && up && sn.carry.side[who] !== undefined) {
        sn.carry = null; sn.hold = { ken: null, kel: null };
        if (Number.isFinite(+m.x)) sn.heavyAt[h.id] = clamp(+m.x, 0, sc.platform.length);
      }
      if (m.e === 'set' && up && sn.carry.side[who] !== undefined && Math.abs(+m.x - h.to) <= 16) {
        sn.carry = null; sn.hold = { ken: null, kel: null }; sn.set.push(h.id); sn.heavyAt[h.id] = h.to;
        const it = L.items.find((i) => i.kind === h.kind && Math.abs(i.x - h.x) < 2);       // furniture from the list, into the truck
        if (it && !sn.got.includes(it.id)) sn.got.push(it.id);
      }
    }
    // The kitchen, serving. Each phone says where its hero stands and works ('at', a station or -1 while walking),
    // holds Pracuj ('hold'), takes something from a station ('take': from a crate a new raw one; from the pot, pan or
    // oven only once it is cooked, and something burnt is thrown away), puts what it holds on one ('put': only on a
    // free station that is next for it, or a counter, or the pass, which puts it on the plate of the oldest order
    // still missing it), or lets go of it ('drop': back to its crate if untouched, otherwise onto the nearest free
    // counter, or into the bin). A refusal says why, for the phone that asked: wrong (not next for it), full,
    // hands (full), empty, cooking, busy (the other works on it), nobody (no order wants it).
    function serveAct(sc, sn, who, m) {
      const cfg = sc.kitchen, book = world.cookbook, ST = cfg.stations, K8 = KITCHEN, other = who === 'ken' ? 'kel' : 'ken', t = (now() - sn.startAt) / 1000;
      const i = Number.isInteger(m.st) ? m.st : -1, st = ST[i], mine = sn.hand[who];
      const no = (why) => { sn.no = { who, why, st: i, n: (sn.no ? sn.no.n : 0) + 1 }; };
      if (['at', 'take', 'put', 'drop'].includes(m.e)) sn.last[who] = Math.max(0, t);
      if (m.e === 'at') { sn.at[who] = st && K8.HAND.includes(st.k) ? i : null; return; }
      if (m.e === 'hold') { sn.hold[who] = !!m.on; return; }
      if (m.e === 'take') {
        if (!st) return;
        if (mine) return no('hands');
        if (st.k === 'crate') { const part = K8.partFrom(book, sc, st.of); if (!part) return no('nobody'); sn.hand[who] = { id: ++sn.serial, part, step: 0, work: 0 }; return; }
        const it = sn.st[i]; if (!it) return no('empty');
        if (K8.COOK.includes(st.k)) {
          if (it.burnt) { sn.st[i] = null; sn.trash++; return; }                                  // burnt: into the bin
          if (it.ready === null || it.ready === undefined) return no('cooking');
          it.ready = null;
        } else if (K8.HAND.includes(st.k) && sn.at[other] === i && K8.next(book, it) === st.k) return no('busy');
        sn.hand[who] = it; sn.st[i] = null; if (sn.at[who] === i) sn.at[who] = null;
        return;
      }
      if (m.e === 'put') {
        if (!st) return; if (!mine) return no('empty');
        const next = K8.next(book, mine);
        if (st.k === 'crate') { if (mine.step === 0 && !mine.work && book.parts[mine.part].from === st.of) sn.hand[who] = null; else no('wrong'); return; }
        if (st.k === 'pass') {
          if (next !== 'pass') return no('wrong');
          const o = sn.orders.filter((q) => book.dishes[q.dish].parts.some((p, k) => p === mine.part && !q.plate[k])).sort((a, b) => a.id - b.id)[0];
          if (!o) return no('nobody');
          o.plate[book.dishes[o.dish].parts.findIndex((p, k) => p === mine.part && !o.plate[k])] = true; sn.hand[who] = null;
          if (o.plate.every(Boolean)) {
            sn.orders = sn.orders.filter((q) => q !== o); sn.served++; sn.fed = { id: o.id, dish: o.dish, who, n: (sn.fed ? sn.fed.n : 0) + 1 };
            const solo = cfg.need[0];                                                            // the other wandered off: the goal one nearer
            if (sn.two && sn.need > solo && sn.need > sn.served && t - sn.last[other] > 20) sn.need--;
          }
          return;
        }
        if (sn.st[i]) return no('full');
        if (st.k !== 'counter' && next !== st.k) return no('wrong');
        sn.st[i] = mine; sn.hand[who] = null;
        if (K8.HAND.includes(st.k)) { mine.led = who; sn.at[who] = i; }                           // and straight to work on it
        if (K8.COOK.includes(st.k)) { mine.work = 0; mine.ready = null; }
        return;
      }
      if (m.e === 'drop' && mine) {
        sn.hand[who] = null;
        if (mine.step === 0 && !mine.work) return;                                               // back into its crate
        const x = Number.isFinite(+m.x) ? +m.x : 96, y = Number.isFinite(+m.y) ? +m.y : 200;
        const free = ST.map((s, k) => ({ s, k })).filter(({ s, k }) => s.k === 'counter' && !sn.st[k]).sort((a, b) => Math.hypot(a.s.x - x, a.s.y - y) - Math.hypot(b.s.x - x, b.s.y - y))[0];
        if (free) sn.st[free.k] = mine; else sn.trash++;
      }
    }
    // The kitchen, learning. Messages name the dish (`d`), the phase (`s`) and the step of the phase (`p`, 0 when left
    // out) they are meant for, so a late one is dropped; a move on a step is taken only from who may act on it (see
    // KITCHEN.may). 'ok': the card is read (with two, by both). 'put': a food from the shelf into the bowl (one that does
    // not go in comes back, and counts as wrong). 'work': n taps, turns or strokes on the step (n 0: only that one is at
    // it, a stroke that missed the line; on a step for both with two, the one working while the other has stopped gets
    // more for each, so it is never harder than alone; taking turns, ty, já, ty, já, earns a bonus; a knead says the
    // side `side`, and the same side twice running counts only
    // once the other has stopped); crumbing, a dip into bowl `i`, counted only if it is the next bowl in order (two
    // tapping at once cannot skip one, and the help for a missing partner goes to the work done, not to which bowl is
    // next); a set step, place `i` (each once). 'jar': the jar `food` taken (a wrong one counts as wrong, once each).
    // 'pip': the lemon's pip fished out. 'out': out of the pot at `at` (seconds into the game, as that phone saw it), or
    // piece `i` of a fry turned or taken out on its side `side`: too soon is only refused, too late is burnt. 'pour':
    // `ms` of pouring, press number `q` (each counted once, in whatever order they come).
    const BUSY = ['ok', 'put', 'work', 'out', 'pour', 'jar', 'pip'];
    function learnAct(sc, sn, who, m) {
      const cfg = sc.kitchen, learn = world.cookbook.dishes[cfg.dishes[sn.dish]].learn, t = (now() - sn.startAt) / 1000, other = who === 'ken' ? 'kel' : 'ken';
      if (m.d !== undefined && m.d !== sn.dish) return;
      const no = (why, food, p) => { sn.no = { who, why, food: food || null, p: p === undefined ? null : p, n: (sn.no ? sn.no.n : 0) + 1 }; };
      if (BUSY.includes(m.e)) { sn.busy[who] = Math.max(0, t); if (sn.gone === who) sn.gone = null; }
      if (m.e === 'ok' && sn.stage === 'card') {
        sn.ok = { ...sn.ok, [who]: true };
        if (solo || !sn.two || !both() || (sn.ok.ken && sn.ok.kel)) { sn.stage = 'pick'; sn.ok = {}; sn.pickAt = Math.max(0, t); sn.open = null; }
      }
      if (m.e === 'put' && sn.stage === 'pick') {
        const food = String(m.food);
        if (!learn.with.includes(food)) { sn.wrong++; return no('wrong', food); }
        if (sn.in.includes(food)) return;
        sn.in.push(food); sn.got = { who, food, n: (sn.got ? sn.got.n : 0) + 1 };
        if (sn.in.length >= learn.with.length) learnOn(sc, sn, t);
      }
      if (sn.stage !== 'work' || m.s !== sn.step || !BUSY.slice(2).includes(m.e)) return;
      const p = m.p | 0, st = sn.m[p], def = (KITCHEN.steps(learn, sn.two, cfg)[sn.step] || [])[p];
      if (!st || !def || st.done || !KITCHEN.may(sn, who, p, t, S.online)) return;
      if (who === st.by && st.went == null) st.went = Math.max(0, t);                      // its owner has made a start on it (even a stroke that missed)
      const done = (how, more) => stepDone(sc, sn, p, t, how, { who, ...more });
      const did = (n) => { sn.by[who] += n; sn.tugAt[who] = now(); };
      const both2 = sn.two && st.by === 'both';                                            // a step for both, with two
      // the help for one working while the other has stopped, and the bonus for taking turns (a step for both)
      const together = (n) => {
        const ratio = KITCHEN.need({ ...def, by: 'both' }, true, cfg) / KITCHEN.need({ ...def, by: 'both' }, false, cfg), idle = (now() - sn.tugAt[other]) / 1000;
        st.n += n * (1 + (ratio - 1) * clamp((idle - 0.4) / 0.8, 0, 1));
        const gap = now() - sn.lastTugAt;
        sn.turns = n === 1 && sn.lastTug === other && gap >= 180 && gap < 1000 ? sn.turns + 1 : 0;
        if (sn.turns >= 3 && now() - sn.comboAt >= 300) { st.n++; sn.combo++; sn.comboAt = now(); }
        sn.lastTug = who; sn.lastTugAt = now();
      };
      if (m.e === 'work' && st.rule === 'count') {
        const n = clamp(m.n | 0, 0, 12); if (!n) return;
        if (st.k === 'knead') {
          if (m.side !== 'l' && m.side !== 'r') return;
          if (st.lastSide !== null && m.side === st.lastSide && !(both2 && (now() - sn.tugAt[other]) / 1000 > 1.2)) return;
          st.lastSide = m.side;
        }
        if (both2) together(n); else st.n += n;
        did(n);
        if (st.pip === 0 && st.n >= st.pipAt) { st.pip = 1; return post(sn, p, 'pip', { who }); }   // the pip drops in: fished out before the step is done
        if (st.n >= st.need && st.pip !== 1) done('done');
      }
      if (m.e === 'work' && st.rule === 'order') {
        const n = clamp(m.n | 0, 0, 12), len = def.dips.length; if (!n) return;
        if (m.i !== undefined && (m.i | 0) !== st.dips % len) return;
        st.dips++;
        const idle = (now() - sn.tugAt[other]) / 1000;
        if (both2) together(n); else st.n += n;
        did(n);
        // crumbing ends only with a piece through its last bowl: once the work is done, or the other has stopped
        if (st.dips % len === 0 && (st.n >= st.need || idle > 1.2)) done('done');
      }
      if (m.e === 'work' && st.rule === 'set') {
        const i = m.i | 0; if (m.i === undefined || i < 0 || i >= st.need || st.jar !== true || (st.bits >> i) & 1) return;
        st.bits |= 1 << i; st.n++; did(1);
        if (st.n >= st.need) done('done');
      }
      if (m.e === 'jar' && st.rule === 'set' && st.jar === false) {
        const food = String(m.food);
        if (food === def.of) { st.jar = true; did(1); post(sn, p, 'jar', { who }); }
        else if (world.cookbook.food[food]) { if (!st.bad.includes(food)) { st.bad.push(food); sn.wrong++; } no('wrong', food, p); }
      }
      if (m.e === 'pip' && st.pip === 1) {
        st.pip = 2; did(1);
        if (st.n >= st.need) done('done');
      }
      if (m.e === 'out' && st.rule === 'bar') {
        const at = clamp(Number.isFinite(+m.at) ? +m.at : t, t - KITCHEN.LAG, t), f = (at - st.cookAt) / st.len, [a, b] = KITCHEN.GREEN[who];
        if (f < a) return no('early', null, p);
        if (f > b) slip(sn, st);
        did(1); done(f > b ? 'late' : 'ok');
      }
      if (m.e === 'out' && st.rule === 'pieces') {
        const i = m.i | 0, pc = st.pcs[i]; if (!pc || pc.out || pc.side !== (m.side | 0)) return;
        const at = clamp(Number.isFinite(+m.at) ? +m.at : t, t - KITCHEN.LAG, t), f = (at - pc.from) / KITCHEN.PIECE.len;
        if (f < KITCHEN.PIECE[who]) return no('early', null, p);
        let how = 'ok';
        if (f >= 1) { pc.burnt = pc.out = true; slip(sn, st); how = 'burnt'; }                 // black already (the room had not seen it yet)
        else if (st.turn && pc.side === 0) { pc.side = 1; pc.from = at; how = 'turn'; }         // its other side starts now
        else pc.out = true;
        did(1);
        if (st.pcs.every((q) => q.out)) done(how, { i }); else post(sn, p, how, { i, who });
      }
      if (m.e === 'pour' && st.rule === 'fill') {
        const q = m.q | 0, qs = st.qs ? st.qs[who] : null;                                   // each press counts once, whenever it comes
        if (q < 1 || q > 64 || (qs ? qs.includes(q) : q <= (st.q[who] | 0))) return;
        if (qs) qs.push(q);
        st.q[who] = Math.max(st.q[who] | 0, q);
        st.fill = Math.round((st.fill + clamp(+m.ms || 0, 0, KITCHEN.POUR.max * 1000) / (KITCHEN.POUR.len * 1000)) * 1000) / 1000;
        did(1);
        const [lo, hi] = KITCHEN.POUR[who];
        if (st.fill > hi) { slip(sn, st); done('spill'); }
        else if (st.fill >= lo) done('ok');
        else no('little', null, p);
      }
    }
    // Malování: what a phone says. `cells`: cells of the layer now being painted that its own strokes have covered
    // (`l`: which layer it meant; a message for a layer already done is dropped). Trees are planted and grown, the
    // window lit, the chimney set smoking and snowflakes put in the sky. `next` is Hotovo: alone it closes the layer
    // (once enough of it is done), with two it waits for both. A layer also closes by itself (course.paintStep: auto).
    function paintAct(sc, sn, m, who) {
      const cfg = sc.paint, st = cfg.steps[sn.step], P = course.paint(sc), ps = P.steps[sn.step];
      if (!st || (m.l | 0) !== sn.step || now() < sn.stepAt - 300) return;
      if (m.e === 'cells' && Array.isArray(m.c) && ps.cells.length) {
        const bits = course.unhex(sn.cov, ps.cells.length); let n = 0;
        for (const c of m.c.slice(0, 200)) { const k = ps.at.get(c | 0); if (k !== undefined && !bits[k]) { bits[k] = 1; n++; } }
        if (n) { sn.cov = course.hex(bits); sn.n += n; sn.by[who] = (sn.by[who] || 0) + n; }
      }
      if (st.k === 'trees') {
        if (m.e === 'plant' && sn.trees.length < cfg.trees.most && P.treeOk(+m.x, +m.y, sn.trees)) { sn.trees.push({ id: sn.trees.length, x: Math.round(+m.x), y: Math.round(+m.y), n: 1, by: who }); sn.treeAt = now(); }
        const t = m.e === 'grow' && sn.trees[m.id | 0];
        if (t && t.n < 4) { t.n++; sn.treeAt = now(); }
      }
      if (st.k === 'cabin') {
        if (m.e === 'lit') sn.lit = true;
        if (m.e === 'smoke') sn.smoke = true;
        const x = Math.round(+m.x), y = Math.round(+m.y);
        if (m.e === 'flake' && sn.flakes.length < 16 && x >= 2 && x < P.S - 2 && y >= 2 && y < P.HOR - 6 && !sn.flakes.some((f) => Math.abs(f[0] - x) < 4 && Math.abs(f[1] - y) < 4)) sn.flakes.push([x, y]);
      }
      const q = course.paintStep(sc, sn);
      if (m.e === 'next' && q.enough) { sn.ok[who] = true; if (!sn.two || (sn.ok.ken && sn.ok.kel)) return paintClose(sc, sn); }
      if (q.auto) paintClose(sc, sn);
    }
    // A layer is done: kept as it is (its cells, whether its dot is gold, how much of it was painted), and after a
    // moment to dry the next one starts. After the last one the picture is finished.
    function paintClose(sc, sn) {
      const q = course.paintStep(sc, sn);
      sn.done.push(sn.cov); sn.gold.push(!!q.gold); sn.pct.push(Math.round(q.pct * 100) / 100);
      Object.assign(sn, { step: sn.step + 1, cov: '', n: 0, ok: {}, stepAt: now() + 1200 });
      if (sn.step >= sc.paint.steps.length) sn.phase = 'won';
    }
    // The finished painting, for the save (to hang it up later): the cells of every layer, the trees, the window, the
    // smoke and the snowflakes. Only the newest one is kept.
    function keepPainting(sn) {
      S.save.paint = { at: now(), done: sn.done.slice(), trees: sn.trees.map((t) => [t.x, t.y, t.n]), lit: sn.lit ? 1 : 0, smoke: sn.smoke ? 1 : 0, flakes: sn.flakes.map((f) => f.slice()) };
    }
    // A painting brought along by a device: only in its proper shape.
    function cleanPainting(p) {
      if (!p || typeof p !== 'object' || !Array.isArray(p.done) || p.done.length > 8 || !p.done.every((h) => typeof h === 'string' && /^[0-9a-f]{0,400}$/.test(h))) return null;
      const num = (v, a, b) => clamp(Math.round(+v) || 0, a, b), list = (a, n) => (Array.isArray(a) ? a.slice(0, n).filter(Array.isArray) : []);
      return { at: +p.at || 0, done: p.done.slice(), trees: list(p.trees, 12).map((t) => [num(t[0], 0, 176), num(t[1], 0, 176), num(t[2], 1, 4)]), lit: p.lit ? 1 : 0, smoke: p.smoke ? 1 : 0,
        flakes: list(p.flakes, 16).map((f) => [num(f[0], 0, 176), num(f[1], 0, 176)]) };
    }
    // A level counts the moment it is won (not when they tap on), so closing the game on the card loses nothing.
    function record() {
      const sn = S.scene;
      if (!sn || sn.saved || (sn.phase !== 'won' && sn.phase !== 'stub')) return;
      const p = place(), pr = prog(p.id), key = p.id + ':' + sn.index;
      sn.saved = true;
      sn.stars = starsFor(sn, p.scenes[sn.index]);
      S.save.stars = S.save.stars || {}; S.save.stars[key] = Math.max(S.save.stars[key] || 0, sn.stars);
      if (!pr.done && sn.index >= pr.scene) pr.scene = sn.index + 1;
      const sc = p.scenes[sn.index];
      if (sc.play === 'paint' && sn.phase === 'won') keepPainting(sn);
      if (sc.thing && sc.thing.win) found(sc.thing.id, level(p, sn.index));             // a thing that comes with the win (the key under the last pair)
      if (pr.scene >= p.scenes.length && !pr.done) {
        pr.done = true; sn.rescued = true;                                          // the last level of the place: they are saved
        for (const s of p.saves) if (!S.save.album.includes(s.id)) S.save.album.push(s.id);
      }
    }
    // How well a level went: 1 to 3 stars. Every win earns at least one; the third is for doing it cleanly, so a level
    // is worth playing again. Each kind of game is measured by what goes wrong in it.
    function starsFor(sn, sc) {
      if (sn.phase === 'stub') return 3;
      const k = sc.play, by = (bad, two) => (bad <= 0 ? 3 : bad <= two ? 2 : 1);            // bad: what went wrong; two: how much still earns two stars
      if (k === 'platform') return Math.min(by(sn.hurts || 0, sn.two ? 3 : 2), sn.outs ? 2 : 3);
      if (k === 'run' && sc.run.mode === 'slalom') {                                  // the slalom: the share of gates made (not while riding along), and the hurts
        const ok = sn.gok.ken.length + sn.gok.kel.length, all = ok + sn.gmiss.ken.length + sn.gmiss.kel.length, share = all ? ok / all : 1;
        const g = share >= 0.9 ? 3 : share >= 0.7 ? 2 : 1;
        return Math.min(g, by(sn.hurts, sn.two ? 3 : 2), sn.outs ? 2 : 3, sn.from ? 2 : 3);   // a ride, or a start from halfway: two at most
      }
      if (k === 'run') return Math.min(by(sn.hurts, sn.two ? 3 : 2), sn.outs ? 2 : 3);           // a ride on the partner's board: two at most
      if (k === 'memory') return Math.min(by(sn.misses - Math.floor(sn.maxMiss * 0.4), Math.floor(sn.maxMiss * 0.3)), sn.before ? 2 : 3);   // after a lost go (its pairs kept) two at most
      if (k === 'find') { const u = (now() - sn.startAt) / 1000 / sc.find.seconds; return u <= 0.6 ? 3 : u <= 0.85 ? 2 : 1; }
      if (k === 'drums') return sn.hits >= sn.marks[2] ? 3 : sn.hits >= sn.marks[1] ? 2 : 1;   // how much of the whole song they played, the two of them
      if (k === 'paint') { const g = (sn.gold || []).filter(Boolean).length; return g >= sc.paint.steps.length ? 3 : g >= sc.paint.steps.length - 2 ? 2 : 1; }   // gold dots: all six, or four
      if (k === 'flat') { const u = ((sn.wonAt || now()) - sn.startAt) / 1000 / sn.seconds; return u <= 0.5 ? 3 : u <= 0.8 ? 2 : 1; }   // how much daylight was left
      if (k === 'echo') return by(sn.misses + sn.hints, sn.two ? 4 : 3);                // slips, and strokes played only once the drum was shown
      if (k === 'rescue') return by(sn.misses, Math.floor(sn.maxLives / 2));               // buoys handed back do not undo a miss
      if (k === 'kitchen' && sn.mode === 'serve') return by(sn.maxLives - sn.lives + Math.floor(sn.burnt / 2), Math.floor(sn.maxLives / 2));   // guests who left hungry, and burnt food
      if (k === 'kitchen') return by(sn.wrong + sn.burnt - (sc.kitchen.free || 1), sn.two ? 4 : 3);   // learning: wrong picks and jars, and slips (burnt, spilt; one a step); `free` of them still earn three
      if (k === 'tower' && sc.tower.officers) return Math.min(sn.from ? 2 : 3, by(sn.maxLives - sn.lives + sn.taken, Math.floor(sn.maxLives / 2)));   // Pergola: a piece the officials took counts like a heart lost
      if (k === 'tower' && sn.from) return Math.min(2, by(sn.maxLives - sn.lives, Math.floor(sn.maxLives / 2)));   // built on from a flag: not all of it cleanly
      if (sn.maxLives) return by(sn.maxLives - sn.lives, Math.floor(sn.maxLives / 2));
      return 3;
    }
    function complete() {
      record();
      const p = place(), sn = S.scene, rescued = sn.rescued || (p.finale && sn.phase === 'won' && sn.index === p.scenes.length - 1);   // a finale (see finaleFirst) also after its level is won again
      S.scene = null;
      if (rescued) S.where = { screen: 'rescued', place: p.id, region: p.region };          // a place finished: the people are free (then on, from 'home')
      else onFrom(level(p, sn.index));
    }
    // A place with a finale of its own (Ostrov: Christmas at Babi Monika's), just finished: it ends there even when
    // the card is left by the map button or a phone drops out on it, since only Dál leads on to it otherwise and the
    // place already counts as done. Places without one go back to the map as they always have.
    function finaleFirst() {
      const sn = S.scene, p = place();
      if (!sn || !sn.rescued || !p || !p.finale) return false;
      S.scene = null; S.where = { screen: 'rescued', place: p.id, region: p.region }; return true;
    }
    // On to the level after l, the way the story goes: it starts at once if it is open (won before, or the new one,
    // opened), or its lock comes up if it waits for a thing from the bag. After the last level: the map.
    function onFrom(l) {
      const next = l && nextOf(world, L, l.g);                                          // the next level of the same story
      if (!next) { S.where = l ? regionOf(l.p) : { screen: 'map' }; return; }
      if (stateOf(next) === 'soon' || stateOf(next) === 'locked') { S.where = regionOf(l.p); return; }   // not open yet (a place that opens on its day)
      if (stateOf(next) === 'gate') { S.where = gateOf(next); return; }
      if (!ready()) { S.where = regionOf(next.p); return; }
      S.where = { screen: 'scene', place: next.p.id, region: next.p.region }; start(next.i);
    }
    // A thing found (on the picture, on the way, for a win, or picked up at the old level's place): into the bag, or
    // straight into the collection when the level it opens is open already (found again, or found after that level was played).
    function found(id, l) {
      if (!l || !l.sc.thing || l.sc.thing.id !== id) return false;
      const sv = S.save; sv.things = sv.things || []; sv.used = sv.used || [];
      if (sv.things.includes(id) || sv.used.includes(id)) return false;
      const next = nextOf(world, L, l.g), s8 = next && stateOf(next);
      (next && s8 !== 'gate' && s8 !== 'locked' && s8 !== 'soon' ? sv.used : sv.things).push(id);
      return true;
    }
    // The thing a lock waits for, left behind: the level before it, where the thing still lies (it is neither in the bag
    // nor used). null when the lock does not wait (any more), or its thing is not lying anywhere to be picked up.
    function leftAt(l) {
      const need = l && stateOf(l) === 'gate' && needOf(L, l.g, world), from = need && prevOf(world, L, l.g), sv = S.save;
      if (!from || !from.sc.thing || from.sc.thing.id !== need || (sv.things || []).includes(need) || (sv.used || []).includes(need)) return null;
      return from;
    }
    // The lock the old level's place was opened from (`gate` on that screen).
    function lockOf(w) { const p = w.gate && places.find((x) => x.id === w.gate.place); return p && p.scenes[w.gate.index | 0] ? level(p, w.gate.index | 0) : null; }
    // Back from the old level's place: to its lock, or to the map if that lock has gone (opened some other way).
    function toLock() { const l = lockOf(S.where); S.where = l && stateOf(l) === 'gate' ? gateOf(l) : regionOf(l ? l.p : place()); }
    // The old level's place stays up only while its thing still lies there for the lock it was opened from. Picked up
    // (`got`), it flies into the bag on both phones and a moment later the room takes both back to the lock (from tick(),
    // or with the next message). Come into the bag some other way (a phone joining with it, a save code), or with the
    // lock gone, they go back at once. True when it moved them.
    const LOOK_BACK = 1600;
    function settle() {
      const w = S.where; if (w.screen !== 'look') return false;
      const from = leftAt(lockOf(w));
      if (w.got ? now() - w.got.at < LOOK_BACK : from && from.p.id === w.place && from.i === w.index) return false;
      toLock(); return true;
    }

    // A spot on a walk as a phone reports it (x along it, y the height stood on), or null if it says none.
    const spot = (m, sc) => (typeof m.x === 'number' && typeof m.y === 'number' && Number.isFinite(m.x) && Number.isFinite(m.y) ? { x: clamp(m.x, 0, sc.platform.length), y: clamp(m.y, 0, 200) } : null);
    // Something that counts, reported by a device while a game is on.
    function event(who, m) {
      const sn = S.scene; if (!sn || sn.phase !== 'play' || sn.paused) return;
      const sc = place().scenes[sn.index], kind = sc.play;
      if (m.e === 'pick' && sc.pickup && !sn.picked) {                                  // one grabs it, both get it
        sn.picked = true; sn.caughtAt = now();                                         // when it was caught, the same moment for both
        if (kind === 'shoot') sn.item = sc.pickup; else sn.power = now() + 5000;
      }
      // The slalom: `i` is which row of the course (course.slalom), each counted once for each of them, and only once it
      // is due (reached on the room's clock, give or take a phone's lag). Out of hearts, one rides along with the other
      // until that one has reached three more gates, through them or not; it is lost only when nobody is left riding on
      // their own. A pair gate both rode through gives each a heart back. Snowballs (thrown by the one riding along, three
      // a ride) and the boomerang knock a snowman, a fin or a row of birds out, for both of them.
      if (kind === 'run' && sc.run.mode === 'slalom') {
        const C = rowsOf(sn, sc), team = sn.two ? ['ken', 'kel'] : [who], other = who === 'ken' ? 'kel' : 'ken', i = Number.isInteger(m.i) ? m.i : -1, row = C.rows[i];
        const due = !!row && row.at <= courseClock(sn) + 1.5, isGate = !!row && (row.k === 'gate' || row.k === 'pair');
        const record = (w, j, ok) => {
          const r8 = C.rows[j]; if (!r8 || !(r8.k === 'gate' || r8.k === 'pair') || sn.gok[w].includes(j) || sn.gmiss[w].includes(j)) return false;
          (ok ? sn.gok : sn.gmiss)[w].push(j); return true;
        };
        // the ride: a gate the carrier reaches (through or not) brings the one riding on them nearer to getting back
        const credit = (w, j) => {
          const o = w === 'ken' ? 'kel' : 'ken';
          if (sn.two && sn.out[o] && !sn.out[w] && j > sn.outAt[o] && j > (sn.passed[w] ?? -1)) { sn.passed[w] = j; if (++sn.ride[o] >= 3) { sn.out[o] = false; sn.hp[o] = 2; } }
        };
        if (m.e === 'gate' && isGate && due && !sn.out[who] && record(who, i, !!m.ok)) {
          credit(who, i);
          if (m.ok && row.k === 'pair' && sn.two && sn.gok[other].includes(i) && !sn.pairs.includes(i)) {
            sn.pairs.push(i); for (const w of team) if (!sn.out[w]) sn.hp[w] = Math.min(sn.max, sn.hp[w] + 1);
          }
        }
        const hurts = !!row && (row.k === 'thing' || row.k === 'jump' || row.k === 'duck');
        if (m.e === 'hurt' && hurts && due && !sn.out[who] && !sn.ko.includes(i) && !sn.hit[who].includes(i)) {   // a thing already knocked out hurts nobody (the news was slow)
          sn.hit[who].push(i); sn.hurts++;
          if (--sn.hp[who] <= 0) {
            sn.out[who] = true; sn.outs++; sn.ride[who] = 0; sn.outAt[who] = i; sn.balls[who] = 0;
            if (team.every((w) => sn.out[w])) {                                    // past the halfway banner: a retry starts at T/2, just before it
              const half = C.rows.find((o) => o.k === 'half');
              sn.phase = 'lost'; sn.half = courseClock(sn) >= (half ? half.show : sc.run.seconds / 2);
            }
          }
        }
        const knockable = !!row && ((row.k === 'thing' && (row.kind === 'fin' || row.kind === 'snowman')) || row.k === 'duck');
        const may = sc.pickup ? sn.picked : (sc.run.slalom.balls && sn.out[who] && sn.balls[who] < sc.run.slalom.balls);
        if (m.e === 'ko' && knockable && may && !sn.ko.includes(i)) { sn.ko.push(i); if (!sc.pickup) sn.balls[who]++; }
        if (m.e === 'heal' && sc.run.heart && !sn.out[who] && !sn.healed[who]) { sn.healed[who] = true; sn.hp[who] = Math.min(sn.max, sn.hp[who] + 1); }   // each may catch the heart once
        // at the finish (not before the course is nearly over): with the gates this phone saw, in case a word was lost
        // (one riding along: only those from before the fall, as `gate` would). Won once everyone still riding on their
        // own is there, or 1.5 s after the first word from either (clockTick): the one riding along is at the finish with
        // the carrier, on the same clock, so the carrier's phone gone quiet at the very end does not hold the run up.
        if (m.e === 'finish' && courseClock(sn) + 1.5 >= sc.run.seconds) {
          const mine = (j) => !sn.out[who] || j <= sn.outAt[who];
          for (const j of (Array.isArray(m.g) ? m.g : []).slice(0, 64)) if (mine(j | 0)) record(who, j | 0, true);
          for (const j of (Array.isArray(m.m) ? m.m : []).slice(0, 64)) if (mine(j | 0)) record(who, j | 0, false);
          if (!sn.out[who]) sn.fin[who] = true;
          sn.finAt = sn.finAt || now();
          if (team.some((w) => !sn.out[w]) && team.every((w) => sn.out[w] || sn.fin[w])) sn.phase = 'won';
        }
        return;                                                                        // the old run's rules below are the side view's
      }
      // The surf: `i` is which obstacle. Out of hearts, one rides on the other's board until that one has passed three
      // more; it is lost only when nobody is left surfing. A boomerang knocks its obstacle out for both of them.
      if (kind === 'run') {
        const team = sn.two ? ['ken', 'kel'] : [who], other = who === 'ken' ? 'kel' : 'ken', i = m.i | 0;
        if (m.e === 'hurt' && !sn.out[who] && !sn.ko.includes(i)) {                     // a thing already knocked out hurts nobody (the news was slow)
          sn.hurts++;
          if (--sn.hp[who] <= 0) {
            sn.out[who] = true; sn.outs++; sn.ride[who] = 0; sn.outAt[who] = i;
            if (team.every((w) => sn.out[w])) sn.phase = 'lost';
          }
        }
        if (m.e === 'pass' && sn.two && sn.out[other] && !sn.out[who] && i > sn.outAt[other] && i > (sn.passed[who] ?? -1)) {
          sn.passed[who] = i;
          if (++sn.ride[other] >= 3) { sn.out[other] = false; sn.hp[other] = 2; }        // back on their own board
        }
        if (m.e === 'ko' && sn.picked && i >= 0 && i < 200 && !sn.ko.includes(i)) sn.ko.push(i);
        if (m.e === 'heal' && sc.run.heart && !sn.out[who] && !sn.healed[who]) { sn.healed[who] = true; sn.hp[who] = Math.min(sn.max, sn.hp[who] + 1); }   // each may catch the heart once
        if (m.e === 'finish' && team.some((w) => !sn.out[w])) sn.phase = 'won';
      }
      if (kind === 'platform') {
        const team = sn.two ? ['ken', 'kel'] : [who], other = who === 'ken' ? 'kel' : 'ken';
        if (m.e === 'hurt' && !sn.out[who] && !sn.fin[who]) sn.hurts++;
        if (m.e === 'hurt' && !sn.out[who] && !sn.fin[who] && --sn.hp[who] <= 0) {
          sn.out[who] = true; sn.outs++;                                               // out of hearts: floating in a bubble
          // the other was floating after them with hearts to spare: out they come where this one was, and walk on
          if (sn.float && sn.float[other]) { sn.out[other] = false; delete sn.float[other]; sn.freed[other] = spot(m, sc); }
          if (team.every((w) => sn.out[w])) sn.phase = 'lost';                         // nobody left walking
          else if (team.every((w) => sn.fin[w] || sn.out[w])) sn.phase = 'won';         // the other is already at the door: the bubble comes along (else they would wait for ever)
        }
        if (m.e === 'revive' && sn.two && sn.out[other] && !sn.out[who]) {               // the partner jumped into the bubble
          sn.out[other] = false; sn.hp[other] = sn.float && sn.float[other] ? sn.hp[other] : 2;   // one who floated keeps their hearts
          if (sn.float) delete sn.float[other];
          if (sn.freed) sn.freed[other] = spot(m, sc);                                 // out where they took off (an older page says nothing: no spot)
        }
        // Left behind (a wall that needs both, the other at the door): a bubble of one's own, floating after the other.
        // No heart lost; it counts like a bubble for the stars. Not alone, not when the other is out, not from the door.
        // `k`: how many times this one had floated when they asked; a word that comes late (sent again before the
        // phone heard it was taken, perhaps after they were let out) asks for a float already had, and is let go.
        const again = sn.floats && Number.isFinite(+m.k) && +m.k !== (sn.floats[who] | 0);
        if (m.e === 'float' && sn.two && sn.float && !again && !sn.out[who] && !sn.out[other] && !sn.fin[who]) {
          sn.out[who] = true; sn.float[who] = true; sn.outs++; if (sn.floats) sn.floats[who] = (sn.floats[who] | 0) + 1;
          if (team.every((w) => sn.fin[w] || sn.out[w])) sn.phase = 'won';             // the other is at the door: it comes along
        }
        if (sn.out[who] && sn.carry && sn.carry.side[who] !== undefined) {               // out of hearts while carrying: the other carries on alone, or it is put down
          if (sn.two && !sn.out[other] && sn.carry.side[other] !== undefined) sn.carry = { id: sn.carry.id, side: { [other]: 0 } };
          else sn.carry = null;
          sn.hold[who] = null;
        }
        if (sn.out[who] && sn.hold && sn.hold[who] && !sn.carry) sn.hold[who] = null;      // out while holding an end: let go of it
        if (sn.out[who] && sn.hold && sn.hold[other] && !sn.carry && !sn.out[other]) sn.carry = { id: sn.hold[other].id, side: { [other]: 0 } };   // the other, holding the other end, now carries it alone
        heavyAct(sc, sn, m, who, other);
        const id = String(m.id).slice(0, 12);
        if (m.e === 'beat' && /^\d+(\.\d+)?$/.test(id) && !sn.beaten.includes(id)) sn.beaten.push(id);
        if (m.e === 'got' && /^\d+$/.test(id) && !sn.got.includes(+id)) {
          sn.got.push(+id);
          const it = course.platform(sc).items[+id];
          if (it && it.kind === 'heart' && !sn.out[who]) sn.hp[who] = Math.min(sn.max, sn.hp[who] + 1);   // a heart picked up: one back
        }
        // The beach. The first wave is set off by whoever first walks up to the first big sandcastle (or by the clock),
        // so it comes while there is a castle to climb; the rest follow by the clock, the same on both phones. A seagull
        // takes its piece (`at`: when it swooped, as that phone saw it) unless somebody has picked it up already; hit,
        // it lets it fall where it was (x, y), to be picked up from the sand.
        const t = (now() - sn.startAt) / 1000, when = Number.isFinite(+m.at) ? clamp(+m.at, t - 2, t) : t;
        if (m.e === 'wave' && sc.platform.waves && sn.wave0 === null) sn.wave0 = Math.max(0, when);
        const scrap = sc.platform.note && /^\d+$/.test(id) ? course.platform(sc).items[+id] : null;
        if (m.e === 'steal' && scrap && scrap.gull && sn.stolen[id] === undefined && !sn.got.includes(+id)) sn.stolen[id] = when;
        if (m.e === 'drop' && scrap && sn.stolen[id] !== undefined && !sn.dropped[id] && !sn.got.includes(+id))
          sn.dropped[id] = { t: when, x: clamp(+m.x || scrap.x, 0, sc.platform.length), y: clamp(+m.y || 0, 0, 200) };
        if (m.e === 'finish' && !sn.out[who] && !course.missing(sc, sn.got).length) {   // with a list (or a message), the door stays shut until all of it is found
          sn.fin[who] = true;                                                          // at the door; one still in a bubble comes along with the other
          if (team.every((w) => sn.fin[w] || sn.out[w])) sn.phase = 'won';
        }
      }
      if (kind === 'shoot') {
        const id = m.id | 0, fresh = !sn.hit.includes(id) && !sn.missed.includes(id), t = (now() - sn.startAt) / 1000;
        const at = clamp(Number.isFinite(+m.at) ? +m.at : t, t - 3, t);                  // when, by the shared clock, as the phone says
        // Enough padlocks open: the big golden one comes down (`gold.at`, seconds into the game). Two open it by both
        // throwing at it within two seconds of each other (each phone says when its shot left: Kellyn only sees that
        // it is her turn once his shot has landed), one by hitting it three times. Nothing can be lost any more by then.
        if (sn.gold) {
          if (m.e !== 'gold') return;
          const g = sn.gold;
          g.n++; g[who] = at;
          if (sn.two ? g.ken !== undefined && g.kel !== undefined && Math.abs(g.ken - g.kel) <= 2 : g.n >= 3) sn.phase = 'won';
          return;
        }
        if (m.e === 'hit' && fresh) { sn.hit.push(id); if (sn.go === null) sn.go = at; if (++sn.hits >= sn.need) sn.gold = { at: t, n: 0 }; }   // the first one open: the rest start coming
        if (m.e === 'miss' && fresh) { sn.missed.push(id); if (--sn.lives <= 0) sn.phase = 'lost'; }
      }
      if (kind === 'find') {
        const id = m.id | 0;
        if (m.e === 'find' && id >= 0 && id < (sn.koalas || sn.need) && !sn.found.includes(id)) {
          // With two, a find while the other one has found nothing for 25 s makes the goal a koala smaller, down to what
          // one alone needs: one who is stuck or has wandered off is never the only reason they lose.
          const t = now() - sn.startAt, other = who === 'ken' ? 'kel' : 'ken';
          if (sn.two && sn.lastFind && sn.need > sc.find.need && t - sn.lastFind[other] > 25000) sn.need--;
          if (sn.lastFind) sn.lastFind[who] = t;
          sn.found.push(id); if (sn.found.length >= sn.need) sn.phase = 'won';
        }
        if (m.e === 'finish') sn.phase = 'lost';                                        // time ran out before they were all found
      }
      if (kind === 'salon') {
        const cfg = sc.salon, c = sn.cust.find((q) => q.id === (m.c | 0)), st = m.st | 0;
        if (m.e === 'at') sn.workers[who] = Number.isInteger(m.st) && st >= 0 && st < cfg.stations.length ? st : null;   // where this one stands and works
        if (m.e === 'hold') sn.hold[who] = !!m.on;                                       // the Pracuj button held down: quicker work
        const busy = (q) => q.at >= 0 && cfg.stations[q.at].k === q.order[q.step];          // sitting where their next thing is done: not to be pulled away
        // leading a customer by the hand; one nearly out of patience in the other's hand may be taken over, to save them
        if (m.e === 'take' && c && (!c.by || (c.by !== who && c.pat <= c.max / 4)) && !busy(c) && !sn.cust.some((q) => q.by === who)) { c.by = who; c.at = AWAY; c.work = 0; }
        if (m.e === 'drop' && c && c.by === who && sn.cust.filter((q) => q.at === WAITING).length < QUEUE) { c.by = null; c.at = WAITING; c.work = 0; }   // let go: back to a chair by the door, if one is free
        if (m.e === 'lead' && c && c.by === who) {
          const there = cfg.stations[st];
          if (there && there.k === c.order[c.step] && !sn.cust.some((q) => q.at === st)) { c.at = st; c.by = null; c.work = 0; c.led = who; sn.workers[who] = st; }
          else c.no++;                                                                  // not what they want next, or taken: a shake of the head
        }
      }
      // Pexeso for two: one turns the first card, the other turns the second, and then they swap.
      if (kind === 'memory' && m.e === 'flip') {
        const i = m.i | 0, other = (w) => (w === 'ken' ? 'kel' : 'ken');
        if (sn.open.length === 2 || (sn.turn && sn.turn !== who) || i < 0 || i >= sn.deck.length || sn.done.includes(i) || sn.open.includes(i)) return;
        sn.open.push(i);
        if (sn.open.length === 1) { if (sn.first) sn.turn = other(sn.first); return; }        // now the other one looks for its pair
        const [a, b] = sn.open;
        if (sn.deck[a] === sn.deck[b]) { sn.done.push(a, b); sn.open = []; if (sn.done.length === sn.deck.length) sn.phase = 'won'; }   // a pair: they stay up
        else { sn.misses++; sn.hideAt = now() + 2000; }                                       // not a pair: they stay up long enough to remember, then turn back
        if (sn.first) { sn.first = other(sn.first); sn.turn = sn.first; }                     // and the roles swap
      }
      // The tower: Kendrick moves the crane, Kellyn lets each storey go. It lands if it is over the top of the house.
      // At the pergola (`parts`) every piece has a slot of its own; with `officers`, Kendrick works the hook too and
      // Kellyn keeps the officials busy with káva and baklava.
      if (kind === 'tower') {
        const two = !solo && both(), hk = !two ? who : sc.tower.officers ? 'ken' : 'kel';   // who works the hook: Kellyn in Sydney, Kendrick at the pergola (alone: whoever plays)
        if (m.e === 'crane' && (!two || who === 'ken')) sn.crane = clamp(+m.x || 96, 12, 168);
        // the hook picks up a storey from the stack on the ground, if the crane is right above it (as her phone saw it)
        if (m.e === 'pick' && who === hk && !sn.holding && now() >= sn.busyUntil && !sn.endAt) {
          const x = Number.isFinite(+m.x) ? +m.x : sn.crane;
          if (Math.abs(x - (sc.tower.stack || 24)) <= 12 && !(sc.tower.officers && copWaits(sc, sn))) { sn.holding = true; sn.lifts++; sn.busyUntil = now() + 1000; }   // (not while an official takes a piece)
        }
        if (m.e === 'drop' && who === hk && sn.holding && now() >= sn.busyUntil && !sn.endAt) {
          sn.holding = false;
          // where the storey hung when she let it go, as her phone saw it (the room hears the crane only now and then);
          // it has to land on the top of the house, or at the pergola in its piece's own slot
          const P = sc.tower.parts, n = sn.floors.length;
          const t = (now() - sn.startAt) / 1000, seen = +m.x, hook = Number.isFinite(seen) ? clamp(seen, 0, 192) : sn.crane + course.sway(t, sn.floors.length - 1), off = hook - (P ? P[Math.min(n, P.length) - 1][1] : sn.floors[n - 1]);
          const ok = Math.abs(off) <= course.slack(sc.tower.slack, sn.floors.length - 1);
          sn.last = { n: ++sn.n, x: hook, x0: Number.isFinite(+m.x0) ? clamp(+m.x0, 0, 192) : hook, ok, perfect: ok && Math.abs(off) <= 2.5 };   // x0: where it hung when let go
          if (ok) sn.floors.push(hook); else sn.lives--;
          // an official waiting with nothing to take reaches up now (his round goes on from the end of his look)
          if (ok && sc.tower.officers) for (const c of sn.cops) if (c.hold) { const g = course.copVal(sc.tower.officers.go, sn.mode); Object.assign(c, { hold: false, at: t - ((c.from >= 0 ? g[0] / 2 : g[0]) + g[1]) }); }
          if (sn.last.perfect && sn.lives < sn.maxLives) { sn.lives++; sn.last.back = true; }      // a perfect landing gives a lost heart back
          const every = sc.tower.check || 5, built = sn.floors.length - 1;
          if (ok && built % every === 0 && built < sn.need - 1) sn.check = built;              // a flag: a lost game goes on from here
          sn.busyUntil = now() + 700;                                                    // while it falls
          if (sn.floors.length >= sn.need) { sn.endAt = now() + 1000; sn.endPhase = 'won'; }
          else if (sn.lives <= 0) { sn.endAt = now() + 1000; sn.endPhase = 'lost'; }
        }
        // Pergola: a tap on an official (with two, Kellyn's job; Kendrick's too once she has served nothing for `idle` s):
        // on his round he gets his káva and goes to sit at the table; sat down there, his baklava keeps him `eat` s longer.
        // Walking to his chair, already eaten, away or gone: nothing (a second tap of a quick double tap is not a baklava).
        if (m.e === 'coffee' && sc.tower.officers && !sn.endAt) {
          const cfg = sc.tower.officers, t = (now() - sn.startAt) / 1000; if (t >= 0) copsCome(sc, sn, t);
          const c = sn.cops.find((q) => q.id === (m.id | 0));
          const may = !two || who === 'kel' || t - (sn.kelAt || 0) >= (course.copVal(cfg.idle, sn.mode) || 15);
          if (two && who === 'kel') sn.kelAt = Math.max(0, t);
          if (may && c && t >= 0 && t >= c.at) {
            const r = course.cop(cfg, c, t, sn.mode);
            if (c.ph === 'go') { Object.assign(c, { ph: 'sit', at: t, from: -1, ate: false, hold: false, by: who }); sn.served++; if (two && who === 'ken') sn.helped++; }
            else if (r.want === 'baklava') { Object.assign(c, { ate: true, by: who }); sn.ate++; if (two && who === 'ken') sn.helped++; }
          }
        }
      }
      // The reef. A caught buoy counts for both; a lost one (in the sea, or knocked away by the shark) is the thrower's
      // own, and the scene is lost only when nobody has one left. A catch hands a buoy back to a partner who has none.
      if (kind === 'rescue') {
        const other = who === 'ken' ? 'kel' : 'ken';
        if (sn.stage === 'throw' && m.e === 'hit' && sn.left[who] > 0) {
          if (sn.two && sn.left[other] <= 0) { sn.left[other] = 1; sn.lives++; }
          if (++sn.hits >= sn.needHits) { sn.stage = 'pull'; sn.pullAt = now() + 2400; sn.pullT = sn.pullAt; sn.tugAt = { ken: sn.pullAt, kel: sn.pullAt }; }   // 3, 2, 1, pull!
        }
        if (sn.stage === 'throw' && m.e === 'miss' && sn.left[who] > 0) { sn.left[who]--; sn.misses++; if (--sn.lives <= 0) sn.phase = 'lost'; }
        if (sn.stage === 'pull' && m.e === 'pull' && now() >= sn.pullAt) {
          const n = clamp(m.n | 0, 0, 12), plan = course.rescue(sn.seed, sc, sn.two);
          sn.pull = Math.max(0, sn.pull - course.dragged(plan, sn.pullAt, sn.pullT, now())); sn.pullT = now();   // what the shark took back since
          // one pulling while the other has let go of the rope: the longer since the other's last tap (from 0.4 s to
          // 1.2 s), the more each tap counts, up to as much as for one player alone; so a partner who wanders off, or
          // taps only now and then, never makes it harder than playing alone
          const idle = (now() - sn.tugAt[other]) / 1000, k = sn.two ? 1 + (sn.needPull / sc.rescue.pull - 1) * clamp((idle - 0.4) / 0.8, 0, 1) : 1;
          sn.tugs[who] += n; sn.pull += n * k;
          // pulling in turn (hej, rup!): a turn is a single tap that takes the rope over from the other, 0.18 s to a second
          // after their tug (two hammering away at once mostly tap over each other or twice in a row, which starts it
          // again); from the third turn in a row on (one, two, one, two), each turn is one tug more (at most one every 0.3 s)
          if (sn.two && n) {
            const gap = now() - sn.lastTugAt;
            sn.turns = n === 1 && sn.lastTug === other && gap >= 180 && gap < 1000 ? sn.turns + 1 : 0;
            if (sn.turns >= 3 && now() - sn.comboAt >= 300) { sn.pull++; sn.combo = (now() - sn.comboAt < 1200 ? sn.combo : 0) + 1; sn.comboAt = now(); }
          }
          if (n) { sn.lastTug = who; sn.lastTugAt = now(); sn.tugAt[who] = now(); }
          if (sn.pull >= sn.needPull) sn.phase = 'won';
        }
      }
      // Moving in: a piece is taken (a free one, one at a time; the phone says so every second or so while it holds it),
      // let go (back to the heap, or, when the phone says `park`, left standing at its place the wrong way round, for
      // anyone to turn) or put in. The room checks the place, the facing and the order; a refusal says why, for the
      // phone that asked. What the other one holds is theirs: taking or putting it in is refused as 'taken'. With two,
      // the heavy pieces (`heavy`) are taken by both, one end each (`by` and `with`): put in only while both hold it
      // (else refused as 'heavy'); one letting go lets it fall back. In the cellar (`light`) the light is on a timer
      // switch ('light' presses it): while it is out, nothing new is taken up (refused as 'dark'); what is held may go in.
      if (kind === 'flat') {
        if (m.e === 'light') { if (sn.lightFor) { sn.lightTill = Math.max(sn.lightTill, now() + sn.lightFor * 1000); sn.lights++; } return; }   // the cellar's switch: on again for a while
        const id = m.id | 0, p = sn.pieces[id], spec = course.flat(sn.seed, sc).pieces[id];
        if (!p || p.done) return;
        const f = m.f === -1 ? -1 : 1, near = Math.abs(m.x - spec.x) <= 30 && Math.abs(m.y - spec.y) <= 30;      // no x at all is never near
        const no = (why) => { sn.no = { id, why, who, n: (sn.no ? sn.no.n : 0) + 1 }; };
        const heavy = !solo && both() && (sc.flat.heavy || []).includes(spec.k), holds = p.by === who || p.with === who;
        if (p.by && !holds && !(heavy && m.e === 'grab' && !p.with)) return m.e === 'drop' ? undefined : no('taken');
        // the light is out: nothing new is taken up, nor put in by a phone that never held it (its grab came too late)
        if ((m.e === 'grab' || m.e === 'place') && sn.lightFor && now() > sn.lightTill && !holds) return no('dark');
        if (m.e === 'grab') {
          for (const q of sn.pieces) if (q !== p) { if (q.by === who) { q.by = q.with; q.till = q.till2; q.with = null; } else if (q.with === who) q.with = null; }
          if (p.with === who) p.till2 = now() + 4000;
          else if (!p.by || p.by === who) { p.by = who; p.till = now() + 4000; }
          else { p.with = who; p.till2 = now() + 4000; }
        }
        if (m.e === 'drop') { p.by = null; p.with = null; p.f = f; p.rest = m.park && near && spec.face && spec.face !== f ? [spec.x, spec.y] : null; }
        // (one waiting at its place the wrong way round is only turned: that one hand may do)
        if (m.e === 'place' && heavy && !(p.by && p.with) && !p.rest) { p.by = null; p.with = null; p.rest = null; return no('heavy'); }
        if (m.e === 'place') {
          const why = !near ? 'far' : spec.after >= 0 && !sn.pieces[spec.after].done ? 'order' : spec.face && spec.face !== f ? 'face' : null;
          p.by = null; p.with = null; p.f = f; p.rest = why === 'face' ? [spec.x, spec.y] : null;
          if (why) no(why);
          else { p.done = true; p.who = who; if (sn.pieces.every((q) => q.done)) { sn.phase = 'won'; sn.wonAt = now(); } }
        }
      }
      // A stroke says which place in the rhythm it is meant for (`i`) and which showing it answers (`a`), so strokes
      // that arrive out of order still count, and one sent just before the rhythm was played again is not a mistake.
      if (kind === 'echo' && m.e === 'pad') {
        const p = m.p | 0, i = Number.isInteger(m.i) ? m.i : sn.step, two = !solo && both(), cfg = sc.echo;
        if (now() < sn.listenAt - 150 || p < 0 || p > 3 || (two && owner(p) !== who)) return;     // still being shown, or not this one's drum
        if ((m.a !== undefined && m.a !== sn.attempt) || i < 0 || i >= sn.pattern.length || sn.got.includes(i)) return;
        const ok = p === sn.pattern[i], at = Number.isFinite(m.at) ? clamp(m.at, sn.listenAt, now()) : now();   // when it was struck, by that device's clock
        sn.last = { p, ok, n: ++sn.n, who, i };                                        // so both devices can show and sound the stroke
        if (!ok) {                                                                     // a slip: the same rhythm is played once more; the first in a round is free
          sn.misses++;
          // with two, Kellyn's slip never takes the last heart: the younger is never the only reason they lose
          if (sn.slips++ > 0 && !(two && who === 'kel' && sn.lives === 1)) sn.lives--;
          if (sn.lives <= 0) sn.phase = 'lost'; else teach(sn.pattern.length, 1400);
          return;
        }
        // played only after its drum had lit up as a hint (see Echo in game.js): it still counts, but not for the third star
        const by = two ? owner(p) : who, hint = sn.round ? cfg.hint[by] : cfg.hint.first;
        if (sn.round && at - Math.max(sn.since, sn.listenAt) > hint * 1000) sn.hints++;
        sn.got.push(i); sn.since = Math.max(sn.since, at);
        while (sn.got.includes(sn.step)) sn.step++;
        if (sn.step >= sn.pattern.length) { sn.slips = 0; if (++sn.round >= sn.rounds) sn.phase = 'won'; else teach(sn.pattern.length + 1, 1700); }
      }
      if (kind === 'kitchen') { if (sn.mode === 'serve') serveAct(sc, sn, who, m); else learnAct(sc, sn, who, m); }
      if (kind === 'paint') paintAct(sc, sn, m, who);
      if (kind === 'drums') {
        const by = sn.by || (sn.by = { ken: 0, kel: 0 }), n = m.n === 2 ? 2 : 1;
        if (m.e === 'hit') { sn.hits += n; by[who] += n; }
        if (m.e === 'miss' && by[who] > 0) { sn.hits--; by[who]--; }                           // banging away at nothing: it costs one's own hits, never the partner's
        if (m.e === 'finish') {                                                        // the song is over once everyone playing has said so
          sn.fin[who] = true; sn.finAt = sn.finAt || now();
          if (solo || (sn.fin.ken && sn.fin.kel) || now() - sn.finAt > 2500) sn.phase = sn.hits >= sn.need ? 'won' : 'lost';   // or one has, and the other's device has gone quiet
        }
      }
    }

    function act(who, m) {
      if (!m || (who !== 'ken' && who !== 'kel')) return;
      if (m.type === 'fx') return emit(who === 'ken' ? 'kel' : 'ken', { ...m, type: 'fx', from: who });
      const sn = S.scene, sc = sn && place().scenes[sn.index];
      if (m.type === 'pause' && sn && sn.pieces && sn.phase === 'play' && !sn.paused) for (const p of sn.pieces) p.by = null;   // moving in: a pause lets go of what is held
      if (m.type === 'pause' && sn && sn.hold) sn.hold = { ken: false, kel: false };            // the salon: Pracuj lets go for the pause (a finger still on it says so again after)
      // A pause stops the game's clock: on carrying on, every moment the game keeps is moved on by the pause.
      if (m.type === 'pause') { if (sn && sn.phase === 'play' && !sn.paused) { sn.paused = now(); sn.pausedBy = who; } }
      else if (m.type === 'resume') {
        if (sn && sn.paused) { const d = now() - sn.paused; for (const k of ['startAt', 'busyUntil', 'hideAt', 'pullAt', 'pullT', 'power', 'caughtAt', 'showAt', 'listenAt', 'endAt', 'finAt', 'stepAt', 'treeAt', 'lightTill']) if (sn[k]) sn[k] += d; sn.paused = 0; }
      }
      // A save code typed in (see game.js): how far they had got, added to what is here.
      else if (m.type === 'load' && m.places && typeof m.places === 'object') merge({ places: m.places, round: S.save.round });
      // A new game: everything played is forgotten, on both phones.
      else if (m.type === 'restart' && S.where.screen !== 'scene') { S.save = fresh((S.save.round | 0) + 1); S.scene = null; S.where = { screen: 'map' }; for (const k of Object.keys(drafts)) delete drafts[k]; }
      else if (m.type === 'back') {
        // A back that says where it was tapped (the old level's place says so) counts only there: a double tap, or a tap
        // just as the room takes them back by itself, must not carry on from the lock to the map.
        if (m.from && m.from !== S.where.screen) { /* tapped on a screen already gone */ }
        else if (S.where.screen === 'look') toLock();                                  // from the old level's place: back to the lock
        else if (S.where.screen === 'scene' && finaleFirst()) { /* on to the finale */ }
        else if (S.where.screen === 'scene' || S.where.screen === 'rescued' || S.where.screen === 'gate') { keepDraft(); S.scene = null; S.where = regionOf(place()); }
        else if (S.where.screen === 'region') S.where = { screen: world.regions[S.where.region].up };
      } else if (m.type === 'home') {
        const p = place();
        if (S.where.screen === 'rescued' && p) onFrom(level(p, p.scenes.length - 1));   // the people saved: on with the story
        else if (S.where.screen !== 'look') S.where = p ? regionOf(p) : { screen: 'map' };   // (a late one, from the card, never takes them off the old level's place)
      }
      // A thing found: picked up on the level's picture or on its way (a level of theirs is on, the room checks it is its thing).
      // At the old level's place, by either of them: the first one to tap it has it (the room checks it is that level's
      // thing; another tap, a late one, or a wrong one changes nothing), and both go back to the lock (see settle).
      // Tapped there just as the other one went back to the lock (their back came first): it still counts, but only the
      // thing this lock waits for, and only while it still lies there, so a repeated or stray one changes nothing.
      else if (m.type === 'thing') {
        if (sn && S.where.screen === 'scene') found(String(m.id), level(place(), sn.index));
        else if (S.where.screen === 'look') { if (!S.where.got && found(String(m.id), level(place(), S.where.index | 0))) S.where.got = { id: String(m.id), by: who, at: now() }; }
        else if (S.where.screen === 'gate' && m.from === 'look') { const p = place(), l = p && level(p, S.where.index | 0), from = l && leftAt(l); if (from) found(String(m.id), from); }
      }
      // The lock of the new level, from its pin on a map.
      else if (m.type === 'gate') {
        const p = places.find((x) => x.id === m.place), l = p && p.scenes[m.index | 0] && level(p, m.index | 0);
        if (l && S.where.screen !== 'scene' && stateOf(l) === 'gate') S.where = gateOf(l);
      }
      // The thing for the lock left behind: from the lock to the place in the old level where it still lies. No story,
      // no game, no clock; it needs no partner, like the lock itself (both phones follow), and the room remembers which
      // lock to come back to. Playing that level again from its pin on the map still finds the thing as well.
      else if (m.type === 'look') {
        const p = place(), l = S.where.screen === 'gate' && p && level(p, S.where.index | 0), from = l && leftAt(l);
        if (from) S.where = { screen: 'look', place: from.p.id, index: from.i, region: from.p.region, gate: { place: l.p.id, index: l.i }, got: null };
      }
      // A thing from the bag used on the lock: the right one opens it, and the level starts (with both of them there).
      else if (m.type === 'use') {
        const p = place(), l = S.where.screen === 'gate' && p && level(p, S.where.index), id = String(m.id), sv = S.save;
        if (l && stateOf(l) === 'gate' && needOf(L, l.g, world) === id && (sv.things || []).includes(id)) {
          sv.things = sv.things.filter((x) => x !== id); sv.used = [...(sv.used || []), id];
          S.opened = { id, at: now(), key: p.id + ':' + l.i };                               // for both phones to see the lock spring open, then they go in ('play')
        }
      }
      else if (m.type === 'zoom') {                                                   // looking round the maps needs no partner
        const to = String(m.to), region = world.regions && world.regions[to];
        if (S.where.screen !== 'scene' && S.where.screen !== 'rescued' && SCREENS.includes(to) && (!region || L.some((l) => l.p.region === to && stateOf(l) !== 'locked' && stateOf(l) !== 'soon')))
          S.where = region ? { screen: 'region', region: to } : { screen: to };
      }
      else if (!ready()) { /* nothing below may happen until both are here */ }
      else if (m.type === 'play' && (S.where.screen === 'region' || S.where.screen === 'gate')) {   // from a map, or from a lock just opened
        const p = places.find((x) => x.id === m.place), i = m.index | 0;
        const l = p && p.scenes[i] && level(p, i);
        if (l && (p.region === S.where.region || S.where.screen === 'gate') && playable(l)) { S.where = { screen: 'scene', place: p.id, region: p.region }; start(i, !!draftOf(p.id + ':' + i)); }   // from a lock: also back to find its thing; a painting left half done: straight back to it
      }
      else if (m.type === 'next' && sn && sn.phase === 'talk' && (m.line === undefined || m.line === sn.line)) {
        sn.read = { ...(sn.read || {}), [who]: true };                                // with two playing, a line stays until both have read it
        if (solo || !both() || (sn.read.ken && sn.read.kel)) { sn.read = {}; if (++sn.line >= sc.talk.length) begin(); }
      }
      else if (m.type === 'done' && sn && sn.phase === 'stub') complete();
      else if (m.type === 'ev') event(who, m);
      else if (m.type === 'cont' && sn && sn.phase === 'won') complete();
      // Pexeso lost: another go with the same cards on the table, the pairs found staying found; only the wrong guesses start again.
      else if (m.type === 'retry' && sn && sn.phase === 'lost' && sc.play === 'memory') { start(sn.index, true); Object.assign(S.scene, { deck: sn.deck, done: sn.done, before: (sn.before || 0) + sn.misses }); }
      else if (m.type === 'retry' && sn && sn.phase === 'lost') start(sn.index, true);
      // the tower, lost and started again: on from its last flag
      if (m.type === 'retry' && S.scene !== sn && sc && sc.play === 'tower' && sn.check) Object.assign(S.scene, { floors: sn.floors.slice(0, sn.check + 1), check: sn.check, from: sn.check });
      // the slalom, lost past halfway and started again: the same course, from halfway (two stars at most). The boomerang
      // lies before halfway, where nobody rides any more: they start with it (3 throws each, as when one grabs it).
      if (m.type === 'retry' && S.scene !== sn && sc && sc.play === 'run' && sc.run.mode === 'slalom' && sn.half) {
        const T = sc.run.seconds, pick = sc.pickup && rowsOf(sn, sc).rows.find((o) => o.k === 'pick');
        Object.assign(S.scene, { seed: sn.seed, from: T / 2 }, pick && pick.at < T / 2 ? { picked: true, caughtAt: now() } : {});
      }
      push();
    }

    return {
      state: S,
      tick() { if (S.scene && S.scene.paused) return; const a = salonTick(), b = clockTick(), c = kitchenTick(), d = settle(); if (a || b || c || d) push(); },
      join(who, save) { S.online[who] = true; merge(save); push(); },
      leave(who) {
        S.online[who] = false;
        if (!solo && S.scene && !finaleFirst()) { keepDraft(); S.scene = null; S.where = regionOf(place()); }      // a scene cannot go on with one of them gone (a painting is kept for later)
        push();
      },
      act,
    };
  }

  root.Room = { rng, course, create, chain, status, needOf, prevOf, nextOf, opensOf, branchOf, kitchen: KITCHEN };
})(typeof window !== 'undefined' ? window : globalThis);
