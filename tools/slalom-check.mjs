// The slalom's rules, checked without a browser and without any packages: the course (game/room.js course.slalom)
// for seeds 1-500 on Klínovec and Na vlně, and the room's rules for it, played message by message on a fake clock.
//   node tools/slalom-check.mjs          prints a table of the checks; exits 1 if any of them fails
// Ostrov opens on Christmas morning, so the room is played on a clock set to Christmas Day (as CLOCK_SHIFT does).
globalThis.window = globalThis;
const game = new URL('../game/', import.meta.url).href;
// The zkušební verze (/v3/) sees Na vlně as a slalom (world.js TRY); the normal game still as the side view.
globalThis.INSPECT = true; await import(game + 'world.js?v3'); const TRYW = globalThis.WORLD;
delete globalThis.INSPECT; await import(game + 'world.js'); const W = globalThis.WORLD;
await import(game + 'room.js'); const Room = globalThis.Room;
let seed0 = 12345; Math.random = () => { seed0 = (Math.imul(seed0, 1103515245) + 12345) >>> 0; return seed0 / 4294967296; };   // the room's seeds, the same every run

// ---- what is checked, and how it went ----
const checks = new Map();
function check(section, name, ok, detail) {
  const key = section + '\u0000' + name; let c = checks.get(key);
  if (!c) checks.set(key, c = { section, name, ok: 0, fail: 0, first: [] });
  if (ok) c.ok++; else { c.fail++; if (c.first.length < 3) c.first.push(typeof detail === 'function' ? detail() : String(detail || '')); }
  return ok;
}
const J = (v) => JSON.stringify(v), near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const scenesOf = (w) => w.places.flatMap((p) => p.scenes), sceneOf = (w, id) => scenesOf(w).find((s) => s.id === id);
const isGate = (o) => o.k === 'gate' || o.k === 'pair', doorsOf = (g) => (g.k === 'pair' ? g.xs : [g.x]);

// ---- 1. world.js ----
{
  const S = 'world.js';
  const skiN = sceneOf(W, 'babi-klinovec'), skiT = sceneOf(TRYW, 'babi-klinovec'), seaN = sceneOf(W, 'australia-sea'), seaT = sceneOf(TRYW, 'australia-sea');
  check(S, 'Klínovec is a slalom in both builds', skiN.run.mode === 'slalom' && skiT.run.mode === 'slalom', `${skiN.run.mode} / ${skiT.run.mode}`);
  check(S, 'Na vlně: a slalom on /v3/ only (TRY), the side view on the normal build', seaT.run.mode === 'slalom' && seaN.run.mode === 'side', `${seaT.run.mode} / ${seaN.run.mode}`);
  check(S, 'Na vlně on the normal build: length, speed and words as before', seaN.run.seconds === 40 && J(seaN.run.speed) === J([70, 105]) && seaN.talk.length === 2 && /pod papouškem zůstaň dole/.test(J(seaN.talk)),
    () => J({ s: seaN.run.seconds, v: seaN.run.speed, talk: seaN.talk }));
  check(S, 'Na vlně on /v3/: 45 s, 64 to 96 px/s, the slalom words', seaT.run.seconds === 45 && J(seaT.run.speed) === J([64, 96]) && /bójkami/.test(J(seaT.talk)), () => J({ s: seaT.run.seconds, v: seaT.run.speed }));
  check(S, 'Klínovec: 50 s, 60 to 92 px/s, the slalom words', skiN.run.seconds === 50 && J(skiN.run.speed) === J([60, 92]) && /slalomem/.test(J(skiN.talk)), () => J({ s: skiN.run.seconds, v: skiN.run.speed }));
  // every key the side view (game.js Runner) reads is still there: rolling back is `mode: 'side'`
  for (const [name, sc] of [['Klínovec', skiN], ['Na vlně', seaN], ['Na vlně /v3/', seaT]])
    check(S, 'the side view\'s keys are kept (rollback is one word)', ['seconds', 'speed', 'heart', 'low', 'high', 'art'].every((k) => sc.run[k] !== undefined) && (sc.run.skin === 'ski' ? !!sc.run.say : sc.run.board === true), name);
  const SAY = ['start', 'gate', 'path', 'jump', 'duck', 'low', 'tall', 'heart', 'pair', 'gold', 'half', 'last', 'best', 'ride', 'back', 'oops', 'won'];
  for (const [name, sc, extra] of [['Klínovec', skiT, []], ['Na vlně', seaT, ['pick']]]) {
    const C = sc.run.slalom;
    check(S, 'run.slalom has its numbers', C && ['gate', 'swing', 'gap', 'pairs', 'gold', 'edge'].every((k) => Array.isArray(C[k])) && C.things && C.rows && C.art, name);
    check(S, 'run.slalom.say has every tip', C && C.say && [...SAY, ...extra].every((k) => C.say[k]), () => name + ' lacks ' + [...SAY, ...extra].filter((k) => !(C.say || {})[k]).join(', '));
    check(S, 'run.slalom.say.low names each low thing', C && C.say && C.things.low.every((k) => typeof C.say.low[k] === 'string'), name);
    check(S, 'run.slalom.say.won is [with two, alone]', C && C.say && Array.isArray(C.say.won) && C.say.won.length === 2, name);
  }
  check(S, 'Klínovec: 3 snowballs a ride; Na vlně: the boomerang (pickup)', skiT.run.slalom.balls === 3 && !skiT.pickup && seaT.pickup === 'boomerang' && !seaT.run.slalom.balls, '');
}

// ---- 2. the course, seeds 1-500 x both scenes ----
const RANGES = { 'babi-klinovec': { gates: [28, 31], things: [8, 16], jump: [2, 5], duck: [2, 6] }, 'australia-sea': { gates: [25, 28], things: [8, 15], jump: [2, 5], duck: [2, 6] } };
const HW = { spruce: 9, rock: 8, snowman: 7, reef: 10, fin: 6 };
const seen = {};
for (const id of ['babi-klinovec', 'australia-sea']) {
  const sc = sceneOf(TRYW, id), R = sc.run, P = R.slalom, T = R.seconds, [E0, E1] = P.edge, RG = RANGES[id], S = 'course ' + (id === 'babi-klinovec' ? 'Klínovec' : 'Na vlně');
  const st = seen[id] = { gates: [], things: [], jump: [], duck: [], inside: [], pickTarget: 0 };
  const LOW = P.things.low, TALL = P.things.tall;
  for (let seed = 1; seed <= 500; seed++) {
    const c = Room.course.slalom(seed, sc), rows = c.rows, tag = `seed ${seed}`;
    const G = rows.filter(isGate), n = G.length, count = (k) => rows.filter((o) => o.k === k).length;
    // which gap a row lies in: k, from gate G[k] to G[k + 1]
    const gapOf = (o) => { let k = -1; for (let j = 0; j < n; j++) if (G[j].at < o.at) k = j; return k; };
    const line = (k, t, da, db) => { const a = G[k], b = G[k + 1], xa = da === undefined ? a.x : da, xb = db === undefined ? b.x : db; return xa + (xb - xa) * (t - a.at) / (b.at - a.at); };
    const lines = (k, t) => { const out = []; for (const xa of [G[k].x, ...(G[k].k === 'pair' ? G[k].xs : [])]) for (const xb of [G[k + 1].x, ...(G[k + 1].k === 'pair' ? G[k + 1].xs : [])]) out.push(line(k, t, xa, xb)); return out; };
    const body = rows.filter((o) => !isGate(o) && o.k !== 'half'), things = rows.filter((o) => o.k === 'thing'), rowsOf = rows.filter((o) => o.k === 'jump' || o.k === 'duck');
    st.gates.push(n); st.things.push(things.length); st.jump.push(count('jump')); st.duck.push(count('duck')); st.inside.push(things.filter((o) => o.inside).length);
    // counts
    check(S, `gates (pairs too) ${RG.gates[0]}-${RG.gates[1]}`, n >= RG.gates[0] && n <= RG.gates[1], `${tag}: ${n}`);
    check(S, `things ${RG.things[0]}-${RG.things[1]}`, things.length >= RG.things[0] && things.length <= RG.things[1], `${tag}: ${things.length}`);
    check(S, `rows to jump ${RG.jump[0]}-${RG.jump[1]}`, count('jump') >= RG.jump[0] && count('jump') <= RG.jump[1], `${tag}: ${count('jump')}`);
    check(S, `rows of birds ${RG.duck[0]}-${RG.duck[1]}`, count('duck') >= RG.duck[0] && count('duck') <= RG.duck[1], `${tag}: ${count('duck')}`);
    check(S, 'exactly 3 pair gates and 3 gold gates', count('pair') === 3 && count('gold') === 3, `${tag}: ${count('pair')} pairs, ${count('gold')} gold`);
    check(S, 'exactly 1 heart', count('heart') === 1, `${tag}: ${count('heart')}`);
    check(S, sc.pickup ? 'exactly 1 boomerang' : 'no pick-up on the snow', count('pick') === (sc.pickup ? 1 : 0), `${tag}: ${count('pick')}`);
    check(S, 'the halfway banner once, at T/2', count('half') === 1 && near(rows.find((o) => o.k === 'half').at, T / 2), tag);
    { // its flags (`show`): at T/2, or up to 3 s later, clear of rows to jump or duck (0.6 s), gates (0.38 s), things and pick-ups
      const hf = rows.find((o) => o.k === 'half'), sh = hf.show, ROOM = { jump: 0.6, duck: 0.6, gate: 0.38, pair: 0.38, gold: 0.38, thing: 0.2, heart: 0.25, pick: 0.25 };
      const clear = rows.every((o) => o === hf || Math.abs(o.at - sh) >= ROOM[o.k] - 1e-9);
      check(S, 'the halfway flags drawn at T/2 or up to 3 s after, clear of rows (0.6 s), gates (0.38 s), things', sh >= T / 2 - 1e-9 && sh <= T / 2 + 3 && clear, `${tag}: show ${sh}`);
    }
    check(S, 'rows sorted by at and numbered by i', rows.every((o, i) => o.i === i && (i === 0 || rows[i - 1].at <= o.at)), tag);
    check(S, 'c is a or b on every gate, alternating as laid out', G.every((g) => g.c === 'a' || g.c === 'b'), tag);
    check(S, 'gate widths shrink from start to end', G.every((g) => near(g.w, Math.round(P.gate[0] + (P.gate[1] - P.gate[0]) * Math.min(1, g.at / T)), 0)), tag);
    // the shape: four to learn on, the finale
    check(S, 'learning gates at 3.0, 4.8, 6.6, 8.4 s, 12/16/20/24 px out, starting right', [[3.0, 108], [4.8, 80], [6.6, 116], [8.4, 72]].every(([at, x], k) => near(G[k].at, at) && G[k].x === x && G[k].learn), tag);
    const F = G.slice(-6);
    check(S, 'finale: 6 gates 1.2 s apart, ending at T - 1.5', F.every((g, k) => g.fin && near(g.at, T - 1.5 - (5 - k) * 1.2, 1e-3) && Math.abs(g.x - 96) === 34) && G.filter((g) => g.fin).length === 6, tag);
    // gaps, piste, reach
    let small = null, outOf = null, far = null;
    for (let k = 1; k < n; k++) { const a = G[k - 1], b = G[k], gap = b.at - a.at; if (gap < 1.2 - 1e-9) small = `${a.at}->${b.at}`;
      for (const xa of doorsOf(a)) for (const xb of doorsOf(b)) { const need = Math.max(0, Math.abs(xb - xa) - (a.w + b.w) / 2 + 12); if (need > 80 * (gap - 0.4) + 1e-9) far = `${a.at}(${xa})->${b.at}(${xb}) needs ${need}, can ${(80 * (gap - 0.4)).toFixed(1)}`; } }
    for (const g of G) for (const x of doorsOf(g)) if (x < E0 + g.w / 2 + 10 - 1e-9 || x > E1 - g.w / 2 - 10 + 1e-9) outOf = `${g.at}: x ${x} w ${g.w}`;
    check(S, 'every gap between gates at least 1.2 s', !small, `${tag}: ${small}`);
    check(S, 'every gate (each door of a pair) inside the piste', !outOf, `${tag}: ${outOf}`);
    check(S, 'every gate within a six-year-old\'s reach of the one before (each door)', !far, `${tag}: ${far}`);
    const pk = G.map((g, k) => (g.k === 'pair' ? k : -1)).filter((k) => k >= 0);
    check(S, 'pair gates: in the main part, never side by side, doors at 66 and 126', pk.every((k) => !G[k].learn && !G[k].fin && G[k].x === 96 && J(G[k].xs) === J([66, 126])) && pk.every((k, j) => j === 0 || k - pk[j - 1] > 1), `${tag}: ${pk}`);
    // what lies between the gates
    const perGap = {}; let early = null;
    for (const o of body) { const k = gapOf(o); (perGap[k] = perGap[k] || []).push(o); if (k < 3) early = `${o.k} at ${o.at}`; }
    check(S, 'nothing before the fourth gate', !early, `${tag}: ${early}`);
    check(S, 'one thing at most between two gates', Object.values(perGap).every((l) => l.length <= 1), () => `${tag}: ` + J(Object.values(perGap).filter((l) => l.length > 1).map((l) => l.map((o) => o.k + '@' + o.at))));
    const finK = G.findIndex((g) => g.fin), finale = Object.entries(perGap).filter(([k]) => +k >= finK).map(([k, l]) => [+k - finK + 1, l[0]]);
    check(S, 'finale: a row to jump in its gap 2, birds in its gap 4, nothing else', J(finale.map(([g, o]) => [g, o.k])) === J([[2, 'jump'], [4, 'duck']]), `${tag}: ${J(finale.map(([g, o]) => [g, o.k]))}`);
    for (const o of things) {
      const k = gapOf(o), a = G[k], b = G[k + 1], gap = b.at - a.at;
      check(S, 'a thing\'s kind, half width and tallness', (TALL.includes(o.kind) || LOW.includes(o.kind)) && o.hw === HW[o.kind] && o.tall === TALL.includes(o.kind), `${tag}: ${J(o)}`);
      check(S, 'a thing stays on the piste', o.x >= E0 + o.hw + 2 && o.x <= E1 - o.hw - 2, `${tag}: ${J(o)}`);
      check(S, 'a fin slides 8-18 px every 2.6 s; nothing else moves', o.kind === 'fin' ? !!o.move && o.move.a >= 8 && o.move.a <= 18 && o.move.p === 2.6 : !o.move, `${tag}: ${J(o)}`);
      if (o.inside) {
        check(S, 'a thing on the line: low, in the middle of a gap of at least 1.5 s', !o.tall && gap >= 1.5 - 1e-9 && near(o.at, (a.at + b.at) / 2, 2e-3) && Math.abs(o.x - line(k, o.at)) <= 1, `${tag}: ${J(o)} in ${a.at}-${b.at}`);
      } else {
        const out = Math.sign(a.x - 96) || 1;
        check(S, 'a thing outside: 0.4 s after a gate (never a pair), beyond its outer pole, clear of the gate', a.k !== 'pair' && near(o.at, a.at + 0.4, 2e-3) && Math.sign(o.x - a.x) === out && Math.abs(o.x - a.x) >= a.w / 2 + o.hw + 4,
          `${tag}: ${J(o)} after gate ${J({ at: a.at, x: a.x, w: a.w, k: a.k })}`);
        check(S, 'a thing outside is off the line (hw + 10), so a rider on the line never meets it', lines(k, o.at).every((x) => Math.abs(o.x - x) >= o.hw + 10), `${tag}: ${J(o)}`);
        check(S, 'a thing outside is at least 0.8 s before the next gate', b.at - o.at >= 0.8 - 1e-9, `${tag}: ${J(o)} next gate ${b.at}`);
      }
      if (o.tall) check(S, 'no tall thing within hw + 10 of the line between two gates (each door of a pair)', lines(k, o.at).every((x) => Math.abs(o.x - x) >= o.hw + 10), `${tag}: ${J(o)}`);
    }
    for (const o of rowsOf) {
      const k = gapOf(o), a = G[k], b = G[k + 1], gap = b.at - a.at, fin = !!a.fin;
      check(S, 'a row: its kind, in the middle of its gap', o.kind === P.rows[o.k] && near(o.at, (a.at + b.at) / 2, 2e-3) && (o.k === 'jump' || (o.kind === 'crow' ? o.n >= 4 && o.n <= 5 : o.n === 4)), `${tag}: ${J(o)}`);
      check(S, 'a row at least 0.67 s from each gate (in the finale 0.6 s)', fin ? near(gap, 1.2, 1e-3) : gap >= 1.35 - 1e-9, `${tag}: ${J(o)} in ${a.at}-${b.at}`);
      const nb = [perGap[k - 1], perGap[k + 1]].map((l) => l && l[0]).filter(Boolean);
      check(S, 'never rows in two neighbouring gaps', nb.every((p) => p.k !== 'jump' && p.k !== 'duck'), `${tag}: ${o.k}@${o.at}`);
    }
    // never two things to do within 0.8 s: rows and things (and the specials, each in a gap of its own) never come
    // closer to each other; next to a gate, each has its own rule (checked above)
    let close = null;
    for (let j = 1; j < body.length; j++) if (body[j].at - body[j - 1].at < 0.8 - 1e-9) close = `${body[j - 1].k}@${body[j - 1].at} ${body[j].k}@${body[j].at}`;
    check(S, 'never two things to do within 0.8 s (rows, things, specials)', !close, `${tag}: ${close}`);
    // the specials
    for (const o of body.filter((q) => q.k === 'heart' || q.k === 'pick' || q.k === 'gold')) {
      const k = gapOf(o), a = G[k], b = G[k + 1], want = o.k === 'heart' ? R.heart * T : o.k === 'pick' ? 0.3 * T : null, mid = (a.at + b.at) / 2;
      check(S, 'specials: in the middle of a gap of the main part', near(o.at, mid, 2e-3) && !a.fin && k >= 3, `${tag}: ${J(o)}`);
      if (o.k === 'gold') {
        const out = Math.sign(a.x - 96) || 1, x = Math.max(E0 + 18, Math.min(E1 - 18, Math.round(line(k, mid) + out * 34)));
        check(S, 'gold: 28 wide, 34 px out on the side of the gate before, never next to a pair gate', o.w === 28 && Math.abs(o.x - x) <= 1 && a.k !== 'pair' && b.k !== 'pair', `${tag}: ${J(o)}`);
      } else check(S, 'the heart and the boomerang lie on the line, near their time', Math.abs(o.x - line(k, o.at)) <= 1 && b.at > want && o.at - want < 4, `${tag}: ${J(o)} want ${want}`);
    }
    const golds = body.filter((o) => o.k === 'gold');
    check(S, 'gold gates in order, each at or after its time', golds.length === 3 && golds.every((o, j) => G[gapOf(o) + 1].at > P.gold[j] * T && o.at - P.gold[j] * T < 5), () => `${tag}: ${golds.map((o) => o.at)}`);
    // the first of each kind, alone, in order: a tall thing outside the fourth gate; birds after 12 s; a row to jump
    // after 15 s; a low thing on the line after 18 s (no low thing at all before it)
    const t0 = things[0], d0 = rows.find((o) => o.k === 'duck'), j0 = rows.find((o) => o.k === 'jump'), l0 = things.find((o) => !o.tall);
    check(S, 'first: a tall thing just outside the fourth gate', !!t0 && t0.tall && !t0.inside && gapOf(t0) === 3, `${tag}: ${J(t0)}`);
    check(S, 'first birds after 12 s, first row to jump after 15 s and after them', !!d0 && !!j0 && d0.at > 12 && j0.at > 15 && j0.at > d0.at, `${tag}: ${d0 && d0.at} ${j0 && j0.at}`);
    check(S, 'first low thing: on the line, after 18 s and after the first row to jump', !!l0 && l0.inside && l0.at > 18 && l0.at > j0.at, `${tag}: ${J(l0)}`);
    for (const f of [d0, j0]) if (f) {
      const k = gapOf(f), before = (perGap[k - 1] || [])[0], after = (perGap[k + 1] || [])[0];
      check(S, 'the first birds and the first row to jump come alone (no row before, nothing to do after)',
        !(before && (before.k === 'jump' || before.k === 'duck')) && !(after && (after.k === 'jump' || after.k === 'duck' || after.inside)), `${tag}: ${f.k}@${f.at} before ${before && before.k} after ${after && (after.k + (after.inside ? ' inside' : ''))}`);
    }
    if (sc.pickup) {
      const pick = rows.find((o) => o.k === 'pick'), after = rows.filter((o) => o.at > pick.at);
      const fins = after.filter((o) => o.kind === 'fin'), target = after.find((o) => o.kind === 'fin' || o.kind === 'parrot');
      st.pickTarget = Math.max(st.pickTarget, target ? target.at - pick.at : 99);
      check(S, 'after the boomerang: at least two fins, and something to hit within 4 s', fins.length >= 2 && !!target && target.at - pick.at <= 4, `${tag}: pick ${pick.at}, fins ${fins.map((o) => o.at)}`);
    }
    // the same seed, the same course; the normal build's Klínovec gives the same course as /v3/'s
    check(S, 'the same seed gives the same rows', J(Room.course.slalom(seed, sc)) === J(c) && (id !== 'babi-klinovec' || J(Room.course.slalom(seed, sceneOf(W, id))) === J(c)), tag);
    if (seed > 1) check(S, 'another seed gives another course', J(Room.course.slalom(seed - 1, sc).rows) !== J(rows), tag);
  }
}

// ---- 3. the room, message by message ----
const XMAS = Date.parse('2026-12-25T07:00:30Z');
const OSTROV = { round: 0, places: { jachymov: { scene: 3, done: true } }, used: ['skipas'] };   // Jáchymov played, its ski pass used on Klínovec's lock
function play(world, placeId, index, { two = true, open = false, save = null, seed } = {}) {
  const clock = { t: XMAS }, r = Room.create({ world, solo: !two, now: () => clock.t, emit: () => {}, open });
  r.join('ken', save); if (two) r.join('kel', save);
  const p = world.places.find((q) => q.id === placeId), sc = p.scenes[index];
  r.act('ken', { type: 'zoom', to: p.region }); r.act('ken', { type: 'play', place: placeId, index });
  for (let k = 0; k < 40 && r.state.scene && r.state.scene.phase === 'talk'; k++) { const line = r.state.scene.line; r.act('ken', { type: 'next', line }); if (two) r.act('kel', { type: 'next', line }); }
  const h = { r, clock, sc, two, get sn() { return r.state.scene; } };
  if (seed && h.sn) h.sn.seed = seed;                                            // a course with what a check needs (the room makes it from the seed)
  h.rows = () => Room.course.slalom(h.sn.seed, sc).rows;
  h.T = sc.run.seconds;
  h.to = (sec) => { clock.t = h.sn.startAt + (sec - (h.sn.from || 0)) * 1000; };   // to this moment of the course
  h.ev = (who, m) => r.act(who, { type: 'ev', ...m });
  h.act = (who, m) => r.act(who, m);
  h.tick = (ms) => { clock.t += ms || 0; r.tick(); };
  h.gates = () => h.rows().filter(isGate);
  h.hurtable = () => h.rows().filter((o) => o.k === 'thing' || o.k === 'jump' || o.k === 'duck');
  // three hurts in a row for `who`, from course time `from` on: out of hearts
  h.out = (who, from) => { const got = h.hurtable().filter((o) => o.at >= (from || 0) && !h.sn.ko.includes(o.i) && !h.sn.hit[who].includes(o.i)).slice(0, 3); for (const o of got) { h.to(o.at); h.ev(who, { e: 'hurt', i: o.i }); } return got; };
  return h;
}
const ski = (opt) => play(W, 'babi', 0, { save: OSTROV, ...opt });                 // the normal build, as the server runs it
const sea = (opt) => play(TRYW, 'australia', 1, { open: true, ...opt });           // /v3/ (every level open), where the surf is a slalom
const seedWith = (sc, ok) => { for (let s = 1; s < 5000; s++) if (ok(Room.course.slalom(s, sc).rows)) return s; throw new Error('no seed'); };
const SKI = sceneOf(W, 'babi-klinovec'), SEA = sceneOf(TRYW, 'australia-sea');
const S3 = 'room';
{
  // the scene starts: on Christmas Day, Klínovec opens from its lock with the ski pass; the slalom's state, no course in it
  const h = ski(), sn = h.sn;
  check(S3, 'Klínovec plays on the normal build on Christmas Day (Jáchymov done, ski pass used)', !!sn && sn.phase === 'play', () => J(h.r.state.where));
  check(S3, 'begin(): the slalom\'s state', sn && J([sn.gok, sn.gmiss, sn.hit, sn.pairs, sn.balls, sn.from, sn.half, sn.finAt, sn.hp]) === J([{ ken: [], kel: [] }, { ken: [], kel: [] }, { ken: [], kel: [] }, [], { ken: 0, kel: 0 }, 0, false, 0, { ken: 3, kel: 3 }]), () => J(sn));
  check(S3, 'begin(): the countdown is 2.6 s', sn && sn.startAt === XMAS + 2600, () => sn.startAt - XMAS);
  check(S3, 'the course is never in the state sent round', !J(h.r.state).includes('"rows"') && !J(h.r.state).includes('"xs"'), '');
  const before = Room.create({ world: W, solo: true, now: () => XMAS - 86400e3, emit: () => {} }); before.join('ken', OSTROV); before.act('ken', { type: 'zoom', to: 'ostrov' }); before.act('ken', { type: 'play', place: 'babi', index: 0 });
  check(S3, 'the day before Christmas Klínovec does not open (the Christmas clock matters)', !before.state.scene, () => J(before.state.where));
}
{
  // gates: counted once, whatever is sent again
  const h = ski(), g = h.gates(), sn = h.sn;
  h.to(g[0].at);
  for (let k = 0; k < 3; k++) h.ev('ken', { e: 'gate', i: g[0].i, ok: true });
  h.ev('ken', { e: 'gate', i: g[0].i, ok: false });
  h.ev('kel', { e: 'gate', i: g[0].i, ok: false }); h.ev('kel', { e: 'gate', i: g[0].i, ok: true });
  check(S3, 'a gate is counted once (sent again, or sent again with the other answer)', J(sn.gok) === J({ ken: [g[0].i], kel: [] }) && J(sn.gmiss) === J({ ken: [], kel: [g[0].i] }), () => J([sn.gok, sn.gmiss]));
  h.to(h.T);
  h.ev('ken', { e: 'finish', g: [g[0].i, g[1].i], m: [g[0].i, g[2].i] });
  check(S3, '`finish` brings the gates it carries, each once', J(sn.gok.ken) === J([g[0].i, g[1].i]) && J(sn.gmiss.ken) === J([g[2].i]), () => J([sn.gok.ken, sn.gmiss.ken]));
  h.ev('ken', { e: 'finish', g: [g[0].i, g[1].i, g[1].i], m: [g[2].i] });
  check(S3, '`finish` sent again changes nothing', J(sn.gok.ken) === J([g[0].i, g[1].i]) && J(sn.gmiss.ken) === J([g[2].i]), () => J([sn.gok.ken, sn.gmiss.ken]));
}
{
  // a gate for a row that is no gate, for a gate not yet due, and nonsense
  const h = ski(), rows = h.rows(), sn = h.sn, t = rows.find((o) => o.k === 'thing'), g = h.gates()[6];
  h.to(t.at); h.ev('ken', { e: 'gate', i: t.i, ok: true });
  check(S3, '`gate` for a row that is not a gate: ignored', sn.gok.ken.length === 0 && sn.gmiss.ken.length === 0, () => J(sn.gok));
  h.to(g.at - 2); h.ev('ken', { e: 'gate', i: g.i, ok: true });
  check(S3, '`gate` for a gate not yet due (2 s ahead): ignored', sn.gok.ken.length === 0, () => J(sn.gok));
  h.to(g.at - 1.4); h.ev('ken', { e: 'gate', i: g.i, ok: true });
  check(S3, '`gate` 1.4 s ahead (lag): counted', J(sn.gok.ken) === J([g.i]), () => J(sn.gok));
  h.to(h.T);
  for (const i of [-1, rows.length, 9999, String(g.i + 1), g.i + 0.5, null, undefined]) h.ev('ken', { e: 'gate', i, ok: true });
  h.ev('ken', { e: 'gate', ok: true });
  check(S3, '`gate` with no i, or a nonsense one: ignored', J(sn.gok.ken) === J([g.i]), () => J(sn.gok));
}
{
  // hurts: each row once for each of them; a row knocked out hurts nobody
  const h = ski(), sn = h.sn, t = h.hurtable()[0], g = h.gates()[0], late = h.hurtable().find((o) => o.at > t.at + 3);
  h.to(t.at);
  h.ev('ken', { e: 'hurt', i: t.i }); h.ev('ken', { e: 'hurt', i: t.i });
  h.ev('kel', { e: 'hurt', i: t.i });
  check(S3, '`hurt`: each row once for each', J(sn.hit) === J({ ken: [t.i], kel: [t.i] }) && sn.hp.ken === 2 && sn.hp.kel === 2 && sn.hurts === 2, () => J([sn.hit, sn.hp, sn.hurts]));
  h.ev('ken', { e: 'hurt', i: g.i });
  check(S3, '`hurt` for a gate: ignored', sn.hp.ken === 2 && sn.hurts === 2, () => J(sn.hp));
  h.ev('ken', { e: 'hurt', i: late.i });
  check(S3, '`hurt` for a row not yet due: ignored', sn.hp.ken === 2 && sn.hurts === 2, () => J(sn.hp));
  const s = sea(), pick = s.rows().find((o) => o.k === 'pick'), fin = s.rows().find((o) => o.kind === 'fin' && o.at > pick.at);
  s.to(pick.at); s.ev('kel', { e: 'pick' }); s.to(fin.at - 0.6); s.ev('kel', { e: 'ko', i: fin.i }); s.to(fin.at); s.ev('ken', { e: 'hurt', i: fin.i });
  check(S3, '`hurt` for a fin the boomerang knocked out: ignored', s.sn.ko.includes(fin.i) && s.sn.hp.ken === 3 && s.sn.hit.ken.length === 0, () => J([s.sn.ko, s.sn.hp]));
}
{
  // hearts and the lost run: lost only when nobody is left; `half` from the room's clock
  const a = ski({ two: false }); a.out('ken', 0);
  check(S3, 'alone: three hurts before halfway: lost, not past halfway', a.sn.phase === 'lost' && a.sn.out.ken && a.sn.half === false, () => J([a.sn.phase, a.sn.half, a.sn.hp]));
  const b = ski({ two: false }); b.out('ken', b.T / 2 + 0.5);
  check(S3, 'alone: three hurts past halfway: lost, past halfway', b.sn.phase === 'lost' && b.sn.half === true, () => J([b.sn.phase, b.sn.half]));
  const c = ski(); c.out('ken', 0);
  check(S3, 'with two: one out of hearts is not lost', c.sn.phase === 'play' && c.sn.out.ken && c.sn.hp.ken === 0 && c.sn.outs === 1, () => J([c.sn.phase, c.sn.out]));
  c.out('kel', c.T / 2 + 0.5);
  check(S3, 'with two: both out: lost (past halfway)', c.sn.phase === 'lost' && c.sn.half === true, () => J([c.sn.phase, c.sn.half, c.sn.out]));
  const d = ski(), heart = d.rows().find((o) => o.k === 'heart'), t = d.hurtable()[0];
  d.to(t.at); d.ev('ken', { e: 'hurt', i: t.i }); d.to(heart.at);
  d.ev('ken', { e: 'heal' }); d.ev('ken', { e: 'heal' }); d.ev('kel', { e: 'heal' });
  check(S3, 'the heart: each may take it once, never above 3', d.sn.hp.ken === 3 && d.sn.hp.kel === 3 && d.sn.healed.ken && d.sn.healed.kel, () => J([d.sn.hp, d.sn.healed]));
}
{
  // the ride: out of hearts, back after the carrier reaches three more gates (a miss counts too), each counted once
  const h = ski(), sn = h.sn, hurt = h.out('kel', 0), outAt = hurt[2].i, G = h.gates();
  check(S3, 'the ride: out, outAt, no snowballs yet', sn.out.kel === true && sn.outAt.kel === outAt && sn.ride.kel === 0 && sn.balls.kel === 0, () => J([sn.out, sn.outAt, sn.ride]));
  const old = [...G].reverse().find((g) => g.i < outAt), next = G.filter((g) => g.i > outAt);
  h.to(Math.max(old.at, h.T * 0)); h.ev('ken', { e: 'gate', i: old.i, ok: true });
  check(S3, 'the ride: a gate from before she went out brings no credit', sn.ride.kel === 0 && sn.gok.ken.includes(old.i), () => J(sn.ride));
  h.to(next[0].at); h.ev('kel', { e: 'gate', i: next[0].i, ok: true });
  check(S3, 'the ride: the rider\'s own gates do not count', sn.gok.kel.length === 0 && sn.gmiss.kel.length === 0, () => J([sn.gok.kel, sn.gmiss.kel]));
  h.ev('ken', { e: 'gate', i: next[0].i, ok: true });
  check(S3, 'the ride: a carrier\'s gate after outAt: credit', sn.ride.kel === 1, () => J(sn.ride));
  h.to(next[2].at); h.ev('ken', { e: 'gate', i: next[2].i, ok: false });
  check(S3, 'the ride: a missed gate counts as well', sn.ride.kel === 2, () => J(sn.ride));
  h.ev('ken', { e: 'gate', i: next[2].i, ok: false });
  check(S3, 'the ride: the same gate again: no credit', sn.ride.kel === 2, () => J(sn.ride));
  h.ev('ken', { e: 'gate', i: next[1].i, ok: true });
  check(S3, 'the ride: an earlier gate reported late (`passed`): counted for him, no credit', sn.ride.kel === 2 && sn.gok.ken.includes(next[1].i), () => J([sn.ride, sn.passed]));
  h.to(next[3].at); h.ev('ken', { e: 'gate', i: next[3].i, ok: true });
  check(S3, 'the ride: back after 3, with 2 hearts', sn.out.kel === false && sn.hp.kel === 2 && sn.ride.kel === 3, () => J([sn.out, sn.hp, sn.ride]));
  h.to(next[4].at); h.ev('kel', { e: 'gate', i: next[4].i, ok: true });
  check(S3, 'the ride: back on her skis, her gates count again', sn.gok.kel.includes(next[4].i), () => J(sn.gok.kel));
}
{
  // pair gates: both through gives each a heart (never above 3), in either order, once; one through and one missed: nothing
  const h = ski(), sn = h.sn, P = h.rows().filter((o) => o.k === 'pair'), t = h.hurtable().filter((o) => o.at < P[0].at - 1)[0];
  h.to(t.at); h.ev('ken', { e: 'hurt', i: t.i }); h.ev('kel', { e: 'hurt', i: t.i });
  h.to(P[0].at); h.ev('kel', { e: 'gate', i: P[0].i, ok: true });
  check(S3, 'pair: one through so far: nothing yet', sn.pairs.length === 0 && sn.hp.kel === 2, () => J([sn.pairs, sn.hp]));
  h.ev('ken', { e: 'gate', i: P[0].i, ok: true });
  check(S3, 'pair: both through (Kellyn first): +1 heart each', J(sn.pairs) === J([P[0].i]) && sn.hp.ken === 3 && sn.hp.kel === 3, () => J([sn.pairs, sn.hp]));
  h.ev('ken', { e: 'gate', i: P[0].i, ok: true }); h.ev('kel', { e: 'gate', i: P[0].i, ok: true }); h.ev('ken', { e: 'finish', g: [P[0].i] });
  check(S3, 'pair: sent again: counted once', sn.pairs.length === 1, () => J(sn.pairs));
  h.to(P[1].at); h.ev('ken', { e: 'gate', i: P[1].i, ok: true }); h.ev('kel', { e: 'gate', i: P[1].i, ok: true });
  check(S3, 'pair: both through (Kendrick first), hearts full: stays 3', J(sn.pairs) === J([P[0].i, P[1].i]) && sn.hp.ken === 3 && sn.hp.kel === 3, () => J([sn.pairs, sn.hp]));
  const t2 = h.hurtable().find((o) => o.at > P[1].at + 0.5 && o.at < P[2].at - 0.5); h.to(t2.at); h.ev('ken', { e: 'hurt', i: t2.i });
  h.to(P[2].at); h.ev('ken', { e: 'gate', i: P[2].i, ok: true }); h.ev('kel', { e: 'gate', i: P[2].i, ok: false });
  check(S3, 'pair: one through, one missed: no heart', sn.pairs.length === 2 && sn.hp.ken === 2, () => J([sn.pairs, sn.hp]));
  const a = ski({ two: false }), Pa = a.rows().find((o) => o.k === 'pair'), ta = a.hurtable()[0];
  a.to(ta.at); a.ev('ken', { e: 'hurt', i: ta.i }); a.to(Pa.at); a.ev('ken', { e: 'gate', i: Pa.i, ok: true });
  check(S3, 'pair alone: just a gate (no heart)', a.sn.gok.ken.includes(Pa.i) && a.sn.pairs.length === 0 && a.sn.hp.ken === 2, () => J([a.sn.pairs, a.sn.hp]));
}
{
  // ko on the snow: snowballs only while riding along, 3 a ride, only at snowmen and crows
  const knock = (o) => (o.k === 'thing' && o.kind === 'snowman') || o.k === 'duck';
  const seed = seedWith(SKI, (rows) => rows.filter((o) => knock(o) && o.at > 16).length >= 5 && rows.some((o) => o.kind === 'rock' && o.at > 16) && rows.some((o) => o.kind === 'spruce' && o.at > 16));
  const h = ski({ seed }), sn = h.sn, rows = h.rows();
  const K = rows.filter((o) => knock(o) && o.at > 16), rock = rows.find((o) => o.kind === 'rock' && o.at > 16), spruce = rows.find((o) => o.kind === 'spruce' && o.at > 16), log = rows.find((o) => o.k === 'jump');
  h.to(10); h.ev('kel', { e: 'ko', i: K[0].i });
  check(S3, 'ko (snow): not while on her own skis', sn.ko.length === 0, () => J(sn.ko));
  const hurt = h.out('kel', 0); h.to(Math.max(16, hurt[2].at));
  for (const o of [rock, spruce, log]) h.ev('kel', { e: 'ko', i: o.i });
  check(S3, 'ko (snow): never a rock, a spruce or a trunk', sn.ko.length === 0, () => J(sn.ko));
  for (const o of K.slice(0, 4)) h.ev('kel', { e: 'ko', i: o.i });
  check(S3, 'ko (snow): riding along, 3 snowballs: a snowman or crows each', J(sn.ko) === J(K.slice(0, 3).map((o) => o.i)) && sn.balls.kel === 3, () => J([sn.ko, sn.balls]));
  h.ev('ken', { e: 'ko', i: K[3].i });
  check(S3, 'ko (snow): the carrier throws none', sn.ko.length === 3, () => J(sn.ko));
  check(S3, 'ko (snow): a row knocked out then hurts nobody', (h.ev('ken', { e: 'hurt', i: K[0].i }), sn.hit.ken.length === 0), () => J(sn.hit));
}
{
  // ko at sea: the boomerang, only once caught, only at fins and parrots; no count of throws in the room
  const seed = seedWith(SEA, (rows) => { const p = rows.find((o) => o.k === 'pick'); return rows.filter((o) => o.at > p.at && (o.kind === 'fin' || o.kind === 'parrot')).length >= 5 && rows.some((o) => o.kind === 'reef' && o.at > p.at); });
  const h = sea({ seed }), sn = h.sn, rows = h.rows(), pick = rows.find((o) => o.k === 'pick');
  const K = rows.filter((o) => o.at > pick.at && (o.kind === 'fin' || o.kind === 'parrot')), reef = rows.find((o) => o.kind === 'reef' && o.at > pick.at), wave = rows.find((o) => o.k === 'jump');
  h.to(pick.at - 0.5); h.ev('ken', { e: 'ko', i: K[0].i });
  check(S3, 'ko (sea): not before the boomerang is caught', sn.ko.length === 0, () => J(sn.ko));
  h.to(pick.at); h.ev('kel', { e: 'pick' });
  for (const o of [reef, wave]) h.ev('ken', { e: 'ko', i: o.i });
  check(S3, 'ko (sea): never a reef or a wave', sn.picked && sn.ko.length === 0, () => J(sn.ko));
  for (const o of K) h.ev(o.i % 2 ? 'ken' : 'kel', { e: 'ko', i: o.i });
  check(S3, 'ko (sea): fins and parrots, by either, once each', J(sn.ko) === J(K.map((o) => o.i)) && sn.balls.ken === 0 && sn.balls.kel === 0, () => J(sn.ko));
}
{
  // the finish: won when everyone riding on their own is there, or 1.5 s after the first; a pause moves that on
  const a = ski(); a.to(a.T); a.ev('ken', { e: 'finish', g: [], m: [] });
  check(S3, 'finish: one there, the other not yet: still riding', a.sn.phase === 'play' && a.sn.fin.ken && a.sn.finAt === a.clock.t, () => J([a.sn.phase, a.sn.fin]));
  a.ev('kel', { e: 'finish', g: [], m: [] });
  check(S3, 'finish: both there: won', a.sn.phase === 'won', () => a.sn.phase);
  const b = ski(); b.to(b.T); b.ev('kel', { e: 'finish' }); b.tick(1400);
  check(S3, 'finish: 1.4 s after the first: still waiting', b.sn.phase === 'play', () => b.sn.phase);
  b.tick(200);
  check(S3, 'finish: 1.6 s after the first: won (clockTick)', b.sn.phase === 'won', () => b.sn.phase);
  const c = ski(); c.to(c.T); c.ev('ken', { e: 'finish' }); const F = c.sn.finAt;
  c.tick(500); c.act('kel', { type: 'pause' }); c.tick(5000); c.act('kel', { type: 'resume' });
  check(S3, 'finish: a pause moves finAt on', c.sn.finAt === F + 5000, () => c.sn.finAt - F);
  c.tick(1000);
  check(S3, 'finish: after the pause the wait goes on where it was', c.sn.phase === 'play', () => c.sn.phase);
  c.tick(600);
  check(S3, 'finish: and then won', c.sn.phase === 'won', () => c.sn.phase);
  const d = ski(); d.to(d.T - 5); d.ev('ken', { e: 'finish' }); d.ev('kel', { e: 'finish' });
  check(S3, 'finish: sent 5 s before the end: ignored', d.sn.phase === 'play' && !d.sn.fin.ken && !d.sn.finAt, () => J([d.sn.phase, d.sn.fin]));
  const e = ski(); e.out('kel', 0); e.to(e.T); e.ev('kel', { e: 'finish' });
  check(S3, 'finish: the one riding along is not "there"', !e.sn.fin.kel && e.sn.phase === 'play', () => J(e.sn.fin));
  check(S3, 'finish: but the rider\'s word starts the 1.5 s wait (finAt)', e.sn.finAt === e.clock.t, () => J([e.sn.finAt, e.clock.t]));
  e.ev('ken', { e: 'finish' });
  check(S3, 'finish: the carrier there, the rider along: won', e.sn.phase === 'won', () => e.sn.phase);
  const e2 = ski(); e2.out('kel', 0); e2.to(e2.T); e2.ev('kel', { e: 'finish' }); e2.tick(1600);
  check(S3, 'finish: the carrier\'s phone gone quiet at the end, the rider there: won 1.5 s on', e2.sn.phase === 'won', () => e2.sn.phase);
  const e3 = ski(), G3 = e3.gates(), hit3 = e3.out('kel', 0), after = G3.filter((q) => q.i > hit3[2].i).slice(0, 4), before = G3.filter((q) => q.i < hit3[2].i).slice(0, 2);
  e3.to(e3.T); e3.ev('kel', { e: 'finish', g: [...before.map((q) => q.i), after[0].i, after[1].i], m: [after[2].i] });
  check(S3, 'finish from one riding along: only the gates from before the fall', J(e3.sn.gok.kel) === J(before.map((q) => q.i)) && e3.sn.gmiss.kel.length === 0, () => J([e3.sn.gok.kel, e3.sn.gmiss.kel]));
  const f = ski({ two: false }); f.to(f.T); f.ev('ken', { e: 'finish' });
  check(S3, 'finish alone: won at once', f.sn.phase === 'won', () => f.sn.phase);
  const g = ski(), G = g.gates(); g.to(g.T); g.ev('kel', { e: 'finish', g: [G[0].i, G[1].i, G[2].i], m: [G[3].i, G[4].i] }); g.ev('kel', { e: 'finish', g: [G[0].i, G[1].i, G[2].i], m: [G[3].i, G[4].i] });
  check(S3, 'finish: the gates a phone never got to report are counted from it, once', g.sn.gok.kel.length === 3 && g.sn.gmiss.kel.length === 2, () => J([g.sn.gok.kel, g.sn.gmiss.kel]));
  g.ev('ken', { e: 'finish', g: Array.from({ length: 200 }, (v, k) => k), m: ['x', null, -5] });
  check(S3, 'finish: a long or odd list is cut and checked (gates only, 64 at most)', g.sn.gok.ken.every((i) => isGate(g.rows()[i])) && g.sn.gok.ken.length <= 64, () => g.sn.gok.ken.length);
  const p = ski(), G2 = p.gates(); p.to(G2[2].at); p.act('ken', { type: 'pause' }); p.ev('ken', { e: 'gate', i: G2[2].i, ok: true });
  check(S3, 'paused: nothing counts', p.sn.gok.ken.length === 0, () => J(p.sn.gok));
}
{
  // stars: the share of gates, the hurts, a ride, a start from halfway
  const seed = seedWith(SKI, (rows) => rows.filter(isGate).length === 30);
  const won = (two, ok, miss, extra) => {
    const h = ski({ two, seed }), G = h.gates().map((g) => g.i);
    if (extra) extra(h);
    h.to(h.T); h.ev('ken', { e: 'finish', g: G.slice(0, ok), m: G.slice(ok, ok + miss) }); if (two && !h.sn.out.kel) h.ev('kel', { e: 'finish' });
    return h;
  };
  const star = (h) => (h.sn.phase === 'won' ? h.sn.stars : 'not won: ' + h.sn.phase);
  check(S3, 'stars: 30/30 gates, no hurts: 3', star(won(false, 30, 0)) === 3, () => star(won(false, 30, 0)));
  check(S3, 'stars: 26/30: 2', star(won(false, 26, 4)) === 2, () => star(won(false, 26, 4)));
  check(S3, 'stars: 20/30: 1', star(won(false, 20, 10)) === 1, () => star(won(false, 20, 10)));
  check(S3, 'stars: 27/30 (90%): 3', star(won(false, 27, 3)) === 3, () => star(won(false, 27, 3)));
  check(S3, 'stars: 21/30 (70%): 2', star(won(false, 21, 9)) === 2, () => star(won(false, 21, 9)));
  const hurt1 = (h) => { const t = h.hurtable()[0]; h.to(t.at); h.ev('ken', { e: 'hurt', i: t.i }); };
  check(S3, 'stars: 30/30 and one hurt, alone: 2', star(won(false, 30, 0, hurt1)) === 2, () => star(won(false, 30, 0, hurt1)));
  check(S3, 'stars: 30/30 and one hurt, with two: 2', star(won(true, 30, 0, hurt1)) === 2, () => star(won(true, 30, 0, hurt1)));
  const ride = (h) => { h.out('kel', 0); };
  check(S3, 'stars: any ride: 2 at most', star(won(true, 30, 0, ride)) <= 2 && star(won(true, 30, 0, ride)) >= 1, () => star(won(true, 30, 0, ride)));
  const h = won(false, 30, 0);
  check(S3, 'stars: kept with the save as won', h.r.state.save.stars['babi:0'] === h.sn.stars, () => J(h.r.state.save.stars));
}
{
  // retry: past halfway, the same course from halfway; before it, a new course from the start
  const a = ski({ two: false }); a.out('ken', a.T / 2 + 0.5); const seed = a.sn.seed;
  a.act('ken', { type: 'retry' }); const sn = a.sn;
  check(S3, 'retry after halfway: the same seed, from T/2, 3 hearts, a new countdown', sn.phase === 'play' && sn.seed === seed && sn.from === a.T / 2 && sn.hp.ken === 3 && sn.gok.ken.length === 0 && sn.startAt === a.clock.t + 2600, () => J({ phase: sn.phase, seed: sn.seed === seed, from: sn.from, hp: sn.hp }));
  const G = a.gates().filter((g) => g.at > a.T / 2).map((g) => g.i);
  a.to(a.T); a.ev('ken', { e: 'finish', g: G, m: [] });
  check(S3, 'retry after halfway: won from there: 2 stars at most', sn.phase === 'won' && sn.stars === 2, () => J([sn.phase, sn.stars]));
  const b = ski({ two: false }); b.out('ken', b.T / 2 + 0.5); b.act('ken', { type: 'retry' }); b.out('ken', b.T / 2 + 2); b.act('ken', { type: 'retry' });
  check(S3, 'retry: lost past halfway again: from halfway again', b.sn.phase === 'play' && b.sn.from === b.T / 2, () => J([b.sn.phase, b.sn.from]));
  const c = ski({ two: false }); c.out('ken', 0); const s0 = c.sn.seed; c.act('ken', { type: 'retry' });
  check(S3, 'retry before halfway: a new course, from the start', c.sn.phase === 'play' && c.sn.from === 0 && c.sn.seed !== s0, () => J([c.sn.phase, c.sn.from, c.sn.seed === s0]));
  const d = ski(); d.out('ken', 0); d.out('kel', d.T / 2 + 0.5); const s1 = d.sn.seed; d.act('kel', { type: 'retry' });
  check(S3, 'retry with two, both out past halfway: from halfway', d.sn.phase === 'play' && d.sn.from === d.T / 2 && d.sn.seed === s1 && d.sn.hp.ken === 3 && d.sn.hp.kel === 3, () => J([d.sn.phase, d.sn.from]));
  check(S3, 'retry from halfway: the course clock starts at T/2 - 2.6 s', near((d.clock.t - d.sn.startAt) / 1000 + d.sn.from, d.T / 2 - 2.6), () => (d.clock.t - d.sn.startAt) / 1000 + d.sn.from);
  const g = d.gates().find((q) => q.at > d.T / 2 + 1); d.to(g.at); d.ev('ken', { e: 'gate', i: g.i, ok: true });
  check(S3, 'retry from halfway: its gates count on the course clock', d.sn.gok.ken.includes(g.i), () => J(d.sn.gok));
  check(S3, 'retry from halfway on the snow: nothing to pick up', !d.sn.picked, () => J(d.sn.picked));
  const sw = sea({ two: false }), pk = sw.rows().find((o) => o.k === 'pick'); sw.out('ken', sw.T / 2 + 0.5); sw.act('ken', { type: 'retry' });
  check(S3, 'retry from halfway at sea: the boomerang (before halfway) is theirs from the start', pk.at < sw.T / 2 && sw.sn.from === sw.T / 2 && sw.sn.picked === true, () => J([pk.at, sw.sn.from, sw.sn.picked]));
  const sb = sea({ two: false }); sb.out('ken', 0); sb.act('ken', { type: 'retry' });
  check(S3, 'retry before halfway at sea: the boomerang lies there again', sb.sn.from === 0 && sb.sn.picked === false, () => J([sb.sn.from, sb.sn.picked]));
  // `half` is passing the flags (drawn at `show`, T/2 or a little after): lost between T/2 and them, from the start
  const hs = seedWith(SKI, (rows) => rows.find((o) => o.k === 'half').show > SKI.run.seconds / 2 + 0.5);
  for (const [name, lateBy, want] of [['lost after T/2 but before the flags (drawn later there): from the start', 0.25, false], ['lost just past the flags: from halfway', 1, true]]) {
    const hh = ski({ two: false, seed: hs }), flag = hh.rows().find((o) => o.k === 'half'), at = lateBy < 1 ? hh.T / 2 + (flag.show - hh.T / 2) * 0.5 : flag.show + 0.1;
    const hurt = hh.hurtable(), two = hurt.filter((o) => o.at < hh.T / 2 - 1).slice(-2), third = hurt.find((o) => o.at > two[1].at && o.at <= at + 1.5);
    for (const o of two) { hh.to(o.at); hh.ev('ken', { e: 'hurt', i: o.i }); }
    hh.to(at); hh.ev('ken', { e: 'hurt', i: third.i });
    check(S3, name, hh.sn.phase === 'lost' && hh.sn.half === want, () => J([hh.T / 2, flag.show, at, hh.sn.phase, hh.sn.half]));
  }
}
{
  // the old side view: a scene with `mode: 'side'` still plays by the old rules
  const h = play(W, 'australia', 1, { open: true }), sn = h.sn;
  check(S3, 'side view (Na vlně, normal build): the old state, the old countdown', sn.phase === 'play' && sn.gok === undefined && sn.from === undefined && sn.startAt === XMAS + 1600, () => J(sn));
  h.clock.t = sn.startAt + 2000;
  h.ev('ken', { e: 'gate', i: 0, ok: true }); h.ev('ken', { e: 'hurt', i: 40 }); h.ev('ken', { e: 'hurt', i: 40 });
  check(S3, 'side view: `gate` means nothing; `hurt` counts as it always did (no due, no once)', sn.gok === undefined && sn.hurts === 2 && sn.hp.ken === 1, () => J([sn.hurts, sn.hp]));
  h.ev('kel', { e: 'hurt', i: 3 }); h.ev('kel', { e: 'hurt', i: 4 }); h.ev('kel', { e: 'hurt', i: 5 });
  h.ev('ken', { e: 'pass', i: 6 }); h.ev('ken', { e: 'pass', i: 7 }); h.ev('ken', { e: 'pass', i: 8 });
  check(S3, 'side view: the ride on `pass`, back after 3', sn.out.kel === false && sn.hp.kel === 2 && sn.ride.kel === 3, () => J([sn.out, sn.ride]));
  h.ev('ken', { e: 'finish' });
  check(S3, 'side view: `finish` wins at once; the old stars', sn.phase === 'won' && sn.stars === Math.min(sn.hurts <= 0 ? 3 : sn.hurts <= 3 ? 2 : 1, sn.outs ? 2 : 3), () => J([sn.phase, sn.stars]));
  // rolling Klínovec back is one word: mode 'side' brings the old run back, and its course is laid out as before
  const back = JSON.parse(JSON.stringify(W)); back.places.find((p) => p.id === 'babi').scenes[0].run.mode = 'side';
  const k = play(back, 'babi', 0, { save: OSTROV }), c = Room.course.run(k.sn.seed, k.sc);
  check(S3, 'rollback: Klínovec with mode \'side\' plays the old run', k.sn.phase === 'play' && k.sn.gok === undefined && k.sn.startAt === XMAS + 1600 && c.obs.length > 10, () => J(k.sn));
}

// ---- the table ----
const pad = (s, n) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
let failed = 0, section = '';
for (const c of checks.values()) {
  if (c.section !== section) { section = c.section; console.log('\n' + section); }
  failed += c.fail ? 1 : 0;
  console.log(`  ${c.fail ? 'FAIL' : 'ok  '} ${pad(c.name, 100)} ${String(c.ok).padStart(5)} ok${c.fail ? `  ${c.fail} failed, e.g. ${c.first.join(' | ')}` : ''}`);
}
const span = (a) => `${Math.min(...a)}-${Math.max(...a)} (avg ${(a.reduce((s, v) => s + v, 0) / a.length).toFixed(1)})`;
console.log('\ncourses, seeds 1-500:');
for (const [id, st] of Object.entries(seen)) console.log(`  ${pad(id, 14)} gates ${span(st.gates)}, things ${span(st.things)} of them on the line ${span(st.inside)}, rows to jump ${span(st.jump)}, rows of birds ${span(st.duck)}` + (st.pickTarget ? `, boomerang to its first target at most ${st.pickTarget.toFixed(1)} s` : ''));
console.log(failed ? `\n${failed} check(s) FAILED` : `\nall ${checks.size} checks passed`);
process.exit(failed ? 1 : 0);
