// The game itself: title, the planet, a place's four scenes, playing a scene, and the album of rescued people.
// Everything it shows comes from window.WORLD (world.js).
//
// It is always played by the two of them together, each on their own device. What they share (how far they have
// got, where they are, the scene being played, its lives and hits) lives in a room (room.js) on the server. This
// file shows that state and reports what its own hero does. Each device simulates only its own hero; the other one
// is drawn from the few things their device sends over (a jump, a shot, a drum tap).
(() => {
  const { W, H, GROUND, INK, ctx, save, write, go, add, esc, rect, beep, clamp } = K, drum = K.drum;
  const WORLD = window.WORLD, places = WORLD.places, pins = WORLD.planet.pins;
  const knownWhere = (w) => !!w && (!w.region || !!WORLD.regions[w.region]) && (!w.place || places.some((p) => p.id === w.place)) && (!w.gate || places.some((p) => p.id === w.gate.place));   // a place this page has
  const INSPECT = !!window.INSPECT;           // v3: one player, every level open, for trying levels out
  const OPEN = INSPECT || !!window.OPEN;      // v3, and v2: the two-phone game with every level open
  const ROOM = window.ROOM || '';             // v2: a room of its own on the server, apart from the real game's

  // ---- the line to the room ----
  const Net = (() => {
    const solo = INSPECT || /[?&]solo\b/.test(location.search);         // one device, for trying things out
    const base = location.protocol === 'file:' || /github\.io$/.test(location.hostname) ? WORLD.server : '';
    if (!save.id) { save.id = Math.random().toString(36).slice(2, 10); write(); }      // this device, so it can take its seat again
    let who = null, state = null, off = null, es = null, room = null, again = 0, ticker = 0, latest = '';
    let heardAt = 0, tries = 0;                                          // when the stream last said anything (a ping too); errors since
    const hear = { state() {}, fx() {}, taken() {} };
    // A newer game went live while this page was open (the server says which build it serves, when it serves the page
    // too): load it, at once if the room is somewhere this page does not know (a place added since), otherwise as soon
    // as no level is on. The page comes back as the same hero by itself. Never twice in a minute.
    // Played alone (?solo, v3) the room runs in this page, so the page asks the server itself (`latest`, see ask), and
    // loads it only on a map: the room starts again from the save there, so a lock or a thank-you card would be lost.
    const calm = (w) => !w || w.screen === 'map' || w.screen === 'planet' || w.screen === 'region';
    function newer(m) {
      if (base || !m.build || !window.BUILD || m.build === window.BUILD) return false;
      if (knownWhere(m.where) && m.where.screen === 'scene') return false;
      try {
        if (Date.now() - (+sessionStorage.getItem('kk-updated') || 0) < 60000) return false;
        sessionStorage.setItem('kk-updated', String(Date.now())); sessionStorage.setItem('kk-rejoin', who || '');
      } catch (e) { return false; }
      location.reload(); return true;
    }
    function take(m) {
      if (m.type === 'state') {
        if (newer(m)) return;
        off = off === null ? m.now - Date.now() : Math.max(off, m.now - Date.now());   // the room's clock, as near as the fastest message shows
        state = m; save.places = m.save.places; save.album = m.save.album; save.round = m.save.round | 0; save.stars = m.save.stars || {}; save.things = m.save.things || []; save.used = m.save.used || []; save.paint = m.save.paint || null; write();     // each device remembers too, in case the server forgets
        if (latest && calm(m.where) && newer({ ...m, build: latest })) return;         // alone: saved first, as the room lives only in this page
        hear.state(m);
      } else if (m.type === 'fx') hear.fx(m);
      else if (m.type === 'taken') { leave(); hear.taken(); }
    }
    function leave() { clearTimeout(again); if (es) es.close(); es = null; room = null; who = null; state = null; off = null; }
    // The stream to the server. If it breaks (a tunnel, a sleeping server) it is opened afresh, bringing along what this
    // device remembers, so a server that has just woken up with an empty memory is told how far they had got. The first
    // try comes at once (300 ms), later ones every 1.5 s.
    function listen() {
      const mine = { places: save.places, album: save.album, round: save.round | 0, stars: save.stars || {}, ...(Array.isArray(save.used) ? { things: save.things || [], used: save.used } : {}), ...(save.paint ? { paint: save.paint } : {}) };
      es = new EventSource(`${base}/api/stream?who=${who}&id=${save.id}${ROOM ? `&room=${ROOM}` : ''}&save=${encodeURIComponent(JSON.stringify(mine))}`);
      heardAt = Date.now();
      es.onmessage = (e) => { heardAt = Date.now(); tries = 0; let m = null; try { m = JSON.parse(e.data); } catch (err) {} if (m) take(m); };
      es.addEventListener('ping', () => { heardAt = Date.now(); tries = 0; });
      es.onerror = () => { if (!es) return; es.close(); es = null; if (who) again = setTimeout(listen, tries++ ? 1500 : 300); };
    }
    // A stream can go quiet without breaking (a phone changing cells, a sleeping tab): the server says something at least
    // every 10 s, so 20 s of nothing means it is gone. It is opened afresh (the same device takes back its own seat).
    function reopen() { clearTimeout(again); if (es) es.close(); es = null; listen(); }
    setInterval(() => { if (es && who && !room && Date.now() - heardAt > 20000) reopen(); }, 2000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && who && !room && !solo && Date.now() - heardAt > 5000) reopen(); });
    function join(w) {
      leave(); who = w;
      const mine = { places: save.places, album: save.album, round: save.round | 0, stars: save.stars || {}, ...(Array.isArray(save.used) ? { things: save.things || [], used: save.used } : {}), ...(save.paint ? { paint: save.paint } : {}) };
      if (solo) {
        const r = Room.create({ world: WORLD, solo: true, open: OPEN, now: () => Date.now(), emit: (to, m) => { if (to === 'all' || to === who) { const copy = JSON.parse(JSON.stringify(m)); setTimeout(() => { if (room === r) take(copy); }, 0); } } });
        room = r; clearInterval(ticker); ticker = setInterval(() => { if (room === r) r.tick(); }, 250);
        return r.join(who, mine);
      }
      listen();
    }
    setInterval(() => { if (es) fetch(`${base}/api/ping`).catch(() => {}); }, 240000);        // the free server dozes off unless somebody knocks now and then
    // Alone, with no stream to say so: which build the server serves now, asked when the page comes back into view
    // (a phone woken, the home-screen app opened again) and every two minutes while it is on screen.
    function ask() {
      if (base || document.hidden) return;
      fetch('/api/ping', { cache: 'no-store' }).then((r) => r.json()).then((m) => { if (m && m.build) { latest = m.build; if (calm(state && state.where)) newer({ build: latest }); } }).catch(() => {});
    }
    if (solo) { document.addEventListener('visibilitychange', ask); setInterval(ask, 120000); }
    // Every message is a request of its own, and on a slow line they may arrive in any order or late. So each word to
    // the other phone (fx) says which it is (`n`: counting up from when the page loaded, so on across a reload) and
    // when it was sent (`w`, by the room's clock): the other phone keeps the newest and lets stale ones go.
    let seq = Date.now();
    function send(m) {
      if (room) return room.act(who, m);
      if (!who) return;
      if (m.type === 'fx') m = { ...m, n: ++seq, ...(off !== null ? { w: Math.round(Date.now() + off) } : {}) };
      // `key` is this device; a message may carry an `id` of its own. The answer (or null) comes once it has got there.
      return fetch(`${base}/api/act`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...m, who, key: save.id, ...(ROOM ? { room: ROOM } : {}) }) }).then((r) => r.json()).catch(() => null);
    }
    return { hear, join, leave, send, solo, now: () => Date.now() + (off || 0), get who() { return who; }, get state() { return state; } };
  })();
  const st = () => Net.state;
  const me = () => Net.who, mate = () => (Net.who === 'ken' ? 'kel' : 'ken');
  const mateHere = () => !!(st() && st().online[mate()]);
  const heroName = (w = me()) => WORLD.heroes[w].name;
  const clock = (sn) => (Net.now() - sn.startAt) / 1000;                 // seconds into a game, the same on both devices

  // Who may play what. In the versions for trying levels out (v3, window.INSPECT; v2, window.OPEN) everything is open.
  const progress = (p) => (st() && st().save.places[p.id]) || { scene: 0, done: false };
  // Every level in the order they are played, and what each is now (the room's rule, Room.status): 'done' (won before:
  // played again whenever they like), 'todo' (the one new level), 'gate' (the new level, locked until the thing found
  // in the level before it is used on it), 'locked' (later).
  const LEVELS = Room.chain(WORLD);
  const states = () => Room.status(WORLD, st() && st().save, OPEN, Net.now());
  const levelOf = (p, i) => LEVELS.find((l) => l.p === p && l.i === i);
  const levelState = (p, i) => states()[levelOf(p, i).g];
  const fullName = (p) => (p.area ? `${p.name} · ${p.area}` : p.name);
  const inRegion = (r) => places.filter((p) => p.region === r);
  // A place or a region as one pin: 'todo' when the new level is in it (open, or waiting at its lock), 'done' when
  // everything in it is won (or some of it, with the new level elsewhere), 'locked' when none of it is reached yet,
  // 'soon' when it opens on a day still to come.
  const groupState = (ps) => {
    const s8 = states(), mine = LEVELS.filter((l) => ps.includes(l.p)).map((l) => s8[l.g]);
    if (!mine.length || mine.every((x) => x === 'soon')) return 'soon';
    if (mine.some((x) => x === 'todo' || x === 'gate')) return 'todo';
    return mine.some((x) => x === 'done') ? 'done' : 'locked';
  };
  const regionState = (r) => groupState(inRegion(r));
  const behind = (pin) => (pin.map ? places.filter((p) => WORLD.regions[p.region].up === 'map') : pin.region ? inRegion(pin.region) : (pin.places || []).map((id) => places.find((p) => p.id === id)));
  const later = (pin) => (pin.later || []).map((id) => (WORLD.later || []).find((p) => p.id === id)).filter(Boolean);   // places that open in the future
  const pinState = (pin) => groupState(behind(pin));
  // The things in the bag (found, not used yet) and the collection (used on a lock): see WORLD.things.
  const bag = () => (st() && st().save.things) || [];
  const usedThings = () => (st() && st().save.used) || [];
  const haveThing = (id) => bag().includes(id) || usedThings().includes(id);
  // A pin on a flat map: a little flag on a post. Red and bobbing for what is next, green when done, grey when shut.
  const flag = (x, y, state, t) => {
    const next = state === 'todo' || state === 'gate', bob = next ? Math.round(Math.sin(t * 5) * 2) : 0, lit = next || state === 'done';
    rect(x - 1, y - 2, 2, 6, INK);
    rect(x - 5, y - 12 + bob, 10, 10, INK);
    rect(x - 4, y - 11 + bob, 8, 8, state === 'done' ? '#1FA463' : next ? '#CC2233' : '#7A6F6A');
    rect(x - 2, y - 9 + bob, 4, 4, lit ? '#FFD43A' : '#B8ADA6');
    if (state === 'gate') padlock(x + 4, y - 1, 1);                                  // waiting at its lock for a thing from the bag
  };
  // A little padlock (the lock of the new level, until the thing from the bag opens it): k is its size in pixels a block.
  const padlock = (x, y, k) => {
    x = Math.round(x); y = Math.round(y);
    rect(x - 2 * k, y - 7 * k, 4 * k, 1 * k, INK); rect(x - 3 * k, y - 6 * k, 1 * k, 3 * k, INK); rect(x + 2 * k, y - 6 * k, 1 * k, 3 * k, INK);   // the shackle
    rect(x - 4 * k, y - 3 * k, 8 * k, 6 * k, INK); rect(x - 3 * k, y - 2 * k, 6 * k, 4 * k, '#FFD43A'); rect(x - 1 * k, y - 1 * k, 2 * k, 2 * k, INK);
  };
  // A place that opens at Christmas stands on the map as a little Christmas tree instead of a flag: a star on top,
  // fairy lights that twinkle and snow falling round it.
  const TREE = [1, 2, 3, 2, 3, 4, 3, 4, 5, 6];                                    // half the width of each row, from the top
  const LIGHTS = [[-1, 2], [1, 4], [-2, 5], [2, 7], [0, 6], [-3, 8], [3, 9], [-1, 9], [-4, 9]];
  const SNOW = Array.from({ length: 11 }, (_, k) => [((k * 37) % 31) - 15, (k * 53) % 34, 9 + (k % 4) * 3, k * 1.7]);   // across, how far down, speed, sway
  const xmasTree = (x, y, state, t) => {
    x = Math.round(x); y = Math.round(y);
    const next = state === 'todo' || state === 'gate', hop = next ? -Math.round(Math.abs(Math.sin(t * 4)) * 3) : 0;   // it hops, presents and all, when it is next
    const top = y - 14 + hop, foot = y + hop;
    SNOW.forEach(([dx, dy, v, ph], k) => {                                        // behind the tree; every third flake a bigger one
      const fx = x + dx + Math.round(Math.sin(t * 1.3 + ph)), fy = y - 28 + Math.floor((dy + t * v) % 34);   // the snow keeps falling while the tree hops
      if (k % 3 === 0) { rect(fx - 1, fy, 3, 1, '#C9D8E8'); rect(fx, fy - 1, 1, 3, '#C9D8E8'); }
      else rect(fx + 1, fy + 1, 1, 1, '#C9D8E8');
      rect(fx, fy, 1, 1, '#FFFFFF');
    });
    rect(x - 1, top - 4, 3, 5, INK); rect(x - 2, top - 3, 5, 3, INK);           // the star
    TREE.forEach((hw, i) => rect(x - hw - 1, top + i, 2 * hw + 3, 1, INK));
    rect(x - 7, top + TREE.length, 15, 1, INK);
    rect(x - 2, top + TREE.length, 5, 4, INK);                                  // the trunk
    rect(x - 1, top + TREE.length, 3, 3, '#8A5A34');
    for (const [px, c] of [[-7, '#3D7BD9'], [4, '#E8505B']]) {                    // two presents under it, with yellow ribbons
      rect(x + px - 1, foot - 5, 6, 5, INK); rect(x + px, foot - 4, 4, 3, c); rect(x + px + 1, foot - 4, 1, 3, '#FFD43A'); rect(x + px, foot - 3, 4, 1, '#FFD43A');
    }
    TREE.forEach((hw, i) => { rect(x - hw, top + i, 2 * hw + 1, 1, '#2E8B4E'); if (hw > 1) rect(x - hw, top + i, 1, 1, '#1C6B3A'); });   // needles, a darker edge on the left
    const shine = Math.floor(t * 2.5);
    LIGHTS.forEach(([dx, dy], k) => rect(x + dx, top + dy, 1, 1, ['#FFD43A', '#FF5A6E', '#7FD3FF', '#FFF8E7'][(k + shine) % 4]));
    const tw = Math.floor(t * 3) % 2;
    rect(x - 1, top - 2, 3, 1, '#FFD43A'); rect(x, top - 3, 1, 3, '#FFD43A'); if (tw) rect(x, top - 2, 1, 1, '#FFF8E7');
    if (state === 'gate') padlock(x + 6, y - 1, 1);
  };
  // How long until a place opens, said for children: "za 19 dní" on its pin, and in full when it is tapped. Days are
  // counted on the calendar in Prague, as children count them (all of 23 December it is "za 2 dny"); the last day goes
  // by the hour and the last hour by the second.
  const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
  const untilOpen = (l) => (l && l.opens ? (Date.parse(l.opens) || 0) - Net.now() : 0);
  const pragueDay = (ms) => {
    let d = '';
    try { d = new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Europe/Prague' }); } catch (e) { /* an old phone */ }
    return /^\d{4}-\d\d-\d\d$/.test(d) ? Date.parse(d) : Math.floor((ms + 36e5) / 864e5) * 864e5;   // without time zones: winter time, UTC+1
  };
  const daysTo = (ms) => Math.round((pragueDay(Net.now() + ms) - pragueDay(Net.now())) / 864e5);
  const shortWait = (ms) => {
    if (!(ms > 0)) return 'už brzy';
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    if (ms >= 864e5) { const d = daysTo(ms); return d <= 1 ? 'zítra' : `za ${d} ${plural(d, 'den', 'dny', 'dní')}`; }
    if (h) return `za ${h} h ${m} min`;
    return `za ${m}:${String(s % 60).padStart(2, '0')}`;
  };
  const longWait = (ms) => {
    if (!(ms > 0)) return '';
    const say = (n, w) => `${n} ${plural(n, ...w)}`;
    if (ms >= 864e5) { const d = daysTo(ms); return d <= 1 ? 'Už zítra!' : `Ještě ${say(d, ['den', 'dny', 'dní'])}.`; }
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
    const Hr = ['hodina', 'hodiny', 'hodin'], Mi = ['minuta', 'minuty', 'minut'], Se = ['sekunda', 'sekundy', 'sekund'];
    const two = h ? [say(h, Hr), m && say(m, Mi)] : [m && say(m, Mi), sec && say(sec, Se)];
    return `Ještě ${two.filter(Boolean).join(' a ')}.`;
  };
  const XMAS_AFTER = (12 * 24 + 16) * 36e5;                                       // the Christmas tree stays up till Tři králové are over
  const pinAt = ([x, y]) => `left:${(x / W) * 100}%;top:${(y / H) * 100}%`;    // a name next to its pin, in the UI layer
  // Praise in big letters across the middle of the screen for a moment ("Perfektní!"), or a little "+1" rising from a
  // spot in the picture: for every game to cheer with.
  const cheer = (text) => { const p = add(`<p class="praise">${esc(text)}</p>`); setTimeout(() => p.remove(), 900); };
  const plus = (text, x, y, color) => { const p = add(`<p class="plus" style="${pinAt([x, y])}${color ? `;color:${color}` : ''}">${esc(text)}</p>`); setTimeout(() => p.remove(), 800); };
  // Stars, 1 to 3, as text: filled ones and empty ones.
  const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
  // Arriving on a map: it grows into place for a moment, as if zooming in.
  const zoomIn = (t, draw) => {
    const e = Math.min(1, t / 0.35), k = 0.55 + 0.45 * (1 - (1 - e) ** 3);
    rect(0, 0, W, H, '#1A1B36');
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-W / 2, -H / 2); draw(); ctx.restore();
  };
  const PAPER = { sky: '#F2E4BE', far: '#E2D3A2', far2: '#9BD16B', ground: '#F2E4BE', line: '#CBB57F' };
  const draft = (id) => { if (!K.hasBg(id)) add('<span class="draft">náhradní obrázek</span>'); };
  // A map's place names stay hidden until the map itself is there, so they never float over the loading dots.
  const holdPins = (bg) => { const hide = K.picture(bg) ? '' : 'hidden'; K.ui.querySelectorAll('.pin').forEach((el) => { if (el.style.visibility !== hide) el.style.visibility = hide; }); };
  // A character's face from the sheet, for the UI. mood: 0 calm, 1 laughing, 2 surprised, 3 smiling, 4 eyes closed.
  // f is how many screen pixels each drawn pixel takes.
  const face = (id, mood = 0, f = 2) => {
    const sp = K.sprites[id]; if (!sp) return '';
    const c = sp.faces, u = f * (c.scale || 1) / 8;                                // drawn finer faces come with a scale
    return `<span class="face" style="width:${c.w * u}em;height:${c.h * u}em;background-image:url(${K.asset(`assets/sprites/${c.file}`)});background-size:${c.w * c.n * u}em ${c.h * u}em;background-position:${-mood * c.w * u}em 0"></span>`;
  };
  // While a hero's hands are busy with something else (a cheer), Kendrick's stick lies and Kellyn's bunny sits at their
  // feet, just ahead of them (the title, the story screen). Drawn before the hero, so the front shoe stays on top.
  const gearAtFeet = (w, x, footY, flip) => {
    const k = w === 'ken' ? 'stick' : 'bunny';
    if (K.has('things', k)) K.figure('things', x + 13 * (flip ? -1 : 1), footY, k, 0, flip, w === 'ken' ? 0.5 : 0.45);
  };

  // ---- the things to find (WORLD.things) and the bag they go into ----
  // A thing on the picture, its middle at x, y, about px pixels tall (the 'loot' sheet); until its picture has come,
  // a little parcel tied with a red ribbon.
  const thingAt = (id, x, y, px) => {
    const sp = K.sprites.loot, sz = sp && sp.sizes && sp.sizes[id];
    if (sz && K.has('loot', id)) { const k = px / Math.max(sz[0], sz[1]); return K.figure('loot', x, y + Math.round((sz[1] * k) / 2), id, 0, false, k); }   // fitted into a px square, so a long board and a round pick look as big
    x = Math.round(x); y = Math.round(y);
    rect(x - 5, y - 5, 10, 10, INK); rect(x - 4, y - 4, 8, 8, '#D9A441'); rect(x - 1, y - 4, 2, 8, '#CC2233'); rect(x - 4, y - 1, 8, 2, '#CC2233');
  };
  // A glint over a thing still to find: a little four-pointed star that grows and goes, every `every` seconds.
  const glint = (x, y, t, every) => {
    const u = (t % every) / 0.5; if (u > 1) return;
    const r = Math.round(Math.sin(u * Math.PI) * 4); x = Math.round(x); y = Math.round(y);
    rect(x - r, y, 2 * r + 1, 1, '#FFF8E7'); rect(x, y - r, 1, 2 * r + 1, '#FFF8E7'); if (r > 1) rect(x - 1, y - 1, 3, 3, '#FFD43A');
  };
  // "Here": a ring of dots growing out of a spot and fading, again and again, dark under it to show on a light wall too
  // (a thing left behind, the lock to use it on). r0: how big it starts, grow: how much bigger it gets.
  const beacon = (x, y, t, r0 = 10, grow = 14) => {
    const u = (t % 1.3) / 1.3, r = r0 + u * grow, fade = (1 - u).toFixed(2), n = Math.round((16 * (r0 + grow / 2)) / 17);
    for (let k = 0; k < n; k++) {
      const q = (k / n) * Math.PI * 2, px = Math.round(x + Math.cos(q) * r) - 1, py = Math.round(y + Math.sin(q) * r) - 1;
      rect(px + 1, py + 1, 2, 2, `rgba(43,31,26,${(fade * 0.6).toFixed(2)})`); rect(px, py, 2, 2, k % 2 ? `rgba(255,212,58,${fade})` : `rgba(255,248,231,${fade})`);
    }
  };
  // A hand pointing at a spot, tapping, as a partner points in pexeso (POINTER): from above, or from below (`up`).
  const pointHand = (x, y, t, up) => {
    const dip = Math.round(Math.abs(Math.sin(t * 4)) * 3), x0 = Math.round(x) - 5, y0 = up ? Math.round(y) + 12 + dip : Math.round(y) - 28 - dip;
    POINTER.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') rect(x0 + i, y0 + (up ? 15 - j : j), 1, 1, row[i] === 'X' ? INK : row[i] === 'C' ? '#FFD43A' : '#F6D2B0'); });
  };
  let lootImg = null;
  // The same thing as a little picture in the HTML (the bag, the lock): a canvas `em` tall.
  const thingIcon = (id, em) => {
    const c = document.createElement('canvas'), sp = K.sprites.loot, sz = sp && sp.sizes && sp.sizes[id];
    if (!sz) { c.width = c.height = 10; const g = c.getContext('2d'); g.fillStyle = INK; g.fillRect(0, 0, 10, 10); g.fillStyle = '#D9A441'; g.fillRect(1, 1, 8, 8); g.fillStyle = '#CC2233'; g.fillRect(4, 1, 2, 8); g.fillRect(1, 4, 8, 2); }
    else {
      const [w, h] = sz, f = sp.poses[id][0]; c.width = w; c.height = h;
      if (!lootImg) { lootImg = new Image(); lootImg.src = K.asset(`assets/sprites/${sp.file}`); }
      const put = () => c.getContext('2d').drawImage(lootImg, f * sp.w + Math.floor((sp.w - w) / 2), sp.h - h, w, h, 0, 0, w, h);
      if (lootImg.complete && lootImg.naturalWidth) put(); else lootImg.addEventListener('load', put, { once: true });
    }
    const k = em / Math.max(c.width, c.height); c.style.width = `${c.width * k}em`; c.style.height = `${c.height * k}em`;
    return c;
  };
  const thingName = (id) => (WORLD.things[id] || { name: id }).name;
  // Who someone is, by the name the kids know them by: anyone saved anywhere (so Babi Monika can speak in a later place),
  // or one of the people the story only remembers (`WORLD.people`: praděda Václav, the great-grandmothers).
  const personName = (key) => (WORLD.people && WORLD.people[key]) || (WORLD.places.flatMap((p) => p.saves).find((s) => s.id === key) || { name: key }).name;
  // Where a thing is to be found: the level it hides in (its scene's `thing`).
  const thingHome = (id) => LEVELS.find((l) => l.sc.thing && l.sc.thing.id === id);
  // The bag, a button in the corner of the maps and the lock: a little backpack with how many things are in it.
  const BAG = ['..####..', '.#....#.', '########', '#oooooo#', '#o####o#', '#o#yy#o#', '#oooooo#', '########'];
  function bagButton() {
    const b = add(`<button class="bagbtn" aria-label="Batoh"><b></b></button>`), c = document.createElement('canvas');
    c.width = c.height = 8; const g = c.getContext('2d');
    BAG.forEach((row, y) => [...row].forEach((q, x) => { if (q !== '.') { g.fillStyle = q === '#' ? INK : q === 'y' ? '#FFD43A' : '#C9772F'; g.fillRect(x, y, 1, 1); } }));
    b.prepend(c);
    const count = () => { const n = bag().length; b.querySelector('b').textContent = n ? String(n) : ''; };
    count();
    b.addEventListener('click', () => { beep(520, 660); openBag(); });
    return (bagUi = { el: b, count });
  }
  let bagUi = null;                                                     // the bag button now on screen, counted again with every change
  // The bag opened: what is in it, and below, smaller and grey, the things already used on a lock (the collection).
  // Empty at the old level's place, it says what to tap (not to go searching the levels, with the thing right there);
  // at a lock, the lock's own words already say where its thing lies.
  function openBag() {
    K.ui.querySelectorAll('.card.bag').forEach((c) => c.remove());
    const mine = bag(), used = usedThings(), all = Object.keys(WORLD.things), w = (st() && st().where) || {};
    const lies = w.screen === 'look' && (places.find((p) => p.id === w.place) || { scenes: [] }).scenes[w.index | 0], thing = lies && lies.thing;
    const empty = thing ? `Zatím je prázdný. Tady leží: ${thingName(thing.id)}. ${mateHere() ? 'Klepněte' : 'Klepni'} na to!` : w.screen === 'gate' ? 'Zatím je prázdný.' : 'Zatím je prázdný. V každé úrovni se něco schovává: hledejte!';
    const card = add(`<div class="card bag"><h2>Batoh</h2>${mine.length ? '<div class="loot"></div>' : `<p>${esc(empty)}</p>`}
      ${used.length ? `<p class="small">Sbírka: ${used.length} z ${all.length}</p><div class="loot used"></div>` : ''}<button class="btn">Zavřít</button></div>`);
    const fill = (box, ids, big) => ids.forEach((id) => { const i = document.createElement('i'); i.appendChild(thingIcon(id, big ? 2.2 : 1.4)); if (big) { const n = document.createElement('span'); n.textContent = thingName(id); i.appendChild(n); } box.appendChild(i); });
    if (mine.length) fill(card.querySelector('.loot'), mine, true);
    if (used.length) fill(card.querySelector('.loot.used'), used, false);
    card.querySelector('.btn').addEventListener('click', () => { beep(440); card.remove(); });
  }
  // A thing just found flies from where it was (x, y on the picture) up into the bag in the corner.
  function intoBag(id, x, y) {
    const box = K.ctx.canvas.getBoundingClientRect(), ui = K.ui.getBoundingClientRect(), target = K.ui.querySelector('.bagbtn');
    const el = document.createElement('div'); el.className = 'flying thing'; el.appendChild(thingIcon(id, 2.4)); K.ui.appendChild(el);
    const from = { x: box.left - ui.left + (x / W) * box.width, y: box.top - ui.top + (y / H) * box.height };
    const to = target ? (() => { const r = target.getBoundingClientRect(); return { x: r.left - ui.left + r.width / 2, y: r.top - ui.top + r.height / 2 }; })() : { x: ui.width - 30, y: 30 };
    el.style.left = `${from.x}px`; el.style.top = `${from.y}px`;
    const done = () => { el.remove(); if (target) { target.classList.remove('pop'); void target.offsetWidth; target.classList.add('pop'); } };
    if (!el.animate) return setTimeout(done, 600);
    el.animate([{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: 'translate(-50%,-90%) scale(1.8)', offset: 0.35 },
      { transform: `translate(calc(-50% + ${to.x - from.x}px), calc(-50% + ${to.y - from.y}px)) scale(0.6)` }], { duration: 900, easing: 'ease-in' }).onfinish = done;
  }

  // ---- the lock of the new level: it waits for the thing found in the level before it. Choose it in the bag, then
  // tap the lock. Without it: to the place in that level where it was left behind, to pick it up there (Look), not to
  // play the whole level again. Fetched so (`fetched`: they come from there, or it reached the bag while the lock was
  // up), the thing beckons in the strip, and once chosen the lock does, for whoever cannot read the hint. ----
  const Gate = (place, index, fetched) => {
    const l = levelOf(place, index), need = Room.needOf(LEVELS, l.g, WORLD), from = Room.prevOf(WORLD, LEVELS, l.g), info = WORLD.things[need] || { name: need, lock: '' };
    let t = 0, held = null, shake = -9, opened = -9, sent = false, text = null, strip = null, bagBtn = null, find = null, away = null, duo = null;
    const LX = W / 2, LY = 150;                                          // where the lock hangs on the picture
    const say = (s) => { if (text) text.textContent = s; };
    function fillStrip() {
      if (!strip) return;
      strip.innerHTML = '';
      const mine = bag();
      if (!mine.length) { strip.hidden = true; return; }
      strip.hidden = false;
      for (const id of mine) {
        const b = document.createElement('button'); b.className = 'slot' + (held === id ? ' held' : fetched && !held && id === need && opened < 0 ? ' want' : ''); b.dataset.id = id; b.appendChild(thingIcon(id, 2)); b.setAttribute('aria-label', thingName(id));
        b.addEventListener('click', () => { beep(660); held = held === id ? null : id; fillStrip(); say(held ? `${thingName(held)}: teď klepni na zámek.` : info.lock); });
        strip.appendChild(b);
      }
    }
    // Left behind, the thing is named: the lock's own words do not always say what it waits for ("Zkušebna je
    // zamčená."). The name is said as it stands (Vizitka, Plány, Trsátko), so it is the one doing something: "leží"
    // fits every gender and number. To both of them, or to the one playing alone.
    function hint() {
      if (bag().includes(need)) return say(`${info.lock} Vyberte něco z batohu a klepněte na zámek.`);
      say(`${info.lock} ${info.name} pořád leží v úrovni ${from.sc.name}. ${mateHere() ? 'Dojděte' : 'Dojdi'} si pro to!`);
    }
    // The way to the thing left behind, while they do not have it: a button with its picture on it, for whoever cannot
    // read yet. Not once it is used either: on opening, the thing goes from the bag to the collection, and the button
    // must not come back while the lock springs open. True when that changed.
    function showFind() { const now = !haveThing(need); if (now === away) return false; if (away && !now) fetched = true; away = now; find.hidden = !now; return true; }
    function useOn() {
      if (opened > 0) return;
      if (!held) { beep(180); shake = t; return hint(); }
      if (held !== need) { beep(220, 160); shake = t; return say('Tohle sem nepasuje. Zkuste něco jiného.'); }
      beep(523, 659, 784); Net.send({ type: 'use', id: held });
    }
    return {
      enter() {
        const bar = add(`<div class="bar"><button data-back>&lt; ${esc(WORLD.regions[place.region].name)}</button><span>${esc(l.sc.name)}</span></div>`);
        bar.querySelector('[data-back]').addEventListener('click', () => { beep(440); Net.send({ type: 'back' }); });
        const card = add(`<div class="gate"><p></p><div class="strip"></div><button class="btn" data-find hidden>Jít pro to</button></div>`);
        text = card.querySelector('p'); strip = card.querySelector('.strip'); find = card.querySelector('[data-find]');
        find.prepend(thingIcon(need, 1.6));
        find.addEventListener('click', () => { beep(520, 780); Net.send({ type: 'look' }); });   // the room takes both of them to where it lies
        bagBtn = bagButton();
        showFind(); fillStrip(); duo = mateHere(); hint();
        draft(l.sc.bg);
      },
      sync(s) {
        if (bagBtn) bagBtn.count();
        if (held && !bag().includes(held)) held = null;
        const changed = showFind();
        fillStrip();
        if ((changed || duo !== mateHere()) && !held && opened < 0) hint();                // fetched, or one of them came or went
        duo = mateHere();
        const o = s.opened;
        if (o && o.key === `${place.id}:${index}` && opened < 0 && Net.now() - o.at < 5000) {      // it opened (here, or on the other phone)
          opened = t; held = null; fillStrip(); say(`Odemčeno! ${l.sc.name}, jdeme na to!`); beep(784, 988, 1175); cheer('Odemčeno!');
        }
        if (opened < 0 && Room.status(WORLD, s.save, OPEN, Net.now())[l.g] !== 'gate') { opened = t; say('Odemčeno!'); }
      },
      tap(x, y) { if (Math.hypot(x - LX, y - LY) < 30) useOn(); else if (held) { beep(180); say('Klepni přímo na zámek.'); } },
      update(dt) {
        t += dt;
        if (opened > 0 && !sent && t - opened > 1.3) {                       // the lock has sprung open: in they go
          if (!st().ready) say(`Odemčeno! Čekám na ${heroName(mate())}.`);
          else { sent = true; Net.send({ type: 'play', place: place.id, index }); }
        }
      },
      draw() {
        if (!K.picture(l.sc.bg)) return K.background(l.sc.bg);
        K.background(l.sc.bg, 0, place.look);
        ctx.fillStyle = 'rgba(26,27,54,0.55)'; ctx.fillRect(0, 0, W, H);                         // the way in is shut: the picture dark behind the lock
        const sx = t - shake < 0.35 ? Math.round(Math.sin((t - shake) * 60) * 2) : 0, u = opened > 0 ? Math.min(1, (t - opened) / 0.5) : 0;
        const k = 4, x = LX + sx, y = LY;
        // the lock: its shackle lifts as it opens, and it falls away
        const drop = opened > 0 ? Math.max(0, t - opened - 0.5) * 120 : 0;
        if (drop < H) {
          rect(x - 2 * k, y - 7 * k - u * 10 + drop, 4 * k, k, INK); rect(x - 3 * k, y - 6 * k - u * 10 + drop, k, 3 * k + u * 10, INK); rect(x + 2 * k, y - 6 * k - u * 10 + drop, k, 3 * k - u * 2 * k, INK);
          rect(x - 4 * k, y - 3 * k + drop, 8 * k, 6 * k, INK); rect(x - 3 * k, y - 2 * k + drop, 6 * k, 4 * k, opened > 0 ? '#FFE98A' : '#FFD43A'); rect(x - k, y - k + drop, 2 * k, 2 * k, INK);
        }
        if (opened < 0) {                                                                         // what it waits for, faint above it (or in the hand, held)
          ctx.save(); ctx.globalAlpha = held ? 1 : 0.35; thingAt(held || need, x, y - 46 + Math.round(Math.sin(t * 3) * 2), 22); ctx.restore();
          if (!held) { rect(x - 1, y - 62, 3, 3, '#FFF8E7'); glint(x + 12, y - 52, t, 1.6); }
          else if (fetched && held === need) beacon(LX, y - 8, t, 26, 12);                       // fetched and chosen: now the lock
        } else for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = (t - opened) * 70; if (r < 60) rect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 2, 2, i % 2 ? '#FFD43A' : '#FFF8E7'); }
      },
    };
  };

  // ---- the old level's place: the thing left behind there, lying where it was ----
  // A lock whose thing was not picked up in the level before it sends the two of them here ('look'), not back into that
  // level: only its place, with no story, no game, no clock and nothing to lose. The thing glints, bobs and has a ring
  // round it, the picture darker round it, and after a few seconds (or at once after a tap beside it) a hand
  // points at it. One tap on it, anywhere near it (a six-year-old's finger is big), and it flies into the bag on both
  // phones; a moment later the room takes both back to the lock, to use it there. Back goes to the lock too.
  const Look = (place, index) => {
    const sc = place.scenes[index], th = sc.thing || {}, id = th.id, GY = sc.ground || GROUND, PX = 18;   // a little bigger than it was hidden (12) or lay on the way (14)
    let t = 0, gotAt = 0, missAt = -9, tip = null, bagBtn = null, walk = null, duo = null;
    const rings = [];
    // Where it lies. `at`: where it hid on the level's picture while the story was told, the picture as the story shows
    // it. `path`: the stretch of the walk around it, drawn as the walk draws it (Platform, still), the thing on the
    // ground there or on what it lies on (or, one hanging in the air to be jumped for, as it hung there). Anything else
    // (a thing that comes with a win: not left behind, unless a save skipped it): at `from`, or in the middle.
    let cam = 0, spot = th.at ? { x: th.at[0], y: th.at[1] } : th.from ? { x: th.from[0], y: th.from[1] } : { x: W / 2, y: 150 }, foot = null;
    const onWalk = !!(th.path && sc.platform);
    if (onWalk) {
      const L = Room.course.platform(sc), [x, h] = th.path;
      const under = Math.max(0, L.top(x, 4), ...L.ledges.filter((e) => x > e.x && x < e.x + e.w && e.h <= h + 1).map((e) => e.h));
      cam = clamp(Math.round(x - W / 2), 0, Math.max(0, L.length - W));
      spot = { x: x - cam, y: GY - h - 8 };                                            // as the walk draws it
      if (h - under <= 12) foot = GY - under;                                          // lying on the ground, or on what is under it
    }
    // its middle, the thing fitted into a PX square as thingAt() draws it (lying: standing on its foot)
    const tall = () => { const sz = K.sprites.loot && K.sprites.loot.sizes && K.sprites.loot.sizes[id]; return sz && K.has('loot', id) ? Math.round(sz[1] * PX / Math.max(sz[0], sz[1])) : 10; };
    const mid = () => (foot === null ? spot : { x: spot.x, y: foot - Math.round(tall() / 2) });
    const say = () => { if (tip) tip.textContent = gotAt ? (mateHere() ? 'Máte to! Zpátky k zámku…' : 'Máš to! Zpátky k zámku…') : `Tady leží: ${thingName(id)}. ${mateHere() ? 'Klepněte' : 'Klepni'} na to!`; };   // either of them may (not a race the elder wins)
    const near = (x, y) => { const m = mid(); return Math.hypot(x - m.x, y - m.y) < 28; };
    // Picked up: here (and the room is told), or on the other phone (the room says so). It pops and flies into the bag.
    function pick(mine) {
      const m = mid(); gotAt = t || 0.01;
      if (mine) Net.send({ type: 'thing', id, from: 'look' });                       // from here: it counts even if the lock came up first
      beep(784, 988, 1319); cheer(`${thingName(id)}!`); intoBag(id, m.x, m.y); say();
    }
    // The two of them, come back for it: to one side, facing it (never over it), cheering once it is picked up. Not at
    // sea, where they only ever surf.
    function kids() {
      if (sc.play === 'run') return;
      const m = mid(), right = m.x >= W / 2, gy = onWalk ? GY : GY - 10, joy = gotAt > 0 ? t - gotAt : -1, gear = ['platform', 'shoot', 'find'].includes(sc.play);
      const who = [[me(), right ? 58 : W - 58, 0], ...(mateHere() ? [[mate(), right ? 28 : W - 28, 0.25]] : [])];
      for (const [w, x, lag] of who) {
        if (joy >= 0 && joy < 1.6) { const u = (joy + lag) % 0.5; K.hero(w, x, gy - Math.round(Math.sin((u / 0.5) * Math.PI) * 4), 'cheer', t, !right); }
        else K.hero(w, x, gy, K.pose(w, gear ? 'idle' : 'stand', 'stand'), K.loop(t + lag, 1.5), !right);
      }
    }
    return {
      enter() {
        const bar = add(`<div class="bar"><button data-back>&lt; Zámek</button><span>${esc(sc.name)}</span></div>`);
        bar.querySelector('[data-back]').addEventListener('click', () => { beep(440); Net.send({ type: 'back', from: 'look' }); });   // a second tap never goes on past the lock
        bagBtn = bagButton(); bagBtn.el.classList.add('up');                            // up in the corner: the thing flies into it
        tip = add(`<p class="tip ${mid().y < 80 ? 'low' : 'up seek'}"></p>`);
        if (st().where.got) gotAt = -1;                                                 // a phone back on this screen just after it was picked up
        duo = mateHere(); say();
        // the walk as they left it, won: what is heavy in its place (the bridge laid, the ladder up, the furniture in the ute)
        if (onWalk) walk = Platform(sc, place, { got: [], beaten: [], set: Room.course.platform(sc).heavy.map((h) => h.id), heavyAt: {}, out: {}, fin: {}, hp: { ken: 3, kel: 3 }, max: 3, hold: { ken: null, kel: null }, carry: null, power: 0, wave0: null }, true);
        draft(sc.bg);
      },
      sync(s) {
        if (bagBtn) bagBtn.count();
        if (!gotAt && s.where.got) pick(false);                                         // the other one was quicker
        if (duo !== mateHere()) { duo = mateHere(); say(); }
      },
      // Picked up the moment a finger lands on it, as the games answer: a small finger slides a little as it taps.
      down(x, y) { if (!gotAt && near(x, y)) pick(true); },
      tap(x, y) {
        if (gotAt) return;
        if (near(x, y)) return pick(true);
        beep(300); rings.push({ x, y, at: t }); missAt = t;                                 // not there: a ring where the finger landed, and the hand shows the way
      },
      update(dt) {
        t += dt;
        // picked up here, but the room never heard of it (a message lost on the way): it lies there again, to tap again
        if (gotAt > 0 && t - gotAt > 2.5 && !st().where.got && !haveThing(id)) { gotAt = 0; say(); }
      },
      draw() {
        if (!K.picture(sc.bg)) return K.background(sc.bg);                              // the picture is still on its way: only the loading dots
        if (walk) walk.scenery(cam, t); else K.background(sc.bg, 0, place.look);
        kids();
        const m = mid(), here = gotAt === 0, a = here ? Math.min(1, t / 0.8) : gotAt > 0 ? Math.max(0, 1 - (t - gotAt) / 0.4) : 0;
        if (a > 0) {                                                                      // darker round it, a soft light under it, so the eye goes there (on a dark picture too)
          ctx.save(); ctx.fillStyle = `rgba(26,27,54,${(0.45 * a).toFixed(3)})`; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(m.x, m.y, 30, 0, Math.PI * 2); ctx.fill('evenodd');
          ctx.fillStyle = `rgba(255,248,231,${(0.16 * a).toFixed(3)})`; ctx.beginPath(); ctx.arc(m.x, m.y, 14, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
        for (const r of rings) { const u = (t - r.at) / 0.4; if (u < 1) { const k = Math.round(4 + u * 8); ctx.strokeStyle = `rgba(255,248,231,${1 - u})`; ctx.lineWidth = 1; ctx.strokeRect(Math.round(r.x - k) + 0.5, Math.round(r.y - k) + 0.5, 2 * k, 2 * k); } }
        if (!here) return;
        beacon(m.x, m.y, t);
        if (foot !== null) {                                                              // lying there: it rises a little off the ground, over its shadow
          const lift = Math.round(1 - Math.cos(t * 3)), sw = 12 - lift * 2;
          rect(Math.round(m.x - sw / 2), foot - 1, sw, 2, 'rgba(43,31,26,.35)');
          thingAt(id, m.x, m.y - lift, PX);
        } else thingAt(id, m.x, m.y + Math.round(Math.sin(t * 3) * 1.5), PX);
        glint(m.x + 5, m.y - 6, t, 1.2);
        if (t > 3 || missAt > 0) pointHand(m.x, m.y, t, m.y < 44);                        // from below when it lies high up, under the bar
      },
    };
  };

  // ---- which screen is up: the room says where everyone is, and both devices follow ----
  let shown = null, away = false;               // away: looking at the album, which is one's own business
  const waiting = document.getElementById('wait');
  function route() {
    const s = st(); if (!s) return;
    if (!knownWhere(s.where)) { waiting.hidden = false; waiting.textContent = 'Hra má novou verzi. Zavřete ji a otevřete znovu.'; return; }   // a newer game is live and this page could not load it
    const key = s.where.screen === 'scene' ? 'scene:' + s.scene.key : s.where.screen + ':' + (s.where.place || s.where.region || '') + (s.where.screen === 'gate' || s.where.screen === 'look' ? ':' + s.where.index : '');
    if (key !== shown) {
      const was = shown || ''; shown = key; away = false;
      const p = places.find((x) => x.id === s.where.place);
      go(s.where.screen === 'region' ? Region(s.where.region) : s.where.screen === 'scene' ? Play(p, s.scene) : s.where.screen === 'rescued' ? Rescued(p) : s.where.screen === 'gate' ? Gate(p, s.where.index, was.startsWith('look:')) : s.where.screen === 'look' ? Look(p, s.where.index) : s.where.screen === 'planet' ? Planet : Czechia);
    } else if (!away && K.scene && K.scene.sync) K.scene.sync(s);
    if (bagUi && bagUi.el.isConnected) bagUi.count();
    waiting.hidden = s.ready;
    waiting.textContent = `Čekám na ${heroName(mate())}. Hraje se ve dvou, každý na svém telefonu.`;
  }
  // The bar along the top of the globe and the map of Czechia: the album, saving, and who is playing.
  // up: the way to the next map out or in, up in the bar, never over the map ({ label, go, first: before the name, glow })
  function menu(name, up) {
    bagButton();
    const link = up ? `<button data-up${up.glow ? ' class="go"' : ''}>${esc(up.label)}</button>` : '', title = `<b>${esc(name)}</b>`;
    const bar = add(`<div class="bar"><span>${up && up.first ? link + title : title + link}</span><span><button data-go="album">Album</button><button data-go="save">Uložit</button><button data-go="title">${esc(heroName())}</button></span></div>`);
    bar.addEventListener('click', (e) => {
      if (up && e.target.closest('[data-up]')) return up.go();
      const b = e.target.closest('[data-go]'); if (!b) return;
      beep(520);
      if (b.dataset.go === 'title') return toTitle();
      away = true; go(b.dataset.go === 'album' ? Album : Saves);
    });
  }
  const backToMap = () => { away = false; shown = null; route(); };
  function toTitle(note) { Net.leave(); shown = null; away = false; waiting.hidden = true; save.who = null; write(); Title.note = note || ''; go(Title); }
  Net.hear.state = route;
  Net.hear.fx = (m) => { if (K.scene && K.scene.fx) K.scene.fx(m); };
  Net.hear.taken = () => toTitle('Tuhle postavu už hraje někdo jiný.');

  // ---- title: the logo, and who is playing ----
  const Title = {
    t: 0, note: '', timers: [], hop: null,       // hop: the one whose name was tapped, and when: a cheer before joining
    enter() {
      this.hop = null;
      add(`<div class="logo">${esc(WORLD.title).replace(' a ', '<br>a ')}<small>${esc(WORLD.subtitle)}</small>${(WORLD.credits || []).length ? `<small class="credits">${WORLD.credits.map(esc).join('<br>')}</small>` : ''}</div>`);
      if (INSPECT) add('<p class="tip up">Zkušební verze: hraješ sám a všechno je odemčené.</p>');
      else if (OPEN) add('<p class="tip up">Verze v2: hrajete spolu a všechno je odemčené.</p>');
      const pick = add(`<div class="pick"><p>${esc(this.note || (INSPECT ? 'Za koho hraješ?' : 'Kdo hraje?'))}</p><div>
        <button class="btn red" data-who="ken">${face('ken', 3)}${esc(WORLD.heroes.ken.name)}</button>
        <button class="btn pink" data-who="kel">${face('kel', 3)}${esc(WORLD.heroes.kel.name)}</button></div></div>`);
      // The tapped hero jumps for joy at once (0.4 s), then the game connects.
      pick.addEventListener('click', (e) => {
        const b = e.target.closest('[data-who]'); if (!b || this.hop) return;
        beep(520, 660); this.hop = { who: b.dataset.who, at: this.t };
        this.timers.push(setTimeout(() => { if (K.scene === Title) this.join(b.dataset.who); }, 400));
      });
      draft('title');
      let back = ''; try { back = sessionStorage.getItem('kk-rejoin') || ''; sessionStorage.removeItem('kk-rejoin'); } catch (e) { /* no storage */ }
      if (back === 'ken' || back === 'kel') this.timers.push(setTimeout(() => { if (K.scene === Title) this.join(back); }, 300));   // back after loading a newer game
    },
    // Take a seat in the room. The server may be asleep, so say so rather than look broken.
    join(w) {
      save.who = w; write(); this.note = '';
      const pick = K.ui.querySelector('.pick'); pick.innerHTML = '<p>Připojuji…</p>';
      Net.join(w);
      this.timers = [setTimeout(() => { if (!st() && pick.isConnected) pick.innerHTML = '<p>Budím hru. Může to trvat až minutu…</p>'; }, 6000),
        setTimeout(() => { if (!st() && K.scene === Title) toTitle('Nejde se připojit. Zkus to znovu.'); }, 75000)];
    },
    leave() { this.timers.forEach(clearTimeout); },
    update(dt) { this.t += dt; },
    // Up on the terrace wall, clear of the buttons: the two of them resting with the stick and the bunny, breathing out
    // of step; every 4 s one of them (in turn) jumps for joy, and a tapped name makes that one jump.
    draw() {
      K.background('title', 0, { sky: '#1B2A5C', far: '#3A2F5B', far2: '#4A3B6B', ground: '#3A2F33', line: '#5B4A4E' });
      const t = this.t, h = this.hop, turn = (t - 2) % 4, whose = Math.floor((t - 2) / 4) % 2 ? 'kel' : 'ken';
      [['ken', 64, false, 0], ['kel', 128, true, 0.3]].forEach(([w, x, flip, lag]) => {
        // a tapped name's hop; or this one's turn, which a tap on the other name lets finish (it began before the tap)
        const mine = h && h.who === w, len = mine ? 0.4 : 0.5, u = mine ? t - h.at : t > 2 && whose === w && (!h || t - turn <= h.at) ? turn : -1;
        if (u >= 0 && u < len) { gearAtFeet(w, x, 210, flip); K.hero(w, x, 210 - Math.round(Math.sin((u / len) * Math.PI) * (mine ? 5 : 4)), 'cheer', t, flip); }
        else K.hero(w, x, 210, K.pose(w, 'idle', 'cheer'), K.loop(t + lag, 1.5), flip);
      });
    },
  };

  // ---- the planet: drag to spin it, tap a pin to travel ----
  // The world picture (384 x 192, the whole Earth laid flat) is wrapped around a ball. Pins sit at [x, y] on that picture.
  const Planet = (() => {
    const R = 84, CX = 96, CY = 150, TW = 384, TH = 192, D = 2 * R + 3, MID = R + 1, TAU = Math.PI * 2;
    const disc = document.createElement('canvas'); disc.width = disc.height = D;
    const dctx = disc.getContext('2d'), out = dctx.createImageData(D, D);
    // For every pixel of the ball: where it sits in the picture buffer, which row of the skin it shows, how far round
    // from the middle it is, and how brightly it is lit (three flat steps, from the upper left).
    const at = [], rows = [], lons = [], shades = [];
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
      const nx = (x - MID) / R, ny = (y - MID) / R, d = nx * nx + ny * ny, i = (y * D + x) * 4;
      if (d > 1) { if (d <= (1 + 1.5 / R) ** 2) out.data.set([191, 230, 255, 255], i); continue; }     // a thin rim of air
      const nz = Math.sqrt(1 - d), light = -0.45 * nx - 0.45 * ny + 0.77 * nz;
      at.push(i); rows.push(clamp(Math.floor((0.5 - Math.asin(-ny) / Math.PI) * TH), 0, TH - 1)); lons.push(Math.atan2(nx, nz));
      shades.push(light < 0.28 ? 0.62 : light < 0.55 ? 0.82 : 1);
    }
    let skin = null, real = false, drawn = null;
    function makeSkin() {
      const c = document.createElement('canvas'); c.width = TW; c.height = TH;
      const g = c.getContext('2d'), img = K.picture(WORLD.planet.bg);
      if (!img) return;                                      // the world map is still on its way
      g.drawImage(img, 0, 0, TW, TH); real = true;
      skin = g.getImageData(0, 0, TW, TH).data; drawn = null;
    }
    function paint(rot) {
      const o = out.data, shift = rot / TAU + 0.5;
      for (let k = 0; k < at.length; k++) {
        let u = (lons[k] / TAU + shift) % 1; if (u < 0) u += 1;
        const s = (rows[k] * TW + (Math.floor(u * TW) % TW)) * 4, i = at[k], f = shades[k];
        o[i] = skin[s] * f; o[i + 1] = skin[s + 1] * f; o[i + 2] = skin[s + 2] * f; o[i + 3] = 255;
      }
      dctx.putImageData(out, 0, 0); drawn = rot;
    }
    const lonOf = (pin) => (pin.at[0] / TW - 0.5) * TAU;       // how far round the ball a pin sits
    // Where a pin is on the screen right now, and whether it is on the side facing us.
    const spot = (pin, rot) => {
      const lat = (0.5 - pin.at[1] / TH) * Math.PI, dl = lonOf(pin) - rot, z = Math.cos(lat) * Math.cos(dl);
      return { x: Math.round(CX + Math.cos(lat) * Math.sin(dl) * R), y: Math.round(CY - Math.sin(lat) * R), seen: z > 0.18 };
    };
    const stars = (() => { const r = K.rng(11); return Array.from({ length: 46 }, () => [Math.floor(r() * W), 22 + Math.floor(r() * (H - 22)), r() * 6]); })();
    let rot = 0, aim = null, t = 0;
    const TIP = 'Otoč planetou. Klepni na místo.';
    const toCzechia = () => { beep(660, 520); Net.send({ type: 'zoom', to: 'map' }); };
    const say = (text) => { const tip = K.ui.querySelector('.tip'); if (tip) tip.textContent = text; };
    return {
      get rot() { return rot; }, set rot(v) { rot = v; aim = null; },
      where(i) { return spot(pins[i], rot); },
      enter() {
        menu('Svět', { label: '< Česko', go: toCzechia, first: true });
        add(`<p class="tip up">${TIP}</p>`);
        const lead = pins.find((pin) => pinState(pin) === 'todo') || pins[0];
        aim = lonOf(lead); rot = aim - 1;                          // spin round to the next place to save
        if (!real) makeSkin();
        draft(WORLD.planet.bg);
      },
      move(x, y, dx) { rot -= dx / R; aim = null; },
      // A pin opens its map: Czechia's, or a region's with every level on it. The rest open later.
      tap(x, y) {
        let hit = null, best = 14;
        for (const pin of pins) { const p = spot(pin, rot), d = Math.hypot(p.x - x, p.y - 6 - y); if (p.seen && d < best) { best = d; hit = pin; } }
        if (!hit) return;
        if (hit.map) return toCzechia();
        const state = pinState(hit), l = later(hit)[0];
        if (state === 'soon') { beep(180); return say(l ? `${fullName(l)} se teprve otevře.` : 'Tohle místo se teprve otevře.'); }
        if (state === 'locked') { beep(180); return say('Nejdřív dokonči předchozí místo.'); }
        beep(660, 520); Net.send({ type: 'zoom', to: hit.region });
      },
      update(dt) {
        t += dt;
        if (aim !== null) { rot += (aim - rot) * Math.min(1, dt * 4); if (Math.abs(aim - rot) < 0.003) { rot = aim; aim = null; } }
        if (!real && K.picture(WORLD.planet.bg)) makeSkin();
      },
      draw() {
        if (!real) return K.background(WORLD.planet.bg);                // the world map is still on its way: only the loading dots
        rect(0, 0, W, H, '#1A1B36');
        for (const [x, y, ph] of stars) if (Math.sin(t * 1.5 + ph) > -0.6) rect(x, y, 1, 1, '#FFF8E7');
        if (drawn !== rot) paint(rot);
        ctx.drawImage(disc, CX - MID, CY - MID);
        for (const pin of pins) {
          const p = spot(pin, rot); if (!p.seen) continue;
          const state = pinState(pin), bob = state === 'todo' ? Math.round(Math.sin(t * 5) * 2) : 0, lit = state === 'todo' || state === 'done';
          const col = state === 'done' ? '#1FA463' : state === 'todo' ? '#CC2233' : '#7A6F6A';
          if (behind(pin).length + later(pin).length > 1) { rect(p.x - 2, p.y - 18 + bob, 12, 12, INK); rect(p.x - 1, p.y - 17 + bob, 10, 10, col); }   // a second head behind: several places here
          rect(p.x - 1, p.y - 2, 2, 8, INK);
          rect(p.x - 6, p.y - 14 + bob, 12, 12, INK);
          rect(p.x - 5, p.y - 13 + bob, 10, 10, col);
          rect(p.x - 2, p.y - 10 + bob, 4, 4, lit ? '#FFD43A' : '#B8ADA6');
        }
      },
    };
  })();

  // ---- Czechia close up: Prague under the glass, and the places outside it. "Svět" zooms out to the planet. ----
  const Czechia = (() => {
    const M = WORLD.map, laterOf = (pin) => (WORLD.later || []).find((p) => p.id === pin.later);
    const state = (pin) => (pin.region ? regionState(pin.region) : 'soon');
    const allDone = () => M.pins.every((pin) => !pin.region || ['done', 'soon'].includes(regionState(pin.region)));   // a place still to open does not count
    const TIP = 'Klepni na místo na mapě.';
    // A place that opens on a set day (`opens`, on the place still to come or on its region): its pin counts down to
    // that moment, and one that opens at Christmas (`xmas`) is a Christmas tree till Tři králové. In the version for
    // trying levels out, a region is open already.
    const timed = (pin) => { const o = pin.region ? WORLD.regions[pin.region] : laterOf(pin); return o && o.opens ? o : null; };
    const counting = (pin) => { const o = timed(pin); return !!o && untilOpen(o) > 0 && !(pin.region && OPEN); };
    const festive = (pin) => { const o = timed(pin); return !!o && !!o.xmas && untilOpen(o) > -XMAS_AFTER; };
    const opened = () => M.pins.map((pin) => `${counting(pin) ? 0 : 1}${festive(pin) ? 1 : 0}`).join(',');   // redrawn when either changes
    let t = 0, wait = null, waitText = '', was = '';                              // wait: the place whose countdown the tip is showing
    const say = (text) => { const tip = K.ui.querySelector('.tip'); if (tip) tip.textContent = text; };
    const waitSay = (o) => `${o.name} se otevře ${o.xmas ? 'na Boží hod ráno' : 'už brzy'}. ${longWait(untilOpen(o))}`.trim();
    function pick(pin) {
      wait = null;
      if (counting(pin)) { beep(784, 988); wait = timed(pin); waitText = waitSay(wait); return say(waitText); }
      if (!pin.region || state(pin) === 'soon') { beep(180); return say(`${fullName(pin.region ? WORLD.regions[pin.region] : laterOf(pin))} se teprve otevře.`); }
      if (state(pin) === 'locked') { beep(180); return say('Nejdřív dokonči předchozí místo.'); }
      beep(660, 520); Net.send({ type: 'zoom', to: pin.region });
    }
    return {
      where(id) { const pin = M.pins.find((q) => (q.region || q.later) === id); return { x: pin.at[0], y: pin.at[1] }; },
      enter() {
        t = 0; wait = null; was = opened();
        menu(M.name, { label: 'Svět >', glow: allDone(), go: () => { beep(520, 660); Net.send({ type: 'zoom', to: 'planet' }); } });
        for (const pin of M.pins) {
          const o = timed(pin), name = pin.region ? WORLD.regions[pin.region].name : laterOf(pin).name;
          const count = counting(pin) ? shortWait(untilOpen(o)) : o && !pin.region ? 'už brzy' : '';   // past its day with nothing built yet: soon
          add(`<button class="pin ${pin.label || 'below'} ${state(pin)}${festive(pin) ? ' xmas' : ''}" data-id="${pin.region || pin.later}" style="${pinAt(pin.at)}">${esc(name)}${count ? `<span class="st">${esc(count)}</span>` : ''}</button>`).addEventListener('click', () => pick(pin));
        }
        add(`<p class="tip map">${allDone() ? 'Česko máte za sebou. Klepněte na Prahu a hrajte znovu, nebo jeďte do světa.' : TIP}</p>`);
        draft(M.bg);
      },
      tap(x, y) {
        let hit = null, best = 12;
        for (const pin of M.pins) {
          const d = Math.hypot(pin.at[0] - x, pin.at[1] - 8 - y); if (d < best) { best = d; hit = pin; }
          if (!hit && pin.glass && Math.hypot(pin.glass[0] - x, pin.glass[1] - y) < pin.glass[2]) hit = pin;   // anywhere on the magnifying glass
        }
        if (hit) pick(hit);
      },
      update(dt) {
        t += dt; holdPins(M.bg);
        const now = opened();
        if (now !== was) {                                                          // the moment came: the map again, with the place open
          const a = was.split(','), b = now.split(','), pin = M.pins.find((p, k) => a[k][0] === '0' && b[k][0] === '1');
          go(Czechia);
          if (pin && pin.region && state(pin) !== 'soon') { beep(523, 784); say(`${timed(pin).xmas ? 'Veselé Vánoce! ' : ''}Je otevřeno, klepněte na ${WORLD.regions[pin.region].name}.`); }
          return;
        }
        for (const pin of M.pins) {                                                 // the countdown ticks on
          if (!counting(pin)) continue;
          const el = K.ui.querySelector(`.pin[data-id="${pin.region || pin.later}"] .st`), text = shortWait(untilOpen(timed(pin)));
          if (el && el.textContent !== text) el.textContent = text;
        }
        if (wait) { const text = waitSay(wait), tip = K.ui.querySelector('.tip'); if (!tip || tip.textContent !== waitText) wait = null; else if (text !== waitText) { waitText = text; tip.textContent = text; } }
      },
      draw() { zoomIn(t, () => { K.background(M.bg, 0, PAPER); if (K.picture(M.bg)) for (const pin of M.pins) (festive(pin) ? xmasTree : flag)(pin.at[0], pin.at[1], state(pin), t); }); },
    };
  })();

  // ---- a region's map (Praha, Austrálie): every level is a pin where it happens. Tap one to play it. ----
  const Region = (id) => {
    const R = WORLD.regions[id], up = R.up === 'map' ? WORLD.map.name : 'Svět';
    const pins = [...inRegion(id).flatMap((p) => p.scenes.map((sc, i) => ({ key: `${p.id}:${i}`, p, i, sc, at: sc.at, label: sc.label }))),
      ...(R.later || []).map((l) => ({ key: l.id, soon: (WORLD.later || []).find((x) => x.id === l.id), at: l.at, label: l.label }))];
    const state = (pin) => (pin.soon ? 'soon' : levelState(pin.p, pin.i));
    // A level not reached yet keeps its name to itself, like the rest of the story.
    const name = (pin) => (pin.soon ? pin.soon.name : state(pin) === 'locked' || state(pin) === 'soon' ? '???' : pin.sc.name);   // the new level, even at its lock, has its name
    let t = 0, tip = null;
    const say = (text) => { if (tip) tip.textContent = text; };
    function pick(pin) {
      const st8 = state(pin);
      if (st8 === 'soon') { beep(180); return say(pin.soon ? `${fullName(pin.soon)} se teprve otevře.` : 'Tohle místo se teprve otevře.'); }   // a place to come, or a level of a place that opens on its day
      if (st8 === 'locked') { beep(180); return say('Tam se dostanete později. Nejdřív to, co svítí červeně.'); }
      if (st8 === 'gate') { beep(520, 660); return Net.send({ type: 'gate', place: pin.p.id, index: pin.i }); }      // to its lock: a thing from the bag opens it
      if (!st().ready) { beep(180); return say(`Čekám na ${heroName(mate())}.`); }
      beep(520, 780); Net.send({ type: 'play', place: pin.p.id, index: pin.i });
    }
    function labels() {
      K.ui.querySelectorAll('.pin').forEach((el) => el.remove());
      const best = (st() && st().save.stars) || {};                                       // stars next to the levels won, the best each time
      for (const pin of pins) add(`<button class="pin ${pin.label || 'below'} ${state(pin)}" data-id="${pin.key}" style="${pinAt(pin.at)}">${esc(name(pin))}${state(pin) === 'done' && best[pin.key] ? `<b class="st">${starText(best[pin.key])}</b>` : ''}</button>`).addEventListener('click', () => pick(pin));
    }
    return {
      where(key) { const pin = pins.find((q) => q.key === key); return { x: pin.at[0], y: pin.at[1] }; },
      enter() {
        t = 0;
        const bar = add(`<div class="bar"><button data-back>&lt; ${esc(up)}</button><span>${esc(R.name)}</span></div>`);
        bar.querySelector('[data-back]').addEventListener('click', () => { beep(440); Net.send({ type: 'back' }); });
        bagButton();
        const done = inRegion(id).every((p) => progress(p).done);
        tip = add(`<p class="tip map">${INSPECT ? 'Zkušební verze: všechno je odemčené.' : OPEN ? 'Verze v2: všechno je odemčené.' : done ? 'Tady je hotovo! Zahrát si můžete cokoli znovu.' : 'Klepni na místo, které svítí červeně.'}</p>`);
        labels();
        draft(R.bg);
      },
      sync() { labels(); },
      tap(x, y) {
        let hit = null, best = 12;
        for (const pin of pins) { const d = Math.hypot(pin.at[0] - x, pin.at[1] - 8 - y); if (d < best) { best = d; hit = pin; } }
        if (hit) pick(hit);
      },
      update(dt) { t += dt; holdPins(R.bg); },
      draw() { zoomIn(t, () => { K.background(R.bg, 0, PAPER); if (K.picture(R.bg)) for (const pin of pins) flag(pin.at[0], pin.at[1], state(pin), t); }); },
    };
  };

  // ---- playing one scene: the story lines, then the game, then on to the next. The room says which part is on. ----
  const Play = (place, first) => {
    const sc = place.scenes[first.index], who = me();
    let sn = first, was = null, line = -1, box = null, act = null, t = 0, lineAt = 0, go = null, saidAt = 0;   // saidAt: when the line now up appeared
    const nods = { ken: -9, kel: -9 }, heard = {};                    // a hero who taps on (read it) nods: at once on their phone, on the other when the room says so
    // The thing hidden on this level's picture (its scene's `thing.at`), to find while the story is told: a tap on it
    // puts it in the bag (on both phones); a tap anywhere else on the picture looks there (a ring) and the story waits.
    const hid = sc.thing && sc.thing.at ? sc.thing : null, rings = [];
    let gotAt = haveThing(hid ? hid.id : '') ? -1 : 0, bagBtn = null;               // gotAt: when it was found here (0: not yet, -1: had it already)
    let seek = null; const seekAfter = LEVELS.findIndex((l) => l.sc === sc) === 0 ? 4 : 12;   // a word for whoever has not spotted it yet: soon on the very first level, later after that
    // For the story screen (draw): the lines on which a grown-up shows something (their act: Sami holds out his plans,
    // Žofia points at the kerb, Alan plays, Mamka reads out the jobs), and Žofia's line giving out the crane jobs.
    const SHOWS = /^(Navrhl jsem|Seznam máte|V Sydney lidi|Nejdřív zkouška|Trefujte noty|Bubny nechte mně|Naše písnička|Umýt, ostříhat)/;
    const crane = sc.play === 'tower' ? sc.talk.findIndex((l) => /řídit jeřáb/.test(l[1])) : -1;
    // The crane's remote held at the hands (a yellow box, its stick on top, an antenna with a blinking tip, as in the
    // tower game), and Kellyn's button on a post (a grey post, a yellow cap at her hands).
    const remote = (x, y) => {
      x = Math.round(x); y = Math.round(y);
      rect(x - 5, y - 3, 10, 7, INK); rect(x - 4, y - 2, 8, 5, '#FFD43A'); rect(x - 1, y - 4, 2, 1, INK);
      rect(x + 3, y - 7, 1, 4, INK); rect(x + 3, y - 8, 1, 1, Math.floor(t * 3) % 2 ? '#CC2233' : '#FFF8E7');
    };
    const post = (x, y) => { rect(x - 1, y - 14, 2, 14, '#7A6F6A'); rect(x, y - 14, 1, 14, '#5B524E'); rect(x - 4, y - 17, 8, 3, INK); rect(x - 3, y - 17, 6, 2, '#FFD43A'); };
    const speaker = (key) => (key === 'hero' ? heroName() : key ? personName(key) : '');
    function paint() {
      if (sn.phase === 'talk' && (was !== 'talk' || line !== sn.line)) {
        if (box) box.remove();
        const [key, text, about, show] = sc.talk[sn.line], at = sn.line;           // `about`: someone the line tells of, shown with it
        if (!show || !sc.talk[sn.line - 1] || sc.talk[sn.line - 1][3] !== show) lineAt = t;   // the same picture over two lines stays as it is
        saidAt = t;                                                                  // the speaker acts it out (draw), on both phones at once
        if (was === 'talk' && mateHere() && !heard[mate()]) nods[mate()] = t;     // the partner's tap was the one that turned the page
        const said = Array.isArray(text) ? text[mateHere() ? 0 : 1] : text;                 // [with two, alone]
        box = add(`<div class="say">${about ? face(about, 0) : key === 'hero' ? face(who, 0) : key ? face(key, 3) : ''}${key ? `<b>${esc(speaker(key))}</b>` : ''}<p>${esc(said)}</p><i>&gt;</i></div>`);
        box.addEventListener('click', () => { beep(440); nods[who] = t; Net.send({ type: 'next', line: at }); });        // either of them may tap; the line number stops a double tap skipping one
      }
      if (sn.phase === 'talk') for (const w of ['ken', 'kel']) { const r = !!(sn.read && sn.read[w]); if (r && !heard[w] && t - nods[w] > 0.5) nods[w] = t; heard[w] = r; }
      if (box && sn.phase === 'talk') {                                                // read it: wait for the other one to finish reading
        const done = !!(sn.read && sn.read[who]);
        box.classList.toggle('read', done); box.querySelector('i').textContent = done ? `Čeká se na ${heroName(mate())}…` : '>';
      }
      if (sn.phase !== 'talk' && box) { box.remove(); box = null; }
      if (sn.phase === 'stub' && was !== 'stub') {
        const card = add(`<div class="card"><h2>${esc(sc.name)}</h2><p>Tahle část se teprve staví.</p><button class="btn">Dál</button></div>`);
        card.querySelector('button').addEventListener('click', () => { beep(520, 660); Net.send({ type: 'done' }); });
      }
      if (sn.phase === 'play' && !act) act = { run: sc.run && sc.run.mode === 'slalom' ? Slalom : Runner, platform: Platform, drums: Drums, shoot: Shoot, echo: Echo, find: Find, salon: Salon, memory: Memory, rescue: Rescue, tower: Tower, flat: Flat, kitchen: Kitchen, paint: Paint }[sc.play](sc, place, sn);
      if (act) act.sync(sn);
      if (act && (sn.phase === 'won' || sn.phase === 'lost') && was !== sn.phase) act.over(sn.phase === 'won');
      if (sn.phase === 'won' && was !== 'won' && was !== null && sc.thing && sc.thing.win) {          // a thing that comes with the win: off into the bag
        const id = sc.thing.id, at = sc.thing.from || [W / 2, 150];                                 // `from`, `after`: out of someone's hands (Sklep)
        setTimeout(() => { if (K.scene && K.scene.act === act) { beep(784, 988, 1319); intoBag(id, at[0], at[1]); } }, sc.thing.after || 1400);
      }
      const held = K.ui.querySelector('.card.pause');
      if (sn.paused && sn.phase === 'play' && !held) {                                    // paused, by either of them: both see it
        const by = sn.pausedBy && sn.pausedBy !== who && mateHere() ? `${heroName(sn.pausedBy)} dal${sn.pausedBy === 'kel' ? 'a' : ''} pauzu.` : 'Hra stojí.';
        // Up at the top, clear of the middle where the other one may still be tapping away at the game (to jump), with
        // Zpět na mapu small under Hrát dál; and, like the card at the end, deaf for a moment after it appears.
        const card = add(`<div class="card pause top"><h2>Pauza</h2><p>${esc(by)}</p><button class="btn" data-a="resume">Hrát dál</button><button class="btn red" data-a="back">Zpět na mapu</button></div>`);
        const shownAt = Date.now();
        card.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || Date.now() - shownAt < 700) return; beep(520); Net.send({ type: b.dataset.a }); });
      } else if (held && (!sn.paused || sn.phase !== 'play')) held.remove();
      was = sn.phase; line = sn.line;
    }
    // The thing found: it pops and flies into the bag (here, or when the room says the other one found it).
    function found(mine) {
      gotAt = t || 0.01; if (seek) { seek.remove(); seek = null; }
      if (mine) Net.send({ type: 'thing', id: hid.id });
      beep(784, 988, 1319); cheer(`${thingName(hid.id)}!`);
      intoBag(hid.id, hid.at[0], hid.at[1]);
    }
    return {
      music: sc.music,                                                  // the level's own tune, if it has one (world.js)
      enter() {
        const bar = add(`<div class="bar"><button data-back>&lt; ${esc(WORLD.regions[place.region].name)}</button><span>${esc(sc.name)}</span></div>`);
        bar.querySelector('[data-back]').addEventListener('click', () => Net.send({ type: 'back' }));
        if (sn.phase === 'talk') { bagBtn = bagButton(); bagBtn.el.classList.add('up'); }               // up in the corner, clear of the story's box
        draft(sc.bg);
        paint();
      },
      sync(s) {
        sn = s.scene; paint();
        if (bagBtn && sn.phase !== 'talk') { bagBtn.el.remove(); bagBtn = null; }
        if (bagBtn) bagBtn.count();
        if (hid && gotAt === 0 && haveThing(hid.id)) found(false);                      // the other one found it
      },
      fx(m) { if (act && act.fx) act.fx(m); },
      leave() { if (act && act.leave) act.leave(); },                                    // a game with sounds of its own still to come stops them
      get act() { return act; },
      down(x, y, id) { if (act && sn.phase === 'play' && !sn.paused) act.down(x, y, id); },      // games answer the moment a finger lands, not when it lifts
      move(x, y, dx, id) { if (act && act.move && !sn.paused) act.move(x, y, dx, id); },
      up(x, y, tapped, id) { if (act && act.up) act.up(x, y, tapped, id); },                   // always heard, paused or not: whatever is held is let go
      tap(x, y) {
        if (act && act.tap) { if (!sn.paused) act.tap(x, y); return; }
        if (act || !box) return;
        if (hid && gotAt === 0) {                                                       // looking for the thing on the picture
          if (Math.hypot(x - hid.at[0], y - hid.at[1]) < 16) return found(true);
          beep(300); rings.push({ x, y, at: t }); return;
        }
        box.click();
      },
      update(dt) {
        t += dt; if (act && !sn.paused) act.update(dt);                                   // paused: everything stands still
        if (hid && gotAt === 0 && !act && sn.phase === 'talk' && !sc.talk[sn.line][3] && t > seekAfter && !seek) seek = add('<p class="tip up seek">Něco se tu leskne. Najdi to a klepni na to!</p>');
        else if (seek && (act || sn.phase !== 'talk' || sc.talk[sn.line][3])) { seek.remove(); seek = null; }
        K.hush(!!sn.paused && sn.phase === 'play');                                       // and the music goes quiet
        if (act && sn.phase === 'play' && !sn.paused && sc.play !== 'paint') {          // 2, 1, Start! while the game gets going (not for calm painting)
          const c = (sn.startAt - Net.now()) / 1000;
          if (!go) go = add('<p class="go"></p>');
          const text = c > 0 ? String(Math.ceil(c)) : c > -0.6 ? 'Start!' : '';
          if (go.textContent !== text) { go.textContent = text; if (text) beep(text === 'Start!' ? 880 : 520); }
        } else if (go) { go.remove(); go = null; }
      },
      draw() {
        const show = !act && sn.phase === 'talk' && sc.talk[sn.line] && sc.talk[sn.line][3];
        if (show) return memory(show, t - lineAt, t);                         // a picture instead of the scene, for this line of the story
        if (sc.bg && !K.picture(sc.bg)) return K.background(sc.bg);         // the level's picture is still on its way: only the loading dots
        if (act) return act.draw();
        K.background(sc.bg, 0, place.look);
        if (sc.play === 'paint') PAINT.easel(12, 134, 46, 226, PAINT.sketch(sc, 46));          // Malování: the easel waiting, the picture in pencil on it
        if (sc.play === 'flat' && sc.flat.pile) FLAT.pile(sc, sn.seed, t);                   // the cellar: the heap already there, and the hand in the door
        const ski = sc.run && sc.run.skin === 'ski';                            // the ski run: its piste here too, where the two stand (a little further back)
        if (ski) skiSlope((sc.ground || GROUND) - 10, 0);
        if (hid && gotAt === 0) { thingAt(hid.id, hid.at[0], hid.at[1], hid.px || 12); glint(hid.at[0] + 4, hid.at[1] - 5, t + 0.7, t > 10 ? 1.4 : 2.6); }   // the longer they look, the more it twinkles
        for (const r of rings) { const u = (t - r.at) / 0.4; if (u < 1) { const k = Math.round(4 + u * 8); ctx.strokeStyle = `rgba(255,248,231,${1 - u})`; ctx.lineWidth = 1; ctx.strokeRect(Math.round(r.x - k) + 0.5, Math.round(r.y - k) + 0.5, 2 * k, 2 * k); } }
        const gy = (sc.ground || GROUND) - 10;                                // a little further back, clear of the speech box
        const rock = sc.play === 'rescue' && sc.rescue.land;
        // Every new line (the room's, so both phones at once): a grown-up who speaks faces us ('front'), bobbing 1 px every
        // 120 ms for 0.8 s, and on a line that shows something does their act for 0.4 s; the other grown-up turns to them.
        const said = sn.phase === 'talk' && sc.talk[sn.line], key = said ? said[0] : '', u = t - saidAt, cast = sc.cast || [], speaks = cast.indexOf(key);
        cast.forEach((id, i) => {
          if (rock) return K.figure(id, rock.x - 10 + i * 20, rock.y - 4 - Math.round(Math.abs(Math.sin(t * 4 + i * 1.7)) * 3), 'cheer', t, true, 0.31);
          const x = 146 + i * 26, talking = i === speaks, bob = talking && u < 0.8 ? Math.floor(u / 0.12) % 2 : 0;
          K.figure(id, x, gy - bob, talking ? (u < 0.4 && SHOWS.test(said[1]) ? 'act' : 'front') : 'stand', t, speaks < 0 || talking || 146 + speaks * 26 < x);
        });
        // The two of them come in from the left as the scene opens (with the stick and the bunny where they play with
        // them, on the board at sea), land with a squash, and rest, breathing out of step; at a line of theirs they
        // jump for joy. In Sydney, once Žofia has given out the jobs, Kendrick holds the crane's remote and Kellyn
        // stands by her button (alone: the remote).
        const board = sc.run && sc.run.board && K.has('aussie', 'surfboard'), gear = ['platform', 'shoot', 'find'].includes(sc.play);
        const e = Math.min(1, t / 1.2), came = 1 - (1 - e) * (1 - e), on = e < 1, landed = t - 1.2, joy = t - Math.max(saidAt, 1.26);    // walking in from the left as the scene opens
        const at = (x) => Math.round(-26 + (x + 26) * came), jobs = crane >= 0 && said && sn.line >= crane;
        const kid = (w, x, lag) => {
          let pose = K.pose(w, gear ? 'idle' : 'stand', 'stand'), f = K.loop(t + lag, 1.5), y = ski ? slopeY(gy, x) : gy, squash = !on && landed < 0.06;
          const n = t - nods[w];
          if (on) { pose = board || ski ? 'surf' : gear ? K.pose(w, 'carry', 'run') : 'run'; f = (x + 26) / 90; }   // a step every 10 px: no running on the spot as they slow down
          else if (key === 'hero' && joy >= 0 && joy < 0.5) { pose = 'cheer'; f = 0; y -= Math.round(Math.sin((joy / 0.5) * Math.PI) * 3); }
          else if (n < 0.05) squash = true;                                                                // the nod (read it, on we go): a dip,
          else if (n < 0.3) y -= Math.round(Math.sin(((n - 0.05) / 0.25) * Math.PI) * 4);                    // then a hop
          if (board) K.figure('aussie', x - 2, gy + 4, 'surfboard', 0, true, 0.48);
          if (ski) { const fy = slopeY(gy, x); skiGear(w, x - 2, fy, false, 26); if (pose === 'surf') skiPoles(w, x, fy, 'surf', 1, 1); }
          if (gear && pose === 'cheer') gearAtFeet(w, x, gy, false);
          if (squash) { ctx.save(); ctx.translate(x, y); ctx.scale(1.08, 0.92); K.hero(w, 0, 0, pose, f); ctx.restore(); }   // the landing squash, the nod's dip
          else K.hero(w, x, y, pose, f);
          if (!jobs) return;
          const up = pose === 'cheer', p = K.hand(w, up ? 'cheer' : 'stand', 1), sx = squash ? 1.08 : 1, sy = squash ? 0.92 : 1;
          if (w === (mateHere() ? 'ken' : who)) remote(x + p.x * sx + (up ? 5 : 0), y + p.y * sy - (up ? 3 : 0));   // waved up high: held by its corner, clear of the face
          else if (sc.tower && sc.tower.officers) tray(x + p.x * sx, y + p.y * sy);   // at the pergola: Kellyn's tray of coffee and baklava
          else post(x + 13, gy);
        };
        if (mateHere()) kid(mate(), at(98), 0.3);
        kid(who, at(56), 0);
      },
    };
  };

  // Pictures that go with a line of the story instead of the scene, like a short film. The past is shown in the
  // brown tones of an old photograph: praděda Václav is remembered, not met.
  function oldPhoto(x, y, w, h) {                                     // brown tones and darker edges over what is drawn there
    ctx.save();
    ctx.globalCompositeOperation = 'color'; rect(x, y, w, h, 'rgb(150,112,72)');
    ctx.globalCompositeOperation = 'multiply'; rect(x, y, w, h, 'rgb(255,238,210)');
    ctx.restore();
    for (let i = 0; i < 6; i++) { const a = 0.07 * (6 - i); rect(x + i, y + i, w - 2 * i, 1, `rgba(43,31,26,${a})`); rect(x + i, y + h - 1 - i, w - 2 * i, 1, `rgba(43,31,26,${a})`); rect(x + i, y + i, 1, h - 2 * i, `rgba(43,31,26,${a})`); rect(x + w - 1 - i, y + i, 1, h - 2 * i, `rgba(43,31,26,${a})`); }
  }
  function memory(kind, u, t) {
    if (kitchenFilm(kind, u, t)) return;                                 // the great-grandmothers, remembered (see Kitchen)
    const wait = { ship: 'australia-sea', travellers: 'australia-beach' }[kind];
    if (wait && !K.picture(wait)) return K.background(wait);           // its picture is still on its way: only the loading dots
    if (kind === 'ship') {                                              // the refugee ship crossing the ocean after the war
      K.background('australia-sea', u * 18, WORLD.places.find((p) => p.id === 'australia').look, true);
      const x = 18 + u * 9, y = 203 + Math.round(Math.sin(u * 2.2));
      for (let k = 0; k < 4; k++) { const f = (u * 0.7 + k / 4) % 1; if (K.has('voyage', 'smoke')) K.figure('voyage', x - 4 - f * 26, y - 28 - f * 26, 'smoke', 0, false, 0.28 + f * 0.25); }
      if (K.has('voyage', 'ship')) K.figure('voyage', x, y, 'ship', 0, false, 0.5);
      for (let i = 0; i < 2; i++) { const gx = ((u * 26 + i * 110) % 250) - 30; if (K.has('voyage', 'gull1')) K.figure('voyage', gx, 92 + i * 26 + Math.round(Math.sin(u * 3 + i) * 4), Math.floor(u * 4 + i) % 2 ? 'gull1' : 'gull2', 0, false, 0.32); }
      oldPhoto(0, 0, W, H);
    } else if (kind === 'photo') {                                      // his photograph, with Filip, his little dog
      rect(0, 0, W, H, '#3A2F33');
      for (let y = 30; y < H; y += 14) rect(0, y, W, 1, 'rgba(255,248,231,.04)');
      const a = Math.min(1, u / 0.9), fx = 36, fy = 44, fw = 120, fh = 156;
      ctx.save(); ctx.globalAlpha = a;
      rect(fx - 6, fy - 6, fw + 12, fh + 12, '#6E4A2A'); rect(fx - 4, fy - 4, fw + 8, fh + 8, '#9A6B3C'); rect(fx - 1, fy - 1, fw + 2, fh + 2, '#5A3B20');
      rect(fx, fy, fw, fh, '#E9D8B4');
      rect(fx, fy + fh - 34, fw, 34, '#CDB894');                       // the ground in the photo
      if (K.sprites.vaclav) K.figure('vaclav', fx + 48, fy + fh - 8, 'front', 0, false, 0.8);       // a close photograph: bigger than in the game
      if (K.has('dog', 'sit')) K.figure('dog', fx + 94, fy + fh - 8, 'sit', 0, true, 0.48);
      oldPhoto(fx, fy, fw, fh);
      for (const [cx, cy] of [[fx, fy], [fx + fw - 6, fy], [fx, fy + fh - 6], [fx + fw - 6, fy + fh - 6]]) rect(cx, cy, 6, 6, 'rgba(43,31,26,.55)');   // photo corners
      ctx.restore();
    } else if (kind === 'travellers') {                                 // today: two people looking out to sea, seen from behind
      const pl = WORLD.places.find((p) => p.id === 'australia'), gy = 228;
      K.background('australia-beach', 0, pl.look);
      const walk = Math.max(0, 1 - u / 1.4);                            // they walk up to the water's edge
      pl.saves.forEach((sv, i) => { if (K.sprites[sv.id]) K.figure(sv.id, 80 + i * 32, gy + Math.round(walk * 30) - (walk > 0 ? Math.round(Math.abs(Math.sin(u * 8 + i))) : 0), 'back', t); });
    }
  }

  // A level won without picking up its thing (hidden on its picture or lying on its way) while the next level waits for
  // it at its lock: a word on the card, so nobody worries. It is fetched from the lock (Look), not by playing again.
  function leftBehind() {
    const s = st(), p = s && places.find((x) => x.id === s.where.place), sn = s && s.scene, sc = p && sn && p.scenes[sn.index], th = sc && sc.thing;
    if (!th || !(th.at || th.path) || haveThing(th.id)) return '';
    const next = Room.nextOf(WORLD, LEVELS, levelOf(p, sn.index).g);
    return next && states()[next.g] === 'gate' ? `Něco tu zůstalo ležet: ${thingName(th.id)}. Nevadí, ${mateHere() ? 'dojdete' : 'dojdeš'} si pro to.` : '';
  }
  // What every game shares: its own bar in place of the scene's, a line of advice, and the card at the end.
  function stage(barHtml, advice) {
    const hud = add(`<div class="bar hud">${barHtml}</div>`);
    K.ui.firstElementChild.remove();
    // Pause, top left where the other screens have their back button: it stops the game for both of them and offers
    // to carry on or to go back to the map (see Play, which shows the pause for whoever's phone it is).
    const quit = add('<button class="quit" aria-label="Pauza"><i></i><i></i></button>');
    quit.addEventListener('click', () => { beep(440); Net.send({ type: 'pause' }); });
    const tip = add(`<p class="tip">${esc(advice)}</p>`);
    return {
      hud, tip,
      end(won, title, text) {
        tip.remove(); quit.remove(); K.ui.querySelectorAll('.pad, .card.pause').forEach((p) => p.remove());
        const stars = won && st() && st().scene && st().scene.stars, left = won ? leftBehind() : '';   // how well it went, from the room; a thing left behind
        const card = add(`<div class="card"><h2>${esc(title)}</h2>${stars ? `<p class="stars" aria-label="${stars} ${stars === 1 ? 'hvězda' : 'hvězdy'} ze 3">${starText(stars)}</p>` : ''}<p>${esc(text)}</p>${left ? `<p class="left">${esc(left)}</p>` : ''}${won ? '<p class="saved">✓ Uloženo</p>' : ''}<div class="two"><button class="btn" data-a="${won ? 'cont' : 'retry'}">${won ? 'Dál' : 'Znovu'}</button><button class="btn" data-a="map">Mapa</button></div></div>`);   // Dál: straight on to the next level (or its lock)
        const shownAt = Date.now();                                                         // a finger still tapping away at the game does not press Dál by accident
        card.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || Date.now() - shownAt < 700) return; beep(520, 660); Net.send({ type: b.dataset.a === 'map' ? 'back' : b.dataset.a }); });
        beep(...(won ? [520, 660, 780, 1040] : [220, 160]));
      },
    };
  }
  // The buttons along the bottom, the same in every game: moving (◀ ▶, held down) under the left thumb, the main
  // thing to do under the right one, big and yellow. Tapping the picture still works as well.
  // A key is { id, label, side: 'left' | 'right', big, hidden, count, pic, press(), release() }; 'left' and 'right' are
  // arrows; `pic`: a key with a picture instead of a word (see `pic` below).
  // `slide` (the slalom): a thumb slid from ◀ onto ▶ (or back) without lifting turns that way, as rocking it between the
  // two is the whole way to steer there; over ▼ on the way, or off the pad, the arrow it is on stays held. There each
  // finger is followed (`fingers`: the key it is on now), and a key lets go only when no finger is on it any more.
  function pad(keys, look, slide) {
    const html = (k) => `<button class="key${k.big ? ' big' : ''}" data-k="${k.id}"${k.hidden ? ' hidden' : ''}>${k.id === 'left' || k.id === 'right' || k.id === 'duck' ? `<i class="arrow ${k.id}"></i>` : k.pic ? '<span></span>' : `<span>${esc(k.label)}</span>`}${k.count !== undefined ? '<b></b>' : ''}</button>`;
    const el = add(`<div class="pad${look ? ' ' + look : ''}"><div>${keys.filter((k) => k.side === 'left').map(html).join('')}</div><div>${keys.filter((k) => k.side !== 'left').map(html).join('')}</div></div>`);
    const btn = (id) => el.querySelector(`[data-k="${id}"]`);
    const fingers = new Map(), arrows = keys.filter((k) => k.id === 'left' || k.id === 'right');
    const lift = (k) => { const b = btn(k.id); if (!b.classList.contains('on') || (slide && [...fingers.values()].includes(k))) return; b.classList.remove('on'); if (k.release) k.release(); };
    for (const k of keys) {
      const b = btn(k.id);
      const off = slide ? (e) => { const now = fingers.get(e.pointerId); if (!now) return; fingers.delete(e.pointerId); lift(now); } : () => lift(k);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation(); if (b.disabled || (st() && st().scene && st().scene.paused)) return;
        if (slide) fingers.set(e.pointerId, k);
        b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (x) { /* not every browser */ }
        if (k.press) k.press();
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
      if (slide && arrows.includes(k)) b.addEventListener('pointermove', (e) => {
        const now = fingers.get(e.pointerId); if (!now || !arrows.includes(now)) return;
        const under = document.elementFromPoint(e.clientX, e.clientY), to = under && under.closest ? under.closest('.key') : null;
        const k2 = to && el.contains(to) && !to.disabled ? arrows.find((q) => q.id === to.dataset.k && q !== now) : null;
        if (!k2) return;
        fingers.set(e.pointerId, k2); lift(now);
        if (!to.classList.contains('on')) { to.classList.add('on'); if (k2.press) k2.press(); }
      });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      // iPhones: a finger held on a button must not bring up the magnifier, select text or zoom in. Cancelling the
      // touch stops all of that; the pointer events the buttons work by still arrive.
      b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    }
    return {
      show(id, yes) { btn(id).hidden = !yes; },
      enable(id, yes) { btn(id).disabled = !yes; },
      label(id, text) { btn(id).querySelector('span').textContent = text; },
      count(id, n) { const b = btn(id).querySelector('b'); if (b) b.textContent = n; },
      mark(id, yes) { const b = btn(id); if (b) b.classList.toggle('ready', !!yes); },
      pic(id, el) { const sp = btn(id) && btn(id).querySelector('span'); if (sp) sp.replaceChildren(el); },   // the key's picture (a canvas)
    };
  }
  const hearts = (el, n, max) => { el.innerHTML = Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''); };
  // Stand-in pictures of the things you can pick up, about 12 pixels across, centred on (x, y).
  function item(kind, x, y, twinkle) {
    x = Math.round(x); y = Math.round(y);
    if (twinkle !== undefined) for (let k = 0; k < 4; k++) {                              // something to grab: it twinkles
      const a = k / 4 * Math.PI * 2 + twinkle * 2, r = 11 + Math.sin(twinkle * 6 + k) * 2;
      if (Math.sin(twinkle * 9 + k * 2) > -0.3) rect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 1, 2, 2, k % 2 ? '#FFF1A8' : '#FFD43A');
    }
    const art = WORLD.items[kind] && WORLD.items[kind].art;
    if (art && K.has(art[0], art[1])) { const sp = K.sprites[art[0]]; return K.figure(art[0], x, y + 7, art[1], 0, false, 14 / Math.max(sp.w, sp.h) * 1.15); }
    if (kind === 'drumstick') { for (let i = 0; i < 8; i++) rect(x - 5 + i, y + 3 - i, 2, 2, '#B98850'); rect(x + 2, y - 6, 4, 4, '#8A5A2B'); }
    else { rect(x - 5, y - 4, 10, 3, '#D2A064'); rect(x - 5, y - 4, 3, 9, '#D2A064'); rect(x + 2, y - 4, 3, 3, '#CC2233'); rect(x - 5, y + 2, 3, 3, '#CC2233'); }
  }

  // ---- the ski run: a skin of the surf (world.js run.skin 'ski'), down Klínovec ----
  // The piste falls to the right, `tilt` px down per px across, crossing the run's ground line at x = `at` (where the
  // front skier stands), so the jump and the hit rule stay the surf's. The picture goes by slowly, once across (Runner).
  const SLOPE = { at: 50, tilt: 0.08 };
  const slopeY = (ground, x) => ground + Math.round((x - SLOPE.at) * SLOPE.tilt);
  const SKI_HANDS = { ken: { surf: [[-20, -19], [16, -20]], jump: [[8, -18]] }, kel: { surf: [[-16, -20], [18, -20]], jump: [[10, -18]] } };   // measured on the pose sheets (engine HANDS has no surf)
  const SKIS = { ken: ['#3E7BD6', '#2E5EA8'], kel: ['#F07CA0', '#C96A80'] };
  // The piste over the bottom of the picture: groomed snow with a white lip, corduroy going by (`off`: how far the run
  // has gone, may be negative in the countdown), orange poles along its edge.
  function skiSlope(ground, off) {
    for (let x = 0; x < W; x += 2) { const y = slopeY(ground, x); rect(x, y - 1, 2, 1, '#FFFFFF'); rect(x, y, 2, H - y, '#F4F8FC'); }
    for (let k = 1; k <= 12; k++) {
      const P = 24, o = (((off * (1 + k * 0.04) + k * 11) % P) + P) % P;        // the nearer lines go by a little faster
      for (let x = -Math.round(o); x < W; x += P) for (let j = 0; j < 12; j += 6) rect(x + j, slopeY(ground, x + j) + k * 7, 6, 1, '#E3ECF6');
    }
    for (let x = 30 - Math.round(((off % 64) + 64) % 64); x < W + 4; x += 64) {
      const y = slopeY(ground, x) - 3;
      for (let r = 0; r < 10; r += 2) rect(x, y - 10 + r, 1, 2, (r >> 1) % 2 ? INK : '#E8742A');
    }
  }
  // Skis `len` long, centred on x (whole px) under feet at `foot`: along the slope, level in the air.
  function skiGear(w, x, foot, air, len) {
    const [c1, c2] = SKIS[w] || SKIS.ken;
    for (const [dx, dy, c] of [[2, -1, c2], [0, 0, c1]]) {                      // the far ski a little ahead and higher, then the near one
      const xa = x - (len >> 1) + dx, at = (xx) => foot + dy + (air ? 0 : Math.round((xx - x) * SLOPE.tilt));
      for (let xx = xa; xx < xa + len; xx += 2) { rect(xx, at(xx), 2, 1, c); rect(xx, at(xx) + 1, 2, 1, INK); }
      const xe = xa + len; rect(xe, at(xe) - 1, 1, 1, c); rect(xe + 1, at(xe) - 2, 1, 1, INK);   // the tip curls up
    }
  }
  // The poles from the hands: planted behind the boots while skiing, tucked back under the arm in the air.
  function skiPoles(w, x, foot, pose, sx, sy) {
    for (const [hx0, hy0] of ((SKI_HANDS[w] || SKI_HANDS.ken)[pose] || [])) {
      const hx = x + Math.round(hx0 * sx), hy = foot + Math.round(hy0 * sy);
      const tx = hx - (pose === 'surf' ? 8 : 16), ty = pose === 'surf' ? foot - 2 : hy + 14, n = Math.max(Math.abs(tx - hx), Math.abs(ty - hy), 1);
      for (let k = 0; k <= n; k++) rect(Math.round(hx + (tx - hx) * k / n), Math.round(hy + (ty - hy) * k / n), 1, 1, '#5B524E');
      rect(tx - 1, ty - 1, 3, 1, INK);                                            // the basket
    }
  }
  // What stands on the slope until its art comes (the 'slope' sheet, P33): x its middle, y the snow under it (crow: its body).
  function skiThing(kind, x, y, t) {
    x = Math.round(x); y = Math.round(y);
    if (kind === 'shadow') return rect(x - 7, y, 14, 2, '#C9D8E8');
    if (kind === 'rock') { rect(x - 7, y - 6, 14, 6, INK); rect(x - 6, y - 7, 11, 1, INK); rect(x - 6, y - 6, 12, 5, '#8A8F9C'); rect(x - 5, y - 6, 6, 2, '#B8BEC6'); rect(x - 4, y - 7, 7, 2, '#FFFFFF'); rect(x + 2, y - 3, 3, 2, '#6E737F'); return; }
    if (kind === 'snowman') {
      rect(x - 6, y - 8, 12, 8, INK); rect(x - 5, y - 7, 10, 7, '#FFFFFF'); rect(x - 4, y - 7, 2, 6, '#E3ECF6');
      rect(x - 4, y - 14, 8, 7, INK); rect(x - 3, y - 13, 6, 5, '#FFFFFF');
      rect(x - 4, y - 17, 8, 3, '#8C5A2B'); rect(x - 3, y - 18, 6, 1, '#8C5A2B');                // a pot for a hat
      rect(x - 2, y - 12, 1, 1, INK); rect(x - 6, y - 11, 3, 1, '#E8742A'); rect(x, y - 5, 1, 1, INK); rect(x, y - 3, 1, 1, INK);   // eye, carrot towards them, buttons
      return;
    }
    if (kind === 'spruce') {
      rect(x - 1, y - 3, 2, 3, '#6E4420');
      for (let i = 0; i < 3; i++) { const wd = 13 - i * 4, ty = y - 7 - i * 4; rect(x - (wd >> 1), ty, wd, 4, '#2F6B3A'); rect(x - (wd >> 1) + 1, ty, wd - 2, 1, '#FFFFFF'); }
      rect(x - 1, y - 17, 2, 2, '#2F6B3A'); rect(x - 1, y - 18, 2, 1, '#FFFFFF');
      return;
    }
    if (kind === 'crow') {                                                      // flies left, flapping
      rect(x - 5, y - 2, 10, 4, '#2B2F38'); rect(x - 8, y - 3, 4, 4, '#2B2F38'); rect(x - 10, y - 2, 2, 1, '#4A4F5C'); rect(x - 7, y - 2, 1, 1, '#FFF8E7'); rect(x + 5, y - 1, 4, 2, '#2B2F38');
      if (Math.floor(t * 6) % 2) rect(x - 3, y - 7, 6, 5, '#3A3F4C'); else rect(x - 3, y + 2, 6, 4, '#3A3F4C');
    }
  }

  // ---- drawn by both runs (Runner and Slalom) ----
  // A fat pixel arrow with a dark rim, its point at (x, y): up (jump), down onto a bar (stay down: `dir` true or
  // 'down'), or sideways ('left', 'right': steer that way).
  function arrow(x, y, dir) {
    if (dir === 'left' || dir === 'right') {
      const s = dir === 'left' ? 1 : -1, col = (c, cc, rim) => rect(x + s * c - rim, y - c - rim, 1 + rim * 2, c * 2 + 1 + rim * 2, cc);
      for (const [cc, rim] of [[INK, 1], ['#FFD43A', 0]]) {
        for (let c = 0; c < 6; c++) col(c, cc, rim);
        rect((dir === 'left' ? x + 6 : x - 10) - rim, y - 2 - rim, 5 + rim * 2, 5 + rim * 2, cc);          // the stem
      }
      return;
    }
    const down = dir === true || dir === 'down', d = down ? -1 : 1, row = (r, c, rim) => rect(x - r - rim, y + d * r - rim, r * 2 + 1 + rim * 2, 1 + rim * 2, c);
    for (const [c, rim] of [[INK, 1], ['#FFD43A', 0]]) {
      for (let r = 0; r < 6; r++) row(r, c, rim);
      rect(x - 2 - rim, (down ? y - 10 : y + 6) - rim, 5 + rim * 2, 5 + rim * 2, c);           // the stem
      if (down) rect(x - 5 - rim, y + 3 - rim, 11 + rim * 2, 2 + rim * 2, c);                 // the bar: down to the water, and stay
    }
  }
  // The boomerang centred on (x, y), at a size, turned by `tilt` (radians); without the art, two sticks.
  function boom(x, y, size, pose, tilt) {
    if (!K.has('aussie', pose)) { rect(x - 5, y - 2, 10, 3, '#D2A064'); rect(x - 5, y - 2, 3, 7, '#D2A064'); return; }
    if (!tilt) return K.figure('aussie', x, y + Math.round(27 * size), pose, 0, false, size);
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); K.figure('aussie', 0, Math.round(27 * size), pose, 0, false, size); ctx.restore();
  }
  // A few twinkling pixels going round (x, y), u seconds in.
  function sparkle(x, y, n, u) {
    for (let j = 0; j < n; j++) {
      const an = j * (6.283 / n) + u * 5, r = 7 + (j % 2) * 2;
      if ((Math.floor(u * 16) + j) % 3) rect(x + Math.round(Math.cos(an) * r), y + Math.round(Math.sin(an) * r), 1, 1, j % 2 ? '#FFFFFF' : '#FFD43A');
    }
  }
  // How many things the partner has passed since this one fell off: three, and they are back.
  function dots(x, y, n) {
    for (let k = 0; k < 3; k++) { rect(x - 8 + k * 6, y, 5, 5, INK); rect(x - 7 + k * 6, y + 1, 3, 3, k < n ? '#FFD43A' : '#7A6F6A'); }
  }

  // ---- the slalom seen from above (world.js run.mode 'slalom', see Slalom): its pictures until art comes ----
  // Screen y grows down the slope; x runs across it. `y` is always the snow (or the water) under a thing, its feet.
  // The optional P38/P39 sheets would replace these; the 'slope' sheet (P33) the four ski things.
  const TOP = {
    snow: '#F4F8FC', cord: '#E3ECF6', track: '#C9D8E8', deep: '#FCFDFF', shade: 'rgba(120,150,190,.35)', grey: '#7A6F6A', sea: '#2C9BD8', swell: '#4FB3E8', deepSea: '#2589C4', seaShade: 'rgba(18,48,92,.35)',
    cloth: { a: '#CC2233', b: '#1F55D6', pink: '#F0448F', blue: '#1F55D6', gold: '#FFD43A', grey: '#7A6F6A', done: '#3DBE5A' },
    dark: { a: '#8E1724', b: '#153C99', pink: '#B82E6B', blue: '#153C99', gold: '#C9971C', grey: '#5B524E', done: '#23863A' },
    buoy: { a: '#FFD43A', b: '#E8742A', pink: '#F0448F', blue: '#3E7BD6', gold: '#F2A900', grey: '#7A6F6A', done: '#3DBE5A' },   // gold: deeper than the yellow buoys
  };
  // A little star with an ink rim, centred on (x, y): the mark of Kendrick's gold gates.
  const STAR = ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];
  function goldStar(x, y, fill) {
    for (const [c, rim] of [[INK, 1], [fill, 0]]) STAR.forEach((row, r) => { for (let k = 0; k < 7; k++) if (row[k] === '#') rect(x - 3 + k - rim, y - 3 + r - rim, 1 + rim * 2, 1 + rim * 2, c); });
  }
  // A filled oval with a rim, centred on (cx, cy), rx across and ry up and down.
  function blob(cx, cy, rx, ry, fill, rim) {
    const w = (r) => Math.round(rx * Math.sqrt(Math.max(0, 1 - (r * r) / (ry * ry))));
    if (rim) for (let r = -ry; r <= ry; r++) rect(cx - w(r) - 1, cy + r, 2 * w(r) + 2, 1, rim);
    for (let r = -ry + 1; r <= ry - 1; r++) rect(cx - w(r), cy + r, 2 * w(r), 1, fill);
  }
  // The groomed piste: corduroy running down it (broken lines every 7 px), going up the screen as they ride down
  // (`scroll`: how far, so that the snow at distance d is at y = y0 + d - scroll), the orange net on poles along its
  // edges, deeper snow and snowy spruces beyond (further off, so a little slower).
  function pisteTop(scroll, y0, e0, e1) {
    rect(-4, 0, W + 8, H, TOP.deep);
    rect(e0, 0, e1 - e0, H, TOP.snow);
    for (let x = e0 + 4, c = 0; x < e1 - 2; x += 7, c++) {
      const P = 23, o = (((y0 - scroll + c * 9) % P) + P) % P;
      for (let y = o - P; y < H; y += P) rect(x, y, 1, 14, TOP.cord);
    }
    const o40 = (((y0 - scroll) % 40) + 40) % 40;
    for (const ex of [e0, e1]) rect(ex, 0, 1, H, '#E3ECF6');
    for (let y = o40 - 40; y < H + 12; y += 40) for (const ex of [e0, e1]) {
      for (let k = 3; k < 38; k += 3) rect(ex, y + k - 8, 1, 1, 'rgba(232,116,42,.6)');     // the net between the poles
      rect(ex, y - 10, 1, 10, '#E8742A'); rect(ex, y - 11, 1, 1, INK); rect(ex - 1, y, 3, 1, '#FFFFFF');
    }
    const o48 = (((y0 - scroll * 0.8) % 48) + 48) % 48;
    for (let y = o48 - 48; y < H + 48; y += 48) { slalomThing('spruce', 2, y, 0); slalomThing('spruce', W - 2, y + 24, 0); }
  }
  // The sea seen from above: swell going by in rows of lighter dashes, drifting a little, darker water between, the
  // sun glinting here and there, and foam along both sides (where the waves break on the sandbanks).
  function seaTop(scroll, y0, e0, e1, t) {
    rect(-4, 0, W + 8, H, TOP.sea);
    const o = (((y0 - scroll) % 24) + 24) % 24;
    for (let y = o - 24, n = Math.floor((scroll - y0) / 24); y < H + 24; y += 24, n++) {
      const dx = ((((n * 13 + t * 5) % 22) + 22) % 22);
      for (let x = -22 + dx; x < W; x += 22) { rect(Math.round(x), y, 7, 1, TOP.swell); rect(Math.round(x) + 11, y + 12, 5, 1, TOP.deepSea); }
      for (let k = 0; k < 3; k++) { const gx = ((n * 53 + k * 71) % 180 + 180) % 180 + 6; if (Math.sin(t * 3 + n + k * 2) > 0.7) rect(gx, y + 6 + k * 4, 1, 1, '#FFFFFF'); }   // a glint
    }
    for (const ex of [e0, e1]) {
      const side = ex < W / 2 ? -1 : 1;
      rect(side < 0 ? -4 : ex + 2, 0, side < 0 ? ex + 2 : W - ex + 2, H, 'rgba(255,255,255,.12)');                 // the shallower water outside
      for (let y = ((o * 2) % 6) - 6; y < H; y += 6) rect(ex + Math.round(Math.sin((y + scroll) * 0.15 + t * 2)), y, 2, 3, 'rgba(255,255,255,.7)');
    }
  }
  // Byron Bay's beach at the end of the surf, the water's edge at y and the sand below it: the shallows, foam washing up
  // and back, wet sand, dry sand, and the lifesavers' red-and-yellow flags to come in between.
  function beachTop(y, t) {
    y = Math.round(y);
    if (y > H + 20) return;
    rect(-4, y - 22, W + 8, 22, 'rgba(150,225,240,.4)');                                        // the shallows over the sand
    const wash = Math.round(Math.sin(t * 1.4) * 3);
    for (let x = -2; x < W + 2; x += 2) {
      const e = y + wash + Math.round(Math.sin(x * 0.09 + t * 1.8) * 2);
      rect(x, e, 2, H - e + 4, '#D9B97A'); rect(x, e + 6, 2, H - e, '#F2D8A0');                    // wet sand, then dry
      rect(x, e - 2, 2, 2, '#FFFFFF'); if ((x >> 1) % 3 === 0) rect(x, e - 4, 2, 1, 'rgba(255,255,255,.7)');   // the foam's edge
    }
    for (let k = 0; k < 40; k++) { const sx = (k * 37) % W, sy = y + 12 + ((k * 23) % 70); if (sy < H) rect(sx, sy, 1, 1, '#C9A766'); }   // a few grains
    for (const fx of [40, 152]) {                                                               // a flag on a pole, half red, half yellow
      const fy = y + 30, wv = Math.round(Math.sin(t * 6 + fx)); if (fy - 22 > H) continue;
      rect(fx - 3, fy - 1, 7, 2, 'rgba(120,90,40,.35)'); rect(fx, fy - 22, 1, 22, INK);
      rect(fx + 1, fy - 22 + wv, 8, 3, '#CC2233'); rect(fx + 1, fy - 19 + wv, 8, 3, '#FFD43A'); rect(fx + 9, fy - 22 + wv, 1, 6, INK);
    }
    rect(92, y + 40, 12, 6, '#3E7BD6'); rect(92, y + 42, 12, 1, '#FFFFFF'); rect(92, y + 44, 12, 1, '#FFFFFF');   // somebody's towel
  }
  // A thing to steer round, its feet at (x, y). `u`: seconds since it was hit or knocked out (undefined: not); `dir`:
  // which way it is going (a fin: -1 left, 1 right).
  //   spruce 26 x 42 (tall), rock 18 x 11, snowman 16 x 26 (a pot for a hat), reef 18 x 30 (tall: a sea stack, foam round it), fin (sprite)
  function slalomThing(kind, x, y, t, u, dir) {
    x = Math.round(x); y = Math.round(y);
    const hit = u !== undefined && u >= 0;
    if (kind === 'spruce') {
      const dx = hit && u < 0.3 ? (Math.floor(u * 30) % 2 ? 1 : -1) : 0;                  // bumped: it shakes
      rect(x - 11, y - 1, 22, 3, TOP.shade);
      rect(x - 1, y - 4, 3, 4, '#6E4420');
      for (const [wd, h, top] of [[26, 12, 15], [20, 11, 24], [14, 10, 32], [8, 9, 39]]) {
        for (let r = 0; r < h; r++) { const ww = Math.round(wd * (0.3 + 0.7 * r / (h - 1))); rect(x + dx - (ww >> 1), y - top + r, ww, 1, r < 2 ? '#FFFFFF' : r % 3 ? '#2F6B3A' : '#285C32'); }
        rect(x + dx - (wd >> 1), y - top + h - 1, wd, 1, '#1F4A28');
      }
      rect(x + dx - 1, y - 42, 2, 3, '#FFFFFF');
      return;
    }
    if (kind === 'rock') {
      const dx = hit && u < 0.3 ? (Math.floor(u * 20) % 2 ? 1 : -1) : 0;
      x += dx; rect(x - 9, y - 1, 18, 3, TOP.shade);
      rect(x - 8, y - 8, 16, 8, INK); rect(x - 9, y - 6, 18, 5, INK); rect(x - 6, y - 10, 12, 2, INK);
      rect(x - 7, y - 7, 14, 6, '#8A8F9C'); rect(x - 8, y - 5, 16, 3, '#8A8F9C'); rect(x - 5, y - 9, 10, 2, '#8A8F9C');
      rect(x - 5, y - 10, 10, 2, '#FFFFFF'); rect(x - 7, y - 8, 9, 1, '#FFFFFF'); rect(x - 6, y - 7, 4, 1, '#FFFFFF');
      rect(x + 2, y - 4, 5, 2, '#6E737F'); rect(x - 7, y - 2, 14, 1, '#6E737F');
      return;
    }
    if (kind === 'snowman') {
      rect(x - 8, y - 1, 16, 3, TOP.shade);
      if (hit) {                                                                              // knocked over: it falls apart
        const v = Math.min(u, 0.5);
        blob(x, y - 3, 8, 3, '#FFFFFF', INK);
        blob(x + 4 + Math.round(v * 16), y - 4, 4, 3, '#FFFFFF', INK);                        // the head rolls off
        rect(x - 7 - Math.round(v * 10), y - 3, 6, 3, '#8C5A2B'); rect(x - 8 - Math.round(v * 10), y - 1, 8, 1, INK);   // and the pot
        rect(x + 1, y - 5, 2, 1, '#E8742A');
        return;
      }
      blob(x, y - 6, 7, 5, '#FFFFFF', INK); rect(x + 2, y - 8, 3, 4, '#E3ECF6');
      blob(x, y - 15, 5, 4, '#FFFFFF', INK); rect(x + 2, y - 16, 2, 2, '#E3ECF6');
      rect(x - 5, y - 20, 10, 1, INK); rect(x - 4, y - 25, 8, 5, INK); rect(x - 3, y - 24, 6, 4, '#8C5A2B'); rect(x - 3, y - 24, 6, 1, '#A87342');   // a pot for a hat
      rect(x - 2, y - 16, 1, 1, INK); rect(x + 1, y - 16, 1, 1, INK); rect(x, y - 14, 1, 2, '#E8742A');          // eyes, and the carrot towards them
      rect(x, y - 8, 1, 1, INK); rect(x, y - 5, 1, 1, INK);
      return;
    }
    if (kind === 'reef') {                                    // a sea stack: a rock pillar standing up out of the sea, too high to jump; the waves break round its foot
      const dx = hit && u < 0.3 ? (Math.floor(u * 20) % 2 ? 1 : -1) : 0;
      blob(x, y - 1, 13, 4, 'rgba(18,48,92,.35)');
      x += dx;
      for (const [l, top, w, h] of [[-9, 12, 18, 11], [-7, 22, 14, 11], [-5, 30, 11, 9]]) {   // three blocks, narrower going up, an ink rim round each
        rect(x + l, y - top, w, h, INK); rect(x + l + 1, y - top + 1, w - 2, h - 2, '#5B6270');
        rect(x + l + 1, y - top + 1, 2, h - 2, '#7E8592'); rect(x + l + w - 3, y - top + 1, 2, h - 2, '#4A505C');   // lit on the left, in shade on the right
      }
      rect(x - 6, y - 17, 5, 1, '#4A505C'); rect(x + 1, y - 7, 6, 1, '#4A505C'); rect(x - 2, y - 26, 4, 1, '#4A505C');   // cracks
      rect(x - 4, y - 29, 9, 2, '#9AA1AD'); rect(x - 3, y - 29, 5, 1, '#C9D2DC');               // wet on top
      for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283 + t * 1.2, r = 1 + Math.sin(t * 3 + k) * 0.12; rect(x + Math.round(Math.cos(a) * 12 * r), y - 2 + Math.round(Math.sin(a) * 4 * r), 2, 1, '#FFFFFF'); }   // the foam going round
      rect(x - 10, y - 2, 20, 1, '#FFFFFF'); rect(x - 8, y - 3, 3, 1, '#BFE8FF'); rect(x + 4, y - 3, 4, 1, '#BFE8FF');   // foam at its foot
      const up = (t * 1.7 + x * 0.13) % 1;                                                       // spray thrown up its side, now and then
      if (Math.sin(t * 2.3 + x) > 0.4) for (let k = 0; k < 5; k++) rect(x - 7 + k * 3 + (k % 2), y - 14 - Math.round(up * 18) - ((k * 5) % 4), 1, 1, '#FFFFFF');
      return;
    }
    if (kind === 'fin') {
      const dive = hit ? Math.min(1, u / 0.4) : 0, way = dir || -1;                            // hit or knocked out: it dives
      if (dive < 1) blob(x - way * 6, y + 2, 13, 3, 'rgba(18,48,92,.4)');                     // the shark under the water, behind its fin
      rect(x - 8, y - 1, 16, 2, TOP.seaShade);
      ctx.save(); ctx.beginPath(); ctx.rect(x - 20, y - 30, 40, 31); ctx.clip();
      if (K.has('aussie', 'fin')) K.figure('aussie', x, y + 1 + Math.round(dive * 16), Math.floor(t * 6) % 2 && K.has('aussie', 'fin2') ? 'fin2' : 'fin', t, way > 0, 0.36);
      else { rect(x - 5, y - 10 + Math.round(dive * 12), 10, 10, INK); rect(x - 4, y - 9 + Math.round(dive * 12), 8, 9, '#8A8F9C'); }
      ctx.restore();
      for (let k = -2; k <= 2; k++) rect(x + k * 3, y + (k % 2 ? 0 : 1), 2, 1, '#FFFFFF');   // the foam where it cuts the water
      rect(x + way * 9, y, 3, 1, '#FFFFFF'); rect(x + way * 12, y + 1, 2, 1, 'rgba(255,255,255,.7)');   // and the bow wave ahead of it
    }
  }
  // A row across the whole width: a fallen trunk (snow along its top) or a breaking wave (a band of foam with curls).
  function rowTop(kind, y, t, e0, e1) {
    y = Math.round(y);
    const x0 = e0 + 7, x1 = e1 - 7;
    if (kind === 'log') {
      rect(x0, y - 1, x1 - x0, 3, TOP.shade);
      rect(x0, y - 8, x1 - x0, 8, INK);
      rect(x0 + 1, y - 7, x1 - x0 - 2, 6, '#8C5A2B'); rect(x0 + 1, y - 3, x1 - x0 - 2, 1, '#6E4420'); rect(x0 + 1, y - 6, x1 - x0 - 2, 1, '#A87342');
      for (let x = x0 + 6; x < x1 - 6; x += 17) rect(x, y - 5, 4, 1, '#6E4420');                // the bark
      for (let x = x0; x < x1; x += 3) rect(x, y - 9 - ((x * 7) % 5 < 2 ? 1 : 0), 3, 2, '#FFFFFF');   // snow along its top
      for (const ex of [x0, x1 - 6]) { rect(ex, y - 8, 6, 8, INK); rect(ex + 1, y - 7, 4, 6, '#D2A064'); rect(ex + 2, y - 5, 2, 2, '#A87342'); }   // the cut ends
      return;
    }
    // the wave: its face of lighter water rising up behind, the white lip breaking along it with curls, spray flying off
    rect(x0 - 4, y - 1, x1 - x0 + 8, 3, 'rgba(18,48,92,.3)');
    rect(x0 - 4, y - 17, x1 - x0 + 8, 10, '#56BCEA'); rect(x0 - 4, y - 19, x1 - x0 + 8, 2, '#4FB3E8');
    for (let x = x0; x < x1; x += 9) rect(x + Math.round(Math.sin(t * 2 + x) * 2), y - 14, 4, 1, '#8ED6F4');   // streaks on its face
    rect(x0 - 4, y - 7, x1 - x0 + 8, 6, '#FFFFFF'); rect(x0 - 4, y - 2, x1 - x0 + 8, 1, '#BFE8FF');
    for (let x = x0 - 4; x < x1 + 4; x += 12) { const c = Math.round(Math.sin(t * 4 + x * 0.3)); rect(x + 3, y - 9 + c, 6, 2, '#FFFFFF'); rect(x + 8, y - 8 + c, 2, 1, '#BFE8FF'); }   // the curls
    for (let k = 0; k < 10; k++) { const sx = x0 + ((k * 41 + Math.floor(t * 8) * 7) % (x1 - x0)), up = (Math.floor(t * 8) + k) % 5; rect(sx, y - 10 - up * 2, 1, 1, '#FFFFFF'); }   // spray
  }
  // A gate: two poles 24 px tall and a 6 px cloth between their tops (red and blue taking turns; a pair: pink and blue
  // doors side by side, a little heart on a post between them), or at sea two buoys with flags and a rope of white
  // floats between. Ridden through: the cloth turns green and flaps, with a tick; missed: grey. Gold is only ever
  // Kendrick's gold gate: gold poles (buoys), a star on the cloth (a star for each flag) and twinkles round it.
  const TICK = [[0, 3], [1, 4], [2, 5], [3, 4], [4, 3], [5, 2], [6, 1], [7, 0]];
  function gateTop(o, y, t, sea) {
    y = Math.round(y);
    const gold = o.k === 'gold', doors = o.k === 'pair' ? [[o.xs[0], 'pink'], [o.xs[1], 'blue']] : [[o.x, gold ? 'gold' : o.c]];
    for (const [x, c0] of doors) {
      // through it: mine, or (at a pair) the partner's door, once the room has it
      const mine = o.res === 'ok' && (o.took === undefined || o.took === x), theirs = o.mtook === x, took = mine || theirs;
      const u = mine ? t - o.resAt : theirs ? t - o.mAt : 9;
      const l = Math.round(x - o.w / 2), r = Math.round(x + o.w / 2);
      const c = took && !gold ? 'done' : o.res === 'miss' ? 'grey' : c0;
      if (sea) {
        const bob = (px) => Math.round(Math.sin(t * 3 + px * 0.2));                               // the buoys bob on the swell
        for (let xx = l + 5, k = 0; xx < r - 4; xx += 3, k++) rect(xx, y - 3 + (k % 2 && bob(xx) > 0 ? 1 : 0), 1, 1, '#FFFFFF');   // the rope of floats
        for (const px of [l, r]) {
          const b = bob(px), wv = took && u < 0.8 ? Math.round(Math.sin(u * 18)) : 0;
          rect(px - 5, y, 10, 2, TOP.seaShade); blob(px, y - 3 + b, 4, 3, TOP.buoy[c], INK); rect(px - 3, y - 4 + b, 2, 1, 'rgba(255,255,255,.6)'); rect(px, y - 13 + b, 1, 10, INK);
          if (gold) goldStar(px + 1, y - 16 + b + wv, TOP.buoy.gold); else rect(px + 1, y - 13 + b + wv, 4, 3, TOP.buoy[c]);   // a flag; on the gold ones a star
          rect(px - 5, y + 1, 2, 1, '#FFFFFF'); rect(px + 4, y + 1, 2, 1, '#FFFFFF');
        }
      } else {
        rect(l + 1, y - 1, r - l - 1, 2, 'rgba(201,216,232,.45)');                            // a pale band on the snow between the feet
        const flap = took && u < 0.8;
        for (let xx = l + 1; xx < r; xx++) { const wv = flap ? Math.round(Math.sin(u * 18 - xx * 0.5)) : 0; rect(xx, y - 24 + wv, 1, 5, TOP.cloth[c]); rect(xx, y - 19 + wv, 1, 1, TOP.dark[c]); }
        for (const px of [l, r]) {
          if (gold) { rect(px - 1, y - 25, 3, 25, INK); rect(px, y - 24, 1, 23, TOP.cloth.gold); } else rect(px, y - 25, 1, 25, INK);
          rect(px - 1, y - 1, 3, 1, '#FFFFFF');
        }
        if (gold) goldStar(x, y - 22, '#FFFFFF');
      }
      if (gold && !took) for (let k = 0; k < 4; k++) {                                          // it twinkles until taken: yellow, rimmed, to be seen on the snow
        const px = k < 2 ? l - 5 : r + 5, py = y - (sea ? 14 : 24) + (k % 2) * (sea ? 10 : 14);
        if (Math.sin(t * 7 + k * 1.7) > 0.2) { rect(px - 2, py - 1, 5, 3, INK); rect(px - 1, py - 2, 3, 5, INK); rect(px - 1, py, 3, 1, '#FFD43A'); rect(px, py - 1, 1, 3, '#FFD43A'); }
      }
      if (took && u < 0.7) {                                                                    // the tick
        const tx = x - 4, ty = y - (sea ? 26 : 36) - Math.round(u * 8);
        for (const [rim, col] of [[1, INK], [0, '#7CE07C']]) for (const [dx, dy] of TICK) rect(tx + dx - rim, ty + dy - rim, 2 + rim * 2, 2 + rim * 2, col);
        sparkle(x, ty + 3, 6, u);
      }
    }
    if (o.k === 'pair') {                                                                       // the heart on its post between the doors
      const x = Math.round(o.x);
      if (sea) blob(x, y - 3, 3, 2, '#FFFFFF', INK); else rect(x, y - 16, 1, 16, '#6E4420');
      const hy = y - (sea ? 12 : 21);
      rect(x - 3, hy, 3, 2, '#F0448F'); rect(x + 1, hy, 3, 2, '#F0448F'); rect(x - 3, hy + 2, 7, 1, '#F0448F'); rect(x - 2, hy + 3, 5, 1, '#F0448F'); rect(x - 1, hy + 4, 3, 1, '#F0448F'); rect(x, hy + 5, 1, 1, '#F0448F');
    }
  }
  // Skis seen from above under feet at (x, foot): two skis `len` long, tips down the slope (curled up), turned by
  // heading * 40 degrees, the tips a little together; lying on the snow, so seen foreshortened (shorter down the screen
  // than across it). One under each boot (10 px apart, as wide as the heroes stand). Or a surfboard (heading * 35 degrees), its nose down.
  function skisTop(w, x, foot, heading, len) {
    const [c1, c2] = SKIS[w] || SKIS.ken, FORE = 0.38, a = heading * 40 * Math.PI / 180, toe = (w === 'kel' ? 16 : 8) * Math.PI / 180;
    const k0 = -Math.round(len * 0.3), k1 = Math.round(len * 0.7);
    for (const ox of [-5, 5]) {                                                              // an ink rim, then the ski (a light edge on the right)
      const b = a + (ox < 0 ? toe : -toe), sn = Math.sin(b), cs = Math.cos(b);               // tips a little together (Kellyn: a snowplough)
      const at = (ox, k) => [Math.round(x + ox * Math.cos(a) + k * sn), Math.round(foot - ox * Math.sin(a) * FORE + k * cs * FORE)];
      for (let k = k0; k <= k1; k++) { const [px, py] = at(ox, k); rect(px - 2, py, 5, 1, INK); }
      const [tx, ty] = at(ox, k1 + 1); rect(tx - 1, ty, 3, 1, INK);
      for (let k = k0; k < k1; k++) { const [px, py] = at(ox, k); rect(px - 1, py, 2, 1, c1); rect(px + 1, py, 1, 1, c2); }
      const [ux, uy] = at(ox, k1); rect(ux - 1, uy, 3, 1, c2);                                 // the tip, curled up: lit
    }
  }
  function boardTop(x, foot, heading, len) {
    const a = heading * 35 * Math.PI / 180, sn = Math.sin(a), cs = Math.cos(a), k0 = -Math.round(len * 0.4), k1 = Math.round(len * 0.6), mid = (k0 + k1) / 2, half = (k1 - k0) / 2;
    for (const [pass, grow] of [[INK, 1], ['#F2C94C', 0]]) for (let k = k0 - grow; k <= k1 + grow; k++) {
      const f = (k - mid) / (half + grow), w = Math.round((4.5 + grow) * Math.sqrt(Math.max(0, 1 - f * f)) * (k > mid ? 1 - 0.25 * f : 1));
      rect(Math.round(x + k * sn) - w, Math.round(foot + k * cs), 2 * w + 1, 1, pass);
    }
    for (let k = k0 + 2; k <= k1 - 2; k++) rect(Math.round(x + k * sn), Math.round(foot + k * cs), 1, 1, '#CC2233');   // the stripe
  }
  // The finish arch (two poles, a chequered banner across), the halfway flags on a string, the wooden start hut.
  function finishTop(y, t, e0, e1, sea) {
    y = Math.round(y);
    const l = e0 + 6, r = e1 - 6;
    for (const px of [l, r]) { if (sea) blob(px, y - 3, 5, 3, '#CC2233', INK); rect(px, y - 31, 2, 31, INK); }
    for (let x = l + 2, c = 0; x < r; x += 3, c++) { const wv = Math.round(Math.sin(t * 6 - c * 0.5)); for (let k = 0; k < 3; k++) rect(x, y - 31 + k * 2 + wv, 3, 2, (k + c) % 2 ? INK : '#FFF8E7'); }
  }
  function halfTop(y, t, e0, e1, sea) {
    y = Math.round(y);
    const l = e0 + 3, r = e1 - 3, cols = ['#CC2233', '#FFD43A', '#1F55D6', '#FFFFFF', '#1FA463'];
    for (const px of [l, r]) { if (sea) blob(px, y - 3, 4, 3, '#FFD43A', INK); rect(px, y - 22, 1, 22, INK); }
    for (let x = l + 1; x < r; x++) { const f = (x - l) / (r - l), sag = Math.round(Math.sin(f * Math.PI) * 4); rect(x, y - 22 + sag, 1, 1, INK); }
    for (let x = l + 5, c = 0; x < r - 4; x += 8, c++) {
      const f = (x - l) / (r - l), sag = Math.round(Math.sin(f * Math.PI) * 4), wv = Math.round(Math.sin(t * 5 + c));
      for (let k = 0; k < 5; k++) rect(x + (k >> 1), y - 21 + sag + k + (k > 2 ? wv : 0), 5 - k, 1, cols[c % cols.length]);
    }
  }
  function hutTop(x, y) {
    x = Math.round(x); y = Math.round(y);
    rect(x - 15, y - 1, 30, 3, TOP.shade);
    rect(x - 13, y - 20, 26, 20, INK); rect(x - 12, y - 19, 24, 19, '#8C5A2B');
    for (let k = y - 16; k < y; k += 4) rect(x - 12, k, 24, 1, '#6E4420');                    // planks
    rect(x - 7, y - 14, 14, 14, INK); rect(x - 6, y - 13, 12, 13, '#3A2A20');                   // the open front
    rect(x - 16, y - 24, 32, 5, INK); rect(x - 15, y - 25, 30, 4, '#A87342'); rect(x - 16, y - 27, 32, 3, '#FFFFFF');   // the roof, snow on it
    rect(x - 3, y - 18, 6, 2, '#FFD43A');
  }

  // The walk: a street (or a hill) to get along on foot, like the stories' trails. ◀ ▶ walk, Skok jumps (hold it to
  // jump higher), Hoď throws: Kendrick his puck, flat and fast, Kellyn her bunny, in an arc. Things to climb, enemies
  // that walk and fly (jump on them, or hit them), coins and clues to collect, and a door (or a gate) at the end.
  // Each of them walks the street on their own phone; the enemies move by the clock, so both see them in the same
  // place. Out of hearts, you float in a bubble behind your partner, who frees you by jumping into it. The walk is
  // lost only when nobody is left walking.
  // On the beach (Pláž Bondi: cfg.note, cfg.waves) the pieces of a torn message lie about, fly up into the note under
  // the bar as they are picked up, and two are snatched by seagulls; now and then a wave floods the sand and washes
  // back whoever is still standing on it; crabs dig in and pop out; and the walk ends at a bottle on the rocks, which
  // the two of them open together once the message is complete (see "the beach" further down).
  // `still`: only the street as it stands, to look at (the old level's place, Look): no bar, no buttons, nobody on it;
  // it then returns just { scenery(cam, t) }.
  function Platform(sc, place, sn, still) {
    const cfg = sc.platform, who = me(), GY = sc.ground || GROUND, SPEED = 66, G = 640, JUMP = 250, STEP = 9, HALF = 7, TALL = 40, DUCK = 24;
    const L = Room.course.platform(sc), LEN = L.length;
    // The things to climb are pictures (tools/sprites.py: P17 in the street, P18 on the hill), each fitted to its
    // block's width and standing on whatever is under it; the stone terraces are tiled from the stone wall picture.
    const PROP = { car1: 'street', car2: 'street', bench: 'street', bin: 'street', wall: 'street', boulder: 'hill', logs: 'hill', box: 'kerb', tv: 'kerb' };
    // On the beach (P23, the 'bondi' sheet) each is drawn at its own size, not fitted to its block: [size, where its
    // middle is across the block]. The rocks come out a little wider than they stand, so a pile of them overlaps.
    const BONDI = { castle: [0.75, 0.5], castle2: [0.75, 0.55], rocks: [0.8, 0.5], esky: [0.6, 0.53], chair: [0.9, 0.5], boat: [1, 0.49] };
    L.blocks.forEach((b, i) => { const c = b.x + b.w / 2; b.base = L.blocks.slice(0, i).reduce((m, o) => (c > o.x && c < o.x + o.w ? Math.max(m, o.h) : m), 0); });
    // ---- together: standing on each other, a hand up a wall, the heavy things (see the room's course.platform) ----
    // A wall more than HIGH above the ground in front of it is too high to jump up alone: with two, one stands at it
    // and the other climbs onto their head (HEAD: where the top of the head is) and jumps from there; whoever is up
    // kneels at the edge and holds out a hand to the one below, who jumps for it and is pulled up. Alone, there is a
    // crate in front of such a wall to climb on instead.
    const HEAD = { ken: 40, kel: 35 }, HIGH = 64, DAT = { ken: 'Kendrickovi', kel: 'Kellyn' }, ACC = { ken: 'Kendricka', kel: 'Kellyn' };
    const LEDGES = L.ledges, STREAMS = L.streams, HEAVY = L.heavy;
    const groundBefore = (b) => L.top(b.x - 3, 0);
    // the walls to climb together: those too high to jump (a ladder is carried to the ones too high even for that)
    const WALLS = L.blocks.filter((b) => ['garage', 'cliff', 'bigrock'].includes(b.kind) && b.h - groundBefore(b) >= HIGH + 2);
    const CRATES = WALLS.map((b) => { const g = groundBefore(b); return { x: b.x - 19, w: 18, h: g + 36, kind: 'crate', base: g }; });
    // A heavy thing is held by its two ends (HALF of the way between the hands) and carried more slowly; alone, more
    // slowly still, over the head. Each one's end may be at most SLACK from where the other's hands are.
    const HEFT = { ladder: 27, log: 25, sofa: 24, bed: 26 }, half = (h) => HEFT[h.kind] || 24, SLACK = 14, HAUL2 = SPEED * 0.75, HAUL1 = SPEED * 0.55;
    // What a heavy thing becomes in its place: a ladder against the wall just past `to` is a ramp of little steps up to
    // its top (as long as twice the way from `to` to the wall); a log across the stream just past `to` a low bridge.
    const UTE = HEAVY.filter((h) => h.as === 'ute').sort((a, b) => a.to - b.to);           // furniture for the truck, in order along the street
    const PUT = HEAVY.map((h) => {
      if (h.as === 'ramp') {
        const wall = L.blocks.filter((b) => b.x >= h.to).sort((a, b) => a.x - b.x)[0]; if (!wall) return [];
        const foot = 2 * h.to - wall.x, g = L.top(foot - 2, 0), n = Math.ceil((wall.x - foot) / 3);
        h.lean = { foot, wall: wall.x, from: g, to: wall.h };
        return Array.from({ length: n }, (_, i) => ({ x: foot + i * 3, w: 3, h: Math.round(g + ((i + 1) / n) * (wall.h - g)), kind: 'rung' }));
      }
      if (h.as === 'bridge') {
        const st = STREAMS.filter((q) => q.x0 >= h.to).sort((a, b) => a.x0 - b.x0)[0]; if (!st) return [];
        h.over = st; return [{ x: st.x0 - 6, w: st.x1 - st.x0 + 12, h: 4, kind: 'bridge' }];
      }
      return [];
    });
    let solidKey = '', solidList = L.blocks;
    // What stands in the way now: the blocks, the crates (alone), and what has been put in place.
    function solids() {
      const alone = !mateHere(), set = (live && live.set) || [], key = `${alone}|${set.join(',')}`;
      if (key === solidKey) return solidList;
      solidKey = key; solidList = [...L.blocks, ...(alone ? CRATES : []), ...set.flatMap((id) => PUT[id] || [])];
      return solidList;
    }
    const topAt = (x, hw) => solids().reduce((m, b) => (x + (hw || 0) > b.x && x - (hw || 0) < b.x + b.w ? Math.max(m, b.h) : m), 0);
    // The partner's head, to stand on: only while they are on their feet (not in the air, not standing on mine).
    function headAt() {
      if (!mateHere() || out(mate()) || s.over) return null;
      const b = s.mate; if (AIRS.includes(b.pose) || b.pose === 'ride' || b.pose === 'pulled' || (live.fin && live.fin[mate()])) return null;
      return { x: b.x, h: b.y + (b.pose === 'duck' ? HEAD[mate()] - 15 : HEAD[mate()]) };   // crouched: the head lower
    }
    // What one stands on at x, not above y: the ground and what stands on it, a ledge, the partner's head.
    function floorAt(x, y) {
      let f = topAt(x, HALF - 2), on = null;
      for (const e of LEDGES) if (x + 4 > e.x && x - 4 < e.x + e.w && e.h <= y + 0.5 && e.h > f) f = e.h;
      const hd = headAt(); if (hd && Math.abs(x - hd.x) <= 7 && hd.h <= y + 0.5 && hd.h > f) { f = hd.h; on = 'head'; }
      return { f, on };
    }
    const art = (sheet, pose) => K.has(sheet, pose) && K.sprites[sheet].sizes && K.sprites[sheet].sizes[pose];
    const hillImg = new Image(); hillImg.src = K.asset(`assets/sprites/${(K.sprites.hill || {}).file || 'hill.png'}`);
    const towerImg = cfg.gate === 'flat' ? new Image() : null; if (towerImg) towerImg.src = K.asset(`assets/sprites/${(K.sprites.storeys || {}).file || 'storeys.png'}`);   // its door opens: drawn from the picture
    const SIZE = { pigeon: [9, 16], flyer: [9, 7], crow: [10, 7], cone: [6, 12], puddle: [9, 2], ibis: [9, 19], magpie: [10, 7], crab: [9, 15], jelly: [5, 4] };   // half-width, and height (flyers: half-height round their middle)
    const FLIES = ['flyer', 'crow', 'magpie'];
    const CLUES = { comb: ['prague', 'comb'], clip: ['salonkit', 'clip'], note: ['strahov', 'note'] };
    // Nábytek: a list of furniture to find (cfg.list). Each piece stands true to size next to the kids (sheet, scale)
    // and has its name as it is written on the list (and as in "Soused vynesl …", where that is different).
    const PIECE = { sofa: ['furniture', 0.5, 'gauč'], armchair: ['furniture', 0.5, 'křeslo'], lamp: ['furniture', 0.5, 'lampa', 'lampu'], table: ['furniture', 0.5, 'stolek'],
      chair: ['furniture', 0.5, 'židle', 'židli'], shelf: ['furniture', 0.5, 'knihovna', 'knihovnu'], rugroll: ['furniture', 0.5, 'koberec'], plant: ['furniture', 0.5, 'kytka', 'kytku'], bed: ['kerb', 0.75, 'postel'] };
    const LIST = cfg.list ? cfg.list.filter((k) => PIECE[k]) : null, SOFT = !!cfg.forgiving;
    const pieces = LIST ? L.items.filter((it) => LIST.includes(it.kind)) : [];
    const heavyOf = (it) => L.heavy.find((h) => h.kind === it.kind && Math.abs(h.x - it.x) < 2), lightPiece = (it) => !heavyOf(it);   // the heavy ones are lifted and carried (see together)
    // The beach (cfg.note, cfg.waves): the pieces of the torn message to pick up, two of them under seagulls; waves.
    const NOTE = cfg.note || null, WAVES = cfg.waves || null;
    const scraps = NOTE ? L.items.filter((it) => it.kind === 'scrap') : [], GULLS = scraps.filter((it) => it.gull);
    const SCRAP = { sheet: 'bondilife', k: 0.5, w: 15, h: 12 };
    const dims = (kind) => { if (kind === 'scrap') return SCRAP; const [sheet, k] = PIECE[kind], sz = art(sheet, kind) || [40, 40]; return { w: Math.round(sz[0] * k), h: Math.round(sz[1] * k), k, sheet }; };
    const named = (kind) => PIECE[kind][2];
    const taken = new Set(), seen = new Set(sn.got || []);    // taken: found on this phone (the room hears of it a moment later); seen: shown as found
    // Coins, hearts, shells and the drumstick taken on this phone: gone here at once, even if the room's next state was
    // sent before it heard (see owe).
    const gotHere = new Set(); let pickedHere = false;
    const has = (id) => gotHere.has(id) || live.got.includes(id), picked = () => pickedHere || !!live.picked;
    // The thing of this walk (its scene's `thing.path` [x, height]): lying on the way, walked or jumped into, into the bag.
    const TH = sc.thing && sc.thing.path ? sc.thing : null;
    let thingGot = TH ? haveThing(TH.id) : true;
    // cfg.later: a piece that a neighbour puts out only once another is found; until then it is not on the kerb.
    const LATER = cfg.later || {}, there = (it) => !LATER[it.kind] || pieces.some((o) => o.kind === LATER[it.kind] && found(o));
    // Acting it out (see acting()), for each of them: the act a press started ({ name, at, ... }), when they last did
    // anything, started or stopped walking, took off, landed (squashed by k), bounced off something, and a piece
    // they hold up before it flies off into the list (`load`).
    const poses = () => ({ act: null, busyAt: 0, walkAt: -9, skidAt: -9, upAt: -9, upK: 1, landAt: -9, landK: 1, stompAt: -9, load: null, backAt: -9 });
    const s = { t: 0, over: false, lost: false, me: { x: who === 'kel' && mateHere() ? 18 : 36, y: 0, vy: 0, face: 1, ground: true, inv: 0, hurt: -9, cool: 0, sent: 0, done: false, ...poses() },
      mate: { x: who === 'kel' ? 36 : 18, y: 0, face: 1, pose: 'idle', tx: null, ty: 0, ...poses() }, dir: 0, held: { left: false, right: false, down: false }, jumpHeld: false,
      shots: [], cam: 0, pops: [], back: [], popped: new Set(), mateWave: -9, mateBump: -9, told: false, freed: -9, sw: {}, flying: {}, sent: {}, hunt: false, bumpAt: -9, allAt: 0, quake: -9, stuck: 0,
      born: {}, news: null, short: 0, holdTold: -99, grab: null, pull: null, tug: 0, mateX0: 0, inPlace: Object.fromEntries((sn.set || []).map((id) => [id, true])), word: 'Hoď', coachKey: null, coachAt: -9,
      steal: {}, dropped: {}, leave: {}, cried: {}, said: {}, wave0: null, waveSent: -9, warned: -1, rushed: -1, soaked: -1, wetAt: -99, mateWet: -99, noteFly: {}, openAt: 0, corked: false, endIn: 0 };
    let live = sn;
    s.me.gx = s.me.x; s.me.gy = 0;                                                               // the last spot stood on safely (see move)
    s.posOut = new Map();                                                                        // my positions on their way to the other phone (see update)
    s.owe = new Map();                                                                           // knocked out or picked up here, not yet in the room's state (see owe)
    s.heardAny = Date.now();                                                                     // the partner is given a moment to be heard from (see mateHeard)
    // The page loaded afresh in the middle of the walk (a tab Safari dropped, a pull down): back where the hero was.
    try { const k = JSON.parse(sessionStorage.getItem('kk-walk') || 'null'); if (k && k.k === sn.key + ':' + sn.seed && clock(sn) > 0 && Number.isFinite(k.x) && Number.isFinite(k.y)) standAt(k.x, k.y); } catch (e) { /* no storage */ }
    const found = (it) => taken.has(it.id) || live.got.includes(it.id);
    const missing = () => (NOTE ? scraps : pieces).filter((it) => !found(it));
    const view = still ? null : LIST ? stage('<span class="lives"></span><span class="meter"><i></i></span>', mateHere() ? 'Najděte všechno ze seznamu!' : 'Najdi všechno ze seznamu!')
      : NOTE ? stage('<span class="lives"></span><span class="count shells"></span><span class="meter"><i></i></span>', mateHere() ? 'Posbírejte kousky vzkazu!' : 'Posbírej kousky vzkazu!')
      : stage('<span class="lives"></span><span class="count"></span><span class="meter"><i></i></span>', 'Šipkami jdeš a skrčíš se, Skok skáče, Hoď hází.');
    if (LIST || NOTE) s.tipAt = 1.5;                                                             // the advice goes once the walk is under way
    const steer = () => { s.dir = (s.held.right ? 1 : 0) - (s.held.left ? 1 : 0); };
    const keys = still ? null : pad([
      { id: 'left', side: 'left', press: () => { s.held.left = true; steer(); s.me.busyAt = s.t; if (out(who) && !s.over) blub(); }, release: () => { s.held.left = false; steer(); } },
      { id: 'duck', side: 'left', press: () => { s.held.down = true; s.me.busyAt = s.t; if (out(who) && !s.over) blub(); }, release: () => { s.held.down = false; } },   // ▼ down: a crouch, as long as it is held
      { id: 'right', side: 'left', press: () => { s.held.right = true; steer(); s.me.busyAt = s.t; if (out(who) && !s.over) blub(); }, release: () => { s.held.right = false; steer(); } },
      { id: 'throw', label: 'Hoď', press: () => throwIt() },
      { id: 'jump', label: 'Skok', big: true, press: () => { s.jumpKey = true; jump(); }, release: () => { s.jumpKey = false; cut(); } },
    ], 'walk');                                                                                  // big arrows: walking is most of the game here
    const out = (w) => !!(live.out && live.out[w]);
    const floating = (w) => out(w) && !!(live.float && live.float[w]);                          // in a bubble of one's own, floating after the other (see lonely)
    const powered = () => !!sc.pickup && Net.now() < live.power;
    const beaten = (id) => live.beaten.includes(id) || s.popped.has(id);                     // the room says so, or it was seen knocked out here
    const paint = () => {
      hearts(view.hud.firstElementChild, out(who) && !floating(who) ? 0 : live.hp[who], live.max);   // floating after the other: no heart was lost
      if (NOTE) paintNote();
      else if (!LIST) view.hud.children[1].textContent = `★ ${live.got.length}`;
      view.hud.querySelector('.meter i').style.width = clamp(s.me.x / L.goal, 0, 1) * 100 + '%';
      for (const it of pieces) {                                                               // grey until found (and landed in its place), pulsing when the door asks for it
        const el = slots[it.kind], got = found(it) && !s.flying[it.kind], want = !found(it) && (s.hunt || (s.news === it && s.t - s.born[it.id] < 2.5));
        if (el.classList.contains('got') !== got) el.classList.toggle('got', got);
        if (el.classList.contains('miss') !== want) el.classList.toggle('miss', want);
      }
    };
    // The list, under the bar: a small picture of every piece.
    const slots = {}, sheets = {};
    const sheetImg = (id) => { if (!sheets[id]) { sheets[id] = new Image(); sheets[id].src = K.asset(`assets/sprites/${K.sprites[id].file}`); } return sheets[id]; };
    function pic(kind, mw, mh) {                                                               // one piece cut out of its sheet, fitted into mw x mh (em)
      const [id] = PIECE[kind] || [{ scrap: 'bondilife', shell: 'beach', bottle: 'beach' }[kind]], sp = K.sprites[id], [w, h] = sp.sizes[kind], f = sp.poses[kind][0], c = document.createElement('canvas');
      c.width = w; c.height = h;
      if (mw) { const u = Math.min(mw / w, mh / h); c.style.width = `${w * u}em`; c.style.height = `${h * u}em`; }
      const img = sheetImg(id), put = () => c.getContext('2d').drawImage(img, f * sp.w + Math.floor((sp.w - w) / 2), sp.h - h, w, h, 0, 0, w, h);
      if (img.complete && img.naturalWidth) put(); else img.addEventListener('load', put);
      return c;
    }
    if (LIST && !still) {
      for (const it of pieces) if (there(it)) s.born[it.id] = -9;                               // already out on the kerb (a game picked up again)
      s.strip = add(`<div class="list">${LIST.map((k, i) => `<i data-k="${k}" style="--n:${i}" title="${esc(named(k))}"></i>`).join('')}</div>`);
      for (const k of LIST) { slots[k] = s.strip.querySelector(`[data-k="${k}"]`); slots[k].appendChild(pic(k, 2, 1.6)); }
      for (const id of seen) { const it = L.items[id]; if (it && slots[it.kind]) slots[it.kind].classList.add('got'); }
    }
    // The beach: the torn note under the bar, a cell for every letter, each letter on one of the pieces (`torn`, in the
    // order they lie along the beach; the rest is in the bottle). The shells found are counted in the bar, by a little shell.
    const cells = [], partOf = [];
    let noteEl = null, shellsEl = null;
    if (NOTE && !still) {
      view.hud.insertAdjacentHTML('beforeend', `<div class="note" aria-label="Vzkaz"><div>${NOTE.text.split('|').map((row) => `<p>${[...row].map((c) => (c === ' ' ? '<i></i>' : `<b>${esc(c)}</b>`)).join('')}</p>`).join('')}</div></div>`);
      noteEl = view.hud.lastElementChild; cells.push(...noteEl.querySelectorAll('b'));
      let n = 0; NOTE.torn.forEach((k, i) => { for (let j = 0; j < k; j++) partOf[n++] = i; });
      while (n < cells.length) partOf[n++] = scraps.length;                                     // the bottle's part
      for (const id of seen) { const i = scraps.indexOf(L.items[id]); if (i >= 0) light(i, false); }
      shellsEl = view.hud.children[1]; if (K.has('beach', 'shell')) shellsEl.appendChild(pic('shell', 1.1, 1)); shellsEl.appendChild(document.createElement('b'));
    }
    // A seagull's moments (see gullAt): crying out, swooping down, taking the piece, rising to fly to and fro with it.
    const GCRY = 0.4, GDIVE = 0.55, GGRAB = 0.15, GRISE = 0.8;
    // The waves: standing lower than DEEP, the water reaches you. The safe places are everything at least this high.
    const DEEP = 8, SAFE = L.blocks.filter((b) => b.kind !== 'part' && b.h >= DEEP + 2);
    const BOTTLE = L.goal + 20;                                                                 // where the bottle lies, just past the goal
    const SPOT = { kel: L.goal - 2, ken: L.goal + 24 };                                        // with two, where each stands at it, facing each other: she at its belly, he at its raised neck (he is the taller)
    const WALKS = ['carry', 'run', 'haulrun'], AIRS = ['airgear', 'jump'];                                // the other phone's word for how they stand: walking, in the air
    // How long each act lasts (a throw says its own), and the fist a drumstick is held in while jumping (no hand is measured for 'jump').
    const ACT = { twitch: 0.12, look: 0.15, whack: 0.25, pick: 0.4, lift: 0.5, grab: 0.3, swat: 0.25, knock: 1, haul: 0.45 }, JUMPFIST = { ken: [7, -20], kel: [12, -17] };
    if (!still) paint();
    function jump() {
      const m = s.me; m.busyAt = s.t; if (out(who) && !s.over) return blub();
      if (s.over || s.t < 0 || out(who) || m.done || s.pull) return;
      if (carrying() || s.grab) { if (s.t - (s.noJump || -9) > 4) { s.noJump = s.t; say(carrying() ? 'S tím se skákat nedá. Neste to spolu.' : 'Držíš konec. Pusť ho, a můžeš skákat.'); } return; }
      // forgiving: a moment after stepping off an edge still jumps, and a press just before landing is kept for it
      if (!m.ground && !(SOFT && m.vy <= 0 && s.t - (m.left || -9) < 0.1)) { if (SOFT) m.want = s.t; return; }
      m.vy = JUMP; m.ground = false; s.jumpHeld = true; m.want = 0; m.left = -9; s.stuck = 0; m.from = m.y; m.short = false; beep(520);
      m.upAt = s.t; m.upK = 1; tell('jump');                                                   // the take-off stretch, here and on the other phone
    }
    function cut() { s.jumpHeld = false; if (s.me.vy > 90) { s.me.vy = 90; s.me.short = true; } }   // let go early: a little hop
    function blub() {                                                                          // in a bubble a press wobbles it (on both phones), and says who can help
      if (s.t - (s.wobble || -9) < 0.35) return;
      s.wobble = s.t; beep(330, 440); if (mateHere()) Net.send({ type: 'fx', k: 'wave' });
      say(floating(who) ? `Letíš ke ${DAT[mate()]}.` : mateHere() && !out(mate()) ? `${heroName(mate())} pro tebe vyskočí.` : 'Došla srdíčka.');
    }
    // Hoď: the hero winds up at once and lets go a moment later (see acting()). The puck or the bunny is on its way
    // from the press, as it always was, but shows only from the release on, leaving the hand (see the drawing of s.shots).
    // Pressed too soon, it is thrown the moment it can be, and a twitch shows the press.
    function throwIt() {
      const m = s.me; m.busyAt = s.t; if (out(who) && !s.over) return blub();
      if (s.over || s.t < 0 || out(who) || m.done || s.pull) return;
      if (carrying()) return putDown();                                                        // the button says Polož
      if (s.grab) return letGoEnd();                                                           // Pusť
      const end = endNear(); if (end) return grabEnd(end);                                     // Zvedni
      if (m.cool > 0) {
        m.wantThrow = true;
        if (s.t - (m.twitchAt || -9) > 0.12) { m.twitchAt = s.t; if (!m.act || m.act.name === 'twitch' || s.t - m.act.at > (m.act.rel || 0) + 0.1) { m.act = { name: 'twitch', at: s.t }; tell('twitch'); } }
        return;
      }
      m.cool = 0.45;
      const air = !m.ground, rel = powered() || air || m.walking ? 0.06 : 0.09;               // walking or in the air: quicker, so the run is hardly cut
      m.act = throwing(s.t, rel, air, !!m.walking);
      const hand = s.duck ? 14 : 28;                                                            // crouched: thrown low, along the ground
      const shot = shoot(who, m.x + m.face * 8, m.y + hand, m.face, true);
      if (who === 'kel') aim(shot);
      shot.rel = s.t + rel; s.shots.push(shot); beep(who === 'ken' ? 330 : 660);
      Net.send({ type: 'fx', k: 'throw', x: Math.round(shot.x), y: Math.round(m.y + hand), f: m.face, vy: Math.round(shot.vy), rel });   // the hand, as shoot() takes it; vy: the arc
    }
    // A throw: wound up until `rel` seconds in, then let go and followed through (shorter walking, in the air, or with the drumstick).
    function throwing(at, rel, air, walk) { return { name: 'throw', at, rel, end: rel + (rel < 0.08 && !air ? 0.16 : air ? 0.25 : 0.28), walk, air }; }
    // Kellyn's bunny goes up in an arc, over anything as low as a crab: with a crab in front of her, it hops lower
    // and comes down on it (where the crab will be by then).
    function aim(sh) {
      const g = sh.g / 2;
      let best = null;
      for (const f of L.foes) {
        if (f.kind !== 'crab' || beaten(String(f.id))) continue;
        let p = L.at(f, s.t), T = 0;
        for (let i = 0; i < 2 && p; i++) { T = (p.x - sh.x) / sh.vx; p = T > 0 ? L.at(f, s.t + T) : null; }
        if (!p || p.hidden || T <= 0.03 || T > 0.62 || (best && T > best.T)) continue;
        best = { T, y: p.y + SIZE.crab[1] / 2 };
      }
      if (!best) return;
      const vy = clamp((best.y - sh.y + g * best.T * best.T) / best.T, -60, sh.vy);
      for (let i = 1; i <= 6; i++) { const t = best.T * i / 6; if (sh.y + vy * t - g * t * t < L.top(sh.x + sh.vx * t) + 1) return; }   // never into something in between
      sh.vy = vy;
    }
    // Kendrick's puck slides fast along the ground: off the edge of a wall or a car it drops to the pavement and slides
    // on, and against a wall it stops. Kellyn's bunny goes up a little and comes down again.
    const shoot = (w, x, y, face, real) => (w === 'ken' ? { w, x, y: y - 25, vx: face * 230, vy: 0, g: 0, left: 0.8, slide: true, real } : { w, x, y: y - 12, vx: face * 150, vy: 110, g: 420, left: 1.1, real });
    // Where everyone is, and what touches what.
    const foesNow = () => L.foes.map((f) => dive(f, L.at(f, s.t))).filter(Boolean).map((p, i) => p).filter((p) => !beaten(p.id));
    // A magpie dives now and then at whoever walks below it: it stops to flap and cry, a shadow shows where it will
    // come down, and down it comes and up again; walk out of the shadow and it misses. When it may dive is set by the
    // clock, the same on both phones, and both aim it at the same one: the nearer of the two kids (each phone knows
    // where the other is, a moment late). It leaves alone one who was hurt a moment ago, and nobody dives while one
    // of them floats in a bubble and the other has stopped to free them.
    const WARN = 0.9, DIVE = 1.0, REST = 8;
    function dive(f, p) {
      if (!p || f.kind !== 'magpie' || !f.every) return p;
      const c = s.t + f.id * 1.3, k = Math.floor(c / f.every), u = c - k * f.every;
      let sw = s.sw[f.id];
      if (!sw || sw.k !== k) {
        if (u > 0.15) return p;                                                                  // only at the start of its turn
        const calm = s.t <= 1 || s.over || out(who) || (mateHere() && out(mate()));
        const kids = [{ x: s.me.x, ok: !s.me.done && s.t - s.me.hurt > REST, mine: true }];
        if (mateHere()) kids.push({ x: s.mate.x, ok: !(live.fin && live.fin[mate()]) && s.t - (s.mate.hurt || -99) > REST, mine: false });
        const aim = calm ? null : kids.filter((q) => q.ok && Math.abs(q.x - p.x) < 72).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
        sw = s.sw[f.id] = { k, tx: aim ? Math.round(clamp(aim.x, p.x - 64, p.x + 64)) : null };
        if (aim && Math.abs(p.x - s.cam - W / 2) < W / 2 + 20) beep(1500, 1150, 1500);           // its cry, if it is on this screen
      }
      if (sw.tx === null || u >= WARN + DIVE) return p;
      const ty = L.top(sw.tx, 4) + 30;                                                           // as low as a head
      if (u < WARN) return { ...p, warn: u / WARN, tx: sw.tx, ty };
      const v = (u - WARN) / DIVE, e = Math.sin(Math.PI * v);
      return { ...p, x: p.x + (sw.tx - p.x) * e, y: p.y + (ty - p.y) * e, dive: v, tx: sw.tx, ty, dir: (v < 0.5) === (sw.tx >= p.x) ? 1 : -1 };
    }
    const kindOf = (id) => L.foes[parseInt(id, 10)].kind;
    function beat(p, how) {
      if (beaten(p.id)) return;
      live.beaten.push(p.id); s.popped.add(p.id);                                              // gone here at once; the room tells the other phone
      Net.send({ type: 'ev', e: 'beat', id: p.id }); owe('beat', p.id);
      s.pops.push({ x: p.x, y: p.y + 10, at: s.t, kind: kindOf(p.id), dir: p.dir || 1, away: p.x >= s.me.x ? 1 : -1, how });
      beep(how === 'stomp' ? 700 : 300, 900);
    }
    // A knock-out, a coin (heart, shell) or the drumstick taken here, until a state from the room has it (see sync): on
    // a slow or broken line the word may be lost, so it is sent again after 1.5 s, up to 5 times (the room takes each
    // only once). If the room never takes it, it is let go of here too: it comes back, as it is on the other phone.
    function owe(e, id) { s.owe.set(e + ':' + id, { e, id, at: s.t, n: 0 }); }
    const owed = (o, n) => (o.e === 'beat' ? (n.beaten || []).includes(o.id) : o.e === 'got' ? (n.got || []).includes(o.id) : !!n.picked);
    function resend() {
      if (s.over) return;
      for (const [k, o] of s.owe) {
        if (s.t - o.at < 1.5) continue;
        if (o.n >= 5) { s.owe.delete(k); if (o.e === 'beat') s.popped.delete(o.id); else if (o.e === 'got') gotHere.delete(o.id); else pickedHere = false; continue; }
        o.n++; o.at = s.t; Net.send(o.e === 'pick' ? { type: 'ev', e: 'pick' } : { type: 'ev', e: o.e, id: o.id });
      }
    }
    function hurt(p) {
      const m = s.me; if (m.inv > 0 || out(who) || m.done || s.pull) return;
      if (carrying()) putDown(); else if (s.grab) letGoEnd();                                    // a knock: the heavy thing is put down
      m.inv = 1.4; m.hurt = s.t; m.vy = 120; m.ground = false; beep(200, 150);
      if (SOFT) {                                                                              // knocked back off what hurt, the picture jolts, the hearts shake
        m.push = (p && p.x > m.x ? -1 : 1) * 120; s.quake = s.t; s.washTo = undefined;
        const el = view.hud.firstElementChild; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
      }
      Net.send({ type: 'ev', e: 'hurt', x: Math.round(m.gx), y: Math.round(m.gy) }); Net.send({ type: 'fx', k: 'hurt' });   // where: a partner floating after me comes out here if that was my last heart
    }
    // The bubble someone out of hearts floats in: it trails behind the one still walking, and drifts over their head
    // when they stop, so that a little hop reaches it.
    const bubbleAt = () => (s.bub ? { x: s.bub.x, y: s.bub.y + Math.sin(s.t * 3) * 2 } : null);
    function drift(dt) {
      const someone = out(who) ? who : mateHere() && out(mate()) ? mate() : null;
      if (!someone) { s.bub = null; return; }
      // moving: actually getting somewhere (pushing against a wall is standing), the same on both phones
      const walker = someone === who ? s.mate : s.me, moving = someone === who ? WALKS.includes(s.mate.pose) : !!s.me.walking;
      const to = { x: walker.x - walker.face * (moving ? 22 : 0), y: walker.y + 62 };
      const lift = floating(someone) ? 20 : 62;                                                // a float's bubble starts round the hero, where its ring closed
      if (!s.bub) s.bub = someone === who ? { x: s.me.x, y: s.me.y + lift } : { x: s.mate.x, y: s.mate.y + lift };
      s.bub.x += (to.x - s.bub.x) * Math.min(1, dt * 3); s.bub.y += (to.y - s.bub.y) * Math.min(1, dt * 3);
    }
    function move(dt) {
      const m = s.me;
      if (m.done) { m.walking = false; return settle(dt); }
      if (s.pull) return hauled();                                                              // being pulled up by the hand
      const wasAir = !m.ground, x0 = m.x, wasWalking = m.walking, load = carrying();
      if (s.grab && !load && s.dir) letGoEnd();                                                // walking off lets go of the end held
      const duck = s.held.down && m.ground && !load && !s.grab;                                  // ▼ held, on one's feet: crouched down low, not walking
      if (duck && !s.duck) { m.duckAt = s.t; m.busyAt = s.t; }
      s.duck = duck;
      // walking, and the things in the way: a low step is walked up, anything taller stops you
      const walk = (SOFT && s.t - m.hurt < 0.3) || s.t - s.wetAt < 0.5 || s.duck ? 0 : s.dir;  // forgiving: a knock (or a wave) stops you for a moment
      let pushed = m.x + (m.push || 0) * dt;
      if (m.push < 0 && s.washTo !== undefined) pushed = Math.max(pushed, Math.min(m.x, s.washTo));   // a wave washes you back only as far as is safe
      // standing on the partner's head: carried along, back to where one stands on it, never faster than 2.5 times
      // walking (a jolt of their picture is caught up with; a leap, from a late word or a stall, is not: one falls off)
      if (m.on && m.ground) { const lim = SPEED * 2.5 * dt + 0.5; pushed += clamp(s.mate.x + (m.perch ?? m.x - s.mate.x) - m.x, -lim, lim); }
      let nx = pushed + walk * (load ? (load.side ? HAUL2 : HAUL1) : SPEED) * dt;
      if (m.push) { m.push *= Math.pow(0.02, dt); if (Math.abs(m.push) < 4) { m.push = 0; s.washTo = undefined; } }   // a knock back, dying away
      if (load && load.side) {                                                                 // one end each: no further from the other's hands than the thing allows
        const end = (s.mate.tx === null ? s.mate.x : s.mate.tx) + 2 * half(load.h) * load.side, free = nx;
        if (nx > end + SLACK && nx > m.x) nx = Math.max(m.x, end + SLACK);
        if (nx < end - SLACK && nx < m.x) nx = Math.min(m.x, end - SLACK);
        s.tug = walk && Math.abs(free - nx) > 0.01 ? s.tug + dt : 0;                             // pulling, and the other does not come along
      } else s.tug = 0;
      const want = nx;
      if (s.dir) m.face = s.dir;
      nx = sideways(m, nx, dt);
      if (SOFT) {                                                                                // pushing against something too tall to step up: the Skok button nudges
        s.stuck = s.dir && m.ground && Math.abs(nx - want) > 0.01 ? s.stuck + dt : 0;
        if ((s.stuck > 0.35) !== !!s.nudged) { s.nudged = s.stuck > 0.35; keys.mark('jump', s.nudged); }
      }
      s.teeter = false;                                                                          // up on a high wall, the partner waiting below: stop at its edge, a hand down
      // (and after the hand has gone in, while the arrow that held it out is still held: a finger still on it does not
      // walk off the edge after the partner was pulled up, however late their word that they were comes)
      const keep = (s.keepEdge && walk === s.keepEdge) || s.t - (s.heaveAt || -9) < 1.5;
      if (m.ground && !m.on && walk && !load && nx !== m.x && (waitsBelow(walk) || (keep && onWall())) && floorAt(nx + walk * 8, m.y).f < m.y - 30) { nx = m.x; s.teeter = true; }
      if (LIST && nx > L.goal - 26 && missing().length) { nx = L.goal - 26; if (s.dir > 0) knock(); }   // the door (at the goal) stays shut until the list is complete
      if (NOTE && nx > L.goal - 12 && missing().length) { nx = L.goal - 12; if (s.dir > 0) knock(); }   // and the bottle until the message is
      m.x = clamp(nx, 8, LEN - 8);
      // walking is getting somewhere: pushing against a wall or the shut door is standing (facing it), never running on the spot
      m.walking = walk !== 0 && (m.x - x0) * walk > 0.01;
      if (m.walking && !wasWalking) m.walkAt = s.t;
      if (!m.walking && wasWalking && !s.dir && m.ground) { m.skidAt = s.t; s.pops.push({ x: m.x + m.face * 3, y: m.y, at: s.t, dust: true }); }   // let go: a skid
      if (m.walking) m.busyAt = s.t;
      const { f: floor, on } = floorAt(m.x, m.y);
      if (m.ground && m.on && on === 'head') m.y = floor;                                      // standing on the partner: up and down with them
      else {
        if (m.ground && floor > m.y && floor - m.y <= STEP) m.y = floor;                       // up a step
        if (m.ground && floor < m.y) m.ground = false;                                         // off an edge (or off a head)
      }
      m.on = m.ground && on === 'head';
      if (!m.ground) {
        const y0 = m.y;
        m.vy -= G * dt * (s.jumpHeld && m.vy > 0 ? 0.75 : 1);
        m.y += m.vy * dt;
        const under = floorAt(m.x, y0);                                                        // whatever the feet were above (a ledge is passed through on the way up)
        for (const sp of L.springs) if (m.vy < 0 && under.f < sp.h && Math.abs(m.x - sp.x - sp.w / 2) < sp.w / 2 && m.y <= sp.h && y0 >= sp.h - 0.5) bounce(sp);
        if (m.y <= under.f && m.vy <= 0) {
          m.y = under.f; m.vy = 0; m.ground = true; if (wasAir) beep(180);
          if (under.on === 'head') { m.on = true; tell('perch'); }                               // onto the partner's head
          landed(m);                                                                             // a squash and a puff of dust, every landing
          if (SOFT) hopped(m);
          // Skok pressed just before landing, or pressed in the air and still held: off again
          if (SOFT && m.want && (s.t - m.want < 0.15 || s.jumpKey)) { jump(); if (!s.jumpKey) cut(); }
        }
      }
      if (m.ground) m.left = s.t;
      m.perch = !m.on ? null : m.perch == null || walk ? m.x - s.mate.x : m.perch;                // where on the head one stands (walking on it moves that)
      if (m.ground && !m.on && !inWater(m.x, m.y) && !blocks(m.x, m.y, true)) { m.gx = m.x; m.gy = m.y; }   // a safe spot: on one's own feet, dry, in nothing
    }
    const inWater = (x, y) => y <= 2 && STREAMS.some((q) => x > q.x0 && x < q.x1);
    // What one could stand on at x, not above y + STEP: the blocks (and what has been put in place) and the ledges; never a head.
    function standFloor(x, y) {
      let f = 0;
      for (const b of solids()) if (x + HALF - 2 > b.x && x - (HALF - 2) < b.x + b.w && b.h <= y + STEP && b.h > f) f = b.h;
      for (const e of LEDGES) if (x + 4 > e.x && x - 4 < e.x + e.w && e.h <= y + 0.5 && e.h > f) f = e.h;
      return f;
    }
    // Put the hero on their feet at x, on what is there at about height y: never inside a block (the nearest free spot
    // instead), never in the water (its nearer bank). For being let out of the bubble, pulled up, or coming back to a walk.
    function standAt(x, y) {
      const m = s.me, ok = (q) => q > 8 && q < LEN - 8 && !blocks(q, standFloor(q, y + 1), true);
      x = clamp(x, 8, LEN - 8);
      if (!ok(x)) for (let k = 1; k < LEN; k++) { const q = [x - k, x + k].find(ok); if (q !== undefined) { x = q; break; } }
      let f = standFloor(x, y + 1);
      const st = f <= 2 && STREAMS.find((q) => x > q.x0 && x < q.x1);
      if (st) { x = x - st.x0 < st.x1 - x ? st.x0 - 9 : st.x1 + 9; f = standFloor(x, y + 1); }
      Object.assign(m, { x, y: f, vy: 0, ground: true, on: false, push: 0, gx: x, gy: f });
    }
    // In the way of a hero at x (at height y, on their feet or not): a block too tall to step onto.
    function blocks(x, y, g) { return solids().some((b) => x + HALF > b.x && x - HALF < b.x + b.w && b.h > y + (g ? STEP : 0.5)); }
    // Moved sideways from m.x to nx, by whatever moved them (walking, a knock back, a wave, the partner's head under
    // them): from a free spot a hero stops at the first thing in the way, on the side they came from, however far
    // they were moved. One who is inside something (it appeared under them: the ladder's rungs) is eased out to the
    // nearest free spot at their height, a few pixels a frame. Nobody is ever thrown through or over a wall.
    function sideways(m, nx, dt) {
      const x0 = m.x, y = m.y, g = m.ground, tall = (b) => b.h > y + (g ? STEP : 0.5);
      if (!blocks(x0, y, g)) {
        const d = Math.sign(nx - x0);
        for (const b of solids()) if (tall(b)) {
          if (d > 0 && b.x >= x0 + HALF - 0.01 && b.x < nx + HALF) nx = Math.min(nx, b.x - HALF);
          if (d < 0 && b.x + b.w <= x0 - HALF + 0.01 && b.x + b.w > nx - HALF) nx = Math.max(nx, b.x + b.w + HALF);
        }
        return blocks(nx, y, g) ? x0 : nx;
      }
      for (let k = 1; k < LEN; k++) for (const x of [x0 - k, x0 + k]) {
        if (x > 8 && x < LEN - 8 && !blocks(x, y, g)) return x0 + Math.sign(x - x0) * Math.min(k, Math.max(1, 240 * dt));
      }
      return x0;
    }
    // At the goal (or once it is won) nobody walks any more, but one who got there in the middle of a jump still comes
    // down onto whatever is under them.
    function settle(dt) {
      const m = s.me, floor = floorAt(m.x, m.y).f;
      if (m.y <= floor) { m.y = floor; m.vy = 0; m.ground = true; return; }
      m.vy -= G * dt; m.y = Math.max(floor, m.y + m.vy * dt);
      if (m.y <= floor) { m.vy = 0; m.ground = true; beep(180); landed(m); }
    }
    function landed(m) {
      m.landAt = s.t; m.landK = m.short ? 0.5 : 1; s.pops.push({ x: m.x, y: m.y, at: s.t, dust: true });
      if (m.act && (m.act.name === 'swat' || (m.act.name === 'throw' && m.act.air && s.t - m.act.at >= m.act.rel))) m.act = null;   // a throw in the air ends as they land
    }
    // A jump let go of too soon that did not get up onto what is in front: after the second one, a tip to hold Skok.
    function hopped(m) {
      const from = m.from; m.from = undefined;
      if (!s.dir || from === undefined) return;
      if (m.y > from + 1) { s.short = 0; return; }                                              // got up: well done
      const gap = (b) => (s.dir > 0 ? b.x - m.x : m.x - (b.x + b.w));
      const wall = solids().some((b) => gap(b) > -2 && gap(b) < HALF + 6 && b.h > m.y + STEP && b.h < m.y + 50);
      if (wall && m.short && ++s.short >= 2 && s.t - s.holdTold > 8) { s.holdTold = s.t; s.short = 0; say('Drž Skok déle!'); }
    }
    // At the shut door: it rattles, the padlock swings, the list shows what is still missing, and an arrow points to it.
    // The hero knocks twice and points the way to the nearest thing still missing.
    function knock() {
      const m = s.me; if (s.t - s.bumpAt < 1.4) return;
      s.bumpAt = s.t; s.hunt = true; if (SOFT) { m.push = -70; s.washTo = undefined; }
      beep(150, 110); say(lacking());
      const near = missing().map(posOf).sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0], dir = near && near.x > m.x + 4 ? 1 : -1;
      m.act = { name: 'knock', at: s.t, dir }; tell('knock', { d: dir });
    }
    function lacking() {
      const left = missing(), n = left.length;
      if (NOTE) return n === 1 ? 'Ještě chybí kousek vzkazu!' : `Ještě chybí ${n} ${n < 5 ? 'kousky' : 'kousků'} vzkazu!`;
      if (n === 1) return `Ještě chybí: ${named(left[0].kind)}.`;
      if (n === 2) return `Ještě chybí: ${named(left[0].kind)} a ${named(left[1].kind)}.`;
      return `Ještě chybí: ${n} ${n < 5 ? 'věci' : 'věcí'}.`;
    }
    // A neighbour puts a piece out (cfg.later): it drops onto the kerb with a puff, its place on the list blinks, and an
    // arrow points to it until it is taken.
    function putOut(it) {
      s.born[it.id] = s.t; if (found(it)) return;
      s.news = it; beep(392, 523, 659);
      s.pops.push({ x: it.x, y: it.h, at: s.t + 0.35, dust: true });
      say(`Soused vynesl ${PIECE[it.kind][3] || named(it.kind)}!`);
    }
    // A piece taken here: it is gone from the kerb at once, its name rises from where it stood, the hero heaves it up
    // over their head, and from there it flies up into the list.
    function take(it) {
      const d = dims(it.kind);
      taken.add(it.id); seen.add(it.id); live.got.push(it.id); s.sent[it.id] = s.t;
      tell('lift', { id: it.id }); Net.send({ type: 'ev', e: 'got', id: it.id });
      beep(660, 990); plus(named(it.kind).replace(/^./, (c) => c.toUpperCase()) + '!', clamp(it.x - s.cam, 20, W - 20), GY - it.h - d.h - 14);
      s.pops.push({ x: it.x, y: it.h + d.h / 2, at: s.t, got: 'piece' });
      hold(s.me, it, 'lift');
    }
    // Up into its place on the list: a little hop first, then off it goes, faster and smaller, and its place pops.
    // `from`: where it starts, held up over a head (its foot, on the screen, and its size there), instead of the kerb.
    function flyHome(it, from) {
      const el = slots[it.kind], to = el && el.querySelector('canvas'); if (!to || !Element.prototype.animate) { delete s.flying[it.kind]; return; }
      const d = dims(it.kind), ui = K.ui.getBoundingClientRect(), u = ui.width / W, box = to.getBoundingClientRect(), k = from ? from.k : 1;
      const x = clamp(from ? from.x - (d.w * k) / 2 : it.x - s.cam - d.w / 2, 0, W - d.w * k), y = clamp(from ? from.y - d.h * k : GY - it.h - d.h, 30, H - d.h * k);   // one found off the screen (by the other) comes in from the edge
      const fly = add('<div class="flying"></div>'); fly.appendChild(pic(it.kind));
      Object.assign(fly.style, { left: `${x * u}px`, top: `${y * u}px`, width: `${d.w * u}px`, height: `${d.h * u}px` });
      const dx = box.left - ui.left - x * u, dy = box.top - ui.top - y * u, f = box.width / (d.w * u);
      s.flying[it.kind] = true;
      const land = () => { if (!s.flying[it.kind]) return; delete s.flying[it.kind]; fly.remove(); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); beep(1320, 1760); };
      const a = fly.animate([{ transform: `translate(0,0) scale(${k})`, easing: 'cubic-bezier(.2,.8,.4,1)' },
        { transform: `translate(${-d.w * u * 0.06 * k}px,${-12 * u}px) scale(${1.12 * k})`, offset: 0.28, easing: 'cubic-bezier(.6,0,.9,.5)' },
        { transform: `translate(${dx}px,${dy}px) scale(${f})` }], { duration: 760, fill: 'forwards' });
      a.onfinish = land; setTimeout(land, 1200);                                                // land even if the animation is cut short
    }
    function touch() {
      const m = s.me;
      if (out(who) || m.done) return;
      caught(); wade();
      for (const p of foesNow()) {
        const k = kindOf(p.id), [hw, h] = SIZE[k], flying = FLIES.includes(k);
        if (p.falling) continue;                                                               // a cone still dropping from its tree
        if (k === 'magpie' && p.dive === undefined) continue;                                  // a magpie only matters when it dives, and that is seen coming
        if (k === 'crab' && p.popped !== null && p.popped < 0.12 && Math.abs(p.x - m.x) < hw + HALF && m.y < 4) { beat(p, 'pop'); m.vy = JUMP * 0.7; m.ground = false; m.upAt = s.t; m.upK = 1; continue; }   // up out of the sand right under you: off you go, and it is knocked over
        if (p.hidden) continue;                                                                // dug into the sand: eyes only
        if ((k === 'crab' || k === 'jelly') && swept()) continue;                              // in a wave's water nothing on the sand bites
        const lo = flying ? p.y - h : p.y, hi = flying ? p.y + h : p.y + h;
        if (Math.abs(p.x - m.x) > hw + HALF - 2 || m.y > hi || m.y + (s.duck ? DUCK : TALL) < lo) continue;   // crouched: what flies low goes over
        if (k === 'puddle') { if (m.ground && m.y < 1) hurt(p); continue; }
        if (k === 'jelly') { if (m.ground && m.y < 3) hurt(p); continue; }                    // a jellyfish is jumped over, never on
        if (powered()) { beat(p, 'whack'); m.act = { name: 'whack', at: s.t }; tell('whack'); continue; }   // the drumstick: everything in the way is knocked flying
        if (m.vy < 0 && m.y > lo + (hi - lo) * 0.45) { beat(p, 'stomp'); m.vy = JUMP * 0.62; m.ground = false; m.stompAt = s.t; continue; }   // landed on it
        hurt(p);
      }
      for (const it of pieces) {                                                                // a piece on the list: reached when standing (or jumping) where it stands
        const d = dims(it.kind);
        if (!found(it) && there(it) && lightPiece(it) && Math.abs(it.x - m.x) < d.w / 2 + HALF - 1 && m.y > it.h - 6 && m.y < it.h + d.h - 4) take(it);
      }
      for (const it of scraps) {                                                                // a piece of the message: reached where it lies (or as it falls from a gull)
        const at = !found(it) && scrapAt(it); if (!at) continue;
        const near = Math.abs(at.x - m.x) < SCRAP.w / 2 + HALF - 1, fall = at.falling ? at.h < m.y + TALL - 4 && at.h + SCRAP.h > m.y + 2 : m.y > at.h - 8 && m.y < at.h + SCRAP.h - 2;
        if (near && fall) takeScrap(it, at);
      }
      for (const it of GULLS) {                                                                 // a seagull with a piece: jump into it (it never hurts) and it lets go
        const g = gullCarry(it);
        if (g && Math.abs(g.x - m.x) < 10 + HALF - 2 && g.y - 8 < m.y + TALL && g.y + 8 > m.y) { letGo(it, g); const d = g.x < m.x ? -1 : 1; m.act = { name: 'swat', at: s.t, dir: d }; tell('swat', { d }); }   // swiped at, where it is
      }
      if (!thingGot && haveThing(TH.id)) thingGot = true;                                     // the other one got there first
      if (!thingGot && Math.abs(TH.path[0] - m.x) < 12 && TH.path[1] + 26 > m.y && TH.path[1] - 8 < m.y + TALL) {     // walked into, or caught on a low jump over it
        thingGot = true; Net.send({ type: 'thing', id: TH.id }); beep(784, 988, 1319); cheer(`${thingName(TH.id)}!`);
        intoBag(TH.id, clamp(TH.path[0] - s.cam, 10, W - 10), GY - TH.path[1] - 8);
      }
      for (const it of L.items) {
        if (pieces.includes(it) || it.kind === 'scrap') continue;
        if (it.kind === 'pickup' ? picked() || !sc.pickup : has(it.id)) continue;
        if (Math.abs(it.x - m.x) < 10 && it.h + 6 > m.y && it.h - 6 < m.y + TALL) {
          if (it.kind === 'pickup') {                                                          // the drumstick: held up high for a moment
            live.picked = true; pickedHere = true; Net.send({ type: 'ev', e: 'pick' }); owe('pick', ''); beep(660, 880, 1100);
            m.act = { name: 'pick', at: s.t }; tell('pick'); s.pops.push({ x: it.x, y: it.h + 14, at: s.t, got: 'pickup' }); continue;
          }
          const coin = it.kind === 'coin' || it.kind === 'shell';
          if (it.kind === 'shell') { tell('grab', { id: it.id }); hold(m, it, 'grab'); }        // a shell is picked up (and put away)
          live.got.push(it.id); gotHere.add(it.id); Net.send({ type: 'ev', e: 'got', id: it.id }); owe('got', it.id); beep(coin ? 990 : 660, coin ? 1320 : 990);
          if (it.kind === 'heart') say(live.hp[who] < live.max ? 'Srdíčko navíc!' : 'Srdíčko! (Už máš všechna.)');
          if (it.kind !== 'shell') s.pops.push({ x: it.x, y: it.h + 14, at: s.t, got: it.kind });
        }
      }
      // the partner floating in a bubble: jump into it to let them out
      const b = mateHere() && out(mate()) && t() - s.freed > 1 ? bubbleAt() : null;
      if (b && !m.ground && Math.abs(b.x - m.x) < 14 && m.y + TALL + 4 > b.y - 12) {
        revive();
      }
    }
    // Letting the partner out of the bubble: the room hears where this hero took off from (on their feet, safely),
    // and the partner comes out there, on both phones the same: a step behind this hero (or in front), where the floor
    // is just as high and nothing is in the way, so the two stand side by side, not one inside the other.
    function revive() {
      const m = s.me, side = (q) => q > 8 && q < LEN - 8 && standFloor(q, m.gy + 1) === m.gy && !blocks(q, m.gy, true) && !inWater(q, m.gy);
      const x = [m.gx - m.face * 10, m.gx + m.face * 10].find(side) ?? m.gx;
      s.freed = t(); s.popNear = 0; Net.send({ type: 'ev', e: 'revive', x: Math.round(x), y: Math.round(m.gy) }); beep(523, 659, 784, 1047);
      if (SOFT) { m.inv = Math.max(m.inv, 1.2); cheer(mate() === 'kel' ? 'Volná!' : 'Volný!'); }                             // forgiving: the one who helped is safe a moment too
    }
    // ---- the heavy things, as this phone sees them ----
    const isSet = (h) => ((live && live.set) || []).includes(h.id);
    const upNow = (h) => !!(live && live.carry && live.carry.id === h.id);
    // The end this hero holds up (side -1 the left, 1 the right, 0 alone), or null.
    function carrying() { const c = live.carry; if (!c || c.side[who] === undefined || out(who)) return null; return { h: HEAVY[c.id], side: c.side[who] }; }
    // Where it is: in its place, between the hands of the two carrying it (over the one alone), or where it lies.
    function heavyX(h) {
      if (isSet(h)) return h.to;
      if (upNow(h)) { const by = Object.keys(live.carry.side); return by.length > 1 ? (s.me.x + s.mate.x) / 2 : by[0] === who ? s.me.x : s.mate.x; }
      return live.heavyAt && live.heavyAt[h.id] !== undefined ? live.heavyAt[h.id] : h.x;
    }
    // Standing at a heavy thing lying on the ground, at its level: which end is this one's (with two, the nearer).
    function endNear() {
      const m = s.me; if (!m.ground || m.on || carrying() || s.pull) return null;
      for (const h of HEAVY) {
        if (isSet(h) || upNow(h)) continue;
        const x = heavyX(h); if (Math.abs(m.x - x) > half(h) + 8 || Math.abs(m.y - topAt(x, 4)) > 5) continue;
        return { h, side: mateHere() && !out(mate()) ? (m.x >= x ? 1 : -1) : 0 };
      }
      return null;
    }
    function grabEnd(e) {
      const m = s.me;
      s.grab = { id: e.h.id, side: e.side, at: s.t, sent: s.t }; if (e.side) m.face = -e.side;
      Net.send({ type: 'ev', e: 'grab', id: e.h.id, side: e.side }); beep(330, 392); tell('grip');
      if (e.side) say(theirs(e.h) ? 'Hej rup!' : `Drž! ${heroName(mate())} musí chytit druhý konec.`);
    }
    const theirs = (h) => !!(live.hold && live.hold[mate()] && live.hold[mate()].id === h.id);
    function letGoEnd() { if (!s.grab) return; Net.send({ type: 'ev', e: 'let', id: s.grab.id }); s.grab = null; }
    function putDown() {
      const c = carrying(); s.grab = null; if (!c) return;
      Net.send({ type: 'ev', e: 'drop', id: c.h.id, x: Math.round(heavyX(c.h)) }); beep(220, 180);
    }
    // In its place: what it has become, said on both phones.
    const DONE = { ramp: 'Žebřík stojí! Vylezte nahoru.', bridge: 'Most je hotový!', ute: 'Naloženo!' };
    // ---- a hand up: kneeling at a high edge, a hand held down to the partner below ----
    function handOut() {
      const m = s.me, b = s.mate;
      if (!mateHere() || out(mate()) || m.done || !m.ground || m.on || (s.dir && !s.teeter) || s.duck || carrying() || s.grab || s.pull) return null;
      const dir = Math.sign(b.x - m.x); if (!dir || b.y > m.y - 30 || AIRS.includes(b.pose) && b.y > m.y - 8) return null;
      for (let k = 3; k <= 13; k++) {
        if (floorAt(m.x + dir * k, m.y).f > m.y - 30) continue;                                 // still on top here
        const edge = m.x + dir * (k - 1);
        if ((b.x - edge) * dir < -6 || (b.x - edge) * dir > 44) return null;                   // they are not at the foot of it
        return { dir, x: edge, hx: Math.round(edge + dir * 3), hy: Math.round(m.y - 3) };
      }
      return null;
    }
    // Standing on top of a wall too high for one, the partner below at its foot on the side `dir`.
    const onWall = () => WALLS.find((q) => Math.abs(q.h - s.me.y) < 0.5 && s.me.x + 5 > q.x && s.me.x - 5 < q.x + q.w);
    function waitsBelow(dir) {
      const m = s.me, b = s.mate; if (!mateHere() || out(mate()) || b.y > m.y - 30) return false;
      const w = onWall(); if (!w) return false;
      const edge = dir > 0 ? w.x + w.w : w.x;
      return (b.x - edge) * dir > -10 && (b.x - edge) * dir < 50;
    }
    // Being pulled up: the partner's hand caught on the way up (their word says where it is).
    function caught() {
      const m = s.me, b = s.mate;
      if (s.pull || m.ground || !mateHere() || b.pose !== 'reach' || !b.hand || out(who)) return;
      if (mateAge() > 1.5) return;                                                                // an old word: the hand may not be there any more
      const hy = b.hand.y; if (Math.abs(m.x - b.hand.x) > 14 || m.y + TALL + 4 < hy || m.y > hy - 6) return;
      s.pull = { at: s.t, x0: m.x, y0: m.y, x1: b.hand.x - b.hand.d * 6, y1: b.hand.y + 3 };   // up to where the hand is, just inside the edge
      m.vy = 0; m.inv = Math.max(m.inv, 0.8); beep(523, 784); tell('pulled'); b.act = { name: 'haul', at: s.t };
      if (mateHere()) Net.send({ type: 'fx', k: 'heave' });                                      // on their phone, they heave
    }
    function hauled() {
      const m = s.me, q = s.pull, u = clamp((s.t - q.at) / 0.42, 0, 1), e = 1 - Math.pow(1 - u, 2);
      m.x = q.x0 + (q.x1 - q.x0) * e; m.y = q.y0 + (q.y1 - q.y0) * e + Math.sin(u * Math.PI) * 8; m.walking = false;
      if (u < 1) return;
      s.pull = null; standAt(q.x1, q.y1); landed(m); cheer('Hop!');
    }
    // ---- water across the way: stepped into, it splashes and washes you back to the bank ----
    function wade() {
      const m = s.me;
      for (const st of STREAMS) {
        if (m.y > 2 || m.x < st.x0 + 3 || m.x > st.x1 - 3 || !m.ground) continue;
        const back = m.gx < (st.x0 + st.x1) / 2 ? st.x0 - 9 : st.x1 + 9;                        // back to the bank they came from
        s.pops.push({ x: m.x, y: 2, at: s.t, splash: true }); beep(260, 140);               // no heart lost: only wet, and back on the bank
        if (carrying()) putDown(); else if (s.grab) letGoEnd();
        m.x = back; m.y = topAt(back, HALF - 2); m.vy = 0; m.ground = true; m.push = 0; s.wetAt = s.t; if (mateHere()) Net.send({ type: 'fx', k: 'wet' });
        if (s.t - (s.wadeTold || -9) > 5) { s.wadeTold = s.t; say(HEAVY.some((h) => h.as === 'bridge' && !isSet(h)) ? 'Moc hluboko! Přes vodu je potřeba most.' : 'Moc hluboko!'); }
        return;
      }
    }
    // Every frame: the hand held out (or not), the end held (sent again in case the word was lost), the heavy thing
    // carried to its place, the button's word, and the advice.
    function together() {
      const m = s.me, c = carrying(), r = out(who) ? null : handOut();
      if (m.reach && !r && s.dir === m.reach.dir) s.keepEdge = s.dir;                           // the hand goes in, the arrow to the edge still held
      if (s.dir !== s.keepEdge) s.keepEdge = 0;                                                   // let go of (or turned): free to walk off again
      m.reach = r; if (m.reach) m.face = m.reach.dir;
      if (s.grab && !c && (!live.hold || !live.hold[who] || live.hold[who].id !== s.grab.id) && s.t - s.grab.sent > 1.2 && !live.carry) { s.grab.sent = s.t; Net.send({ type: 'ev', e: 'grab', id: s.grab.id, side: s.grab.side }); }
      if (s.grab && live.carry && !c) s.grab = null;                                           // put down, or in place (by either)
      if (c && Math.abs(heavyX(c.h) - c.h.to) <= 10 && s.t - (s.setSent || -9) > 1) { s.setSent = s.t; Net.send({ type: 'ev', e: 'set', id: c.h.id, x: Math.round(heavyX(c.h)) }); }
      for (const h of HEAVY) if (isSet(h) && !s.inPlace[h.id]) {                                   // just put in place: said once, on both phones
        s.inPlace[h.id] = true; s.grab = null;
        const it = L.items.find((i) => i.kind === h.kind && Math.abs(i.x - h.x) < 2);
        if (it && slots[it.kind] && !seen.has(it.id)) { seen.add(it.id); const el = slots[it.kind]; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }   // in the truck: ticked off the list
        if (s.t > 0.5) { cheer(DONE[h.as] || 'Hotovo!'); beep(523, 659, 784); s.pops.push({ x: h.to, y: 10, at: s.t, dust: true }); }
      }
      const word = c ? 'Polož' : s.grab ? 'Pusť' : endNear() ? 'Zvedni' : 'Hoď';
      if (word !== s.word) { s.word = word; keys.label('throw', word); keys.mark('throw', word === 'Zvedni'); }
      coach();
    }
    // What the hero is doing together with the other, if anything (the word sent to the other phone): pulled up, carrying
    // (walking with it), holding an end, holding out a hand, standing on the partner's head, holding the partner up.
    // A bird flying low, at head height, coming at the hero: the ▼ button lights up (and the first few times, it is said).
    function lowBird() {
      const m = s.me, near = !m.done && m.ground && foesNow().some((p) => {
        const k = kindOf(p.id); if (!['flyer', 'crow'].includes(k) || p.hidden) return false;
        const lo = p.y - SIZE[k][1], dx = p.x - m.x;
        return lo > m.y + DUCK && lo < m.y + TALL && Math.abs(dx) < 64 && (Math.abs(dx) < 20 || p.dir * dx < 0 || s.dir * dx > 0);
      });
      if (near !== !!s.lowNear) { s.lowNear = near; keys.mark('duck', near && !s.duck); }
      else if (near) keys.mark('duck', !s.duck);
      if (near && !s.duck && (s.lowTold || 0) < 3 && s.t - (s.lowSaid || -9) > 6) { s.lowSaid = s.t; s.lowTold = (s.lowTold || 0) + 1; say('Nízko letí pták! Skrč se ▼'); }
    }
    function coPose(m) {
      if (s.pull) return 'pulled';
      const c = carrying(); if (c) return m.walking ? 'haulrun' : 'haul';
      if (s.grab) return 'grip';
      if (m.reach) return 'reach';
      if (s.duck) return 'duck';
      if (m.on) return 'ride';
      if (perched()) return 'boost';
      return null;
    }
    const perched = () => mateHere() && s.mate.pose === 'ride' && Math.abs(s.mate.x - s.me.x) < 10 && !out(mate());
    // A wall too high for one, right in front (within 16): its height above the feet (and whether it waits for a ladder).
    function wallAhead() {
      const m = s.me, d = m.face, gap = (q) => (d > 0 ? q.x - m.x : m.x - (q.x + q.w));
      return solids().find((q) => gap(q) > -2 && gap(q) < HALF + 16 && q.h - m.y >= HIGH + 2 && q.kind !== 'rung') || null;
    }
    const tallAhead = () => { const b = wallAhead(); return b ? b.h - s.me.y : 0; };
    const ladderFor = (b) => HEAVY.find((h) => h.as === 'ramp' && h.lean && h.lean.wall === b.x && !isSet(h));
    // What to do together, said as each moment comes (with two): a wall too high, the partner up there, a heavy thing.
    function coach() {
      const m = s.me, b = s.mate; if (!mateHere() || s.over || out(who) || m.done || (s.lone && s.lone.ring)) return;   // quiet while the bubble is coming
      const them = heroName(mate()), c = carrying(), end = !c && !s.grab && endNear();
      let key = null, text = '';
      if (s.pull) key = 'pull';
      else if (c && c.side && s.tug > 0.5) { key = 'tug'; text = `Pomalu! ${them} musí jít taky.`; }
      else if (c && c.side) { key = 'carry' + c.h.id; text = 'Neste to spolu ke značce!'; }
      else if (s.grab && s.grab.side) { const t2 = live.hold && live.hold[mate()]; key = 'grip'; text = t2 && t2.id === s.grab.id && t2.side === s.grab.side ? 'Chyťte to každý z jedné strany!' : `Drž! ${them} musí chytit druhý konec.`; }
      else if (end && end.side) { key = 'heavy' + end.h.id; text = theirs(end.h) ? `${them} drží konec. Zvedni!` : 'Tohle je moc těžké. Zvedněte to spolu, každý z jedné strany!'; }
      else if (m.reach) { key = 'reach'; text = `Podáváš ruku. ${them}, vyskoč!`; }
      else if (b.pose === 'reach' && b.hand && m.y < b.y - 20) { key = 'jumpfor'; text = `Vyskoč a chyť ${ACC[mate()]} za ruku!`; }
      else if (m.on) { key = 'ride'; text = 'Teď skoč nahoru!'; }
      else if (perched()) { key = 'boost'; text = `Drž! ${them} ti stojí na hlavě.`; }
      else if (m.ground && wallAhead() && ladderFor(wallAhead())) { key = 'ladder'; text = 'Moc vysoko, i na hlavě! Přineste spolu žebřík.'; }
      else if (m.ground && wallAhead() && !ladderFor(wallAhead()) && WALLS.includes(wallAhead())) {
        key = out(mate()) ? 'wallout' : Math.abs(b.x - m.x) < 40 ? 'wall' : 'wallwait';
        text = out(mate()) ? `Moc vysoko! Nejdřív vysvoboď ${ACC[mate()]} z bubliny.` : key === 'wall' ? `Moc vysoko! Vyskoč ${DAT[mate()]} na hlavu, nebo počkej, až ${them} vyskočí tobě.` : `Moc vysoko! Počkej na ${ACC[mate()]}.`;
      }
      if (key === s.coachKey && (!text || s.t - s.coachAt < 5)) return;
      s.coachKey = key; if (!key || !text) return;
      s.coachAt = s.t; say(text);
    }
    // ---- left behind: the bubble comes for whoever cannot go on alone ----
    // Between here and the partner, something one cannot get past alone: a wall too high for one (not stood on top
    // of), the house while its ladder still lies in the street, water with no bridge over it yet. Its span across, or null.
    function barrier(x0, x1, y) {
      const w = WALLS.find((b) => b.x + b.w > x0 && b.x < x1 && y < b.h - 1); if (w) return [w.x, w.x + w.w];
      const h = HEAVY.find((h) => !isSet(h) && ((h.as === 'ramp' && h.lean && h.lean.wall > x0 && h.lean.wall < x1 && y < h.lean.to - 1)
        || (h.as === 'bridge' && h.over && h.over.x1 > x0 && h.over.x0 < x1)));
      return !h ? null : h.as === 'ramp' ? [h.lean.wall, h.lean.wall] : [h.over.x0, h.over.x1];
    }
    // With two, each phone counts how long its own hero has been left behind: the partner ahead (further on, up on top,
    // or at the door), the two not doing anything together, and not getting any nearer. A wall between them that needs
    // both, and this hero by it: 15 s; far apart (or the partner at the door) and standing about: 30 s (25 s); otherwise
    // never (looking for something, on open ground or back behind a wall, is not being stuck). For the last 6 s a ring
    // of little bubbles closes round the hero (a tap floats at once); then they float to the partner in the bubble,
    // with all their hearts.
    // Doing something together stops the count only next to each other: one holding an end, or the hand out, far
    // away from the other is no help to them (each may be waiting for the other for ever). And even next to each
    // other, after 20 s of it with nothing coming of it (a hand missed again and again), the count goes on. Far
    // apart, one at an end with nothing between them is only waiting for the other to come and take the other end.
    const RING = 6, WITH = ['reach', 'ride', 'boost', 'haul', 'haulrun', 'grip', 'pulled'];      // the partner's poses for doing something together
    function lonely(dt) {
      const m = s.me, b = s.mate, q = s.lone || (s.lone = { n: 0, still: 0, ref: null, box: null, ring: null, sent: -9, wait: false, with: 0 });
      const stop = () => { q.n = 0; q.still = 0; q.ref = null; q.box = null; q.ring = null; };
      if (!mateHere() || !live.float || s.over || s.t <= 3 || out(who) || out(mate()) || m.done || (live.fin && live.fin[who])) { q.wait = false; q.with = 0; return stop(); }
      const door = !!(live.fin && live.fin[mate()]), bx = b.tx === null ? b.x : b.tx, by = b.tx === null ? b.y : b.ty, mx = m.gx, my = m.gy;   // where I last stood, not where a jump has taken me
      const ahead = door || bx - mx > 24 || (Math.abs(bx - mx) <= 24 && by - my > 30);
      if (!ahead) { q.wait = false; q.with = 0; return stop(); }
      // not heard for a while (a tunnel): the count waits, and so does the ring
      if (mateHeard() >= 3) { q.ring = null; if (!q.wait) { q.wait = true; say(`Čekáme na ${ACC[mate()]}…`); } return; }
      q.wait = false;
      const near = !door && Math.abs(bx - mx) < 80 && Math.abs(by - my) <= 100;                 // within reach: at the foot of the wall the other is on
      const mine = s.grab || endNear() || m.reach, span = barrier(Math.min(mx, bx), Math.max(mx, bx), my);
      const both = near && (mine || WITH.includes(b.pose));
      // at an end (or with the hand out), waiting for a partner who can walk over to take the other: not stuck
      const waits = !near && mine && !door && !span;
      q.with = both ? q.with + dt : 0;
      if (carrying() || s.pull || m.on || perched() || waits || (both && q.with < 20)) return stop();
      const d = door ? Math.abs(L.goal - mx) + Math.abs(L.top(L.goal, 2) - my) : Math.abs(bx - mx) + Math.abs(by - my);
      if (q.ref === null || d < q.ref - 24) { stop(); q.ref = d; }                               // nearer than ever since the count began: getting there by themselves
      const bx0 = q.box;
      if (!bx0 || Math.max(bx0.x1, mx) - Math.min(bx0.x0, mx) > 48 || Math.max(bx0.y1, my) - Math.min(bx0.y0, my) > 48) { q.box = { x0: mx, x1: mx, y0: my, y1: my }; q.still = 0; }
      else Object.assign(bx0, { x0: Math.min(bx0.x0, mx), x1: Math.max(bx0.x1, mx), y0: Math.min(bx0.y0, my), y1: Math.max(bx0.y1, my) });
      q.n += dt; q.still += dt;
      const wall = !!span && (mx < span[0] ? span[0] - mx : mx > span[1] ? mx - span[1] : 0) <= 80;
      const far = Math.abs(bx - mx) > 160 || by - my > 40;
      // by a wall: however they move about at it; otherwise only standing about (one walking to and fro before the
      // door, looking for something, is not stuck)
      const due = wall ? 15 : door ? 25 : far ? 30 : Infinity, u = wall ? q.n : Math.min(q.n, q.still);
      if (u < due - RING) { q.ring = null; return; }
      const dots = clamp(Math.floor((u - (due - RING)) / 0.15) + 1, 1, 40), text = `Bublina tě donese ke ${DAT[mate()]}.`;
      if (!q.ring) { q.ring = { dots, beep: s.t }; beep(330, 440); say(text); }
      else { q.ring.dots = dots; if (s.t - q.ring.beep >= 2) { q.ring.beep = s.t; beep(330, 440); } }
      if (view.tip.textContent === text) s.tipAt = s.t;                                          // the tip stays while the ring closes
      if (u >= due) floatOff();
    }
    // Off in the bubble: the room hears it (and, if it has not taken it in 3 s, hears it again while it is still due).
    // It says how many times this hero has floated, as far as this phone knows: a word that comes late, after the room
    // has already taken it (or after they were let out again), is not taken twice.
    function floatOff() { const q = s.lone; if (!q || s.t - q.sent < 3) return; q.sent = s.t; Net.send({ type: 'ev', e: 'float', k: (live.floats && live.floats[who]) | 0 }); }
    // The partner floating after me: once I have stood on my feet, not getting anywhere, with the bubble just over my
    // head for 1.5 s, they are let out here, as if I had jumped into it. A knock, a wave or a step does not start it
    // all over again (it only runs back a little), and with the bubble by me for 4 s and still not out, I am told to
    // jump into it.
    function popFloat(dt) {
      const m = s.me, bb = mateHere() && floating(mate()) && !out(who) ? bubbleAt() : null;
      if (!bb) { s.popWait = 0; s.popNear = 0; return; }
      const dx = Math.abs(bb.x - m.x), dy = Math.abs(bb.y - (m.y + 62));
      const over = m.ground && !m.on && !m.walking && !s.pull && t() - s.freed > 1 && dx <= 12 && dy <= 12;
      s.popWait = over ? (s.popWait || 0) + dt : Math.max(0, (s.popWait || 0) - dt);
      if (s.popWait >= 1.5) { s.popWait = 0; revive(); return; }
      s.popNear = dx < 40 && dy < 40 ? (s.popNear || 0) + dt : 0;
      if (s.popNear >= 4 && t() - (s.popTold || -99) > 8 && !s.over) { s.popTold = t(); say('Vyskoč do bubliny!'); }
    }
    // The closing ring (`n` of its 40 little bubbles), round the whole hero, from the top round: big enough to see on
    // a phone, and a little pulse so the eye goes to it.
    function ring(x, y, n, tt) {
      const r = 27 + (Math.sin(tt * 6) > 0.6 ? 1 : 0);
      for (let a = 0; a < n; a++) {
        const v = a / 40 * Math.PI * 2 - Math.PI / 2, px = Math.round(x + Math.cos(v) * r) - 1, py = Math.round(y + Math.sin(v) * r) - 1;
        rect(px + 1, py + 1, 2, 2, '#3F7FB5'); rect(px, py, 2, 2, a % 5 ? '#BFE8FF' : '#FFFFFF');   // a little bubble, with a shadow to stand out
      }
    }
    const t = () => s.t;
    // How old the partner's newest word of where they are is, in seconds (Infinity before the first): since it came,
    // and how much longer than the quickest of late it took to come. Since anything at all was heard from them.
    const mateAge = () => (s.mate.heard ? (Date.now() - s.mate.heard) / 1000 + (s.mate.late || 0) : Infinity);
    const mateHeard = () => (s.heardAny ? (Date.now() - s.heardAny) / 1000 : Infinity);
    // How much longer than usual a word from the other phone took to come, in seconds. Each word's delay is when it came
    // (by the room's clock, as this phone reckons it) less when it was sent (by the room's clock, as theirs does), so
    // the two reckonings differ by a steady amount; against the quickest delay of late (which creeps up 0.1 s a second,
    // in case a reckoning moves), what is left is how long the word was held up. A word with no time (an older page): 0.
    const ONCE = ['throw', 'act', 'wave', 'hurt', 'wet', 'heave'];                                // words that only show something happening
    function late(m) {
      if (!Number.isFinite(m.w)) return 0;
      const d = (Net.now() - m.w) / 1000, now = Date.now() / 1000, quick = s.quick === undefined ? Infinity : s.quick + 0.1 * (now - s.quickAt);
      if (d < quick) { s.quick = d; s.quickAt = now; return 0; }
      return d - quick;
    }
    function fly(dt) {
      const was = s.shots;
      s.shots = was.filter((sh) => {
        sh.x += sh.vx * dt; sh.vy -= sh.g * dt; sh.y += sh.vy * dt; sh.left -= dt;
        if (sh.slide) {                                                                            // the puck: on the ground, falling off edges
          const floor = L.top(sh.x, 2);
          if (floor > sh.y + 5) return false;                                                     // into a wall
          if (sh.y > floor + 3) { sh.vy -= 700 * dt; sh.y = Math.max(floor + 3, sh.y + sh.vy * dt); } else { sh.y = floor + 3; sh.vy = 0; }
        }
        if (sh.left <= 0 || sh.y < L.top(sh.x) - 2) return false;                               // spent, or into the ground or a wall
        if (!sh.real) return true;
        for (const p of foesNow()) {
          const k = kindOf(p.id); if (k === 'puddle' || k === 'jelly' || p.hidden) continue;
          const [hw, h] = SIZE[k], mid = FLIES.includes(k) ? p.y : p.y + h / 2;
          if (Math.abs(p.x - sh.x) < hw + 4 && Math.abs(mid - sh.y) < h / (FLIES.includes(k) ? 1 : 2) + 6) { beat(p, 'hit'); return false; }
        }
        for (const it of GULLS) { const g = gullCarry(it); if (g && Math.abs(g.x - sh.x) < 12 && Math.abs(g.y - sh.y) < 14) { letGo(it, g); return false; } }   // low in its swoop, even a puck on the sand reaches it
        return true;
      });
      for (const sh of was) if (sh.w === 'kel' && !s.shots.includes(sh) && s.t >= (sh.rel || 0)) s.back.push({ x: sh.x, y: sh.y, at: s.t });   // the bunny hops home to her hand
    }
    if (still) return { scenery: (cam, tt) => { cam = Math.round(cam); scenery(cam, (x) => Math.round(x - cam), (y) => Math.round(GY - y), tt, null); } };
    return {
      s, kind: 'platform',
      control: { hold(dir) { s.held.left = dir < 0; s.held.right = dir > 0; steer(); }, duck(on) { s.held.down = !!on; }, jump, cut, throwIt },
      peek: () => ({ x: s.me.x, y: s.me.y, gx: s.me.gx, gy: s.me.gy, ground: s.me.ground, done: s.me.done, out: out(who), mateOut: mateHere() && out(mate()), face: s.me.face,
        foes: foesNow().map((p) => ({ id: p.id, dx: p.x - s.me.x, y: p.y, dir: p.dir, kind: kindOf(p.id), hidden: !!p.hidden })), wall: solids().filter((b) => b.x - s.me.x > -4 && b.x - s.me.x < 26 && b.h > s.me.y + STEP).map((b) => b.h)[0] || 0,
        // together: on the partner's head, holding a hand out, being pulled up, the end held, what is carried, a wall too
        // high for one in front, the heavy things, the partner (as seen here), the button's word
        on: !!s.me.on, reach: s.me.reach || null, pull: !!s.pull, grab: s.grab, carry: carrying() ? { id: carrying().h.id, side: carrying().side, x: heavyX(carrying().h), to: carrying().h.to } : null,
        tall: tallAhead(), perched: perched(), word: s.word, duck: !!s.duck, mate: mateHere() ? { x: s.mate.x, y: s.mate.y, pose: s.mate.pose, hand: s.mate.hand } : null,
        heavy: HEAVY.map((h) => ({ id: h.id, kind: h.kind, x: heavyX(h), to: h.to, as: h.as, set: isSet(h), up: upNow(h), half: half(h) })),
        hold: live.hold || null, ledges: LEDGES.map((e) => ({ x: e.x, w: e.w, h: e.h })), streams: STREAMS.map((q) => [q.x0, q.x1]),
        duo: mateHere(), teeter: !!s.teeter, walls: WALLS.map((b) => ({ x: b.x, w: b.w, h: b.h })), blocks: solids().map((b) => ({ x: b.x, w: b.w, h: b.h, kind: b.kind })),
        bubble: mateHere() && out(mate()) ? bubbleAt() : null, goal: L.goal, float: floating(who), mateFloat: mateHere() && floating(mate()),
        lone: s.lone ? { n: +s.lone.n.toFixed(2), still: +s.lone.still.toFixed(2), ring: s.lone.ring ? s.lone.ring.dots : 0, wait: s.lone.wait } : null, got: live.got.length, cool: s.me.cool,
        wallL: solids().filter((b) => s.me.x - (b.x + b.w) > -4 && s.me.x - (b.x + b.w) < 26 && b.h > s.me.y + STEP).map((b) => b.h)[0] || 0,
        list: LIST && { left: missing().filter(there).map((it) => ({ kind: it.kind, x: it.x, h: it.h, w: dims(it.kind).w })), hunt: s.hunt, shut: missing().length > 0, news: s.news && !found(s.news) ? s.news.kind : null },
        dives: foesNow().filter((p) => p.tx !== undefined).map((p) => ({ tx: p.tx, warn: p.warn, dive: p.dive })),
        beach: (NOTE || WAVES) && { wave: surf(), deep: DEEP, safe: SAFE.map((b) => ({ x: b.x, w: b.whole || b.w, h: L.top(b.x + (b.whole || b.w) / 2) })), springs: L.springs,
          left: missing().map((it) => { const at = posOf(it); return { id: it.id, x: at.x, h: at.h, gull: !scrapAt(it) }; }), hunt: s.hunt, shut: missing().length > 0, bottle: BOTTLE,
          gulls: GULLS.map((it) => { const g = gullCarry(it); return g && { x: g.x, y: g.y }; }).filter(Boolean), opened: !!s.openAt, wet: s.t - s.wetAt < 0.6 } }),
      sync(n) {
        const wasOut = out(who), mateWas = mateHere() && out(mate()), wasFloat = floating(who), mateFloated = mateHere() && floating(mate());
        for (const id of n.beaten || []) if (!s.popped.has(id) && !live.beaten.includes(id)) {   // knocked out by the other one: it flies off here too
          s.popped.add(id); const f = L.foes[parseInt(id, 10)], p = f && dive(f, L.at(f, s.t));
          if (p && Math.abs(p.x - s.cam - W / 2) < W) s.pops.push({ x: p.x, y: p.y + 10, at: s.t, kind: f.kind, dir: p.dir || 1, away: p.x >= s.mate.x ? 1 : -1, how: 'hit' });
        }
        if (n !== live) for (const [k, o] of s.owe) if (owed(o, n)) s.owe.delete(k);           // the room has it (a state seen here before is not asked: this phone wrote into it)
        live = n;
        if (wasOut && !out(who)) {                                                               // let out of the bubble: where the partner stood (the room says), else as near it as is known
          const f = live.freed && live.freed[who], b = s.mate;
          const at = f ? f : b.tx !== null && mateAge() <= 1.5 ? { x: b.tx, y: b.ty } : s.bub ? { x: s.bub.x, y: s.bub.y - 62 } : { x: b.x, y: b.y };
          standAt(at.x, at.y); s.me.inv = 1.6; s.lone = null;
          // floated: next to the partner (or on alone, the partner just out of hearts, their bubble now following me)
          say(wasFloat ? (out(mate()) ? `Teď jdeš ty! Vysvoboď ${ACC[mate()]} z bubliny.` : `Jsi u ${ACC[mate()]}!`) : who === 'kel' ? 'Jsi volná! Díky.' : 'Jsi volný! Díky.');
        }
        if (!wasOut && out(who)) {
          say(floating(who) ? `Letíš ke ${DAT[mate()]}.` : mateHere() && !out(mate()) ? `Jsi v bublině. ${heroName(mate())} se zastaví a vyskočí pro tebe.` : 'Došla srdíčka.');
          if (floating(who)) beep(330, 440, 587, 784);                                            // up and away: a rising whoosh
        }
        if (mateFloated && !out(mate()) && !out(who)) say(`${heroName(mate())} je u tebe!`);           // the one who floated after me is out, here
        if (!mateWas && !wasOut && mateHere() && out(mate()) && !out(who)) say(floating(mate()) ? `${heroName(mate())} letí za tebou. Zastav se!` : `${heroName(mate())} je v bublině! Zastav se a vyskoč.`);
        if (live.picked && sc.pickup && !s.told) { s.told = true; say(WORLD.items[sc.pickup].dash); }
        const theirs = (it) => s.mate.load && s.mate.load.it === it;                               // held up over their head here, to fly off from there
        for (const it of scraps) if (live.got.includes(it.id) && !seen.has(it.id)) {               // a piece found by the other one: it flies up into the note here too
          seen.add(it.id); const at = posOf(it), x = clamp(at.x - s.cam, 8, W - 8);
          if (!theirs(it)) flyNote(scraps.indexOf(it), x, GY - at.h); s.pops.push({ x: at.x, y: at.h + 6, at: s.t, got: 'scrap' });
        }
        for (const it of pieces) if (live.got.includes(it.id) && !seen.has(it.id) && lightPiece(it)) {    // found by the other one: it flies up into the list here too
          seen.add(it.id); if (!theirs(it)) flyHome(it);
          const x = it.x - s.cam; if (x > -20 && x < W + 20) plus(named(it.kind).replace(/^./, (c) => c.toUpperCase()) + '!', clamp(x, 20, W - 20), GY - it.h - dims(it.kind).h - 14, '#BFE8FF');
        }
        paint();
      },
      fx(m) {
        const b = s.mate, old = late(m);
        s.heardAny = Date.now();
        if (m.k === 'pos' && Number.isFinite(m.n)) {                                            // an older word of where they are, overtaken by a newer one: let go
          if (s.lastN !== undefined && m.n <= s.lastN && s.lastN - m.n < 600000) return;       // (unless their clock jumped back a long way)
          s.lastN = m.n;
        }
        if (ONCE.includes(m.k) && old > 1.5) return;                                            // something they did a while ago (held up on the way): only a picture, let go
        if (m.k === 'pos') {                                                                    // where they are, and how they stand: starting, stopping, taking off and landing show here too
          b.late = old;
          const was = b.pose, now = m.p;
          b.heard = Date.now(); b.tx = m.x; b.ty = m.y; b.face = m.f; b.pose = now; b.bunny = !!m.b; b.hand = now === 'reach' ? { x: m.hx, y: m.hy, d: m.hd < 0 ? -1 : 1 } : null;
          if (WALKS.includes(now) && !WALKS.includes(was)) b.walkAt = s.t;
          if (WALKS.includes(was) && !WALKS.includes(now) && !AIRS.includes(now)) { b.skidAt = s.t; s.pops.push({ x: m.x + m.f * 3, y: m.y, at: s.t, dust: true }); }
          if (AIRS.includes(now) && !AIRS.includes(was) && s.t - b.upAt > 0.3) { b.upAt = s.t; b.upK = 1; }
          if (AIRS.includes(was) && !AIRS.includes(now)) { b.landAt = s.t; b.landK = 1; s.pops.push({ x: m.x, y: m.y, at: s.t, dust: true }); if (b.act && (b.act.name === 'swat' || (b.act.name === 'throw' && s.t - b.act.at >= b.act.rel))) b.act = null; }
          if (now !== was || WALKS.includes(now) || AIRS.includes(now)) b.busyAt = s.t;
        }
        if (m.k === 'throw') {                                                                  // the same arc as on the thrower's phone, wound up and let go here too
          const sh = shoot(mate(), m.x, m.y, m.f, false), rel = clamp(+m.rel || 0, 0, 0.1), air = AIRS.includes(b.pose); if (m.vy !== undefined && !sh.slide) sh.vy = m.vy;
          b.act = throwing(s.t, rel, air, !air && WALKS.includes(b.pose)); sh.rel = s.t + rel; s.shots.push(sh); b.busyAt = s.t;
        }
        if (m.k === 'act') mateAct(m);
        if (m.k === 'wave') s.mateWave = s.t;                                                   // their bubble wobbles, they wave for help
        if (m.k === 'hurt') s.mate.hurt = s.t;
        if (m.k === 'wet') s.mateWet = s.t;
        if (m.k === 'heave') { s.me.act = { name: 'haul', at: s.t }; s.heaveAt = s.t; beep(392, 523); cheer('Hop!'); }   // they caught my hand: I heave them up
      },
      over(won) {
        s.over = true; s.lost = !won; paint();
        if (NOTE) {                                                                              // the bottle opens (see opening), then the card
          view.tip.textContent = ''; s.endIn = won ? 2.4 : 0.9; keys.mark('left', false); keys.mark('right', false);
          if (won) { s.openAt = Math.max(0, s.t); cheer('Hej rup!'); beep(523, 659, 784); }
          return;
        }
        const spent = mateHere() ? 'Došla vám srdíčka. Zkuste to ještě jednou.' : 'Došla ti srdíčka. Zkus to ještě jednou.';   // alone: to one child
        if (LIST) return view.end(won, won ? 'Všechno máme!' : 'Au!', won ? 'Celý seznam je hotový. Jde se zařizovat byt!' : spent);
        const count = (k) => live.got.filter((id) => k.includes(L.items[id].kind)).length, n = count(['coin']), clues = count(['comb', 'clip']), notes = count(['note']);
        const found = cfg.gate === 'salon' ? `Sebrali jste ${n} mincí${clues ? ` a ${clues === 2 ? 'hřeben i sponku' : 'jednu stopu'}` : ''}.` : `Sebrali jste ${notes} not.`;
        view.end(won, won ? (cfg.gate === 'salon' ? 'Jste u kadeřnictví!' : 'Jste nahoře!') : 'Au!', won ? found : spent);
      },
      down() {                                                                                 // tapping the picture: the hero looks up for a moment (only Skok jumps)
        const m = s.me; if (s.over || s.t < 0 || out(who) || m.done) return;
        if (s.lone && s.lone.ring) return floatOff();                                          // the bubble is coming: a tap and off at once
        m.busyAt = s.t; if (m.act && m.act.name !== 'look') return;
        if (!m.act) tell('look'); m.act = { name: 'look', at: s.t };
      },
      move() {},
      update(dt) {
        if (s.over) { if (s.me.done && !out(who)) settle(dt); if (NOTE) opening(dt); return; }   // one who won mid-jump comes down
        s.t = clock(live);
        const m = s.me, now = Date.now();
        // this page stood still for a while (paused, in the background, frozen): nothing was sent either way meanwhile,
        // so the partner's silence is counted from now
        if (s.updAt && now - s.updAt > 1000) s.heardAny = Math.max(s.heardAny || 0, now);
        s.updAt = now;
        if (m.inv > 0) m.inv -= dt;
        if (m.cool > 0) m.cool -= dt;
        if (s.t >= 0 && !out(who)) { move(dt); touch(); lowBird(); }
        together(); lonely(dt); popFloat(dt); resend();
        if (m.wantThrow && m.cool <= 0) { m.wantThrow = false; throwIt(); }
        acts();
        fly(dt); drift(dt);
        if (WAVES) waves();
        if (NOTE) beach();
        if (LIST) {
          for (const id of taken) if (!live.got.includes(id) && s.t - s.sent[id] > 1.5) { s.sent[id] = s.t; Net.send({ type: 'ev', e: 'got', id }); }   // in case it was lost on the way
          for (const it of pieces) if (s.born[it.id] === undefined && there(it)) putOut(it);
          if (!s.allAt && !missing().length && !Object.keys(s.flying).length) {                  // the last piece has landed: the door opens
            s.allAt = s.t; cheer('Máme všechno!'); beep(523, 659, 784, 1047);
            s.strip.classList.add('all'); if (s.hunt) say('Dveře jsou otevřené!');
          }
        }
        if (!m.done && !out(who) && m.x >= L.goal) {
          m.done = true; Net.send({ type: 'ev', e: 'finish' }); beep(784, 988, 1175);
          if (mateHere() && !out(mate()) && !live.fin[mate()]) say(NOTE ? `Počkej na ${heroName(mate())}${mate() === 'ken' ? 'a' : ''}. Láhev otevřete spolu!` : `Hotovo! Počkej, ${heroName(mate())} ještě jde.`);   // the name as it is (Czech would bend it after "na")
        }
        if (NOTE && m.done && mateHere()) { m.x += clamp(SPOT[who] - m.x, -SPEED * dt, SPEED * dt); m.face = 1; }   // at the bottle: a few steps to one's own place at it
        if (live.fin && live.fin[who] === undefined && m.done && Net.now() - (m.sentFin || 0) > 1500) { m.sentFin = Net.now(); Net.send({ type: 'ev', e: 'finish' }); }   // in case the first was lost
        if (mateHere() && s.t - (s.keptAt || -9) > 0.5) { s.keptAt = s.t; try { sessionStorage.setItem('kk-walk', JSON.stringify({ k: live.key + ':' + live.seed, x: Math.round(m.gx), y: Math.round(m.gy) })); } catch (e) { /* no storage */ } }
        // where I am, for the other phone, a few times a second. On a slow line they would queue up and arrive seconds
        // late, so at most 3 are on the way at once (a place is free again once one has got there, or after 4 s); with
        // 3 out this tick is skipped and the next one sends where I am then.
        for (const [k, at] of s.posOut) if (Date.now() - at > 4000) s.posOut.delete(k);
        if (mateHere() && Net.now() - m.sent > 140 && s.posOut.size < 3) {
          m.sent = Net.now();
          const pose = m.done ? (NOTE ? 'heave' : 'cheer') : s.t - s.wetAt < 0.5 ? 'dizzy' : coPose(m) || base(who, m, true);   // at the bottle: holding on to it, waiting
          const k = {}, way = Net.send({ type: 'fx', k: 'pos', x: Math.round(m.x), y: Math.round(m.y), f: m.face, p: pose, ...(bunnyOut(who, m) ? { b: 1 } : {}), ...(pose === 'reach' ? { hx: m.reach.hx, hy: m.reach.hy, hd: m.reach.dir } : {}) });
          if (way && typeof way.then === 'function') { s.posOut.set(k, Date.now()); way.then(() => s.posOut.delete(k)); }
        }
        const b = s.mate; s.mateX0 = b.x;
        if (b.tx !== null) { b.x += (b.tx - b.x) * Math.min(1, dt * 10); b.y += (b.ty - b.y) * Math.min(1, dt * 10); }
        const lead = out(who) && mateHere() ? s.mate : m;                                        // out: the camera follows the one still walking
        s.cam = clamp(lead.x - 72, 0, LEN - W);
        if (s.tipAt && s.t - s.tipAt > 3) { view.tip.textContent = ''; s.tipAt = 0; }
        paint();
      },
      draw() {
        const tt = Math.max(0, s.t), jolt = SOFT && tt - s.quake < 0.25 ? Math.round(Math.sin(tt * 70) * 2) : 0;   // hurt: the picture jolts
        const cam = Math.round(s.cam) + jolt, X = (x) => Math.round(x - cam), Y = (y) => Math.round(GY - y);
        const w = WAVES && surf();
        scenery(cam, X, Y, tt, w);
        for (const it of pieces) if (!found(it) && there(it) && lightPiece(it)) piece(it, X(it.x), Y(it.h), tt);
        for (const it of scraps) scrapDraw(it, X, Y, tt);
        if (!thingGot && !haveThing(TH.id)) { const x = X(TH.path[0]), y = Y(TH.path[1]) - 8 - Math.round(Math.sin(tt * 3) * 2); if (x > -12 && x < W + 12) { thingAt(TH.id, x, y, 14); glint(x + 5, y - 6, tt, 1.8); } }   // the thing to find, on the way
        for (const it of L.items) {
          if (pieces.includes(it) || it.kind === 'scrap') continue;
          if (it.kind === 'pickup' ? picked() || !sc.pickup : has(it.id)) continue;
          const x = X(it.x), y = Y(it.h) - Math.round(Math.sin(tt * 4 + it.id) * 2);
          if (x < -10 || x > W + 10) continue;
          if (it.kind === 'coin') coin(x, y, tt + it.id * 0.3);
          else if (it.kind === 'shell') shell(x, y, tt + it.id * 0.37);
          else if (it.kind === 'heart') { const sz = art('street', 'heart'), k = 1 + Math.sin(tt * 6) * 0.08; if (sz) K.figure('street', x, y + 6, 'heart', 0, false, 12 / sz[1] * k); else { rect(x - 5, y - 4, 4, 4, '#CC2233'); rect(x + 1, y - 4, 4, 4, '#CC2233'); rect(x - 4, y, 8, 3, '#CC2233'); } }
          else if (it.kind === 'pickup') item(sc.pickup, x, y - 6, tt);
          else { const a = CLUES[it.kind]; if (a && K.has(a[0], a[1])) { const sp = K.sprites[a[0]]; K.figure(a[0], x, y + 6, a[1], 0, false, 16 / Math.max(sp.w, sp.h) * 1.2); } else coin(x, y, tt); }
        }
        const now = foesNow();
        for (const p of now) if (p.tx !== undefined) shadow(p, X, Y);                               // where a magpie is about to dive
        for (const p of now) { const x = X(p.x); if (x > -20 && x < W + 20 && p.dive === undefined) foe(kindOf(p.id), x, Y(p.y), p, tt); }
        // knocked out: a pigeon flaps off, a crow tumbles, a cone bursts
        s.pops = s.pops.filter((q) => tt - q.at < 0.8);
        for (const q of s.pops) {
          const u = (tt - q.at) / 0.8, x = X(q.x), y = Y(q.y);
          if (u < 0) continue;                                                                     // one still to come
          if (q.got) { const r = Math.round(u * 10); rect(x - 1, y - 8 - r, 2, 2, '#FFD43A'); rect(x - 6 - r / 2, y - 4 - r, 2, 2, '#FFF1A8'); rect(x + 5 + r / 2, y - 4 - r, 2, 2, '#FFF1A8'); continue; }
          if (q.feathers || q.cork || q.splash || q.kind === 'crab') { beachPop(q, u, x, y); continue; }
          if (q.dust) { if (u < 0.4) { const r = Math.round(u * 20); rect(x - 5 - r, y - 2, 3, 2, '#E9DCCB'); rect(x + 3 + r, y - 2, 3, 2, '#E9DCCB'); rect(x - 3 - r, y - 4, 2, 1, '#F4ECE0'); rect(x + 2 + r, y - 4, 2, 1, '#F4ECE0'); } continue; }
          if (q.kind === 'ibis' || q.kind === 'magpie') { bird(q, u, x, y, tt); continue; }
          if (q.kind === 'pigeon' || q.kind === 'flyer') { if (K.has('prague', 'pigeonfly')) K.figure('prague', x + Math.round(u * 40 * q.dir), y - Math.round(u * 50), 'pigeonfly', tt, q.dir < 0, 0.36); }
          else if (K.has('things', 'flash')) K.figure('things', x, y - Math.round(u * 20), 'flash', 0, false, 0.6);
        }
        // the heroes: the partner from their last word (and what they did, as it is heard of), then me on top (but
        // one standing on the other's head is drawn over them)
        const m = s.me, under = perched();
        const drawMate = () => { if (!mateHere()) return; if (out(mate())) { if (s.bub) bubble(mate(), bubbleAt(), X, Y, tt); } else kid(mate(), s.mate, false, X, Y, tt, false); };
        if (!under) drawMate();
        if (out(who)) { if (mateHere() && s.bub) bubble(who, bubbleAt(), X, Y, tt); else K.hero(who, X(m.x), Y(m.y), 'dizzy', tt, m.face < 0); }
        else kid(who, m, true, X, Y, tt, m.inv > 0 && Math.floor(tt * 14) % 2);
        if (!out(who) && s.lone && s.lone.ring) ring(X(m.x), Y(m.y + 25), s.lone.ring.dots, tt);   // the bubble coming for me
        if (under) drawMate();
        for (const h of HEAVY) if (upNow(h)) heavyDraw(h, X, Y, tt);
        targets(X, Y, tt);
        bunnies(X, Y, tt);
        for (const sh of s.shots) {                                                              // in the air: the puck, the bunny (still in the hand until the release, then leaving it)
          if (sh.rel && tt < sh.rel) continue;
          if (sh.rel && !sh.off) fromHand(sh, sh.w, sh.real ? s.me : s.mate);
          const v = sh.off ? 1 - (tt - sh.off.at) / 0.08 : 0, x = X(sh.x + (v > 0 ? sh.off.x * v : 0)), y = Y(sh.y + (v > 0 ? sh.off.y * v : 0));
          if (sh.w === 'ken') { if (K.has('things', 'puckfly')) K.figure('things', x, y + 4, 'puckfly', 0, sh.vx < 0, 0.45); else rect(x - 4, y - 2, 8, 4, INK); }
          else if (K.has('things', 'bunnyfly')) K.figure('things', x, y + 8, Math.floor(tt * 6) % 2 ? 'bunnyflip' : 'bunnyfly', 0, sh.vx < 0, 0.5);
          else rect(x - 3, y - 3, 6, 6, '#FFF8E7');
        }
        for (const p of now) if (p.dive !== undefined) foe(kindOf(p.id), X(p.x), Y(p.y), p, tt);     // a diving magpie comes down in front of the heroes
        if (NOTE) for (const it of GULLS) gullDraw(it, X, Y, tt);
        if (w) seaFront(w, X, Y, tt);                                                            // the water round everyone's feet, and who is wet
        if (NOTE) { drips(X, Y, tt); if (!s.over) bottleMarks(X, Y, tt); }
        if (LIST || NOTE) pointers(X, Y, tt);
      },
    };
    function say(text) { view.tip.textContent = text; s.tipAt = s.t || 0.01; }
    // ---- acting it out: every press shows at once on this phone, and on the other one as soon as the word comes ----
    // An act started here, for the other phone to play too (the room passes fx on as they are).
    function tell(a, extra) { if (mateHere()) Net.send({ type: 'fx', k: 'act', a, ...extra }); }
    // What the other phone is told about how one stands (between acts): walking, in the air or resting, with the
    // stick or the bunny (carry, airgear, idle), without the bunny while it is out (run, jump, stand), or with the drumstick.
    function base(w, b) {
      const pw = powered(), bun = bunnyOut(w, b);
      if (!b.ground) return pw || bun ? 'jump' : 'airgear';
      if (b.walking) return pw || bun ? 'run' : 'carry';
      return pw ? 'drumhit' : bun ? 'stand' : 'idle';
    }
    // Kellyn's bunny is out from the moment she lets go until it has hopped back into her hands.
    function bunnyOut(w, b) {
      if (w !== 'kel') return false;
      const here = s.shots.some((sh) => sh.w === 'kel') || s.back.length > 0;
      return here || (b !== s.me && !!b.bunny && s.t - b.backAt > 0.6);                         // the other phone's word, for a throw not heard of here
    }
    function overhead(w) { return w === 'kel' ? 44 : 51; }                                     // the foot of what they lift (her hands are at her head)
    // Picked up: held up a moment, then off it flies (into the list, into the note; a shell is put away). Furniture is
    // heaved up over the head (0.5 s); a piece of the message or a shell is picked up (0.3 s), or, without stopping,
    // shown over the head (0.2 s). `ghost`: the other's, already flying here: only the act is played.
    function hold(b, it, how, ghost) {
      if (b.load) finish(b);                                                                    // still holding the last one: off it goes now
      const moving = b === s.me ? b.walking || !b.ground : WALKS.includes(b.pose) || AIRS.includes(b.pose);
      b.load = { it, how, at: s.t, dur: how === 'lift' ? ACT.lift : moving ? 0.2 : ACT.grab, ghost };
      if (!ghost && how === 'lift') s.flying[it.kind] = true;                                  // its place on the list waits for it
      if (!ghost && it.kind === 'scrap') s.noteFly[scraps.indexOf(it)] = true;                  // and so does the note
      if (how === 'lift' || !moving) b.act = { name: how, at: s.t };
      b.busyAt = s.t;
    }
    function finish(b) {
      const q = b.load; b.load = null; if (!q || q.ghost) return;
      const at = q.drawn || { x: b.x - s.cam, y: GY - b.y - overhead(b === s.me ? who : mate()) };   // where it was last seen (on the screen)
      if (b !== s.me) seen.add(q.it.id);
      if (q.how === 'lift') flyHome(q.it, { x: at.x, y: at.y, k: 0.4 });
      else if (q.it.kind === 'scrap') flyNote(scraps.indexOf(q.it), at.x, at.y);
      else s.pops.push({ x: at.x + s.cam, y: GY - at.y + 4, at: s.t, got: 'shell' });           // a shell: put away, with a sparkle
    }
    // Every frame: acts that are over end (pointing ends as soon as they walk on), what is held up flies off, and the
    // bunny that has hopped home is back in her hands.
    function acts() {
      for (const b of [s.me, s.mate]) {
        const a = b.act, walking = b === s.me ? b.walking : WALKS.includes(b.pose);
        if (a && (s.t - a.at >= (a.end || ACT[a.name]) || (a.name === 'knock' && s.t - a.at > 0.4 && walking))) b.act = null;
        if (b.load && s.t - b.load.at >= b.load.dur) finish(b);
      }
      const kel = who === 'kel' ? s.me : s.mate;
      s.back = s.back.filter((q) => s.t - q.at < 0.35 || ((kel.backAt = s.t), false));
    }
    // An act of the other one's, heard of: played here as it was there.
    function mateAct(m) {
      const b = s.mate, it = m.id !== undefined ? L.items[m.id | 0] : null; b.busyAt = s.t;
      if (m.a === 'jump') { b.upAt = s.t; b.upK = 1; }
      else if (m.a === 'boing') { const sp = L.springs[m.i | 0]; if (sp) sp.at = s.t; b.upAt = s.t; b.upK = 1.6; }
      else if (m.a === 'knock') { b.act = { name: 'knock', at: s.t, dir: m.d < 0 ? -1 : 1 }; s.mateBump = s.t; }
      else if ((m.a === 'lift' || m.a === 'grab') && it) hold(b, it, m.a, it.kind !== 'shell' && seen.has(it.id));
      else if (ACT[m.a]) b.act = { name: m.a, at: s.t, dir: m.d ? (m.d < 0 ? -1 : 1) : 0 };
    }
    // The thrown thing starts in the hand that throws it (then goes its own way: see the drawing of s.shots).
    function fromHand(sh, w, b) {
      const o = acting(w, b, b === s.me, s.t), dir = o.flip ? -1 : 1;
      const h = o.pose === 'jump' ? { x: JUMPFIST[w][0] * dir, y: JUMPFIST[w][1] } : K.hand(w, o.pose, w === 'kel' && o.pose === 'airgear' ? 0 : o.k, o.flip);
      sh.off = { x: b.x + o.dx * dir + h.x - sh.x, y: b.y - o.dy - h.y - sh.y, at: s.t };
    }
    // What a hero shows this moment (the conventions every level follows): the pose and its frame (k, and f for
    // K.hero), a nudge forward (dx) and down (dy), a squash about the feet (sx, sy), which way they face, where the stick
    // or the bunny is (in the hands as drawn: 'hand'; lying at the feet: 'feet'; on the back while the drumstick is
    // out: 'back'; flying: 'none'), and what else is drawn: the drumstick in a fist (`stick`: the pose whose fist),
    // the pair held up (`sticks`), a flash, a swoosh.
    function acting(w, b, mine, tt) {
      const o = { pose: 'idle', k: 0, f: 0, dx: 0, dy: 0, sx: 1, sy: 1, flip: b.face < 0, gear: 'hand', stick: null, sticks: false, flash: false, swoosh: false };
      const pick = (pose, k) => { o.pose = pose; o.k = k; o.f = K.frame(k); };
      const pw = powered(), bun = bunnyOut(w, b), air = mine ? !b.ground : AIRS.includes(b.pose), walking = mine ? b.walking : WALKS.includes(b.pose);
      const drum = () => { o.gear = bun ? 'none' : 'back'; }, down = () => { if (walking || air) drum(); else o.gear = bun ? 'none' : 'feet'; };   // hands busy on the move: the gear rides on the back, never sliding along at the feet
      const whack = (k) => { if (air) { pick('jump', 0); o.stick = 'jump'; } else pick('drumhit', k); drum(); };   // the drumstick's hit: standing, or held out in the air (never a standing frame in the air)
      const stepTo = (go) => { pick(pw || bun ? 'run' : 'carry', 0); o.f = tt; o.flip = go < 0; };   // at the bottle: a few steps to one's own end of it
      const rest = () => {                                                                       // standing: breathing, tapping the drumstick, or empty-handed while the bunny is out
        if (pw) { pick('drumhit', Math.floor(tt * 2) % 2); o.f = K.loop(tt, 2); drum(); }
        else { pick(bun ? 'stand' : 'idle', Math.floor(tt * 1.5) % 2); o.f = K.loop(tt, 1.5); if (bun) o.gear = 'none'; }
      };
      if (s.lost) { pick('dizzy', 0); down(); return o; }
      const u = s.openAt ? tt - s.openAt : -1;
      if (u >= 0 && lifters().some(([v]) => v === w)) {                                         // the bottle: shaken loose together, then held up high
        const two = lifters().length > 1, go = two ? SPOT[w] - b.x : 0;                          // with two, each at their own end of it (the gear slung on the back)
        if (Math.abs(go) > 1.5) { stepTo(go); return o; }                                        // the one who came last steps over first
        if (u < 0.45) { const p = Math.sin(u * 45) > 0; pick('heave', p ? 1 : 0); o.dx = p ? -1 : 1; }
        else { pick('lift', 1); if (u < 0.53) o.sy = 0.96; o.dy = -joy(u); }
        o.flip = two && w === 'ken'; if (two) drum(); else down(); return o;
      }
      if (mine ? b.done : b.pose === 'cheer' || b.pose === 'heave') {
        const go = NOTE && mateHere() && !s.over ? SPOT[w] - b.x : 0;
        if (Math.abs(go) > 1.5) { stepTo(go); return o; }
        if (NOTE && !s.over && mateHere()) { pick('heave', 0); o.dy = tt % 0.5 < 0.12 ? -2 : 0; o.flip = w === 'ken'; drum(); return o; }   // at the bottle: holding on, hopping to call the other
        pick('cheer', 0); down(); return o;
      }
      const wet = tt - (mine ? s.wetAt : s.mateWet);
      if (tt - (b.hurt === undefined ? -9 : b.hurt) < 0.45 || wet < 0.5) {                      // hurt: dizzy; a wave: flung back, then sat down by it
        if (wet < 0.15) { pick('shrug', 0); o.dx = -1; } else pick('dizzy', 0);
        down(); return o;
      }
      // together: heaving the partner up by the hand, kneeling at the edge with a hand down (or holding an end, waiting
      // for the other), carrying a heavy thing over the head (the gear on the back), holding the partner up, pulled up
      const co = mine ? coPose(b) : b.pose;
      if (co === 'duck') {                                                                      // crouched (▼): squatting low, a throw from down there
        const a = b.act, t = a ? tt - a.at : 9, threw = a && a.name === 'throw' && t < a.rel + 0.2, d = mine ? tt - (b.duckAt || -9) : 9;
        if (threw) { pick(t < a.rel ? 'aim' : 'shoot', 0); o.flash = t >= a.rel && t < a.rel + 0.08 && w === 'ken'; o.swoosh = t >= a.rel && t < a.rel + 0.08 && w === 'kel'; }
        else pick('surf', 0);
        o.sx = 1.05; o.sy = d < 0.06 ? 0.8 : 0.62; if (pw) drum(); else if (bun) o.gear = 'none'; return o;
      }
      if (b.act && b.act.name === 'haul' && tt - b.act.at < ACT.haul) { const v = tt - b.act.at; pick(v < 0.15 ? 'heave' : 'lift', 1); if (v >= 0.15) o.dy = -1; drum(); return o; }
      if (co === 'reach' || co === 'grip') { pick('heave', 0); if (bun) o.gear = 'none'; else o.gear = 'feet'; return o; }
      if (co === 'haul' || co === 'haulrun') { const k = co === 'haulrun' ? Math.floor(tt * 6) % 2 : 1; pick('lift', k); if (co === 'haulrun' && !k) o.dy = -1; drum(); return o; }
      if (co === 'boost') { pick('lift', 1); drum(); return o; }
      if (co === 'pulled') { pick(bun ? 'jump' : 'airgear', 0); if (bun) o.gear = 'none'; return o; }
      const a = b.act, t = a ? tt - a.at : 0;
      if (a && a.name === 'throw') {                                                            // wind up, let go (the flash, the swoosh), follow through
        const after = t >= a.rel, fresh = after && t < a.rel + 0.08;
        const bare = w === 'kel' && (s.back.length > 0 || s.shots.some((sh) => sh.w === 'kel' && sh.rel < a.at + a.rel - 1e-6));   // her last bunny still out: her hands are empty until this one leaves them
        if (pw) { whack(after ? 1 : 0); if (air) o.dx = after ? 1 : -1; o.flash = fresh; }
        else if (air) { pick(bare && !after ? 'jump' : 'airgear', after ? 1 : 0); o.flash = fresh && w === 'ken'; o.swoosh = fresh && w === 'kel'; }
        else {
          if (!after) { pick(bare ? 'throw' : 'aim', 0); o.dx = -1; } else if (w === 'ken' && !a.walk && t < 0.15) pick('swing', 0); else { pick('shoot', 0); o.dx = 1; }
          o.flash = fresh && w === 'ken'; o.swoosh = fresh && w === 'kel';
        }
        return o;
      }
      if (a && a.name === 'twitch') {                                                           // pressed too soon: a twitch, so the press shows
        if (pw) whack(0); else if (air) pick(bun ? 'jump' : 'airgear', 0); else pick(bun ? 'throw' : 'aim', 0);   // her bunny out: an empty-handed wind-up
        if (bun) o.gear = 'none';
        o.dy = 1; return o;
      }
      if (a && a.name === 'whack') { whack(t < 0.12 ? 0 : 1); o.dx = -Math.round(2 * (1 - t / ACT.whack)); o.flash = t < 0.1; return o; }
      if (a && a.name === 'pick') { pick('cheer', 0); o.sticks = true; if (!air) o.dy = -Math.round(Math.sin(Math.min(1, t / ACT.pick) * Math.PI) * 3); drum(); return o; }   // the gear goes on the back for the drumstick's run
      if (a && a.name === 'lift') { if (t < 0.1) pick('heave', 0); else { pick('lift', walking || air ? Math.floor(tt * 6) % 2 : 1); if (t < 0.18) o.sy = 0.96; } down(); return o; }
      if (a && a.name === 'grab') { if (t < 0.1) pick('heave', 0); else { pick('stand', 0); o.f = K.loop(tt, 1.5); } down(); return o; }
      if (a && a.name === 'knock') { if (t < 0.4) pick('tap', t % 0.2 < 0.08 ? 0 : 1); else { pick('point', 1); o.flip = a.dir < 0; } o.gear = bun ? 'none' : 'feet'; return o; }   // at the door (walked into): the gear put down at once
      if (a && a.name === 'swat') {                                                             // into the gull: a swipe at it (the stick's blade, or the bunny held out at it)
        if (a.dir) o.flip = a.dir < 0;
        if (air) pick(bun ? 'jump' : 'airgear', w === 'kel' ? 0 : 1); else pick(bun ? 'shoot' : 'swing', 0);
        o.flash = t < 0.1; if (w === 'kel' && !air) o.hit = 'shoot'; if (bun) o.gear = 'none'; return o;   // her swing holds the bunny back: the hit is at her front hand
      }
      if (a && a.name === 'look' && !air && !walking) {                                         // the picture tapped: perking up, the gear kept in the hands (with it put away, a little cheer)
        if (pw || bun) { pick('cheer', 0); o.dy = -1; drum(); return o; }
        rest(); o.sx = 0.96; o.sy = 1.06; o.dy = -1; return o;
      }
      if (air) {                                                                                // in the air: holding the gear (taking off stretched, a stomp squashed)
        pick(pw || bun ? 'jump' : 'airgear', 0);
        if (pw) { drum(); o.stick = 'jump'; } else if (bun) o.gear = 'none';
        const up = tt - b.upAt, len = b.upK > 1 ? 0.12 : 0.08;
        if (up < len) { o.sx = 1 - 0.08 * b.upK; o.sy = 1 + 0.12 * b.upK; } else if (tt - b.stompAt < 0.06) { o.sx = 1.1; o.sy = 0.86; }
        if (a && a.name === 'look') o.dy = -1;
        return o;
      }
      if (tt - b.landAt < 0.08) { rest(); o.sx = 1 + 0.1 * b.landK; o.sy = 1 - 0.15 * b.landK; return o; }   // landed: squashed for a moment
      if (walking || tt - b.skidAt < 0.1) {                                                     // walking (leaning into it at first), or skidding to a stop
        const v = tt - b.walkAt, skid = !walking;
        pick(pw || bun ? 'run' : 'carry', skid ? 2 : v < 0.06 ? 0 : Math.floor(v * 9) % 4); o.f = skid ? K.frame(2) : v < 0.06 ? K.frame(0) : v;
        if (!skid && v < 0.06) o.dx = 1;
        if (pw) { drum(); o.stick = 'run'; } else if (bun) o.gear = 'none';
        if (a && a.name === 'look') o.dy = -1;
        return o;
      }
      rest();
      // standing still a while: now and then a glance at the other one (or at what is coming), and at a piece a
      // neighbour has just put out
      const news = LIST && s.news && !found(s.news) && tt - (s.born[s.news.id] || -9) < 1.2 ? s.news.x : null;
      const quiet = tt - b.busyAt, near = news !== null ? news : quiet > 3 && (quiet - 3) % 4 < 0.5 ? lookAt(b, mine) : null;
      if (near !== null && Math.abs(near - b.x) > 4) o.flip = near < b.x;
      return o;
    }
    function lookAt(b, mine) {
      if (!mine) return out(who) ? null : s.me.x;
      if (mateHere() && !out(mate())) return s.mate.x;
      const p = foesNow().filter((q) => !q.hidden && Math.abs(q.x - b.x) < 110 && Math.abs(q.x - b.x) > 12).sort((p1, p2) => Math.abs(p1.x - b.x) - Math.abs(p2.x - b.x))[0];
      return p ? p.x : null;
    }
    // A hero drawn as acting() says, with what goes with it: the gear at the feet or on the back (behind them), the
    // drumstick in the fist, the flash of a hit, a swoosh, and what they hold up.
    function kid(w, b, mine, X, Y, tt, blink) {
      const o = acting(w, b, mine, tt); if (blink) return;
      const dir = o.flip ? -1 : 1, x = X(b.x) + o.dx * dir, y = Y(b.y) + o.dy;
      const at = (pose, k) => { const h = K.hand(w, pose, k, o.flip); return { x: x + h.x * o.sx, y: y + h.y * o.sy }; }, fist = { x: x + JUMPFIST[w][0] * dir, y: y + JUMPFIST[w][1] };
      if (o.gear === 'feet') gearAtFeet(w, x, y, o.flip);
      if (o.gear === 'back' && w === 'ken') onBack(w, x, y, dir, o.pose);
      if (o.sx !== 1 || o.sy !== 1) { ctx.save(); ctx.translate(x, y); ctx.scale(o.sx, o.sy); K.hero(w, 0, 0, o.pose, o.f, o.flip); ctx.restore(); }
      else K.hero(w, x, y, o.pose, o.f, o.flip);
      if (o.gear === 'back' && w === 'kel') onBack(w, x, y, dir, o.pose);
      if (o.stick && (live.power - Net.now() > 1500 || Math.floor(tt * 8) % 2)) {               // blinking as the drumstick's time runs out
        const p = o.stick === 'jump' ? fist : at(o.stick, o.k); drumstick(p.x, p.y, dir);
      }
      if (o.sticks && K.has('strahov', 'sticks')) { const p = at('cheer', 1); K.figure('strahov', p.x, p.y + 3, 'sticks', 0, o.flip, 0.3); }
      if (o.flash && K.has('things', 'flash')) { const p = o.stick === 'jump' ? { x: fist.x + dir * 5, y: fist.y - 10 } : o.pose === 'jump' ? fist : at(o.hit || o.pose, o.hit ? 0 : o.k); K.figure('things', p.x, p.y + 5, 'flash', 0, false, 0.3); }   // at the drumstick's tip in the air
      if (o.swoosh) { const p = at(o.pose, o.k); rect(p.x - dir * 4, p.y - 1, 3, 1, '#FFFFFF'); rect(p.x - dir * 6, p.y + 1, 3, 1, '#FFFFFF'); }
      if (b.load && !b.load.ghost) heldUp(w, b, o, x, y, tt, at);
    }
    // What a hero has picked up: low in the hands as they heave, up between the hands as they lift it, in the hands
    // standing, or over the head while they walk (or jump) on. Remembered where it was drawn, to fly off from there.
    function heldUp(w, b, o, x, y, tt, at) {
      const q = b.load, kind = q.it.kind, t = tt - q.at;
      const [sheet, k] = kind === 'scrap' ? ['bondilife', 0.5] : kind === 'shell' ? ['beach', 12 / ((art('beach', 'shell') || [12, 12])[1])] : [dims(kind).sheet, dims(kind).k * 0.4];
      if (!K.has(sheet, kind)) return;
      const top = { x: at('lift', 1).x, y: y - overhead(w) * o.sy };
      let p;
      if (o.pose === 'lift') { const lo = at('heave', 0), v = clamp((t - 0.1) / 0.08, 0, 1); p = { x: lo.x + (at('lift', o.k).x - lo.x) * v, y: lo.y + 3 + (top.y - lo.y - 3) * v }; }
      else if (o.pose === 'heave') { const lo = at('heave', 0); p = { x: lo.x, y: lo.y + 3 }; }
      else if (o.pose === 'stand') { const h = at('stand', 0); p = { x: h.x, y: h.y + 4 }; }
      else p = { x, y: y - 55 };
      K.figure(sheet, Math.round(p.x), Math.round(p.y), kind, 0, false, k);
      q.drawn = { x: p.x, y: p.y };
    }
    // The drumstick in a fist: a short wooden stick pointing up and forward, its tip lighter (drawn on the fine grid).
    function drumstick(x, y, dir) {
      for (let i = 0; i < 11; i++) {
        const px = x + dir * i * 0.5 - 0.5, py = y - 1 - i * 0.9;
        ctx.fillStyle = '#6B4220'; ctx.fillRect(px + dir * 0.5, py + 0.5, 1, 1);
        ctx.fillStyle = i > 8 ? '#F3E2B8' : '#C98A4B'; ctx.fillRect(px, py, 1, 1);
      }
    }
    // While the drumstick is out: Kendrick's hockey stick is slung across his back (drawn behind him, on the fine grid:
    // the shaft from the hip to the neck, the taped blade low behind), Kellyn's bunny rides on her back, peeking over
    // her shoulder (drawn in front of her).
    function onBack(w, x, y, dir, pose) {
      const low = pose === 'jump' || pose === 'heave' ? 6 : 0;
      if (w === 'kel') { if (K.has('things', 'bunny')) K.figure('things', x - dir * 8, y - 30 + low, 'bunny', 0, dir < 0, 0.3); return; }
      const ax = -15, ay = -14 + low, bx = 1, by = -50 + low, n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
      ctx.fillStyle = '#1E1E24';
      for (let i = 0; i <= n; i++) ctx.fillRect(x + dir * (ax + ((bx - ax) * i) / n) - 0.5, y + ay + ((by - ay) * i) / n - 0.5, 1, 1);
      ctx.fillStyle = '#F4F4F0'; for (let i = 0; i < 4; i++) ctx.fillRect(x + dir * (ax - i * 0.8) - 0.5, y + ay + 0.5 - i * 0.2, 1, 1.5);
    }
    // Kellyn's bunny, its flight over (spent, or it hit something), hops back to her hands on a low arc.
    function bunnies(X, Y, tt) {
      if (!K.has('things', 'bunnyfly')) return;
      const b = who === 'kel' ? s.me : s.mate, walking = b === s.me ? b.walking : WALKS.includes(b.pose), h = K.hand('kel', walking ? 'carry' : 'idle', 0, b.face < 0);
      for (const q of s.back) {
        const u = clamp((tt - q.at) / 0.35, 0, 1), tx = b.x + h.x, ty = b.y - h.y;
        const x = q.x + (tx - q.x) * u, y = q.y + (ty - q.y) * u + Math.sin(u * Math.PI) * 10;
        K.figure('things', X(x), Y(y) + 8, Math.floor(tt * 8) % 2 ? 'bunnyflip' : 'bunnyfly', 0, tx < q.x, 0.5);
      }
    }
    // A piece on the list, standing on the kerb: it glints now and then, so it reads as something to take, and gives a
    // little hop when someone comes close.
    function piece(it, x, foot, tt) {
      const d = dims(it.kind); if (x < -d.w || x > W + d.w) return;
      const m = s.me, close = !out(who) && Math.abs(m.x - it.x) < d.w / 2 + 24 && Math.abs(m.y - it.h) < 30;
      const u = (tt - (s.born[it.id] || -9)) / 0.5;                                             // just put out: it drops in and bounces once
      const lift = u < 0.7 ? Math.round(36 * (1 - u / 0.7) * (1 - u / 0.7)) : u < 1 ? Math.round(Math.sin((u - 0.7) / 0.3 * Math.PI) * 4) : 0;
      K.figure(d.sheet, x, foot - lift - (close ? Math.round(Math.abs(Math.sin(tt * 9))) : 0), it.kind, 0, false, d.k);
      for (let i = 0; i < 3; i++) {
        const ph = (tt * 0.9 + i / 3 + it.id * 0.37) % 1; if (ph > 0.32) continue;
        const r = Math.round(Math.sin(ph / 0.32 * Math.PI) * 2), gx = Math.round(x + [-0.42, 0.38, -0.05][i] * d.w), gy = Math.round(foot - [0.7, 0.45, 1][i] * d.h);
        rect(gx - r, gy, r * 2 + 1, 1, '#FFF1A8'); rect(gx, gy - r, 1, r * 2 + 1, '#FFF1A8'); rect(gx, gy, 1, 1, '#FFFFFF');
      }
    }
    // The goal in Sydney: the entrance of Sami's new glass tower, its storeys going up out of the picture. The glass
    // door wears a padlock until the list is complete; then the padlock drops off and the door slides open.
    function tower(x, tt) {
      if (x < -80 || x > W + 80 || !K.has('storeys', 'lobby')) return;
      const k = 2, foot = GY + 2, fill = (a, b, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(a, b, w, h); };
      ['lobby', 'floor', 'plants', 'floor'].forEach((pose, i) => K.figure('storeys', x + (i ? 0 : knocked(tt)), foot - i * 50 * k, pose, 0, false, k));   // the door jumps as it is knocked on
      const left = x - 43 * k, top = foot - 92 * k, gx = left + 36 * k, gy = top + 69 * k, gw = 13 * k, gh = 19 * k;   // the glass of the door, in the lobby's picture
      const open = s.allAt ? clamp((s.t - s.allAt - 0.45) / 0.55, 0, 1) : 0, e = 1 - Math.pow(1 - open, 3);
      if (open > 0 && towerImg.complete && towerImg.naturalWidth) {
        fill(gx, gy, gw, gh, '#FFE29A'); fill(gx, gy + gh - 3, gw, 3, '#F2C46A');                   // light inside
        ctx.save(); ctx.beginPath(); ctx.rect(gx, gy, gw, gh); ctx.clip();
        const slide = Math.round(e * 5) * k;                                                      // the two panes slide apart, slowing as they go
        ctx.drawImage(towerImg, 36, 69, 6, 19, gx - slide, gy, 6 * k, gh);
        ctx.drawImage(towerImg, 43, 69, 6, 19, gx + 7 * k + slide, gy, 6 * k, gh);
        ctx.restore();
      }
      if (K.has('prague', 'padlock')) {
        const since = s.t - Math.max(s.bumpAt, s.mateBump), swing = (since < 0.7 ? Math.round(Math.sin(since * 22) * 3 * (1 - since / 0.7)) : 0) + knocked(tt);
        const drop = s.allAt ? s.t - s.allAt : 0, fall = Math.round(drop * drop * 300);
        if (drop < 0.5) { ctx.save(); ctx.globalAlpha = 1 - drop * 2; K.figure('prague', x + swing, gy + 24 + fall, 'padlock', 0, false, 0.32); ctx.restore(); }
      }
    }
    // The shadow a diving magpie will fall on: wider than a child, it grows and darkens as the magpie gets ready, and
    // red marks at its ends blink with the magpie's "!": step out of it.
    function shadow(p, X, Y) {
      const u = p.warn !== undefined ? p.warn : 1, w = Math.round(9 + 8 * u), x = X(p.tx), y = Y(L.top(p.tx, 4)) + 1;
      ctx.save(); ctx.globalAlpha = 0.4 + 0.4 * u;
      rect(x - w + 4, y - 2, w * 2 - 8, 1, INK); rect(x - w + 1, y - 1, w * 2 - 2, 1, INK); rect(x - w, y, w * 2, 2, INK); rect(x - w + 3, y + 2, w * 2 - 6, 1, INK);
      ctx.restore();
      if (p.warn !== undefined && Math.floor(s.t * 8) % 2 === 0) for (const side of [-1, 1]) {
        const ex = side < 0 ? x - w - 4 : x + w + 1;
        rect(ex, y - 4, 3, 7, INK); rect(ex + 1, y - 3, 1, 5, '#FF4A4A');
      }
    }
    // Knocked out: an ibis is squashed for a moment and flaps off, a magpie tumbles away; a few feathers drift down.
    function bird(q, u, x, y, tt) {
      const foot = y + 10, a = q.away || 1;
      if (q.kind === 'ibis' && u < 0.18 && q.how === 'stomp') { ctx.save(); ctx.translate(x, foot); ctx.scale(1.2, 0.55); K.figure('kerb', 0, 0, 'ibis', 0, a > 0, 0.36); ctx.restore(); return; }
      if (q.how === 'hit' && u < 0.2 && K.has('things', 'flash')) K.figure('things', x, foot - 8, 'flash', 0, false, 0.6);
      const v = Math.max(0, (u - 0.15) / 0.85), e = v * v, pose = q.kind === 'ibis' ? 'ibisfly' : 'magpie2';
      if (K.has('kerb', pose)) K.figure('kerb', x + Math.round(e * 70 * a), foot - Math.round(e * 90) - Math.round(v * 6), pose, 0, a > 0, 0.36);
      for (let i = 0; i < 3; i++) rect(x - 6 + i * 6 + Math.round(Math.sin(u * 9 + i) * 2), foot - 14 + Math.round(u * 16) + i * 2, 2, 1, q.kind === 'magpie' && i === 1 ? INK : '#FFF8E7');
    }
    // Where to go next. A piece left behind gets an arrow at the edge of the screen, with the piece beside it (in two,
    // not one the other has still to walk past: that one is theirs). Once the shut door has said what is missing, or a
    // neighbour has just put a piece out, the arrow bounces and points the way to it, and an arrow over it marks it.
    // With everything found, the arrow points to the door.
    function pointers(X, Y, tt) {
      if (s.over || s.me.done || out(who)) return;
      const left = missing().filter(there), hop = Math.round(Math.abs(Math.sin(tt * 6)) * 3);
      if (!missing().length) {
        if (!s.allAt) return;
        const x = X(NOTE ? BOTTLE : L.goal);
        if (x > W + 4) edge(1, null, tt); else arrow(x, Y(NOTE ? L.top(BOTTLE) + 30 : 48) - hop, 0, '#7CE07C');
        return;
      }
      if (!left.length) return;
      const near = (list) => list.reduce((a, b) => (Math.abs(posOf(b).x - s.me.x) < Math.abs(posOf(a).x - s.me.x) ? b : a));
      const theirs = (it) => mateHere() && !out(mate()) && !(live.fin && live.fin[mate()]) && s.mate.x < posOf(it).x - 10;
      const news = s.news && !found(s.news) && !theirs(s.news) ? s.news : null;
      const behind = left.filter((it) => X(posOf(it).x) < -dims(it.kind).w / 2 && !theirs(it)), it = s.hunt ? near(left) : news || (behind.length ? near(behind) : null);
      if (!it) return;
      const at = posOf(it), x = X(at.x), d = dims(it.kind), hot = s.hunt || it === news;
      if (x < 6) edge(-1, it, tt, hot); else if (x > W - 6) edge(1, it, tt, hot); else arrow(x, Y(at.h + d.h + (NOTE && !scrapAt(it) ? 14 : 0)) - 4 - hop, 0, '#FFD43A');   // half off the screen: the edge arrow, which is seen
    }
    // Where a thing to find is now: on the beach a piece may be in a seagull's beak, or falling from it.
    function posOf(it) { if (!NOTE) return it; const at = scrapAt(it), g = !at && gullAt(it); return at || (g ? { x: g.x, h: g.y - 6 } : it); }
    function edge(dir, it, tt, hot) {                                                           // at the side of the screen: an arrow out, and what it points to
      const wob = hot || !it ? Math.round(Math.sin(tt * 9) * 2) * dir : 0, y = 120, tip = dir < 0 ? 2 + wob : W - 3 + wob;
      arrow(tip, y, dir, it ? (hot ? '#FFD43A' : '#FFF8E7') : '#7CE07C');
      const cx = tip - dir * 26, top = y - 11;
      rect(cx - 12, top, 24, 22, INK); rect(cx - 11, top + 1, 22, 20, '#FFF8E7');
      if (it && NOTE) { const beak = !scrapAt(it); K.figure('bondilife', cx, top + (beak ? 19 : 17), beak ? 'gullpaper' : 'scrap', 0, false, beak ? 0.66 : 0.8); }
      else if (it) { const [sheet] = PIECE[it.kind], sz = art(sheet, it.kind); if (sz) K.figure(sheet, cx, top + 19, it.kind, 0, false, Math.min(18 / sz[0], 17 / sz[1])); }
      else if (NOTE) { if (K.has('beach', 'bottle')) K.figure('beach', cx, top + 16, 'bottle', 0, false, 0.34); }
      else { rect(cx - 5, top + 4, 10, 15, '#46536A'); rect(cx - 4, top + 5, 8, 14, '#B4E0F5'); rect(cx - 4, top + 5, 2, 14, '#FFE29A'); }   // the glass door
    }
    // A chunky arrow with a dark edge: dir -1 left, 1 right (its tip at x, y), 0 down (its tip at x, y).
    function arrow(x, y, dir, col) {
      for (const [c, g] of [[INK, 1], [col, 0]]) {
        if (dir) {
          for (let i = 0; i <= 6 + g; i++) rect(x - dir * (i - g), y - i, 1, i * 2 + 1, c);
          rect(dir < 0 ? x + 7 - g : x - 13 - g, y - 2 - g, 7 + g * 2, 5 + g * 2, c);
        } else {
          for (let i = 0; i <= 6 + g; i++) rect(x - i, y - (i - g), i * 2 + 1, 1, c);
          rect(x - 2 - g, y - 13 - g, 5 + g * 2, 7 + g * 2, c);
        }
      }
    }
    // The street itself, behind everything that moves: the picture, the sea drawing back for a wave (w), the spruces the
    // cones drop from, the water, the ledges, the truck, everything to climb, the heavy things lying about, the umbrellas
    // and the goal.
    function scenery(cam, X, Y, tt, w) {
      K.background(sc.bg, cam * 0.6, place.look, sc.tile === 'repeat');
      if (w) seaBack(w, cam, tt);                                                                 // a wave: the sea drawing back, the wave rising, the water over the sand
      for (const f of L.foes) if (f.kind === 'cone') pine(X(f.x1 + 4), Y(L.top(f.x1)));
      for (const st of STREAMS) water(st, X, tt);
      for (const e of LEDGES) ledge(e, X, Y, tt);
      if (UTE.length) ute(X, Y, tt);
      for (const b of solids()) if (b.x + (b.whole || b.w) > cam - 12 && b.x < cam + W + 12) block(b, X(b.x));
      for (const h of HEAVY) if (!upNow(h)) heavyDraw(h, X, Y, tt);
      for (const sp of L.springs) umbrella(sp, X(sp.x + sp.w / 2), tt);
      if (cfg.gate === 'flat') tower(X(L.goal), tt); else if (cfg.gate === 'bottle') bottleGoal(X, Y, tt); else gate(cfg.gate, X(L.goal + 12));
    }
    function block(b, x) {
      if (b.kind === 'part' || b.kind === 'rung' || b.kind === 'bridge') return;                // the rest of a big sandcastle, drawn with its first tower; a ladder or a log, drawn whole
      if (tallDraw()[b.kind]) return tallDraw()[b.kind](b, x, Math.round(GY - b.h), Math.round(GY - b.base));
      const bd = BONDI[b.kind];
      if (bd && art('bondi', b.kind)) return K.figure('bondi', x + (b.whole || b.w) * bd[1], GY - b.base + 1, b.kind, 0, false, bd[0]);   // standing a pixel deep in the sand
      const sheet = PROP[b.kind], size = sheet && art(sheet, b.kind);
      if (size) return K.figure(sheet, x + b.w / 2, GY - b.base, b.kind, 0, b.kind.startsWith('car') && (b.x / 10 | 0) % 2 === 1, b.w / size[0]);   // some cars parked the other way round
      if (b.kind === 'stones' && art('hill', 'stones') && hillImg.complete && hillImg.naturalWidth) return stones(b, x);
      drawn({ ...b, w: b.whole || b.w, kind: { car1: 'car', car2: 'car', stones: 'step', boulder: 'rock', logs: 'log', castle: 'rock', castle2: 'rock', rocks: 'rock', esky: 'bin', chair: 'wall', boat: 'car' }[b.kind] || b.kind }, x, Math.round(GY - b.h));
    }
    // ---- drawn here: the tall things, the crate, the ledges, the water, the heavy things and the truck ----
    function px(x, y, c) { rect(Math.round(x), Math.round(y), 1, 1, c); }
    // (made on first use: declared below the return, as a function so it is there in time)
    function tallDraw() { return tallDraw.k || (tallDraw.k = {
      // a builders' fence: mesh panels on concrete feet, a sign
      fence(b, x, top, foot) {
        const w = b.w;
        rect(x, top, w, foot - top, 'rgba(70,83,106,.25)'); rect(x, top, w, 2, '#8A8F9C'); rect(x, top, 2, foot - top, '#8A8F9C'); rect(x + w - 2, top, 2, foot - top, '#8A8F9C');
        for (let y = top + 4; y < foot - 4; y += 4) rect(x + 2, y, w - 4, 1, '#AEB4BC');
        for (let i = x + 4; i < x + w - 2; i += 4) rect(i, top + 2, 1, foot - top - 6, '#AEB4BC');
        rect(x - 2, foot - 4, w + 4, 4, '#B8BEC6'); rect(x + 3, top + 18, w - 6, 9, '#CC2233'); rect(x + 4, top + 21, w - 8, 3, '#FFF8E7');
      },
      // a rock face on the hill: grey-brown stone in layers, moss along the top
      cliff(b, x, top, foot) { rockFace(b, x, top, foot, ['#A3937B', '#8A7A64', '#6B5D4B', '#574B3C', '#BCAD95'], true); },
      // a wooden crate to climb on (alone), boarded, with a cross brace
      crate(b, x, top, foot) {
        const w = b.w, h = foot - top;
        rect(x, top, w, h, '#6E4420'); rect(x + 1, top + 1, w - 2, h - 2, '#B98850');
        for (let y = top + 6; y < foot - 2; y += 6) rect(x + 1, y, w - 2, 1, '#8C5A2B');
        for (let i = 0; i < h - 2; i++) { px(x + 1 + (i * (w - 3)) / (h - 2), top + 1 + i, '#8C5A2B'); px(x + w - 2 - (i * (w - 3)) / (h - 2), top + 1 + i, '#8C5A2B'); }
        rect(x + 1, top + 1, w - 2, 1, '#D9A86A');
      },
      // a row of garages: rendered concrete, a corrugated door in each, a flat roof with a dark edge, a scribble
      garage(b, x, top, foot) {
        const w = b.w, h = foot - top;
        rect(x, top, w, h, '#9AA1A9'); rect(x + 1, top + 4, w - 2, h - 4, '#C3C8CE'); rect(x - 2, top, w + 4, 4, '#46536A'); rect(x - 2, top, w + 4, 1, '#6E7A8C');
        const n = Math.max(1, Math.round(w / 52)), dw = Math.floor((w - 8 - (n - 1) * 6) / n);
        for (let i = 0; i < n; i++) {
          const dx = x + 4 + i * (dw + 6), dt = foot - Math.min(h - 14, 46);
          rect(dx - 1, dt - 1, dw + 2, foot - dt + 1, '#5F666D'); rect(dx, dt, dw, foot - dt, '#8E979F');
          for (let y = dt + 3; y < foot; y += 4) rect(dx, y, dw, 1, '#737C85');
          rect(dx + Math.round(dw / 2) - 3, foot - 10, 6, 2, '#3A3A40');
        }
        rect(x + 6, top + 9, 10, 2, '#F08BA0'); rect(x + 9, top + 7, 2, 6, '#F08BA0'); rect(x + 19, top + 8, 7, 2, '#7CC6F2'); rect(x + 22, top + 10, 2, 3, '#7CC6F2');   // a scribble
      },
      // a tall house wall: plaster, a cornice, windows with sills
      house(b, x, top, foot) {
        const w = b.w, h = foot - top;
        rect(x, top, w, h, '#B8A890'); rect(x + 1, top + 5, w - 2, h - 5, '#E9DCCB'); rect(x - 3, top, w + 6, 5, '#8A7B66'); rect(x - 3, top, w + 6, 1, '#C9BCA6');
        for (let y = top + 16; y < foot - 26; y += 34) for (let wx = x + 8; wx + 14 < x + w - 4; wx += 24) {
          rect(wx - 1, y - 1, 16, 22, '#6E5A44'); rect(wx, y, 14, 20, '#9FD3F0'); rect(wx + 6, y, 2, 20, '#6E5A44'); rect(wx, y + 9, 14, 1, '#6E5A44'); rect(wx + 1, y + 1, 4, 3, '#DFF3FC'); rect(wx - 2, y + 20, 18, 2, '#C9BCA6');
        }
        rect(x, foot - 8, w, 8, '#A89880');
      },
      // a big sandstone rock on the beach, like the headlands round Bondi
      bigrock(b, x, top, foot) { rockFace(b, x, top, foot, ['#E3BC7E', '#C99C5C', '#A57A42', '#86602F', '#F2D59E'], false); },
    }); }
    // A big rock, too high to jump up: rounded at the top corners, a little bumpy, lit from the left, in layers with a
    // few cracks; pal: light, middle, dark, the lines, the lit top. `moss`: green along the top.
    function rockFace(b, x, top, foot, pal, moss) {
      const w = b.w, R = 9, edge = [];
      for (let i = 0; i < w; i++) {
        const e = Math.min(i, w - 1 - i), drop = e < R ? Math.round(R - Math.sqrt(R * R - (R - e) * (R - e))) : 0;
        const t = top + drop + Math.max(0, Math.round(Math.sin(i * 0.37 + b.x) + Math.sin(i * 0.13))); edge.push(t);
        rect(x + i, t, 1, foot - t, i < w * 0.22 ? pal[0] : i > w * 0.74 ? pal[2] : pal[1]); rect(x + i, t, 1, 2, pal[4]);
      }
      for (let y = top + 13, r = 0; y < foot - 5; y += 11, r++) for (let i = 2; i < w - 2; i++) if ((i + r * 7) % 15 < 10 && y > edge[i] + 4) px(x + i, y + Math.round(Math.sin(i * 0.21 + r)), pal[3]);
      for (let c = 0; c < Math.floor(w / 26); c++) { let cx = x + 9 + c * 26 + (c % 2) * 5; for (let y = top + 16 + (c % 3) * 7, n = 0; n < 14 && y < foot - 4; n++, y++) { px(cx, y, pal[3]); if (n % 4 === 3) cx += c % 2 ? 1 : -1; } }
      rect(x - 1, foot - 2, w + 2, 2, pal[3]);
      if (moss) for (let i = 0; i < w; i++) { rect(x + i, edge[i], 1, 2, '#5DB85A'); px(x + i, edge[i] + 2, '#3F8A45'); if (i % 7 === 2) rect(x + i, edge[i] - 1, 2, 1, '#7CCB6E'); }
    }
    // Ledges to stand on (drawn behind the heroes): an awning, a balcony, scaffolding, a branch, a shelter's roof, a
    // lifeguard's deck. Their top is where the feet go.
    function ledge(e, X, Y, tt) {
      const x = X(e.x), y = Y(e.h), w = e.w, g = Y(L.top(e.x + w / 2)); if (x > W + 30 || x + w < -30) return;
      if (e.kind === 'awning') {
        for (let i = 0; i < w; i += 5) { const red = (i / 5) % 2 === 0; rect(x + i, y, Math.min(5, w - i), 4, red ? '#CC3344' : '#FFF8E7'); rect(x + i + 1, y + 4, Math.min(3, w - i - 1), 2, red ? '#A82838' : '#E8DCC8'); }
        rect(x, y - 1, w, 1, '#7A1E28'); rect(x + 2, y + 6, 1, 6, '#3A3A40'); rect(x + w - 3, y + 6, 1, 6, '#3A3A40');
      } else if (e.kind === 'balcony') {
        rect(x + 3, y + 4, 2, 5, '#8A7B66'); rect(x + w - 5, y + 4, 2, 5, '#8A7B66');
        rect(x, y, w, 4, '#C9BCA6'); rect(x, y + 3, w, 1, '#8A7B66'); rect(x, y, w, 1, '#E9DCCB');
        rect(x, y - 10, w, 1, '#3A3A40'); for (let i = x; i < x + w; i += 4) rect(i, y - 10, 1, 10, '#46536A');
      } else if (e.kind === 'plank') {                                                            // a floor of scaffolding: steel poles, a brace, a thick plank
        for (const pxx of [x + 2, x + w - 4]) { rect(pxx, y + 4, 2, g - y - 4, '#6F7480'); rect(pxx, y + 4, 1, g - y - 4, '#B8BEC6'); rect(pxx - 1, g - 2, 4, 2, '#46536A'); }
        const bh = g - y - 6; if (bh > 6) for (let i = 0; i < w - 8; i++) px(x + 4 + i, y + 5 + Math.round(i * bh / (w - 8)), '#8A8F9C');
        rect(x - 1, y + 4, w + 2, 1, '#6F7480');
        rect(x - 2, y, w + 4, 4, '#6E4420'); rect(x - 1, y, w + 2, 3, '#C9945C'); rect(x - 1, y, w + 2, 1, '#E8BC84');
        for (let i = x + 7; i < x + w - 4; i += 11) rect(i, y + 1, 1, 2, '#8C5A2B');
      } else if (e.kind === 'branch' || e.kind === 'branchl') {
        const tx = e.kind === 'branch' ? x + w : x - 4;
        rect(tx, y - 30, 5, g - y + 30, '#6E4420'); rect(tx + 1, y - 30, 1, g - y + 30, '#8C5A2B');
        rect(x, y, w, 3, '#6E4420'); rect(x, y, w, 1, '#8C5A2B');
        for (let i = 0; i < w; i += 7) { const lx = x + i + (i % 2), ly = y - 4 - ((i / 7) % 2) * 2; rect(lx, ly, 6, 4, '#2F6B3A'); rect(lx + 1, ly, 4, 2, '#3F8A45'); }
        for (let i = -6; i < 9; i += 5) { rect(tx + i - 4, y - 38 + Math.abs(i), 10, 8, '#2F6B3A'); rect(tx + i - 2, y - 38 + Math.abs(i), 5, 3, '#3F8A45'); }
      } else if (e.kind === 'roof') {
        for (const pxx of [x + 2, x + w - 4]) rect(pxx, y + 2, 2, g - y - 2, '#46536A');
        rect(x, y, w, 2, '#46536A'); rect(x + 1, y + 2, w - 2, 3, '#BFE8FF'); rect(x + 4, y + 2, 6, 1, '#FFFFFF');
      } else if (e.kind === 'deck') {
        for (const pxx of [x + 2, x + w - 4]) rect(pxx, y + 3, 2, g - y - 3, '#B07A3A');
        for (let i = 0; i < g - y - 6; i += 9) { px(x + 3 + i * (w - 6) / Math.max(1, g - y - 6), y + 4 + i, '#8C5A2B'); }
        rect(x - 1, y, w + 2, 3, '#8C5A2B'); rect(x, y, w, 1, '#D9A86A');
        rect(x + w - 4, y - 22, 1, 22, '#E8E4DA'); rect(x + w - 3, y - 22, 7, 3, '#CC2233'); rect(x + w - 3, y - 19, 7, 2, '#FFD43A');
      } else { rect(x, y, w, 3, '#8A8F9C'); rect(x, y, w, 1, '#B8BEC6'); }
    }
    // Water across the way, in its bed down to the bottom of the picture: ripples drifting, the banks.
    function water(st, X, tt) {
      const x0 = X(st.x0), x1 = X(st.x1), w = x1 - x0; if (x1 < -4 || x0 > W + 4) return;
      const sea = st.kind === 'channel', deep = sea ? '#1E9FB8' : '#3E7EB4', lite = sea ? '#7FD6E8' : '#7FB8E6';
      rect(x0 - 2, GY - 1, 2, H - GY + 1, '#6E4420'); rect(x1, GY - 1, 2, H - GY + 1, '#6E4420');
      rect(x0, GY + 1, w, H - GY, deep); rect(x0, GY + 1, w, 2, lite);
      for (let i = 0; i < 9; i++) { const rx = x0 + ((i * 23 + tt * (12 + i)) % Math.max(1, w - 5)), ry = GY + 5 + (i * 7) % (H - GY - 8); rect(Math.round(rx), ry, 4, 1, '#BFE8FF'); }
    }
    // The heavy things: lying where they were put down, up over the heads of the one or two carrying them, or in
    // their place (a ladder leaning on the wall, a log across the water, furniture in the truck's tray).
    function heavyDraw(h, X, Y, tt) {
      const k = h.kind, hw = half(h);
      if (isSet(h)) {
        if (h.as === 'ramp' && h.lean) return ladderAt(X(h.lean.foot), Y(h.lean.from), X(h.lean.wall) - 1, Y(h.lean.to) - 3);
        if (h.as === 'bridge' && h.over) return logAt(X(h.over.x0 - 8), Y(3), X(h.over.x1 + 8), Y(3));
        return;                                                                                   // in the truck: drawn with it
      }
      if (upNow(h)) {
        const by = Object.keys(live.carry.side), hands = by.map((w) => { const b = w === who ? s.me : s.mate; return { x: b.x, y: b.y + overhead(w) + 2 }; }).sort((a, b) => a.x - b.x);
        let a = hands[0], z = hands[hands.length - 1];
        if (hands.length < 2) { a = { x: a.x - hw, y: a.y }; z = { x: z.x + hw, y: z.y }; }
        else { const mx = (a.x + z.x) / 2, my = (a.y + z.y) / 2, d = Math.max(1, z.x - a.x); a = { x: mx - hw - 3, y: my + (a.y - my) * (hw + 3) / (d / 2) }; z = { x: mx + hw + 3, y: my + (z.y - my) * (hw + 3) / (d / 2) }; }
        if (k === 'ladder') return ladderAt(X(a.x), Y(a.y), X(z.x), Y(z.y), true);
        if (k === 'log') return logAt(X(a.x), Y(a.y), X(z.x), Y(z.y));
        return furnitureAt(k, X((a.x + z.x) / 2), Y((a.y + z.y) / 2) + 4, Math.atan2(Y(z.y) - Y(a.y), X(z.x) - X(a.x)));
      }
      const x = heavyX(h), g = topAt(x, 4), sx = X(x); if (sx < -60 || sx > W + 60) return;
      if (k === 'ladder') ladderAt(sx - hw - 3, Y(g) - 3, sx + hw + 3, Y(g) - 3, true);
      else if (k === 'log') logAt(sx - hw - 3, Y(g) - 4, sx + hw + 3, Y(g) - 4);
      else furnitureAt(k, sx, Y(g) + 1, 0);
      const near = !out(who) && Math.abs(s.me.x - x) < hw + 40 && !carrying();               // close: the two ends to take hold of blink
      if (near && Math.floor(tt * 3) % 2 === 0) for (const e of mateHere() && !out(mate()) ? [-1, 1] : [0]) {
        const ex = sx + e * (hw + 2), ey = Y(g) - (k === 'ladder' || k === 'log' ? 12 : dims(k).h * 0.6 + 8) - Math.round(Math.abs(Math.sin(tt * 6)) * 2);
        for (let i = 0; i < 4; i++) rect(ex - 3 + i, ey + i, 7 - i * 2, 1, '#FFD43A');
      }
    }
    // A ladder from (ax, ay) to (bx, by) on the screen: two aluminium rails and rungs; `flat`: lying (or carried) sideways.
    function ladderAt(ax, ay, bx, by, flat) {
      const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux, sp = flat ? 2.5 : 4;
      for (const [c, r] of [['#46536A', 1], ['#D7DCE2', 0]]) {
        for (let d = 0; d <= len; d += 0.5) for (const side of [-sp, sp]) { const x = ax + ux * d + nx * side, y = ay + uy * d + ny * side; rect(Math.round(x) - r, Math.round(y) - r, 1 + r * 2, 1 + r * 2, c); }
        for (let d = 3; d < len - 1; d += 6) for (let q = -sp; q <= sp; q += 0.5) { const x = ax + ux * d + nx * q, y = ay + uy * d + ny * q; rect(Math.round(x) - r, Math.round(y) - r, 1 + r * 2, 1 + r * 2, c); }
      }
    }
    // A log from (ax, ay) to (bx, by): bark, a lighter top, darker underneath, the cut ends with their rings.
    function logAt(ax, ay, bx, by) {
      const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
      for (let d = 0; d <= len; d += 0.5) { const x = Math.round(ax + ux * d), y = Math.round(ay + uy * d); rect(x, y - 3, 1, 7, '#8C5A2B'); px(x, y - 3, '#B07A3A'); px(x, y - 2, '#A06A34'); px(x, y + 3, '#5E3A1C'); if (Math.round(d) % 9 === 4) px(x, y, '#6E4420'); }
      for (const [x, y] of [[ax, ay], [bx, by]]) { rect(Math.round(x) - 2, Math.round(y) - 3, 4, 7, '#6E4420'); rect(Math.round(x) - 1, Math.round(y) - 2, 2, 5, '#D9A86A'); px(x, y, '#A06A34'); }
    }
    // A piece of furniture from the kerb, its feet at (x, y) on the screen, tipped by `tilt` (radians) while carried.
    function furnitureAt(k, x, y, tilt) {
      const d = dims(k); if (!K.has(d.sheet, k)) { rect(x - 20, y - 14, 40, 14, '#8C5A2B'); return; }
      if (!tilt) return K.figure(d.sheet, x, y, k, 0, false, d.k);
      ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); K.figure(d.sheet, 0, 0, k, 0, false, d.k); ctx.restore();
    }
    // Sami's truck (a ute) on Nábytek: parked at the first heavy piece still to load, its tray holding what is in; once a
    // piece is in, it drives on to the next one.
    function ute(X, Y, tt) {
      const next = UTE.find((h) => !isSet(h)) || UTE[UTE.length - 1], aim = next.to + 14;      // its tray's middle at the piece's place
      if (s.uteX === undefined) s.uteX = aim;
      const dt = clamp(tt - (s.uteT === undefined ? tt : s.uteT), 0, 0.1); s.uteT = tt;
      const go = aim - s.uteX; s.uteX += Math.sign(go) * Math.min(Math.abs(go), 90 * dt);
      const x = X(s.uteX), g = Y(L.top(s.uteX)), moving = Math.abs(go) > 0.5; if (x < -80 || x > W + 80) return;
      const body = '#F2EEE6', line = '#46536A', top = g - 15;
      rect(x - 34, top, 68, 9, line); rect(x - 33, top + 1, 66, 7, body); rect(x - 33, top + 5, 66, 1, '#CC2233');   // the body
      rect(x + 6, top - 12, 22, 13, line); rect(x + 7, top - 11, 20, 12, body); rect(x + 10, top - 9, 7, 6, '#9FD3F0'); rect(x + 19, top - 9, 7, 6, '#9FD3F0'); rect(x + 11, top - 8, 2, 2, '#DFF3FC');   // the cab
      rect(x + 30, top + 2, 3, 2, '#FFD43A'); rect(x - 34, top + 2, 2, 2, '#CC2233');
      rect(x - 33, top - 4, 2, 4, line); rect(x + 4, top - 4, 2, 4, line);                       // the tray's sides
      for (const wx of [x - 22, x + 20]) { const spin = moving ? Math.floor(tt * 12) % 2 : 0; rect(wx - 5, g - 8, 10, 8, '#1E1E24'); rect(wx - 2, g - 6, 4, 4, spin ? '#B8BEC6' : '#8A8F9C'); }
      UTE.filter(isSet).forEach((h, i) => furnitureAt(h.kind, x - 14 + i * 9, top - 1, 0));
    }
    // Where the heavy thing being carried goes: a green arrow bouncing over its place.
    function targets(X, Y, tt) {
      const c = carrying(); if (!c || s.over) return;
      const h = c.h, x = X(h.to), hop = Math.round(Math.abs(Math.sin(tt * 6)) * 3), wob = Math.round(Math.sin(tt * 9) * 2);
      if (x < 6) arrow(2 - wob, 120, -1, '#7CE07C'); else if (x > W - 6) arrow(W - 3 + wob, 120, 1, '#7CE07C');
      else arrow(x, Y(topAt(h.to, 4) + (h.as === 'ute' ? 44 : 30)) - hop, 0, '#7CE07C');
    }
    // A stone terrace: the stone wall picture repeated along it, grass on top, more stone below.
    function stones(b, x) {
      const sp = K.sprites.hill, [ow, oh] = sp.sizes.stones, sx = Math.floor((sp.w - ow) / 2) + 8, sy = sp.h - oh, tw = ow - 16;
      const top = Math.round(GY - b.h), bottom = Math.round(GY - b.base);
      ctx.save(); ctx.beginPath(); ctx.rect(x, top, b.w, bottom - top); ctx.clip();
      for (let tx = x; tx < x + b.w; tx += tw) {
        const lip = b.h - b.base < 14 ? 4 : 0;                                                    // a low step: less grass, more stone
        ctx.drawImage(hillImg, sx, sy + lip, tw, oh - lip, tx, top, tw, oh - lip);
        for (let ty = top + oh - lip; ty < bottom; ty += oh - 6) ctx.drawImage(hillImg, sx, sy + 6, tw, oh - 6, tx, ty, tw, oh - 6);
      }
      ctx.restore();
    }
    // Stand-ins, drawn here, for when the pictures are missing: benches, bins, parked cars, walls, stone steps, rocks and logs.
    function drawn(b, x, top) {
      const w = b.w, h = b.h, gy = GY;
      if (b.kind === 'bench') { rect(x, top, w, 4, '#6E4A2A'); rect(x, top, w, 1, '#A8743F'); rect(x + 2, top + 4, 3, h - 4, '#3A3A40'); rect(x + w - 5, top + 4, 3, h - 4, '#3A3A40'); rect(x + 1, top - 7, w - 2, 3, '#8A5A2B'); rect(x + 3, top - 4, 2, 4, '#3A3A40'); rect(x + w - 5, top - 4, 2, 4, '#3A3A40'); }
      else if (b.kind === 'bin') { rect(x, top + 2, w, h - 2, '#2F7D3A'); rect(x + 1, top + 3, w - 2, 2, '#3F9A45'); rect(x - 1, top, w + 2, 3, '#245C2C'); for (let i = x + 3; i < x + w - 2; i += 4) rect(i, top + 7, 1, h - 10, '#276B31'); rect(x + 2, gy - 2, 3, 2, INK); rect(x + w - 5, gy - 2, 3, 2, INK); }
      else if (b.kind === 'car') {
        const col = ['#CC2233', '#1F55D6', '#E8E4DA', '#2FA7A0'][(b.x / 10 | 0) % 4];
        rect(x, top + 8, w, h - 13, col); rect(x + 8, top, w - 18, 9, col); rect(x + 10, top + 2, (w - 22) / 2 - 1, 6, '#9FD3F0'); rect(x + 11 + (w - 22) / 2, top + 2, (w - 22) / 2 - 1, 6, '#9FD3F0');
        rect(x, top + 8, w, 1, 'rgba(255,255,255,.35)'); rect(x + w - 3, top + 11, 3, 2, '#FFD43A'); rect(x, top + 11, 2, 2, '#CC2233');
        for (const wx of [x + 10, x + w - 10]) { rect(wx - 5, gy - 7, 10, 7, INK); rect(wx - 2, gy - 5, 4, 3, '#8A8F9C'); }
      }
      else if (b.kind === 'wall') { rect(x, top, w, h, '#A65A3A'); for (let y = top + 2, r = 0; y < gy; y += 5, r++) { rect(x, y + 3, w, 1, '#7A3E26'); for (let i = x + (r % 2 ? 3 : 7); i < x + w; i += 9) rect(i, y, 1, 4, '#7A3E26'); } rect(x - 1, top, w + 2, 2, '#C9C2B8'); }
      else if (b.kind === 'step') { rect(x, top, w, h, '#8E979F'); rect(x, top, w, 2, '#B8BEC6'); rect(x, top + 2, w, 1, '#6E777F'); for (let i = x + 6; i < x + w; i += 17) rect(i, top + 3, 1, h - 3, '#737C85'); if (b.h > 9) rect(x, top - 1, 6, 1, '#5DB85A'); }
      else if (b.kind === 'rock') { rect(x + 2, top, w - 4, h, '#7B828A'); rect(x, top + 4, w, h - 4, '#7B828A'); rect(x + 3, top + 1, w - 8, 2, '#A4ABB2'); rect(x + w - 6, top + 6, 3, h - 8, '#5F666D'); rect(x + 3, top - 1, 7, 2, '#5DB85A'); }
      else if (b.kind === 'log') { rect(x, top, w, h, '#8C5A2B'); for (let y = top + 1; y < gy - 2; y += 8) { rect(x, y + 6, w, 2, '#6E4420'); rect(x + w - 6, y + 1, 5, 5, '#C9945C'); rect(x + w - 5, y + 2, 3, 3, '#A66B36'); } rect(x, top, w, 1, '#B07A3A'); }
      else { rect(x, top, w, h, '#8A8F9C'); rect(x, top, w, 2, '#B8BEC6'); }
    }
    // The end: the salon's door with its sign, or the stadium's gate with a flag.
    function gate(kind, x) {
      if (x < -60 || x > W + 60) return;
      if (kind === 'salon' && art('street', 'salon')) return K.figure('street', x + 22, GY, 'salon', 0, false, 1);   // its door is on the left
      if (kind !== 'salon' && art('hill', 'gatel')) { K.figure('hill', x - 4, GY, 'gatel', 0, false, 1); K.figure('hill', x + 46, GY, 'gater', 0, false, 1); return; }
      if (kind === 'salon') {
        rect(x - 4, GY - 74, 46, 74, '#3A2F33'); rect(x, GY - 62, 18, 62, '#B9DDF0'); rect(x + 1, GY - 61, 16, 60, '#7FB4D6'); rect(x + 14, GY - 34, 2, 6, '#FFD43A');
        rect(x - 6, GY - 86, 50, 13, INK); rect(x - 5, GY - 85, 48, 11, '#F0448F');
        for (let i = 0; i < 5; i++) { rect(x + 12 + i, GY - 83 + i, 1, 1, '#FFF8E7'); rect(x + 16 - i, GY - 83 + i, 1, 1, '#FFF8E7'); } rect(x + 10, GY - 79, 3, 3, '#FFF8E7'); rect(x + 16, GY - 79, 3, 3, '#FFF8E7');   // scissors on the sign
        rect(x + 22, GY - 60, 16, 22, '#FFF1C4'); rect(x + 22, GY - 60, 16, 2, '#F0448F');
      } else {
        rect(x - 6, GY - 80, 8, 80, '#8E979F'); rect(x + 36, GY - 80, 8, 80, '#8E979F'); rect(x - 8, GY - 86, 54, 8, '#6E777F');
        for (let i = x + 4; i < x + 34; i += 5) rect(i, GY - 78, 2, 78, '#46536A');
        rect(x + 40, GY - 112, 2, 30, '#B8BEC6'); rect(x + 42, GY - 112, 14, 9, '#CC2233'); rect(x + 42, GY - 108, 14, 2, '#FFF8E7');
      }
    }
    function foe(k, x, y, p, tt) {
      if (k === 'crab') return crabDraw(x, y, p, tt);
      if (k === 'jelly') return jellyDraw(x, y, p, tt);
      if (k === 'puddle') { if (K.has('prague', 'puddle')) K.figure('prague', x, y + 2, 'puddle', 0, false, 0.36); else { rect(x - 9, y - 2, 18, 3, '#7CC6F2'); } return; }
      if (k === 'pigeon') { const bob = Math.round(Math.abs(Math.sin(tt * 8 + p.x))) ; if (K.has('prague', 'pigeon')) K.figure('prague', x, y + 1 - bob, 'pigeon', tt, p.dir < 0, 0.36); else rect(x - 6, y - 12, 12, 12, '#8A8F9C'); return; }
      if (k === 'flyer' && NOTE && K.has('bondilife', 'gullup')) { const up = Math.floor(tt * 7 + p.x / 9) % 2; K.figure('bondilife', x, y + (up ? 10 : 7), up ? 'gullup' : 'gulldown', 0, p.dir < 0, 0.5); return; }   // on the beach: a gull
      if (k === 'flyer') { if (K.has('prague', 'pigeonfly')) K.figure('prague', x, y + 9, 'pigeonfly', tt, p.dir < 0, 0.36); return; }
      if (k === 'crow') { if (K.has('strahov', 'crow')) K.figure('strahov', x, y + 9, 'crow', tt, p.dir > 0, 0.36); else rect(x - 7, y - 4, 14, 8, INK); return; }
      if (k === 'ibis') {                                                                          // it turns to watch whoever comes close
        const near = !out(who) && Math.abs(s.me.x - p.x) < 48 && Math.abs(s.me.y - p.y) < 30, face = near ? Math.sign(s.me.x - p.x) || 1 : p.dir;
        const bob = p.x === L.foes[parseInt(p.id, 10)].x0 && !near ? 0 : Math.round(Math.abs(Math.sin(tt * 7 + p.x * 0.3)));
        if (K.has('kerb', 'ibis')) K.figure('kerb', x, y + 1 - bob, 'ibis', 0, face > 0, 0.36); else rect(x - 7, y - 18, 14, 18, '#F2EEE6');
        return;
      }
      if (k === 'magpie') {                                                                        // gliding; flapping hard before a dive, then down head first
        const pose = p.dive !== undefined ? (p.dive < 0.5 ? 'magpie1' : 'magpie2') : p.warn !== undefined ? (Math.floor(tt * 14) % 2 ? 'magpie1' : 'magpie2') : 'magpie2';
        if (K.has('kerb', pose)) K.figure('kerb', x, y + (pose === 'magpie1' ? 11 : 9), pose, 0, p.dir > 0, 0.36); else rect(x - 8, y - 4, 16, 8, INK);
        if (p.warn !== undefined && Math.floor(tt * 8) % 2 === 0) { rect(x - 2, y - 24, 4, 9, INK); rect(x - 1, y - 23, 2, 7, '#CC2233'); rect(x - 2, y - 13, 4, 4, INK); rect(x - 1, y - 12, 2, 2, '#CC2233'); }   // "!"
        return;
      }
      if (k === 'cone') {
        ctx.save(); ctx.translate(x, y - 6); ctx.rotate(-p.spin);
        if (K.has('strahov', 'cone')) K.figure('strahov', 0, 7, 'cone', 0, false, 0.3); else rect(-5, -6, 10, 12, '#8C5A2B');
        ctx.restore();
      }
    }
    function pine(x, foot) {
      if (x < -24 || x > W + 24) return;
      if (art('hill', 'spruce')) return K.figure('hill', x, foot, 'spruce', 0, false, 0.8);
      rect(x - 2, foot - 14, 4, 14, '#6E4420');
      for (let i = 0; i < 4; i++) { const w = 22 - i * 5, y = foot - 18 - i * 11; rect(x - w / 2, y, w, 9, '#2F6B3A'); rect(x - w / 2 + 2, y, w - 6, 3, '#3F8A45'); }
      rect(x - 1, foot - 64, 2, 4, '#2F6B3A');
    }
    function coin(x, y, tt) {
      const sz = art('street', 'coin');
      if (sz) { ctx.save(); ctx.translate(x, 0); ctx.scale(Math.max(0.2, Math.abs(Math.cos(tt * 3))), 1); K.figure('street', 0, y + 6, 'coin', 0, false, 12 / sz[1]); ctx.restore(); return; }   // spinning
      const w = Math.max(1, Math.round(Math.abs(Math.cos(tt * 3)) * 6));
      rect(x - w, y - 6, w * 2, 12, '#B8862A'); rect(x - w + 1, y - 5, Math.max(1, w * 2 - 2), 10, '#FFD43A'); if (w > 3) rect(x - 1, y - 3, 2, 6, '#E6B340');
    }
    // A press in the bubble wobbles it and the one inside waves for help (on both phones; the other's flashes too).
    function bubble(w, b, X, Y, tt) {
      const at = w === who ? s.wobble || -9 : s.mateWave, u = tt - at;
      // out of hearts: sitting dizzy; floating after the other (nothing went wrong, it is a ride): standing calmly, in a
      // bubble big enough to stand in
      const fl = floating(w), x = X(b.x), y = Y(b.y), r = (fl ? 18 : 13) + (u < 0.4 ? Math.round(Math.sin(u * 30) * 2) : 0), lit = w !== who && u < 0.2;
      for (let a = 0; a < 40; a++) { const v = a / 40 * Math.PI * 2; rect(Math.round(x + Math.cos(v) * r), Math.round(y + Math.sin(v) * r), 1, 1, a % 5 && !lit ? '#BFE8FF' : '#FFFFFF'); }
      rect(x - (fl ? 11 : 7), y - (fl ? 12 : 9), 3, 2, '#FFFFFF');
      K.figure(w, x, y + (fl ? 15 : 10), u < 0.3 ? 'cheer' : fl ? 'stand' : 'dizzy', tt, false, 0.3);
    }
    // ---- the beach (cfg.note, cfg.waves) ----
    // A piece of the message picked up here: gone from the sand at once, a sparkle, the hero picks it up, and from
    // their hands the piece flies up into the note, where its letters pop in.
    function takeScrap(it, at) {
      taken.add(it.id); seen.add(it.id); live.got.push(it.id); s.sent[it.id] = s.t;
      tell('grab', { id: it.id }); Net.send({ type: 'ev', e: 'got', id: it.id });
      beep(660, 990); s.pops.push({ x: at.x, y: at.h + 6, at: s.t, got: 'scrap' });
      hold(s.me, it, 'grab');
    }
    // Up into its place on the note (part i; the last part comes out of the bottle): a little hop first, then off it
    // goes, and its letters pop in one after another. x, y: where it starts, on the screen (its foot).
    function flyNote(i, x, y) {
      delete s.noteFly[i];
      const mine = cells.filter((c, j) => partOf[j] === i); if (!mine.length) return;
      const done = () => { light(i, true); beep(1320, 1760); if (cells.every((c) => c.classList.contains('on'))) noteEl.classList.add('full'); };
      if (!Element.prototype.animate || !K.has('bondilife', 'scrap')) return done();
      const ui = K.ui.getBoundingClientRect(), u = ui.width / W, a = mine[0].getBoundingClientRect(), b = mine[mine.length - 1].getBoundingClientRect();
      const { w, h } = SCRAP, sx = clamp(x - w / 2, 0, W - w), sy = clamp(y - h, 30, H - h);
      const fly = add('<div class="flying"></div>'); fly.appendChild(pic('scrap'));
      Object.assign(fly.style, { left: `${sx * u}px`, top: `${sy * u}px`, width: `${w * u}px`, height: `${h * u}px` });
      const f = clamp((b.right - a.left) / (w * u), 0.6, 1.6), tx = (a.left + b.right) / 2 - ui.left - (f * w * u) / 2, ty = (a.top + a.bottom) / 2 - ui.top - (f * h * u) / 2;
      s.noteFly[i] = true;
      const land = () => { if (!s.noteFly[i]) return; delete s.noteFly[i]; fly.remove(); done(); };
      const an = fly.animate([{ transform: 'translate(0,0) scale(1)', easing: 'cubic-bezier(.2,.8,.4,1)' },
        { transform: `translate(0,${-14 * u}px) scale(1.3)`, offset: 0.3, easing: 'cubic-bezier(.6,0,.9,.5)' },
        { transform: `translate(${tx - sx * u}px,${ty - sy * u}px) scale(${f})` }], { duration: 820, fill: 'forwards' });
      an.onfinish = land; setTimeout(land, 1300);                                                // land even if the animation is cut short
    }
    function light(i, pop) {                                                                    // a piece's letters on the note
      let k = 0;
      cells.forEach((c, j) => {
        if (partOf[j] !== i || c.classList.contains('on')) return;
        if (pop) c.style.animationDelay = `${0.07 * k++}s`; else c.style.animation = 'none';     // a game picked up again: no popping
        c.classList.add('on');
      });
    }
    // The bar: the shells, and the letters still missing blink once the bottle has said that pieces are missing.
    function paintNote() {
      const n = live.got.filter((id) => L.items[id] && L.items[id].kind === 'shell').length, b = shellsEl.lastElementChild;
      if (b.textContent !== String(n)) { b.textContent = n; if (n) { shellsEl.classList.remove('bump'); void shellsEl.offsetWidth; shellsEl.classList.add('bump'); } }
      cells.forEach((c, j) => { const it = scraps[partOf[j]], want = !!it && !!s.hunt && !found(it); if (c.classList.contains('miss') !== want) c.classList.toggle('miss', want); });
    }
    // A seagull over its piece circles high until somebody comes near; then it cries, swoops down, takes the piece and
    // flies to and fro with it, low over the sand ahead (`gull`: [from, to]), until it is hit or jumped into: it lets
    // go and flies off. One that finds its piece already taken flies off too. Where it is comes from the shared clock
    // and two moments the room keeps (when it swooped; when and where it let go), so both phones see it alike.
    function stoleAt(it) { return live.stolen && live.stolen[it.id] !== undefined ? live.stolen[it.id] : s.steal[it.id]; }
    function droppedAt(it) { return (live.dropped && live.dropped[it.id]) || s.dropped[it.id] || null; }
    function circling(it, t) { const a = t * 1.1 + it.id; return { x: it.x + Math.sin(a) * 26, y: 98 + Math.sin(t * 2.3 + it.id) * 5, dir: Math.cos(a) >= 0 ? 1 : -1 }; }
    function hovering(it, t) {                                                                  // t: seconds since it began to fly to and fro
      const [a, b] = it.gull, len = Math.max(1, b - a), d = (t * 34) % (2 * len), x = a + (d < len ? d : 2 * len - d);
      return { x, y: L.top(x, 8) + 30 + Math.sin(t * 2.1) * 18, dir: d < len ? 1 : -1 };        // swooping low (a puck or a bunny reaches it) and up again
    }
    function gullAt(it) {
      const t = s.t, T = stoleAt(it), away = droppedAt(it) || s.leave[it.id], flap = Math.floor(t * 7 + it.id) % 2 ? 'gullup' : 'gulldown';
      if (away) { const u = t - away.t; return u > 1.8 ? null : { x: away.x + u * 80, y: away.y + u * 45 + u * u * 25, pose: flap, dir: 1 }; }
      if (T === undefined) return { ...circling(it, t), pose: flap };
      const u = t - T, from = circling(it, T), on = { x: it.x, y: it.h + 9 };
      if (u < GCRY) return { ...from, pose: Math.floor(t * 16) % 2 ? 'gullup' : 'gulldown', cry: true };
      if (u < GCRY + GDIVE) { const v = (u - GCRY) / GDIVE, e = v * v; return { x: from.x + (on.x - from.x) * e, y: from.y + (on.y - from.y) * e, pose: 'gulldive', dir: on.x >= from.x ? 1 : -1 }; }
      if (u < GCRY + GDIVE + GGRAB) return { ...on, pose: 'gullpaper', dir: 1, carry: true };
      const h0 = hovering(it, 0), v = (u - GCRY - GDIVE - GGRAB) / GRISE;
      if (v < 1) { const e = 1 - (1 - v) * (1 - v); return { x: on.x + (h0.x - on.x) * e, y: on.y + (h0.y - on.y) * e + Math.sin(v * Math.PI) * 22, pose: 'gullpaper', dir: h0.x >= on.x ? 1 : -1, carry: true }; }
      return { ...hovering(it, u - GCRY - GDIVE - GGRAB - GRISE), pose: 'gullpaper', carry: true };
    }
    function gullCarry(it) { const g = !found(it) && !droppedAt(it) && gullAt(it); return g && g.carry ? g : null; }
    // Where a piece of the message is: where it lies, in a gull's beak (null), or fluttering down from one.
    function scrapAt(it) {
      const T = stoleAt(it), drop = droppedAt(it);
      if (drop) {
        const v = clamp((s.t - drop.t) / 0.9, 0, 1), floor = L.top(drop.x, 4) + 2, y0 = Math.max(floor, drop.y - 8);
        return { x: drop.x + Math.round(Math.sin(v * 10) * 5 * (1 - v)), h: y0 + (floor - y0) * v * v, falling: v < 1 };
      }
      if (T !== undefined && s.t - T >= GCRY + GDIVE) return null;
      return { x: it.x, h: it.h };
    }
    function letGo(it, g) {                                                                    // hit, or jumped into: the gull lets go of the piece
      if (droppedAt(it)) return;
      s.dropped[it.id] = { t: s.t, x: Math.round(g.x), y: Math.round(g.y) };
      Net.send({ type: 'ev', e: 'drop', id: it.id, x: Math.round(g.x), y: Math.round(g.y), at: +s.t.toFixed(2) });
      beep(1400, 900, 600); s.pops.push({ x: g.x, y: g.y, at: s.t, feathers: true });
      say('Racek pustil kousek!');
    }
    // The waves (see Room.course.wave). `f`: seconds since the water reached the sand (below 0: still coming).
    function surf() { return WAVES ? Room.course.wave(WAVES, live.wave0 !== null && live.wave0 !== undefined ? live.wave0 : s.wave0, s.t) : null; }
    function swept() { const w = surf(); return !!w && w.f > -0.2 && w.f < 2.3; }             // while the water is up, nothing on the sand bites
    function waves() {
      const m = s.me;
      if (live.wave0 === null || live.wave0 === undefined) {                                    // the first: at the first big castle, or by the clock
        if (s.wave0 === null && s.t >= 0 && ((!out(who) && m.x >= WAVES.from) || s.t >= WAVES.first)) s.wave0 = s.t;
        if (s.wave0 !== null && s.t - s.waveSent > 1.5) { s.waveSent = s.t; Net.send({ type: 'ev', e: 'wave', at: +s.wave0.toFixed(2) }); }
      }
      const w = surf(); if (!w) return;
      const low = !out(who) && !m.done && m.y < DEEP;
      if (w.f < 0 && s.warned !== w.k) {                                                         // coming: the sea draws back, and a rumble
        s.warned = w.k; beep(196, 220, 262, 330); K.drum('cymbal', 0.4, 0.4);
        if (w.k < 2 && low) say(w.k ? 'Vlna! Rychle nahoru!' : 'Vlna! Vylez nahoru!');
      }
      if (w.f >= 0 && s.rushed !== w.k) { s.rushed = w.k; K.drum('cymbal', 0, 1); K.drum('tom', 0.06, 0.7); K.drum('cymbal', 0.25, 0.6); }
      if (w.f >= 0.15 && w.f < 1.45 && s.soaked !== w.k && low && m.ground) soak(w);
    }
    // Caught on the sand: washed back a little, wet through for a moment (drops fall off), no heart lost. Never onto
    // a jellyfish or into a crab's run behind you: the wave leaves you just short of it (one already in a crab's run
    // stays where the wave found them).
    function soak(w) {
      const m = s.me; s.soaked = w.k; s.wetAt = s.t; m.push = -165;
      s.washTo = L.foes.filter((f) => (f.kind === 'jelly' || f.kind === 'crab') && !beaten(String(f.id))).reduce((to, f) => {
        const edge = f.x1 + SIZE[f.kind][0] + HALF + 2;                                          // just clear of it, on the side you stand
        return edge <= m.x + 0.5 && edge > to ? edge : to;
      }, m.x - 60);
      beep(392, 262, 196); K.drum('hat');
      plus('Brr!', clamp(m.x - s.cam, 20, W - 20), GY - m.y - 54, '#FFFFFF');                // white, outlined: it shows on the sea
      s.pops.push({ x: m.x, y: m.y + 6, at: s.t, splash: true });
      if (!s.said.soak) { s.said.soak = true; say('Šplouch! Až přijde vlna, vylez nahoru.'); }
      Net.send({ type: 'fx', k: 'wet' });
    }
    function beach() {
      const m = s.me;
      for (const it of GULLS) {
        if (stoleAt(it) === undefined && !found(it) && !out(who) && !m.done && s.t > 0.5 && Math.abs(it.x - m.x) < 80) {   // someone comes near: it swoops (this phone tells the room)
          s.steal[it.id] = s.t; Net.send({ type: 'ev', e: 'steal', id: it.id, at: +s.t.toFixed(2) });
        }
        const T = stoleAt(it);
        if (T !== undefined && !s.cried[it.id]) { s.cried[it.id] = true; if (Math.abs(it.x - s.cam - W / 2) < W) beep(1500, 1150, 1500); }   // its cry
        if (T !== undefined && s.t - T > GCRY + GDIVE && !s.said['gull' + it.id] && gullCarry(it)) {
          s.said['gull' + it.id] = true;
          if (Math.abs(it.x - s.cam - W / 2) < W * 0.75) say(`Racek ${mateHere() ? 'vám' : 'ti'} sebral kousek! Skoč na něj, nebo ho traf!`);
        }
        if (found(it) && !droppedAt(it) && !s.leave[it.id]) { const g = gullAt(it); s.leave[it.id] = { t: s.t, x: g ? g.x : it.x, y: g ? g.y : 98 }; }   // nothing left to take: off it goes
      }
      for (const id of taken) if (!live.got.includes(id) && s.t - s.sent[id] > 1.5) { s.sent[id] = s.t; Net.send({ type: 'ev', e: 'got', id }); }   // in case it was lost on the way
      const ahead = (kind) => foesNow().some((p) => kindOf(p.id) === kind && !p.hidden && p.x - m.x > 0 && p.x - m.x < 64);
      if (!s.said.crab && ahead('crab')) { s.said.crab = true; say('Na kraba skoč, nebo ho traf!'); }
      if (!s.said.jelly && ahead('jelly')) { s.said.jelly = true; say('Medúzu přeskoč!'); }
      if (!s.allAt && !missing().length && !Object.keys(s.noteFly).length) {                  // every piece found: now to the bottle
        s.allAt = s.t; cheer('Všechny kousky!'); beep(523, 659, 784, 1047);
        if (!m.done) say('Teď na skály k láhvi!');
      }
      if (mateHere() && live.fin && live.fin[mate()] && !m.done && !out(who) && !s.said.wait) { s.said.wait = true; say(`${heroName(mate())} čeká u láhve!`); }
      // Standing about for a while without walking (not while a wave comes or the water is up): the arrow to press
      // blinks green, the way to go: on, or back to the nearest piece once the bottle has said that pieces are missing.
      if (s.dir) s.walkAt = s.t;
      const w = surf(), idle = !s.over && !m.done && !out(who) && !(w && w.f < 2.4) && s.t - (s.walkAt || 0) > 4;
      const back = idle && s.hunt && missing().map(posOf).sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
      const way = !idle ? null : back && back.x < m.x - 10 ? 'left' : 'right';
      if (way !== s.way) {
        s.way = way; keys.mark('left', way === 'left'); keys.mark('right', way === 'right');
        if (way && !s.said.walk) { s.said.walk = true; say('Šipkami jdeš, Skok skáče.'); }
      }
    }
    // Won: everybody is at the bottle. It is lifted, the cork pops, the last part of the message flies out into the
    // note; then the card.
    function opening(dt) {
      s.t = clock(live); fly(dt); acts();
      const by = lifters(), two = by.length > 1;                                                // alone: at its end, to pull it out; with two: each at their own place at it (walked to)
      for (const [w, b] of by) { b.x += two ? clamp(SPOT[w] - b.x, -SPEED * dt, SPEED * dt) : (BOTTLE - 24 - b.x) * Math.min(1, dt * 6); b.tx = b.x; b.face = 1; if (w !== who) { b.y = b.ty = L.top(b.x, 2); b.pose = 'cheer'; } }
      if (s.openAt && !s.corked && s.t - s.openAt > 0.8) {
        s.corked = true; beep(880, 1320); K.drum('stick');
        const bt = bottleAt(s.t);                                                                // up over their heads by now
        s.pops.push({ x: bt.x + 12, y: bt.y + 24, at: s.t, cork: true });
        flyNote(scraps.length, bt.x - s.cam, GY - bt.y - 16);
      }
      if (s.endIn > 0 && (s.endIn -= dt) <= 0) {
        const spent = mateHere() ? 'Došla vám srdíčka. Zkuste to ještě jednou.' : 'Došla ti srdíčka. Zkus to ještě jednou.';
        view.end(!s.lost, s.lost ? 'Au!' : 'Vzkaz je složený!', s.lost ? spent : NOTE.won);
      }
    }
    function bounce(sp) {                                                                       // a beach umbrella: boing, high up
      const m = s.me; m.y = sp.h; m.vy = JUMP * 1.45; s.jumpHeld = !!s.jumpKey; m.short = false; m.from = undefined; sp.at = s.t;
      beep(330, 660, 990); m.upAt = s.t; m.upK = 1.6; tell('boing', { i: L.springs.indexOf(sp) });   // flung up: a big stretch
      if (!s.said.boing) { s.said.boing = true; plus('Boing!', clamp(sp.x + sp.w / 2 - s.cam, 20, W - 20), GY - sp.h - 40); }
    }
    // How far down the screen a wave's water comes (to just in front of the heroes' feet), or null while it does not.
    function reach(w) {
      const f = w.f, FRONT = GY + 16, EDGE = 196;
      if (f < 0 || f >= 2.25) return null;
      if (f < 0.45) return EDGE + (FRONT - EDGE) * (1 - Math.pow(1 - f / 0.45, 3));
      if (f < 1.45) return FRONT + Math.round(Math.sin(f * 7) * 1.5);
      const v = (f - 1.45) / 0.8; return FRONT - (FRONT - EDGE) * v * v;
    }
    // A wave, behind everything: first the sea draws back off the sand and the wave rises out at sea, its crest
    // white (the warning); then the water rushes up the sand, stays a moment and runs back, leaving the sand dark and
    // wet for a while. Foam streaks on it run the way it washes you: back.
    function seaBack(w, cam, tt) {
      if (w.f < 0) {
        const p = clamp(w.u / (w.warn * 0.7), 0, 1), e = 1 - (1 - p) * (1 - p), edge = Math.round(192 - 9 * e);
        rect(0, edge, W, 196 - edge, '#C4AE8C');                                                // wet sand, where the sea was
        for (let x = 0; x < W; x += 2) rect(x, edge - 1 + ((x / 2 + Math.floor(tt * 6)) % 3 === 0 ? 1 : 0), 2, 1, '#F9F4E9');
        const hgt = Math.round(2 + 10 * e), top = edge - 3 - hgt;                                // the wave out at sea, growing
        rect(0, top, W, hgt, '#2AA7B0'); rect(0, top, W, 2, '#F9F4E9');
        const o = ((Math.round(cam * 0.9) % 12) + 12) % 12;
        for (let x = -o; x < W; x += 12) rect(x, top - 1, 5, 1, '#FFFFFF');
        if (K.has('bondilife', 'wave') && p > 0.2) { const q = ((Math.round(cam * 0.9) % 64) + 64) % 64; for (let x = -q - 32; x < W + 32; x += 64) K.figure('bondilife', x, top + hgt + 1, 'wave', 0, true, 0.3 + 0.3 * e); }
        return;
      }
      const front = reach(w);
      if (front === null) {                                                                      // gone back: the sand stays dark a while
        const a = clamp(1 - (w.f - 2.25) / 2, 0, 1);
        if (a > 0) { ctx.save(); ctx.globalAlpha = 0.3 * a; rect(0, 196, W, GY + 16 - 196, '#8C7A62'); ctx.restore(); }
        return;
      }
      rect(0, 190, W, 6, '#67CAC8');
      ctx.save(); ctx.globalAlpha = 0.62; rect(0, 196, W, Math.round(front) - 196, '#3ABCC1'); ctx.restore();
      const o = ((Math.round(cam) % 9) + 9) % 9;
      for (let y = 202; y < front - 4; y += 7) for (let x = -o + ((y / 7) % 2) * 4 - (Math.round(w.f * 70) % 18); x < W; x += 18) rect(x, y, 5, 1, 'rgba(255,255,255,.55)');   // foam streaks, washing back
    }
    // The water round everyone's feet (drawn over them, so they stand in it), its froth at the front; and while a wave
    // is coming or the water is up, an arrow over the nearest thing to climb, for whoever is still on the sand.
    function seaFront(w, X, Y, tt) {
      const front = reach(w), top = GY - DEEP, m = s.me;
      if (front !== null && front > top) {
        const fy = Math.round(front);
        ctx.save(); ctx.globalAlpha = 0.42; rect(0, top, W, fy - top, '#3ABCC1'); ctx.restore();
        for (let x = 0; x < W; x += 2) rect(x, top + (Math.floor(x / 4 + tt * 8) % 2), 2, 1, '#BFF2F2');      // its surface, rippling
        rect(0, fy - 2, W, 2, '#F9F4E9'); for (let x = Math.floor(tt * 30) % 6; x < W; x += 6) rect(x, fy - 3, 3, 1, '#FFFFFF');
        if (w.f < 0.6 && K.has('bondilife', 'wave')) for (let i = 0; i < 4; i++) K.figure('bondilife', 24 + i * 52 - Math.round(w.f * 90), fy + 2, 'wave', 0, true, 0.6);   // curling, washing back
      }
      if (w.f < 1.3 && !s.over && !out(who) && !m.done && m.y < DEEP) {
        const hop = Math.round(Math.abs(Math.sin(tt * 6)) * 3);
        const spot = SAFE.map((b) => { const x = b.x + (b.whole || b.w) / 2; return { x, h: L.top(x) }; }).filter((q) => Math.abs(q.x - s.cam - W / 2) < W / 2 - 6)
          .sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
        if (spot) arrow(X(spot.x), Y(spot.h) - 8 - hop, 0, '#BFE8FF');
        if (w.f < 0 && Math.floor(tt * 6) % 2 === 0) {                                          // "!" over your head while it is coming
          const x = X(m.x), y = Y(m.y) - 62;
          rect(x - 3, y, 6, 11, INK); rect(x - 2, y + 1, 4, 9, '#FFD43A'); rect(x - 3, y + 12, 6, 6, INK); rect(x - 2, y + 13, 4, 4, '#FFD43A');
        }
      }
    }
    function drips(X, Y, tt) {                                                                  // wet through: drops falling off
      const wet = [[s.me, s.wetAt]]; if (mateHere()) wet.push([s.mate, s.mateWet]);
      for (const [b, at] of wet) {
        const u = tt - at; if (u < 0 || u > 1.4) continue;
        for (let i = 0; i < 4; i++) { const ph = (u * 1.8 + i / 4) % 1; if (ph < 0.85) rect(X(b.x) - 6 + i * 4, Y(b.y) - 32 + Math.round(ph * 28), 1, 2, '#7FD6E8'); }
      }
    }
    // The bottle on top of the rocks at the end, the goal. It rattles when somebody comes too soon (pieces are still
    // missing); opened, it is shaken loose and lifted up over the heads of whoever is at it. With two, once every piece
    // is found, a little square over it for each of them, lit in their colour when they stand there.
    function bottleGoal(X, Y, tt) {
      const at = bottleAt(tt), x = X(at.x), foot = Y(at.y); if (x < -40 || x > W + 40 || !K.has('beach', 'bottle')) return;
      const u = s.openAt ? s.t - s.openAt : -1;
      const dx = u >= 0 ? (u < 0.45 ? Math.round(Math.sin(u * 45) * 2) : 0) : knocked(tt);
      K.figure('beach', x + dx, foot, 'bottle', 0, false, 0.6);
      if (u < 0 && (tt * 0.8 + 0.3) % 1 < 0.12) { const gx = x + 4, gy = foot - 14; rect(gx - 2, gy, 5, 1, '#FFFFFF'); rect(gx, gy - 2, 1, 5, '#FFFFFF'); }   // the glass glints
    }
    // Who lifts the bottle once it is open: whoever is at it (one still in a bubble watches).
    function lifters() { return [[who, s.me], [mate(), s.mate]].filter(([w, b]) => (w === who ? b.done : mateHere() && live.fin && live.fin[w]) && !out(w)); }
    // Where the bottle is (its middle, and its foot above the sand): lying on the rocks; once opened, shaken loose
    // (0.45 s), lifted over their heads (0.35 s, between the two of them) and held up there, with a hop for joy.
    function bottleAt(t) {
      const rest = { x: BOTTLE, y: L.top(BOTTLE, 4) - 2 }, u = s.openAt ? t - s.openAt : -1, by = lifters();
      if (u < 0.45 || !by.length) return rest;
      const ken = by.length > 1 && s[who === 'ken' ? 'me' : 'mate'], kel = ken && s[who === 'kel' ? 'me' : 'mate'];   // with two: its belly on her head, its raised neck on his hands
      const up = ken ? { x: ken.x + K.hand('ken', 'lift', 1).x - 7, y: (ken.y + kel.y) / 2 + 46 } : by.reduce((a, [w, b]) => ({ x: a.x + (b.x + K.hand(w, 'lift', 1).x) / by.length, y: a.y + (b.y + overhead(w)) / by.length }), { x: 0, y: 0 });
      const e = 1 - Math.pow(1 - clamp((u - 0.45) / 0.35, 0, 1), 3);
      return { x: rest.x + (up.x - rest.x) * e, y: rest.y + (up.y - rest.y) * e + joy(u) };
    }
    function joy(u) { return u > 1.75 && u < 2.05 ? Math.round(Math.sin(((u - 1.75) / 0.3) * Math.PI) * 3) : 0; }   // the bottle held up: a hop for joy
    // The door (or the bottle) knocked on: it jumps a pixel at each of the two strikes, whoever knocks.
    function knocked(tt) { const u = tt - Math.max(s.bumpAt, s.mateBump); return (u >= 0.08 && u < 0.2) || (u >= 0.28 && u < 0.4) ? 1 : 0; }
    function bottleMarks(X, Y, tt) {                                                            // over each one's place: lit in their colour once they stand there
      if (!mateHere() || !s.allAt) return;
      ['ken', 'kel'].forEach((w) => {
        const x = X(SPOT[w]), top = Y(L.top(SPOT[w], 2)) - 64; if (x < -10 || x > W + 10) return;
        const here = w === who ? s.me.done : !!(live.fin && live.fin[w]) || out(w), bob = here ? 0 : Math.round(Math.abs(Math.sin(tt * 5)) * 2);
        rect(x - 4, top - 4 - bob, 8, 8, INK); rect(x - 3, top - 3 - bob, 6, 6, here ? (w === 'ken' ? '#CC2233' : '#F0448F') : Math.floor(tt * 3) % 2 ? '#FFF8E7' : '#D8CFC4');
      });
    }
    // A piece of the message lying about: the wind lifts it a little now and then, and it glints; the very first has an
    // arrow over it, so it is clear what to pick up. One let go by a gull flutters down from side to side.
    function scrapDraw(it, X, Y, tt) {
      if (found(it) || !K.has('bondilife', 'scrap')) return;
      const at = scrapAt(it); if (!at) return;
      const x = X(at.x), foot = Y(at.h) + 1; if (x < -12 || x > W + 12) return;
      if (at.falling) { ctx.save(); ctx.translate(x, foot - 6); ctx.rotate(Math.sin(tt * 12) * 0.4); K.figure('bondilife', 0, 6, 'scrap', 0, false, 0.5); ctx.restore(); }
      else K.figure('bondilife', x, foot - (Math.floor(tt * 1.5 + it.id * 0.7) % 3 === 0 ? 1 : 0), 'scrap', 0, it.id % 2 === 1, 0.5);
      if ((tt * 0.9 + it.id * 0.37) % 1 < 0.14) { const gx = x + 5, gy = foot - 12; rect(gx - 2, gy, 5, 1, '#FFF1A8'); rect(gx, gy - 2, 1, 5, '#FFF1A8'); rect(gx, gy, 1, 1, '#FFFFFF'); }
      if (it === scraps[0] && !seen.size && !s.over) arrow(x, foot - 18 - Math.round(Math.abs(Math.sin(tt * 6)) * 3), 0, '#FFD43A');
    }
    function shell(x, y, tt) {                                                                  // the beach's coins
      const sz = art('beach', 'shell');
      if (sz) K.figure('beach', x, y + 6, 'shell', 0, false, 12 / sz[1]); else rect(x - 4, y - 3, 8, 7, '#F2A0A8');
      if (tt % 1.4 < 0.12) { rect(x + 3, y - 5, 1, 3, '#FFFFFF'); rect(x + 2, y - 4, 3, 1, '#FFFFFF'); }
    }
    function umbrella(sp, x, tt) {                                                              // squashed for a moment by a bounce
      if (x < -30 || x > W + 30 || !K.has('bondi', 'umbrella')) return;
      const u = tt - (sp.at || -9), sq = u >= 0 && u < 0.35 ? 1 - Math.sin((u / 0.35) * Math.PI) * 0.14 : 1;
      ctx.save(); ctx.translate(x, GY + 1); ctx.scale(2 - sq, sq); K.figure('bondi', 0, 0, 'umbrella', 0, false, 0.9); ctx.restore();
    }
    // A crab: scuttling sideways, legs going; dug in, a mound with eyes and claws, which trembles and throws sand about
    // just before it pops out again (with a jump).
    function crabDraw(x, y, p, tt) {
      if (!K.has('bondilife', 'crab1')) return rect(x - 7, y - 10, 14, 10, '#E0452B');
      if (p.hidden) {
        K.figure('bondilife', x + (p.rising ? Math.round(Math.sin(tt * 60)) : 0), y + 2, 'crabhide', 0, false, 0.5);
        if (p.rising && Math.floor(tt * 10) % 2) { rect(x - 10, y - 5, 2, 2, '#FCDC9B'); rect(x + 8, y - 7, 2, 2, '#FCDC9B'); rect(x - 2, y - 9, 2, 2, '#FCDC9B'); }
        if (p.sank < 0.3) { const r = Math.round(p.sank * 30); rect(x - 7 - r, y - 2, 3, 2, '#E9D2A0'); rect(x + 4 + r, y - 2, 3, 2, '#E9D2A0'); }   // a puff of sand as it goes in
        return;
      }
      const hop = p.popped !== null && p.popped < 0.3 ? Math.round(Math.sin((p.popped / 0.3) * Math.PI) * 7) : 0, step = Math.floor(tt * 6 + p.x * 0.05) % 2;
      K.figure('bondilife', x, y + 1 - step - hop, step ? 'crab2' : 'crab1', 0, false, 0.5);
    }
    // A jellyfish lying on the sand: it breathes, quicker when someone comes near, and glistens.
    function jellyDraw(x, y, p, tt) {
      if (!K.has('beach', 'jelly')) return rect(x - 6, y - 5, 12, 5, '#B58CF0');
      const near = !out(who) && Math.abs(s.me.x - p.x) < 40 && s.me.y < 20, sq = 0.55 + Math.sin(tt * (near ? 9 : 3) + p.x) * (near ? 0.07 : 0.04);
      ctx.save(); ctx.translate(x, y + 1); ctx.scale(1, sq); K.figure('beach', 0, 0, 'jelly', 0, Math.round(p.x) % 2 === 1, 0.42); ctx.restore();
      if ((tt * 0.6 + p.x * 0.01) % 1 < 0.12) rect(x - 3, y - 8, 2, 1, '#FFFFFF');
    }
    // A seagull, drawn round its middle (each picture's foot is half its height below), with its "!" as it cries out.
    function gullDraw(it, X, Y, tt) {
      const g = gullAt(it); if (!g || !K.has('bondilife', g.pose)) return;
      const x = X(g.x), y = Y(g.y); if (x < -20 || x > W + 20) return;
      K.figure('bondilife', x, y + { gullup: 10, gulldown: 7, gulldive: 10, gullpaper: 9 }[g.pose], g.pose, 0, g.dir < 0, 0.5);
      if (g.cry && Math.floor(tt * 8) % 2 === 0) { rect(x - 2, y - 24, 4, 9, INK); rect(x - 1, y - 23, 2, 7, '#CC2233'); rect(x - 2, y - 13, 4, 4, INK); rect(x - 1, y - 12, 2, 2, '#CC2233'); }
    }
    // Knocked over, a crab tumbles away on its back; a gull hit loses a few feathers; the bottle's cork flies; a
    // splash as a wave catches somebody.
    function beachPop(q, u, x, y) {
      if (q.kind === 'crab') {
        if (q.how === 'hit' && u < 0.2 && K.has('things', 'flash')) K.figure('things', x, y - 2, 'flash', 0, false, 0.6);
        const v = Math.max(0, u - 0.1), cx = x + Math.round(v * 50 * (q.away || 1)), cy = y + 10 - Math.round(Math.sin(Math.min(1, v * 1.4) * Math.PI) * 16) + Math.round(v * v * 40);
        ctx.save(); ctx.translate(cx, cy - 7); ctx.scale(1, -1); K.figure('bondilife', 0, -7, 'crab1', 0, false, 0.5); ctx.restore();
        return;
      }
      if (q.feathers) { for (let i = 0; i < 4; i++) rect(x - 8 + i * 5 + Math.round(Math.sin(u * 8 + i) * 3), y - 4 + Math.round(u * 18) + (i % 2) * 3, 2, 1, i % 2 ? '#B8C0CC' : '#FFFFFF'); return; }
      if (q.cork) { rect(x + Math.round(u * 40), y - Math.round(u * 50 - u * u * 60), 3, 2, '#B98850'); return; }
      if (q.splash) for (let i = 0; i < 6; i++) { const a = -Math.PI * (0.15 + (0.7 * i) / 5), r = u * 26; rect(x + Math.round(Math.cos(a) * r), y - 6 + Math.round(Math.sin(a) * r * 0.8 + u * u * 30), 2, 2, i % 2 ? '#BFF2F2' : '#7FD6E8'); }
    }
  }

  // The surf: the sea scrolls past, a little faster all the time, and things come at you. A fin is jumped (Skok, or a
  // tap anywhere); under a parrot you stay down. Each surfs on their own phone, with hearts of their own; out of them,
  // you ride on the partner's board until the partner has passed three more things. The partner surfs a little way
  // behind, so what they did (a jump, a stumble) is shown a moment later, just as the same thing reaches them here.
  // The boomerang, picked up by jumping into it, knocks out the next thing for both of them.
  function Runner(sc, place, sn) {
    const cfg = sc.run, G = 560, JUMP = 200, X = 50, BEHIND = 30, GY = sc.ground || GROUND, who = me(), T = cfg.seconds;
    const SKI = cfg.skin === 'ski' ? SLOPE : null, SAY = cfg.say || {};          // the ski skin: the same run down a snowy slope, in its own words
    const gy = SKI ? (x) => slopeY(GY, x) : () => GY;                            // where the snow (or the water) is at screen x
    const V = cfg.speed || [86, 86], vAt = (t) => V[0] + (V[1] - V[0]) * clamp(t / T, 0, 1);
    const D = (t) => (t <= 0 ? V[0] * t : t <= T ? V[0] * t + (V[1] - V[0]) * t * t / (2 * T) : D(T) + V[1] * (t - T));   // how far the sea has gone by
    const { obs, pickAt, heartAt, finale } = Room.course.run(sn.seed, sc);
    obs.forEach((o, i) => { o.i = i; o.d = D(o.at); });
    if (SKI) {                                                                   // what each thing to jump is: a rock first, never the same twice running
      const r = Room.rng(sn.seed + 7), KINDS = ['rock', 'snowman', 'spruce'];
      let last = '';
      for (const o of obs) if (!o.high) { const can = last ? KINDS.filter((k) => k !== last) : ['rock']; o.kind = last = can[Math.floor(r() * can.length)]; }
    }
    const how = sc.pickup && WORLD.items[sc.pickup].use;                    // 'hit' (the drumstick) or 'throw' (the boomerang)
    const s = { t: 0, y: 0, vy: 0, inv: 0, over: false, lost: false, obs, pickAt, asked: false, told: false, sent: 0, how, mateOutAt: -9,
      mate: { y: 0, vy: 0, hurt: -9, hop: -9, up: -9, land: -9, press: -9, trick: -9, gotAt: -9, throwAt: -9, caught: -9, nope: -9, throws: 0 },
      q: [], throws: 0, fly: null, mateFly: null, whack: -9, hurt: -9, hop: -9, queued: -9, shake: -9, up: -9, land: -9, trick: -9, gotAt: -9, throwAt: -9, caught: -9, nope: -9, cam: 0, parts: [], streak: 0, learnt: {}, note: null, swap: null, end: 0, hud: '' };
    let live = sn;
    const view = stage(`<span class="lives"></span><span class="meter"><i></i></span>${mateHere() ? `<span style="display:flex;align-items:center;gap:.25em">${face(mate(), 0, 1)}<span class="lives" style="font-size:.7em"></span></span>` : ''}`, 'Klepni a skočíš.');
    const keys = pad([{ id: 'throw', label: 'Hoď', side: 'left', hidden: true, count: 0, press: () => throwIt() }, { id: 'jump', label: 'Skok', big: true, press: () => jump() }]);
    const powered = () => how === 'hit' && Net.now() < live.power;
    const out = (w) => !!(live.out && live.out[w]);
    const rides = (w) => mateHere() && out(w) && !out(w === who ? mate() : who);   // out of hearts, at the back of the partner's board
    const riding = () => rides(who), carrying = () => rides(mate());
    const seenRiding = (w) => rides(w) && (w === who || s.t >= s.mateOutAt);     // the partner hops over once their stumble has been shown here
    const xOf = (o) => X + o.d - D(s.t);                                       // where a thing is now, on the screen (before the camera)
    function paint() {
      const hp = (w) => (out(w) || !live.hp ? 0 : live.hp[w]), key = `${hp(who)}/${mateHere() ? hp(mate()) : ''}`;
      if (key !== s.hud) {
        s.hud = key; hearts(view.hud.firstElementChild, hp(who), live.max || 3);
        if (mateHere()) hearts(view.hud.lastElementChild.lastElementChild, hp(mate()), live.max || 3);
      }
      view.hud.children[1].firstElementChild.style.width = clamp(D(s.t) / D(T), 0, 1) * 100 + '%';
    }
    // Answers and hints along the tip line: an answer to a tap first, then what just happened, then what comes next.
    const note = (text, secs) => { s.note = { text, at: s.t, secs: secs || 1.6 }; };
    function nope(text, id) {                                                  // not possible now: a shake of the button, and why
      beep(180); note(text);
      const b = K.ui.querySelector(`.key[data-k="${id}"]`);
      if (b && b.animate) b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-.3em)' }, { transform: 'translateX(.3em)' }, { transform: 'translateX(0)' }], { duration: 240, easing: 'steps(4)' });
    }
    function burst(x, y, cols, n, up) {                                       // a few drops or feathers, flying off and falling
      for (let k = 0; k < n; k++) s.parts.push({ x, y, vx: (Math.random() - 0.6) * 70, vy: -(up || 40) - Math.random() * 50, c: cols[k % cols.length], age: 0, life: 0.4 + Math.random() * 0.25 });
    }
    const SPRAY = ['#FFFFFF', '#BFE8FF', '#FFFFFF'], FEATHERS = ['#1FA463', '#CC2233', '#3E7BD6', '#FFD43A'];
    // Where a boomerang still to throw rides on the surfer's back (slung behind the hip, a little turned), from the feet;
    // and where one held up sits from the raised fist (K.hand cheer 1): its lower arm in the fist, clear of the head.
    const BACK = { ken: { surf: [-14, -16], jump: [-12, -15], cheer: [-10, -18], shrug: [-10, -18], dizzy: [-12, -14] }, kel: { surf: [-10, -16], jump: [-9, -15], cheer: [-8, -18], shrug: [-8, -18], dizzy: [-10, -14] } };
    const held = (w) => { const c = K.hand(w, 'cheer', 1); return { x: c.x + 2, y: c.y - 6 }; };
    function jump() {
      if (s.over) return;
      if (out(who)) { s.hop = s.t; beep(660); Net.send({ type: 'fx', k: 'hop', at: s.t }); return; }        // riding along: a hop on the board, just for fun
      if (s.y > 0 || s.vy !== 0) {                                           // still in the air: a little trick, and it jumps again if it lands soon
        s.queued = s.t; s.trick = s.t; beep(880); burst(X - 10, GY - s.y + 2, SPRAY, 2, 10);
        Net.send({ type: 'fx', k: 'trick', at: clock(live) });
        return;
      }
      const at = clock(live);
      s.vy = JUMP; s.up = s.t; beep(520); burst(X - 8, GY + 2, SPRAY, 4);
      Net.send({ type: 'fx', k: 'jump', at });
    }
    function giveBoomerang(mine) {                                             // one grabs it, both get it: both hold one up
      const at = mine ? s.t : Math.max(s.t, pickAt + BEHIND / vAt(pickAt));     // the partner's grab: as late as they surf behind
      s.throws = 3; s.gotAt = at; keys.show('throw', true); keys.count('throw', s.throws);
      if (mateHere()) { s.mate.throws = 3; s.mate.gotAt = at; }
    }
    function balk(how) { s.nope = s.t; s.nopeK = how; Net.send({ type: 'fx', k: 'nope', how }); }   // a Hoď refused: the surfer looks after it, or shrugs
    // The boomerang flies at the next thing still to come, waits at the edge of the screen if that is not here yet,
    // knocks it out and comes back. That thing is gone for both of them: the room is told at once. Only a thing at
    // least half a second away, by the game's clock (not by where I am drawn, which is further back when riding), so
    // the news reaches the partner's phone over a slow network before that thing reaches them there.
    function throwIt() {
      if (s.over) return;
      if (s.fly) { if (s.t - s.throwAt >= 0.29) balk('look'); return nope('Bumerang ještě letí.', 'throw'); }   // a double tap: the throw plays on
      if (!s.throws) { balk('shrug'); return nope('Bumerangy došly.', 'throw'); }
      const o = obs.find((q) => !q.hit && !q.ko && q.smashed === undefined && q.at - s.t > 0.5);
      if (!o) { balk('shrug'); return nope('Už není co srazit.', 'throw'); }
      s.throws--; keys.count('throw', s.throws); s.threw = true;
      o.ko = true; o.aimed = true;
      s.throwAt = s.t; s.fly = { o, home: who, go: s.t + 0.09 };              // wound up behind the head: it leaves the hand 90 ms on
      beep(660, 880);
      Net.send({ type: 'ev', e: 'ko', i: o.i }); Net.send({ type: 'fx', k: 'throw', at: s.t, i: o.i });
    }
    function flyStep(f, dt) {
      const p = spot(f.home), c = held(f.home);
      if (s.t < f.go) return f;                                                // still in the hand
      if (f.x === undefined) { const h = K.hand(f.home, 'throw', 1); f.x = p.x + h.x + 1; f.y = GY - p.y - 1 + h.y; }   // let go: from the hand
      const ox = xOf(f.o), ty = f.back ? GY - p.y - 1 + c.y : f.o.high ? GY - 64 : GY - 12;
      f.y += (ty - f.y) * Math.min(1, dt * 6);
      if (!f.back) {
        f.x = Math.min(f.x + 190 * dt, W - 14 - s.cam);
        if (f.x >= ox - 4 || f.o.smashed !== undefined) { if (f.o.smashed === undefined) smash(f.o); f.back = true; }
      } else if ((f.x -= 190 * dt) <= p.x + c.x) { beep(990); (f.home === who ? s : s.mate).caught = s.t; return null; }   // caught, in the raised fist
      return f;
    }
    function smash(o) {
      o.smashed = s.t; beep(300, 700);
      const x = xOf(o), y = o.high ? GY - 64 : GY - 8;
      burst(x, y, o.high ? FEATHERS : SPRAY, 9, 60);
    }
    function hurt(o) {
      o.hit = true; o.knock = s.t; s.hurt = s.t; s.inv = 1.1; s.shake = s.t; s.streak = 0;
      beep(200, 150); try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
      if (live.hp) live.hp[who] = Math.max(0, live.hp[who] - 1);              // shown at once; the room counts it too
      paint(); const h = view.hud.firstElementChild; if (h.animate) h.animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'steps(3)' });
      burst(X + 4, GY - s.y - 20, ['#CC2233', '#FFF8E7'], 5);
      Net.send({ type: 'ev', e: 'hurt', i: o.i }); Net.send({ type: 'fx', k: 'hurt', at: s.t, i: o.i });
    }
    // Something went by without hurting me: a ding, and every fifth in a row some praise. The partner riding along
    // counts it towards getting back on their own board.
    function passed(o) {
      o.passed = true;
      if (carrying()) Net.send({ type: 'ev', e: 'pass', i: o.i });
      if (out(who) || o.ko || o.smashed !== undefined || s.inv > 0) return;
      s.learnt[o.high ? 'parrot' : 'fin'] = true; s.streak++;
      beep(1175);
      const praise = { 5: 'Super!', 10: 'Paráda!', 15: 'Skvělá jízda!', 20: SAY.best || 'Mistr vln!' }[s.streak]; if (praise) cheer(praise);
    }
    // Where a surfer stands (x on the screen before the camera, y above the water): on their own board, or riding at
    // the back of the partner's. A change of board is a hop across.
    function spot(w) {
      const mine = w === who;
      if (seenRiding(w)) { const c = mine ? s.mate : s; return { x: (mine ? X - BEHIND : X) - 13, y: c.y }; }
      return { x: mine ? X : X - BEHIND, y: mine ? s.y : s.mate.y };
    }
    const swap = (w, from, at) => { s.swap = { w, from, at: at === undefined ? s.t : at }; };
    function placed(w) {
      const p = spot(w), sw = s.swap && s.swap.w === w && s.t >= s.swap.at && s.t - s.swap.at < 0.45 ? s.swap : null;
      if (!sw) return p;
      const u = (s.t - sw.at) / 0.45, e = 1 - (1 - u) * (1 - u);
      return { x: sw.from.x + (p.x - sw.from.x) * e, y: sw.from.y + (p.y - sw.from.y) * e + Math.sin(u * Math.PI) * 16 };
    }
    // The heart floating by: each may catch it once, for a heart back. Worth a hint only to one who has lost one.
    const heartHere = () => heartAt !== null && !s.healed && !(live.healed && live.healed[who]) && !out(who);
    const wantHeart = () => heartHere() && live.hp && live.hp[who] < (live.max || 3);
    // What the tip line says now. Hints go once they are learnt.
    function tipText() {
      if (s.note && s.t - s.note.at < s.note.secs) return s.note.text;
      if (out(who)) return '';
      if (s.t < 0) return 'Klepni a skočíš.';
      const next = obs.find((o) => !o.passed && !o.hit && !o.ko && o.smashed === undefined);
      if (pickAt !== null && !live.picked && !s.asked && xOf({ d: D(pickAt) }) < W && xOf({ d: D(pickAt) }) > X - 10) return 'Skoč pro bumerang!';
      if (s.throws && !s.threw && live.picked && WORLD.items[sc.pickup].dash && s.t - s.gotAt < 3) return WORLD.items[sc.pickup].dash;   // then the blinking Hoď says it
      if (wantHeart() && xOf({ d: D(heartAt) }) < W && xOf({ d: D(heartAt) }) > X - 10) return 'Skoč pro srdíčko!';
      if (next && !next.high && !s.learnt.fin && xOf(next) < W) return (SAY.fin && SAY.fin[next.kind]) || 'Skoč přes žraloka!';
      if (next && next.high && !s.learnt.parrot && next.at - s.t < 1.4) return SAY.high || 'Papoušek! Zůstaň dole.';
      return '';
    }
    return {
      s, kind: 'run', throwIt,
      peek: () => ({ heartAt, healed: !heartHere(), out: out(who), riding: riding(), mateOut: mateHere() && out(mate()), ride: live.ride, throws: s.throws, cam: s.cam, mateY: s.mate.y, mateHurt: s.mate.hurt, xs: obs.map((o) => Math.round(xOf(o))) }),
      sync(n) {
        const was = { me: out(who), mate: mateHere() && out(mate()) }, from = { me: spot(who), mate: mateHere() ? spot(mate()) : null };
        live = n;
        for (const i of live.ko || []) { const o = obs[i]; if (o && !o.ko) { o.ko = true; o.koAt = s.t; } }   // knocked out by the partner
        if (!was.me && out(who)) { swap(who, from.me); s.outAt = s.t; note(mateHere() ? 'Došla srdíčka. Svezeš se!' : 'Došla srdíčka.', 3); }
        if (was.me && !out(who)) { swap(who, from.me); s.inv = 1.5; s.y = 0; s.vy = 0; note(SAY.back || 'Zase na prkně!', 2); beep(523, 784, 1047); }
        if (mateHere() && !was.mate && out(mate())) {
          const o = live.outAt && obs[live.outAt[mate()]];                       // what knocked them out has yet to reach them here
          s.mateOutAt = Math.max(s.t, o ? o.at + BEHIND / vAt(o.at) : s.t);
          swap(mate(), from.mate, s.mateOutAt); note(`${heroName(mate())} se veze s tebou!`, 3);
        }
        if (mateHere() && was.mate && !out(mate())) { swap(mate(), from.mate); s.mate.y = 0; s.mate.vy = 0; s.mate.back = s.t; note(`${heroName(mate())} je zpátky!`, 2); beep(523, 784); }
        if (live.picked && !s.told) { s.told = true; if (how === 'throw') giveBoomerang(); else note(WORLD.items[sc.pickup].dash, 3); }
        paint();
      },
      // The partner: a jump, a stumble or a hop is shown as late as they surf behind, so it happens just as the same
      // thing reaches them here. A throw is shown at once, and its target is harmless from now on.
      fx(m) {
        const at = Number.isFinite(+m.at) ? +m.at : s.t, o = obs[m.i | 0];
        if (m.k === 'throw') { if (o) { o.ko = true; o.koAt = s.t; o.aimed = true; s.mate.throwAt = s.t; s.mate.throws = Math.max(0, s.mate.throws - 1); s.mateFly = { o, home: mate(), go: s.t + 0.09 }; } return; }
        if (m.k === 'nope') { s.mate.nope = s.t; s.mate.nopeK = m.how === 'look' ? 'look' : 'shrug'; return; }
        if (m.k === 'jump') s.mate.press = s.t;                                // the press, at once: a crouch (the jump comes as late as they surf behind)
        const due = at + (out(mate()) ? 0 : BEHIND / vAt(at));
        s.q.push({ k: m.k, i: m.i | 0, due }); s.q.sort((a, b) => a.due - b.due);
      },
      over(won) {
        s.over = true; s.lost = !won; paint();
        const two = mateHere();
        view.end(won, won ? 'Zvládnuto!' : SAY.oops || 'Au!', won ? (SAY.won ? SAY.won[two ? 0 : 1] : two ? 'Jste na místě.' : 'Jsi na místě.') : (two ? 'Zkuste to ještě jednou.' : 'Zkus to ještě jednou.'));
      },
      down() { jump(); },
      update(dt) {
        s.parts = s.parts.filter((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; return (p.age += dt) < p.life; });
        if (s.over) { s.end += dt; return; }
        s.t = clock(live);
        const t = s.t;
        // the boards: mine, and the partner's as their messages come due
        for (; s.q.length && s.q[0].due <= t; s.q.shift()) {
          const m = s.q[0], late = t - m.due, o = obs[m.i];
          if (m.k === 'jump' && late < 0.6) { s.mate.vy = JUMP - G * late; s.mate.y = Math.max(0.01, JUMP * late - G * late * late / 2); s.mate.up = m.due; burst(X - BEHIND - 8, GY + 2, SPRAY, 3); }
          if (m.k === 'trick') { s.mate.trick = m.due; burst(X - BEHIND - 10, GY - s.mate.y + 2, SPRAY, 2, 10); }
          if (m.k === 'hurt' && !(o && o.ko)) { s.mate.hurt = m.due; if (o && !o.hit && o.smashed === undefined) { o.hit = true; o.knock = m.due; } burst(X - BEHIND + 4, GY - s.mate.y - 20, ['#CC2233', '#FFF8E7'], 5); }   // knocked out: the room does not count it either
          if (m.k === 'hop') s.mate.hop = m.due;
        }
        for (const [b, x] of [[s, X], [s.mate, X - BEHIND]]) {
          if (b.vy === 0 && b.y <= 0) continue;
          b.y += b.vy * dt; b.vy -= G * dt;
          if (b.y <= 0) { b.y = 0; b.vy = 0; b.land = t; burst(x, GY + 2, SPRAY, 6); if (b === s && t - s.queued < 0.2) jump(); }
        }
        if (s.inv > 0) s.inv -= dt;
        if (s.fly) { s.fly = flyStep(s.fly, dt); if (!s.fly && !s.throws) keys.show('throw', false); }   // the last one is back: the button goes
        if (s.mateFly) s.mateFly = flyStep(s.mateFly, dt);
        if (pickAt !== null && !live.picked && !s.asked && !out(who) && Math.abs(D(pickAt) - D(t)) < 11 && s.y > 10) {   // jumped into the pick-up
          s.asked = true; s.told = true; beep(660, 880, 1100); burst(X, GY - 50, ['#FFD43A', '#FFF1A8'], 8, 50);
          Net.send({ type: 'ev', e: 'pick' });
          if (how === 'throw') giveBoomerang(true); else note(WORLD.items[sc.pickup].dash, 3);
        }
        if (heartHere() && Math.abs(D(heartAt) - D(t)) < 11 && s.y > 10) {           // jumped into the heart
          if (live.hp && live.hp[who] < (live.max || 3)) {
            s.healed = true; Net.send({ type: 'ev', e: 'heal' });
            burst(X, GY - 50, ['#CC2233', '#FFF1A8'], 8, 50);
            live.hp[who]++; paint(); beep(660, 990, 1320); note('Srdíčko navíc!'); plus('+1', X, GY - 62, '#FF6B7A');
          } else if (!s.full) { s.full = true; beep(660); note('Srdíčka máš všechna.'); }   // not needed: it floats on
        }
        for (const o of obs) {
          if (o.passed || o.hit) continue;
          const d = o.d - D(t);
          if (o.ko && o.smashed === undefined && !o.aimed && t - o.koAt > 0.6) smash(o);    // knocked out by the partner, whose boomerang was not seen here
          if (o.ko || o.smashed !== undefined || out(who)) { if (d < -10) passed(o); continue; }
          if (powered() && d > 0 && d < 16) { smash(o); s.whack = t; continue; }   // the drumstick: whack it before it reaches you
          if (d < -10) { passed(o); continue; }
          if (Math.abs(d) <= 8 && s.inv <= 0 && (o.high ? s.y > 12 : s.y < 9)) hurt(o);
          else if (o.high && !o.chirped && o.at - t < 1.25) { o.chirped = true; if (SKI) beep(330, 262); else beep(1568, 1318); }   // a parrot is coming: it squawks
        }
        if (!s.cheered && t > finale - 1.6) { s.cheered = true; cheer(SAY.last || 'Poslední vlny!'); }
        if (t >= T && Net.now() - s.sent > 1000) { s.sent = Net.now(); Net.send({ type: 'ev', e: 'finish' }); }
        s.cam += ((riding() ? BEHIND : 0) - s.cam) * Math.min(1, dt * 4);          // riding: the camera moves to the board I am on
        const next = obs.find((o) => !o.passed && !o.hit && !o.ko && o.smashed === undefined), soon = (o) => o && o.at - t > 0.15 && o.at - t < 0.6;
        const pick = (pickAt !== null && !live.picked && !s.asked && pickAt - t > 0.15 && pickAt - t < 0.6) || (wantHeart() && heartAt - t > 0.15 && heartAt - t < 0.6);
        keys.mark('jump', !out(who) && ((soon(next) && !next.high && !s.learnt.fin) || pick));   // Skok blinks when it is time
        keys.mark('throw', !!s.throws && !s.threw);
        const tip = tipText(); if (view.tip.textContent !== tip) view.tip.textContent = tip;
        paint();
      },
      draw() {
        const t = Math.max(0, s.t), sx = t - s.shake < 0.25 ? (Math.floor(t * 30) % 2 ? 2 : -2) : 0, cam = Math.round(s.cam) + sx;   // a hit shakes the picture
        const pic = SKI && K.picture(sc.bg), span = pic ? Math.max(0, pic.naturalWidth - W) : 0;   // the ski run: the far picture goes by slowly, once across: its left edge (the summit) at the start, its right edge (Ostrov) at the finish
        K.background(sc.bg, SKI ? clamp((D(s.t) - cam) / D(T), 0, 1) * span : D(s.t) - cam, place.look, sc.tile === 'repeat');   // already moving during 2, 1, Start!
        if (SKI) skiSlope(GY, D(s.t) - cam);
        const at = (o) => Math.round(xOf(o)) + cam, signs = [], bounce = Math.round(Math.abs(Math.sin(t * 7)) * 3);
        // a parrot about to arrive: its shadow on the water grows, and a sign under it says stay down
        for (const o of obs) {
          const u = o.at - t;
          if (!o.high || o.hit || o.ko || o.smashed !== undefined || u > 1.25 || u < -0.2) continue;
          const x = at(o), w = 8 + Math.round(clamp(1 - u / 1.25, 0, 1) * 12);
          rect(x - (w >> 1), gy(x) + 2, w, 3, 'rgba(18,48,92,.45)'); rect(x - (w >> 1) + 2, gy(x) + 1, w - 4, 5, 'rgba(18,48,92,.3)');
          if (u > 0.12 && !out(who)) signs.push([x, gy(x) - 42 + bounce, true]);   // riding along, there is nothing to do
        }
        goal(Math.round(xOf({ d: D(T) })) + cam, t);
        for (const o of obs) {
          const x = at(o);
          if (x < -16 || x > W + 16) continue;
          if (o.smashed !== undefined) {                                        // knocked out: a flash
            const u = t - o.smashed; if (u > 0.35 || !K.has('things', 'flash')) continue;
            K.figure('things', x, (o.high ? GY - 50 : GY - 2) - Math.round(u * 24), 'flash', 0, false, 0.6);
            continue;
          }
          const look = cfg.art && cfg.art[o.high ? 'high' : 'low'];
          let dx = 0, dy = 0;
          if (SKI) {                                                            // the ski run: things stand on the slope; a rock stays put when bumped
            const y = gy(x), u = o.knock === undefined ? -1 : t - o.knock;
            if (o.high) {
              if (u > 0.7) continue;
              if (u >= 0) { dy = -Math.round(u * 70); dx = Math.round(u * 40); }
              const k = clamp((W + 12 - x) / (W - X - 38), 0, 1);
              dy += Math.round(Math.sin(t * 8 + o.at) * 2) - Math.round((1 - k) * (1 - k) * 22) - (x < X - 14 ? Math.round((X - 14 - x) * 0.6) : 0);   // the parrot's swoop
              const art = cfg.art && cfg.art.high;
              if (art && K.has(art[0], art[1])) K.figure(art[0], x + dx, y - 54 + dy, art.length > 2 && Math.floor(t * 6) % 2 ? art[2] : art[1], t, false, 0.36);
              else skiThing('crow', x + dx, y - 60 + dy, t);
            } else {
              if (o.kind !== 'rock' && u > 0.7) continue;                       // a snowman or a spruce knocked over flies off
              if (u >= 0) { if (o.kind === 'rock') dx = u < 0.3 ? (Math.floor(u * 20) % 2 ? 1 : -1) : 0; else { dy = -Math.round(u * 70); dx = Math.round(u * 40); } }
              const art = cfg.art && cfg.art[o.kind];
              skiThing('shadow', x, y, t);
              if (art && K.has(art[0], art[1])) K.figure(art[0], x + dx, y + 1 + dy, art[1], t, false, 0.36);
              else skiThing(o.kind, x + dx, y + dy, t);
              if (!s.learnt.fin && !out(who) && o === obs.find((q) => !q.high && !q.passed && !q.hit && !q.ko)) signs.push([x, y - 30 - bounce, false]);
            }
            continue;
          }
          if (o.knock !== undefined) { const u = t - o.knock; if (u > 0.7) continue; dy = -Math.round(u * 70); dx = Math.round(u * 40); }   // bumped into: knocked away
          if (o.high) {
            const k = clamp((W + 12 - x) / (W - X - 38), 0, 1);
            dy += Math.round(Math.sin(t * 8 + o.at) * 2) - Math.round((1 - k) * (1 - k) * 22) - (x < X - 14 ? Math.round((X - 14 - x) * 0.6) : 0);   // swoops down to head height, and up again once past
            if (look && K.has(look[0], look[1])) K.figure(look[0], x + dx, GY - 54 + dy, look.length > 2 && Math.floor(t * 6) % 2 ? look[2] : look[1], t, false, 0.36);
            else { rect(x - 7, GY - 62 + dy, 14, 5, INK); rect(x - 6, GY - 61 + dy, 12, 3, '#D2A064'); }
          } else {
            const rise = clamp((W + 14 - x) / 34, 0, 1);                       // comes up out of the water as it arrives
            dy += Math.round((1 - rise) * (1 - rise) * 16);
            ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, GY + 3); ctx.clip();
            if (look && K.has(look[0], look[1])) K.figure(look[0], x + dx, GY + 1 + dy, look.length > 2 && Math.floor(t * 6) % 2 ? look[2] : look[1], t, false, 0.36);
            else { rect(x - 6, GY - 10 + dy, 12, 10, INK); rect(x - 5, GY - 9 + dy, 10, 9, '#8A8F9C'); }
            ctx.restore();
            if (!s.learnt.fin && !out(who) && o === obs.find((q) => !q.high && !q.passed && !q.hit && !q.ko)) signs.push([x, GY - 30 - bounce, false]);   // until a fin is jumped: an arrow up
          }
        }
        if (pickAt !== null && !s.asked && (!live.picked || s.t < s.mate.gotAt)) {   // grabbed by the partner: there until they are seen to
          const x = Math.round(xOf({ d: D(pickAt) })) + cam;
          if (x > -12 && x < W + 12) { item(sc.pickup, x, GY - 50 + Math.round(Math.sin(t * 5) * 2), t); if (!out(who) && !live.picked) signs.push([x, GY - 30 - bounce, false]); }
        }
        if (heartHere()) {
          const x = Math.round(xOf({ d: D(heartAt) })) + cam, y = gy(x) - 50 + Math.round(Math.sin(t * 5) * 2), sz = K.has('street', 'heart') && (K.sprites.street.sizes || {}).heart;
          if (x > -12 && x < W + 12) {
            if (sz) K.figure('street', x, y + 6, 'heart', 0, false, 12 / sz[1] * (1 + Math.sin(t * 6) * 0.08));   // beating
            else { rect(x - 5, y - 4, 4, 4, '#CC2233'); rect(x + 1, y - 4, 4, 4, '#CC2233'); rect(x - 4, y, 8, 3, '#CC2233'); }
            if (wantHeart()) signs.push([x, gy(x) - 30 - bounce, false]);
          }
        }
        // the surfers: the partner's board behind, mine in front; one out of hearts rides at the back of the other's
        const joy = (k) => (s.over && !s.lost ? Math.round(Math.abs(Math.sin(s.end * 6 + k)) * 4) : 0);   // won: hopping for joy
        const wave = (k) => (SKI ? 0 : Math.round(Math.sin(t * 3 + k)));        // the boards rock on the swell (skis do not)
        const height = (p, k) => Math.round(p.y) + (p.y > 0 ? 0 : wave(k)) + joy(k);
        function surfer(w, back) {
          const mine = w === who, k = mine ? 0 : 2, own = spot(w), p = placed(w), bx = Math.round(own.x) + cam, by = height(own, k);
          if (SKI) {                                                            // the ski run: skis along the slope (level in the air), snow kicked up behind
            const foot = gy(bx) - Math.max(0, by) - 1;
            if (by <= 0) for (let j = 0; j < 3; j++) if ((Math.floor(t * 12) + j) % 3) { const qx = bx - 16 - j * 4 - (back ? 6 : 0); rect(qx, gy(qx) - 2 - (j % 2), 2, 1, '#C9D8E8'); }
            skiGear(w, bx - 2 - (back ? 6 : 0), foot, by > 0, back ? 34 : 26);   // with a passenger: longer skis, like the longer board
            if (back) rider(back, true);
            rider(w, false);
            return;
          }
          if (by <= 0) for (let j = 0; j < 3; j++) if ((Math.floor(t * 12) + j) % 3) rect(bx - 16 - j * 4 - (back ? 6 : 0), GY + 3 + (j % 2), 3, 1, '#FFFFFF');   // the wake
          const sz = back ? 0.66 : 0.48, len = Math.round(62 * sz), bfx = bx - 2 - (back ? 6 : 0), bfy = GY - Math.max(0, by) + 4;
          if (K.has('aussie', 'surfboard') && (mine ? s : s.mate).vy > 0) {       // rising: the nose up a pixel
            ctx.save(); ctx.translate(bfx - (len >> 1), bfy); ctx.transform(1, -1 / len, 0, 1, 0, 0); K.figure('aussie', len >> 1, 0, 'surfboard', 0, true, sz); ctx.restore();
          } else if (K.has('aussie', 'surfboard')) K.figure('aussie', bfx, bfy, 'surfboard', 0, true, sz);
          else { rect(bx - 12, GY - by - 1, 24, 4, INK); rect(bx - 11, GY - by, 22, 2, '#F2C94C'); }
          if (back) rider(back, true);
          rider(w, false);
        }
        function rider(w, behind) {
          const mine = w === who, p = placed(w), x = Math.round(p.x) + cam, hurtAt = mine ? s.hurt : s.mate.hurt;
          if (behind) {                                                       // sitting at first, then surfing along; a tap is a hop
            const hop = t - (mine ? s.hop : s.mate.hop) < 0.35, y = height(p, mine ? 3 : 1) + (hop ? 4 : 0);
            act(w, x, gy(x) - y - 1, s.over ? (s.lost ? 'dizzy' : 'cheer') : hop ? 'cheer' : t - (mine ? s.outAt : s.mateOutAt) < 0.9 ? 'dizzy' : 'surf', false, mine ? 3 : 1);
            if (!s.over && !(s.swap && s.swap.w === w && s.t - s.swap.at < 0.45)) dots(x, gy(x) - y - 58, (live.ride && live.ride[w]) || 0);
            return;
          }
          const safe = mine ? s.inv > 0 : t - hurtAt < 1.1 || t - (s.mate.back || -9) < 1.5;            // can't be hurt for a moment (after a stumble, or back on the board): blinks
          const y = height(p, mine ? 0 : 2), blink = !s.over && safe && Math.floor(t * 14) % 2;
          const pose = s.over ? (s.lost ? 'dizzy' : 'cheer') : t - hurtAt < 0.45 ? 'dizzy' : mine && powered() && t - s.whack < 0.25 ? 'drum' : p.y > 0 ? 'jump' : 'surf';
          if (!blink) act(w, x, gy(x) - y - 1, pose, p.y > 0, mine ? 0 : 2, !!SKI);
        }
        // One surfer acting it out, feet at (x, foot). `pose` is what the board says; while it is free (surf, or jump in
        // the air) the latest press still going takes over: the boomerang just got or caught (held up in the fist), a throw
        // (wound up behind the head, then let go, with a lean), a trick in the air (arms up), a Hoď refused (a wiggle after
        // the one still flying, or a shrug); stunned, only a press after the knock does. A take-off, a landing and the
        // partner's press squash the surf for a moment; at the top of each swell the knees give a little (the feet stay on
        // the board). A boomerang still to throw rides on the back.
        function act(w, x, foot, pose, air, wk, poles) {
          const b = w === who ? s : s.mate, now = s.t, on = (at, d) => now - at >= 0 && now - at < d;
          let k = t, dx = 0, dy = 0, sx = 1, sy = 1, hd = null, a = null;
          if (pose === 'surf' || pose === 'jump' || (pose === 'dizzy' && !s.over)) {
            const since = pose === 'dizzy' ? b.hurt : -9;
            for (const c of [['throw', b.throwAt, 0.29], ['catch', b.caught, 0.25], ['got', b.gotAt, 0.4], ['trick', air ? b.trick : -9, 0.25], [b.nopeK, b.nope, b.nopeK === 'look' ? 0.2 : K.has(w, 'shrug') ? 0.3 : 0.15]]) if (on(c[1], c[2]) && c[1] > since && (!a || c[1] >= a[1])) a = c;
            if (a && a[0] === 'shrug' && air && b.up >= a[1]) a = null;           // a Skok after the shrug: the jump shows
            const u = a ? now - a[1] : 0;
            if (!a) {
              if (pose === 'dizzy') { /* stunned, as it is */ }
              else if (air ? on(b.up, 0.06) : on(b.land, 0.08) || on(b.press, 0.06)) { pose = 'surf'; sx = 1.08; sy = 0.85; }
              else if (!air && wave(wk) === 1) sy = 0.97;
            } else if (a[0] === 'throw') {
              const gone = u >= 0.09;
              pose = K.pose(w, 'throw', gone && w === 'kel' ? 'shoot' : 'cheer'); k = K.frame(gone ? 1 : 0); dx = gone ? 1 : -1;
              if (!gone) { hd = K.hand(w, 'throw', 0); hd.y -= 3; }
            } else if (a[0] === 'got' || a[0] === 'catch') { pose = 'cheer'; hd = held(w); }
            else if (a[0] === 'trick') pose = 'cheer';
            else if (a[0] === 'look') dx = Math.floor(u / 0.05) % 2 ? -1 : 1;
            else pose = K.pose(w, 'shrug', 'dizzy');
          }
          const fx = x + dx, fy = foot + dy, bk = BACK[w] && BACK[w][pose], up = hd && a[0] !== 'throw';   // held up: behind the fist that grips it
          if (bk && b.throws > 0 && now >= b.gotAt && !hd && !(w === who ? s.fly : s.mateFly)) boom(fx + Math.round(bk[0] * sx), fy + Math.round(bk[1] * sy), 0.22, 'boomerang', 0.35);
          if (up) boom(fx + Math.round(hd.x), fy + Math.round(hd.y), 0.3, 'boomerang');
          if (poles && (pose === 'surf' || pose === 'jump')) skiPoles(w, fx, fy, pose, sx, sy);   // the ski run: poles behind the skier
          if (sx === 1 && sy === 1) K.hero(w, fx, fy, pose, k);
          else { ctx.save(); ctx.translate(fx, fy); ctx.scale(sx, sy); K.hero(w, 0, 0, pose, k); ctx.restore(); }
          if (hd && !up) boom(fx + Math.round(hd.x), fy + Math.round(hd.y), 0.3, 'boomerang');
          if (up) sparkle(fx + Math.round(hd.x), fy + Math.round(hd.y), a[0] === 'got' ? 6 : 3, now - a[1]);
        }
        if (mateHere() && !seenRiding(mate())) surfer(mate(), rides(who) ? who : null);
        if (!rides(who)) surfer(who, mateHere() && seenRiding(mate()) ? mate() : null);
        for (const [x, y, down] of signs) arrow(x, y, down);                    // the signs go over everything
        for (const p of s.parts) rect(Math.round(p.x) + cam, Math.round(p.y), p.c === '#FFFFFF' || p.c === '#BFE8FF' ? 1 : 2, p.c === '#FFFFFF' || p.c === '#BFE8FF' ? 1 : 2, p.c);
        const stumble = t - s.hurt < 0.45;
        if (stumble && !out(who)) { const u = (t - s.hurt) / 0.45, hy = Math.round(gy(X + cam) - s.y - 62 - u * 14); rect(X + cam - 4, hy, 3, 3, '#CC2233'); rect(X + cam + 1, hy, 3, 3, '#CC2233'); rect(X + cam - 3, hy + 2, 6, 3, '#CC2233'); rect(X + cam - 1, hy + 5, 2, 2, '#CC2233'); }   // a heart flies off
        const left = (live.power - Net.now()) / 1000;
        if (powered() && t - s.whack >= 0.25 && (left > 1.5 || Math.floor(t * 8) % 2)) item(sc.pickup, X + cam + 8, GY - s.y - 60);   // held up; blinks when nearly spent
        for (const f of [s.fly, s.mateFly]) {                                    // the boomerang spinning through the air (once let go)
          if (f && f.x !== undefined) boom(Math.round(f.x) + cam, Math.round(f.y), 0.3, Math.floor(t * 12) % 2 ? 'boomerang2' : 'boomerang');
        }
      },
    };
    // The finish: a buoy with a chequered flag, waving.
    function goal(x, tt) {
      if (x < -24 || x > W + 24) return;
      if (SKI) {                                                                // the finish: two poles and a chequered banner between them
        rect(x, gy(x) - 40, 2, 40, INK); rect(x + 26, gy(x + 26) - 40, 2, 40, INK);
        for (let c = 0; c < 12; c++) { const wv = Math.round(Math.sin(tt * 6 - c * 0.7)), yc = gy(x + 2 + c * 2) - 40; for (let r = 0; r < 3; r++) rect(x + 2 + c * 2, yc + r * 2 + wv, 2, 2, (r + c) % 2 ? INK : '#FFF8E7'); }
        return;
      }
      rect(x - 5, GY - 3, 11, 6, '#CC2233'); rect(x - 4, GY - 4, 9, 1, '#CC2233'); rect(x - 5, GY - 1, 11, 2, '#FFF8E7');
      rect(x, GY - 42, 1, 38, INK);
      for (let c = 0; c < 6; c++) { const wv = Math.round(Math.sin(tt * 6 - c * 0.9)); for (let r = 0; r < 4; r++) rect(x + 1 + c * 2, GY - 42 + r * 2 + wv, 2, 2, (r + c) % 2 ? INK : '#FFF8E7'); }
    }
  }

  // The slalom (world.js run.mode 'slalom'): the run seen from above, down the portrait screen. The world goes up the
  // screen as they ride down it; ◀ ▶ (held) steer through the gates, Skok jumps what lies across (a fallen trunk, a
  // breaking wave), ▼ (held) ducks under a row of birds; single things are steered round, and a low one may be jumped.
  // The speed down the slope is the room's clock (D), so both phones agree where everything is; the speed across is
  // each one's own. Each phone judges only its own rider, as a row crosses the riders' line (Y0), and tells the room,
  // again every 1.5 s until the room lists it (the room counts each once). Kellyn (six) gets a gentler hand: slower to
  // swing, a gate 8 px wider, a smaller hit box, a pull into the gate, the old tracks to follow, the key to press in
  // green (a hand over it the first time) and signs on the picture. With two, the partner rides on the same clock a
  // little way up the screen (BEHIND), drawn from where their phone says they were that moment ago.
  // The course is Room.course.slalom (room.js), the same on both phones and in the room.
  function Slalom(sc, place, sn) {
    const cfg = sc.run, C = cfg.slalom, SAY = C.say || {}, SEA = cfg.skin !== 'ski', who = me(), T = cfg.seconds, from = sn.from || 0;
    const Y0 = 104, BEHIND = 36, G = 560, JUMP = 200, MID = 96, [E0, E1] = C.edge;
    // Kellyn and Kendrick (§4): top speed across, how fast it builds and dies away, the extra room in a gate, the hit box
    const KEL = who === 'kel', VMAX = KEL ? 90 : 105, ACC = KEL ? 410 : 875, DEC = KEL ? 450 : 700, EXTRA = KEL ? 4 : 0, HERO = KEL ? 4 : 6;
    const V = cfg.speed, vAt = (t) => V[0] + (V[1] - V[0]) * clamp(t / T, 0, 1);
    // how far down they have come at course time t; after the finish they brake to a stop over a second
    const D = (t) => { if (t <= 0) return V[0] * t; if (t <= T) return V[0] * t + (V[1] - V[0]) * t * t / (2 * T); const u = Math.min(1, t - T); return D(T) + V[1] * u - V[1] * u * u / 2; };
    const A = (V[1] - V[0]) / T, Dinv = (d) => (d <= 0 ? d / V[0] : d <= D(T) ? (A ? (-V[0] + Math.sqrt(V[0] * V[0] + 2 * A * d)) / A : d / V[0]) : T + (d - D(T)) / V[1]);
    let live = sn;
    const tNow = () => clock(live) + (live.from || 0);                         // course time: a retry from halfway starts at T/2
    const two = () => !!live.two && mateHere();
    // the rows (gold gates are Kendrick's, on his phone only); `i` is the room's number for each
    const rows = Room.course.slalom(sn.seed, sc).rows.filter((o) => o.k !== 'gold' || who === 'ken'), byI = {};
    for (const o of rows) { o.d = D(o.k === 'half' && o.show !== undefined ? o.show : o.at); byI[o.i] = o; }   // the halfway flags: where the room says to draw them
    const gates = rows.filter((o) => o.k === 'gate' || o.k === 'pair'), N = gates.filter((g) => g.at >= from).length, golds = rows.filter((o) => o.k === 'gold').length;
    const finale = gates.find((g) => g.fin), heartRow = rows.find((o) => o.k === 'heart'), pickRow = rows.find((o) => o.k === 'pick'), halfRow = rows.find((o) => o.k === 'half');
    const halfShow = !halfRow ? T / 2 : halfRow.show !== undefined ? halfRow.show : halfRow.at;
    // The old tracks (Kellyn's guide): through the middle of every gate; at a pair through one's own door with two (her
    // pink left, his blue right), alone through the door nearer the gate before.
    const START = { kel: 72, ken: 120 };
    const path = [{ at: 0, x: live.two ? START[who] : MID }];
    for (const g of gates) {
      const prev = path[path.length - 1].x;
      g.door = g.k !== 'pair' ? g.x : live.two ? g.xs[who === 'kel' ? 0 : 1] : (Math.abs(g.xs[0] - prev) <= Math.abs(g.xs[1] - prev) ? g.xs[0] : g.xs[1]);
      path.push({ at: g.at, x: g.door });
    }
    path.push({ at: T + 3, x: path[path.length - 1].x });
    const pathX = (at) => { let k = 1; while (k < path.length - 1 && path[k].at < at) k++; const a = path[k - 1], b = path[k]; return at <= a.at ? a.x : a.x + (b.x - a.x) * clamp((at - a.at) / (b.at - a.at), 0, 1); };
    const thingX = (o, t) => (o.move ? o.x + o.move.a * Math.sin(2 * Math.PI * (t - o.at) / o.move.p) : o.x);   // a fin slides to and fro
    // Where they start: side by side by their door colours, alone in the middle. A page loaded afresh mid-run (or a
    // run from halfway) starts on the old tracks, and what has gone by is not judged; a reload is safe for 1.5 s.
    const t0 = tNow(), back = clock(sn) > 0, x0 = back ? pathX(t0) : from > 0 ? pathX(from) : live.two ? START[who] : MID;
    const s = { t: t0, tPrev: t0, x: x0, xPrev: x0, vx: 0, y: 0, yPrev: 0, vy: 0, held: { left: false, right: false, down: false }, order: [], dir: 0, duckAt: -9, duckOff: -9,
      inv: back ? 1.5 : 0, flip: false, heading: 0, gok: new Set(), gmiss: new Set(), streak: 0, missRow: 0, gold: 0, tricks: 0, trickJump: false, trail: [], owe: new Map(), oweAt: 0, finAt: 0,
      posOut: new Map(), posAt: 0, q: [], cam: 0, learnt: {}, pointed: {}, told: {}, fly: null, mateFly: null, parts: [], over: false, lost: false, end: 0, hurt: -9, shake: -9, up: -9, land: -9,
      trick: -9, queued: -9, hop: -9, edgeAt: -9, throwAt: -9, caught: -9, gotAt: -9, threw: false, note: null, hud: '', throws: 0, balls: 0, flash: -9, tapped: false, healed: false, full: false,
      asked: false, outAt: -9, mateOutAt: -9, halfAt: -9, pairs: (sn.pairs || []).length, cheered: false, spolu: -9, next: null, marks: {}, points: {}, signs: [], shown: false, sprayAt: 0, hops: [],
      mate: { samples: [], n: 0, x: back ? pathX(t0 - BEHIND / vAt(t0)) : live.two ? START[mate()] : MID, j: 0, y: 0, vy: 0, up: -9, land: -9, c: 0, h: 0, p: 'surf', flip: false, heard: -9, alpha: 1, trail: [],
        hurt: -9, trick: -9, hop: -9, throwAt: -9, back: -9, throws: 0, gotAt: -9, tau: null, wait: [], spark: -9 } };
    for (const o of rows) if (o.at < (back ? t0 + 0.3 : from)) o.done = true;
    const SPRAY = SEA ? ['#FFFFFF', '#BFE8FF', '#FFFFFF'] : ['#FFFFFF', '#E3ECF6', '#FFFFFF'], FEATHERS = SEA ? ['#1FA463', '#CC2233', '#3E7BD6', '#FFD43A'] : ['#2B2F38', '#4A4F5C', '#2B2F38'];
    const DING = [523, 587, 659, 698, 784, 880, 988, 1047];
    // ---- the bar and the buttons (the walk's pad) ----
    // The partner's face by their hearts is 14 px tall whoever it is, and sticks out into the bar's padding (game.css
    // .bar.hud .mate .face), so the bar stays y 0-20 and the partner, drawn BEHIND up the screen, stays clear under it.
    const mf = mateHere() && K.sprites[mate()] && K.sprites[mate()].faces, mateFace = mf ? face(mate(), 0, 14 / (mf.h * (mf.scale || 1))) : '';
    const view = stage(`<span class="lives"></span><span class="count flag"><b>0</b>${who === 'ken' ? '<i class="gold"></i><span>0</span>' : ''}</span><span class="meter"><i></i></span>${mateHere() ? `<span class="mate" style="display:flex;align-items:center;gap:.25em">${mateFace}<span class="lives" style="font-size:.7em"></span></span>` : ''}`, SAY.start || '');
    const mateLives = view.hud.querySelector('.mate .lives');
    const pressDir = (d) => { s.order = s.order.filter((q) => q !== d).concat(d); s.dir = s.order[s.order.length - 1] || 0; };   // both held: the last one pressed wins
    const liftDir = (d) => { s.order = s.order.filter((q) => q !== d); s.dir = s.order[s.order.length - 1] || 0; };
    const duckOn = (on) => { if (on && !s.held.down) s.duckAt = s.t; if (!on && s.held.down) s.duckOff = s.t; s.held.down = !!on; if (on) s.pointed.duck = true; };
    const keys = pad([
      { id: 'left', side: 'left', press: () => { s.held.left = true; s.pointed.steer = true; pressDir(-1); }, release: () => { s.held.left = false; liftDir(-1); } },
      { id: 'duck', side: 'left', press: () => duckOn(true), release: () => duckOn(false) },          // ▼: a crouch, as long as it is held
      { id: 'right', side: 'left', press: () => { s.held.right = true; s.pointed.steer = true; pressDir(1); }, release: () => { s.held.right = false; liftDir(1); } },
      { id: 'throw', label: 'Hoď', hidden: true, count: 0, press: () => throwIt() },
      { id: 'jump', label: 'Skok', big: true, press: () => jump() },
    ], 'walk', true);                                                                            // a thumb slid from ◀ to ▶ turns
    const keyEl = {}; for (const id of ['left', 'duck', 'right', 'throw', 'jump']) keyEl[id] = K.ui.querySelector(`.pad .key[data-k="${id}"]`);
    // ---- who is where ----
    const out = (w) => !!(live.out && live.out[w]);
    const rides = (w) => two() && out(w) && !out(w === who ? mate() : who);        // out of hearts, on the back of the partner's skis (board)
    const riding = () => rides(who), carrying = () => rides(mate());
    const seenRiding = (w) => rides(w) && (w === who || s.t >= s.mateOutAt);      // the partner hops over once their stumble has been shown here
    const ducked = () => s.held.down || s.t - s.duckOff < 0.2;                     // ducking still counts a moment after letting go
    const listed = (k, w = who) => (live[k] && live[k][w]) || [];
    const flags = () => { const ok = new Set([...listed('gok'), ...s.gok]); for (const i of listed('gmiss')) ok.delete(i); return ok.size; };   // the room's, and mine it has not heard yet
    const throwsLeft = () => (SEA ? s.throws : riding() ? s.balls : 0);
    const heartHere = () => !!heartRow && !s.healed && !(live.healed && live.healed[who]) && !out(who);
    const wantHeart = () => heartHere() && live.hp && live.hp[who] < (live.max || 3);
    const help = (k) => KEL || !s.learnt[k];                                         // Kellyn always; Kendrick until he has it
    function paint() {
      const hp = (w) => (out(w) || !live.hp ? 0 : live.hp[w]), f = flags(), key = `${hp(who)}/${mateHere() ? hp(mate()) : ''}/${f}/${s.gold}`;
      if (key !== s.hud) {
        s.hud = key; hearts(view.hud.firstElementChild, hp(who), live.max || 3);
        if (mateLives) hearts(mateLives, hp(mate()), live.max || 3);
        const c = view.hud.children[1]; c.firstElementChild.textContent = f; if (who === 'ken') c.lastElementChild.textContent = s.gold;
      }
      view.hud.querySelector('.meter i').style.width = clamp(D(s.t) / D(T), 0, 1) * 100 + '%';
    }
    const note = (text, secs) => { if (text) s.note = { text, at: s.t, secs: secs || 1.6 }; };
    function nope(text, id) {                                                      // not possible now: a shake of the button, and why
      beep(180); note(text);
      const b = keyEl[id];
      if (b && b.animate) b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-.3em)' }, { transform: 'translateX(.3em)' }, { transform: 'translateX(0)' }], { duration: 240, easing: 'steps(4)' });
    }
    // A few bits of snow, spray or feathers, at x across and distance d down the slope, h up: flung off, falling back.
    function burst(x, d, h, cols, n, up) {
      for (let k = 0; k < n; k++) s.parts.push({ x, d, h, vx: (Math.random() - 0.5) * 70, vd: (Math.random() - 0.5) * 30, vh: (up || 40) + Math.random() * 50, c: cols[k % cols.length], age: 0, life: 0.4 + Math.random() * 0.25 });
    }
    // ---- doing things ----
    function jump() {
      if (s.over) return;
      s.pointed.jump = true;
      if (riding()) { s.hop = s.t; beep(660); Net.send({ type: 'fx', k: 'hop', at: s.t }); return; }    // riding along: a hop, just for fun
      if (out(who)) return;
      if (s.y > 0 || s.vy !== 0) {                                                 // still in the air: a trick, and it jumps again if it lands soon
        s.queued = s.t; s.trick = s.t; if (!s.trickJump) { s.trickJump = true; s.tricks++; }
        beep(880); burst(s.x, D(s.t), s.y * 0.7 + 8, SPRAY, 2, 10);
        Net.send({ type: 'fx', k: 'trick', at: s.t });
        return;
      }
      s.vy = JUMP; s.up = s.t; s.trickJump = false; beep(520); burst(s.x, D(s.t), 0, SPRAY, 4, 30);
      Net.send({ type: 'fx', k: 'jump', at: s.t });
    }
    // Something to knock out: a snowball from the one riding along (at the first snowman within 30 px of the carrier's
    // line, or the first row of crows), the boomerang at sea (the first fin within 24 px, or the first row of parrots).
    // Only one at least half a second away, so the news reaches the partner's phone before it reaches them there.
    function targetFor(lo, hi) {
      const lineX = riding() ? s.mate.x : s.x, reach = SEA ? 24 : 30, kind = SEA ? 'fin' : 'snowman';
      return rows.find((o) => o.at - s.t >= lo && o.at - s.t <= hi && !o.ko && !o.hit && !o.done && ((o.k === 'thing' && o.kind === kind && Math.abs(thingX(o, o.at) - lineX) <= reach) || o.k === 'duck'));
    }
    function throwIt() {
      if (s.over) return;
      s.pointed.throw = true;
      if (s.fly) { if (SEA) nope('Bumerang ještě letí.', 'throw'); return; }
      if (!throwsLeft()) return nope(SEA ? 'Bumerangy došly.' : 'Koule došly.', 'throw');
      const o = targetFor(0.5, 99);
      if (!o) return nope('Už není co srazit.', 'throw');
      if (SEA) s.throws--; else s.balls--;
      keys.count('throw', throwsLeft()); s.threw = true;
      o.ko = true; o.aimed = true; o.koAt = s.t;
      s.throwAt = s.t; s.fly = { o, mine: true, boom: SEA, go: s.t + 0.09 };   // wound up behind the head: it leaves the hand 90 ms on
      beep(660, 880);
      const m = { type: 'ev', e: 'ko', i: o.i }; Net.send(m); s.owe.set('k' + o.i, m);
      Net.send({ type: 'fx', k: SEA ? 'throw' : 'ball', at: s.t, i: o.i });
    }
    function giveThrows(mine) {                                                     // the boomerang: one grabs it, both get it
      s.throws = 3; s.gotAt = mine ? s.t : Math.max(s.t, (pickRow ? pickRow.at : s.t) + BEHIND / vAt(s.t));
      keys.count('throw', s.throws);
      if (mateHere()) { s.mate.throws = 3; s.mate.gotAt = s.gotAt; }
    }
    function smash(o, x) {                                                          // knocked out: snow (or spray) flies, the birds scatter
      o.smashed = s.t; beep(300, 700); if (o.k === 'duck') o.hitX = x === undefined ? birdX(o, s.x) : x;
      burst(o.k === 'duck' ? s.x : thingX(o, s.t), o.d, o.k === 'duck' ? 30 : 8, o.k === 'duck' ? FEATHERS : SPRAY, 9, 60);
    }
    function hurt(o) {
      o.hit = true; o.knock = s.t; s.hurt = s.t; s.inv = 1.1; s.shake = s.t; s.streak = 0; s.vx = 0;
      beep(200, 150); try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) { /* no vibration */ }
      if (live.hp) live.hp[who] = Math.max(0, live.hp[who] - 1);                   // shown at once; the room counts it too
      paint(); const h = view.hud.firstElementChild; if (h.animate) h.animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'steps(3)' });
      burst(s.x, D(s.t), 22, ['#CC2233', '#FFF8E7'], 5, 40);
      if (o.k === 'duck') burst(s.x, o.d, 30, FEATHERS, 8, 50);
      else if (o.k === 'thing' && (o.kind === 'snowman' || o.kind === 'spruce')) burst(o.x, o.d, 14, ['#FFFFFF', '#E3ECF6'], 8, 50);
      else if (o.k === 'jump') { s.vy = Math.max(s.vy, 110); burst(s.x, o.d, 4, SPRAY, 6, 40); }   // the trunk (the wave) throws the rider forward
      const m = { type: 'ev', e: 'hurt', i: o.i }; Net.send(m); s.owe.set('h' + o.i, m);
      Net.send({ type: 'fx', k: 'hurt', at: s.t, i: o.i });
    }
    function gateResult(o, ok, door) {
      o.res = ok ? 'ok' : 'miss'; o.resAt = s.t; o.took = door;
      if (ok) {
        s.gok.add(o.i); s.streak++; s.missRow = 0; beep(DING[Math.min(s.streak, DING.length) - 1]);   // the ding scale, one note higher every gate in a row
        if (s.gok.size >= 2) s.learnt.steer = true;
        const praise = { 5: 'Super!', 10: 'Paráda!', 15: 'Skvělá jízda!', 20: SAY.best || 'Paráda!' }[s.streak]; if (praise) cheer(praise);
      } else {
        s.gmiss.add(o.i); s.streak = 0; s.missRow++; beep(220);                       // a "tuk", grey flags; nothing written
        if (KEL && s.missRow === 2) note(SAY.path, 2.5);
      }
      const m = { type: 'ev', e: 'gate', i: o.i, ok }; Net.send(m); s.owe.set('g' + o.i, m);
      paint();
    }
    // Every row crossing the riders' line between the last frame and this one is judged once, where I was (x and how
    // high, in between the two frames) the moment it crossed: the same at any frame rate.
    function judge(t0, t1) {
      for (const o of rows) {
        if (o.at > t1) break;
        if (o.done) continue;
        o.done = true;
        if (o.k === 'half') continue;                                                // the flags are passed in update (they may be drawn a little later)
        if (out(who) || s.over) continue;                                             // riding along: nothing to do
        const f = t1 > t0 ? clamp((o.at - t0) / (t1 - t0), 0, 1) : 1, x = s.xPrev + (s.x - s.xPrev) * f, y = s.yPrev + (s.y - s.yPrev) * f;
        if (o.k === 'gate' || o.k === 'pair') {
          // a pair's two doors meet at the heart on its post: anywhere between them is through the nearer one
          const door = o.k !== 'pair' ? (Math.abs(x - o.x) <= o.w / 2 + EXTRA ? o.x : undefined)
            : x >= o.xs[0] && x <= o.xs[1] ? (x - o.xs[0] <= o.xs[1] - x ? o.xs[0] : o.xs[1]) : o.xs.find((gx) => Math.abs(x - gx) <= o.w / 2 + EXTRA);
          gateResult(o, door !== undefined, door);
          if (o.k === 'pair') s.told.pair = true;
        } else if (o.k === 'gold') {
          s.told.gold = true;
          if (Math.abs(x - o.x) <= 14) { s.gold++; o.res = 'ok'; o.resAt = s.t; beep(1319, 1568); paint(); }
        } else if (o.k === 'thing') {
          const dx = Math.abs(x - thingX(o, o.at));
          if (o.ko) continue;
          // learnt only by really getting past it, never while safe after a knock (a blink would teach nothing)
          if (s.inv > 0) continue;
          if (dx < o.hw + HERO && (o.tall || y <= 8)) hurt(o);
          else if (o.tall) { if (dx < o.hw + HERO + 14) s.learnt.tall = true; }
          else if (dx < o.hw + HERO + 4) { s.learnt.low = true; if (y > 8) beep(1175); }   // jumped it, or slipped by it
        } else if (o.k === 'jump') {
          if (s.inv > 0) continue;
          if (y <= 8) hurt(o); else { s.learnt.jump = true; beep(1175); }
        } else if (o.k === 'duck') {
          if (o.ko || s.inv > 0) continue;
          if (!ducked() || y > 20) hurt(o); else { s.learnt.duck = true; beep(1175); }
        } else if (o.k === 'heart' && Math.abs(x - o.x) <= 12 && heartHere()) {        // each may catch the heart once, for one back
          if (live.hp && live.hp[who] < (live.max || 3)) {
            s.healed = true; const m = { type: 'ev', e: 'heal' }; Net.send(m); s.owe.set('heal', m);
            burst(o.x, o.d, 14, ['#CC2233', '#FFF1A8'], 8, 50);
            live.hp[who]++; paint(); beep(660, 990, 1320); note('Srdíčko navíc!'); plus('+1', s.x, Y0 + s.cam - 58, '#FF6B7A');
          } else if (!s.full) { s.full = true; beep(660); note('Srdíčka máš všechna.'); }
        } else if (o.k === 'pick' && Math.abs(x - o.x) <= 12 && !live.picked && !s.asked) {   // the boomerang: ridden (or jumped) into
          s.asked = true; s.told.pick = true; beep(660, 880, 1100); burst(o.x, o.d, 14, ['#FFD43A', '#FFF1A8'], 8, 50);
          const m = { type: 'ev', e: 'pick' }; Net.send(m); s.owe.set('pick', m);
          giveThrows(true);
        }
      }
    }
    // Reports the room has not listed yet go again every 1.5 s; at the finish, every second until the run is over,
    // with all the gates this phone saw (in case a word was lost on the way). The keys: 'heal', 'pick', and 'g', 'h',
    // 'k' with the row's number (the whole words first: 'heal' starts with an h).
    function oweStep() {
      const now = Net.now();
      if (now - s.oweAt > 1500) {
        s.oweAt = now;
        for (const [k, m] of s.owe) {
          const i = m.i, kind = k[0], has = (list) => listed(list).includes(i);
          // a gate the room turned down because I was out by then (judged here before the news came) is not mine:
          // `finish` must not bring it back
          if (kind === 'g' && out(who) && !has('gok') && !has('gmiss')) { s.gok.delete(i); s.gmiss.delete(i); }
          // a snowball is thrown on one ride: back on my own skis, one the room has not taken never will be (and must
          // not count against the next ride)
          const done = k === 'heal' ? !!(live.healed && live.healed[who]) || out(who)
            : k === 'pick' ? !!live.picked
              : kind === 'g' ? has('gok') || has('gmiss') || out(who)
                : kind === 'h' ? has('hit') || (live.ko || []).includes(i) || out(who)
                  : kind === 'k' ? (live.ko || []).includes(i) || (!SEA && !out(who)) : true;
          if (done) s.owe.delete(k); else Net.send(m);
        }
      }
      if (s.t >= T && live.phase === 'play' && now - s.finAt > 1000) { s.finAt = now; Net.send({ type: 'ev', e: 'finish', g: [...s.gok], m: [...s.gmiss] }); }
    }
    // Where I am, for the other phone, a few times a second; at most 3 on the way at once (the walk's rule).
    function sendPos() {
      if (!mateHere() || Net.now() - s.posAt < 140) return;
      for (const [k, at] of s.posOut) if (Date.now() - at > 4000) s.posOut.delete(k);
      if (s.posOut.size >= 3) return;
      s.posAt = Net.now();
      const k = {}, way = Net.send({ type: 'fx', k: 'pos', at: Math.round(s.t * 100) / 100, x: Math.round(s.x), j: Math.round(s.y), c: ducked() && s.y <= 0 ? 1 : 0, h: Math.round((riding() ? s.dir * 0.3 : s.heading) * 10), p: s.y > 0 ? 'jump' : 'surf' });   // riding along: which way the arrows turn me
      if (way && typeof way.then === 'function') { s.posOut.set(k, Date.now()); way.then(() => s.posOut.delete(k)); }
    }
    // The partner, drawn BEHIND px up the screen, as they were BEHIND / speed seconds ago (0.6 s at the start, 0.39 s at
    // the end): between the two samples around that moment; before the first or past the newest, holding it and easing
    // on. Never a jump: at most 4 px a frame. Heard from nobody for 1.5 s: faded, easing onto the old tracks. Their jump
    // is replayed as late (its word, or their positions in the air if the word was lost), and as the partner drawn here
    // goes through a gate the room lists as theirs (asked again for 1.2 s, for a slow line), a little sparkle in their
    // colour and a soft click.
    function mateStep(dt) {
      const M = s.mate, tau = s.t - BEHIND / vAt(s.t), S = M.samples;
      let tx = M.x, c = 0, h = 0, fresh = false, air = null;
      const k = S.findIndex((q) => q.at >= tau);
      if (S.length && k > 0) {
        const a = S[k - 1], b = S[k], f = clamp((tau - a.at) / Math.max(0.01, b.at - a.at), 0, 1);
        tx = a.x + (b.x - a.x) * f; c = f < 0.5 ? a.c : b.c; h = a.h + (b.h - a.h) * f; fresh = true;
        if (Math.min(a.j, b.j) > 6) air = { j: a.j + (b.j - a.j) * f, v: (b.j - a.j) / Math.max(0.05, b.at - a.at) };
      } else if (S.length) { const q = k === 0 ? S[0] : S[S.length - 1]; tx = q.x; c = q.c; h = q.h; }
      const quiet = s.t - M.heard > 1.5 && s.t > from;
      if (quiet) { if (M.heard > -9) tx = pathX(tau); c = 0; h = 0; }
      M.alpha = quiet ? 0.5 : 1;
      const step = Math.min(4, (fresh && !quiet ? 140 : 105) * dt);
      M.x += clamp(tx - M.x, -step, step); M.c = c; M.h = h;
      if (M.h < -0.15) M.flip = true; else if (M.h > 0.15) M.flip = false;
      if (M.y > 0 || M.vy !== 0) {                                                  // in the air
        M.y += M.vy * dt; M.vy -= G * dt;
        if (M.y <= 0) { M.y = 0; M.vy = 0; M.land = s.t; if (!seenRiding(mate())) burst(M.x, D(tau), 0, SPRAY, 4, 30); }
      } else if (air && s.t - M.up > 0.8 && !seenRiding(mate())) { M.up = s.t; M.y = air.j; M.vy = air.v; }
      M.j = M.y;
      if (M.j <= 0 && !seenRiding(mate())) M.trail.push({ d: D(tau), x: M.x, t: s.t }); else M.trail.push({ d: D(tau), x: M.x, t: s.t, gap: true });
      while (M.trail.length > 2 && D(s.t) - M.trail[0].d > Y0 + 40) M.trail.shift();
      if (M.tau !== null && !seenRiding(mate()) && two()) for (const g of gates) { if (g.at > tau) break; if (g.at > M.tau) M.wait.push({ g, until: s.t + 1.2 }); }
      M.tau = tau;
      M.wait = M.wait.filter((q) => {
        if (listed('gok', mate()).includes(q.g.i)) {
          M.spark = s.t; drum('stick', 0, 0.35);                                  // a soft click: the dings are for one's own gates
          if (q.g.k === 'pair') { q.g.mtook = Math.abs(q.g.xs[0] - M.x) < Math.abs(q.g.xs[1] - M.x) ? q.g.xs[0] : q.g.xs[1]; q.g.mAt = s.t; }
          return false;
        }
        return s.t < q.until && !listed('gmiss', mate()).includes(q.g.i);
      });
    }
    // A thrown snowball or boomerang: from the hand to its target, which it knocks out; a boomerang flies back.
    function hand(w) { const mine = w === who, x = mine ? (riding() ? s.mate.x : s.x) : s.mate.x, foot = (mine ? (riding() ? Y0 - BEHIND - 10 : Y0) : (seenRiding(w) ? Y0 - 10 : Y0 - BEHIND)) + s.cam; return { x: x + 6, y: foot - 30 }; }
    function flyStep(f, dt) {
      if (s.t < f.go) return f;
      const home = hand(f.mine ? who : mate());
      if (f.x === undefined) { f.x = home.x; f.y = home.y; }
      const o = f.o, birds = o.k === 'duck', lineX = f.mine ? (riding() ? s.mate.x : s.x) : s.mate.x;
      const tx = birds ? birdX(o, lineX) : thingX(o, s.t), ty = Y0 + s.cam + o.d - D(s.t) - (birds ? 30 : 8), v = (f.boom ? 190 : 260) * dt;
      const go = (gx, gy) => { const dx = gx - f.x, dy = gy - f.y, dist = Math.hypot(dx, dy); if (dist <= v + 2) return true; f.x += dx / dist * v; f.y += dy / dist * v; return false; };
      if (!f.back) { if (o.smashed !== undefined || go(tx, ty)) { if (o.smashed === undefined) smash(o, tx); if (!f.boom) return null; f.back = true; } }
      else if (go(home.x, home.y)) { beep(990); if (f.mine) s.caught = s.t; return null; }
      return f;
    }
    const birdX = (o, x) => { const n = o.n || 4; let best = MID; for (let k = 0; k < n; k++) { const bx = MID + (k - (n - 1) / 2) * 36; if (Math.abs(bx - x) < Math.abs(best - x)) best = bx; } return best; };
    // ---- steering (§4) ----
    function steer(dt) {
      const t = s.t, stunned = t - s.hurt < 0.3;
      const want = stunned ? 0 : s.dir * VMAX * (ducked() && s.y <= 0 ? 0.6 : 1);
      if (stunned) s.vx = 0;
      else if (want) s.vx += clamp(want - s.vx, -ACC * dt, ACC * dt);
      else s.vx += clamp(-s.vx, -DEC * dt, DEC * dt);
      // Kellyn: in the last 0.8 s before her gate, with no arrow held, a gentle pull into it, unless something to
      // keep clear of lies just ahead on her line
      let pull = 0;
      const g = s.next;
      if (KEL && !stunned && !s.held.left && !s.held.right && g && g.at - t <= 0.8 && Math.abs(s.x - g.door) <= 34) {
        const near = rows.some((o) => o.k === 'thing' && !o.ko && !o.done && o.at - t > 0 && o.at - t < 0.6 && Math.abs(thingX(o, o.at) - s.x) < o.hw + 4 + 6 && (o.tall || s.y <= 8));
        if (!near) pull = clamp((g.door - s.x) * 4, -40, 40);
      }
      s.x += (s.vx + pull) * dt;
      const lo = E0 + 8, hi = E1 - 8;
      if (s.x < lo || s.x > hi) {                                                  // the edge: soft, a "tuk", no heart lost
        const side = s.x < lo ? 1 : -1; s.x = side > 0 ? lo : hi; s.vx = 0;
        if (t - s.edgeAt > 0.4) { s.edgeAt = t; s.x += side * 3; beep(200); }
      }
      s.heading = clamp(s.vx / VMAX, -1, 1);
      if (s.heading < -0.15) s.flip = true; else if (s.heading > 0.15) s.flip = false;
    }
    // ---- teaching (§7): the key to press in green, a hand over it the first time, signs on the picture, sounds ----
    function teach() {
      const t = s.t, me8 = !out(who) && !s.over && t > from - 2.2, marks = { left: false, right: false, duck: false, jump: false, throw: false }, signs = [];
      const g = s.next;
      if (me8 && g && g.at - t <= 0.9 && Math.abs(s.x - g.door) > 12 && help('steer')) {
        const dir = g.door < s.x ? 'left' : 'right'; marks[dir] = true;
        signs.push({ x: s.x + (dir === 'left' ? -24 : 24), d: D(t), up: 30, dir });
      }
      for (const o of rows) {
        const u = o.at - t;
        if (u > 1.8) break;
        if (o.done || u < -0.15 || !me8) continue;
        if (o.k === 'duck' && !o.ko && help('duck')) { if (u <= 1.2) marks.duck = true; if (u > 0.1) signs.push({ x: s.x, d: o.d, up: 8, dir: 'down' }); }
        if (o.k === 'jump' && help('jump')) { if (u >= 0.15 && u <= 0.6) marks.jump = true; if (u > 0.1) signs.push({ x: s.x, d: o.d, up: 20, dir: 'up' }); }
        if (o.k === 'thing' && !o.tall && !o.ko && u > 0 && help('low') && Math.abs(thingX(o, o.at) - s.x) < o.hw + HERO + 6 && !signs.some((q) => q.low)) {
          if (u >= 0.15 && u <= 0.6) marks.jump = true; if (u > 0.1) signs.push({ x: thingX(o, t), d: o.d, up: o.kind === 'snowman' ? 34 : 22, dir: 'up', low: true });
        }
        if (o.k === 'pick' && !live.picked && !s.asked && u > 0.1) { if (Math.abs(o.x - s.x) <= 12 && u >= 0.15 && u <= 0.6) marks.jump = true; signs.push({ x: o.x, d: o.d, up: 30, dir: 'up' }); }
      }
      if (throwsLeft() && !s.fly && targetFor(0.8, 2.0) && help('throw')) marks.throw = true;
      if (t - s.flash < 0.6) marks.jump = true;                                  // a tap on the picture: this is where the jump is
      for (const id in marks) if (!!s.marks[id] !== marks[id]) { s.marks[id] = marks[id]; keys.mark(id, marks[id]); }
      const action = { left: 'steer', right: 'steer', duck: 'duck', jump: 'jump', throw: 'throw' };
      for (const id in marks) {
        const p = marks[id] && !s.pointed[action[id]] && t - s.flash >= 0.6;
        if (!!s.points[id] !== p) { s.points[id] = p; if (keyEl[id]) keyEl[id].classList.toggle('point', p); }
      }
      s.signs = signs;
      // sounds a moment ahead: crows (parrots) calling, two low drum taps before a trunk (a wave)
      for (const o of rows) {
        if (o.at - t > 1.3) break;
        if (o.done || out(who)) continue;
        if (o.k === 'duck' && !o.chirped && !o.ko && o.at - t <= 1.2) { o.chirped = true; if (SEA) beep(1568, 1318); else beep(330, 262); }
        if (o.k === 'jump' && !o.drummed && o.at - t <= 1.0) { o.drummed = true; beep(150); setTimeout(() => { if (!s.over) beep(150); }, 150); }
      }
    }
    // What the tip line says now: an answer to a press first, then what is coming. Each hint goes once it is learnt.
    function tipText() {
      const t = s.t, soon = (o, a, b) => !!o && o.at - t >= a && o.at - t <= b;
      if (s.note && t - s.note.at < s.note.secs) return s.note.text;
      if (s.over) return '';
      if (riding()) return throwsLeft() ? SAY.ride || '' : '';
      if (out(who)) return '';
      if (t < from) return SAY.start || '';
      if (pickRow && !live.picked && !s.asked && soon(pickRow, 0, 2.2)) return SAY.pick || '';
      if (SEA && s.throws && !s.threw && live.picked && sc.pickup && WORLD.items[sc.pickup].dash && t - s.gotAt < 3) return WORLD.items[sc.pickup].dash;
      if (wantHeart() && soon(heartRow, 0, 2.2)) return SAY.heart || '';
      const duck = rows.find((o) => o.k === 'duck' && !o.done && !o.ko);
      if (!s.learnt.duck && soon(duck, 0, 1.2)) return SAY.duck || '';
      const jmp = rows.find((o) => o.k === 'jump' && !o.done);
      if (!s.learnt.jump && soon(jmp, 0, 2)) return SAY.jump || '';
      const low = rows.find((o) => o.k === 'thing' && !o.tall && !o.done && !o.ko && o.at - t > 0 && o.at - t < 2 && Math.abs(thingX(o, o.at) - s.x) < o.hw + HERO + 6);
      if (!s.learnt.low && low) return (SAY.low && SAY.low[low.kind]) || '';
      if (t - s.halfAt < 1.6) return SAY.half || '';                               // halfway: after what to jump or duck under, before the rest
      const tall = rows.find((o) => o.k === 'thing' && o.tall && !o.done && o.at - t > 0 && o.at - t < 2 && Math.abs(o.x - s.x) < 34);
      if (!s.learnt.tall && tall) return SAY.tall || '';
      const gold = rows.find((o) => o.k === 'gold' && !o.done);
      if (!s.told.gold && soon(gold, 0, 2.4)) return SAY.gold || '';
      const pair = gates.find((o) => o.k === 'pair' && !o.done);
      if (two() && !s.told.pair && soon(pair, 0, 2.4)) return SAY.pair || '';
      if (!flags() && s.next) return SAY.gate || '';
      return '';
    }
    // ---- the picture ----
    // The story picture (the side view: the summit on the ski run, the beach at sea) with the two of them on it: as the
    // run opens (standing, as the story left them), and at the end (Ostrov's roofs, the right edge of S23; cheering).
    function side(end) {
      const pic = K.picture(sc.bg), span = end && pic && !SEA ? Math.max(0, pic.naturalWidth - W) : 0, gy = (sc.ground || GROUND) - 10;
      K.background(sc.bg, span, place.look, sc.tile === 'repeat');
      if (!SEA) skiSlope(gy, 0);
      const kid = (w, x, k) => {
        const y = SEA ? gy : slopeY(gy, x), joy = end ? Math.round(Math.abs(Math.sin(s.end * 6 + k)) * 4) : 0;
        if (SEA && K.has('aussie', 'surfboard')) K.figure('aussie', x - 2, gy + 4, 'surfboard', 0, true, 0.48);
        if (!SEA) skiGear(w, x - 2, y, false, 26);
        K.hero(w, x, y - joy, end ? 'cheer' : 'stand', end ? K.frame(0) : K.loop(s.t + k, 1.5));
      };
      if (mateHere()) kid(mate(), 98, 2);
      kid(who, 56, 0);
    }
    // One rider acting it out, feet at (x, foot): skiing (surfing) towards us, mirrored heading left; in the air; a
    // trick (arms up); stunned; a throw; crouched under birds (the walk's squash); cheering at the bottom. `behind`:
    // sitting on the back of the partner's skis.
    function act(w, x, foot, behind) {
      const mine = w === who, b = mine ? s : s.mate, t = s.t, flip = mine ? s.flip : s.mate.flip, air = mine ? s.y > 0 : s.mate.j > 0;
      let pose = 'surf', k = t, sx = 1, sy = 1, dy = 0;
      const won = s.over && !s.lost, stop = !s.over && t > T + 0.9;
      if (s.over && s.lost) pose = 'dizzy';
      else if (won || stop) { pose = 'cheer'; k = K.frame(0); dy = -Math.round(Math.abs(Math.sin((won ? s.end : t) * 6 + (mine ? 0 : 2))) * 4); }
      else if (behind) {                                                            // riding along: ◀ ▶ turn them, ▼ crouches them (the walk's squash)
        pose = t - b.hop < 0.35 ? 'cheer' : t - (mine ? s.outAt : s.mateOutAt) < 0.9 ? 'dizzy' : mine && t - s.throwAt < 0.3 ? K.pose(w, 'throw', 'cheer') : 'surf';
        if (pose === 'surf' && (mine ? ducked() : s.mate.c)) { sx = 1.05; sy = 0.62; }
      }
      else if (t - b.hurt < 0.45) pose = 'dizzy';
      else if (t - b.throwAt < 0.29) { pose = K.pose(w, 'throw', 'cheer'); k = K.frame(t - b.throwAt >= 0.09 ? 1 : 0); }
      else if (air) pose = t - b.trick < 0.25 ? 'cheer' : 'jump';
      else if (mine ? ducked() : s.mate.c) { sx = 1.05; sy = mine && t - s.duckAt < 0.06 ? 0.8 : 0.62; }
      else if (mine && (t - s.land < 0.08 || t - s.up < 0.06)) { sx = 1.08; sy = 0.85; }
      if (!behind && !s.over && (mine ? s.inv > 0 : t - b.hurt < 1.1 || t - b.back < 1.5) && Math.floor(t * 14) % 2) return;   // safe for a moment: it blinks
      if (SEA && !behind && b.throws > 0 && t >= b.gotAt && !(mine ? s.fly : s.mateFly) && pose !== 'cheer') boom(x + (flip ? 9 : -9), foot - 16 + dy, 0.22, 'boomerang', 0.35);   // the boomerang still to throw, on the back
      if (sx === 1 && sy === 1) K.hero(w, x, foot + dy, pose, k, flip);
      else { ctx.save(); ctx.translate(x, foot + dy); ctx.scale(sx, sy); K.hero(w, 0, 0, pose, k, flip); ctx.restore(); }
    }
    // A change of skis (board) is a hop across: from where they were drawn (`from`, screen px; null: taken when the hop
    // starts, at `at`) to where they are drawn now, in an arc, 0.45 s. Meanwhile they are drawn only in the air.
    function hopOver(w, from, at) { s.hops = s.hops.filter((q) => q.w !== w); s.hops.push({ w, from, at: at === undefined ? s.t : at }); }
    const hopping = (w) => s.hops.find((q) => q.w === w && s.t >= q.at && s.t - q.at < 0.45);
    function spotOf(w) {                                                            // where a rider's feet are drawn, before any hop
      const M = s.mate, cam = s.cam, liftMe = Math.round(s.y * 0.7), liftM = Math.round(M.j * 0.7);
      if (w === who) return riding() ? { x: M.x, foot: Y0 - BEHIND + cam - 10 - liftM } : { x: s.x, foot: Y0 + cam - liftMe };
      return seenRiding(w) ? { x: s.x, foot: Y0 + cam - 10 - liftMe } : { x: M.x, foot: Y0 - BEHIND + cam - liftM };
    }
    function hopDraw(q) {
      const to = spotOf(q.w), u = clamp((s.t - q.at) / 0.45, 0, 1), e = 1 - (1 - u) * (1 - u);
      if (!q.from) q.from = q.w === who ? { x: s.x, foot: Y0 + s.cam } : { x: s.mate.x, foot: Y0 - BEHIND + s.cam };
      const x = Math.round(q.from.x + (to.x - q.from.x) * e), foot = Math.round(q.from.foot + (to.foot - q.from.foot) * e - Math.sin(u * Math.PI) * 16);
      rect(x - 6, Math.round(q.from.foot + (to.foot - q.from.foot) * e) - 1, 12, 2, SEA ? TOP.seaShade : TOP.shade);
      K.hero(q.w, x, foot, 'jump', 0, q.w === who ? s.flip : s.mate.flip);
    }
    // A rider on the slope: the shadow on the snow (water), the skis (board) under the feet, lifted in a jump, and
    // whoever rides along on the back (on longer skis, sitting 10 px up the slope).
    function rider(w, cam) {
      const mine = w === who, M = s.mate, x = Math.round(mine ? s.x : M.x), foot = (mine ? Y0 : Y0 - BEHIND) + cam;
      const lift = Math.round((mine ? s.y : M.j) * 0.7), heading = mine ? s.heading : M.h;
      const passenger = mine ? (mateHere() && seenRiding(mate()) ? mate() : null) : riding() ? who : null, len = passenger ? 34 : 26;
      const alpha = mine ? 1 : M.alpha;
      rect(x - 7, foot - 1, 14, 3, SEA ? TOP.seaShade : TOP.shade);
      if (alpha < 1) ctx.globalAlpha = alpha;
      if (SEA) boardTop(x, foot - lift, heading, len); else skisTop(w, x, foot - lift, heading, len);
      const lean = !passenger ? 0 : passenger === who ? s.dir * 5 : Math.abs(M.h) > 0.15 ? Math.sign(M.h) * 5 : 0;   // the one riding along leans out the way their arrow points
      if (passenger && !hopping(passenger)) act(passenger, x + lean, foot - lift - 10, true);
      if (passenger && !s.over) s.dots = { x, y: foot - lift + 12, n: (live.ride && live.ride[passenger]) || 0 };   // drawn over everything (field)
      act(w, x, foot - lift, false);
      ctx.globalAlpha = 1;
    }
    function drawRow(o, y) {
      const t = s.t;
      if (o.k === 'gate' || o.k === 'pair' || o.k === 'gold') return gateTop(o, y, t, SEA);
      if (o.k === 'half') return halfTop(y, t, E0, E1, SEA);
      if (o.k === 'jump') return rowTop(o.kind, y, t, E0, E1);
      const knock = o.smashed !== undefined ? t - o.smashed : o.knock !== undefined ? t - o.knock : o.mknock !== undefined && t >= o.mknock ? t - o.mknock : undefined;
      if (o.k === 'thing') {
        const art = C.art && C.art[knock !== undefined && o.kind === 'snowman' ? 'broken' : o.kind], x = thingX(o, t);
        if (o.kind !== 'fin' && art && K.has(art[0], art[1])) { rect(o.x - 8, y - 1, 16, 3, TOP.shade); K.figure(art[0], o.x, y + 1, art[1], t, false, 0.36); }
        else slalomThing(o.kind, x, y, t, knock, o.move && Math.cos(2 * Math.PI * (t - o.at) / o.move.p) < 0 ? -1 : 1);   // a fin turns the way it swims
        if (o.smashed !== undefined && t - o.smashed < 0.3 && K.has('things', 'flash')) K.figure('things', Math.round(x), y - 6 - Math.round((t - o.smashed) * 24), 'flash', 0, false, 0.5);   // hit by a snowball or the boomerang
        return;
      }
      if (o.k === 'duck') {                                                         // a row of birds at head height, their shadow darkening as they come
        const n = o.n || 4, near = clamp(1 - (o.at - t) / 1.5, 0, 1), gone = knock !== undefined ? Math.min(1, knock / 0.7) : 0;
        if (o.smashed !== undefined && t - o.smashed < 0.3 && K.has('things', 'flash')) K.figure('things', o.hitX || MID, y - 30 - Math.round((t - o.smashed) * 24), 'flash', 0, false, 0.5);
        if (gone >= 1) return;
        rect(E0 + 6, y - 2, E1 - E0 - 12, 4, `rgba(60,80,120,${(0.08 + near * 0.3) * (1 - gone)})`);
        for (let k = 0; k < n; k++) {
          const off = k - (n - 1) / 2, bx = MID + off * 36 + Math.round(gone * off * 70), by = y - 30 + Math.round(Math.sin(t * 8 + k) * 2) - Math.round(gone * 50);
          const art = C.art && C.art[o.kind];
          if (art && K.has(art[0], art[1])) K.figure(art[0], bx, by + 8, art.length > 2 && Math.floor(t * 6 + k) % 2 ? art[2] : art[1], t, off > 0, 0.36);
          else skiThing('crow', bx, by, t + k * 0.13);
        }
        return;
      }
      if (o.k === 'heart') {
        if (!heartHere() && (s.healed || (live.healed && live.healed[who]))) return;
        const hy = y - 10 + Math.round(Math.sin(t * 5) * 2), sz = K.has('street', 'heart') && (K.sprites.street.sizes || {}).heart;
        rect(o.x - 4, y - 1, 8, 2, SEA ? TOP.seaShade : TOP.shade);
        if (SEA && K.has('beach', 'buoy')) K.figure('beach', o.x, y + 2, 'buoy', 0, false, 0.3);
        if (sz) K.figure('street', o.x, hy + 6, 'heart', 0, false, 12 / sz[1] * (1 + Math.sin(t * 6) * 0.08));
        else { rect(o.x - 5, hy - 4, 4, 4, '#CC2233'); rect(o.x + 1, hy - 4, 4, 4, '#CC2233'); rect(o.x - 4, hy, 8, 3, '#CC2233'); }
        return;
      }
      if (o.k === 'pick') {
        if (s.asked || (live.picked && t >= s.gotAt)) return;
        rect(o.x - 5, y - 1, 10, 2, SEA ? TOP.seaShade : TOP.shade);
        item(sc.pickup, o.x, y - 12 + Math.round(Math.sin(t * 5) * 2), t);
      }
    }
    // The whole slope as it is now: snow (sea), the old tracks, everyone's tracks, then everything upright from the back
    // (top) to the front, the riders among it; the signs over everything.
    function field() {
      const t = s.t, off = D(t), cam = Math.round(s.cam), sy = (d) => Math.round(Y0 + cam + d - off);
      const shake = t - s.shake < 0.25 ? (Math.floor(t * 30) % 2 ? 2 : -2) : 0;
      ctx.save(); if (shake) ctx.translate(shake, 0);
      if (SEA) { seaTop(off - cam, Y0, E0, E1, t); beachTop(sy(D(T) + 60), t); } else pisteTop(off - cam, Y0, E0, E1);   // at sea the beach comes up at the end
      if (!SEA) {                                                                   // the chairlift's shadow crossing, for looks
        const y = sy(D(0.7 * T));
        if (y > -60 && y < H + 30) { for (let x = -4; x < W + 4; x += 2) rect(x, y + Math.round(x * 0.25), 2, 1, TOP.shade); for (const cx of [62, 138]) rect(cx - 4, y + Math.round(cx * 0.25) + 7, 8, 3, TOP.shade); }
      }
      // the old tracks to follow: Kellyn for the first 40 % of the run, then only while she is off them; Kendrick
      // through the four gates to learn on; with two, both to their own door at the first pair gate
      const offTrack = Math.abs(s.x - pathX(t)) > 24, firstPair = gates.find((g) => g.k === 'pair'), toPair = two() && firstPair && !firstPair.done && firstPair.at - t < 2.5;
      const showGuide = !out(who) && !s.over && (KEL ? t < 0.4 * T || offTrack : t < (gates[3] ? gates[3].at + 0.3 : 0) || toPair);
      const shore = SEA ? sy(D(T) + 60) - 8 : H;
      if (showGuide) for (let y = 22; y < Math.min(H, shore); y++) {
        if ((y >> 1) % 2) continue;
        const x = Math.round(pathX(Dinv(y - Y0 - cam + off)));
        if (SEA) rect(x, y, 1, 1, 'rgba(255,255,255,.75)'); else { rect(x - 2, y, 1, 1, TOP.track); rect(x + 2, y, 1, 1, TOP.track); }
      }
      // tracks in the snow (a wake at sea): mine, and the partner's in their colour
      // (at sea a wake: a V widening behind the board and fading out over about a second)
      const tracks = (pts, col, alpha) => {
        if (alpha < 1) ctx.globalAlpha = alpha;
        for (let k = 1; k < pts.length; k++) {
          const p = pts[k - 1], q = pts[k]; if (p.gap || q.gap) continue;
          const ya = sy(p.d), yb = sy(q.d); if (ya < 20 && yb < 20) continue;
          const age = q.t === undefined ? 0 : t - q.t, fade = SEA ? 1 - age / 1.1 : 1; if (fade <= 0) continue;
          const n = Math.max(1, Math.abs(yb - ya)), wide = SEA ? 2 + Math.round(age * 22) : 3;
          if (SEA) ctx.globalAlpha = alpha * fade;
          for (let j = 0; j < n; j++) { const f = j / n, x = Math.round(p.x + (q.x - p.x) * f), y = Math.round(ya + (yb - ya) * f); rect(x - wide, y, 1, 1, col); rect(x + wide, y, 1, 1, col); }
        }
        ctx.globalAlpha = 1;
      };
      tracks(s.trail, SEA ? 'rgba(255,255,255,.8)' : TOP.track, 1);
      if (mateHere()) tracks(s.mate.trail, SEA ? 'rgba(255,255,255,.8)' : SKIS[mate()][0], 0.6);
      // upright, back to front (by where its feet are); the riders among it
      const list = [];
      for (const o of rows) { const y = sy(o.d); if (y > -50 && y < H + 50) list.push({ y, f: () => drawRow(o, y) }); }
      const hy = sy(D(-2.6) - 24); if (!SEA && !from && hy > -10 && hy < H + 40) list.push({ y: hy, f: () => hutTop(E1 - 18, hy) });   // where they set off from
      const fy = sy(D(T)); if (fy > -10 && fy < H + 40) list.push({ y: fy, f: () => finishTop(fy, t, E0, E1, SEA) });
      if ((!riding() || !mateHere()) && !hopping(who)) list.push({ y: Y0 + cam, me: 1, f: () => rider(who, cam) });
      if (mateHere() && !seenRiding(mate()) && !hopping(mate())) list.push({ y: Y0 - BEHIND + cam, me: 1, f: () => rider(mate(), cam) });
      for (const w of [who, mate()]) { const q = hopping(w); if (q) list.push({ y: spotOf(w).foot + 1, me: 1, f: () => hopDraw(q) }); }
      list.sort((a, b) => a.y - b.y || (a.me || 0) - (b.me || 0));
      s.dots = null;
      for (const q of list) q.f();
      if (s.dots) dots(s.dots.x, s.dots.y, s.dots.n);                               // how soon the one riding along is back: under the skis, where no tip or key ever is
      const bounce = Math.round(Math.abs(Math.sin(t * 7)) * 3);
      for (const g of s.signs) arrow(Math.round(g.x), sy(g.d) - g.up + (g.dir === 'down' ? bounce : g.dir === 'up' ? -bounce : 0), g.dir);   // the signs go over everything
      for (const p of s.parts) { const small = p.c === '#FFFFFF' || p.c === '#BFE8FF' || p.c === '#E3ECF6'; rect(Math.round(p.x), sy(p.d) - Math.round(p.h), small ? 1 : 2, small ? 1 : 2, p.c); }
      for (const f of [s.fly, s.mateFly]) {                                         // a snowball (the boomerang) on its way
        if (!f || f.x === undefined) continue;
        if (f.boom) boom(Math.round(f.x), Math.round(f.y), 0.3, Math.floor(t * 12) % 2 ? 'boomerang2' : 'boomerang');
        else { rect(Math.round(f.x) - 2, Math.round(f.y) - 2, 4, 4, INK); rect(Math.round(f.x) - 1, Math.round(f.y) - 1, 2, 2, '#FFFFFF'); }
      }
      if (t - s.hurt < 0.45 && !out(who)) {                                         // a heart flies off
        const u = (t - s.hurt) / 0.45, hx = Math.round(s.x), hy2 = Math.round(Y0 + cam - s.y * 0.7 - 58 - u * 14);
        rect(hx - 4, hy2, 3, 3, '#CC2233'); rect(hx + 1, hy2, 3, 3, '#CC2233'); rect(hx - 3, hy2 + 2, 6, 3, '#CC2233'); rect(hx - 1, hy2 + 5, 2, 2, '#CC2233');
      }
      if (t - s.mate.spark < 0.6 && mateHere() && !seenRiding(mate())) {           // the partner through a gate: a sparkle round them, in their colour
        const u = t - s.mate.spark, cx = Math.round(s.mate.x), cy = Y0 - BEHIND + cam - 30, col = SKIS[mate()][0];
        for (let j = 0; j < 6; j++) { const an = j * 1.047 + u * 6, r = 9 + u * 10; if ((Math.floor(u * 16) + j) % 3) rect(cx + Math.round(Math.cos(an) * r), cy + Math.round(Math.sin(an) * r * 0.7), 2, 2, j % 2 ? '#FFFFFF' : col); }
      }
      if (t - s.spolu < 0.8 && mateHere()) {                                        // "Spolu!": a heart flies between the two of them
        const u = (t - s.spolu) / 0.8, ax = s.x, ay = Y0 + cam - 40, bx = s.mate.x, by = Y0 - BEHIND + cam - 40, hx = Math.round(ax + (bx - ax) * u), hy2 = Math.round(ay + (by - ay) * u - Math.sin(u * Math.PI) * 20);
        rect(hx - 3, hy2, 3, 2, '#F0448F'); rect(hx + 1, hy2, 3, 2, '#F0448F'); rect(hx - 3, hy2 + 2, 7, 2, '#F0448F'); rect(hx - 1, hy2 + 4, 3, 1, '#F0448F');
      }
      ctx.restore();
    }
    return {
      s, kind: 'slalom', throwIt,
      control: { hold(dir) { s.held.left = dir < 0; s.held.right = dir > 0; s.order = dir ? [Math.sign(dir)] : []; s.dir = dir ? Math.sign(dir) : 0; if (dir) s.pointed.steer = true; }, duck: duckOn, jump, throwIt },
      // for bots and tests
      peek: () => ({ t: s.t, T, from, x: s.x, vx: s.vx, y: s.y, duck: ducked(), inv: s.inv, out: out(who), riding: riding(), carrying: carrying(), hp: live.hp, flags: flags(), gold: s.gold, tricks: s.tricks,
        throws: throwsLeft(), over: s.over, phase: live.phase, win: (o) => o.w / 2 + EXTRA, extra: EXTRA, hero: HERO, vmax: VMAX,
        path: path.filter((p) => p.at > s.t).slice(0, 4).map((p) => ({ at: p.at, x: p.x })),
        rows: rows.filter((o) => !o.done && o.at > s.t - 0.2).slice(0, 8).map((o) => ({ i: o.i, k: o.k, kind: o.kind, x: o.k === 'thing' ? thingX(o, o.at) : o.x, xs: o.xs, door: o.door, w: o.w, at: o.at, hw: o.hw, tall: o.tall, gone: !!(o.ko || o.hit) })),
        mate: { x: s.mate.x, y: s.mate.j, alpha: s.mate.alpha, samples: s.mate.samples.length, spark: s.mate.spark, riding: seenRiding(mate()) }, ride: live.ride, pairs: (live.pairs || []).length, hopping: s.hops.filter((q) => s.t >= q.at && s.t - q.at < 0.45).map((q) => q.w), gok: [...s.gok], gmiss: [...s.gmiss], marks: { ...s.marks }, points: Object.keys(s.points).filter((k) => s.points[k]), tip: view.tip.textContent }),
      sync(n) {
        const was = { me: out(who), mate: mateHere() && out(mate()), hp: live.hp ? { ...live.hp } : {} };
        live = n;
        for (const i of live.ko || []) { const o = byI[i]; if (o && !o.ko) { o.ko = true; o.koAt = s.t; } }   // knocked out by the partner
        if (!was.me && out(who)) {                                                   // out of hearts: a hop onto the back of the partner's skis (board)
          if (riding()) hopOver(who, { x: s.x, foot: Y0 + s.cam - Math.round(s.y * 0.7) });
          s.outAt = s.t; s.balls = SEA ? 0 : C.balls || 0; s.vx = 0; s.y = 0; s.vy = 0;
          note(riding() ? 'Došla srdíčka. Svezeš se!' : 'Došla srdíčka.', 3);
        }
        if (was.me && !out(who)) {                                                   // back on my own skis: a hop across, on the old tracks under me, safe a moment
          hopOver(who, { x: s.mate.x, foot: Y0 - BEHIND + s.cam - 10 - Math.round(s.mate.j * 0.7) });
          s.inv = 1.5; s.y = 0; s.vy = 0; s.vx = 0; s.balls = 0; s.x = s.xPrev = clamp(s.mate.x, E0 + 8, E1 - 8);
          for (const o of rows) if (!o.done && o.at < s.t + 0.3) o.done = true;
          note(SAY.back, 2); beep(523, 784, 1047);
        }
        if (mateHere() && !was.mate && out(mate())) {
          const o = live.outAt && byI[live.outAt[mate()]];                         // what knocked them out has yet to reach them here
          s.mateOutAt = Math.max(s.t, o ? o.at + BEHIND / vAt(o.at) : s.t);
          if (!out(who)) { note(`${heroName(mate())} se veze s tebou!`, 3); hopOver(mate(), null, s.mateOutAt); }
        }
        if (mateHere() && was.mate && !out(mate())) {
          if (s.t >= s.mateOutAt) hopOver(mate(), { x: s.x, foot: Y0 + s.cam - 10 - Math.round(s.y * 0.7) });
          s.hops = s.hops.filter((q) => q.w !== mate() || s.t >= q.at);
          s.mate.back = s.t; s.mate.y = 0; s.mate.vy = 0; note(`${heroName(mate())} je zpátky!`, 2); beep(523, 784);
        }
        const pairs = (live.pairs || []).length;
        if (pairs > s.pairs) {                                                      // both through a pair gate: a heart each
          s.pairs = pairs; s.spolu = s.t; beep(784, 1047);
          const up = (w) => live.hp && was.hp[w] !== undefined && live.hp[w] > was.hp[w];
          if (up(who)) plus('+1', s.x, Y0 + s.cam - 58, '#FF6B7A');
          if (mateHere() && up(mate())) plus('+1', s.mate.x, Y0 - BEHIND + s.cam - 58, '#FF6B7A');
          note(up(who) || up(mate()) ? 'Spolu! Srdíčko navíc.' : 'Spolu!', 2);
        }
        if (SEA && live.picked && !s.told.pick) { s.told.pick = true; giveThrows(false); }
        paint();
      },
      // The partner's words: where they are (kept, newest 16), and a trick, a stumble or a hop, shown as late as they
      // ride behind; a throw at once, and its target is harmless from now on.
      fx(m) {
        const M = s.mate;
        if (m.k === 'pos') {
          if (!Number.isFinite(+m.at) || !Number.isFinite(+m.x)) return;
          if (m.n) { if (m.n <= M.n) return; M.n = m.n; }
          M.samples.push({ at: +m.at, x: clamp(+m.x, E0, E1), j: Math.max(0, +m.j || 0), c: m.c ? 1 : 0, h: clamp(+m.h || 0, -10, 10) / 10 });
          M.samples.sort((a, b) => a.at - b.at); if (M.samples.length > 16) M.samples.shift();
          M.heard = s.t; return;
        }
        const at = Number.isFinite(+m.at) ? +m.at : s.t, o = byI[m.i | 0];
        if (m.k === 'throw' || m.k === 'ball') { if (o && !o.ko) { o.ko = true; o.koAt = s.t; o.aimed = true; M.throwAt = s.t; if (m.k === 'throw') M.throws = Math.max(0, M.throws - 1); s.mateFly = { o, mine: false, boom: m.k === 'throw', go: s.t + 0.09 }; } return; }
        if (m.k === 'nope' || (m.k === 'jump' && out(mate()))) return;
        s.q.push({ k: m.k, i: m.i | 0, due: at + (out(mate()) ? 0 : BEHIND / vAt(at)) }); s.q.sort((a, b) => a.due - b.due);
      },
      over(won) {
        s.over = true; s.lost = !won; paint();
        const duo = mateHere(), half = !won && live.half;
        const text = won ? (SAY.won ? SAY.won[duo ? 0 : 1] : duo ? 'Jste dole.' : 'Jsi dole.') : (duo ? 'Zkuste to ještě jednou.' : 'Zkus to ještě jednou.') + (half ? (duo ? ' Pojedete od půlky.' : ' Pojedeš od půlky.') : '');
        view.end(won, won ? 'Zvládnuto!' : SAY.oops || 'Au!', text);
        if (won) {                                                                  // the gates, and on Kendrick's phone his gold ones and his tricks
          const card = [...K.ui.querySelectorAll('.card')].pop(), p = card && card.querySelector('p:not(.stars)');
          if (p) p.insertAdjacentHTML('afterend', `<p style="font-size:.85em">${esc(`Branky: ${flags()} z ${N}` + (who === 'ken' ? ` · Zlaté: ${s.gold} ze ${golds} · Triky: ${s.tricks}` : ''))}</p>`);
        }
      },
      // A tap on the picture does nothing (a stray thumb must not jump into a row of crows); the first time, Skok lights up.
      down() { if (!s.tapped && !s.over && s.t > from - 2) { s.tapped = true; s.flash = s.t; } },
      update(dt) {
        s.parts = s.parts.filter((p) => { p.x += p.vx * dt; p.d += p.vd * dt; p.h = Math.max(0, p.h + p.vh * dt); p.vh -= 300 * dt; return (p.age += dt) < p.life; });
        if (s.over) {
          s.end += dt;
          if (!s.lost) { s.t = tNow(); s.x += s.vx * dt; s.vx += clamp(-s.vx, -DEC * dt, DEC * dt); }   // won: on to a stop
          return;
        }
        const t = tNow(), slept = t - s.t > 0.5;
        s.tPrev = s.t; s.xPrev = s.x; s.yPrev = s.y; s.t = t;
        s.next = gates.find((g) => !g.done && g.at > t) || null;
        for (; s.q.length && s.q[0].due <= t; s.q.shift()) {                         // the partner's news, as it comes due
          const q = s.q[0], o = byI[q.i], late = t - q.due, M = s.mate;
          if (q.k === 'jump' && late < 0.6 && !seenRiding(mate())) { M.vy = JUMP - G * late; M.y = Math.max(0.01, JUMP * late - G * late * late / 2); M.up = q.due; burst(M.x, D(t) - BEHIND, 0, SPRAY, 3, 30); }
          if (q.k === 'trick') s.mate.trick = q.due;
          if (q.k === 'hop') s.mate.hop = q.due;
          if (q.k === 'hurt' && !(o && o.ko)) { s.mate.hurt = q.due; if (o && o.knock === undefined && o.mknock === undefined) o.mknock = q.due; burst(s.mate.x, D(t) - BEHIND, 22, ['#CC2233', '#FFF8E7'], 5, 40); }
        }
        if (s.y > 0 || s.vy !== 0) {                                                 // in the air
          s.y += s.vy * dt; s.vy -= G * dt;
          if (s.y <= 0) { s.y = 0; s.vy = 0; s.land = t; burst(s.x, D(t), 0, SPRAY, 6, 30); if (t - s.queued < 0.2) jump(); }
        }
        if (s.inv > 0) s.inv -= dt;
        mateStep(dt);
        if (riding()) { s.x = s.mate.x; s.vx = 0; s.heading = 0; if (s.dir) s.flip = s.dir < 0; } else if (!out(who)) steer(dt);   // riding along: the arrows only turn me
        if (slept) {                                                                 // the page slept (a hidden tab): back on the old tracks, nothing judged
          for (const o of rows) if (!o.done && o.at <= t + 0.3) o.done = true;
          s.inv = Math.max(s.inv, 1.5); s.x = s.xPrev = pathX(t); s.vx = 0;
        } else judge(s.tPrev, t);
        if (t >= T && t < T + 1 && !out(who) && t - s.sprayAt > 0.08) { s.sprayAt = t; burst(s.x + (Math.random() - 0.5) * 10, D(t) + 8, 0, SPRAY, 2, 30); }   // braking past the arch: a spray
        else if (Math.abs(s.heading) > 0.6 && s.y <= 0 && !out(who) && t - s.sprayAt > 0.1) { s.sprayAt = t; burst(s.x - Math.sign(s.heading) * 6, D(t) + 4, 0, SPRAY, 1, 20); }   // a hard carve throws snow out
        oweStep(); sendPos();
        if (s.fly) { s.fly = flyStep(s.fly, dt); }
        if (s.mateFly) s.mateFly = flyStep(s.mateFly, dt);
        for (const o of rows) if (o.ko && o.smashed === undefined && !o.aimed && t - o.koAt > 0.6 && Math.abs(o.at - t) < 4) smash(o);   // the partner's throw, not seen flying here
        s.trail.push({ d: D(t), x: s.x, t, gap: s.y > 0 || out(who) });
        while (s.trail.length > 2 && D(t) - s.trail[0].d > Y0 + 40) s.trail.shift();
        s.cam += ((riding() ? BEHIND : 0) - s.cam) * Math.min(1, dt * 4);           // riding: the camera moves to the skis I am on
        if (!s.cheered && finale && t > finale.at - 1.6 && !out(who)) { s.cheered = true; cheer(SAY.last || ''); }
        if (s.halfAt < 0 && t >= halfShow && t - halfShow < 1) s.halfAt = t;        // under the halfway flags: a word on the tip line, when it is free
        const n = throwsLeft(), show = n > 0 || !!s.fly;
        if (show !== s.shown) { s.shown = show; keys.show('throw', show); }
        if (n !== s.counted) { s.counted = n; keys.count('throw', n); }
        teach();
        const tip = tipText(); if (view.tip.textContent !== tip) view.tip.textContent = tip;
        paint();
      },
      draw() {
        const t = s.t;
        // the opening: the story picture slides up and away as the slope seen from above comes up from below
        const u = clamp((t - (from - 2.6)) / 0.8, 0, 1), e = back ? 1 : 1 - (1 - u) * (1 - u);
        if (e < 1) { const k = Math.round(e * H); ctx.save(); ctx.translate(0, -k); side(false); ctx.restore(); ctx.save(); ctx.translate(0, H - k); field(); ctx.restore(); return; }
        // won: the slope slides down and the story picture comes back from above (Ostrov's roofs), the two cheering
        const v = s.over && !s.lost ? clamp((s.end - 0.3) / 0.8, 0, 1) : 0, c = v * v * (3 - 2 * v);
        if (c > 0) { const k = Math.round(c * H); ctx.save(); ctx.translate(0, k); field(); ctx.restore(); ctx.save(); ctx.translate(0, k - H); side(true); ctx.restore(); return; }
        field();
      },
    };
  }

  // The concert: the band plays a song (world.js), Alan on the drums, Kendrick on the guitar, Kellyn on the bass.
  // Their notes come out from under the stage and slide down three lanes to the strings at the bottom: tap a lane as
  // its note reaches the line and that note sounds, at its own pitch, at once; a note let through stays silent, and
  // the song has a hole in it. Alan counts in with four clicks of his sticks, then plays the song's drums, laid out a
  // moment ahead on the sound's own clock from the shared game clock, so the song keeps its time. With two, Kendrick
  // plays the guitar (left two lanes) and Kellyn the bass (right), each phone sounding its own instrument loud and the
  // partner's part quietly in time (the two phones lie side by side); alone, you play your own instrument on all three
  // lanes and the other's part plays itself. Every tap moves its player on the stage. Notes in a row light up the
  // stage and get the crowd going. A tap close to a note never costs anything; only banging away at nothing does,
  // and then only one's own hits.
  function Drums(sc, place, sn) {
    const who = me(), LANE = W / 3, LINE = 230, PAD = 236;
    const LIFT = 70, FLOOR = 111, NTOP = 121;           // the picture is drawn higher, so the stage sits up top, clear of the notes; where the band stands; where notes come out
    const LEAD = 1.6, FALL = (LINE - NTOP) / LEAD, WINDOW = 0.17, NEAR = 0.3, LOOK = 0.3, GRACE = 0.4;   // how long a note is seen; how close a tap must be to hit it; how close costs nothing; how far ahead sounds are laid out; how long the partner's news may take
    // The mix: your own instrument at full, the partner's part quietly (their own phone, beside yours, plays it loud;
    // Kendrick's guitar a little less quietly on Kellyn's phone, so the tune is still heard over the drums there, under
    // her bass), the part nobody plays (alone) by the game, a little under yours (the guitar more, so Kellyn hears her
    // bass, and still hears the tune), and Alan's kit under it all. engine.js balances the instruments themselves.
    const MATE = { guitar: 0.3, bass: 0.22 }, AUTO = { guitar: 0.6, bass: 0.8 }, KIT = { kick: 0.9, snare: 0.9, hat: 0.6, tom: 0.8, cymbal: 0.6 };
    const COLOUR = { guitar: '#D8322B', bass: '#2F6FD6' }, LIGHT = { guitar: '#FF8D73', bass: '#8EC0FF' }, DARK = { guitar: '#7E1813', bass: '#163C7A' };
    const SPOT = { ken: 46, kel: 146 }, ALAN = 96, BAND = 0.45;                         // where each stands; Alan's kit a little smaller, so his sticks stay under the board
    const two = !!sn.two, song = Room.course.drums(sn.seed, sc, two, sn.lead || who), { notes, beat, pick } = song;
    const mine = who === 'kel' ? 'bass' : 'guitar', BEATS = Math.round((song.end - song.start) / beat);
    const ours = (lane) => !two || (who === 'ken' ? lane < 2 : lane === 2);
    const partOf = (lane) => (two ? (lane < 2 ? 'guitar' : 'bass') : mine);
    const player = (part) => (part === 'guitar' ? 'ken' : 'kel');                     // who plays it on the stage
    const PRAISE = { 5: 'Dobře!', 10: 'Super!', 20: 'Paráda!', 30: 'Skvělé!', 50: 'Jsi hvězda!', 75: 'Úžasné!', 100: 'Neuvěřitelné!' };
    // What the game plays by itself, in time: Alan's kit (the count-in first), and the other part: alone, the one
    // nobody plays; with two, the partner's, quietly.
    const plan = [...song.kit.map((k) => ({ ...k, vol: k.kind === 'stick' ? (k.count === 1 ? 1 : 0.75) : KIT[k.kind] })),
      ...song.auto.map((n) => ({ ...n, vol: AUTO[n.part], auto: true })),
      ...(two ? notes.filter((n) => !ours(n.lane)).map((n) => ({ at: n.at, part: n.part, midi: n.midi, len: n.len, vol: MATE[n.part] })) : [])].sort((a, b) => a.at - b.at);
    const clicks = song.kit.filter((k) => k.kind === 'stick');
    K.band.hush(); K.band.warm([...new Set([...notes, ...song.auto].filter((n) => n.part === 'guitar').map((n) => n.midi))]);
    const kid = () => ({ taps: 0, at: -9, miss: -9, pose: '', poseAt: -9, poseLen: 0, drop: -9, high: 0 });
    const s = { t: 0, over: false, won: false, wonAt: 0, notes, pick, counted: 0, taps: 0, combo: 0, best: 0, mateCombo: 0, heat: 0, parts: [], tunes: [], stray: [], slots: new Set(), missed: 0, told: 0, stars: 0,
      press: [-9, -9, -9], hint: [-9, -9, -9], shake: [-9, -9, -9], ring: [-9, -9, -9], bad: [-9, -9, -9], good: [-9, -9, -9],
      kid: { ken: kid(), kel: kid() }, alan: { hit: -9, kick: -9, crash: -9, click: -9, joy: -9 }, fly: null, next: 0, seen: 0, off: null, far: 0, settle: 0, epoch: K.band.epoch, paused: false, fresh: true,
      tapAt: -9, cheerAt: -9, mateCheer: -9, flash: -9, lost: -9, asked: false, first: true, saidPick: false, saidPower: false, saidEnd: false, cheered: new Set(), shouts: [], shoutAt: -9, tipUntil: 1e9, sent: 0 };
    let live = sn;
    // the bar: hits out of what is needed, and three stars that light up as they are earned (the first one wins it)
    const advice = two ? (who === 'ken' ? 'Tvoje je kytara: dvě levé dráhy.' : 'Tvoje je basa: modrá dráha.') : who === 'ken' ? 'Tvoje je kytara. Hraj noty na čáře.' : 'Tvoje je basa. Hraj noty na čáře.';
    const view = stage('<span class="count"></span><span class="meter"><i></i></span><span class="starbar"><i></i><i></i><i></i></span>', advice);
    view.tip.classList.add('up', 'roof');                                               // just under the bar, clear of the board on the stage roof
    s.base = view.tip.textContent;                                                       // the opening advice: it stays until the first hit
    if (two) for (let i = 0; i < 3; i++) add(`<span class="owner" style="${pinAt([i * LANE + LANE - 20, PAD + 4])}">${face(i < 2 ? 'ken' : 'kel', 3, 1)}</span>`);   // whose strings they are
    const powered = () => Net.now() < live.power;
    const paint = () => {
      const [count, meter, stars] = view.hud.children, got = (live.marks || [live.need]).filter((k) => live.hits >= k).length;
      count.textContent = `${live.hits} / ${live.need}`; meter.firstElementChild.style.width = clamp(live.hits / live.need, 0, 1) * 100 + '%';
      [...stars.children].forEach((e, i) => e.classList.toggle('on', i < got));
      if (got > s.stars && !s.over) beep(1040, 1320);                                    // a new star: a chime as it pops up
      s.stars = got;
    };
    const say = (text, secs) => { view.tip.textContent = text; s.tipUntil = secs ? s.t + secs : 1e9; };   // a tip for `secs`, then the advice is back
    const mid = (lane) => lane * LANE + LANE / 2;
    const beatAt = (t) => (t - song.start) / beat;
    // A handful of pixels flying off from where something was hit (`life`: how long they last).
    const burst = (x, y, c, n, up, life) => { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + Math.random() * 0.5, v = 40 + Math.random() * 45; s.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - (up || 35), c, at: s.t, life: life || 0.45 }); } };
    // A note let through crumbles on the line: grey bits dropping away.
    const crumble = (n) => {
      const x = mid(n.lane), y = Math.min(PAD, LINE + (s.t - n.at) * FALL), w = n.big ? 46 : 30;
      for (let k = 0; k < 9; k++) s.parts.push({ x: x - w / 2 + 2 + Math.random() * (w - 4), y: y - 3 + Math.random() * 6, vx: (Math.random() - 0.5) * 40, vy: -25 + Math.random() * 20, c: k % 3 ? '#7A6F6A' : DARK[n.part], at: s.t, life: 0.55 });
    };
    const shout = (text) => { s.shouts.push(text); };                                  // big praise, one at a time (see update)
    const breakStreak = () => { if (!s.combo) return; if (s.combo >= 5) s.lost = s.t; s.combo = 0; Net.send({ type: 'fx', k: 'streak', c: 0 }); };
    // The players on the stage. strum: a tap of theirs (a hit sends sparks off the guitar, or a note up from the bass);
    // a pose for a moment: leaning back with a streak ('rock', 'groove'), or up in the air ('leap').
    const strum = (w, hit) => {
      const k = s.kid[w]; k.taps++; k.at = s.t;
      if (s.t > k.poseAt && s.t - k.poseAt < k.poseLen) {                               // a tap in the middle of a pose: back to playing at once (a leap comes down strumming)
        if (k.pose === 'leap') { k.drop = s.t; k.high = LEAPT + Math.round(Math.sin((s.t - k.poseAt) / k.poseLen * Math.PI) * 6); }
        k.poseLen = 0;
      }
      if (!hit) return;
      if (w === 'ken') for (let i = 0; i < 6; i++) { const a = -1.2 + Math.random() * 1.5, v = 35 + Math.random() * 40; s.parts.push({ x: SPOT.ken + 1, y: FLOOR - 18, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 10, c: ['#FFD43A', '#FFF1A8', '#FF8D3A'][i % 3], at: s.t, life: 0.32 }); }
      else s.tunes.push({ x: SPOT.kel - 4 + Math.round(Math.random() * 4), y: FLOOR - 22, at: s.t });
    };
    const pose = (w, p) => { const k = s.kid[w]; k.pose = p; k.poseAt = s.t; k.poseLen = p === 'leap' ? 0.5 : 0.6; k.drop = -9; };
    const LEAPT = 7, DROP = 0.12;                                                       // how high the leap picture has its feet; how long coming down from a leap cut short takes
    const streakPose = (w, c) => { if (c === 10 || c === 20) pose(w, w === 'ken' ? 'rock' : 'groove'); else if (c >= 30 && c % 10 === 0) pose(w, 'leap'); };
    const bigNote = (n) => n.at >= song.big - 0.01 && Math.abs(n.beat % 4) < 0.01;         // the last chorus: a note on a bar's first beat sends them up
    // Digits for the board on the stage roof, three pixels by five; and the letters of the song's name.
    const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001011001111', '101101111001001', '111100111001111', '111100111101111', '111001001010010', '111101111101111', '111101111001111'];
    const digits = (text, cx, y, k, c) => { let x = Math.round(cx - (text.length * 4 - 1) * k / 2); for (const ch of text) { const g = DIGITS[+ch]; for (let i = 0; i < 15; i++) if (g[i] === '1') rect(x + (i % 3) * k, y + Math.floor(i / 3) * k, k, k, c); x += 4 * k; } };
    const LETTERS = { A: '010101111101101', E: '111100110100111', H: '101101111101101', J: '001001001101010', L: '100100100100111', M: '1000111011101011000110001', O: '010101101101010', P: '110101110100100', R: '110101110101101', S: '011100010001110', U: '101101101101111', '!': '11101', ' ': '0000000000' };
    const TITLE = song.title.toUpperCase(), wide = [...TITLE].reduce((a, ch) => a + (LETTERS[ch] || LETTERS[' ']).length / 5 + 1, 0);
    const letters = (x, y, c) => { for (const ch of TITLE) { const g = LETTERS[ch] || LETTERS[' '], w = g.length / 5; for (let i = 0; i < g.length; i++) if (g[i] === '1') rect(x + (i % w), y + Math.floor(i / w), 1, 1, c); x += w + 1; } };
    // The crowd: fans in the stands beside and above the stage, more of them up and jumping the longer the streak.
    const fans = (() => {
      const r = K.rng(5), list = [], SHIRT = ['#CC2233', '#F0448F', '#3E7BD6', '#FFD43A', '#1FA463', '#FFF8E7'], SKIN = ['#E8B58A', '#C99A6B', '#8A5A3B'];
      const one = (x, y) => list.push({ x, y, th: r(), shirt: SHIRT[Math.floor(r() * SHIRT.length)], skin: SKIN[Math.floor(r() * SKIN.length)], ph: r() * 6, light: r() < 0.45 });
      for (let x = 3; x < W - 2; x += 5 + Math.floor(r() * 3)) one(x, 31);
      for (const [x0, x1] of [[3, 24], [168, 189]]) for (let y = 40; y <= 68; y += 7) for (let x = x0 + (y % 2) * 2; x <= x1; x += 5 + Math.floor(r() * 2)) one(x, y);
      return list;
    })();
    const LAMPS = [[49, '#F0448F'], [64, '#FFD43A'], [82, '#3E7BD6'], [110, '#3E7BD6'], [128, '#FFD43A'], [143, '#F0448F']];
    // The drumstick caught: it flies up to Alan, who plays a fill with it on the next beat.
    const FLY = 0.5, HAND = [108, 56];
    const caught = () => (live.caughtAt ? (live.caughtAt - live.startAt) / 1000 : s.t); // when it was caught: the same moment on both phones
    const fill = () => {
      const b0 = Math.ceil(beatAt(caught() + FLY + LOOK + 0.05)), extra = [0, 0.25, 0.5, 0.75].map((d) => ({ at: song.start + (b0 + d) * beat, kind: d === 0.75 ? 'snare' : 'tom', vol: 0.75 }));
      plan.push(...plan.splice(Math.max(s.next, s.seen)).concat(extra).sort((a, b) => a.at - b.at));   // into the song, each in its place
    };
    return {
      s, kind: 'drums',
      sync(n) {
        live = n; paint();
        if (n.paused && !s.paused) K.band.hush();                                      // a pause: the band stops at once, and the song carries on from there after
        s.paused = !!n.paused;
        if (live.picked && !s.saidPower && !s.over) {                                    // whoever caught it, both get it
          s.saidPower = true;
          const t = clock(live);                                                         // (sync may come before the first update)
          if (powered() && t - caught() < 1) {                                           // not news of a catch long gone (the page loaded again after it)
            s.flash = t; s.fly = { x: pick ? mid(pick.lane) : ALAN, y: LINE, at: Math.min(t, caught()), done: false };
            shout('Palička!'); say(WORLD.items[sc.pickup].drums, 2.5);
          }
        }
      },
      // The other phone's taps: seen, never heard (their part plays here quietly, in time). A note they hit pops here
      // too, their player strums, and their streak warms the crowd.
      fx(m) {
        if (m.k === 'streak') { s.mateCombo = m.c | 0; return; }
        if (m.k !== 'tap') return;
        const l = clamp(m.lane | 0, 0, 2), n = notes[m.i], w = mate();
        s.press[l] = s.t;
        const hit = Number.isInteger(m.i) && !!n && !ours(n.lane);
        if (hit && !n.hit) { n.hit = s.t; s.good[l] = s.t; burst(mid(l), LINE, COLOUR[n.part], 5); }
        strum(w, hit);
        if (hit && bigNote(n)) pose(w, 'leap');
        if (Number.isFinite(m.c)) { if (PRAISE[m.c] && m.c > s.mateCombo) { s.mateCheer = s.t; streakPose(w, m.c); } s.mateCombo = m.c | 0; }
      },
      leave() { K.band.hush(); },                                                       // the scene left (back to the map, the partner gone): the band stops at once
      over(won) {
        s.over = true; s.won = won; s.wonAt = s.t; paint();
        const [a, b] = (sc.say && sc.say.won) || ['To je rytmus!', 'Dveře povolily.'];
        view.end(won, won ? a : 'Skoro!', won ? b : `Máte ${live.hits} z ${live.need} potřebných. Zkuste to ještě jednou.`);
        K.ui.querySelectorAll('.owner').forEach((e) => e.remove());
        const card = [...K.ui.querySelectorAll('.card')].pop(); if (card) card.classList.add('low');        // under the stage: the band is seen celebrating
      },
      down(x) {
        if (s.over) return;
        const lane = clamp(Math.floor(x / LANE), 0, 2), t = s.t;
        if (!ours(lane)) { s.shake[lane] = t; K.band.scratch(mine, 0.4); say(who === 'ken' ? 'Tohle hraje Kellyn.' : 'Tohle hraje Kendrick.', 1.6); return; }   // the other one's strings: a shake and a word
        s.press[lane] = t; s.taps++; s.tapAt = t;
        const slot = Math.round(beatAt(t)), onBeat = Math.abs(beatAt(t) - slot) * beat <= 0.15;   // the beat the tap is on, if it is in time
        let best = null;
        for (const n of notes) if (n.lane === lane && !n.hit && Math.abs(n.at - t) <= WINDOW && (!best || Math.abs(n.at - t) < Math.abs(best.at - t))) best = n;
        // caught the drumstick on the line; it falls close to a note, so it takes the tap only when it is the nearer one
        if (pick && !live.picked && !s.asked && lane === pick.lane && Math.abs(pick.at - t) <= 0.25 && (!best || Math.abs(pick.at - t) < Math.abs(best.at - t))) {
          s.asked = true; beep(660, 880, 1100); burst(mid(lane), LINE, '#FFD43A', 14, 60); s.flash = t; strum(who, true);
          Net.send({ type: 'fx', k: 'tap', lane, i: -1, c: s.combo });
          return Net.send({ type: 'ev', e: 'pick' });
        }
        if (best) {                                                                      // a hit: the note sounds, pops and counts at once, before the room hears of it
          const dbl = powered();
          K.band[best.part](best.midi, 0, 1, best.len);
          best.hit = t; if (onBeat) s.slots.add(slot); s.good[lane] = t; s.combo++; s.best = Math.max(s.best, s.combo); s.missed = 0;
          strum(who, true); if (bigNote(best)) { pose(who, 'leap'); if (!two) pose(player(mine === 'guitar' ? 'bass' : 'guitar'), 'leap'); }
          burst(mid(lane), LINE, COLOUR[best.part], best.big ? 16 : 8); if (dbl || best.big) burst(mid(lane), LINE, '#FFF8E7', 8, 70);
          plus(dbl ? '+2' : '+1', mid(lane), LINE - 9, dbl ? '#FFD43A' : '#FFF8E7');
          Net.send({ type: 'ev', e: 'hit', n: dbl ? 2 : 1 });
          Net.send({ type: 'fx', k: 'tap', lane, i: notes.indexOf(best), c: s.combo });
          if (PRAISE[s.combo]) { shout(PRAISE[s.combo]); s.cheerAt = t; streakPose(who, s.combo); if (!two) streakPose(player(mine === 'guitar' ? 'bass' : 'guitar'), s.combo); }
          if (s.first) { s.first = false; s.base = ''; if (s.tipUntil > 1e8) say(''); }
          return;
        }
        strum(who, false);                                                               // no note there: the strings muted and scratched
        Net.send({ type: 'fx', k: 'tap', lane, i: -1, c: s.combo });
        // No harm done: in the count-in; once for each note close by (a little early or late, or the lane next to it, which
        // then lights up); and once each beat for a tap in time with it, so playing along with the music never costs.
        // Banging away does: taps off the beat, more than one a beat, or more than one at a note.
        const near = notes.find((n) => ours(n.lane) && !n.hit && !n.near && Math.abs(n.at - t) <= NEAR);
        if (near || (onBeat && !s.slots.has(slot)) || t < song.start - NEAR) {
          K.band.scratch(mine, 0.45); s.ring[lane] = t; if (onBeat) s.slots.add(slot);
          if (near) { near.near = true; if (near.lane !== lane) s.hint[near.lane] = t; }
          return;
        }
        s.stray = s.stray.filter((u) => t - u < 1.2); s.stray.push(t);
        if (s.stray.length < 3) { K.band.scratch(mine, 0.45); s.ring[lane] = t; return; }   // a stray tap or two is nothing
        K.band.scratch(mine, 0.8); s.bad[lane] = t; s.shake[lane] = t; breakStreak();     // banging away: that costs a hit
        if (live.by && live.by[who] > 0) plus('−1', mid(lane), LINE - 9, '#FF8A8A');
        Net.send({ type: 'ev', e: 'miss' }); say('Ťukej jen na noty.', 2);
      },
      update(dt) {
        s.t = clock(live);
        for (const p of s.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; }
        s.parts = s.parts.filter((p) => s.t - p.at < p.life);
        s.tunes = s.tunes.filter((q) => s.t - q.at < 0.8);
        const target = s.won ? 1 : Math.min(1, (s.combo + s.mateCombo) / 20);          // how hot the stage is: the streak (both streaks, with two)
        s.heat += (target - s.heat) * Math.min(1, dt * (target > s.heat ? 2 : 4));
        if (s.over) return;
        // The page loaded (again) in the middle of the song: what went by while it was away is simply gone. No notes
        // crumble, nobody flinches, no count-in, no cheers for parts long played, no call to catch a drumstick gone by.
        if (s.fresh) {
          s.fresh = false;
          if (s.t > 0) {
            for (const n of notes) if (!n.hit && n.at < s.t - WINDOW) n.gone = s.t;
            while (s.seen < plan.length && plan[s.seen].at < s.t - 0.1) s.seen++;
            for (const sec of song.sections) if (sec.at - LEAD < s.t - 0.5) s.cheered.add(sec.beat);
            if (pick && s.t > pick.at + 0.25) s.saidPick = true;
          }
        }
        // The band's sounds, a moment ahead on the sound's clock. Its clock and the game's are tied together, steadily;
        // after a pause or a sleep (the clocks jump apart) they are tied again, and what was dropped is laid out again.
        // Some phones move the sound's clock on in steps (20-60 ms), so one reading can be that far off: a reading far
        // from the tie is left out, and only a big jump, or three far readings in a row on the same side, ties afresh.
        if (K.band.ready) {
          const off = K.band.now() - clock(live), d = s.off === null ? 1 : off - s.off, far = Math.abs(d) > 0.03 ? Math.sign(d) : 0;
          s.far = far && Math.sign(s.far) === far ? s.far + far : far;
          if (Math.abs(d) > 0.12 || Math.abs(s.far) >= 3) { s.off = off; s.settle = s.t + 0.6; s.far = 0; }   // tied afresh; it settles quickly for a moment after
          else if (!far) s.off += d * (s.t < s.settle ? 0.3 : 0.05);
          if (s.epoch !== K.band.epoch) { s.epoch = K.band.epoch; s.next = plan.findIndex((e) => e.at > s.t - 0.02); if (s.next < 0) s.next = plan.length; }
          while (s.next < plan.length && plan[s.next].at < s.t + LOOK) {
            const e = plan[s.next++]; if (e.at < s.t - 0.03) continue;                    // too late now: left out, never played late
            if (e.kind) K.band.kit(e.kind, e.at + s.off, e.vol); else K.band[e.part](e.midi, e.at + s.off, e.vol, e.len);
          }
        }
        // ...and what is seen of them, as it sounds: Alan's sticks, and the player nobody plays (alone) strumming
        while (s.seen < plan.length && plan[s.seen].at <= s.t) {
          const e = plan[s.seen++];
          if (e.kind === 'kick' || e.kind === 'snare' || e.kind === 'tom') s.alan.hit = e.at;
          if (e.kind === 'kick') s.alan.kick = e.at;
          if (e.kind === 'cymbal') s.alan.crash = e.at;
          if (e.kind === 'stick') s.alan.click = e.at;
          if (e.auto) { const w = player(e.part); strum(w, true); if (bigNote(e)) pose(w, 'leap'); }
        }
        if (s.fly && !s.fly.done && s.t - s.fly.at >= FLY) { s.fly.done = true; s.alan.joy = s.t; fill(); }   // in Alan's hand: a cheer, and a fill
        while (s.counted < 4 && s.t >= clicks[s.counted].at) {                           // Raz, dva, tři, čtyři! Four dots fill up, one a click
          const n = ++s.counted; if (s.t - clicks[n - 1].at > beat) continue;            // (a click long gone, the page loaded after it: no dots)
          const p = add(`<p class="go beat">${'<i class="on"></i>'.repeat(n)}${'<i></i>'.repeat(4 - n)}</p>`);
          setTimeout(() => p.remove(), beat * 900);
        }
        for (const n of notes) {
          if (n.at > s.t) break;
          if (n.hit || n.gone || s.t - n.at <= WINDOW + (ours(n.lane) ? 0 : GRACE)) continue;
          n.gone = s.t; crumble(n);                                                      // let through: it crumbles, its player flinches
          if (ours(n.lane)) { breakStreak(); s.missed++; s.kid[who].miss = s.t; } else s.kid[mate()].miss = s.t;
        }
        if (s.missed >= 4 && s.told < 2) { s.told++; s.missed = 0; say('Ťukni tam, kde to svítí.', 3); }
        for (const sec of song.sections) if (sec.cheer && !s.cheered.has(sec.beat) && s.t >= sec.at - LEAD) { s.cheered.add(sec.beat); shout(sec.cheer); }
        if (s.shouts.length && Net.now() - s.shoutAt > 850) { s.shoutAt = Net.now(); cheer(s.shouts.shift()); }
        if (!s.saidEnd && s.t >= song.end - LEAD) { s.saidEnd = true; say(two ? 'Poslední tón spolu!' : 'Velký tón na konec!', LEAD + 0.6); }
        if (pick && !live.picked && !s.saidPick && s.t >= pick.at - LEAD) { s.saidPick = true; say(ours(pick.lane) ? 'Chyť paličku!' : `Paličku chytá ${heroName(mate())}!`, LEAD + 0.4); }
        if (s.t > s.tipUntil) say(s.base);
        if (s.t > song.end + 1.2 && Net.now() - s.sent > 1000) { s.sent = Net.now(); Net.send({ type: 'ev', e: 'finish' }); }   // said again each second until the room has heard both
      },
      draw() {
        const t = s.t, b = beatAt(t), ph = b >= -4 ? b - Math.floor(b) : 1, pulse = (1 - ph) * (1 - ph), heat = s.heat;   // pulse: 1 on each beat, dying away before the next
        ctx.save(); ctx.translate(0, -LIFT); K.background(sc.bg, 0, place.look); ctx.restore();
        const img = K.picture(sc.bg); if (img) ctx.drawImage(img, 0, 196, W, H - 196, 0, 196, W, H - 196);   // the floor again, under the strings
        // the crowd: a few fans at first, more and jumping higher as the streak grows; phones lit up when it is hot
        const wave = t - Math.max(s.cheerAt, s.mateCheer) < 0.7;
        for (const f of fans) {
          if (f.th > 0.12 + heat * 0.9 && !s.won) continue;
          const jump = Math.round(pulse * (1 + 2.5 * heat) * (f.th < heat ? 1 : 0.4) + (wave ? 2 : 0)), y = f.y - jump, arms = s.won || wave || f.th < heat - 0.25;
          rect(f.x - 1, y - 3, 3, 3, f.shirt); rect(f.x - 1, y - 5, 3, 2, f.skin); rect(f.x - 1, y - 6, 3, 1, INK);
          if (arms) { rect(f.x - 2, y - 7, 1, 3, f.skin); rect(f.x + 2, y - 7, 1, 3, f.skin); if (f.light && heat > 0.5 && Math.sin(t * 3 + f.ph) > -0.2) rect(f.x + 2, y - 9, 1, 2, '#FFF1A8'); }
        }
        rect(0, 0, W, NTOP, `rgba(26,20,36,${(0.4 - 0.3 * heat).toFixed(2)})`);                       // the stadium in the dark; the streak lights it up
        rect(28, 33, 136, FLOOR - 26, `rgba(20,14,30,${(0.35 * (1 - heat)).toFixed(2)})`);
        ctx.save();                                                                                // the stage lights: beams that swing and flash with the beat
        for (const [i, [lx, c]] of LAMPS.entries()) {
          ctx.globalAlpha = (0.05 + 0.22 * heat) * (0.55 + 0.45 * pulse);
          const sway = Math.sin(t * 1.3 + i * 1.7) * 14 * heat;
          for (let y = 0; y < FLOOR - 58; y += 2) { const w = 2 + 2 * Math.floor(y / 4); rect(Math.round(lx + sway * y / 52 - w / 2), 58 + y, w, 2, c); }
        }
        if (heat > 0.6) for (const [sx, dir] of [[30, -1], [162, 1]]) {                           // and, when it is really going, searchlights over the crowd
          ctx.globalAlpha = (heat - 0.6) * 0.5;
          const a = Math.sin(t * 0.9 + sx) * 0.6;
          for (let k = 0; k < 40; k += 2) rect(Math.round(sx + dir * k * (0.6 + 0.4 * Math.cos(a))), Math.round(44 - k * (0.5 + 0.5 * Math.sin(a + 1))), 3, 2, '#FFF1A8');
        }
        ctx.globalAlpha = Math.max(0, 0.5 - (t - s.flash) * 1.5) + (heat > 0.5 ? 0.07 * pulse * heat : 0);   // a flash for the drumstick, and on the beat when it is hot
        rect(28, 33, 136, FLOOR - 26, '#FFF8E7');
        ctx.restore();
        // the band. Alan at his kit: sticks down on every kick, snare and tom, up between, nodding to the beat; a
        // glint off the crash cymbal, a thump at the bass drum, a click above his head as he counts in.
        const bob = !s.won && pulse > 0.6 ? 1 : 0;
        K.figure('band', ALAN, FLOOR + bob, s.won || t - s.alan.joy < 0.35 ? 'kitjoy' : t - s.alan.hit < 0.1 ? 'kit2' : 'kit1', 0, false, BAND);
        if (t - s.alan.crash < 0.16) { rect(112, 70 + bob, 9, 1, '#FFF8E7'); rect(116, 68 + bob, 1, 5, '#FFF8E7'); }
        if (t - s.alan.kick < 0.09) for (const kx of [81, 109]) { rect(kx, 95, 3, 1, '#FFF1A8'); rect(kx, 100, 3, 1, '#FFF1A8'); }
        if (t - s.alan.click < 0.12) for (const kx of [83, 108]) { rect(kx - 2, 51, 5, 1, '#FFF1A8'); rect(kx, 49, 1, 5, '#FFF1A8'); }
        // Kendrick and Kellyn: a strum (down, up, down...) or a pluck on every tap, sinking a pixel into it; leaning back
        // or up in the air for a moment; a flinch at a note let through; swaying to the beat when there is nothing to play.
        for (const w of ['ken', 'kel']) {
          const k = s.kid[w], x0 = SPOT[w], flip = w === 'kel', u = t - k.at, back = flip ? 1 : -1;
          let p = w === 'ken' ? 'guitar' : 'bass', f = k.taps % 2, y = FLOOR, x = x0;
          if (s.won) {                                                                  // the win: up in the air on every beat, taking turns
            const v = ((t - s.wonAt) / beat + (flip ? 0.5 : 0)) % 1;
            if (v < 0.6) { p = 'leap'; y -= Math.round(Math.sin(v / 0.6 * Math.PI) * 6); } else p = w === 'ken' ? 'rock' : 'groove';
            f = 0;
          } else if (t - k.poseAt < k.poseLen) {
            p = k.pose; f = 0;
            if (p === 'leap') y -= Math.round(Math.sin((t - k.poseAt) / k.poseLen * Math.PI) * 6);
          } else if (t - k.drop < DROP) {                                               // a leap cut short by a tap: coming down, strumming
            const v = (t - k.drop) / DROP; y -= Math.round(k.high * (1 - v * v));
          } else {
            if (u < 0.09) y += 1;                                                       // into the strum
            if (u > 1.2 || t < song.start) { x += Math.round(Math.sin(b * Math.PI) * 1); y += pulse > 0.7 ? 1 : 0; }   // nothing to play: swaying to the beat
          }
          const fu = (t - k.miss) / 0.3, flinch = !s.won && fu < 1, e = flinch ? (1 - fu) * (1 - fu) : 0, fx = x + Math.round(back * 3 * e);
          if (flinch) { ctx.save(); ctx.translate(fx, y); ctx.scale(1 + 0.1 * e, 1 - 0.14 * e); ctx.translate(-fx, -y); }
          K.hero(w, fx, y, p, (f + 0.5) / 9, flip);
          if (flinch) ctx.restore();
          const du = (t - k.miss) / 0.45;
          if (!s.won && du < 1) {                                                       // whoops: a drop of sweat flies off the head
            const dx = Math.round(x0 - back * (9 + 7 * du)) - 2, dy = Math.round(FLOOR - 44 - 7 * Math.sin(du * Math.PI));
            rect(dx + 2, dy, 1, 1, INK); rect(dx + 1, dy + 1, 3, 1, INK); rect(dx, dy + 2, 5, 4, INK); rect(dx + 1, dy + 6, 3, 1, INK);
            rect(dx + 2, dy + 1, 1, 1, '#8EC0FF'); rect(dx + 1, dy + 2, 3, 4, '#8EC0FF'); rect(dx + 1, dy + 3, 1, 1, '#FFF8E7');
          }
        }
        // a note rising from Kellyn's bass at every note she plays
        for (const q of s.tunes) {
          const u = (t - q.at) / 0.8, x = Math.round(q.x + Math.sin(u * 6) * 2), y = Math.round(q.y - u * 16);
          ctx.save(); ctx.globalAlpha = Math.min(1, 2 * (1 - u));
          rect(x, y + 3, 3, 2, '#FFF8E7'); rect(x + 2, y - 2, 1, 5, '#FFF8E7'); rect(x + 3, y - 2, 2, 1, '#FFF8E7'); rect(x + 4, y - 1, 1, 1, '#FFF8E7');
          ctx.restore();
        }
        // the board on the stage roof: before the song, its name runs across it, wide; then the streak
        const open = t < song.start ? 1 : clamp(1 - (t - song.start) / 0.3, 0, 1), bw = 2 * Math.round(16 + 16 * open * open);
        const cheering = t - s.cheerAt < 0.6, fresh = t - s.tapAt < 0.1;
        rect(96 - bw / 2, 35, bw, 13, INK); rect(97 - bw / 2, 36, bw - 2, 11, cheering && Math.floor(t * 10) % 2 ? '#FFD43A' : '#1A1420');
        if (open > 0) {
          ctx.save(); ctx.beginPath(); ctx.rect(98 - bw / 2, 36, bw - 4, 11); ctx.clip();
          const run = wide + bw, x = Math.round(96 + bw / 2 - 2 - ((t + 2) * 22) % run), lit = t - s.alan.click < 0.12;
          letters(x, 39, lit ? '#FFF8E7' : '#FFD43A');
          ctx.restore();
        } else if (s.combo >= 2) digits(String(Math.min(999, s.combo)), 96, 37, 2, cheering && Math.floor(t * 10) % 2 ? INK : fresh ? '#FFF8E7' : '#FFD43A');
        else for (let k = 0; k < 5; k++) rect(84 + k * 6, 41, 2, 2, t - s.lost < 0.6 && Math.floor(t * 8) % 2 ? '#CC2233' : '#3A2F3F');
        // the lanes: darker, with lines sliding down on every beat to show the time; the other one's lanes darker still
        rect(0, NTOP, W, H - NTOP, 'rgba(43,31,26,.5)');
        rect(0, NTOP - 1, W, 1, INK);
        for (let i = 0; i < 3; i++) if (!ours(i)) rect(i * LANE, NTOP, LANE, PAD - NTOP, 'rgba(43,31,26,.4)');
        for (let k = Math.ceil(b); k <= b + LEAD / beat; k++) { const y = Math.round(LINE - (k - b) * beat * FALL); if (y > NTOP && k >= 0 && k <= BEATS) rect(0, y, W, 1, `rgba(255,248,231,${k % 4 ? 0.05 : 0.12})`); }
        for (let i = 1; i < 3; i++) rect(i * LANE - 1, NTOP, 2, PAD - NTOP, 'rgba(255,248,231,.16)');
        // how near each lane's next note of one's own is: its slot and its strings light up as it comes
        const near = [0, 0, 0];
        for (const n of notes) { const d = n.at - t; if (d > 0.45) break; if (d >= -WINDOW && !n.hit && ours(n.lane)) near[n.lane] = Math.max(near[n.lane], 1 - Math.max(0, d) / 0.45); }
        if (pick && !live.picked && Math.abs(pick.at - t) < 0.45 && ours(pick.lane)) near[pick.lane] = Math.max(near[pick.lane], 1 - Math.abs(pick.at - t) / 0.45);
        for (let i = 0; i < 3; i++) {
          const x = mid(i), g = near[i] * near[i], lit = t - s.good[i] < 0.1, c = COLOUR[partOf(i)];
          if (g > 0.15) { ctx.save(); ctx.globalAlpha = g * 0.6; rect(x - 20, LINE - 10, 40, 20, c); ctx.restore(); }
          rect(x - 17, LINE - 7, 34, 14, lit ? '#FFF8E7' : g > 0.5 ? c : `rgba(255,248,231,${(0.55 + 0.3 * pulse).toFixed(2)})`);
          rect(x - 15, LINE - 5, 30, 10, lit ? '#FFF1A8' : 'rgba(43,31,26,.8)');
        }
        // the notes, in the colour of their instrument: they grow out from under the stage and pop when played
        for (const n of notes) {
          const ahead = n.at - t; if (ahead > LEAD + 0.1) break;
          const x = mid(n.lane), own = ours(n.lane), bw = n.big ? 46 : 30, h = n.big ? 14 : 10, c = COLOUR[n.part];
          if (n.hit) {
            const u = (t - n.hit) / 0.18; if (u >= 1) continue;
            const w = 2 * Math.round(bw * (1 + 0.5 * u) / 2);
            ctx.save(); ctx.globalAlpha = 1 - u; rect(x - w / 2, LINE - h / 2 - 1, w, h + 2, c); rect(x - w / 2 + 2, LINE - h / 2 + 1, w - 4, h - 2, '#FFF8E7'); ctx.restore();
            continue;
          }
          if (n.gone) continue;                                                          // crumbled
          const y = Math.round(LINE - ahead * FALL); if (y < NTOP || y > PAD + 12) continue;
          const e = 1 - (1 - Math.min(1, (y - NTOP) / 12)) ** 2, w = 2 * Math.round(bw * (0.3 + 0.7 * e) / 2);
          ctx.save(); ctx.globalAlpha = own ? 1 : 0.55;
          if (n.big && Math.floor(t * 8) % 2) rect(x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4, '#FFF1A8');          // the last big note blinks
          rect(x - w / 2, y - h / 2, w, h, INK); rect(x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2, c);
          if (w > 8) rect(x - w / 2 + 3, y - h / 2 + 2, w - 6, 2, LIGHT[n.part]);
          if (own && powered()) { rect(x - w / 2 - 1, y - h / 2 - 1, 2, 2, '#FFD43A'); rect(x + w / 2 - 1, y - h / 2 - 1, 2, 2, '#FFD43A'); rect(x - w / 2 - 1, y + h / 2 - 1, 2, 2, '#FFD43A'); rect(x + w / 2 - 1, y + h / 2 - 1, 2, 2, '#FFD43A'); }   // worth two
          ctx.restore();
        }
        // the drumstick: its lane glows gold, a ring of sparks turns round it, so nobody can miss it
        if (pick && !live.picked && t - pick.at <= 0.25) {
          const y = Math.round(LINE - (pick.at - t) * FALL), x = mid(pick.lane), p = 0.5 + 0.5 * Math.sin(t * 10);
          if (y >= NTOP) {
            ctx.save(); ctx.globalAlpha = 0.12 + 0.1 * p; rect(pick.lane * LANE + 2, NTOP, LANE - 4, PAD - NTOP, '#FFD43A');
            for (const [r, c] of [[11 + Math.round(2 * p), '#FFD43A'], [8, '#FFD43A'], [5, '#FFF1A8']]) { ctx.globalAlpha = 0.3 + 0.15 * p; rect(x - r + 3, y - r, 2 * r - 6, 3, c); rect(x - r, y - r + 3, 2 * r, 2 * r - 6, c); rect(x - r + 3, y + r - 3, 2 * r - 6, 3, c); }   // a round glow, brightest in the middle
            ctx.restore();
            for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + t * 3, r = 14 + 2 * p; rect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r * 0.8) - 1, 2, 2, k % 2 ? '#FFF1A8' : '#FFD43A'); }
            item(sc.pickup, x, y, t);
          }
        }
        // caught: up it flies to Alan, turning over, with a trail of sparks
        if (s.fly && t - s.fly.at < FLY) {
          const u = (t - s.fly.at) / FLY, e = 1 - (1 - u) * (1 - u), x = s.fly.x + (HAND[0] - s.fly.x) * e, y = s.fly.y + (HAND[1] - s.fly.y) * u - Math.sin(u * Math.PI) * 30;
          if (Math.random() < 0.6) s.parts.push({ x, y, vx: 0, vy: 0, c: '#FFD43A', at: t, life: 0.25 });
          item(sc.pickup, x, y);
        }
        const left = (live.power - Net.now()) / 1000;
        if (left > 0 && (left > 1.5 || Math.floor(t * 8) % 2)) { rect(114, 35, 16, 13, INK); rect(115, 36, 14, 11, '#FFD43A'); item(sc.pickup, 122, 41); }   // held, by the board; blinks when nearly spent
        // the strings at the bottom: a piece of the neck of a guitar (red, six thin strings, and a pick) or of a bass
        // (blue, four thick ones), the frets across. Pressed in, back up a touch too far, settled; struck, its strings
        // swing and settle. The ones to play now light up; the other one's are dark.
        for (let i = 0; i < 3; i++) {
          const part = partOf(i), u = t - s.press[i], dy = u < 0.06 ? 3 : u < 0.13 ? 2 : u < 0.2 ? -1 : 0, bw = LANE - 12;
          const x = i * LANE + 4 + (t - s.shake[i] < 0.3 ? Math.round(Math.sin((t - s.shake[i]) * 50) * 2) : 0), y = PAD + dy;
          const hot = Math.max(near[i] > 0.5 ? 1 : 0, t - s.hint[i] < 0.4 ? 1 : 0), wire = hot && Math.floor(t * 12) % 3 ? '#FFF8E7' : u < 0.12 ? '#FFF1A8' : '#C3BDD0';
          rect(x, PAD, LANE - 8, 44, INK);
          rect(x + 2, y + 2, bw, 38, COLOUR[part]); rect(x + 2, y + 2, bw, 2, LIGHT[part]); rect(x + 2, y + 37, bw, 3, DARK[part]);
          rect(x + 2, y + 9, bw, 22, '#3A2414'); rect(x + 2, y + 10, bw, 20, hot ? '#6E4A2C' : '#5A3A22');     // the neck
          for (const fx of [12, 26, 40]) rect(x + 2 + fx, y + 10, 1, 20, '#9C96A8');                          // frets
          rect(x + 21, y + 19, 2, 2, '#E9DFC9'); rect(x + 35, y + 19, 2, 2, '#E9DFC9');                          // dots
          const n = part === 'bass' ? 4 : 6, gap = part === 'bass' ? 5 : 3, th = part === 'bass' ? 2 : 1, y0 = y + 11 + Math.round((18 - (n - 1) * gap - th) / 2);
          const amp = u < 0.4 ? 2 * (1 - u / 0.4) : 0;
          for (let k = 0; k < n; k++) for (let sx = 0; sx < bw; sx += 4) {
            const wob = amp ? Math.round(Math.sin(t * 55 + k * 1.7) * amp * Math.sin(Math.PI * (sx + 2) / bw)) : 0;
            rect(x + 2 + sx, y0 + k * gap + wob, Math.min(4, bw - sx), th, wire);
          }
          if (part === 'guitar') { const px = x + bw - 8, py = y + 31; rect(px, py, 8, 3, '#FFD43A'); rect(px + 1, py + 3, 6, 2, '#FFD43A'); rect(px + 2, py + 5, 4, 1, '#FFD43A'); rect(px + 1, py, 2, 1, '#FFF1A8'); }   // the pick
          if (!ours(i)) rect(x, PAD, LANE - 8, 44, 'rgba(43,31,26,.55)');
        }
        // what just happened at the line: a ring for a tap near a note, a red cross for banging at nothing, sparks for a hit
        for (let i = 0; i < 3; i++) {
          const x = mid(i), ur = (t - s.ring[i]) / 0.2, ub = t - s.bad[i];
          if (ur < 1) { const r = Math.round(17 + ur * 6), q = Math.round(7 + ur * 4); ctx.save(); ctx.globalAlpha = 1 - ur; rect(x - r, LINE - q, 2 * r, 1, '#FFF8E7'); rect(x - r, LINE + q, 2 * r, 1, '#FFF8E7'); rect(x - r, LINE - q, 1, 2 * q, '#FFF8E7'); rect(x + r - 1, LINE - q, 1, 2 * q, '#FFF8E7'); ctx.restore(); }
          if (ub < 0.35) for (let k = -4; k <= 4; k++) { rect(x - 1 + k, LINE + k, 2, 2, '#CC2233'); rect(x - 1 + k, LINE - k, 2, 2, '#CC2233'); }
        }
        ctx.save();
        for (const p of s.parts) { ctx.globalAlpha = Math.max(0, 1 - (t - p.at) / p.life); rect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2, p.c); }
        ctx.restore();
      },
    };
  }

  // The shot: padlocks pop up around the scene and slip away again after a moment. Tap one to shoot at it.
  // Kendrick fires a puck with his hockey stick, flat and fast. Kellyn takes turns lobbing her white bunny in an
  // arc and throwing a star. They stand at either side; each device sees its own hero on the left. With two, every
  // padlock is someone's, in their colour and with their face on it (Kendrick's blue, Kellyn's pink); one that
  // blinks is about to slip away, and then either of them may save it. The ones that get away cost them both.
  // The first one waits until it is shot. Once enough are open, a big golden padlock comes down: both throw at it within
  // two seconds of each other (alone: hit it three times).
  function Shoot(sc, place, sn) {
    const cfg = sc.shoot, who = me(), GY = sc.ground || GROUND, BODY = 32, G = 420, max = sn.lives, BLINK = 0.9, REACH = 20;
    // A padlock out of time takes SLIP seconds to slip away before it counts as gone: long enough for the partner's
    // last-moment shot to reach this phone first. TOGETHER: how close their two throws at the golden padlock must be.
    const SLIP = 0.5, TOGETHER = 2;
    // The two heroes as they act it out, this phone's on the left and the partner mirrored on the right (see look):
    // what each is doing (`act`: a shot, a tap that fires nothing, a shrug, a 'mine!' hop, a 'ready!' hop, since `at`),
    // when they last pressed, when their last puck left the blade, when Kellyn last caught her bunny in her hands or
    // picked it up from her feet, and (the partner's) whether a star is next. REL: the wind-up, how long after the
    // press the swing starts (the puck and the star leave then; the bunny SWUNG later, at the end of the swing).
    const REL = { ken: 0.05, kel: 0.06 }, SWUNG = 0.06, FEET = 16;
    const hero = (w, x, dir) => ({ w, x, dir, act: null, press: -9, rel: -9, caught: -9, pick: -9, star: false });
    const ME = hero(who, BODY, 1), PAL = hero(mate(), W - BODY, -1), heroOf = (w) => (w === who ? ME : PAL);
    // Where a shot leaves: the blade of the stick on the floor, or her hand as it lets go (the star's from higher up;
    // the bunny's as she lunges, 2 px forward).
    const hand = (h, star) => (h.w === 'ken' ? { x: h.x + h.dir * 28, y: GY - 4 } : ((p) => ({ x: h.x + p.x + (star ? 0 : 2 * h.dir), y: GY + p.y }))(K.hand('kel', star ? 'throw' : 'shoot', star ? 1 : 0, h.dir < 0)));
    const { targets } = Room.course.shoot(sn.seed, sc, sn.every, sn.need, sn.two);
    const s = { t: 0, over: false, lost: false, shots: [], pops: [], drops: [], sparks: [], marks: [], backs: [], cool: 0, thrown: 0, again: null, next: null, wonAt: 0, age: 0,
      open: new Set(), told: new Set(), asked: false, said: false, seen: 0, mine: 0, streak: 0, tapAt: 0, nudge: {}, quake: -9, tip: '', tipUntil: Infinity, helped: false, gold: null, painted: '' };
    let live = sn;
    // Whose a padlock is (alone, every one is yours), in their colour, which is also on the floor under each hero.
    const COLOUR = { ken: '#2A62D8', kel: '#E23C86' }, ownerOf = (tg) => tg.owner || who, own = (tg) => ownerOf(tg) === who;
    const RAMP = { ken: ['#0B1A4A', '#163FA0', '#2A62D8', '#4F8BF2', '#A9CBFF'], kel: ['#4A0A26', '#A81E5E', '#E23C86', '#F56FAA', '#FFC2DE'], white: ['#7A6F6A', '#E8DCC4', '#FFF8E7', '#FFFFFF', '#FFFFFF'] };
    const view = stage('<span class="lives"></span><span class="count"></span><span class="meter"><i></i></span>', '');
    // A line of advice that goes away by itself after `secs` (0: stays until something else is said).
    const say = (html, secs) => { if (s.tip !== html) { view.tip.innerHTML = html; s.tip = html; } s.tipUntil = secs ? s.t + secs : Infinity; };
    say(sn.two ? `${face(who, 3, 0.6)} Tvoje zámky jsou ${who === 'ken' ? 'modré' : 'růžové'}.` : 'Klepni na zámek.', 0);
    const paint = () => {
      const key = `${live.lives}/${live.hits}/${live.need}`; if (key === s.painted) return; s.painted = key;
      hearts(view.hud.firstElementChild, live.lives, max); view.hud.children[1].textContent = `${live.hits} / ${live.need}`; view.hud.lastElementChild.firstElementChild.style.width = clamp(live.hits / live.need, 0, 1) * 100 + '%';
    };
    const outBack = (u) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;                    // eased out, overshooting a little and settling
    const tx = (tg) => tg.x + Math.sin(s.t * 2 + tg.phase) * tg.sway;
    // The first padlock opens (here, or as the room says): the rest come from then on, and a first one still waiting
    // (with two, the other's) starts its time.
    let go = Infinity;
    const goFrom = (at) => { if (at === go) return; go = at; for (const tg of targets) if (!tg.wait) tg.born = go + tg.after; };
    const left = (tg) => tg.stay - (s.t - (tg.wait ? go : tg.born));                   // how long before it slips away
    const done = (tg) => s.open.has(tg.id) || live.hit.includes(tg.id) || live.missed.includes(tg.id);
    const goldAt = () => (live.gold ? live.gold.at : Infinity);
    const up = (tg) => tg.born <= s.t && left(tg) > 0 && !done(tg) && tg.born < goldAt();
    const helpable = (tg) => !own(tg) && left(tg) < BLINK;                               // the partner's, blinking: either of them may save it
    const mayHit = (tg) => own(tg) || helpable(tg);
    const coming = (tg) => !done(tg) && !s.told.has(tg.id) && s.shots.some((sh) => sh.aim === tg.id);   // a shot on its way (either hero's) still counts
    const slipping = (tg) => tg.born <= s.t && left(tg) <= 0 && !done(tg) && !s.told.has(tg.id) && tg.born < goldAt();
    // The golden padlock: half a second after the last one opens it drops in and bounces, then sways from side to side.
    const GOLD = cfg.gold || [96, 120];
    const goldSpot = () => {
      const u = s.t - goldAt() - 0.5, f = clamp(u / 0.7, 0, 1), fall = f < 0.75 ? (f / 0.75) ** 2 : 1 - 0.1 * Math.sin((f - 0.75) / 0.25 * Math.PI);
      return { x: GOLD[0] + Math.sin(Math.max(0, u - 0.7) * 1.3) * 28, y: -30 + (GOLD[1] + 30) * fall };
    };
    const goldUp = () => !!s.gold && s.t >= s.gold.at + 1.2;
    const spotOf = (aim) => (aim === 'gold' ? goldSpot() : { x: tx(targets[aim]), y: targets[aim].y });
    const pickAt = () => (sc.pickup && !live.picked && s.t > 2 ? { x: W + 12 - (((s.t - 2) * 24) % (W + 24)), y: 64 + Math.sin(s.t * 3) * 6 } : null);   // drifts across until it is hit

    // The padlock from the sheet, recoloured once its picture is in: each kid's in their own colour (dark to light, by
    // how light each pixel is), a white one to flash with, and the gold one as it is drawn. A light rim round each,
    // so it stands out on the dark sofa and the pale wall alike.
    const arts = {}, RIM = 3; let sheet = null;
    function lockArt(key) {
      if (arts[key]) return arts[key];
      const sp = K.sprites.prague; if (!sp || !K.has('prague', 'padlock')) return null;
      if (!sheet) { sheet = new Image(); sheet.src = K.asset(`assets/sprites/${sp.file}`); }
      if (!sheet.complete || !sheet.naturalWidth) return null;
      const cw = sp.w + 2 * RIM, ch = sp.h + 2 * RIM, c = document.createElement('canvas'); c.width = cw; c.height = ch;
      const g = c.getContext('2d'), ramp = RAMP[key];
      g.drawImage(sheet, sp.poses.padlock[0] * sp.w, 0, sp.w, sp.h, RIM, RIM, sp.w, sp.h);
      const d = g.getImageData(0, 0, cw, ch), p = d.data, solid = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && p[(y * cw + x) * 4 + 3] === 255;
      if (ramp) for (let i = 0; i < p.length; i += 4) {
        if (!p[i + 3]) continue;
        const l = (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / 255, hex = ramp[l < 0.25 ? 0 : l < 0.45 ? 1 : l < 0.62 ? 2 : l < 0.78 ? 3 : 4];
        for (let k = 0; k < 3; k++) p[i + k] = parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16);
      }
      const rim = [];
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (!solid(x, y) && [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, -1], [-1, 1], [1, 1]].some(([a, b]) => solid(x + a, y + b))) rim.push((y * cw + x) * 4);
      for (const i of rim) p.set([255, 248, 231, 255], i);
      g.putImageData(d, 0, 0);
      return (arts[key] = c);
    }
    // A padlock with its middle at (x, y), `k` its size; `lift`: how far its shackle has sprung up (on the sheet the
    // shackle is above row 30, the middle at row 36). Placed on the canvas's own pixels, which are half the picture's.
    const half = (v) => Math.round(v * 2) / 2;
    function drawLock(key, x, y, k, lift) {
      const art = lockArt(key), CUT = 30 + RIM, MID = 36 + RIM;
      if (!art) {                                                                          // no picture (yet): a stand-in padlock, in the colour
        const c = RAMP[key] ? RAMP[key][2] : '#E6B340', h = Math.round(k / 0.36 * 8);
        rect(x - h * 0.6, y - h * 1.6 - (lift || 0), h * 1.2, h, '#7A5320'); rect(x - h, y - h * 0.7, h * 2, h * 1.6, '#7A5320'); rect(x - h + 1, y - h * 0.7 + 1, h * 2 - 2, h * 1.6 - 2, c);
        return;
      }
      const x0 = half(x - art.width / 2 * k), top = half(y - MID * k), cut = half(y + (CUT - MID) * k), bottom = half(y + (art.height - MID) * k), w = half(art.width * k), up = Math.round(lift || 0);
      ctx.drawImage(art, 0, 0, art.width, CUT, x0, top - up, w, cut - top);
      ctx.drawImage(art, 0, CUT, art.width, art.height - CUT, x0, cut, w, bottom - cut);
    }
    const disc = (x, y, r, c) => { for (let dy = -r; dy < r; dy++) { const w = Math.round(Math.sqrt(r * r - (dy + 0.5) ** 2)); rect(x - w, y + dy, 2 * w, 1, c); } };
    // Whose padlock it is: the owner's face on it, like a sticker, ringed in their colour.
    const heads = {};
    function badge(w, x, y) {
      const c = K.sprites[w] && K.sprites[w].faces;
      disc(x, y, 6, COLOUR[w]); disc(x, y, 5, '#FFF8E7');
      if (!c) return;
      const img = heads[w] || (heads[w] = Object.assign(new Image(), { src: K.asset(`assets/sprites/${c.file}`) }));
      if (!img.complete || !img.naturalWidth) return;
      const k = 10 / Math.max(c.w, c.h);
      ctx.drawImage(img, 3 * c.w, 0, c.w, c.h, half(x - c.w * k / 2), half(y - c.h * k / 2), half(c.w * k), half(c.h * k));
    }
    // The colour of whoever stands there: a patch of it on the floor round their feet.
    function floor(x, c) {
      [12, 17, 19, 19, 17, 12].forEach((w, i) => rect(x - w, GY - 3 + i, 2 * w, 1, INK));
      [10, 16, 18, 16, 10].forEach((w, i) => rect(x - w, GY - 2 + i, 2 * w, 1, c));
    }
    // Four corners closing in on what a shot is going for, or opening out where a tap found nothing.
    function corners(x, y, rx, ry, c) {
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const cx = Math.round(x + sx * rx), cy = Math.round(y + sy * ry);
        rect(sx < 0 ? cx + 1 : cx - 3, cy + 1, 4, 1, INK); rect(cx + 1, sy < 0 ? cy + 1 : cy - 3, 1, 4, INK);
        rect(sx < 0 ? cx : cx - 4, cy, 4, 1, c); rect(cx, sy < 0 ? cy : cy - 4, 1, 4, c);
      }
    }
    // An arrow pointing down at (x, y): what to tap.
    function arrow(x, y, c) {
      x = Math.round(x); y = Math.round(y);
      rect(x - 3, y - 11, 7, 6, INK); for (let i = 0; i < 5; i++) rect(x - 5 + i, y - 6 + i, 11 - 2 * i, 1, INK);
      rect(x - 2, y - 10, 5, 5, c); for (let i = 0; i < 4; i++) rect(x - 4 + i, y - 6 + i, 9 - 2 * i, 1, c);
    }
    // A burst of sparks from (x, y), from the moment `at`.
    function burst(x, y, c, at = s.t, n = 6) {
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + 0.4, v = 55 + (k % 3) * 20; s.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 25, at, c: k % 2 ? '#FFD43A' : c }); }
    }
    // A padlock opens: a white flash, its shackle springs up, then it drops, with sparks in the colour of whoever opened it.
    function open(tg, by, delay = 0) {
      s.open.add(tg.id);
      const x = tx(tg), y = tg.y;
      s.drops.push({ x, y, at: s.t + delay, vx: ((tg.id % 3) - 1) * 16, key: ownerOf(tg) });
      burst(x, y, COLOUR[by], s.t + delay);
    }
    const puff = (x, y) => s.pops.push({ x, y, at: s.t, kind: 'dust' });
    // Opened by the partner (their shot landing here, or the room saying so, whichever comes first).
    function theyOpened(tg) {
      open(tg, mate()); if (go === Infinity) goFrom(s.t);
      if (sn.two && own(tg)) say(`${face(mate(), 3, 0.6)} ${heroName(mate())} ti ${mate() === 'kel' ? 'pomohla' : 'pomohl'}!`, 1.6);
    }
    // Opened by one's own shot: the room counts it. Every fifth in a row is cheered; saving the partner's is said so.
    function opened(tg, kind) {
      const x = tx(tg), saved = !own(tg);
      open(tg, who); s.mine++; s.streak++; if (go === Infinity) goFrom(s.t);
      s.pops.push({ x, y: tg.y, at: s.t, kind });
      Net.send({ type: 'ev', e: 'hit', id: tg.id, at: s.t }); beep(780, 1040);                // when: the first one sets the others going
      plus(saved ? 'Zachráněno!' : '+1', clamp(x, saved ? 34 : 12, W - (saved ? 34 : 12)), Math.max(34, tg.y - 12));   // clear of the bar at the top
      if (s.mine === 1 && !saved && s.tipUntil === Infinity) say('', 0);                  // the first advice has done its job
      if (s.streak % 5 === 0) cheer({ 5: 'Pět za sebou!', 10: 'Deset za sebou!', 15: 'Patnáct za sebou!' }[s.streak] || 'Paráda!');
    }
    // One got away: a puff, a heart rising out of it, and the picture jolts.
    function gone(tg) { s.pops.push({ x: tx(tg), y: tg.y, at: s.t, kind: 'gone' }); beep(200, 150); s.streak = 0; s.quake = s.t; }
    // The golden padlock is hit, by this hero or (as this phone sees it) the other one; `at`: when that shot was thrown.
    function goldHit(by, real, at) {
      const p = goldSpot();
      s.gold.hit = s.t; burst(p.x, p.y, COLOUR[by], s.t, 8);
      if (by !== who) { s.gold.mate = Math.max(s.gold.mate, at); return beep(660, 880); }
      s.gold.mine = at; s.gold.n++; beep(880, 1175);
      plus(sn.two ? '+1' : `${s.gold.n}`, clamp(p.x, 12, W - 12), p.y - 22);
      if (real && !s.over) Net.send({ type: 'ev', e: 'gold', at });                          // when it was thrown, by the shared clock: the room checks the two seconds
    }
    // Enough are open: whatever is still up springs open by itself, one after another, and the golden padlock comes.
    function startGold(at) {
      s.gold = { at, mine: -9, mate: -9, hit: -9, n: 0, lift: 0 };
      let k = 0;
      for (const tg of targets) { if (tg.born > s.t) break; if (!done(tg) && !s.told.has(tg.id)) open(tg, ownerOf(tg), 0.1 + 0.08 * k++); }
      cheer('Zlatý zámek!'); beep(523, 659, 784, 1047);
      say(sn.two ? 'Trefte ho oba naráz!' : 'Trefuj! Ještě třikrát.', 0);
    }

    // One shot from `from`: right at a padlock (`aim`: its id, or 'gold'), following it as it sways until it lands
    // on it; or, with nothing near the finger, towards (x, y) and on. Only one's own shots open anything. It is
    // thrown now (`at`) but leaves the hand `delay` later (`go`), after the wind-up (the bunny after the swing too).
    function fire(w, from, x, y, real, star, aim, delay = 0) {
      const dx = x - from.x, dy = y - from.y, back = live.item === 'boomerang', d = Math.hypot(dx, dy) || 1;
      const kind = w === 'ken' ? 'puck' : star ? 'star' : 'bunny', go = s.t + delay, sh = { kind, w, real, from, x: from.x, y: from.y, at: s.t, go };
      if (aim !== null && !back) {                                                        // the bunny goes in an arc, the rest straight
        const T = kind === 'bunny' ? Math.max(0.4, Math.abs(dx) / 170) : Math.max(0.25, d / (kind === 'puck' ? 300 : 260));
        Object.assign(sh, { aim, vx: dx, T, arc: kind === 'bunny' ? G * T * T / 2 : 0 });
      } else if (kind !== 'bunny' || back) {                                              // straight and fast; with the boomerang it turns round and comes home
        const v = kind === 'puck' ? 280 : 250;
        Object.assign(sh, { aim: null, vx: dx / d * v, vy: dy / d * v, g: 0, r: 12, turn: back ? go + Math.max(0.35, d / v + 0.12) : 0 });
      } else { const T = Math.max(0.4, Math.abs(dx) / 170); Object.assign(sh, { aim: null, vx: dx / T, vy: (dy - 0.5 * G * T * T) / T, g: G, r: 13 }); }
      s.shots.push(sh);
      if (kind === 'puck') heroOf(w).rel = go;                                            // the puck waiting at the blade goes with it
      return sh;
    }
    function throwAt(x, y, aim) {
      const star = who === 'kel' && s.thrown++ % 2 === 1;                                 // Kellyn takes turns: bunny, star, bunny, star
      const delay = swing(ME, star, aim === 'gold');
      ME.act.shot = fire(who, hand(ME, star), x, y, true, star, aim, delay);
      Net.send({ type: 'fx', k: 'shot', x, y, star, aim });                               // the other device shows it flying to the same padlock, from where this hero stands there
    }
    // A shot goes the moment the finger lands: it sounds, the hero swings, and corners close in on the padlock.
    function shoot(x, y, aim, cool) {
      throwAt(x, y, aim);
      if (live.item === 'drumstick') s.again = { at: s.t + 0.13, x: x + 7, y: y - 7 };       // the drumstick's second beat, a little to one side
      s.cool = cool; beep(who === 'ken' ? 330 : 660);
      s.marks.push({ x, y, at: s.t, aim });
    }
    // A tap goes for the nearest padlock this hero may shoot (their own, or the partner's while it blinks), or the
    // golden one. The partner's other padlocks only give a shake: that one is theirs. A tap on nothing throws there.
    // A padlock with a shot already on its way (from either of them) gets the marks again, not a second shot.
    // A tap while the hero is still swinging (`later`) is answered at once, with a tick and the marks on what it went
    // for; its shot goes the moment the swing is over (see update).
    function tap(x, y, later) {
      const wait = (aim) => { s.next = { x, y, aim }; s.marks.push({ x, y, at: s.t, aim }); beep(1320); windUp(ME); };
      if (s.gold) {
        const p = goldSpot(), on = goldUp() && Math.hypot(p.x - x, p.y - y) < 28;
        if (later) return wait(on ? 'gold' : null);
        return on ? shoot(p.x, p.y, 'gold', 0.25) : shoot(x, y, null, 0.5);
      }
      const near = (ok) => targets.filter((tg) => tg.born <= s.t && up(tg) && ok(tg)).map((tg) => ({ tg, d: Math.hypot(tx(tg) - x, tg.y - y) })).filter((n) => n.d < REACH).sort((a, b) => a.d - b.d)[0];
      const flying = (tg) => s.shots.some((sh) => sh.aim === tg.id);
      const aim = near((tg) => mayHit(tg) && !flying(tg)), already = !aim && near(mayHit), theirs = !aim && !already && near((tg) => !mayHit(tg));
      if (already) { s.marks.push({ x, y, at: s.t, aim: already.tg.id }); dud(ME); return beep(990); }   // a shot is on its way to that one already
      if (theirs) {
        s.nudge[theirs.tg.id] = s.t; beep(196, 165);
        if (!busy(ME)) ME.act = { kind: 'shrug', at: s.t }; else if (ME.act.star && !ME.act.landed) ME.act.hop = s.t;   // not mine: a shrug (a swing goes on; holding the star out, a hop)
        if (!busy(PAL)) PAL.act = { kind: 'mine', at: s.t };                              // on the right, the partner hops ('mine!')
        return say(`${face(mate(), 3, 0.6)} Ten je ${mate() === 'kel' ? 'Kellynin' : 'Kendrickův'}.`, 1.4);
      }
      if (later) return wait(aim ? aim.tg.id : null);
      if (aim) shoot(tx(aim.tg), aim.tg.y, aim.tg.id, 0.25); else shoot(x, y, null, 0.5);
    }
    // An aimed shot arrives: its padlock opens, if it is still there to open.
    function land(sh) {
      sh.dead = true;
      if (sh.aim === 'gold') { if (s.gold && (!s.over || !sh.real)) goldHit(sh.real ? who : mate(), sh.real, sh.at); return; }
      const tg = targets[sh.aim];
      if (done(tg) || s.told.has(tg.id)) return puff(sh.x, sh.y);                          // gone already, or opened
      if (!sh.real) { theyOpened(tg); s.pops.push({ x: sh.x, y: sh.y, at: s.t, kind: sh.kind }); return; }   // the partner's: their phone tells the room
      if (!s.over) opened(tg, sh.kind);
    }
    // Where to look: an arrow over the padlock to shoot next. At the start, after a while without a tap, over one's
    // own padlock while it blinks, then over the partner's while it blinks (now it can be saved), and over the golden one.
    function pointer() {
      if (s.over) return null;
      if (s.gold) return goldUp() && s.t - s.gold.mine > 0.4 ? goldSpot() : null;
      const ups = targets.filter((tg) => tg.born <= s.t && up(tg) && !coming(tg)), soon = (a, b) => left(a) - left(b);
      const hurry = ups.filter((tg) => own(tg) && left(tg) < BLINK).sort(soon)[0];
      if (hurry) return { x: tx(hurry), y: hurry.y };
      const save = ups.filter(helpable).sort(soon)[0];
      if (save) {
        if (!s.helped) { s.helped = true; say(`${face(mate(), 3, 0.6)} Bliká! Pomoz ${mate() === 'kel' ? 'jí' : 'mu'}!`, 1.8); }
        return { x: tx(save), y: save.y };
      }
      if (s.mine > 0 && s.t - s.tapAt < 3) return null;
      const next = ups.filter(own).sort((a, b) => left(a) - left(b))[0];
      return next && s.t - next.born > 0.3 ? { x: tx(next), y: next.y } : null;
    }

    // ---- acting it out, on both phones (the partner's shots come as fx) ----
    // A shot: Kendrick winds up (crouched), swings (the puck leaves the blade 50 ms after the press), follows through
    // with a lunge, a swoosh and dust, and settles back; at the golden padlock he jumps into it. Kellyn lifts the bunny
    // back, swings and lets go at the end of the swing, 120 ms after the press, and waits arm out until it hops back
    // into her hands; every second throw is a star, held up with the bunny sitting at her feet, thrown, and the bunny
    // picked up again after (a bunny thrown before that picks it up first). A press while a shot is still going starts
    // the next one at its swing (no wind-up), so fast tapping keeps up.
    const LEN = (a) => (a.w === 'ken' ? (a.gold ? 0.41 : 0.44) : a.star ? (a.landed ? a.landed - a.at + 0.08 : 9) : 0.36);
    const busy = (h) => !!h.act && h.act.kind === 'shot' && (h.act.hold || h.act.again || s.t - h.act.at < LEN(h.act));
    const nextStar = (h) => h.w === 'kel' && (h === ME ? s.thrown % 2 === 1 : h.star);
    const away = (h, but) => h.w === 'kel' && (s.shots.some((sh) => sh.w === h.w && sh.kind === 'bunny' && sh !== but) || s.backs.some((b) => b.w === h.w));   // her bunny in the air, or on its way back
    // Her bunny sitting at her feet: while she throws a star (until she picks it up after), or as she reaches down for it.
    const starOn = (h) => { const a = h.act; return !!a && a.kind === 'shot' && a.star && !a.hold && !(a.landed && s.t - a.landed >= 0.08); };
    const sits = (h) => h.w === 'kel' && !away(h) && (starOn(h) || (!!h.act && h.act.kind === 'shot' && !!h.act.hold && !!h.act.scoop));
    const padUp = (h) => { if (s.gold) return goldUp(); for (const tg of targets) { if (tg.born > s.t) break; if (up(tg) && (h === ME ? mayHit(tg) : ownerOf(tg) === h.w)) return true; } return false; };
    const resting = (h) => s.t - h.press > 3 && !padUp(h);                                 // nothing to shoot and no press for 3 s: at rest
    function swing(h, star, gold) {                                                       // a shot starts; how long until it leaves the hand
      const scoop = h.w === 'kel' && !star && sits(h), quick = busy(h) && !(scoop && !h.act.hold);   // (her bunny at her feet: picked up first)
      h.act = { kind: 'shot', w: h.w, star, gold: gold && h.w === 'ken', scoop, at: s.t - (quick ? REL[h.w] : 0) }; h.press = s.t;
      return (quick ? 0 : REL[h.w]) + (h.w === 'kel' && !star ? SWUNG : 0);
    }
    // Pressed while the shot before is still going (the next goes when the swing is over, see update): wound up again
    // at once and held there when the next is due soon; while the stick (or the bunny) is still going through, or the
    // next is a while off, the swing plays on and the wind-up comes just before it.
    const STRIKE = 0.15;
    const held = (h) => ({ kind: 'shot', w: h.w, star: nextStar(h), at: s.t, hold: true, scoop: !nextStar(h) && sits(h) });
    function windUp(h) {
      const a = h.act, t = a ? s.t - a.at : 9;
      h.press = s.t;
      if (a && a.kind === 'shot' && !a.hold && (t < REL[h.w] + STRIKE || s.cool > REL[h.w] + 0.1)) { a.again = true; return; }
      if (!a || !a.hold) h.act = held(h);
    }
    // A tap that fires nothing (a shot is on its way there already): Kendrick dips, dust at the blade; Kellyn hops, arm
    // out. In the middle of a strike the strike goes on (Kendrick's dust still comes); her arm stays out after a star.
    function dud(h) {
      const a = h.act, shot = a && a.kind === 'shot' && !a.hold; h.press = s.t;
      if (h.w === 'ken') puff(h.x + h.dir * 28, GY - 2);
      if (shot && a.star && !a.landed) a.hop = s.t;
      else if (!(shot && s.t - a.at < REL[h.w] + STRIKE)) h.act = { kind: 'dud', at: s.t };
    }
    // What a hero looks like now: the pose and its frame, moved (dx forward, dy down) or squashed about the feet, and
    // what else is drawn: the gear at the feet, Kellyn's star in her hand, the swoosh of the stick, the bunny bobbing,
    // Kendrick breathing (all above the waist 1 px down), the bunny on its way from her feet into her hands (`pick`).
    function look(h) {
      const w = h.w, kel = w === 'kel', a = h.act, e = a ? s.t - a.at : 9, out = kel && away(h), star = nextStar(h);
      const L = { pose: 'aim', f: 0, dx: 0, dy: 0, sx: 0, sy: 0, feet: false, star: -1, swoosh: -1, jiggle: false, breath: false, pick: -1 };
      const THROW = K.pose(w, 'throw', 'shoot'), SWING = K.pose(w, 'swing', 'shoot'), DIP = { sx: 1.02, sy: 0.98 };
      const PICK = (u) => ({ ...L, ...(K.has(w, 'heave') ? { pose: 'heave', f: K.frame(0) } : { pose: 'jump', dy: 2 }), pick: clamp(u, 0, 1) });   // down for the bunny at her feet
      if (s.over && s.lost) return { ...L, pose: 'dizzy', feet: !out };
      if (s.over) return { ...L, pose: 'cheer', feet: !out, dy: -Math.round(4 * Math.max(0, Math.sin(((s.t - s.wonAt) * 2 + (h === ME ? 0 : 0.5)) * Math.PI * 2))) };   // hopping for joy, the two in turn
      if (a && a.kind === 'shot') {
        const t = a.hold ? REL[w] - 0.001 : e, tense = a.hold && e > 0.12 && (Math.floor(e / 0.1) & 1) === 1;   // waiting to go again: wound up (a long wait: tensing, 1 px)
        if (!kel) {
          if (t < 0.05) return { ...L, dx: -2, ...(tense ? { sx: 1.08, sy: 0.92 } : { sx: 1.06, sy: 0.94 }) };   // wound up, crouched
          if (a.gold) {
            if (t < 0.35) return { ...L, pose: K.pose(w, 'airgear', 'shoot'), f: K.frame(1), dy: -Math.round(6 * Math.sin(((t - 0.05) / 0.3) * Math.PI)) };   // a jump shot
            if (t < 0.41) return { ...L, sx: 1.08, sy: 0.92 };                                     // and down, squashed
          } else {
            if (t < 0.11) return { ...L, pose: SWING };
            if (t < 0.36) { const u = (t - 0.11) / 0.25; return { ...L, pose: 'shoot', dx: Math.round(3 * (1 - u) * (1 - u)), swoosh: t < 0.19 ? (t - 0.11) / 0.08 : -1 }; }
            if (t < 0.44) return { ...L, ...(t > 0.38 && t < 0.42 ? DIP : {}) };                    // back to the wind-up, with a bob
          }
        } else if (a.star) {
          if (t < 0.06) return { ...L, pose: THROW, f: K.frame(0), dx: -1, star: 0, feet: !out, ...(tense ? DIP : {}) };   // the star held up, a little back
          if (!a.landed) return { ...L, pose: THROW, f: K.frame(1), feet: !out, dy: s.t - (a.hop ?? -9) < 0.12 ? -1 : 0 };   // thrown, the arm out until it lands
          if (s.t - a.landed < 0.08 && !out) return PICK((s.t - a.landed) / 0.08);                // the bunny picked up
        } else {
          const bare = away(h, a.shot);                                                            // (her bunny still out: thrown empty-handed)
          if (t < 0.06) return a.scoop ? PICK((a.hold ? e : t) / 0.06) : { ...L, pose: bare ? 'shoot' : 'aim', dx: -2, ...(a.hold ? (tense ? DIP : {}) : { sx: 1, sy: 1.04 }) };   // the bunny lifted back, stretching up (or picked up first)
          if (t < 0.12) return { ...L, pose: bare ? 'shoot' : SWING };
          if (t < 0.36) { const u = (t - 0.12) / 0.24; return { ...L, pose: 'shoot', dx: Math.round(2 * (1 - u) * (1 - u)) }; }
        }
      }
      if (a && a.kind === 'dud' && e < 0.12) {
        if (!kel) return { ...L, ...DIP };
        if (out) return { ...L, pose: 'shoot', dy: -1 };
        return star ? { ...L, pose: THROW, f: K.frame(1), dy: -1, star: 1, feet: true } : { ...L, pose: SWING, dy: -1 };
      }
      if (a && a.kind === 'shrug' && e < 0.3) return K.has(w, 'shrug') ? { ...L, pose: 'shrug', feet: !out } : { ...L, dx: Math.floor(e * 20) % 2 ? 1 : -1 };
      if (a && a.kind === 'mine' && e < 0.25) return { ...L, pose: 'cheer', feet: !out, dy: -Math.round(3 * Math.sin((e / 0.25) * Math.PI)) };
      if (a && a.kind === 'ready' && e < 0.22) return e < 0.16 ? { ...L, dy: -Math.round(3 * Math.sin((e / 0.16) * Math.PI)) } : { ...L, sx: 1.08, sy: 0.92 };   // 'ready!': a hop
      if (kel && s.t - h.pick < 0.08 && !out) return PICK((s.t - h.pick) / 0.08);              // her bunny back at her feet: picked up
      if (kel && s.t - h.caught < 0.08) return { ...L, ...DIP, pose: K.pose(w, 'idle', 'aim'), f: K.frame(0) };   // caught, and hugged
      if (out) return { ...L, pose: 'shoot', ...(Math.floor(s.t / 0.25) & 1 ? DIP : {}) };     // arm out, waiting for the bunny to come back
      const clock = s.age + (h === ME ? 0 : 0.37);                                              // (this phone's own clock, never below 0; the two not in step)
      if (resting(h)) return { ...L, pose: K.pose(w, 'idle', 'aim'), f: K.loop(clock, 1.5) };   // resting, breathing
      if (star) return { ...L, pose: THROW, f: K.frame(0), star: 0, feet: true };               // a star next: held up, the bunny sat down at her feet
      return { ...L, jiggle: kel && (Math.floor(s.t / 0.4) & 1) === 1, breath: !kel && (Math.floor(clock * 1.5) & 1) === 1 };   // ready: wound up (her bunny bobbing on its ears; he breathes)
    }
    // Kendrick's next puck, lying where the blade comes down (resting, just ahead of it): gone as it is struck, and a
    // new one slides in from behind.
    function waiting(h, idle) {
      const u = s.t - h.rel, to = idle ? 20 : 28; if (!K.has('things', 'puck') || (u >= 0 && u < 0.05)) return;
      const k = u >= 0.05 && u < 0.2 ? 1 - (1 - (u - 0.05) / 0.15) ** 2 : 1;
      K.figure('things', h.x + h.dir * Math.round(-2 + (to + 2) * k), GY + 1, 'puck', 0, h.dir < 0, 0.3);
    }
    const SWOOSH = [[4, -7], [8, -4], [12, -2], [16, -2], [20, -3], [24, -5]];               // along the blade's path on the floor, its tail first
    function drawHero(h) {
      const L = look(h), w = h.w, flip = h.dir < 0, x = h.x + h.dir * L.dx, y = GY + L.dy;
      if (L.feet) { if (w === 'ken') gearAtFeet(w, x, GY, flip); else if (K.has('things', 'bunny')) K.figure('things', x + h.dir * FEET, GY, 'bunny', 0, flip, 0.4); }
      if (w === 'ken') waiting(h, L.pose === 'idle');
      if (L.sx) { ctx.save(); ctx.translate(x, y); ctx.scale(L.sx, L.sy); K.hero(w, 0, 0, L.pose, L.f, flip); ctx.restore(); }
      else if (L.breath) for (const top of [0, 1]) {                                       // a breath: all above the waist drawn 1 px down
        ctx.save(); ctx.beginPath(); ctx.rect(x - 40, top ? y - 80 : y - 22, 80, top ? 58 : 30); ctx.clip();
        K.hero(w, x, y + top, L.pose, L.f, flip); ctx.restore();
      }
      else if (!L.jiggle) K.hero(w, x, y, L.pose, L.f, flip);
      else for (const up of [0, 1]) {                                                      // her bunny bobs on its ears: the box round it drawn 1 px up
        ctx.save(); ctx.beginPath(); if (!up) ctx.rect(-8, -8, W + 16, H + 16); ctx.rect(x + (flip ? 6 : -20), y - 32, 14, 18); ctx.clip('evenodd');
        K.hero(w, x, y - up, L.pose, L.f, flip); ctx.restore();
      }
      if (L.pick >= 0 && K.has('things', 'bunny')) {                                         // from where it sat into her hands, in the first two thirds
        const p = K.hand(w, L.pose, 0, flip), u = Math.min(1, L.pick * 1.5), sat = h.dir * FEET;
        K.figure('things', x + Math.round(sat + (p.x - sat) * u), GY - Math.round(2 * u), 'bunny', 0, flip, 0.4);
      }
      if (L.star >= 0 && K.sprites.star) { const p = K.hand(w, L.pose, L.star, flip); K.prop(K.sprites.star, x + p.x, y + p.y + 4, Math.floor(s.t * 10) % 2); }
      if (L.swoosh >= 0) SWOOSH.forEach(([px, py], i) => { if (L.swoosh < 0.5 || i >= 3) rect(x + h.dir * px - (flip ? 3 : 0), y + py, 3, 1, '#FFFFFF'); });
    }
    // Where Kellyn's bunny hops back to: the hand she holds out in front as she waits (she hugs it as she catches it),
    // or down at her feet when a star is next or on its way (or it is over); which of the two is settled as it sets off.
    function nest(h, feet) {
      if (feet || s.over) return { x: h.x + h.dir * FEET, y: GY - 7 };
      const p = K.hand('kel', 'shoot', 0, h.dir < 0); return { x: h.x + p.x, y: GY + p.y };
    }
    // Where a shot was a moment ago (`at`), for the star's sparkle trail; nowhere before it left the hand.
    function trail(sh, at) {
      if (at < sh.go) return null;
      if (!sh.T) return { x: sh.x - sh.vx * (s.t - at), y: sh.y - sh.vy * (s.t - at) };
      const u = clamp((at - sh.go) / sh.T, 0, 1), q = spotOf(sh.aim);
      return { x: sh.from.x + (q.x - sh.from.x) * u, y: sh.from.y + (q.y - sh.from.y) * u - sh.arc * u * (1 - u) };
    }

    const api = {
      s, kind: 'shoot', spot: (tg) => (tg.id === 'gold' ? goldSpot() : { x: tx(tg), y: tg.y }), pickAt,
      live: () => (s.gold ? (goldUp() && !s.over ? [{ id: 'gold', born: s.gold.at + 1.2 }] : []) : targets.filter((tg) => up(tg) && mayHit(tg))),
      sync(n) {
        live = n;
        for (const id of n.hit.slice(s.seen)) {                                           // opened on the other phone: they open here too
          const tg = targets[id]; if (tg && !s.open.has(id)) theyOpened(tg);
        }
        s.seen = n.hit.length;
        if (n.go !== null && n.go !== undefined) goFrom(n.go);                            // the room's word on when the first one opened
        for (const id of n.missed) if (!s.told.has(id) && targets[id]) { s.told.add(id); gone(targets[id]); }   // the other phone saw it go first
        if (n.gold && !s.gold) startGold(n.gold.at);
        if (s.gold && n.gold && n.gold[mate()] !== undefined && n.gold[mate()] > s.gold.mate) s.gold.mate = n.gold[mate()];
        paint();
        if (live.item && !s.said) { s.said = true; say(esc(WORLD.items[live.item].shot), 2.5); }
      },
      fx(m) {
        if (m.k !== 'shot') return;
        const aim = (m.aim === 'gold' && s.gold) || (Number.isInteger(m.aim) && targets[m.aim]) ? m.aim : null;   // (the golden one may not be here yet)
        const star = !!m.star, delay = swing(PAL, star, m.aim === 'gold');                  // the partner swings here too, the same way
        PAL.act.shot = fire(mate(), hand(PAL, star), +m.x || 0, +m.y || 0, false, star, aim, delay);
        if (PAL.w === 'kel') PAL.star = !star;                                              // she takes turns: after a star a bunny, and back
      },
      over(won) {
        s.over = true; s.lost = !won; s.wonAt = s.t; paint();
        const end = () => view.end(won, won ? 'Trefa!' : `Uteklo ${sn.two ? 'vám' : 'ti'} jich moc.`, won ? 'Cesta je volná.' : `Zkus${sn.two ? 'te' : ''} to ještě jednou.`);
        if (!won) return end();
        if (s.gold) { const p = goldSpot(); s.gold.won = s.t; burst(p.x, p.y, COLOUR.ken, s.t, 8); burst(p.x, p.y, COLOUR.kel, s.t + 0.06, 8); burst(p.x, p.y, '#FFD43A', s.t + 0.12, 10); }
        cheer('Otevřeno!'); say('', 0);
        setTimeout(() => { if (K.scene && K.scene.act === api) end(); }, 1300);         // the golden padlock opens and falls first
      },
      down(x, y) {
        if (s.over || y < 22) return;
        ME.press = s.t;
        if (s.t < 0) { s.marks.push({ x, y, at: s.t, aim: null }); ME.act = { kind: 'ready', at: s.t }; return beep(196); }   // not yet: 2, 1, Start! (a hop: ready!)
        s.tapAt = s.t;
        tap(x, y, s.cool > 0);
      },
      update(dt) {
        s.t = clock(live); s.cool -= dt; s.age += dt;
        if (s.tipUntil < s.t) say('', 0);
        if (!s.over && s.next && s.cool <= 0) {                                           // the swing is over: the tap made during it goes, at the padlock it was meant
          const n = s.next, tg = Number.isInteger(n.aim) && targets[n.aim]; s.next = null;  // for, even one that has only just begun to slip away
          if (tg && !done(tg) && !s.told.has(tg.id) && !coming(tg) && left(tg) > -0.2) shoot(tx(tg), tg.y, tg.id, 0.25); else tap(n.x, n.y);
        }
        if (!s.over && s.again && s.t >= s.again.at) { throwAt(s.again.x, s.again.y, null); s.again = null; }
        const p = pickAt();
        for (const sh of s.shots) {
          if (sh.T) {                                                                       // aimed: it lands on its padlock wherever it has swayed to
            const u = clamp((s.t - sh.go) / sh.T, 0, 1), q = spotOf(sh.aim);
            sh.x = sh.from.x + (q.x - sh.from.x) * u; sh.y = sh.from.y + (q.y - sh.from.y) * u - sh.arc * u * (1 - u);
            if (u >= 1) land(sh);
            continue;
          }
          if (s.t < sh.go) continue;                                                        // still in the hand
          sh.x += sh.vx * dt; sh.vy += sh.g * dt; sh.y += sh.vy * dt;
          if (sh.turn && s.t >= sh.turn) { sh.vx = -sh.vx; sh.vy = -sh.vy; sh.turn = 0; sh.home = true; }
          if (sh.home && (sh.vx < 0 ? sh.x <= sh.from.x : sh.x >= sh.from.x)) sh.dead = true;
          if (sh.real && p && !s.asked && Math.hypot(p.x - sh.x, p.y - sh.y) < sh.r + 4) { s.asked = true; beep(660, 880, 1100); Net.send({ type: 'ev', e: 'pick' }); }
          if (sh.real && !s.over && !s.gold) for (const tg of targets) {                    // a shot thrown at nothing may still hit something on its way
            if (tg.born > s.t) break;
            if (!up(tg) || !mayHit(tg) || Math.hypot(tx(tg) - sh.x, tg.y - sh.y) >= sh.r) continue;
            opened(tg, sh.kind);
            if (!sh.turn && !sh.home) sh.dead = true;                                       // a boomerang shot carries on through
            break;
          }
          if (sh.x < -10 || sh.x > W + 10 || sh.y < 10 || sh.y > H + 10) { if (sh.turn) sh.turn = s.t; else sh.dead = true; }
        }
        for (const sh of s.shots) if (sh.dead && sh.kind === 'bunny') {                   // the bunny hops back: into her hands, or (a star next or on its way) to her feet
          const h = heroOf(sh.w); s.backs.push({ w: sh.w, x: clamp(sh.x, 8, W - 8), y: clamp(sh.y, 40, GY - 8), at: s.t, feet: s.over || nextStar(h) || starOn(h) });
        }
        s.shots = s.shots.filter((sh) => !sh.dead);
        s.backs = s.backs.filter((b) => {                                                  // caught; or sat down at her feet, and picked up unless a star still needs it there
          if (s.t - b.at < 0.35) return true;
          const h = heroOf(b.w); if (!b.feet) h.caught = s.t; else if (!s.over && !nextStar(h) && !starOn(h)) h.pick = s.t;
          return false;
        });
        for (const h of [ME, PAL]) {                                                       // the dust where the stick strikes; the star landed
          const a = h.act; if (!a || a.kind !== 'shot') continue;
          if (h === ME && !s.next && (a.hold || a.again)) { if (a.hold) { h.act = null; continue; } a.again = false; }   // the tap it waited for came to nothing
          if (a.hold) continue;
          if (a.again && s.t - a.at >= REL[h.w] + STRIKE && s.cool <= REL[h.w]) { h.act = held(h); continue; }   // pressed during the swing: wound up again, just before the next
          if (h.w === 'ken' && !a.gold && !a.dust && s.t - a.at >= 0.11) { a.dust = true; if (h === ME || mateHere()) puff(h.x + h.dir * 28, GY - 2); }
          if (a.star && !a.landed && (!a.shot || a.shot.dead)) a.landed = s.t;
        }
        if (!s.over) for (const tg of targets) {                                           // the ones that got away (slipped off, no shot coming): both devices say so, the room counts each once
          if (tg.born > s.t || tg.born >= goldAt()) break;
          if (left(tg) <= -SLIP && !s.told.has(tg.id) && !done(tg) && !coming(tg)) { s.told.add(tg.id); gone(tg); Net.send({ type: 'ev', e: 'miss', id: tg.id }); }
        }
        if (s.gold) {
          const g = s.gold, mineOn = s.t - g.mine < TOGETHER, mateOn = s.t - g.mate < TOGETHER;
          g.lift += ((sn.two ? 3 * (mineOn + mateOn) : 2 * Math.min(3, g.n)) - g.lift) * Math.min(1, dt * 14);   // each hit lifts the shackle a little
          if (goldUp() && !s.over) {                                                         // the one who has hit it keeps going, so the other's hit is sure to count
            if (sn.two) say(mineOn && !mateOn ? 'Trefuj dál!' : mateOn && !mineOn ? 'Rychle, teď ty!' : 'Trefte ho oba naráz!', 0);
            else say(['Trefuj! Ještě třikrát.', 'Ještě dvakrát!', 'Ještě jednou!', ''][Math.min(3, g.n)], 0);
          }
        }
        s.pops = s.pops.filter((q) => s.t - q.at < (q.kind === 'gone' || q.kind === 'dust' ? 0.7 : 0.15));
        s.drops = s.drops.filter((d) => s.t - d.at < 1);
        s.sparks = s.sparks.filter((k) => s.t - k.at < 0.45);
        s.marks = s.marks.filter((m) => s.t - m.at < 0.25 || (m.aim !== null && s.shots.some((sh) => sh.real && sh.aim === m.aim)));
        paint();
      },
      draw() {
        const jolt = s.t - s.quake < 0.25 ? (Math.floor(s.t * 30) % 2 ? 1 : -1) : 0;      // a padlock got away: the picture jolts
        if (jolt) rect(0, 0, W, H, INK);
        ctx.save(); ctx.translate(jolt, 0);
        K.background(sc.bg, 0, place.look);
        floor(BODY, COLOUR[who]); if (mateHere()) floor(W - BODY, COLOUR[mate()]);
        for (const tg of targets) {
          if (tg.born > s.t) break;
          const away = coming(tg) ? 0 : up(tg) ? -1 : slipping(tg) ? clamp(-left(tg) / SLIP, 0, 1) : -2;
          if (away < -1) continue;
          const pop = clamp((s.t - tg.born) / 0.3, 0, 1), hurry = left(tg) < BLINK, n = s.nudge[tg.id], u = n === undefined ? 1 : s.t - n, a = Math.max(0, away) ** 2;
          // it pops into place; blinks white and rattles before it slips away; shakes when it is the partner's to shoot;
          // out of time, it slips off upwards, shrinking (easing in, so a shot arriving just then still finds it in place)
          const x = Math.round(tx(tg)) + (u < 0.35 ? Math.round(Math.sin(u * 45) * 2) : 0) + (hurry ? (Math.floor(s.t * 16) % 2 ? 1 : -1) : 0), y = Math.round(tg.y - 14 * a);
          drawLock(hurry && Math.floor(s.t * 8) % 2 ? 'white' : ownerOf(tg), x, y, 0.36 * outBack(pop) * (1 - 0.5 * a), 0);
          if (sn.two && pop >= 0.7 && a < 0.3) badge(ownerOf(tg), x + 7, y + 8);
        }
        for (const d of s.drops) {                                                          // opening: flash, the shackle springs up, then down it goes
          const u = s.t - d.at, f = Math.max(0, u - 0.3);
          if (u > 0.85 && Math.floor(u * 20) % 2) continue;
          drawLock(u >= 0 && u < 0.08 ? 'white' : d.key, d.x + d.vx * f, d.y - 30 * f + 320 * f * f, u >= 0 && u < 0.08 ? 0.4 : 0.36, u < 0.08 ? 0 : 5 * outBack(clamp((u - 0.08) / 0.2, 0, 1)));
        }
        if (s.gold && s.t >= s.gold.at + 0.5) {
          const g = s.gold, p = goldSpot(), u = s.t - g.hit, w = g.won === undefined ? -1 : s.t - g.won, f = Math.max(0, w - 0.45);
          const x = Math.round(p.x) + (u < 0.3 ? Math.round(Math.sin(u * 50) * 2 * (1 - u / 0.3)) : 0), y = Math.round(p.y) + (w >= 0 ? Math.round(-20 * f + 320 * f * f) : 0);
          for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + s.t * 1.5, r = 22 + Math.sin(s.t * 4 + k) * 2; if (w < 0 && Math.sin(s.t * 7 + k * 2) > 0) rect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 2, 2, k % 2 ? '#FFF1A8' : '#FFD43A'); }
          drawLock(u < 0.08 ? 'white' : 'gold', x, y, 0.62, w >= 0 ? 9 * outBack(clamp(w / 0.3, 0, 1)) : g.lift);
          if (w < 0 && s.t >= g.at + 1.2) {                                                // under it: who has hit it in the last two seconds (with two), or how many hits so far
            if (sn.two) [who, mate()].forEach((h, i) => {                                   // this hero's on the left, as they stand
              const bx = x - 10 + i * 20, by = y + 28, v = (s.t - (h === who ? g.mine : g.mate)) / TOGETHER;
              badge(h, bx, by);
              rect(bx - 6, by + 8, 12, 3, INK); if (v < 1) rect(bx - 5, by + 9, Math.ceil(10 * (1 - v)), 1, COLOUR[h]);
            });
            else for (let i = 0; i < 3; i++) { rect(x - 13 + i * 9, y + 24, 8, 8, INK); rect(x - 12 + i * 9, y + 25, 6, 6, i < g.n ? '#FFD43A' : '#7A6F6A'); }
          }
        }
        const pk = pickAt(); if (pk) item(sc.pickup, pk.x, pk.y);
        if (live.item) item(live.item, 12, 34);                                             // what they are holding, up in the corner
        if (mateHere()) drawHero(PAL);                                                      // the two of them acting it out (see look)
        drawHero(ME);
        for (const b of s.backs) {                                                          // Kellyn's bunny hopping back to her, low, tumbling
          const h = heroOf(b.w); if ((h === PAL && !mateHere()) || !K.has('things', 'bunnyfly')) continue;
          const u = clamp((s.t - b.at) / 0.35, 0, 1), q = nest(h, b.feet);
          K.figure('things', Math.round(b.x + (q.x - b.x) * u), Math.round(b.y + (q.y - b.y) * u - 40 * u * (1 - u)) + 8, Math.floor(s.t * 6) % 2 ? 'bunnyflip' : 'bunnyfly', 0, q.x < b.x, 0.5);
        }
        for (const sh of s.shots) {
          if (s.t < sh.go) continue;                                                        // still in the hand (see look)
          const x = Math.round(sh.x), y = Math.round(sh.y);
          if (sh.kind === 'puck') { if (K.has('things', 'puckfly')) K.figure('things', x, y + 4, 'puckfly', 0, sh.vx < 0, 0.45); else { rect(x - 4, y - 2, 8, 4, INK); rect(x - 3, y - 2, 6, 1, '#7A6F6A'); } }
          else if (sh.kind === 'star' && K.sprites.star) {                                  // a sparkle trail behind the star
            for (let k = 1; k <= 3; k++) { const p = trail(sh, s.t - 0.03 * k); if (p) rect(Math.round(p.x), Math.round(p.y), 1, 1, ['#FFFFFF', '#FFF1A8', '#FFD43A'][(k + Math.floor(s.t * 12)) % 3]); }
            K.prop(K.sprites.star, x, y + 4, Math.floor(s.t * 10) % 2);
          }
          else if (K.has('things', 'bunnyfly')) K.figure('things', x, y + 8, Math.floor(s.t * 6) % 2 ? 'bunnyflip' : 'bunnyfly', 0, sh.vx < 0, 0.5);   // the bunny tumbles as it flies
          else if (K.sprites.bunny) K.prop(K.sprites.bunny, x, y + 11, Math.floor(s.t * 6) % 2);
          else { rect(x - 5, y - 4, 10, 8, '#D9CFC6'); rect(x - 4, y - 3, 8, 6, '#FFFDF8'); }
        }
        for (const k of s.sparks) {
          const u = s.t - k.at; if (u < 0) continue;
          const sz = u < 0.35 ? 2 : 1;
          rect(Math.round(k.x + k.vx * u * (1 - u)), Math.round(k.y + k.vy * u + 160 * u * u), sz, sz, k.c);
        }
        for (const q of s.pops) {
          const x = Math.round(q.x), y = Math.round(q.y), u = (s.t - q.at) / 0.7;
          if (q.kind === 'gone' || q.kind === 'dust') {                                       // a puff; one that got away leaves a heart rising out of it
            for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, r = 4 + u * 10; rect(Math.round(x + Math.cos(a) * r) - 2, Math.round(y + Math.sin(a) * r) - 2, q.kind === 'gone' ? 4 : 3, q.kind === 'gone' ? 4 : 3, 'rgba(232,220,196,' + (1 - u).toFixed(2) + ')'); }
            if (q.kind === 'gone') { const hy = Math.round(y - 8 - u * 16); rect(x - 4, hy, 3, 3, '#CC2233'); rect(x + 1, hy, 3, 3, '#CC2233'); rect(x - 3, hy + 2, 6, 3, '#CC2233'); rect(x - 1, hy + 5, 2, 2, '#CC2233'); }
            continue;
          }
          const pose = q.kind === 'bunny' ? 'fluff' : 'flash';                              // the moment of the hit
          if (K.has('things', pose)) K.figure('things', x, y + 7, pose, 0, false, 0.45);
          else { rect(x - 9, y - 1, 18, 2, '#FFD43A'); rect(x - 1, y - 9, 2, 18, '#FFD43A'); rect(x - 4, y - 4, 8, 8, '#FFF8E7'); }
        }
        for (const m of s.marks) {                                                          // where each tap went
          const u = s.t - m.at;
          if (m.aim === null) { if (u < 0.25) { const r = 3 + u * 24; corners(m.x, m.y, r, r, COLOUR[who]); } continue; }
          const q = spotOf(m.aim), r = (m.aim === 'gold' ? 18 : 12) - 3 * outBack(clamp(u / 0.15, 0, 1));
          corners(q.x, q.y, r, r * 1.3, COLOUR[who]);
        }
        const next = pointer();
        if (next) arrow(next.x, next.y - (s.gold ? 30 : 13) - Math.round(Math.abs(Math.sin(s.t * 6)) * 3), COLOUR[who]);
        ctx.restore();
      },
    };
    return api;
  }

  // The echo: Alan plays a rhythm on four drums, then it has to be played back in the same order, Simon-style: every
  // round the same rhythm with one stroke more (see teach in room.js). With two playing, each has two of the drums
  // (Kendrick the left pair, Kellyn the right) and they take turns; whose turn it is shows in their colour, round
  // their drums, on the dots and over their head. Every drum looks, sounds and is coloured its own way. A tap sounds,
  // lights up and is judged on this phone at once; the room only confirms it. Waiting long on a stroke lights its
  // drum up as a hint, on the partner's phone sooner, so one can tell the other (a hint costs the third star).
  // A slip plays the rhythm again: the first in a round is free, every further one costs a life.
  function Echo(sc, place, sn) {
    const cfg = sc.echo, who = me(), PW = W / 4, TOP = 230, PH = 50, BAND = 210, DOT = 213, max = sn.lives;
    const PADS = [{ c: '#D8343F', dark: '#8E1F28', snd: 'kick', art: 'bassdrum' }, { c: '#F2B82A', dark: '#A8741A', snd: 'tom' },
      { c: '#2FA35E', dark: '#1B6B3C', snd: 'snare', art: 'snare' }, { c: '#8A5BD6', dark: '#56368F', snd: 'cymbal', art: 'cymbal' }];
    const OWN = { ken: '#58A6FF', kel: '#FF6FB5' };                                       // each one's colour: their turn, their dots
    // The tom has no picture on the sheet: a floor tom drawn here, pixel by pixel, in the style of the snare.
    const TOM = (() => {
      const rows = ['.....kkkkkkkkkkkkkk.....', '...kkHHHHHHHHHHHHHHkk...', '..kHHHHHHHHHHHHHHHHHHk..', '.kCHHHHHHHHHHHHHHHHHHCk.', '.kCChHHHHHHHHHHHHHHhCCk.',
        '.kcCCChhhhhhhhhhhhCCCck.', '.kLBBcCCCCCCCCCCCCcBBDk.', '.kLBBcBBBBBBBBBBBBcBBDk.', '.kLLBCBBBBBBBBBBBBCBDDk.', '.kLLBcBBBBBBBBBBBBcBDDk.',
        '.kLLBBBBBBBBBBBBBBBBDDk.', '.kLLBBBBBBBBBBBBBBBBDDk.', '.kLLBBBBBBBBBBBBBBBBDDk.', '.kLLBcBBBBBBBBBBBBcBDDk.', '.kLLBCBBBBBBBBBBBBCBDDk.',
        '.kLBBcBBBBBBBBBBBBcBBDk.', '.kcCCCCCCCCCCCCCCCCCCck.', '..kcccccccccccccccccck..', '...kkkkkkkkkkkkkkkkkk...', '...kg..............gk...',
        '..kg................gk..', '..kg................gk..', '.kg..................gk.', '.kk..................kk.'];
      const pal = { k: INK, H: '#F7E1C1', h: '#E2C49E', C: '#DDE2E8', c: '#7E8794', B: '#2F5FC0', L: '#5E8BE0', D: '#1F3F86', g: '#9AA1AB' };
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = rows[0].length; c.height = rows.length;
      rows.forEach((r, j) => [...r].forEach((ch, i) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(i, j, 1, 1); } }));
      return c;
    })();
    const s = { t: 0, over: false, lost: false, hit: [-9, -9, -9, -9], no: [-9, -9, -9, -9], bad: -9, badPad: -1, badDot: -1, sent: new Map(), block: false,
      shownAt: 0, sounded: -1, cued: sn.listenAt <= Net.now() ? sn.listenAt : 0, seen: sn.n, round: sn.round, joy: -9, alan: -9, kit: [-9, -9, -9, -9],
      cheer: -9, jump: -9, sad: -9, told: {}, waveX: null, wave: -9, spark: null, tapAt: 0, say: null, help: null, party: 0, fill: -1, endIn: 0, parts: [], notes: [] };
    let live = sn, shownLives = -1, shownTip = null;
    const view = stage('<span class="lives"></span><span class="meter"><i></i></span>', '');
    view.tip.classList.add('up');
    const padOwner = (p) => (!mateHere() ? who : p < 2 ? 'ken' : 'kel');               // alone, all four are yours
    const mine = (p) => padOwner(p) === who;
    const owner = (i) => padOwner(live.pattern[i]);
    const listening = () => Net.now() < live.listenAt;
    const done = (i) => live.got.includes(i) || s.sent.has(i);                          // confirmed by the room, or just played here
    const nextUp = () => live.pattern.findIndex((p, i) => !done(i));
    const myNext = () => live.pattern.findIndex((p, i) => !done(i) && owner(i) === who);
    // How long a stroke waits before its drum lights up as a hint: as the room counts it for whoever plays it, and
    // half that on the other one's phone, so the older can tell the younger first. After one of them slipped, the
    // other sees their drums at once while the rhythm is tried again, to talk them through it; so does Kellyn, the
    // younger, on her own phone after her own slip, so a hasty tap does not go wrong again and again.
    const retry = (o) => s.help && s.help.who === o && s.help.attempt === live.attempt;
    const hintIn = (i) => {
      const o = owner(i);
      if (retry(o) && (o !== who || o === 'kel')) return 0;
      return (live.round ? cfg.hint[o] : cfg.hint.first) * (o === who ? 1000 : 500);
    };
    const hinted = (i) => i >= 0 && !listening() && !s.block && Net.now() - Math.max(live.since, live.listenAt, s.tapAt) > hintIn(i);
    const say = (text, secs) => { s.say = { text, until: s.t + (secs || 1.4) }; paint(); };   // a short tip that goes away by itself
    const tipText = () => {
      if (s.over) return '';
      if (s.say && s.t < s.say.until) return s.say.text;
      if (listening()) return Net.now() >= live.showAt ? 'Poslouchej…' : live.round === live.rounds - 1 ? 'Poslední kolo!' : '';
      const i = nextUp();
      if (i < 0 || owner(i) === who) return '';                                         // your turn: the drums show it
      return hinted(i) ? (owner(i) === 'kel' ? 'Pomoz jí!' : 'Pomoz mu!') : `Teď hraje ${heroName(owner(i))}`;
    };
    const paint = () => {
      if (live.lives !== shownLives) {
        const lost = shownLives > live.lives, el = view.hud.firstElementChild;
        shownLives = live.lives; hearts(el, live.lives, max);
        if (lost && el.children[live.lives]) el.children[live.lives].classList.add('gone');   // the heart just lost blinks out
      }
      const n = live.pattern.length, got = live.pattern.filter((p, i) => done(i)).length;
      view.hud.lastElementChild.firstElementChild.style.width = clamp((live.round + got / n) / live.rounds, 0, 1) * 100 + '%';
      const tip = tipText(); if (tip !== shownTip) view.tip.textContent = shownTip = tip;
    };
    // A drum struck, by anyone: it dips and bounces back up, flashes, throws a few sparks and a note, and sounds.
    const strike = (p) => {
      s.hit[p] = s.t; drum(PADS[p].snd);
      const cx = p * PW + PW / 2;
      for (let k = 0; k < 6; k++) s.parts.push({ x: cx, y: TOP + 8, vx: (Math.random() - 0.5) * 90, vy: -50 - Math.random() * 70, g: 260, life: 0.45, c: [PADS[p].c, '#FFF8E7', '#FFD43A'][k % 3] });
      s.notes.push({ x: cx + 9, y: TOP + 6, t: s.t });
    };
    const unshout = () => K.ui.querySelectorAll('.praise').forEach((e) => e.remove());
    const shout = (text) => { unshout(); cheer(text); };                                  // big words never pile up on each other
    const slip = (p, i) => { unshout(); s.bad = s.t; s.badPad = p; s.badDot = i; beep(150, 110); say('Vedle! Poslouchej znovu.', 1.6); };
    const refuse = (p, text, to) => { s.no[p] = s.t; wait(who, to); tell('no', to); beep(140); say(text, 1.2); };   // not now: a shake and why, never nothing
    const tell = (k, to) => { if (s.t - (s.told[k] || -9) > 0.35) { s.told[k] = s.t; Net.send({ type: 'fx', k, to }); } };   // for the other phone: how this hero reacts
    const finish = () => {
      const won = !s.lost, two = mateHere();
      view.end(won, won ? 'Sedí to!' : two ? 'Rozhodilo vás to.' : 'Rozhodilo tě to.', won ? (two ? 'Rytmus máte v ruce.' : 'Rytmus máš v ruce.') : two ? 'Zkuste to ještě jednou.' : 'Zkus to ještě jednou.');
    };
    // An arrow pointing down, its tip at (x, y): a little one over whose turn it is, a big one on the drum to strike.
    const ARROW = [[-1, 3], [-1, 3], [-1, 3], [-4, 9], [-3, 7], [-2, 5], [-1, 3], [0, 1]];
    const BIG = [[-2, 5], [-2, 5], [-2, 5], [-6, 13], [-5, 11], [-4, 9], [-3, 7], [-2, 5], [-1, 3], [0, 1]];
    const arrow = (x, y, c, rows = ARROW) => {
      x = Math.round(x); y = Math.round(y) - rows.length;
      rows.forEach(([l, w], j) => rect(x + l - 1, y + j - 1, w + 2, 3, INK));
      rows.forEach(([l, w], j) => rect(x + l, y + j, w, 1, c));
    };
    const art = (p, cx, foot, a) => {
      if (p === 1) return ctx.drawImage(TOM, Math.round(cx) - TOM.width / 2, Math.round(foot) - TOM.height);
      const shiver = p === 3 && a >= 0 && a < 0.4 ? (Math.floor(a * 30) % 2 ? -1 : 1) : 0;    // a cymbal shivers when struck
      if (K.has('strahov', PADS[p].art)) K.figure('strahov', cx, foot + shiver, PADS[p].art, 0, false, 0.5);
    };
    // ---- The heroes at their own drums. Each has a little kit by them, drawn in front of their legs: the bass drum at
    // their feet with the tom on it, in front (toward the middle); the snare at their waist, in front with two and on the
    // other side alone; the cymbal beside their head on the outer side. Alone all four, with two Kendrick the bass drum
    // and the tom, Kellyn the snare and the cymbal: the drums under the pads each of them plays.
    // A stroke, the moment the pad is touched (on the other phone when the room tells it): 40 ms the sticks up, until
    // 160 ms the hit (a stick on the drum's head, the drum dips, flashes in its pad's colour, throws sparks; the bass
    // drum is kicked; the cymbal is struck from below and shivers), back to rest by 280 ms; a slip then shrugs, oops.
    // A drum on the other side is turned to for the stroke (and the hero turns back after it). A tap that has to wait
    // points at whom to wait for: up at Alan while he plays, across at the other one on their turn.
    const F = 208, side = (w) => (!mateHere() || w === 'ken' ? -1 : 1);
    const spot = (w) => W / 2 + side(w) * 46, face = (w) => (side(w) > 0 ? -1 : 1);     // where each stands, and which way they look (1: right)
    const kitOf = (w) => (mateHere() ? (w === 'ken' ? [0, 1] : [2, 3]) : [0, 1, 2, 3]);
    const behind = (p) => p === 3 || (p === 2 && !mateHere());
    const drumX = (w, p) => { const d = face(w); return spot(w) + (p === 0 ? d * 12 : p === 3 ? -d * (K.hand(w, 'drum', 0).x + 5) : (behind(p) ? -d : d) * 13); };
    const kid = { ken: { at: -9, p: 0, k: 0, bad: false, no: -9, to: 'alan', tip: -9, spark: -9 }, kel: { at: -9, p: 0, k: 0, bad: false, no: -9, to: 'alan', tip: -9, spark: -9 } };
    const hit = (w, p, ok) => {                                                         // a stroke by w on pad p
      const h = kid[w]; h.at = s.t - h.at < 0.28 ? s.t - 0.04 : s.t;                     // during one: straight to the hit, so quick tapping keeps up
      h.p = p; h.k = 1 - h.k; h.bad = !ok; s.kit[p] = h.at + 0.04;                     // hands take turns; the drum is hit at 40 ms
    };
    const wait = (w, to) => { kid[w].no = s.t; kid[w].to = to === 'mate' ? 'mate' : 'alan'; s.jump = s.t; };   // not now: pointing at whom to wait for, and the arrow jumps
    // The pictures from the strahov sheet, and the tom, also as a silhouette in a colour: the flash of a drum struck
    const SHEET = new Image(); SHEET.src = K.asset(`assets/sprites/${(K.sprites.strahov || {}).file || 'strahov.png'}`);
    const tints = {};
    const tinted = (art, c) => {
      const sp = K.sprites.strahov, key = art + c;
      if (tints[key]) return tints[key];
      if (art !== 'tom' && !(sp && SHEET.complete && SHEET.naturalWidth && K.has('strahov', art))) return null;
      const w = art === 'tom' ? TOM.width : sp.w, h = art === 'tom' ? TOM.height : sp.h, cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = w; cv.height = h;
      if (art === 'tom') g.drawImage(TOM, 0, 0); else g.drawImage(SHEET, sp.poses[art][0] * w, 0, w, h, 0, 0, w, h);
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = c; g.fillRect(0, 0, w, h);
      return (tints[key] = cv);
    };
    const piece = (art, x, foot, k, tint, alpha) => {                                     // as K.figure draws it: centred on x, feet at foot
      if (!tint && art === 'tom') return ctx.drawImage(TOM, Math.round(x) - TOM.width * k / 2, Math.round(foot) - TOM.height * k, TOM.width * k, TOM.height * k);
      if (!tint) return K.has('strahov', art) && K.figure('strahov', x, foot, art, 0, false, k);
      const c = tinted(art, tint); if (!c) return;
      ctx.globalAlpha = alpha; ctx.drawImage(c, Math.round(x) - Math.floor(c.width / 2) * k, Math.round(foot) - c.height * k, c.width * k, c.height * k); ctx.globalAlpha = 1;
    };
    const clipY = (y0, y1, fn) => { ctx.save(); ctx.beginPath(); ctx.rect(0, y0, W, y1 - y0); ctx.clip(); fn(); ctx.restore(); };
    // A snare or a cymbal on a stand taller than the sheet's: the top of the picture (its row `head`) at `top`, the feet
    // on the floor, the pole between made longer at its row `cut`. The cymbal's plate (above row 19) can tilt.
    const onStand = (art, cx, top, k, head, cut, tint, alpha, tilt) => {
      const up = top + (63 - head) * k, yp = Math.round(up - 44 * k), yc = Math.round(up - (63 - cut) * k), yl = Math.round(F - (63 - cut) * k);
      const plate = () => { ctx.translate(cx, yp - 2); ctx.rotate(tilt || 0); ctx.translate(-cx, 2 - yp); piece(art, cx, up, k, tint, alpha); };
      if (art === 'cymbal') { clipY(0, yp, plate); clipY(yp, yc, () => piece(art, cx, up, k, tint, alpha)); } else clipY(0, yc, () => piece(art, cx, up, k, tint, alpha));
      if (tint) return;                                                                  // a flash lights the drum, not its stand
      if (yl > yc) { ctx.fillStyle = '#A3A0A0'; ctx.fillRect(Math.round(cx) - 1, yc, 0.5, yl - yc); ctx.fillStyle = '#55545C'; ctx.fillRect(Math.round(cx) - 0.5, yc, 0.5, yl - yc); }   // a fine pole
      clipY(Math.max(yc, yl), H, () => piece(art, cx, F, k));
    };
    // Each of the hero's drums, as the last stroke on it left it (a: the time since it was hit)
    const kitDraw = (w) => {
      const d = face(w), ps = kitOf(w), hand = K.hand(w, 'drum', 0);
      const flash = (a) => (a >= 0 && a < 0.25 ? 0.8 * (1 - a / 0.25) : 0);         // in the pad's colour, fading
      if (ps.includes(3)) {                                                              // the cymbal: shivers and tilts for 0.3 s
        const a = s.t - s.kit[3], on = a >= 0 && a < 0.3, x = drumX(w, 3), top = F + hand.y - 2;
        const tilt = on ? -d * 0.28 * (1 - a / 0.3) * (Math.floor(a * 30) % 2 ? 0.4 : 1) : 0, sh = on ? (Math.floor(a * 30) % 2 ? -1 : 1) : 0;
        onStand('cymbal', x, top + sh, 0.3, 0, 30, null, 1, tilt);
        if (flash(a)) onStand('cymbal', x, top + sh, 0.3, 0, 30, PADS[3].c, flash(a), tilt);
      }
      if (ps.includes(2)) {                                                              // the snare: dips 1 px
        const a = s.t - s.kit[2], x = drumX(w, 2), top = F - 21 + (a >= 0 && a < 0.1 ? 1 : 0);
        onStand('snare', x, top, 0.3, 6, 40);
        if (flash(a)) onStand('snare', x, top, 0.3, 6, 40, PADS[2].c, flash(a));
      }
      if (ps.includes(0)) {                                                              // the bass drum: squashed 2 px by the kick, a thump ring
        const a = s.t - s.kit[0], x = drumX(w, 0), sq = a >= 0 && a < 0.12 ? 2 : 0;
        ctx.save(); ctx.translate(Math.round(x), F); ctx.scale((14 + sq) / 14, (15 - sq) / 15);
        piece('bassdrum', 0, 0, 0.28); if (flash(a)) piece('bassdrum', 0, 0, 0.28, PADS[0].c, flash(a));
        ctx.restore();
        if (a >= 0 && a < 0.25) {                                                        // the thump: a ring going out
          const r = 9 + (a / 0.25) * 7; ctx.globalAlpha = 1 - (a / 0.25) * 0.7;
          for (let j = 0; j < 14; j++) { const an = (j / 14) * Math.PI * 2; rect(Math.round(x + Math.cos(an) * r), Math.round(F - 8 + Math.sin(an) * r * 0.75), 1, 1, j % 2 ? '#FFD43A' : '#FFF8E7'); }
          ctx.globalAlpha = 1;
        }
      }
      if (ps.includes(1)) {                                                              // the tom, on the bass drum: dips 1 px (and with the kick)
        const a = s.t - s.kit[1], k0 = s.t - s.kit[0], x = drumX(w, 1), top = F - 21 + (a >= 0 && a < 0.1 ? 1 : 0) + (k0 >= 0 && k0 < 0.12 ? 2 : 0);
        clipY(0, top + 10, () => { piece('tom', x, top + 12, 0.5); if (flash(a)) piece('tom', x, top + 12, 0.5, PADS[1].c, flash(a)); });
      }
    };
    // A drumstick in a hand at (x, y) that the pose has drawn empty: a line of half-pixel steps (ax, ay), from step j0 to
    // j1 (negative: behind the hand), light wood edged darker like the drawn ones. When they cheer, one twirls about its
    // middle in each raised fist.
    const stick = (x, y, ax, ay, j0, j1) => {
      for (const [c, k] of [['#B8783A', 1], ['#F7C37B', 0.5]]) { ctx.fillStyle = c; for (let j = j0; j <= j1; j++) ctx.fillRect(Math.round((x + ax * j) * 2) / 2, Math.round((y + ay * j) * 2) / 2, k, k); }
    };
    const twirl = (x, y, t) => stick(x, y, Math.cos(t * 14) * 0.5, Math.sin(t * 14) * 0.5, -6, 6);
    // Pointing (up at Alan, across at the other one): a stick along the finger, the other in the back fist (measured on
    // the drawn frames like K.hand, facing right); the drums lowered at the pads: both sticks down from the hands.
    const POINT = [[0.36, -0.35], [0.5, 0]], BACK = { ken: [[-5, -26], [-6, -24]], kel: [[-8, -15], [-6, -15]] };
    // The hero, as a stroke, a slip, a refusal or the beat has them now (the kit is drawn after, in front of the legs)
    const body = (w, x, y, pose, f, flip, sx, sy) => {
      if (sx === 1 && sy === 1) return K.hero(w, x, y, pose, f, flip);
      ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(sx, sy); K.hero(w, 0, 0, pose, f, flip); ctx.restore();
    };
    const heroDraw = (w, turn, hop) => {
      const h = kid[w], hx = spot(w), d = face(w), u = s.t - h.at, clock = live.paused || Net.now();
      const beats = (clock - live.showAt) / (live.beat * 1000), b = Math.floor(beats), nod = beats - b < 0.22 ? 1 : 0;
      let pose = 'drum', f = K.frame(((b % 2) + 2) % 2), x = hx, y = F + nod, flip = d < 0, sx = 1, sy = 1, cheer = -1, sweat = -1;
      const cheerAt = s.cheer + clamp(h.at + 0.16 - s.cheer, 0, 0.16), cu = s.t - cheerAt;   // after their own last stroke's hit
      if (s.lost) { pose = 'dizzy'; f = s.t; y = F; }
      else if (s.party) { pose = 'cheer'; f = K.frame(0); y = F + hop; cheer = s.t - s.party; }
      else if (cu >= 0 && cu < 0.5) { pose = 'cheer'; f = K.frame(0); y = F - Math.round(Math.sin((cu / 0.5) * Math.PI) * 4); cheer = cu; }   // the round played back: a hop
      else if (u < 0.28 || (h.bad && u < 0.6)) {
        const p = h.p, back = behind(p);
        if (h.bad && u >= 0.15) {                                                         // oops: a shrug, the head shaken three times, a drop of sweat
          pose = K.pose(w, 'shrug', 'stand'); f = K.frame(0); y = F;
          x = hx + [1, -1, 1, -1, 1, -1][Math.min(5, Math.floor((u - 0.15) / 0.075))]; sweat = u - 0.15;
        } else {
          flip = back ? d > 0 : d < 0;                                                    // a drum behind: turned to until the stroke is over
          if (u < 0.04) { pose = 'drum'; f = K.frame(0); y = F - 3; }                    // the wind-up: the sticks up, higher than ready
          else if (u < 0.16) {
            y = F;
            if (p === 3) { pose = 'drum'; f = K.frame(0); x = hx + (flip ? -1 : 1); }   // the cymbal: struck from below
            else {                                       // the snare or the tom: the stick on its head; the kick: the same crouch, a stamp (the front foot on the pedal behind the bass drum)
              const hasHit = K.has(w, 'drumhit'), k = !hasHit ? 1 : w === 'kel' ? 0 : h.k;   // Kendrick's hands take turns; Kellyn's other frame strikes behind her
              pose = hasHit ? 'drumhit' : 'drum'; f = K.frame(k); sx = 1.05; sy = 0.95;
              if (p === 0) y = F + 1;
              else {
                const tip = K.hand(w, pose, k, flip), c = drumX(w, p) - hx, lean = tip.x * sx < c - 4 ? c - 4 - tip.x * sx : tip.x * sx > c + 4 ? c + 4 - tip.x * sx : 0;
                x = hx + clamp(Math.round(lean), -5, 5);
                if (h.spark !== h.at) {                                                   // three sparks off the drum's head
                  h.spark = h.at;
                  for (let j = 0; j < 3; j++) s.parts.push({ x: x + tip.x * sx, y: F - 22, vx: (j - 1) * 45 + (Math.random() - 0.5) * 20, vy: -60 - Math.random() * 30, g: 520, life: 0.24, c: [PADS[p].c, '#FFF8E7', '#FFD43A'][j] });
                }
              }
            }
          } else { pose = 'drum'; f = K.frame(0); y = F; }                                // the follow-through, back to rest
        }
      }
      else if (s.t - h.no < 0.4) {                                                       // wait: pointing at whom to wait for, with a hop
        const v = s.t - h.no; pose = K.pose(w, 'point', 'drum'); f = K.frame(h.to === 'mate' ? 1 : 0);
        y = F - (v < 0.24 ? Math.round(Math.sin((v / 0.24) * Math.PI) * 3) : 0);
      }
      else if (s.t - h.tip < 0.4) { pose = K.pose(w, 'stand', 'drum'); f = K.frame(0); y = F + 1; }   // the drums are down there: the sticks lowered at them
      else if (turn === w) { f = K.frame(0); y = F - 1; }                                // your turn: the sticks up, ready
      body(w, x, y, pose, f, flip, sx, sy);
      const dir = flip ? -1 : 1;
      if (cheer >= 0) for (let k = 0; k < 2; k++) { const p = K.hand(w, 'cheer', k, flip); twirl(x + p.x, y + p.y - 1, cheer + k * 0.3); }
      if (pose === 'point') {
        const k = h.to === 'mate' ? 1 : 0, p = K.hand(w, 'point', k, flip), b = BACK[w][k];
        stick(x + p.x, y + p.y, dir * POINT[k][0], POINT[k][1], -3, 9);
        stick(x + dir * b[0], y + b[1], dir * (w === 'kel' ? -0.2 : -0.15), w === 'kel' ? 0.45 : -0.48, -1, 11);
      }
      if (pose === 'stand') { const p = K.hand(w, 'stand', 0, flip); stick(x + p.x, y + p.y, dir * 0.34, 0.37, -1, 12); stick(x + p.x - dir, y + p.y, dir * 0.2, 0.46, -1, 12); }
      if (pose === 'shrug') for (const b of [1, -1]) {                                   // the sticks still in the open hands
        const p = K.hand(w, 'shrug', 0, flip), hx0 = x + p.x * b + (b < 0 ? (flip ? -1 : 1) : 0), hy0 = y + p.y + (b < 0 ? 1 : 0);
        stick(hx0, hy0 - 1, Math.sign(p.x) * b * 0.45, -0.35, 0, 8);
      }
      if (sweat >= 0) { const dx = Math.round(x + d * 9), dy = Math.round(F - 46 + sweat * 9); rect(dx, dy, 2, 2, '#7FC8F8'); rect(dx, dy, 1, 1, '#E8F7FF'); }   // a drop of sweat
      kitDraw(w);
    };
    paint();
    return {
      s, kind: 'echo',
      peek: () => ({ pattern: live.pattern, step: live.step, round: live.round, attempt: live.attempt, listening: listening(), mine: [0, 1, 2, 3].filter(mine),
        next: myNext(), myTurn: !s.block && myNext() >= 0 && nextUp() === myNext(), hint: hinted(nextUp()), block: s.block }),
      sync(n) {
        if (n.attempt !== live.attempt) { s.sent.clear(); s.block = false; s.tapAt = 0; }      // the rhythm is played again, or a longer one
        if (n.last && n.last.n !== s.seen) {
          const L = n.last; s.seen = L.n;
          if (!L.ok) s.help = { who: L.who, attempt: n.attempt };                              // the rhythm is tried again: see hintIn
          if (L.who !== who) { strike(L.p); hit(L.who, L.p, L.ok); if (!L.ok) slip(L.p, L.i); }   // the other one's stroke: shown and heard here too
          else if (!L.ok && s.t - s.bad > 1) { slip(L.p, L.i); const h = kid[who]; if (s.t - h.at > 0.6) h.at = s.t - 0.15; h.bad = true; }   // ours, and a slip after all: oops
        }
        if (n.round > s.round) {                                                              // a whole rhythm played back
          s.round = n.round;
          if (n.phase === 'play') { s.joy = s.t; if (s.t - s.cheer > 0.6) s.cheer = s.t; shout(['Správně!', 'Výborně!', 'Paráda!'][n.round % 3]); beep(660, 880); say(n.round === n.rounds - 1 ? 'Poslední kolo!' : 'O úder víc!', 1.6); }
        }
        live = n; paint();
      },
      over(won) {
        s.over = true; s.lost = !won; if (!won) s.sad = s.t; paint();
        if (won) { s.party = s.t; s.endIn = 1.7; shout('Bravo!'); } else s.endIn = 0.9;     // a moment to see it, then the card
      },
      fx(m) { const w = m.from || mate(); if (m.k === 'no') wait(w, m.to); if (m.k === 'tip') kid[w].tip = s.t; },
      down(x, y) {
        if (s.over) return;
        if (y < BAND) {                                                                   // the drums in the picture are only a picture
          if (listening()) { wait(who, 'alan'); tell('no', 'alan'); return say('Nejdřív poslouchej!'); }
          kid[who].tip = s.t; tell('tip'); s.wave = s.t; s.waveX = spot(who); beep(300); return say('Bubny jsou dole!');   // the sticks point down, a ripple from here
        }
        const p = clamp(Math.floor(x / PW), 0, 3);
        if (listening() || s.block) return refuse(p, 'Nejdřív poslouchej!', 'alan');
        if (!mine(p)) return refuse(p, `Ten má ${heroName(padOwner(p))}`, 'mate');
        const i = myNext(), theirs = nextUp() >= 0 && mateHere();
        if (i < 0 || nextUp() !== i) return refuse(p, theirs ? `Teď hraje ${heroName(mate())}` : 'Počkej chvilku', theirs ? 'mate' : 'alan');   // all played: the room is about to answer
        strike(p); hit(who, p, p === live.pattern[i]);
        Net.send({ type: 'ev', e: 'pad', p, i, a: live.attempt, at: Net.now() });           // which stroke it is meant for, so the order it arrives in does not matter
        if (p === live.pattern[i]) { s.sent.set(i, s.t); s.tapAt = Net.now(); if (nextUp() < 0) s.cheer = s.t; }   // the round's last stroke: a cheer at once
        else { s.block = true; slip(p, i); }
      },
      update(dt) {
        s.t += dt;
        for (const q of s.parts) { q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
        s.parts = s.parts.filter((q) => q.life > 0); s.notes = s.notes.filter((q) => s.t - q.t < 0.7);
        for (const [i, at] of s.sent) if (!live.got.includes(i) && s.t - at > 2.5) s.sent.delete(i);   // lost on the way: it may be played again
        if (s.block && s.t - s.bad > 3) s.block = false;
        if (s.party) {                                                                    // won: a little drum fill and confetti
          const u = s.t - s.party, k = Math.floor(u / 0.13);
          if (k > s.fill && k < 6) { s.fill = k; const q = [0, 1, 2, 1, 2, 3][k]; strike(q); s.kit[q] = s.t; }   // on the pads and the heroes' own drums
          if (u < 1.3) for (let j = 0; j < 2; j++) s.parts.push({ x: Math.random() * W, y: 24, vx: (Math.random() - 0.5) * 30, vy: 20 + Math.random() * 40, g: 30, life: 1.8, c: PADS[j + Math.floor(Math.random() * 3)].c });
        }
        if (s.endIn > 0 && (s.endIn -= dt) <= 0) finish();
        if (s.over) return;
        // Alan's showing: each stroke lights its drum and sounds, on the room's clock, so both phones show it together
        if (live.showAt !== s.shownAt) { s.shownAt = live.showAt; s.sounded = -1; }
        const k = Math.floor((Net.now() - live.showAt) / (live.beat * 1000));
        if (k > s.sounded && k >= 0 && k < live.pattern.length) {
          s.sounded = k; strike(live.pattern[k]); s.alan = s.t;
          if (live.round && k === live.pattern.length - 1) s.spark = { p: live.pattern[k], t: s.t };   // the stroke that is new this round
        }
        if (s.cued !== live.listenAt && !listening()) { s.cued = live.listenAt; s.wave = s.t; s.waveX = null; shout(mateHere() ? 'Teď vy!' : 'Teď ty!'); beep(523, 784); }
        paint();
      },
      draw() {
        K.background(sc.bg, 0, place.look);
        const two = mateHere(), up = s.over ? -1 : nextUp(), turn = up >= 0 && !listening() && !s.block ? owner(up) : null, hint = turn && hinted(up) ? live.pattern[up] : -1;
        // Alan at his drum kit: a stroke of his showing is 120 ms of the hit, a round won or the party a hop for joy, a slip
        // a shake of the head before he plays it again, the game lost his sticks down and a slower shake. (Without the
        // kit's picture: Alan dipping over his drum.)
        const joyAt = s.party || (s.t - s.joy < 0.9 ? s.joy : 0), hop = joyAt ? -Math.round(Math.abs(Math.sin((s.t - joyAt) * 7)) * 5) : 0;
        if (K.has('band', 'kit1') && (sc.cast || []).includes('alan')) {
          const sad = s.lost ? s.t - s.sad : -1;
          const no = sad >= 0 ? (sad < 0.8 ? (Math.floor(sad * 7) % 2 ? 1 : -1) : 0) : s.t - s.bad < 0.4 && !joyAt ? (Math.floor((s.t - s.bad) * 20) % 2 ? 1 : -1) : 0;
          K.figure('band', W / 2 + no, F + (joyAt ? Math.round(hop * 0.4) : sad >= 0 ? 1 : 0), joyAt ? 'kitjoy' : sad >= 0 || s.t - s.alan < 0.12 ? 'kit2' : 'kit1', 0, false, 0.42);
        } else {
          const showing = listening() && Net.now() > live.showAt - 500;
          (sc.cast || []).forEach((id, k) => K.figure(id, W / 2 + k * 26, 206 + hop + (s.t - s.alan < 0.1 ? 2 : 0), joyAt ? 'joy' : showing ? 'act' : 'three', s.t));
        }
        // each hero at their own drums (Kendrick left, Kellyn right), and over whose turn it is, an arrow (it jumps at a tap that has to wait)
        for (const w of two ? [mate(), who] : [who]) {
          heroDraw(w, turn, s.party ? hop : 0);
          const j = s.t - s.jump, jump = j < 0.25 ? Math.round(Math.sin((j / 0.25) * Math.PI) * 3) : 0;
          if (turn === w && !s.over) arrow(spot(w), 152 + Math.round(Math.sin(s.t * 6) * 2) - jump, OWN[w]);   // whose turn it is
        }
        rect(0, BAND, W, H - BAND, 'rgba(43,31,26,.6)');
        // The dots: one per stroke, ringed in the colour of whoever plays it. They light up in the drum's colour as
        // Alan plays and again as it is played back; the next one blinks; a slip flashes on its dot.
        const n = live.pattern.length, x0 = Math.round(W / 2 - (n * 9 - 3) / 2);
        if (live.round === live.rounds - 1 && !s.over) {                                    // the last round: the dots in a golden frame
          const fx = x0 - 4, fw = n * 9 + 5;
          rect(fx, DOT - 4, fw, 1, '#FFD43A'); rect(fx, DOT + 9, fw, 1, '#FFD43A'); rect(fx, DOT - 4, 1, 14, '#FFD43A'); rect(fx + fw - 1, DOT - 4, 1, 14, '#FFD43A');
        }
        for (let k = 0; k < n; k++) {
          const x = x0 + k * 9, ring = OWN[owner(k)], next = k === up && turn, big = next && Math.sin(s.t * 8) > 0 ? 1 : 0;
          const lit = listening() ? s.shownAt === live.showAt && k <= s.sounded : done(k), wrong = k === s.badDot && s.t - s.bad < 0.9;
          const fresh = live.round && k === n - 1 ? s.t - s.joy : 9;                        // the new stroke's dot pops in after a moment, twinkling
          if (fresh < 0.3) continue;
          if (fresh < 1.1) for (let j = 0; j < 4; j++) { const an = j * Math.PI / 2 + fresh * 5; rect(Math.round(x + 2 + Math.cos(an) * 7), Math.round(DOT + 2 + Math.sin(an) * 7), 2, 2, j % 2 ? '#FFF1A8' : '#FFD43A'); }
          rect(x - 1 - big, DOT - 1 - big, 8 + 2 * big, 8 + 2 * big, INK);
          rect(x - big, DOT - big, 6 + 2 * big, 6 + 2 * big, ring);
          rect(x + 1, DOT + 1, 4, 4, wrong ? (Math.floor(s.t * 10) % 2 ? '#CC2233' : '#FFF8E7') : lit ? PADS[live.pattern[k]].c : next ? ring : '#3A2C26');
        }
        for (let p = 0; p < 4; p++) {
          const o = padOwner(p), a = s.t - s.hit[p], x0 = p * PW + 2, w = PW - 4;
          const shake = s.t - s.no[p] < 0.3 || (p === s.badPad && s.t - s.bad < 0.5) ? Math.round(Math.sin(s.t * 70) * 2) : 0;
          // struck: down for a moment, then up a little past where it was and back; "your turn": a ripple along the drums
          const press = a >= 0 && a < 0.07 ? 2 : 0, pop = a >= 0.07 && a < 0.37 ? Math.round(3 * Math.sin((a - 0.07) / 0.3 * Math.PI)) : 0;
          const wv = s.t - s.wave - (s.waveX === null ? p : Math.abs(p * PW + PW / 2 - s.waveX) / PW) * 0.07, lift = wv >= 0 && wv < 0.28 ? Math.round(3 * Math.sin(wv / 0.28 * Math.PI)) : 0;
          const beckon = hint === p ? Math.max(0, Math.sin(s.t * 7)) : 0;                     // the hinted drum hops and glows, as if it called
          const x = x0 + shake, y = TOP + press - pop - lift - Math.round(beckon * 3), h = PH - press;
          rect(x0, TOP + 3, w, PH - 3, 'rgba(43,31,26,.7)');                                 // its shadow
          rect(x, y, w, h, INK);
          rect(x + 2, y + 2, w - 4, h - 4, PADS[p].dark);                                      // the front edge
          rect(x + 2, y + 2, w - 4, h - 9, PADS[p].c);                                         // the top
          rect(x + 3, y + 3, w - 6, 1, 'rgba(255,248,231,.45)');
          if (hint === p) rect(x + 2, y + 2, w - 4, h - 9, `rgba(255,248,231,${(0.12 + 0.3 * beckon).toFixed(2)})`);
          art(p, x + w / 2, y + h - 10, a);
          if (!mine(p)) rect(x + 2, y + 2, w - 4, h - 4, 'rgba(43,31,26,.5)');                 // the other one's drums are dimmed
          if (a >= 0 && a < 0.3) rect(x + 2, y + 2, w - 4, h - 4, `rgba(255,248,231,${(0.75 * (1 - a / 0.3)).toFixed(2)})`);
          if (p === s.badPad && s.t - s.bad < 0.6) rect(x + 2, y + 2, w - 4, h - 4, 'rgba(204,34,51,.55)');
          const ring = (k, c) => { rect(x - k, y - k, w + 2 * k, k, c); rect(x - k, y + h, w + 2 * k, k, c); rect(x - k, y, k, h, c); rect(x + w, y, k, h, c); };
          if (turn === o && hint !== p) ring(Math.sin(s.t * 6) > 0 ? 2 : 1, OWN[o]);            // whose turn: their drums ringed in their colour, pulsing
          if (hint === p) {                                                                    // taking long: the drum to strike, with a big arrow on it
            ring(3, OWN[o]);
            arrow(x + w / 2, y + 11 + Math.round(beckon * 2), OWN[o], BIG);
          }
          if (s.spark && s.spark.p === p && s.t - s.spark.t < 0.8) {                           // sparkles round the drum that is new this round
            const u = s.t - s.spark.t;
            for (let j = 0; j < 6; j++) { const an = j / 6 * Math.PI * 2 + u * 4, r = 16 + u * 12; rect(Math.round(x + w / 2 + Math.cos(an) * r) - 1, Math.round(y + h / 2 + Math.sin(an) * r * 0.8) - 1, 2, 2, j % 2 ? '#FFF1A8' : '#FFD43A'); }
          }
        }
        for (const q of s.parts) rect(q.x, q.y, 2, 2, q.c);
        if (K.has('strahov', 'note')) for (const q of s.notes) {
          const u = s.t - q.t; ctx.globalAlpha = Math.max(0, 1 - u / 0.7);
          K.figure('strahov', q.x, q.y - Math.round(u * 26), 'note', 0, false, 0.3); ctx.globalAlpha = 1;
        }
      },
    };
  }

  // Finding: koalas hide in the trees. With `hidden` they sit still, small, in the forks and on the trunks, and only
  // twitch now and then as a hint; without it they peek out for a moment and duck back. Tap one to find it: it hops
  // out and waves. A tap on nothing only puffs a few leaves, no harm done.
  // The picture is wider than the screen: walk with the arrows, or drag, to look around. Both look in the same forest,
  // Kellyn from its left end and Kendrick (with two) from its right, so each starts on trees of their own; the bar
  // along the bottom shows where each of them is. Whoever has found nothing for a while gets help: leaves rustle by
  // the nearest koala, or an arrow at the edge of the screen (and the arrow button) points the way to it. Help comes
  // sooner when the time runs short and for the last two. All of them have to be found before the time runs out; with
  // two, the goal comes down a koala at a time while one of them finds nothing (room.js), but never below one alone's.
  function Find(sc, place, sn) {
    const cfg = sc.find, who = me(), placed = sn.koalas || sn.need, two = placed > cfg.need, PATH = 274, SPEED = 80, HELP = 12;
    const COLOUR = { ken: '#CC2233', kel: '#F0448F' }, LEAF = ['#5E8C3A', '#9BC45A', '#D4E89A'];
    const { koalas } = Room.course.find(sn.seed, sc, placed);                                // the goal may get smaller (room.js), the koalas stay
    // walk and mate: each kid on the path (draw: kid), where they look (face), how quick their legs go, and when they
    // last found a koala (yay, which one: k, turned to it: af), waved at one found before (wave, wk) and tapped on
    // leaves (miss); the other one's pace towards where they are (go), how far their last message moved them (step),
    // and until when their find or wave (on) waits for them to get there (wait)
    const onPath = (x) => ({ at: -9, dir: 1, face: 1, af: 1, x, prev: x, spd: 0, legs: 0, yay: -9, k: null, wave: -9, wk: null, miss: -9, go: SPEED, wait: 0, on: 'yay' });
    const s = { t: 0, over: false, lost: false, off: 0, v: 0, placed: false, got: new Set(), sent: 0, when: {}, by: {}, again: {}, pan: 0, pend: null, clk: 0,
      walk: { last: 0, ...onPath(0) }, mate: { off: 0, step: 0, ...onPath(W / 2) }, told: 0, bits: [], calm: 0, hint: null, hintAt: 0, near: null,
      tipTill: 4, misses: [], nag: -9, poof: null, edge: null, bumped: false, n: sn.found.length, need: sn.need, endAt: 0, hello: null };
    for (const id of sn.found) s.when[id] = -9;                                           // found before this phone came in: no fuss
    let live = sn, shown = '';
    const view = stage('<span class="count"><i class="koala"></i><b></b></span><span class="meter time"><i></i></span>', 'Klepni na každou koalu!');
    const count = view.hud.firstElementChild, time = view.hud.lastElementChild;
    count.firstElementChild.style.backgroundImage = `url(${K.asset(`assets/sprites/${(K.sprites.koalas || {}).file || 'koalas.png'}`)})`;   // what is counted: a koala
    view.tip.classList.add('up', 'bush');                                                  // low, over the bushes: never over the trees the koalas sit in
    const walkKey = (id, dir) => ({ id, side: 'left', press: () => { s.pan = dir; s.bumped = false; }, release: () => { if (s.pan === dir) s.pan = 0; } });
    const keys = pad([walkKey('left', -1), walkKey('right', 1)]);
    const pic = () => K.picture(sc.bg), width = () => (pic() ? pic().naturalWidth : W), most = () => Math.max(0, width() - W);
    const start = (w) => (two && w === 'ken' ? most() : 0);                                // with two, Kendrick starts at the far end
    const found = (k) => s.got.has(k.id) || live.found.includes(k.id);
    const out = (k) => { const u = s.t - k.first; return u >= 0 && u % k.period < cfg.show; };                 // peeking (or twitching) right now
    const soon = (k) => { const u = s.t - k.first + 0.6; return u >= 0 && u % k.period < 0.6; };               // leaves rustle just before
    const nudge = (k) => s.hint === k && (s.t - s.hintAt) % 1.6 < 0.3;                      // the one the help points at twitches more often
    const hello = (k) => s.hello === k && s.t >= 0 && s.t < 3 && !found(k);               // one in view waves hello at the start
    const total = () => new Set([...live.found, ...s.got]).size;                           // one's own finds count at once, before the room has heard
    const where = (k) => ({ x: Math.round(k.x - s.off), y: Math.round(cfg.hidden ? k.y - 9 : k.y) });   // the middle of a koala on the screen
    const say = (text, secs) => { view.tip.textContent = text; s.tipTill = s.t + (secs || 3); };
    const paint = () => {
      const n = total(), text = `${n} / ${live.need}`, moved = n > s.n || live.need < s.need;
      if (moved) { count.classList.remove('bump'); void count.offsetWidth; count.classList.add('bump'); }   // the count jumps when it goes up (or the goal comes down)
      if (moved && n === live.need - 1 && !s.over) say('Poslední koala!', 4);              // low, in the tip: the trees stay in view
      s.n = n; s.need = live.need;
      if (text !== shown) { shown = text; count.lastElementChild.textContent = text; }
      time.firstElementChild.style.width = clamp(1 - s.t / cfg.seconds, 0, 1) * 100 + '%';
      time.classList.toggle('late', !s.over && s.t > 0 && cfg.seconds - s.t < 15);         // the last seconds: the bar blinks red
    };
    paint();
    function koala(x, y, happy) {                          // a stand-in koala: round grey head, big ears
      rect(x - 9, y - 9, 6, 6, INK); rect(x + 3, y - 9, 6, 6, INK); rect(x - 8, y - 8, 4, 4, '#B9B4AE'); rect(x + 4, y - 8, 4, 4, '#B9B4AE');
      rect(x - 6, y - 6, 12, 11, INK); rect(x - 5, y - 5, 10, 9, '#A39E98'); rect(x - 1, y - 2, 2, 3, INK);
      rect(x - 4, y - 3, 2, happy ? 1 : 2, INK); rect(x + 2, y - 3, 2, happy ? 1 : 2, INK);
    }
    // Leaves and stars flying about, kept in forest coordinates so they stay put while the view moves.
    const fly = (x, y, vx, vy, life, c, leaf) => s.bits.push({ x: x + s.off, y, vx, vy, at: s.t, life, c, leaf });
    const puff = (x, y) => {                                                               // a tap on leaves: a ring where it landed, and leaves fly up
      s.poof = { x: x + s.off, y, at: s.t };
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i - 4.5) * 0.4; fly(x, y, Math.cos(a) * (34 + (i % 3) * 10), Math.sin(a) * (46 + (i % 2) * 16), 1.1, LEAF[1 + (i % 2)], true); }
    };
    // A koala found, by this one or (heard from the room) the other one: they stop, turn to it and act it out (kid),
    // turned to it till the end. Another find during the act starts it again at the point, without the crouch, the hop
    // going on from where it is. While a kid acts (busy), the arrows wait and leaves tapped get no turn.
    const ACT = 0.76, WAVE = 0.3, SHRUG = 0.25;
    const acting = (h) => !!h.k && s.t - h.yay >= 0 && s.t - h.yay < ACT, busy = (h) => acting(h) || (!!h.wk && s.t - h.wave >= 0 && s.t - h.wave < WAVE);
    const spot = (h, k, x) => {
      const e = clamp((s.t - h.yay - 0.06) / 0.3, 0, 1);
      h.yay = acting(h) ? s.t - 0.06 - Math.min(e, 1 - e) * 0.3 : s.t; h.k = k; h.af = h.face = k.x < x ? -1 : 1;
    };
    function find(k) {
      s.got.add(k.id); s.when[k.id] = s.t; s.by[k.id] = who; s.calm = s.t; spot(s.walk, k, s.off + W / 2); s.v = 0;
      if (s.hint === k) s.hint = null;
      beep(660, 880, 1320);
      const p = where(k); plus('+1', clamp(p.x, 10, W - 10), p.y - 10);
      for (let i = 0; i < 4; i++) fly(p.x, p.y, (i - 1.5) * 18, -50 - (i % 2) * 20, 0.9, i % 2 ? '#FFD43A' : '#FFF8E7');   // a few stars fall after the burst
      if (s.tipTill) { s.tipTill = 0; view.tip.textContent = ''; }                          // the advice did its job
      Net.send({ type: 'fx', k: 'look', off: Math.round(s.off) }); s.told = Net.now();        // where they stopped, ahead of the find
      Net.send({ type: 'ev', e: 'find', id: k.id });
      paint();
    }
    // A koala that has been found: a crouch, a hop out with a wave (eased up and down, a little bigger at first), a
    // squash on landing, then it sits there happy with a tick over it. Tapped again it waves again; at a win all wave.
    function cheerful(k, x, y) {
      const since = (m) => s.t - (m[k.id] === undefined ? -9 : m[k.id]), u = Math.min(since(s.when), since(s.again)), z = cfg.size * 1.1;
      if (!K.sprites.koalas) return koala(x, y - 6 - (u < 1.5 ? Math.round(Math.abs(Math.sin(s.t * 5)) * 2) : 0), true);
      if (u < 0.08) return K.figure('koalas', x, y + 1, 'happy', 0, false, z * 0.85);                         // crouching, about to jump
      if (u < 0.5) { const e = (u - 0.08) / 0.42; return K.figure('koalas', x, y - Math.round(Math.sin(e * Math.PI) * 8), 'wave', 0, false, z * (1.3 - 0.3 * e)); }
      if (u < 0.62) return K.figure('koalas', x, y, 'wave', 0, false, z * 0.9);                               // lands, and squats a little
      if (u < 1.8 || (s.over && !s.lost)) return K.figure('koalas', x, y - Math.round(Math.abs(Math.sin(s.t * 8 + k.id)) * 2), 'wave', 0, false, z);
      K.figure('koalas', x, y, 'happy', 0, false, z);
      for (const [dx, dy] of [[-3, 0], [-2, 1], [-1, 2], [0, 1], [1, 0], [2, -1], [3, -2]]) { rect(x + dx, y - 22 + dy + 1, 1, 2, INK); rect(x + dx, y - 22 + dy, 1, 2, '#7CE07C'); }   // a tick: this one is found
    }
    // Help by a koala on the screen: the bush beside it shakes and drops a leaf now and then.
    function rustle(x, y) {
      const j = Math.floor(s.t * 12) % 2;
      if (K.sprites.koalas) { K.figure('koalas', x - 9 + j, y - 2, 'leaves', 0, false, 0.2); K.figure('koalas', x + 9 - j, y - 4, 'leaves', 0, true, 0.2); }
      else { rect(x - 10 + j * 2, y - 6, 4, 2, '#DDE8B0'); rect(x + 6 - j * 2, y - 2, 4, 2, '#DDE8B0'); }
    }
    // An arrow at the edge of the screen, with a little koala by it, pointing the way to one off the screen. It nudges
    // towards the edge, in the koala's direction.
    function arrow(dir, ky) {
      const y = clamp(ky, 40, 192), push = Math.round((Math.sin(s.t * 7) + 1) * 1.5), tip = dir > 0 ? W - 3 - push : 2 + push;
      const tri = (x, n, c) => { for (let i = 0; i < n; i++) rect(x - dir * i, y - i, 1, 2 * i + 1, c); };
      rect(dir > 0 ? tip - 15 : tip + 7, y - 3, 9, 7, INK); tri(tip + dir, 10, INK);
      rect(dir > 0 ? tip - 14 : tip + 7, y - 2, 8, 5, '#FFD43A'); tri(tip, 8, '#FFD43A');
      if (K.sprites.koalas) K.figure('koalas', tip - dir * 23, y + 7, 'peek', 0, dir < 0, 0.24);
    }
    // Four blinking corners round a koala: help that cannot be missed (at the start, and after a long while).
    function corners(x, y, c) {
      const w = 9 + Math.round(Math.sin(s.t * 8)), h = 11 + Math.round(Math.sin(s.t * 8));
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const cx = x + sx * w, cy = y + sy * h;
        rect(sx > 0 ? cx - 3 : cx, cy, 4, 1, c || '#FFD43A'); rect(cx, sy > 0 ? cy - 3 : cy, 1, 4, c || '#FFD43A');
      }
    }
    // A kid on the path (h: s.walk or s.mate), feet at (x, y), acting out what they do, the same on both phones. Walking:
    // the stick or the bunny along ('carry'), the legs as quick as the view goes by. Resting: holding it ('idle',
    // breathing), and every 2-3 s a look the other way for 0.4 s, with a 1 px bob at each turn. A koala found: turned
    // to it, a crouch (60 ms), a point up at it with a 4 px hop while four sparkles fly from the hand to it (300 ms),
    // a cheer with two little bounces (400 ms). A koala found before: a wave back (a 300 ms cheer with a 2 px hop),
    // turned to it. Leaves: a glance there (the tap turned them) and a shrug, palms up (250 ms); walking, a skip. Won:
    // cheering, a little bounce; lost: dizzy, the stick or the bunny behind them. While the hands are busy the stick or
    // the bunny waits at their feet.
    function kid(w, h, x, y, walking, lag, c) {
      const u = s.t - h.yay, wv = s.t - h.wave, m = s.t - h.miss;
      let pose = K.pose(w, 'idle', 'stand'), f = K.loop(s.clk + lag, 1.5), face = h.face, dy = 0, free = true;
      if (acting(h) && !s.lost) {                                                         // (the last koala too: the win waits for it)
        face = h.af; f = K.frame(0);
        if (u < 0.06) { pose = K.pose(w, 'heave', 'jump'); if (pose === 'jump') dy = 2; }                          // the crouch
        else if (u < 0.36) { pose = K.pose(w, 'point', w === 'kel' ? 'shoot' : 'cheer'); dy = -Math.round(Math.sin(((u - 0.06) / 0.3) * Math.PI) * 4); }
        else { pose = 'cheer'; dy = -Math.round(Math.abs(Math.sin(((u - 0.36) / 0.4) * Math.PI * 2)) * 2); }
      } else if (wv >= 0 && wv < WAVE && h.wk && !s.over) { pose = 'cheer'; f = 0; dy = -Math.round(Math.sin((wv / WAVE) * Math.PI) * 2); }
      else if (s.lost) { pose = 'dizzy'; f = 0; }
      else if (s.over) { pose = 'cheer'; f = 0; dy = -Math.round(Math.abs(Math.sin(s.clk * 6 + lag * 4)) * 2); }
      else if (m >= 0 && m < SHRUG && !walking) { pose = K.pose(w, 'shrug', 'stand'); f = 0; dy = -Math.round(Math.sin((m / SHRUG) * Math.PI)); }
      else {
        free = false;
        if (walking) { pose = K.pose(w, 'carry', 'run'); f = h.legs; face = h.dir; if (m >= 0 && m < 0.16) dy = -Math.round(Math.sin((m / 0.16) * Math.PI) * 2); }
        else {                                                                              // looking round, now and then
          const r = s.t - Math.max(h.at + 0.2, h.yay + ACT, h.wave + 0.3, h.miss + 0.4) - 1.2 + lag, q = r % 5, g = q < 2.3 ? q : q - 2.3;
          if (r > 0 && g < 0.4) face = -face;
          if (r > 0 && (g < 0.08 || (g >= 0.4 && g < 0.48))) dy = -1;
        }
      }
      const d = face < 0 ? -1 : 1, behind = pose === 'dizzy';                             // sitting dizzy, the legs are where the gear would lie: it goes behind
      if (free) gearAtFeet(w, behind ? x - (w === 'ken' ? 11 : 34) * d : x, y, behind && w === 'ken' ? d > 0 : d < 0);
      K.hero(w, x, y + dy, pose, f, face < 0);
      if (u >= 0.06 && u < 0.6 && h.k && !s.lost) {                                         // sparkles from the pointing hand to the koala, eased out and in, each with a tail
        const a = K.hand(w, 'point', 0, face < 0), b = where(h.k), sx = x + a.x, sy = y + dy + a.y;
        const at = (e, i) => { const k = e * e * (3 - 2 * e); return [Math.round(sx + (b.x - sx) * k + Math.sin(e * Math.PI) * (i - 1.5) * 6), Math.round(sy + (b.y - sy) * k)]; };
        for (let i = 0; i < 4; i++) {
          const e = (u - 0.06 - i * 0.04) / 0.3; if (e < 0 || e >= 1) continue;
          for (const d of [0.16, 0.08]) if (e - d > 0) { const [tx, ty] = at(e - d, i); rect(tx, ty, 1, 1, d > 0.1 ? c : '#FFF8E7'); }
          const [px, py] = at(e, i), col = i % 2 ? c : '#FFF8E7';
          rect(px - 1, py, 4, 2, INK); rect(px, py - 1, 2, 4, INK);                         // a little twinkle: a plus, with a dark edge
          rect(px - 1, py, 3, 1, col); rect(px, py - 1, 1, 3, col); rect(px, py, 1, 1, '#FFFFFF');
        }
      }
    }
    return {
      s, kind: 'find',
      peek: () => ({ off: s.off, most: most(), t: s.t, out: koalas.filter((k) => !found(k) && (out(k) || hello(k) || nudge(k))).map((k) => ({ id: k.id, ...where(k), wx: k.x })),
        left: koalas.filter((k) => !found(k)).map((k) => ({ id: k.id, ...where(k), wx: k.x })), hint: s.hint && { id: s.hint.id, ...where(s.hint), wx: s.hint.x },
        hello: s.hello && s.hello.id, mate: s.mate.off, tip: view.tip.textContent, bits: s.bits.length }),
      sync(n) {
        live = n;
        for (const id of n.found) if (!(id in s.when)) {                                  // the other one found it: a soft ding, and the stars if it is in view
          s.when[id] = s.t; s.by[id] = mate();
          const k = koalas[id], p = k && where(k);
          if (k && acting(s.mate)) spot(s.mate, k, s.mate.off + W / 2);                  // they act it out (in view; else their pin hops) once they get to where they stopped
          else if (k) Object.assign(s.mate, { k, af: k.x < s.mate.off + W / 2 ? -1 : 1, wait: s.t + 0.6, on: 'yay', go: Math.max(s.mate.go, Math.abs(s.mate.off + W / 2 - s.mate.x) / 0.12) });
          if (k && !s.over) { beep(784); if (p.x > -4 && p.x < W + 4) plus('+1', clamp(p.x, 10, W - 10), p.y - 10, COLOUR[mate()]); }   // one low note: softer than one's own three
        }
        paint();
      },
      fx(m) {
        const h = s.mate;
        if (m.off !== undefined) {                                                         // where they are: there in 0.3 s, at an even pace
          const d = m.off - h.off; if (Math.abs(d) > 0.5) { h.dir = h.face = Math.sign(d); h.at = s.t; h.step = Math.abs(d); }
          h.off = m.off; h.go = Math.max(20, Math.abs(m.off + W / 2 - h.x) / 0.3);
        }
        const at = h.off + W / 2, k = koalas[m.id | 0];                                   // the other one's taps, acted out the same here
        if (m.k === 'miss' && !busy(h)) { h.miss = s.t; if (Math.abs(m.x - at) > 6) h.face = m.x < at ? -1 : 1; }
        if (m.k === 'wave' && k && !acting(h)) { h.wk = k; h.face = k.x < at ? -1 : 1; h.wait = s.t + 0.6; h.on = 'wave'; h.go = Math.max(h.go, Math.abs(at - h.x) / 0.12); }   // (a quick last step there)
      },
      over(won) {
        s.over = true; s.lost = !won; s.endAt = s.t; s.hint = null; s.pan = 0; keys.mark('left', false); keys.mark('right', false); paint();
        s.tipTill = 0; view.tip.textContent = '';                                         // no advice left to give
        const n = total(), both = two || mateHere();
        const all = n >= koalas.length;                                                    // with two the goal may have come down: then some are still up there
        const card = () => view.end(won, won ? (all ? 'Všechny koaly!' : 'Máte je!') : 'Čas vypršel.', won ? (all ? 'Žádná se neschovala.' : `Našli jste ${n} koal.`) : both ? `Našli jste ${n} z ${live.need}. Zkuste to znovu.` : `${who === 'kel' ? 'Našla' : 'Našel'} jsi ${n} z ${live.need}. Zkus to znovu.`);
        if (won) setTimeout(() => { if (view.tip.isConnected) card(); }, 1500); else card();   // a win: first every koala waves in the trees, then the card (unless the scene has gone)
      },
      move(x, y, dx) { s.off = clamp(s.off - dx, 0, most()); s.v = 0; },
      down(x, y) {
        if (s.over) return;
        s.pend = { x, y };                                                                // a miss, unless it is a koala, or the finger drags to look round
        if (s.t < 0) return;                                                               // not started yet: only leaves
        const d = (q) => Math.hypot(q.x - s.off - x, (cfg.hidden ? q.y - 9 : q.y) - y), near = (list) => list.sort((a, b) => d(a) - d(b))[0];
        // A finger is big: a little round each koala counts too. Not while tapping all over (three misses within 1.5 s):
        // then only the koala itself does, so looking pays and mashing does not.
        const slack = s.misses.filter((m) => s.t - m < 1.5).length >= 3 ? 0 : 4;
        const at = (q) => Math.abs(q.x - s.off - x) < 7 + slack && y > q.y - 19 - slack / 2 && y < q.y + 2 + slack * 0.75;
        const k = cfg.hidden ? near(koalas.filter((q) => !found(q) && at(q)))             // hidden ones can be tapped any time: they are just hard to see
          : koalas.find((q) => !found(q) && out(q) && d(q) < 14);
        if (k) { s.pend = null; return find(k); }
        const old = cfg.hidden && near(koalas.filter((q) => found(q) && at(q)));
        if (old) {                                                                         // found already: it waves again (one note: nothing new), and the kid waves back
          s.pend = null; s.again[old.id] = s.t; beep(988);
          if (!acting(s.walk)) { s.walk.wave = s.t; s.walk.wk = old; s.walk.face = old.x < s.off + W / 2 ? -1 : 1; s.v = 0; Net.send({ type: 'fx', k: 'wave', id: old.id, off: Math.round(s.off) }); }
        }
      },
      tap() {
        if (s.pend && !s.over) {
          puff(s.pend.x, s.pend.y); drum('cymbal');                                        // only leaves there: a rustle, nothing lost
          if (!busy(s.walk)) {                                                             // the kid glances there and shrugs
            s.walk.miss = s.t; if (Math.abs(s.pend.x - W / 2) > 6) s.walk.face = s.pend.x < W / 2 ? -1 : 1;
            Net.send({ type: 'fx', k: 'miss', x: Math.round(s.pend.x + s.off) });
          }
          s.misses = s.misses.filter((m) => s.t - m < 3).concat(s.t);
          if (s.misses.length >= 5 && s.t - s.nag > 5) { s.nag = s.t; say('Koukej, co se hýbe!'); }   // tapping all over: look first
        }
        s.pend = null;
      },
      update(dt) {
        if (!s.placed && most() > 0) {                                                     // the picture is there: each to their end of the path
          s.placed = true; s.off = s.walk.last = s.walk.prev = start(who); s.mate.off = start(mate()); s.mate.x = s.mate.prev = s.mate.off + W / 2;
          s.walk.face = s.off > 0 ? -1 : 1; s.mate.face = s.mate.off > 0 ? -1 : 1;     // facing into the forest
          const mid = s.off + W / 2;
          s.hello = koalas.filter((k) => !found(k) && Math.abs(k.x - mid) < W / 2 - 16).sort((a, b) => Math.abs(a.x - mid) - Math.abs(b.x - mid))[0] || null;
        }
        s.t = clock(live); s.clk += dt;
        // The other one where their messages put them, walking there at an even pace; a find or a wave of theirs waits
        // till they get there (they stopped for it), and they stay put while they act it out (catching up after). And
        // everyone's legs as quick as they go.
        const mm = s.mate, mt = mm.off + W / 2, gap = Math.abs(mt - mm.x);
        if (!busy(mm)) mm.x = gap > 120 ? mt : mm.x + Math.sign(mt - mm.x) * Math.min(gap, mm.go * dt);
        if (mm.wait) { const there = Math.abs(mt - mm.x) <= 0.5; if (there) { mm.x = mt; mm[mm.on] = s.t; if (mm.on === 'yay') mm.face = mm.af; } if (there || s.t > mm.wait) mm.wait = 0; }   // (walked on: none)
        for (const [h, x] of [[s.walk, s.off], [s.mate, s.mate.x]]) {
          h.spd += (Math.abs(x - h.prev) / Math.max(dt, 0.001) - h.spd) * Math.min(1, dt * 10); h.prev = x;
          h.legs += dt * 0.6 * clamp(h.spd / SPEED, 0.45, 1.3);
        }
        for (const b of s.bits) {
          b.vy += (b.leaf ? 120 : 160) * dt;
          if (b.leaf) { b.vx *= 1 - 3 * dt; b.vy = Math.min(b.vy, 24); b.x += Math.sin((s.t - b.at) * 9 + b.life * 7) * 10 * dt; }   // leaves flutter down
          b.x += b.vx * dt; b.y += b.vy * dt;
        }
        s.bits = s.bits.filter((b) => s.t - b.at < b.life);
        if (s.over) {
          if (!s.lost && s.t - s.endAt < 2.5 && Math.random() < 0.5) fly(Math.random() * W, 20 + Math.random() * 30, (Math.random() - 0.5) * 30, 10, 1.4, Math.random() < 0.5 ? '#FFD43A' : '#FFF8E7');   // a shower of stars
          return;
        }
        // Walking with the arrows: it speeds up and slows down rather than jerking. The end of the path is shown, not
        // just stopped at: a bump and a low note.
        // While the kid acts out a find or a wave the arrows wait; a drag cuts it short.
        const want = busy(s.walk) ? 0 : s.pan * SPEED;
        s.v += (want - s.v) * Math.min(1, dt * (want ? 8 : 14));
        if (!want && Math.abs(s.v) < 1) s.v = 0;
        const was = s.off; s.off = clamp(s.off + s.v * dt, 0, most());
        if (want && s.off === was) { s.v = 0; if (!s.bumped) { s.bumped = true; s.edge = { at: s.t, dir: s.pan }; s.walk.face = s.pan; beep(196); } }
        if (Math.abs(s.off - s.walk.last) > 0.3) { s.walk.dir = s.walk.face = Math.sign(s.off - s.walk.last); s.walk.at = s.t; s.walk.last = s.off; }   // the view moved: walking
        if (s.walk.at === s.t) { const h = s.walk; if (acting(h) && s.t - h.yay >= 0.36) h.yay = s.t - ACT; if (s.t - h.wave >= 0 && s.t - h.wave < WAVE) h.wave = -9; }
        if (Net.now() - s.told > (s.t - s.walk.at < 0.3 ? 200 : 1500)) { s.told = Net.now(); Net.send({ type: 'fx', k: 'look', off: Math.round(s.off) }); }   // where one is, for the other one's bar
        if (s.t >= cfg.seconds && Net.now() - s.sent > 1000) { s.sent = Net.now(); Net.send({ type: 'ev', e: 'finish' }); }
        if (s.tipTill && s.t > s.tipTill) { s.tipTill = 0; view.tip.textContent = ''; }
        // Help for whoever has found nothing for a while (never before HELP seconds into the hunt): sooner when they are
        // behind the clock, sooner still a koala or two behind (one of two may be stuck or away), and for the last two.
        const left = koalas.filter((k) => !found(k)), lag = (s.t / cfg.seconds - total() / live.need) * live.need;   // in koalas
        const wait = s.t < HELP ? HELP : lag >= 2 ? 3 : left.length <= 2 || lag >= 1 ? 5 : lag > 0 ? 7 : HELP;
        if (s.hint && found(s.hint)) { s.hint = null; s.calm = Math.max(s.calm, s.t - wait + 4); }   // the other one got it: a moment, then the next
        if (!s.hint && left.length && s.t - s.calm >= wait) {
          const mid = s.off + W / 2;
          s.hint = left.reduce((a, b) => (Math.abs(b.x - mid) < Math.abs(a.x - mid) ? b : a)); s.hintAt = s.t; s.near = null;
        }
        const hx = s.hint ? s.hint.x - s.off : 0, side = !s.hint ? null : hx < 0 ? 'left' : hx > W ? 'right' : 'here';   // here once half of it shows
        if (s.hint && (side === 'here') !== s.near) { s.near = side === 'here'; say(s.near ? 'Tady něco šustí!' : 'Jdi za šipkou!'); }
        keys.mark('left', side === 'left'); keys.mark('right', side === 'right');      // the button to press blinks too
        if (side === 'here' && Math.floor(s.t / 0.35) !== Math.floor((s.t - dt) / 0.35)) fly(hx + (Math.random() - 0.5) * 14, s.hint.y - 20, (Math.random() - 0.5) * 10, 0, 1.2, LEAF[Math.floor(Math.random() * 3)], true);
        paint();
      },
      draw() {
        const off = Math.round(clamp(s.off, 0, most()));
        K.background(sc.bg, off, place.look);
        const art = !!K.sprites.koalas;                                                     // drawn koalas once they exist, stand-ins before
        for (const k of koalas) {
          const x = Math.round(k.x - off), y = Math.round(k.y);
          if (x < -14 || x > W + 14) continue;
          if (cfg.hidden && found(k)) { cheerful(k, x, y); continue; }
          if (cfg.hidden && art) {                                                           // small and still; a twitch now and then gives one away
            if (s.hint === k && !s.over) rustle(x, y);
            if (hello(k)) { K.figure('koalas', x, y - Math.round(Math.abs(Math.sin(s.t * 6)) * 2), 'wave', 0, false, cfg.size); continue; }
            if (s.over) { K.figure('koalas', x, y - Math.round(Math.abs(Math.sin(s.t * 6 + k.id)) * 2), 'wave', 0, false, cfg.size); continue; }   // the ones not found come out at the end: there they were
            const tw = out(k) || nudge(k);
            K.figure('koalas', x, y - (tw ? 1 : 0), k.pose, s.t, tw ? Math.floor(s.t * 12) % 2 === 0 : k.x > width() / 2, cfg.size);
            continue;
          }
          if (found(k)) {
            const bob = Math.round(Math.abs(Math.sin(s.t * 5 + k.id)) * 2);
            if (art) K.figure('koalas', x, y + 11 - bob, s.t - (s.when[k.id] || 0) < 1.5 ? 'wave' : 'happy', s.t, k.x > width() / 2); else koala(x, y - bob, true);
            continue;
          }
          if (out(k) || s.lost) { if (art) K.figure('koalas', x, y + 11, k.id % 2 ? 'side' : 'peek', s.t, k.id % 2 && k.x < width() / 2); else koala(x, y, false); }
          else if (soon(k) || s.hint === k) {                                                // a rustle in the leaves, just before
            const j = Math.floor(s.t * 14) % 2;
            if (art) K.figure('koalas', x + j - 1, y + 11, 'leaves', s.t);
            else { rect(x - 8 + j * 2, y - 2, 4, 2, '#DDE8B0'); rect(x + 4 - j * 2, y + 2, 4, 2, '#DDE8B0'); }
          }
        }
        for (const b of s.bits) {                                                           // leaves fluttering, stars falling
          const x = Math.round(b.x - off), y = Math.round(b.y), u = (s.t - b.at) / b.life;
          if (u > 0.7 && Math.floor(s.t * 16) % 2) continue;
          if (b.leaf) { const flat = Math.sin((s.t - b.at) * 12 + b.life * 5) > 0, w = flat ? 3 : 2, h = flat ? 2 : 3; rect(x - 1, y, w + 2, h + 1, '#2E4A1E'); rect(x, y, w, h, b.c); }   // a leaf turning as it falls, with a dark edge to stand out
          else rect(x - 1, y - 1, 2, 2, b.c);
        }
        if (s.poof && s.t - s.poof.at < 0.35) {                                             // where a tap on leaves landed: a ring of puffs spreading out, eased
          const u = (s.t - s.poof.at) / 0.35, r = 3 + (1 - (1 - u) ** 2) * 8, x = Math.round(s.poof.x - off), y = Math.round(s.poof.y);
          for (let i = 0; i < 8; i++) {
            const a = i / 8 * Math.PI * 2, px = Math.round(x + Math.cos(a) * r) - 1, py = Math.round(y + Math.sin(a) * r) - 1;
            rect(px + 1, py + 1, 2, 2, INK); rect(px, py, 2, 2, '#FFF8E7');
          }
        }
        for (const k of koalas) {                                         // a flash and a burst of stars round a koala just found, in the finder's colour
          const u = s.t - (s.when[k.id] === undefined ? -9 : s.when[k.id]); if (u < 0 || u > 0.8) continue;
          const { x, y } = where(k), e = 1 - (1 - u / 0.8) ** 3, c = s.by[k.id] === mate() ? COLOUR[mate()] : '#FFD43A';
          if (u < 0.12) { rect(x - 8, y, 17, 1, '#FFF8E7'); rect(x, y - 8, 1, 17, '#FFF8E7'); }
          for (let i = 0; i < 8; i++) {
            if (u > 0.55 && (i + Math.floor(u * 24)) % 2) continue;
            const a = i / 8 * Math.PI * 2 + 0.4, r = 4 + e * 18;
            rect(Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 1, 2, 2, i % 2 ? c : '#FFF8E7');
          }
        }
        if (!s.over) {
          if (s.hello && hello(s.hello)) { const { x, y } = where(s.hello); if (Math.floor(s.t * 4) % 2 === 0) corners(x, y); }   // this is what a koala looks like
          if (s.hint) {                                                                      // help: corners round it after a long wait, or the way to it
            const { x, y } = where(s.hint);
            if (x >= 0 && x <= W) { if (s.t - s.hintAt > 8 && Math.floor(s.t * 4) % 2 === 0) corners(x, y); }
            else arrow(x < 0 ? -1 : 1, y);
          }
        }
        // the kids on the path: one's own in the middle of the view, the other where they have walked to on theirs
        const bump = s.edge && s.t - s.edge.at < 0.3, mx = Math.round(s.mate.x - off), seen = mateHere() && mx > -20 && mx < W + 20;
        if (seen) kid(mate(), s.mate, mx, PATH - 2, (s.t - s.mate.at < 0.3 && s.mate.step > 2) || s.mate.spd > 30, 0.37, COLOUR[mate()]);   // walking (their messages come every 200 ms), not the last inch
        const nx = bump ? Math.round(Math.sin((s.t - s.edge.at) / 0.3 * Math.PI) * 3) * s.edge.dir : 0;   // bumps into the end of the path and back
        kid(who, s.walk, W / 2 + nx, PATH, s.t - s.walk.at < 0.2 && !bump && (s.pan || s.walk.spd > 16), 0, '#FFD43A');   // a drift of the view after a short press: resting
        if (most() > 0) {                                                                   // where in the forest each of them is: one's own view in yellow, the kids as pins in their colours
          const BW = 56, bx = W / 2 - BW / 2, by = H - 7, at = (wx) => bx + Math.round(wx / width() * BW), vw = Math.max(4, Math.round(W / width() * BW));
          // a find by the other one out of view: their pin hops 2 px and flashes
          const pin = (wx, c, u = 9) => {
            const px = clamp(at(wx), bx + 1, bx + BW - 1), j = u >= 0 && u < 0.3 ? Math.round(Math.sin((u / 0.3) * Math.PI) * 2) : 0, lit = u >= 0 && u < 0.6 && Math.floor(u / 0.08) % 2 === 0;
            rect(px - 2, by - 4 - j, 4, 9, INK); rect(px - 1, by - 3 - j, 2, 7, lit ? '#FFF8E7' : c);
          };
          rect(bx - 1, by - 1, BW + 2, 5, INK); rect(bx, by, BW, 3, '#7A6F6A');
          rect(at(off), by, vw, 3, bump && Math.floor(s.t * 24) % 2 ? '#FFF8E7' : '#FFD43A');
          if (mateHere()) pin(s.mate.x, COLOUR[mate()], seen || s.over ? 9 : s.t - s.mate.yay);
          pin(off + W / 2, COLOUR[who]);
        }
      },
    };
  }

  // The salon: customers come in and wait by the door. Each wants a few things done, in order (wash, cut, dye, dry)
  // and then to pay. Tap a customer to take them by the hand, then tap the place they need next; whoever stands at a
  // place works there, and two at one place work twice as fast. Holding Pracuj down while working makes it go half as
  // fast again. Customers who wait too long walk out; someone being worked on is happy and waits for ever.
  function Salon(sc, place, sn) {
    const cfg = sc.salon, who = me(), ST = cfg.stations, SPEED = 84, max = sn.lives;
    const NAME = { wash: 'umýt', cut: 'ostříhat', dye: 'obarvit', dry: 'vyfoukat', pay: 'zaplatit' };
    const QUEUE = [[14, 284], [42, 284], [70, 284]], CUST = 0.55;                // three chairs in a row along the bottom, by the door
    const home = (w) => (w === 'ken' ? { x: 96, y: 236 } : { x: 124, y: 212 });   // the same on both phones (and clear of the till)
    // A hero's body: where they are and are going, and what they act out (see perform() and kid() below): the way they face
    // (1 right, -1 left), the act of the moment, when they last stopped (a squash), hopped, or pressed Pracuj (a stroke).
    const acting = () => ({ face: 1, act: null, stop: -9, hop: null, press: -9, k: 0 });
    const s = { t: 0, over: false, lost: false, me: { ...home(who), to: null, go: null, walked: [], ...acting() }, mate: { ...home(mate()), to: null, ...acting() }, shout: 0, seenNo: {}, no: null, tipTill: 0, pops: [],
      strays: [], hold: false, tick: 0, syncT: 0, seen: {}, emit: {}, bits: [], taps: [], cash: sn.coins, took: false, hintAt: -9, helpAt: null, rescue: null, joy: -9, wasBusy: false, taught: 0,
      lead: {}, walks: {}, hopC: {} };          // lead: where those led by the hand are drawn; walks: back to a chair by the door; hopC: a customer's hop
    let live = sn;
    const view = stage('<span class="lives"></span><span class="count"></span><span class="cash"><i></i><b></b></span><span class="clock"></span><span class="meter"><i></i></span>', 'Klepni na zákazníka!');
    const say = (text, secs = 2.6) => { view.tip.textContent = text; s.tipTill = s.t + secs; };   // a tip, for a moment (the first one stays till it is done)
    const shout = add('<p class="shout" hidden>NELÍTEJTE!</p>');
    const help = add('<p class="pomoz" hidden>Pomoz!</p>');                                    // over the partner, when a second pair of hands would help
    help.addEventListener('pointerdown', (e) => {
      e.preventDefault(); if (s.over || (s.helpAt === null && s.rescue === null)) return; ripple(s.mate.x, s.mate.y - 20, true); beep(520, 660);
      const q = s.rescue !== null && live.cust.find((c) => c.id === s.rescue);
      if (q) { const p = where(q); return walk(p.x + 12, p.y + 2, { take: q.id }); }               // to take over the one about to walk out
      if (s.helpAt !== null) { const p = spotFor(s.helpAt); walk(p.x, p.y, { st: s.helpAt }); }
    });
    // Pustit, while leading someone who cannot go where they want yet: they wait on a chair by the door again. It sits on
    // the left, by those chairs and away from Pracuj, so a thumb busy with the work never lets go of anyone by mistake.
    // Pracuj, held down while working at a place, makes the work go half as fast again; let go, it goes on as before.
    const keys = pad([{ id: 'drop', label: 'Pustit', side: 'left', hidden: true, press: () => {
      const c = leading(who); if (!c || s.over) return;
      const chair = QUEUE[Math.min([...queued(), c].sort((a, b) => a.id - b.id).indexOf(c), QUEUE.length - 1)][0], door = Math.abs(chair - s.me.x) < 4 ? -s.me.face : chair < s.me.x ? -1 : 1;   // the way to the chair by the door they will sit on
      if (queued().length >= QUEUE.length) { nope('drop'); perform('shrug', door); return say('Židle u dveří jsou plné.'); }
      beep(330, 260); perform('point', door); Net.send({ type: 'ev', e: 'drop', c: c.id });
    } }, { id: 'work', label: 'Pracuj', big: true, press: () => hold(true), release: () => hold(false) }]);
    // A button that can do nothing just now shakes, with a low beep (and a tip saying what to do instead).
    const nope = (id) => {
      beep(180); const b = K.ui.querySelector(`.key[data-k="${id}"]`);
      if (b && b.animate) b.animate([{ transform: 'translateX(-.3em)' }, { transform: 'translateX(.3em)' }, { transform: 'translateX(-.15em)' }, { transform: 'none' }], { duration: 320 });
    };
    function hold(on) {
      if (s.over) return;
      s.hold = on; Net.send({ type: 'ev', e: 'hold', on });
      if (!on) return;
      if (busyAt(who)) {                                                                       // straight into it, on this phone at once: a stroke, and bits fly
        beep(660, 990); s.tick = 0.3; if (s.tipTill) { view.tip.textContent = ''; s.tipTill = 0; }
        s.me.antic = raise(s.me); s.me.press = s.t; s.me.act = null; spray(who, 4); Net.send({ type: 'fx', k: 'stroke', x: s.me.x, y: s.me.y }); return;
      }
      if (s.me.to && s.me.go && s.me.go.st !== undefined) { hop(s.me, 2, 0.16); return beep(520); }   // on the way to a place: a hop (it counts once there)
      nope('work'); s.hintAt = s.t;
      const c = leading(who);
      if (c) { const a = toward(arrowAt(c)); perform('point', a.d, undefined, { up: a.up }); }   // there! (at the arrow over the place they want)
      else perform('look');                                                                   // nothing here to work at: a shrug, looking round
      say(c ? `Chce ${NAME[c.order[c.step]]}. Klepni tam.` : s.helpAt !== null || s.rescue !== null ? 'Běž pomoct!' : 'Klepni na zákazníka.');
    }
    // Where a hairdresser stands to work at a place: beside the customer, on the side the place leaves free, as close as
    // lets the raised fist (the stroke's first frame) reach their head without standing in front of their face; but on
    // the floor, never up on the wall behind the chairs (FLOOR). With the partner there already: on the other side of
    // the customer (squeezed in by the edge of the room at the basin and the dryer), not reaching over the partner.
    const FLOOR = { wash: 140, cut: 137, dye: 137, dry: 152, pay: 0 }, GAP = { wash: 6, cut: 8, dye: 4, dry: 4, pay: 4 };   // (GAP: a little further out where their face is turned to the hero)
    const spot = (i, far) => {
      const st = ST[i], d = Math.sign(st.side || 1) * (far ? -1 : 1), c = live.cust.find((q) => q.at === i) || leading(who) || { id: 0 };
      const h = head({ ...c, at: i }, seat(c, i)), fist = strokeHand(who, 0, d > 0);
      return { x: Math.round(clamp(h.x - fist.x + d * GAP[st.k], 12, W - 12)), y: Math.round(Math.max(FLOOR[st.k] || 0, h.y - fist.y)) };
    };
    const spotFor = (i) => { const a = spot(i), m = s.mate.to || s.mate; return mateHere() && Math.abs(m.x - a.x) < 12 && Math.abs(m.y - a.y) < 12 ? spot(i, true) : a; };   // the partner there already: a step further out
    // Sitting down. The two styling chairs face the mirror, so only the head shows over the back of the chair; at the
    // basin and on the stool under the dryer they sit sideways (the seated sheet, tools/seated.py); at the till they
    // stand. Rows of a customer's picture, for each of the six: the top of the head, the chin, the hip and the knee.
    const HEAD = [8, 12, 0, 8, 24, 12], CHIN = [46, 45, 48, 46, 58, 47], HIP = [86, 86, 83, 84, 91, 88], KNEE = [103, 99, 97, 96, 100, 100];
    const SITS = K.has('seated', 'c0'), BACK = 98, STOOL = { x: 168, y: 142 };                // BACK: the top of the chairs' backs
    function seat(c, i) {
      const st = ST[i], k = c.id % 6;
      if (st.chair) { const chin = k === 4 ? 101 : 97; return { how: 'back', x: st.x, y: chin + (117 - CHIN[k]) * CUST, cx: st.x, top: chin - (CHIN[k] - HEAD[k]) * CUST }; }
      if (SITS && (st.k === 'wash' || st.k === 'dry')) {
        const dry = st.k === 'dry', seatY = dry ? STOOL.y : 122, y = seatY + (115 - KNEE[k]) * CUST, back = dry ? 170 : 21;
        const top = y - (117 - HEAD[k] - (KNEE[k] - HIP[k] - 5)) * CUST;
        return { how: 'side', flip: dry, x: back + (dry ? -14 : 14) * CUST, y, cx: back + (dry ? -3 : 3), top };
      }
      return { how: 'stand', x: st.x, y: st.y + 3, cx: st.x, top: st.y + 3 - 62 };
    }
    // The back of a styling chair, cut out of the picture, to draw in front of whoever sits in it.
    const backs = {};
    function chairBack(i) {
      const img = K.picture(sc.bg); if (!img) return null;
      if (!backs[i]) {
        const x0 = ST[i].x - 23, c = document.createElement('canvas'); c.width = 46; c.height = 26;
        const g = c.getContext('2d'); g.drawImage(img, x0, BACK, 46, 26, 0, 0, 46, 26);
        const d = g.getImageData(0, 0, 46, 26);
        for (let p = 0; p < d.data.length; p += 4) if (0.3 * d.data[p] + 0.59 * d.data[p + 1] + 0.11 * d.data[p + 2] >= 80) d.data[p + 3] = 0;   // the mirror behind stays behind
        g.putImageData(d, 0, 0); backs[i] = { c, x: x0 };
      }
      return backs[i];
    }
    const leading = (w) => live.cust.find((c) => c.by === w);
    const queued = () => live.cust.filter((c) => c.at === -2).sort((a, b) => a.id - b.id);
    const worked = (c) => c.at >= 0 && ST[c.at].k === c.order[c.step];                       // being seen to: the work bar shows instead of what they want
    const body = (w) => (w === who ? s.me : s.mate);
    const busyAt = (w) => { const at = live.workers[w]; return at !== null && at !== undefined && live.cust.some((c) => c.at === at && ST[at].k === c.order[c.step]); };   // hands busy with the work
    const quick = (w) => (w === who ? s.hold : !!(live.hold && live.hold[w]));                // Pracuj held (one's own at once, the partner's as the room says)
    const hands = (i) => ['ken', 'kel'].filter((w) => live.workers[w] === i);
    const tended = (c) => worked(c) && hands(c.at).length > 0;                                 // being worked on just now: happy, no patience lost
    const fedUp = (c) => c.pat <= c.max / 4;                                                   // the cross face: the partner may take them out of the other's hand
    const stuck = (c) => c.by && c.by !== who && fedUp(c) && !body(c.by).to;                     // ... while the other stands about with them
    const rate = (i) => hands(i).reduce((a, w) => a + (quick(w) ? 1.5 : 1), 0);              // how fast the work goes there, as in the room
    // How far the work on someone has got: moved on smoothly between the room's messages at the speed of the hands
    // there (one's own button counting at once), and never back; at the end it stops where it was.
    function progress(c) {
      const key = c.id + ':' + c.step, f = clamp((c.work + Math.max(0, (s.over ? s.endT : s.t) - s.syncT) * rate(c.at)) / cfg.work[ST[c.at].k], 0, 1);
      return (s.seen[key] = Math.max(s.seen[key] || 0, f));
    }
    const head = (c, p) => (ST[c.at] && ST[c.at].k === 'pay' ? { x: ST[c.at].x, y: ST[c.at].y - 22 } : { x: p.cx, y: Math.min(p.top, c.at >= 0 && ST[c.at].k === 'dry' ? 90 : p.top) + 8 });   // where the work goes on
    // Little bits flying off the work: soap bubbles at the basin, snipped hair at the chair, drops of dye, puffs from the
    // dryer, a glint at the till. Many more while Pracuj is held. A burst of stars when a job is done.
    const BITS = {
      wash: () => ({ vx: (Math.random() - 0.5) * 14, vy: -10 - Math.random() * 12, g: 0, life: 0.8, w: 2, col: Math.random() < 0.5 ? '#FFF8E7' : '#BFE8FF' }),
      cut: () => ({ vx: (Math.random() - 0.5) * 26, vy: -8 - Math.random() * 8, g: 90, life: 0.6, w: 1, h: 2, col: Math.random() < 0.5 ? '#5A3B20' : '#C99A5B' }),
      dye: () => ({ vx: (Math.random() - 0.5) * 18, vy: -14 - Math.random() * 10, g: 110, life: 0.55, w: 1, col: Math.random() < 0.5 ? '#8E5BC8' : '#F0448F' }),
      dry: () => ({ vx: (Math.random() < 0.5 ? -1 : 1) * (22 + Math.random() * 16), vy: -3 - Math.random() * 4, g: 0, life: 0.4, w: 3, h: 1, col: '#FFF8E7' }),
      pay: () => ({ vx: (Math.random() - 0.5) * 16, vy: -16 - Math.random() * 10, g: 40, life: 0.5, w: 1, col: '#FFD43A' }),
    };
    const TICK = { wash: 784, cut: 1319, dye: 988, dry: 659, pay: 1568 };                    // the quick tick of work while Pracuj is held
    const burst = (x, y) => { for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; s.bits.push({ x, y, vx: Math.cos(a) * 36, vy: Math.sin(a) * 30 - 8, g: 40, life: 0.5, w: 2, col: k % 2 ? '#FFD43A' : '#FFF8E7', at: s.t }); } };
    const ripple = (x, y, ok) => s.taps.push({ x, y, ok, at: s.t });                       // where a finger landed: a ring on the floor
    const ARROW = ['....#####....', '....#ooo#....', '....#ooo#....', '....#ooo#....', '#####ooo#####', '.#ooooooooo#.', '..#ooooooo#..', '...#ooooo#...', '....#ooo#....', '.....#o#.....', '......#......'];
    function where(c) {                                                                         // where a customer is right now, and how
      if (c.at >= 0) return seat(c, c.at);                                                      // in the chair, at the basin, under the dryer
      const stand = (x, y, walking, flip) => ({ how: 'stand', x, y, cx: x, top: y - 62, walking, flip });
      if (c.by) {                                                                               // by the hand: beside the hero, a step behind (the rope in update())
        const b = body(c.by), L = s.lead[c.id] || { x: b.x - b.face * ROPE, y: b.y + 2 };
        return stand(L.x, L.y, !!b.to || !!L.moved, b.to ? b.to.x < b.x : L.x > b.x);
      }
      // waiting by the door: walking to a chair there (let go, or a chair freed up), over 0.4 s, or up to a second from afar
      const [x, y] = QUEUE[clamp(queued().indexOf(c), 0, QUEUE.length - 1)], w = s.walks[c.id] || (s.walks[c.id] = { x0: x, y0: y, x1: x, y1: y, at: -9, dur: 0.4 });
      if (w.x1 !== x || w.y1 !== y) { const p = walked(w); Object.assign(w, { x0: p.x, y0: p.y, x1: x, y1: y, at: s.t, dur: clamp(Math.hypot(x - p.x, y - p.y) / 150, 0.4, 1) }); }
      const p = walked(w); return stand(p.x, p.y, p.u < 1, p.u < 1 && w.x1 < w.x0);
    }
    const ROPE = 17;                                                                            // how far behind the hero someone led by the hand walks
    const walked = (w) => { const u = clamp((s.t - w.at) / (w.dur || 0.4), 0, 1), e = u * u * (3 - 2 * u); return { x: w.x0 + (w.x1 - w.x0) * e, y: w.y0 + (w.y1 - w.y0) * e, u }; };
    // ---- acting it out: every tap and press shows on the hero at once, and (fx 'act', 'stroke', 'hop') on the partner's phone ----
    // An act is a pose held for a moment, facing d (1 right, -1 left), turning to `then` after: 'take' (a hand held out to a
    // customer, who hops), 'point' (the arm out: at the place they want, at the chairs by the door; `up` at an arrow high
    // over them), 'shrug' (with a shake of the head), 'look' (a shrug, looking left and right: nothing to work at) and
    // 'nudge' (one more stroke, then a point down at the Pracuj button, with a nod).
    // On the run there is no stopping to act: a hop instead, at once (an act would only show once they stop, late).
    // The messages carry where the hero stands, so the partner's phone, still walking them there, puts them there first.
    const ACTS = { take: 0.3, point: 0.4, shrug: 0.4, look: 0.4, nudge: 0.48 };
    function perform(a, d, then, more) {
      const b = s.me; if (b.to) return hop(b, 2, 0.16);
      b.act = { a, at: s.t, d: d || b.face, then: then !== undefined ? then : a === 'look' ? b.face : undefined, ...more };
      Net.send({ type: 'fx', k: 'act', a, d: b.act.d, then: b.act.then, ...more, x: b.x, y: b.y });
    }
    const hop = (b, h, dur) => { b.hop = { at: s.t, h, dur }; if (b === s.me) Net.send({ type: 'fx', k: 'hop', h, dur, x: b.x, y: b.y }); };   // a hop: up h px and down in dur s
    const toward = (p) => { const dx = p.x - s.me.x, dy = s.me.y - 36 - p.y; return { d: dx < 0 ? -1 : 1, up: dy > Math.abs(dx) * 0.6 }; };   // to point at p: which way, and up or level
    const arrowAt = (c) => { const i = ST.findIndex((x) => x.k === c.order[c.step]), p = seat(c, i); return { x: p.cx, y: Math.min(p.top, ST[i].k === 'dry' ? 90 : p.top) - 16 }; };
    const workHead = (w) => { const at = live.workers[w], c = live.cust.find((q) => q.at === at && worked(q)); return c ? head(c, where(c)) : null; };   // where this one's work goes on
    const spray = (w, n) => { const h = workHead(w); if (h) for (let k = 0; k < n; k++) s.bits.push({ ...BITS[ST[live.workers[w]].k](), x: h.x + Math.round((Math.random() - 0.5) * 8), y: h.y, at: s.t }); };
    // The two frames of a stroke, [pose, frame]: the tool up at the head, then struck. Kellyn's own 'tap' raises the fist
    // over her own head, so for the head she reaches up with the arm out ('point' 0), as Kendrick's raised fist does.
    // The strokes go in step on both phones (by the game's clock): 3 a second, 8 while Pracuj is held or pressed again and
    // again. A press strikes at once for 80 ms, the fist up for 40 ms first when it is not up already (landing on a
    // strike, or just after one), and back up for at least 50 ms after: however fast the presses come, each is a stroke.
    const STROKE = { ken: [['tap', 0], ['tap', 1]], kel: [['point', 0], ['tap', 1]] };
    const strokeHand = (w, k, flip) => { const [p, f] = (STROKE[w] || STROKE.ken)[k]; return K.hand(w, p, f, flip); };
    const struck = (b) => s.t - b.press - (b.antic || 0);                                     // how far into a press's strike (below 0: raised first)
    const raise = (b) => (b.k === 1 ? 0.04 : Math.max(0, 0.04 - (s.t - (b.up === undefined ? -9 : b.up))));   // how long to hold the fist up first (40 ms up before each strike)
    const stroke = (w, b) => {
      const u = struck(b); if (u > -0.05 && u < 0.13) return u >= 0 && u < 0.08 ? 1 : 0;
      const [up, down] = quick(w) || u < 0.35 ? [0.07, 0.055] : [0.2, 0.13], p = ((s.t % (up + down)) + up + down) % (up + down); return p < up ? 0 : 1;
    };
    function facing(w, b) {
      if (b.to) return Math.abs(b.to.x - b.x) > 0.5 ? Math.sign(b.to.x - b.x) : b.face;
      const a = b.act;
      if (a) { const u = s.t - a.at; return a.a === 'look' ? (u < 0.15 ? -1 : u < 0.3 ? 1 : a.then) : a.a === 'nudge' && u < 0.08 && busyAt(w) ? facing(w, { ...b, act: null }) : a.d; }
      const h = busyAt(w) && workHead(w);
      return h ? (h.x < b.x ? -1 : 1) : b.face;
    }
    const cash = view.hud.querySelector('.cash');
    const paint = () => {
      hearts(view.hud.firstElementChild, live.lives, max);
      view.hud.children[1].textContent = `${live.served} / ${live.need}`;
      const kc = String(Math.round(s.cash)); if (cash.lastElementChild.textContent !== kc) cash.lastElementChild.textContent = kc;   // the coins in the till, counting up
      const left = clamp(Math.ceil(cfg.seconds - s.t), 0, cfg.seconds); view.hud.querySelector('.clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      view.hud.lastElementChild.firstElementChild.style.width = clamp(live.served / live.need, 0, 1) * 100 + '%';
    };
    paint();
    function walk(x, y, go) {
      const m = s.me;
      if (live.workers[who] !== null && live.workers[who] !== undefined) Net.send({ type: 'ev', e: 'at', st: -1 });   // leaving one's place
      m.to = { x: clamp(x, 10, W - 10), y: clamp(y, go ? 120 : 150, H - 4) }; m.go = go; m.act = null;   // (a place to work at may be up by the chairs)
      m.stray = !go && !leading(who); if (m.stray) s.strays.push(s.t);                          // off across the bare floor, for nothing (with someone by the hand it is looking for the place)
      Net.send({ type: 'fx', k: 'walk', x: m.to.x, y: m.to.y });
    }
    function arrive() {
      const go = s.me.go; s.me.go = null; if (!go) return;
      if (go.take !== undefined) {
        const c = live.cust.find((q) => q.id === go.take), dir = c && where(c).cx < s.me.x ? -1 : 1;
        if (c && c.by && c.by !== who && !fedUp(c)) { beep(180); perform('shrug', dir); return say(`${heroName(c.by)} byl${c.by === 'kel' ? 'a' : ''} rychlejší.`); }   // the partner was quicker
        if (c) { s.hopC[c.id] = s.t; perform('take', dir, undefined, { c: c.id }); }          // turned to them, a hand held out: they hop up and come along
        Net.send({ type: 'ev', e: 'take', c: go.take });
      }
      if (go.st !== undefined) {
        const c = leading(who);
        if (c) Net.send({ type: 'ev', e: 'lead', c: c.id, st: go.st });
        else Net.send({ type: 'ev', e: 'at', st: go.st });
        if (!c && live.workers[mate()] === go.st && live.cust.some((q) => q.at === go.st && worked(q))) hop(s.me, 2, 0.2);   // here to help: a hop, and into it
      }
    }
    // stand-in pictures: a customer whose hair changes as the work is done, and an icon for each kind of work
    function customer(c, p) {
      let { x, y } = p;
      const did = (k) => c.order.indexOf(k) > -1 && c.order.indexOf(k) < c.step;
      const shook = (s.no && s.no.id === c.id && s.t - s.no.at < 0.6 ? Math.round(Math.sin(s.t * 50) * 2) : 0)
        + (!tended(c) && c.pat / c.max < 0.2 ? Math.round(Math.sin(s.t * 31)) : 0);                // shaking their head, or fidgeting, about to walk out
      if (K.has('customers', 'c0')) {                                                              // drawn customers: a new hairdo once only paying is left
        const k = c.id % 6, look = (c.step >= c.order.length - 1 ? 'd' : 'c') + k;
        if (p.how === 'back') {                                                                    // in a styling chair: the head over its back
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, BACK + 25); ctx.clip();
          K.figure('customers', x + shook, y, look, 0, false, CUST); ctx.restore();
          const b = chairBack(c.at); if (b) ctx.drawImage(b.c, b.x, BACK);
        } else if (p.how === 'side') K.figure('seated', x + shook, y, look, 0, p.flip, CUST);       // sitting at the basin, or under the dryer
        else {
          K.figure('customers', x + shook, y - lifted(c, p), look, 0, p.flip, CUST);              // grown-ups as tall as Mamka
        }
        if (did('wash') && !did('dry')) { const t = p.top + 4, h = p.cx; rect(h - 9, t + 10, 1, 2, '#7CC6F2'); rect(h + 8, t + 4, 1, 2, '#7CC6F2'); rect(h + 10, t + 12, 1, 2, '#7CC6F2'); }   // wet hair, dripping
        return;
      }
      const hair = did('dye') ? c.dye : c.hair, long = c.long && !did('cut'), wet = did('wash') && !did('dry');
      const shake = c.no && s.no && s.no.id === c.id && s.t - s.no.at < 0.6 ? Math.round(Math.sin(s.t * 50) * 2) : 0;
      x = Math.round(x) + shake; y = Math.round(y);
      rect(x - 4, y - 8, 3, 8, '#3A2F33'); rect(x + 1, y - 8, 3, 8, '#3A2F33');                  // legs
      rect(x - 6, y - 19, 12, 11, c.shirt);                                                       // body
      rect(x - 5, y - 28, 10, 9, '#E8B58A'); rect(x + 1, y - 25, 2, 2, INK);                     // head and eye
      rect(x - 6, y - 31 - (did('dry') ? 1 : 0), 12, 4 + (did('dry') ? 1 : 0), hair);            // hair, fluffier once dried
      rect(x - 7, y - 29, 3, long ? 12 : 5, hair);
      if (wet) { rect(x - 8, y - 22, 1, 2, '#7CC6F2'); rect(x + 7, y - 27, 1, 2, '#7CC6F2'); }
    }
    // Walking: a step at a time (2 px up and down); taken by the hand: a hop.
    const lifted = (c, p) => { const u = s.t - (s.hopC[c.id] === undefined ? -9 : s.hopC[c.id]); return (p.walking ? Math.round(Math.abs(Math.sin(s.t * 9 + c.id))) * 2 : 0) + (u < 0.2 ? Math.round(Math.sin(u / 0.2 * Math.PI) * 2) : 0); };
    // A hand held: a little arm of skin from the hero's fist on that side (6 px out, 24 up; the hero drawn at bx, by) to
    // the customer's hand.
    function holdHands(c, bx, by) {
      const b = body(c.by); if (b.act && !b.to) return;                                          // (holding out a hand to them, or shrugging: let go for a moment)
      const p = where(c), x = Math.round(p.x), y = Math.round(p.y) - lifted(c, p), side = x < bx ? -1 : 1;
      const fx = bx + side * 6, fy = by - 24, hx = x - side, hy = y - 19;
      if (Math.abs(hx - fx) > ROPE - 6) return;
      const n = Math.max(Math.abs(hx - fx), Math.abs(hy - fy), 1);
      for (let i = 0; i <= n; i++) rect(fx + Math.round((hx - fx) * i / n), fy + Math.round((hy - fy) * i / n), 1, 1, '#E8B58A');
    }
    function icon(k, x, y) {
      x = Math.round(x); y = Math.round(y);
      if (k === 'wash') { rect(x - 5, y - 1, 10, 5, '#3E7BD6'); rect(x - 4, y, 8, 3, '#7CC6F2'); rect(x - 1, y - 5, 2, 3, '#7CC6F2'); }
      if (k === 'cut') { rect(x - 5, y + 1, 3, 3, '#8A8F9C'); rect(x + 2, y + 1, 3, 3, '#8A8F9C'); for (let i = 0; i < 5; i++) { rect(x - 3 + i, y - i, 1, 1, '#46536A'); rect(x + 2 - i, y - i, 1, 1, '#46536A'); } }
      if (k === 'dye') { rect(x - 3, y - 2, 6, 7, '#8E5BC8'); rect(x - 2, y - 5, 4, 3, '#FFF8E7'); rect(x - 2, y, 4, 1, '#F0448F'); }
      if (k === 'dry') { rect(x - 5, y - 3, 8, 5, '#F0448F'); rect(x + 3, y - 2, 3, 3, '#46536A'); rect(x - 3, y + 2, 3, 4, '#F0448F'); }
      if (k === 'pay') { rect(x - 4, y - 4, 8, 8, '#E6B340'); rect(x - 3, y - 3, 6, 6, '#FFD43A'); rect(x - 1, y - 2, 2, 4, '#B98850'); }
    }
    function bubble(c, p) {                                                                       // what they want next, and how patient they still are
      const k = c.order[c.step], ready = c.at >= 0 && ST[c.at].k !== k, b = ready ? Math.round(Math.abs(Math.sin(s.t * 6)) * 2) : 0;
      const x = clamp(Math.round(p.cx), 14, W - 14), y = Math.round(Math.min(p.top, p.how === 'side' && p.flip ? 90 : p.top)) - 20 - b;
      rect(x - 8, y - 8, 16, 15, INK); rect(x - 7, y - 7, 14, 13, '#FFF8E7');
      icon(k, x, y - 1);
      patience(c, x, y + 9);
    }
    // How patient someone still is: a face that goes from glad to cross, at the start of a thick bar running down; nearly
    // out of patience, both blink red. (Nobody loses patience while being worked on, so then the work card shows instead.)
    const MOOD = {
      glad: ['.#######.', '#ooooooo#', '#oo#o#oo#', '#oo#o#oo#', '#ooooooo#', '#o#ooo#o#', '#oo###oo#', '#ooooooo#', '.#######.'],
      meh: ['.#######.', '#ooooooo#', '#oo#o#oo#', '#oo#o#oo#', '#ooooooo#', '#ooooooo#', '#oo###oo#', '#ooooooo#', '.#######.'],
      cross: ['.#######.', '#ooooooo#', '#o#ooo#o#', '#oo#o#oo#', '#oo#o#oo#', '#ooooooo#', '#oo###oo#', '#o#ooo#o#', '.#######.'],
    };
    function patience(c, x, y) {
      const f = clamp(c.pat / c.max, 0, 1), mood = f > 0.5 ? 'glad' : f > 0.25 ? 'meh' : 'cross', blink = mood === 'cross' && Math.sin(s.t * 12) > 0;
      rect(x - 10, y, 23, 5, INK); rect(x - 4, y + 1, Math.max(1, Math.round(16 * f)), 3, mood === 'glad' ? '#1FA463' : mood === 'meh' ? '#FFD43A' : blink ? '#FF8A7A' : '#CC2233');
      bits(MOOD[mood], x - 13, y - 2, mood === 'glad' ? '#7CE07C' : mood === 'meh' ? '#FFD43A' : blink ? '#CC2233' : '#F26B5B');
    }
    return {
      s, kind: 'salon',
      peek: () => ({ me: { x: s.me.x, y: s.me.y, walking: !!s.me.to }, mine: leading(who) && leading(who).id, workers: live.workers, stations: ST.map((st, i) => ({ k: st.k, i, x: st.x, y: st.y, busy: live.cust.some((c) => c.at === i) })),
        cust: live.cust.map((c) => ({ id: c.id, at: c.at, by: c.by, want: c.order[c.step], work: c.work, pat: c.pat / c.max, ...where(c) })),
        working: busyAt(who), hold: s.hold, hero: s.me.shown, mateHero: s.mate.shown, act: s.me.act && s.me.act.a, mateAct: s.mate.act && s.mate.act.a, help: s.helpAt, rescue: s.rescue, shout: s.shout, coins: live.coins, shown: Math.round(s.cash), tip: view.tip.textContent }),
      sync(n) {
        for (const c of n.cust) {
          const was = live.cust.find((q) => q.id === c.id);
          if (was && c.step > was.step && was.at >= 0) { const h = head(was, where(was)); burst(h.x, h.y); }    // a job done: a burst of stars
          if (c.by === who && was && was.at >= 0 && was.by !== who) { beep(660, 880); say(`Hotovo! Teď chce ${NAME[c.order[c.step]]}.`); }
          if (was && was.by === who && c.by && c.by !== who) { beep(520, 660); say(`${heroName(c.by)} ti pomáhá.`); }   // nearly out of patience in this one's hand: the other took them on
          const L = s.lead[c.id];
          if (was && was.by && !c.by && c.at === -2 && L) s.walks[c.id] = { x0: L.x, y0: L.y, x1: L.x, y1: L.y, at: -9, dur: 0.4 };   // let go: they walk from here to a chair by the door
          if (was && was.at >= 0 && c.by && !L) s.lead[c.id] = { x: where(was).cx, y: body(c.by).y + 2 };   // up out of the chair, on its side of the hero
        }
        for (const c of n.cust) if (c.no && c.no !== s.seenNo[c.id]) {
          s.seenNo[c.id] = c.no;
          if (c.by === who) {
            s.no = { id: c.id, at: s.t }; s.hintAt = s.t; beep(180); const st = ST.find((x) => x.k === c.order[c.step]), i = ST.indexOf(st); say(n.cust.some((q) => q.at === i) ? 'Tam už někdo sedí.' : `Teď chce ${NAME[c.order[c.step]]}.`);
            const L = s.lead[c.id]; if (!s.me.to) perform('shrug', L && L.x < s.me.x ? -1 : 1, st.x < s.me.x ? -1 : 1);   // a shrug to them, then a look at where they want to go
          }
        }
        // someone leaves: paid, with coins at the till and in the bar, or fed up, with a cross little cloud where they stood
        const gone = live.cust.filter((c) => !n.cust.some((q) => q.id === c.id));
        if (n.served > live.served) {
          const p = ST.find((x) => x.k === 'pay'), got = n.coins - live.coins;
          s.pops.push({ coin: true, x: p.x + 4, y: p.y - 40, at: s.t }); beep(880, 1100); s.joy = s.t;
          if (got > 0) plus(`+${got} Kč`, p.x, p.y - 46);
          cash.classList.remove('pop'); void cash.offsetWidth; cash.classList.add('pop');
          if (n.served === n.need - 1) cheer('Ještě jeden!'); else if (n.served === 1) cheer('Super!');    // the last customer is the finale
        }
        if (n.lives < live.lives) {
          for (const c of gone) { const p = where(c); s.pops.push({ coin: false, x: p.x, y: p.y - 50, at: s.t }); }
          const el = view.hud.firstElementChild; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); beep(220, 160);
        }
        if (live.paused && !n.paused && s.hold) Net.send({ type: 'ev', e: 'hold', on: true });   // back from a pause with a finger still on Pracuj (the room let go of it)
        live = n; s.syncT = s.t; paint(); keys.show('drop', !s.over && !!leading(who));
      },
      fx(m) {
        const b = s.mate;
        if (m.k === 'walk') { b.to = { x: m.x, y: m.y }; b.act = null; }
        else if (b.to && Math.abs(b.to.x - m.x) < 1 && Math.abs(b.to.y - m.y) < 1) { b.x = b.to.x; b.y = b.to.y; b.to = null; b.stop = s.t; }   // already there on their phone: there now
        if (m.k === 'act' && ACTS[m.a]) {                                                         // the partner's act, played the same here
          b.act = { a: m.a, at: s.t, d: m.d === -1 ? -1 : 1, then: m.then, up: !!m.up };
          if (m.a === 'take' && m.c !== undefined) s.hopC[m.c] = s.t;
          if (m.a === 'nudge') spray(mate(), 3);
        }
        if (m.k === 'stroke') {                                                                   // each of the partner's presses on Pracuj
          const u = struck(b);                                                                    // (two come close together over the network: the second right after the first)
          if (u > -0.05 && u < 0.08) b.next = b.press + (b.antic || 0) + 0.13; else { b.antic = raise(b); b.press = s.t; b.next = 0; }
          b.act = null; spray(mate(), 4);
        }
        if (m.k === 'hop') b.hop = { at: s.t, h: clamp(+m.h || 2, 1, 4), dur: clamp(+m.dur || 0.2, 0.1, 0.4) };
      },
      over(won) { s.over = true; s.endT = s.t; s.lost = !won; s.cash = live.coins; shout.hidden = true; help.hidden = true; paint(); view.end(won, won ? 'Zvládnuto!' : 'Zákazníci utekli.', won ? `Obsloužili jste ${live.served} zákazníků a v kase je ${live.coins} korun.` : `Obsloužili jste ${live.served} z ${live.need}. Zkuste to ještě jednou.`); },
      // A tap answers at once on this phone: a ring where the finger landed and a beep, then the walk. Leading someone to
      // a place they do not want, or one where someone sits, is refused before walking: they shake their head and the
      // arrow over the right place jumps.
      down(x, y) {
        if (s.over || y < 22) return;
        if (s.t < 0) { ripple(x, y, false); return hop(s.me, 3, 0.16); }                           // not yet: 2, 1, Start! (a hop: ready!)
        const mineNow = leading(who);
        const hit = live.cust.filter((q) => !q.by || stuck(q)).map((q) => ({ q, p: where(q) })).find(({ p }) => Math.abs(p.cx - x) < 14 && y > p.top - 26 && y < p.y + 3);
        const no = (text) => {                                                                     // a shrug to the one by the hand, then a look at where they want to go
          ripple(x, y, false); beep(180); s.no = { id: mineNow.id, at: s.t }; s.hintAt = s.t; say(text);
          const L = s.lead[mineNow.id], a = arrowAt(mineNow); perform('shrug', L && L.x < s.me.x ? -1 : 1, a.x < s.me.x ? -1 : 1);
        };
        if (mineNow) {
          const i = hit && hit.q.at >= 0 ? hit.q.at : ST.findIndex((st) => Math.abs(st.x - x) < 18 && y > st.y - 48 && y < st.y + 28);
          if (i > -1) {
            const want = mineNow.order[mineNow.step];
            if (ST[i].k !== want) return no(`Chce ${NAME[want]}.`);
            if (live.cust.some((q) => q.at === i)) return no('Tam už někdo sedí.');
            ripple(x, y, true); beep(440); const p = spotFor(i); return walk(p.x, p.y, { st: i });
          }
          if (hit) return no('Už někoho vedeš.');                                                    // one at a time
          ripple(x, y, false); return walk(x, y, null);
        }
        if (hit && worked(hit.q)) {                                                                // being worked on: help, never pull them away
          ripple(x, y, true);
          if (live.workers[who] !== hit.q.at) { beep(440); const i = hit.q.at, p = spotFor(i); return walk(p.x, p.y, { st: i }); }
          beep(520); if (busyAt(who)) { spray(who, 3); perform('nudge', 1); }                     // one more stroke, then a point down at Pracuj
          return say(s.hold ? 'Ještě chvilku!' : 'Drž Pracuj!');
        }
        if (hit) {                                                                                 // a customer to take: one waiting, or one left at a place
          ripple(x, y, true); beep(520); if (!s.took) { s.took = true; view.tip.textContent = ''; }
          const p = hit.q.at >= 0 ? spotFor(hit.q.at) : { x: hit.p.x + 12, y: hit.p.y + 2 };
          return walk(p.x, p.y, { take: hit.q.id });
        }
        const i = ST.findIndex((st) => Math.abs(st.x - x) < 18 && y > st.y - 48 && y < st.y + 28);
        if (i > -1) { ripple(x, y, true); beep(440); const p = spotFor(i); return walk(p.x, p.y, { st: i }); }
        ripple(x, y, false); walk(x, y, null);
      },
      update(dt) {
        s.t = clock(live);
        for (const b of s.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; }        // (the bits fly on after the end too)
        s.bits = s.bits.filter((b) => s.t - b.at < b.life);
        if (s.over) return;                                                                       // (the clock runs on for the hops of joy)
        for (const b of [s.me, s.mate]) {
          if (!b.to) continue;
          const dx = b.to.x - b.x, dy = b.to.y - b.y, d = Math.hypot(dx, dy), step = SPEED * dt;
          if (Math.abs(dx) > 0.5) b.face = Math.sign(dx);
          if (d <= step) { b.x = b.to.x; b.y = b.to.y; b.to = null; b.stop = s.t; if (b === s.me) arrive(); }   // (stopping: a squash)
          else { b.x += dx / d * step; b.y += dy / d * step; if (b === s.me && s.me.stray) s.me.walked.push([s.t, step]); }
        }
        for (const [w, b] of [[who, s.me], [mate(), s.mate]]) {
          if (b.next && s.t >= b.next) { b.press = b.next; b.antic = 0; b.next = 0; }
          if (b.act && s.t - b.act.at >= ACTS[b.act.a]) { b.face = b.act.then || b.act.d; b.act = null; }   // the act done: facing where it left them
          const work = busyAt(w) && !b.to && !b.act, k = work ? stroke(w, b) : 0;                // each stroke landing: two more bits off the work
          if (k && !b.k) spray(w, 2);
          if (!k && b.k) b.up = s.t; b.k = k; if (work) b.face = facing(w, b);
        }
        // Led by the hand, as on a rope: never more than ROPE px from the hero, at their depth and 2 px nearer, a step
        // behind (so both faces show: the hero's looks ahead, theirs at the hero); but 2 px further back while the hero
        // walks their way or past them, so the hero passes in front, whole. Standing still, they step aside to stand by
        // the hero rather than on them. Off the hand: forgotten.
        for (const c of live.cust) {
          if (!c.by) { delete s.lead[c.id]; continue; }
          const b = body(c.by);
          let L = s.lead[c.id];
          if (!L) { const w = s.walks[c.id], p = w && walked(w); L = s.lead[c.id] = p ? { x: p.x, y: p.y } : { x: b.x + facing(c.by, b) * ROPE, y: b.y + 2 }; }   // just taken: from their chair by the door, or up out of the one at a place, beside the hero
          const x0 = L.x;
          L.x = clamp(L.x, b.x - ROPE, b.x + ROPE);
          const past = Math.abs(L.x - b.x) < ROPE - 3 || (b.to && Math.sign(b.to.x - b.x) === Math.sign(L.x - b.x));
          const dy = L.dy === undefined ? 2 : L.dy; L.dy = dy + clamp((past ? -2 : 2) - dy, -60 * dt, 60 * dt); L.y = b.y + L.dy;
          if (!b.to && Math.abs(L.x - b.x) < ROPE) { const side = Math.sign(L.x - b.x) || -b.face; L.x += clamp(b.x + side * ROPE - L.x, -SPEED * dt, SPEED * dt); }
          L.moved = Math.abs(L.x - x0) > 0.01;
        }
        for (const id in s.walks) if (!live.cust.some((c) => c.id === +id && c.at === -2)) delete s.walks[id];
        // Mamka does not like running about her salon. Only real running about counts: to and fro over the bare floor, four
        // times or more and most of six seconds on end. Walking to customers and places never does, nor looking for the
        // place with a customer by the hand.
        s.me.walked = s.me.walked.filter(([t]) => s.t - t < 6); s.strays = s.strays.filter((t) => s.t - t < 6);
        if (sc.cast && s.me.walked.reduce((a, [, d]) => a + d, 0) > 380 && s.strays.length >= 4 && (!s.shout || s.t - s.shout > 15)) { s.shout = s.t; beep(300, 300); }
        if (s.tipTill && s.t > s.tipTill) { view.tip.textContent = ''; s.tipTill = 0; }
        shout.hidden = !(s.shout && s.t - s.shout < 2);
        // the work: bits flying off it (more of them for each hand holding Pracuj), and a quick tick while one's own is held
        for (const c of live.cust) {
          if (!tended(c)) continue;
          const i = c.at; s.emit[i] = (s.emit[i] || 0) + dt * hands(i).reduce((a, w) => a + (quick(w) ? 9 : 3), 0);
          for (; s.emit[i] >= 1; s.emit[i]--) { const h = head(c, where(c)); s.bits.push({ ...BITS[ST[i].k](), x: h.x + Math.round((Math.random() - 0.5) * 8), y: h.y, at: s.t }); }
        }
        if (s.hold && busyAt(who) && (s.tick -= dt) <= 0) { s.tick = 0.28; beep(TICK[ST[live.workers[who]].k]); }
        s.cash += (live.coins - s.cash) * Math.min(1, dt * 5); if (Math.abs(live.coins - s.cash) < 1) s.cash = live.coins;
        // "Pomoz!" over the partner while they work alone at a job that a second pair of hands would get done sooner,
        // and this one is free to come; tapping it (or the customer) brings the help
        const at = live.workers[mate()], c = mateHere() && at !== null && at !== undefined ? live.cust.find((q) => q.at === at && worked(q)) : null;
        const free = !leading(who) && !busyAt(who) && live.workers[who] !== at && !(s.me.go && s.me.go.st === at);
        const left = c ? cfg.work[ST[at].k] * (1 - progress(c)) / Math.max(1, rate(at)) : 0;
        s.helpAt = c && free && left > (s.helpAt === at ? 0.8 : 1.6) ? at : null;
        // or the partner leads someone about to walk out: come and take them on (first, as it matters more)
        const lost = mateHere() && !leading(who) ? live.cust.find(stuck) : null;
        s.rescue = lost && !(s.me.go && s.me.go.take === lost.id) ? lost.id : null;
        help.hidden = s.helpAt === null && s.rescue === null;
        if (!help.hidden) { const pos = pinAt([clamp(Math.round(s.mate.x), 24, W - 24), Math.round(s.mate.y) - 54]); if (help.dataset.at !== pos) { help.dataset.at = pos; help.style.cssText = pos; } }
        // Starting work, what was said before is done with. The first jobs say how to hurry them (not the quick one at
        // the till), and that goes with the job.
        const busy = busyAt(who), TEACH = 'Drž Pracuj, půjde to rychleji!';
        if (busy && !s.wasBusy) {
          view.tip.textContent = ''; s.tipTill = 0;
          if (!s.hold && s.taught < 2 && ST[live.workers[who]].k !== 'pay') { s.taught++; say(TEACH, 3); }
        } else if (!busy && s.wasBusy && view.tip.textContent === TEACH) { view.tip.textContent = ''; s.tipTill = 0; }
        s.wasBusy = busy; keys.mark('work', busy && !s.hold);                                   // the button blinks while there is work to hurry
        paint();
      },
      draw() {
        K.background(sc.bg, 0, place.look);
        const mine = leading(who), want = mine ? ST.findIndex((st) => st.k === mine.order[mine.step]) : -1;
        ST.forEach((st, i) => {                                                                   // the places to work, as mats on the floor
          if (!st.chair) { if (K.has('stations', st.k)) K.figure('stations', st.x, st.y + 2, st.k, 0, st.k === 'dry' && !SITS, 0.64); else { rect(st.x - 13, st.y - 3, 26, 9, INK); rect(st.x - 12, st.y - 2, 24, 7, '#FFF8E7'); icon(st.k, st.x, st.y + 1); } }
          if (st.k === 'dry' && SITS) {                                                           // a stool in front of the dryer, to sit on under the hood
            rect(STOOL.x - 9, STOOL.y - 1, 18, 4, '#8D8C96'); rect(STOOL.x - 8, STOOL.y, 16, 2, '#3B3A42');
            rect(STOOL.x - 1, STOOL.y + 3, 3, 8, '#B8BEC6'); rect(STOOL.x - 7, STOOL.y + 11, 15, 2, '#55545C'); rect(STOOL.x - 8, STOOL.y + 12, 2, 2, INK); rect(STOOL.x + 7, STOOL.y + 12, 2, 2, INK);
          }
          if (st.k !== 'pay') {                                                                   // a little sign on the wall: what is done here (blinking where the one in hand wants to go)
            const py = 38; if (i === want && Math.sin(s.t * 10) > -0.3) rect(st.x - 10, py - 9, 20, 18, '#FFD43A');
            rect(st.x - 8, py - 7, 16, 14, INK); rect(st.x - 7, py - 6, 14, 12, '#FFF8E7'); icon(st.k, st.x, py - 1);
          }
        });
        const things = [];                                                                        // everyone on the floor, drawn from the back to the front
        for (const c of live.cust) {
          const p = where(c);
          things.push([p.how === 'back' ? BACK + 25 : p.y, () => {
            customer(c, p);
            if (c.at >= 0 && ST[c.at].k === 'dry' && p.how === 'side') { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, 108); ctx.clip(); K.figure('stations', ST[c.at].x, ST[c.at].y + 2, 'dry', 0, false, 0.64); ctx.restore(); }   // the hood, down over their head
            if (!worked(c)) bubble(c, p);
          }]);
        }
        if (sc.cast) things.push([286, () => K.figure(sc.cast[0], 178, 286 - (s.t - s.joy < 0.5 ? Math.round(Math.sin((s.t - s.joy) / 0.5 * Math.PI) * 6) : 0), s.t - s.joy < 0.5 ? 'joy' : s.shout && s.t - s.shout < 2 ? 'front' : 'three', s.t, true)]);   // Mamka keeps an eye on things from the corner, and jumps for joy at every customer who pays
        // The heroes, acting out what they do (facing(), stroke() and the acts above): running on a walk, the act of the
        // moment, strokes at work with the tool of the job in the fist (shampoo, scissors, dye, the dryer; a coin at the till),
        // or standing and breathing; a squash on stopping and on each press of Pracuj, hops, and at the end hops of joy or
        // dizzy. At work they are drawn in front of the one they work on.
        const TOOL = { wash: 'shampoo', cut: 'scissors', dye: 'dye', dry: 'dryer' };
        const kid = (w, b, lag) => {
          const flip = facing(w, b) < 0, a = b.act, u = a ? s.t - a.at : 9, work = busyAt(w) && !b.to;   // (the breath's clock: + 9 s, as a frame must not come from a time below 0, the countdown's)
          let pose = 'stand', fr = K.loop(s.t + 9 + lag, 1.5), y = b.y, squash = s.t - b.stop < 0.06, wig = 0, k = -1;
          if (s.over) { if (s.lost) { pose = 'dizzy'; fr = s.t; } else { pose = 'cheer'; fr = 0; y -= Math.round(Math.abs(Math.sin((s.t + lag) * Math.PI * 2.2)) * 4); } }
          else if (b.to) { pose = 'run'; fr = s.t * 0.7; }
          else if (a && (a.a === 'take' || a.a === 'point')) { pose = 'point'; fr = K.frame(a.up ? 0 : 1); }
          else if (a && (a.a === 'shrug' || a.a === 'look')) { pose = 'shrug'; fr = 0; if (a.a === 'shrug') wig = [0, 1, 0, -1][Math.floor(u / 0.05) % 4]; }
          else if (a && a.a === 'nudge') { if (u < 0.08 && work) k = 1; else { pose = 'point'; fr = K.frame(1); if (u > 0.2 && u < 0.32) y += 1; } }
          else if (work) { k = stroke(w, b); const v = struck(b); if (v >= 0 && v < 0.08) squash = true; }
          if (k >= 0) { pose = (STROKE[w] || STROKE.ken)[k][0]; fr = K.frame(STROKE[w] ? STROKE[w][k][1] : k); y += k; }   // the tool up at the head, then struck (the body dips 1 px)
          if (b.hop && !s.over) { const v = s.t - b.hop.at; if (v < b.hop.dur) y -= Math.round(Math.sin(v / b.hop.dur * Math.PI) * b.hop.h); else if (v < b.hop.dur + 0.06) squash = true; }
          const x = Math.round(b.x); y = Math.round(y); b.shown = { pose, k, flip, x, y, squash, wig };   // (what shows, for the tests)
          ctx.save(); ctx.translate(x, y); if (squash) ctx.scale(1.04, 0.96);                      // the squash: 2 px lower, wider
          if (wig) {                                                                              // the shrug's shake of the head: the head drawn by itself, 1 px aside
            ctx.save(); ctx.beginPath(); ctx.rect(-40, -34, 80, 40); ctx.clip(); K.hero(w, 0, 0, pose, fr, flip); ctx.restore();
            ctx.beginPath(); ctx.rect(-40, -90, 80, 56); ctx.clip(); K.hero(w, wig, 0, pose, fr, flip);
          } else K.hero(w, 0, 0, pose, fr, flip);
          ctx.restore();
          const led = leading(w); if (led && !s.over) holdHands(led, x, y);
          if (k < 0) return;
          const kind = ST[live.workers[w]] && ST[live.workers[w]].k, h = strokeHand(w, k, flip), tx = x + h.x * (squash ? 1.04 : 1), ty = y + h.y * (squash ? 0.96 : 1);
          if (TOOL[kind] && K.has('salonkit', TOOL[kind])) K.figure('salonkit', tx, ty + 4, TOOL[kind], 0, kind === 'dry' ? !flip : flip, 0.18);   // (the dryer's nozzle to the head)
          else if (kind) icon(kind, tx, ty);
        };
        const depth = (w, b) => { const c = busyAt(w) && live.cust.find((q) => q.at === live.workers[w]), p = c && where(c); return p ? Math.max(b.y, (p.how === 'back' ? BACK + 25 : p.y) + 0.5) : b.y; };
        if (mateHere()) things.push([depth(mate(), s.mate), () => kid(mate(), s.mate, 0.3)]);
        things.push([depth(who, s.me), () => kid(who, s.me, 0)]);
        things.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());
        // How far the work has got, on top of everyone: a card with the job and a thick bar filling smoothly, with arrows
        // running through it while the work goes quicker (Pracuj held, or both at it). Left alone, the card rises and
        // shows how patient they still are, to call someone back.
        ST.forEach((st, i) => {
          const c = live.cust.find((q) => q.at === i);
          if (!c || st.k !== c.order[c.step]) return;
          const p = where(c), f = progress(c), r = rate(i), bx = clamp(Math.round(p.cx), 14, W - 14), by = Math.round(Math.min(p.top, st.k === 'dry' ? 90 : p.top)) - (r ? 12 : 22);
          if (!r && Math.sin(s.t * 8) > 0) rect(bx - 14, by - 10, 28, 20, '#FFD43A');
          rect(bx - 13, by - 9, 26, 18, INK); rect(bx - 12, by - 8, 24, 12, '#FFF8E7'); icon(st.k, bx - (r > 1 ? 4 : 0), by - 3);
          rect(bx - 12, by + 5, Math.max(1, Math.round(24 * f)), 3, r > 1 && Math.sin(s.t * 20) > 0 ? '#7CE07C' : '#1FA463');
          for (let k = 0; k < (r >= 2.5 ? 3 : r >= 2 ? 2 : r > 1 ? 1 : 0); k++) {                  // >, >>, >>>: how much quicker
            const cx = bx + 2 + k * 3 + Math.floor(s.t * 10) % 2;
            for (let j = 0; j < 5; j++) rect(cx + (j < 3 ? j : 4 - j), by - 6 + j, 1, 1, '#E0862E');
          }
          if (!r) patience(c, bx, by + 13);
        });
        // where the one in hand wants to go: an arrow bouncing over the seat (it jumps when they were led wrong)
        if (mine && want > -1 && !live.cust.some((q) => q.at === want)) {
          const p = seat(mine, want), big = s.t - s.hintAt < 1, b = Math.round(Math.abs(Math.sin(s.t * (big ? 12 : 6))) * (big ? 6 : 3));
          bits(ARROW, Math.round(p.cx) - 6, Math.round(Math.min(p.top, ST[want].k === 'dry' ? 90 : p.top)) - 16 - b, '#FFD43A');
        }
        // the very first customer: a hand points at them until someone is taken by the hand
        const first = !s.took && !mine && queued()[0];
        if (first) { const p = where(first), b = Math.round(Math.abs(Math.sin(s.t * 5)) * 3); bits(HAND, Math.round(p.cx) + 6 + b, Math.round(p.top) + 24 + b, '#FFF8E7'); }
        for (const b of s.bits) rect(b.x, b.y, b.w, b.h || b.w, b.col);
        s.taps = s.taps.filter((p) => s.t - p.at < 0.35);
        for (const p of s.taps) {                                                                 // a ring spreading where the finger landed
          const u = (s.t - p.at) / 0.35, r = 2 + u * 8;
          for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; rect(p.x + Math.cos(a) * r - 1, p.y + Math.sin(a) * r * 0.6 - 1, 2, 2, p.ok ? '#FFD43A' : '#FFF8E7'); }
        }
        s.pops = s.pops.filter((p) => s.t - p.at < 0.9);
        for (const p of s.pops) {
          const u = (s.t - p.at) / 0.9, y = Math.round(p.y - u * 18);
          if (p.coin) { for (let k = 0; k < 3; k++) { rect(p.x - 8 + k * 6, y - k * 3, 6, 6, '#B8862A'); rect(p.x - 7 + k * 6, y - k * 3 + 1, 4, 4, '#FFD43A'); } }    // coins into the till
          else { rect(p.x - 7, y - 3, 14, 7, '#7A6F6A'); rect(p.x - 5, y - 5, 10, 11, '#7A6F6A'); for (let k = 0; k < 4; k++) rect(p.x - 4 + k * 2, y - 1 + (k % 2) * 2, 2, 2, '#CC2233'); }   // a cross little cloud
        }
      },
    };
  }

  // ---- the kitchen (play 'kitchen'): cooking from the great-grandmothers' recipes ----
  // Prababi Dalal's in Jáchymov and prababi Maruška's in Ostrov (WORLD.cookbook). Learning, one dish at a time with a
  // grown-up reading out the recipe (KitchenLearn), and a busy kitchen full of orders (KitchenServe); the rules are the
  // room's (Room.kitchen). The food, the dishes and the stations have no pictures yet: they are drawn here, pixel by
  // pixel, in the colours the cookbook gives them.
  const BOOK = WORLD.cookbook, K8 = Room.kitchen;
  for (const p of WORLD.places) for (const sc of p.scenes) if (sc.play === 'kitchen' && sc.kitchen.mode === 'serve') {   // a level put together wrong says so (the console), once
    const bad = K8.check(BOOK, sc); if (bad.length) console.warn(`kitchen ${sc.id}: ${bad.join('; ')}`);
  }
  const kTint = (hex, k) => '#' + [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).map((v) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)).toString(16).padStart(2, '0')).join('');   // lighter (k > 0) or darker
  const kMix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');   // a, turning k of the way to b
  const kFried = (hex, k) => kMix(hex, '#7A4420', 0.7 * k);                                  // a food in the pan, k of the way to done (1 is burnt)
  const KPAL = {};
  const kPal = (col) => KPAL[col] || (KPAL[col] = { '#': INK, o: col, '+': kTint(col, 0.4), '-': kTint(col, -0.3), w: '#FFF8E7', g: '#2E8B4E', y: '#FFE58A', p: '#8D8C96', b: '#6E8FC9', r: '#CC2233' });
  // A little picture from rows of letters ('#' ink, 'o' its colour, '+' lighter, '-' darker, and a few fixed colours),
  // centred on (x, y), k game pixels a letter; `put` paints (the game's rect, or another canvas's).
  function kPix(rows, x, y, col, k = 1, put = rect) {
    const pal = kPal(col), x0 = Math.round(x - (rows[0].length * k) / 2), y0 = Math.round(y - (rows.length * k) / 2);
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') put(x0 + i * k, y0 + j * k, k, k, pal[row[i]] || col); });
  }
  // The food (its `look`: a colour and one of these shapes), about 10 pixels across.
  const KFOOD = {
    round: ['...####...', '..#++oo#..', '.#++oooo#.', '#+oooooo-#', '#ooooooo-#', '#oooooo--#', '.#oooo--#.', '..#----#..', '...####...'],
    pile: ['...####...', '..#+oo-#..', '..#oo--#..', '.####-####', '#+oo##+oo#', '#ooo-#oo-#', '#oo--#o--#', '.####.###.'],
    tomato: ['...#gg#...', '..#+gg+#..', '.#++oooo#.', '#+oooooo-#', '#ooooooo-#', '#oooooo--#', '.#oooo--#.', '..######..'],
    berry: ['.#g#gg#g#.', '.#gggggg#.', '#+oyoooyo#', '#oooyoo-o#', '.#oyooo-#.', '.#ooo-y-#.', '..#oo--#..', '...#--#...', '....##....'],
    lemon: ['..######..', '.#++oooo#.', '#+oooooo-#', '#ooooooo-#', '.#oooo--#.', '..######..'],
    leaf: ['.#o#.#o#..', '#o+o#o+o#.', '#oo#o#oo#.', '.#oooo-#..', '..#oo-#...', '...#-#....', '...#-#....', '...#-#....', '....#.....'],
    long: ['.......##.', '......#+o#', '.....#+o-#', '....#+o-#.', '...#+o-#..', '..#+o-#...', '.#+o-#....', '#oo-#.....', '#--#......', '.##.......'],
    jar: ['..######..', '.#pppppp#.', '.########.', '.#+oooo-#.', '.#+wwww-#.', '.#+wwww-#.', '.#+oooo-#.', '.#oooo--#.', '..######..'],
    bag: ['...#..#...', '....##....', '...#oo#...', '..#+oo-#..', '.#+oooo-#.', '#+oooooo-#', '#+oooooo-#', '#ooooo---#', '.########.'],
    block: ['.########.', '#++++++++#', '#+oooooo-#', '#oooooooo#', '#ooooooo-#', '#oooooo--#', '.########.'],
    drop: ['....##....', '...#+o#...', '..#+oo-#..', '.#+oooo-#.', '#+oooooo-#', '#oooooo--#', '#ooooo---#', '.#ooo--#..', '..#####...'],
    flat: ['..######..', '.#++o-oo#.', '#+oooo-oo#', '#oo-ooooo#', '.#ooo-oo#.', '..######..'],
    dough: ['...####...', '.##++oo##.', '#++ooooo-#', '#ooooooo-#', '.##o---##.', '...####...'],
    meat: ['..#####...', '.#++ooo##.', '#+oowooo-#', '#oowwooo-#', '#ooowwo--#', '.#ooo---#.', '..######..'],
    fish: ['...#####.#', '.##+oooo##', '#o#ooooo-#', '#ooooooo-#', '.##oo--###', '...#####.#'],
    bottle: ['...##.....', '..#pp#....', '...#o#....', '..#+o-#...', '.#+ooo-#..', '.#+www-#..', '.#+ooo-#..', '.#ooo--#..', '.#######..'],
    loaf: ['..######..', '.#++o+oo#.', '#+o-o-o-o#', '#oooooooo#', '#ooooooo-#', '.#oo----#.', '..######..'],                    // veka, cut across the top
    disc: ['..######..', '.#+owoo-#.', '#+oooowo-#', '#owoooooo#', '#oooowoo-#', '.#owoo--#.', '..######..'],                    // a salám, cut: bits of fat
    wedge: ['.......##.', '.....##+o#', '...##++oo#', '.##+ooooo#', '#+oooooo-#', '#oooooo--#', '#--------#', '.########.'],     // eidam, a wedge cut from the brick (a block would look like the máslo)
    chive: ['...#.#.#..', '..#o#o#o#.', '..#o#o#o#.', '..#+#+#+#.', '...#ooo#..', '...#rrr#..', '...#ooo#..', '...#o-o#..', '....###...'],   // pažitka, tied with red thread
    bear: ['.##....##.', '#oo####oo#', '#oooooooo#', '.#o#oo#o#.', '.#oo--oo#.', '..######..', '.#+oooo-#.', '#oo#oo#oo#', '.##.##.##.'],   // a gummy bear
    cone: ['...####...', '..#++oo#..', '.#+oooo-#.', '.#oooo--#.', '.########.', '..#yyyy#..', '..#yyyy#..', '...#yy#...', '...#yy#...', '....##....'],   // an ice cream
    bowl: ['..+oooo+..', '.#oooooo#.', '#bbbbbbbb#', '#bbbbbbbb#', '.#bbbbbb#.', '..######..'],
    burnt: ['...####...', '.##o-oo##.', '#oo-oo-oo#', '#o-ooo-oo#', '.########.'],
  };
  const kFood = (id, x, y, k = 1, put = rect) => { const f = BOOK.food[id] || { look: ['#C99A5B', 'round'] }; kPix(KFOOD[f.look[1]] || KFOOD.round, x, y, f.look[0], k, put); };
  // A piece of a food cut up for the pan, about 5 pixels (a food with no piece of its own goes in whole).
  const KPIECE = {
    flat: ['#####', '#++o#', '#+oo#', '#oo-#', '#####'],                               // a square of placka
    meat: ['.####.', '#+ooo#', '#owo-#', '#oo--#', '.####.'],                          // a chunk of meat
  };
  // A dish on a plate, about 18 x 10 with its middle at (x, y): heaps (`m`: colour, width, height, across), with bits
  // in them (`dots`: colour, how many), and a few touches of their own.
  const KDISH = {
    hummus: { m: [['#E2C27A', 13, 4, 0]], dots: [['#B8A33A', 3], ['#2E8B4E', 2]] },
    tabule: { m: [['#3DAA55', 13, 4, 0]], dots: [['#E0412F', 4], ['#D9B26A', 3]] },
    fattus: { m: [['#4E9A3A', 13, 4, 0]], dots: [['#E0412F', 3], ['#C98A3A', 4]] },
    chleb: { m: [['#E6B873', 15, 2, 0]], dots: [['#B9783A', 4]] },
    kibbe: { m: [['#8A5A2B', 5, 3, -5], ['#8A5A2B', 5, 3, 0], ['#8A5A2B', 5, 3, 5]] },
    ryzesmasem: { m: [['#FFFDF5', 9, 4, -3], ['#8A4A32', 6, 3, 4]], dots: [['#8A5A2B', 2]] },
    ryze: { m: [['#FFFDF5', 11, 4, 0]] }, maso: { m: [['#8A4A32', 10, 3, 0]], dots: [['#C4574A', 2]] },
    ryba: { m: [['#8A9AB0', 12, 3, -1]], fish: true, lemon: true },
    labne: { m: [['#FFFFFF', 12, 3, 0]], dots: [['#B8A33A', 2], ['#2E8B4E', 2]] },
    rizek: { m: [['#D99A3A', 12, 3, -1]], dots: [['#B9783A', 3]], lemon: true },
    salat: { m: [['#F0E2A0', 12, 4, 0]], dots: [['#E0862E', 3], ['#4E9A3A', 3]] },
    knedliky: { m: [['#F4EEDC', 6, 4, -4], ['#F4EEDC', 6, 4, 3]], dots: [['#E2324A', 2], ['#FFFFFF', 2]] },
    strudl: { m: [['#D9A441', 14, 3, 0]], dots: [['#3B3A55', 3], ['#FFFFFF', 2]] },
    babovka: { m: [['#B9783A', 11, 6, 0]], dots: [['#FFFFFF', 3]], hole: true },
    rohlicky: { m: [['#E6C27A', 5, 2, -5], ['#E6C27A', 5, 2, 0], ['#E6C27A', 5, 2, 5]], dots: [['#FFFFFF', 3]] },
    rizeksalat: { m: [['#D99A3A', 8, 3, -4], ['#F0E2A0', 7, 4, 4]], dots: [['#E0862E', 1]] },
  };
  // A chlebíček (a dish with `lay`): an oval slice of veka seen from above at an angle, about 18 x 8 with its middle at
  // (x, y), and on it the first n of its toppings (`dips`), each lying where it always lies, later ones on top. `lift`
  // raises the last one (it is just being laid on). Toppings it does not know are left out.
  function kSlice(foods, n, x, y, k = 1, put = rect, lift = 0) {
    let off = 0;
    const r = (dx, dy, w, h, c) => put(Math.round(x + dx * k), Math.round(y + (dy - off) * k), w * k, h * k, c);
    r(-6, -3, 12, 8, INK); r(-8, -2, 16, 6, INK); r(-9, -1, 18, 4, INK);                      // the slice's outline
    r(-6, -2, 12, 5, '#C98A3A'); r(-8, -1, 16, 3, '#C98A3A');                                  // its crust
    r(-6, 3, 12, 1, '#A86A2A'); r(-8, 2, 2, 1, '#A86A2A'); r(6, 2, 2, 1, '#A86A2A');           // the cut side, towards us
    r(-5, -2, 10, 1, '#F6E3B4'); r(-7, -1, 14, 2, '#F6E3B4'); r(-5, 1, 10, 1, '#F6E3B4');      // the soft middle
    const spread = (c, heap) => { r(-5, -2, 10, 1, c); r(-7, -1, 14, 2, c); r(-5, 1, 10, 1, c); if (heap) { r(-4, -4, 8, 1, INK); r(-4, -3, 8, 1, c); } };
    const piece = (dx, dy, w, h, c, hi) => { r(dx, dy, w, h, INK); r(dx + 1, dy + 1, w - 2, h - 2, c); if (hi) r(dx + 1, dy + 1, Math.max(1, w - 3), 1, hi); };
    foods.slice(0, n).forEach((f, j) => {
      off = j === n - 1 ? lift : 0;
      if (f === 'salat') { spread('#F0E2A0', true); r(-4, -1, 1, 1, '#E0862E'); r(2, 0, 1, 1, '#E0862E'); r(-1, -3, 1, 1, '#4E9A3A'); r(3, -1, 1, 1, '#4E9A3A'); }   // a heap, carrot and peas
      else if (f === 'pomazanka') spread('#F6DD7A', true);
      else if (f === 'maslo') { spread('#FFF3CC'); for (const [dx, dy] of [[-4, -1], [0, 0], [3, -1], [-2, 1]]) r(dx, dy, 1, 1, '#FFE58A'); }   // pale butter, a few dabs: the cheese laid on it must stand out
      else if (f === 'sunka') { piece(-7, -5, 9, 4, '#F2A0A8', '#F8C8CC'); r(-3, -4, 1, 2, '#D9808A'); }                                // a folded slice of ham
      else if (f === 'vysocina') { piece(-7, -6, 5, 4, '#B8434A'); r(-5, -5, 1, 1, '#FFF1E0'); piece(-3, -5, 5, 4, '#B8434A'); r(-2, -4, 1, 1, '#FFF1E0'); }   // two rounds of salám, both in sight above the gherkin
      else if (f === 'eidam') { if (foods.includes('sunka')) piece(-1, -6, 7, 4, '#F2B62A', '#FFDF6A'); else piece(-7, -5, 11, 5, '#F2B62A', '#FFDF6A'); }   // a slice of cheese, a big one with no ham beside it
      else if (f === 'vejce') { piece(2, -5, 5, 4, '#FFFFFF'); r(4, -4, 1, 2, '#FFC52E'); }                                             // a round of egg
      else if (f === 'okurka') for (const dx of [-8, 3]) { piece(dx, -2, 5, 3, '#4E9A3A'); r(dx + 2, -1, 1, 1, '#A8D46A'); }           // two bits of gherkin
      else if (f === 'rajce') { piece(1, -6, 5, 4, '#E0412F'); r(3, -5, 1, 1, '#F6D0A0'); }                                            // a round of tomato, on the cheese's corner
      else if (f === 'pazitka') for (const [dx, dy] of [[-5, -2], [-2, -3], [1, -2], [4, -1], [-3, 0], [2, 0]]) r(dx, dy, 1, 1, '#2E8B4E');   // chives sprinkled
    });
  }
  function kDish(id, x, y, k = 1, put = rect) {
    const L = KDISH[id] || { m: [[(BOOK.parts[id] || {}).look || '#E6B873', 11, 3, 0]] }, D = BOOK.dishes[id];
    const r = (dx, dy, w, h, c) => put(Math.round(x + dx * k), Math.round(y + dy * k), w * k, h * k, c);
    r(-7, -1, 14, 6, INK); r(-9, 0, 18, 4, INK); r(-7, 0, 14, 4, '#FFF8E7'); r(-8, 1, 16, 2, '#FFF8E7'); r(-6, 3, 12, 1, '#D9CDB4');   // the plate
    if (D && D.learn && D.learn.lay) return kSlice(D.learn.dips, D.learn.dips.length, x, y - 2 * k, k, put);   // a chlebíček, all its toppings on
    L.m.forEach(([c, w, h, dx], n) => {
      const x0 = Math.round(dx - w / 2), top = 1 - h;
      r(x0 + 1, top - 1, w - 2, 1, INK); r(x0, top, w, h, INK); r(x0 + 1, top, w - 2, h, c);
      r(x0 + 1, top, Math.max(1, Math.floor((w - 2) / 3)), 1, kTint(c, 0.4)); if (h > 1) r(x0 + w - 2, top + 1, 1, h - 1, kTint(c, -0.25));
      (L.dots || []).forEach(([dc, many], j) => { for (let i = 0; i < many; i++) { const q = i + j * 3 + n * 5; r(x0 + 2 + ((q * 5 + 2) % Math.max(1, w - 4)), top + ((q * 3) % Math.max(1, h - 1)), 1, 1, dc); } });
    });
    if (L.fish) { r(5, -2, 1, 3, INK); r(6, -3, 2, 5, INK); r(6, -2, 1, 3, '#8A9AB0'); r(-5, -1, 1, 1, INK); }
    if (L.lemon) { r(4, 0, 4, 2, INK); r(5, 0, 2, 1, '#FFD43A'); }
    if (L.hole) r(-1, -5, 3, 1, INK);
  }
  // A dish or a food as a little picture in the HTML (the recipe card): a canvas `em` tall.
  function kCanvas(w, h, draw, em) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); draw((x, y, ww, hh, col) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); });
    c.style.width = `${(w / h) * em}em`; c.style.height = `${em}em`; c.style.imageRendering = 'pixelated';
    return c;
  }
  // A tiny picture of a station, about 8 x 6, for the orders.
  function kTool(k, x, y) {
    x = Math.round(x) - 4; y = Math.round(y) - 3;
    const r = (a, b, w, h, c) => rect(x + a, y + b, w, h, c);
    if (k === 'pound') { r(1, 2, 6, 4, INK); r(2, 3, 4, 2, '#A8A4A0'); r(5, 0, 2, 3, '#6B4423'); }
    else if (k === 'board') { r(0, 3, 8, 3, INK); r(1, 4, 6, 1, '#C98A4A'); r(2, 0, 1, 3, '#B8BEC6'); r(3, 2, 3, 1, '#B8BEC6'); }
    else if (k === 'bowl') { r(0, 2, 8, 4, INK); r(1, 3, 6, 2, '#3E7BD6'); r(1, 2, 6, 1, '#7CC6F2'); r(5, 0, 1, 3, '#C98A4A'); }
    else if (k === 'roll') { r(0, 1, 8, 3, INK); r(1, 2, 6, 1, '#D9A86A'); r(0, 4, 8, 2, '#E6C9A0'); }
    else if (k === 'crumb') { r(0, 3, 3, 3, INK); r(1, 3, 1, 2, '#FFF8E7'); r(5, 3, 3, 3, INK); r(6, 3, 1, 2, '#D9A441'); r(3, 0, 2, 2, '#C4574A'); }
    else if (k === 'pot') { r(0, 1, 8, 5, INK); r(1, 2, 6, 3, '#55545C'); r(3, 0, 2, 1, INK); }
    else if (k === 'pan') { r(0, 3, 6, 3, INK); r(1, 4, 4, 1, '#55545C'); r(6, 3, 2, 1, INK); }
    else if (k === 'oven') { r(0, 0, 8, 6, INK); r(1, 1, 6, 4, '#B8BEC6'); r(2, 2, 4, 2, '#E0862E'); }
  }
  // What something being cooked looks like (serve): the food from the crate, then by what was done to it last (chopped,
  // pounded or stirred in a bowl, rolled out flat, crumbed, boiled), ready on its plate, or burnt.
  function kItem(it, x, y) {
    const p = BOOK.parts[it.part], f = BOOK.food[p.from], done = it.step >= p.steps.length;
    if (it.burnt) return kPix(KFOOD.burnt, x, y, '#3A2F33');
    if (done) return kDish(it.part, x, y + 2);
    if (!it.step) return kFood(p.from, x, y);
    const last = p.steps[it.step - 1];
    if (last === 'roll') return kPix(KFOOD.flat, x, y, kTint(p.look, 0.35));
    if (last === 'crumb') return kPix(KFOOD.meat, x, y, '#D9A441');
    if (last === 'pot') return kPix(KFOOD.pile, x, y, f.look[0]);
    return kPix(KFOOD.bowl, x, y, p.look);
  }
  const KTO = { board: 'na prkénko', bowl: 'do mísy', pound: 'do hmoždíře', roll: 'na vál', crumb: 'do misek na obalování', pot: 'do hrnce', pan: 'na pánev', oven: 'do trouby', pass: 'na okénko' };
  const kName = (it) => { const p = BOOK.parts[it.part]; return !it.step && !it.work ? BOOK.food[p.from].name : p.name || it.part; };
  const kCap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  // A pointing arrow, bouncing over a place (the salon's).
  const KARROW = ['....#####....', '....#ooo#....', '....#ooo#....', '#####ooo#####', '.#ooooooooo#.', '..#ooooooo#..', '...#ooooo#...', '....#ooo#....', '.....#o#.....', '......#......'];

  // A short film for a line of the story: prababi Dalal in her kitchen; prababi Maruška's kitchen in an old framed
  // photograph (there is no picture of her); the summer camp in Manětín. In the brown tones of the past, as Václav's.
  // Called first by memory(), and says whether it was one of these.
  function kitchenFilm(kind, u, t) {
    const bg = { dalal: 'jachymov-kitchen', maruska: 'maruska-kitchen', tabor: 'manetin-camp' }[kind];
    if (!bg) return false;
    const img = K.picture(bg);
    if (!img) { K.background(bg); return true; }
    if (kind === 'maruska') {
      rect(0, 0, W, H, '#3A2F33');
      for (let y = 30; y < H; y += 14) rect(0, y, W, 1, 'rgba(255,248,231,.04)');
      const a = Math.min(1, u / 0.9), fx = 30, fy = 46, fw = 132, fh = 198;
      ctx.save(); ctx.globalAlpha = a;
      rect(fx - 6, fy - 6, fw + 12, fh + 12, '#6E4A2A'); rect(fx - 4, fy - 4, fw + 8, fh + 8, '#9A6B3C'); rect(fx - 1, fy - 1, fw + 2, fh + 2, '#5A3B20');
      ctx.drawImage(img, 0, 0, W, H, fx, fy, fw, fh);
      const s = fw / W, steam = (k) => { const v = (u * 0.6 + k / 3) % 1; rect(fx + (96 + Math.sin(u * 2 + k) * 3) * s, fy + (176 - v * 40) * s, 2, 2, `rgba(255,248,231,${0.7 * (1 - v)})`); };
      for (let k = 0; k < 3; k++) steam(k);                                          // something still cooking on the stove
      oldPhoto(fx, fy, fw, fh);
      for (const [cx, cy] of [[fx, fy], [fx + fw - 6, fy], [fx, fy + fh - 6], [fx + fw - 6, fy + fh - 6]]) rect(cx, cy, 6, 6, 'rgba(43,31,26,.55)');
      ctx.restore();
      return true;
    }
    K.background(bg);
    if (kind === 'dalal') {                                                          // she comes to the counter and cooks: the pot steams
      const e = Math.min(1, u / 1.6), x = Math.round(206 - 96 * (1 - (1 - e) * (1 - e)));
      if (K.sprites.dalal) K.figure('dalal', x, 226 - (e < 1 ? Math.round(Math.abs(Math.sin(u * 8))) : 0), e < 1 ? 'walk' : Math.floor(u / 1.4) % 2 ? 'act' : 'three', t, true);
      ctx.drawImage(img, 0, 198, W, 42, 0, 198, W, 42);                              // the counter in front of her
      const px = 70; rect(px - 10, 186, 20, 12, INK); rect(px - 9, 187, 18, 10, '#55545C'); rect(px - 11, 186, 22, 2, INK); rect(px - 8, 187, 16, 1, '#E2C27A');
      for (let k = 0; k < 4; k++) { const v = (u * 0.7 + k / 4) % 1; rect(px - 4 + Math.round(Math.sin(u * 2 + k * 1.7) * 3) + k * 2, 182 - v * 34, 2, 2, `rgba(255,248,231,${0.8 * (1 - v)})`); }
    }
    if (kind === 'tabor') {                                                          // campers run to the tables
      for (let i = 0; i < 4; i++) { const x = ((u * 30 + i * 47) % 230) - 20, y = 70 + (i % 2) * 6; kGuest(i, x, y + 12, 0, true, Math.round(Math.abs(Math.sin(u * 8 + i))) * 2); }
    }
    oldPhoto(0, 0, W, H);
    return true;
  }

  // A guest in the restaurant above the pass (the pass hides the rest of them): grown-ups in the hotel, children with
  // red scarves at the camp. y is where their shoulders end; mood 0 glad, 1 waiting, 2 cross.
  function kGuest(id, x, y, mood, camp, hop, clipY) {
    const HAIR = ['#3A2F33', '#8A5A2B', '#D9A441', '#6B3F2A', '#B8BEC6', '#C4574A'], SHIRT = camp ? ['#FFF8E7', '#3E7BD6', '#1FA463', '#FFD43A'] : ['#CC2233', '#3E7BD6', '#1FA463', '#8E5BC8', '#E0862E'];
    const SKIN = ['#E8B58A', '#C98A5B', '#F2C9A0'];
    x = Math.round(x); y = Math.round(y - (hop || 0));
    const w = camp ? 10 : 12, hh = camp ? 9 : 10, hy = y - 8 - hh;
    if (clipY !== undefined) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, clipY); ctx.clip(); }
    rect(x - w / 2 - 2, y - 9, w + 4, 12, INK); rect(x - w / 2 - 1, y - 8, w + 2, 11, SHIRT[id % SHIRT.length]);
    if (camp) { rect(x - 3, y - 8, 6, 2, '#CC2233'); rect(x - 1, y - 6, 2, 2, '#CC2233'); }
    rect(x - w / 2 - 1, hy - 1, w + 2, hh + 2, INK); rect(x - w / 2, hy, w, hh, SKIN[id % SKIN.length]);
    rect(x - w / 2, hy, w, 3, HAIR[(id * 7) % HAIR.length]); rect(x - w / 2, hy, 2, camp ? 5 : 6, HAIR[(id * 7) % HAIR.length]);
    const ey = hy + 4; rect(x - 3, ey, 1, mood === 2 ? 1 : 2, INK); rect(x + 2, ey, 1, mood === 2 ? 1 : 2, INK);
    if (mood === 2) { rect(x - 4, ey - 1, 2, 1, INK); rect(x + 2, ey - 1, 2, 1, INK); }        // cross brows
    const my = hy + hh - 3;
    if (mood === 0) { rect(x - 2, my, 4, 1, INK); rect(x - 3, my - 1, 1, 1, INK); rect(x + 2, my - 1, 1, 1, INK); }
    else if (mood === 1) rect(x - 2, my, 4, 1, INK);
    else { rect(x - 2, my - 1, 4, 1, INK); rect(x - 3, my, 1, 1, INK); rect(x + 2, my, 1, 1, INK); }
    if (clipY !== undefined) ctx.restore();
  }

  function Kitchen(sc, place, sn) { return sc.kitchen.mode === 'serve' ? KitchenServe(sc, place, sn) : KitchenLearn(sc, place, sn); }

  // Learning (mode 'learn'), one dish of the recipes after another, never lost. Its card first (the dish, what goes in,
  // one true thing about it; Dál, with two from both); then the shelf: tap what goes in (with two each sees only their
  // half, the other half under a cloth, so they tell each other); then the work, done with the finger on the tool in
  // the middle of the counter: tapping on the board (chopping) and in the mortar (pounding), circling in the bowl
  // (stirring), back and forth on the pastry board (rolling), tapping the bowls in order (crumbing); and into the
  // pot, pan or oven: out with a tap (or Ven!) while the bar is green. Each dish made goes onto the table at the front.
  // The grown-up of the place stands behind the counter with the recipes and says what to do.
  function KitchenLearn(sc, place, sn) {
    const cfg = sc.kitchen, who = me(), teacher = (sc.cast || [])[0];
    const TOP = 198, SHELF = 66, TX = 84, TY = TOP, FEET = 226;          // the counter's top edge, the shelf's, the tool in the middle, where they stand behind the counter
    let live = sn;
    const dish = () => BOOK.dishes[cfg.dishes[live.dish]], learn = () => dish().learn, kind = () => learn().do[live.step];
    const s = { t: 0, over: false, card: null, cardDish: -1, tipTill: 0, fly: [], bits: [], taps: [], press: { ken: -9, kel: -9 }, joy: -9, said: '', angle: 0, lastA: null, roll: null, soft: 0, softTaps: 0,
      seenNo: sn.no ? sn.no.n : 0, seenGot: sn.got ? sn.got.n : 0, seenCooked: sn.cooked ? sn.cooked.n : 0, by: { ...sn.by }, combo: sn.combo, key: '', idleAt: 0, shake: { food: null, at: -9 }, dipAt: -9, outAt: -9, early: -9, turnsTaught: false, spoon: 0, pin: 0, okSent: 0, myDip: null, laidAt: [] };
    const view = stage(`<span class="dots">${cfg.dishes.map(() => '<i></i>').join('')}</span><span class="count"></span>`, '');
    view.tip.classList.add('up', 'klearn');
    const say = (text, secs) => { if (s.said === text && !secs) return; s.said = text; view.tip.innerHTML = (teacher && K.sprites[teacher] ? face(teacher, 3, 1.5) : '') + esc(text); s.tipTill = secs ? s.t + secs : 0; };
    const keys = pad([{ id: 'out', label: 'Ven!', big: true, hidden: true, press: () => takeOut() }]);
    const spot = (w) => (w === 'kel' && live.two ? 136 : 32);                          // where each stands behind the counter (Kendrick on the left)
    const shelf = () => K8.shelf(live.seed, live.dish, learn(), live.two).map((q, i) => ({ ...q, i, x: 24 + i * 28, y: SHELF - 9, mine: !q.who || q.who === who || !mateHere() || !!live.open }));   // open: the other one went quiet, the whole shelf is for both
    const dips = () => (learn().dips || ['mouka']).map((f, i, all) => ({ food: f, x: Math.round(TX - (all.length - 1) * 15 + i * 30), y: learn().lay ? TY - 44 : TY - 8 }));   // a chlebíček's saucers stand higher, above the two of them
    const dipsDone = () => { const n = live.dips || 0, m = s.myDip; return m && m.step === live.step && m.dish === live.dish && m.n > n && Date.now() - m.at < 800 ? m.n : n; };   // the room's count, or my dip still on its way
    const nextDip = () => dipsDone() % dips().length;
    const paint = () => {
      view.hud.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i < live.made.length));
      const txt = live.phase === 'won' ? '' : dish().name; const c = view.hud.querySelector('.count'); if (c.textContent !== txt) c.textContent = txt;
    };
    paint();
    // ---- what the grown-up says, for each part of each dish ----
    const STEP = { board: 'Krájej! Klepej rychle na prkénko.', pound: 'Tluč v hmoždíři! Klepej, ťuk, ťuk.', bowl: 'Míchej! Kruž prstem po míse dokola.', roll: 'Válej! Táhni prstem sem a tam.' };
    const COOKS = { pot: 'Do hrnce!', pan: 'Na pánev!', oven: 'Do trouby!' };
    function advise() {
      if (learn().burnt && s.said === learn().burnt && s.t < s.tipTill) return;   // a dish's own overcooked words stay their while before the next step's
      const k = kind(), key = `${live.dish}:${live.stage}:${live.step}`; if (key === s.key) return; s.key = key; s.idleAt = s.t;
      if (live.stage === 'pick') say(live.two && mateHere() && !live.open ? 'Co do toho patří? Každý vidí půlku poličky, tak si to řekněte!' : 'Co do toho patří? Klepni na to na poličce.');
      else if (live.stage === 'step' && k === 'board' && cfg.dishes[live.dish] === 'tabule') say('Petrželku krájej hodně najemno! Klepej rychle na prkénko.');
      else if ((live.stage === 'step' || live.stage === 'cook') && learn().tip && learn().tip[k]) say(learn().tip[k]);
      else if (live.stage === 'step' && k === 'crumb' && learn().lay) say(`Oblož chlebíček! Klepej popořadě: ${dips().map((d) => BOOK.food[d.food].name).join(', ')}.`);
      else if (live.stage === 'step' && k === 'crumb') say(dips().length > 1 ? `Obal to! Klepni na misky popořadě: ${dips().map((d) => BOOK.food[d.food].name).join(', ')}.` : 'Obal to! Klepni na misku.');
      else if (live.stage === 'step') say(STEP[k]);
      else if (live.stage === 'cook') say(`${COOKS[k]} Vytáhni to, až bude ručička v zeleném.`);
      else if (live.stage === 'done') say(`${dish().name}! Hotovo.`);
    }
    // ---- the recipe card ----
    function showCard() {
      if (s.card) s.card.remove();
      const d = dish(), L = d.learn; s.cardDish = live.dish;
      const card = add(`<div class="card kcard"><h2>${esc(d.name)}</h2><p class="kdish"></p><p class="kfoods">${L.with.map((f) => `<span><i></i>${esc(BOOK.food[f].name)}</span>`).join('')}</p><p>${esc(L.fact)}</p><button class="btn">Dál</button></div>`);
      card.querySelector('.kdish').appendChild(kCanvas(24, 14, (put) => kDish(cfg.dishes[live.dish], 12, 8, 1, put), 3.2));
      card.querySelectorAll('.kfoods i').forEach((el, i) => el.replaceWith(kCanvas(12, 12, (put) => kFood(L.with[i], 6, 6, 1, put), 2.4)));
      const btn = card.querySelector('button');
      btn.addEventListener('click', () => { if (btn.disabled || live.paused || s.over) return; beep(520, 660); s.okSent = Date.now(); Net.send({ type: 'ev', e: 'ok', d: live.dish }); cardState(); });
      s.card = card; s.okSent = 0; cardState(); beep(660, 880);
      say(live.dish ? `Další recept ${cfg.book.from}.` : `Otevřeme ${cfg.book.acc}!`);
    }
    // Waiting for the other one only while the room says this one's Dál is in (or it has only just been sent): a tap
    // the room never got (a pause, a blink of the network) leaves the button ready to be tapped again. Paused, the card
    // is out of sight, under the pause card.
    function cardState() {
      if (!s.card) return;
      const vis = live.paused ? 'hidden' : ''; if (s.card.style.visibility !== vis) s.card.style.visibility = vis;
      const btn = s.card.querySelector('button'), wait = !!(live.two && mateHere() && ((live.ok && live.ok[who]) || Date.now() - s.okSent < 1500));
      if (btn.disabled !== wait) { btn.disabled = wait; btn.textContent = wait ? `Čeká se na ${heroName(mate())}…` : 'Dál'; }
    }
    // ---- doing it ----
    const work = (more) => { Net.send({ type: 'ev', e: 'work', n: 1, d: live.dish, s: live.step, ...more }); s.press[who] = s.t; s.idleAt = s.t; };
    function takeOut() {
      if (s.over || live.stage !== 'cook') return;
      const at = clock(live); if (at < live.cookAt) return;
      s.outAt = s.t; s.press[who] = s.t; beep(660);
      Net.send({ type: 'ev', e: 'out', at, d: live.dish, s: live.step });
    }
    const burst = (x, y, cols, n = 8) => { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; s.bits.push({ x, y, vx: Math.cos(a) * 30, vy: Math.sin(a) * 24 - 10, g: 60, life: 0.5, w: 2, col: cols[k % cols.length], at: s.t }); } };
    const crumbs = (x, y, col, n) => { for (let k = 0; k < n; k++) s.bits.push({ x: x + (Math.random() - 0.5) * 16, y, vx: (Math.random() - 0.5) * 30, vy: -14 - Math.random() * 14, g: 120, life: 0.5, w: 1 + (k % 2), col, at: s.t }); };
    const main = () => learn().with[0];
    const cookOf = (k) => (learn().cook && learn().cook[k]) || null;                   // what goes into the pot, pan or oven, if not the main food
    const mainCol = () => (BOOK.food[main()] || { look: ['#C99A5B'] }).look[0];
    const dishCol = () => (learn().lay ? BOOK.food[learn().dips[0]].look[0] : (KDISH[cfg.dishes[live.dish]] || { m: [['#E6B873']] }).m[0][0]);   // a chlebíček: its first topping (the spread being stirred)
    return {
      s, kind: 'kitchen',
      peek: () => ({ mode: 'learn', stage: live.stage, dish: live.dish, step: live.step, kind: live.stage === 'step' || live.stage === 'cook' ? kind() : null, need: live.need, n: live.n, cookAt: live.cookAt, green: K8.GREEN[who], len: K8.COOKLEN, t: s.t,
        card: !!s.card, waiting: !!(s.card && s.card.querySelector('button').disabled), shelf: live.stage === 'pick' ? shelf().map((q) => ({ food: q.food, x: q.x, y: q.y, mine: q.mine, ok: learn().with.includes(q.food), in: live.in.includes(q.food) })) : [],
        dips: dips(), next: nextDip(), open: live.open || null, tool: { x: TX, y: TY - 14 }, made: live.made.length, wrong: live.wrong, burnt: live.burnt, combo: live.combo, tip: view.tip.textContent }),
      sync(n) {
        const was = live; live = n;
        if (n.no && n.no.n !== s.seenNo) {
          s.seenNo = n.no.n;
          if (n.no.who === who && n.no.why === 'wrong') { beep(180); s.shake = { food: n.no.food, at: s.t }; say(`${kCap(BOOK.food[n.no.food].name)} sem nepatří.`, 2.4); }
          if (n.no.who === who && n.no.why === 'early') { beep(180); s.early = s.t; say('Ještě ne! Počkej, až bude ručička v zeleném.', 2.4); }
        }
        if (n.got && n.got.n !== s.seenGot) { s.seenGot = n.got.n; beep(784, 988); burst(TX, TY - 18, ['#FFD43A', '#FFF8E7'], 6); }
        if (n.cooked && n.cooked.n !== s.seenCooked) {
          s.seenCooked = n.cooked.n;
          if (n.cooked.ok) { cheer('Akorát!'); beep(784, 988, 1319); s.joy = s.t; burst(TX, TY - 20, ['#FFD43A', '#7CE07C', '#FFF8E7'], 10); }
          else { beep(220, 160); say(learn().burnt || (n.cooked.late && !n.cooked.who ? 'Spálilo se! Příště to vytáhni dřív.' : 'Spálené! Příště o chvilku dřív.'), 2.6); for (let k = 0; k < 8; k++) s.bits.push({ x: TX + (Math.random() - 0.5) * 20, y: TY - 20, vx: (Math.random() - 0.5) * 10, vy: -16 - Math.random() * 10, g: 0, life: 1.1, w: 3, col: '#5B524E', at: s.t }); }
        }
        for (const w of ['ken', 'kel']) if ((n.by[w] || 0) > (s.by[w] || 0)) { if (w !== who) s.press[w] = s.t; s.by[w] = n.by[w]; }
        if (n.combo > s.combo) { s.combo = n.combo; plus('Spolu! +1', TX, learn().lay && n.stage === 'step' && kind() === 'crumb' ? TY - 64 : TY - 40, '#7CE07C'); beep(1046); }   // above a chlebíček's saucers, not on them
        if (n.stage === 'done' && was.stage !== 'done') { cheer(`${dish().name}!`); beep(520, 660, 780, 1040); s.joy = s.t; burst(TX, TY - 30, ['#FFD43A', '#FFF8E7', '#F08BA0'], 14); }
        if (learn().lay && n.stage === 'step' && was.stage === 'step' && n.step === was.step && (n.dips || 0) > (was.dips || 0) && s.t - s.dipAt > 0.3) s.dipAt = s.t;   // the other one laid a topping on: it comes down here too
        if (learn().lay && n.stage === 'step' && was.stage === 'step' && n.step === was.step) for (let d = was.dips || 0; d < (n.dips || 0); d++) s.laidAt[d % learn().dips.length] = s.t;   // when each saucer's topping was laid, by either
        if (n.stage !== 'step') { s.lastA = null; s.roll = null; }
        if (n.open && !was.open && n.stage === 'pick' && !s.over) { beep(660, 784); say(n.open === who ? 'Teď vidíš celou poličku!' : `${heroName(n.open)} nic nebere, tak teď vidíš celou poličku!`, 3.5); }
        cardState();
        paint();
      },
      fx() {},
      over(won) { s.over = true; if (s.card) { s.card.remove(); s.card = null; } keys.show('out', false); const W8 = (sc.say && sc.say.won) || ['Hostina!', 'Uvařili jste všechno.']; view.end(won, won ? W8[0] : 'Konec', won ? W8[1] : 'Zkuste to ještě jednou.'); },
      down(x, y) {
        if (s.over || y < 22 || s.t < 0) return;
        s.taps.push({ x, y, at: s.t });
        if (live.stage === 'pick') {
          const q = shelf().find((f) => !live.in.includes(f.food) && Math.abs(f.x - x) < 13 && y > f.y - 16 && y < f.y + 14);
          if (!q) return;
          if (!q.mine) { beep(300); return say(`To vidí ${heroName(mate())}. Řekni ${mate() === 'kel' ? 'jí' : 'mu'}, ať to vezme!`, 2.6); }
          beep(523, 659); s.press[who] = s.t; s.idleAt = s.t;
          if (learn().with.includes(q.food)) s.fly.push({ food: q.food, x: q.x, y: q.y, at: s.t });
          Net.send({ type: 'ev', e: 'put', food: q.food, d: live.dish });
          return;
        }
        if (live.stage === 'cook') { if (Math.abs(x - TX) < 40 && y > TY - 70 && y < TY + 30) takeOut(); return; }
        if (live.stage !== 'step') return;
        const k = kind();
        if (k === 'board' || k === 'pound') {
          if (y < 100) return;
          work(); beep(k === 'board' ? 1175 : 196); crumbs(TX, TY - 10, k === 'board' ? mainCol() : '#FFF8E7', 3);
          return;
        }
        if (k === 'crumb') {
          const all = dips(), next = nextDip(), i = all.findIndex((d) => Math.abs(d.x - x) < 14 && y > d.y - 18 && y < d.y + 14);
          if (i < 0) return;
          if (learn().lay) {                                                         // a chlebíček (the same rule, kinder to a finger)
            const m = s.myDip;
            if (m && m.dish === live.dish && m.step === live.step && m.n > (live.dips || 0) && Date.now() - m.at < 800) return;   // my last topping is still on its way: one at a time, or a quick second one could reach the room first and be lost
            if (i !== next && s.t - (s.laidAt[i] || -9) < 0.8) return;   // that one was laid a moment ago (by the other one, or a double tap; even two ago): no telling off
          }
          if (i !== next) { beep(180); s.shake = { food: 'dip' + i, at: s.t }; return say(`Nejdřív ${BOOK.food[all[next].food].name}!`, 2); }
          beep(660, 784); s.dipAt = s.laidAt[i] = s.t; crumbs(all[i].x, all[i].y - 4, BOOK.food[all[i].food].look[0], 5);
          s.myDip = { n: dipsDone() + 1, dish: live.dish, step: live.step, at: Date.now() }; work({ i });
          return;
        }
        if (k === 'bowl') { s.lastA = Math.atan2(y - (TY - 10), x - TX); s.downAt = { x, y, t: s.t }; return; }
        if (k === 'roll') { s.roll = { x, y, dir: 0, run: 0, sx: x, t: s.t }; return; }
      },
      move(x, y) {
        if (s.over || live.stage !== 'step') return;
        const k = kind();
        if (k === 'bowl' && s.lastA !== null) {
          const a = Math.atan2(y - (TY - 10), x - TX); let d = a - s.lastA; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
          s.lastA = a; s.angle += d; s.spoon = a;
          if (Math.abs(s.angle) >= Math.PI * 2) { s.angle -= Math.sign(s.angle) * Math.PI * 2; work(); beep(880, 988); crumbs(TX, TY - 14, dishCol(), 2); }
        }
        if (k === 'roll' && s.roll) {
          const dx = x - s.roll.x; s.roll.x = x; s.pin = clamp(x - TX, -22, 22);
          const dir = Math.sign(dx); if (!dir) return;
          if (dir === s.roll.dir || !s.roll.dir) { s.roll.run += Math.abs(dx); s.roll.dir = dir; }
          else { if (s.roll.run >= 18) { work(); beep(660, 523); crumbs(TX, TY - 6, '#FFF8E7', 2); } s.roll.dir = dir; s.roll.run = Math.abs(dx); }
        }
      },
      up(x, y, tapped) {
        if (s.over || live.stage !== 'step') { s.lastA = null; s.roll = null; return; }
        const k = kind();
        if (k === 'roll' && s.roll && s.roll.run >= 18) { work(); beep(660, 523); }
        // a tap instead of the gesture: a little goes, slowly (and the grown-up shows how it is done)
        if (tapped && (k === 'bowl' || k === 'roll') && Math.abs(x - TX) < 46 && y > TY - 60 && y < TY + 30) {
          s.soft += k === 'bowl' ? 0.25 : 0.5; s.softTaps++; s.press[who] = s.t; beep(440);
          if (s.soft >= 1) { s.soft -= 1; work(); }
          if (s.softTaps === 4) say(k === 'bowl' ? 'Rychleji to jde, když kroužíš prstem dokola!' : 'Rychleji to jde, když táhneš prstem sem a tam!', 3);
        }
        s.lastA = null; s.roll = null;
      },
      update(dt) {
        s.t = clock(live);
        for (const b of s.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; }
        s.bits = s.bits.filter((b) => s.t - b.at < b.life);
        if (s.over) return;
        if (live.stage === 'card' && s.cardDish !== live.dish && s.t >= 0) showCard();         // (after 2, 1, Start!: the work answers only from then on)
        if (live.stage !== 'card' && s.card) { s.card.remove(); s.card = null; }
        cardState();
        if (live.stage !== 'card') advise();
        if (s.tipTill && s.t > s.tipTill) { s.tipTill = 0; s.said = ''; s.key = ''; }
        keys.show('out', live.stage === 'cook');
        const f = live.stage === 'cook' ? (s.t - live.cookAt) / K8.COOKLEN : 0, [a, b] = K8.GREEN[who];
        keys.mark('out', live.stage === 'cook' && f >= a && f <= b);
        if (live.stage === 'step' && live.two && mateHere() && !s.turnsTaught && live.step === 0 && live.dish === 0) { s.turnsTaught = true; setTimeout(() => { if (!s.over && live.stage === 'step') say('Střídejte se: ty, já, ty, já! Jde to pak rychleji.', 3); }, 2500); }
        s.fly = s.fly.filter((q) => s.t - q.at < 0.45);
      },
      draw() {
        K.background(sc.bg, 0, place.look);
        const L = learn(), st = live.stage, img = K.picture(sc.bg);
        // the recipe, pinned on the wall: what goes in, ticked off as it does
        const rx = 156, ry = 30;
        rect(rx - 1, ry - 1, 34, 64, INK); rect(rx, ry, 32, 62, '#FFF8E7'); for (let y = ry + 8; y < ry + 60; y += 6) rect(rx + 2, y, 28, 1, '#E8DCC0');
        rect(rx + 14, ry - 3, 4, 4, '#CC2233');
        L.with.forEach((f, i) => { const y = ry + 12 + i * 16; kFood(f, rx + 11, y); if (live.in.includes(f) || st !== 'pick' && st !== 'card') { rect(rx + 22, y - 1, 2, 2, '#1FA463'); rect(rx + 24, y + 1, 2, 2, '#1FA463'); rect(rx + 26, y - 3, 2, 4, '#1FA463'); rect(rx + 28, y - 5, 2, 2, '#1FA463'); } });
        // the shelf: what goes in and what does not, the other one's half under a cloth
        if (st === 'pick' || st === 'card') {
          shelf().forEach((q) => {
            if (live.in.includes(q.food)) return;
            const shake = s.shake.food === q.food && s.t - s.shake.at < 0.5 ? Math.round(Math.sin(s.t * 50) * 2) : 0;
            if (!q.mine) { const x = q.x, y = q.y; rect(x - 9, y - 7, 18, 16, INK); rect(x - 8, y - 6, 16, 15, '#E8DCC0'); rect(x - 10, y + 7, 20, 2, INK); rect(x - 8, y - 6, 16, 2, '#FFF8E7'); rect(x - 1, y - 3, 3, 1, '#7A6F6A'); rect(x + 1, y - 2, 1, 2, '#7A6F6A'); rect(x, y + 1, 1, 1, '#7A6F6A'); return; }   // a cloth with a question mark
            const tw = st === 'pick' && s.t - s.idleAt > 7 && L.with.includes(q.food) && Math.sin(s.t * 8) > 0;   // stuck for a while: what goes in twinkles
            if (tw) rect(q.x - 12, q.y - 11, 24, 22, 'rgba(255,212,58,.45)');
            kFood(q.food, q.x + shake, q.y, 2);
          });
        }
        // the grown-up with the recipes, and the two of them, behind the counter (which is drawn again in front of them)
        if (teacher && K.sprites[teacher]) K.figure(teacher, 170, FEET + 2 - (s.t - s.joy < 0.5 ? Math.round(Math.sin(((s.t - s.joy) / 0.5) * Math.PI) * 5) : 0), s.t - s.joy < 0.5 ? 'joy' : st === 'card' ? 'act' : 'three', s.t, true);
        const kid = (w, lag) => {
          const x = spot(w), u = s.t - s.press[w], flip = x > TX;
          let pose = 'stand', f = K.loop(s.t + 9 + lag, 1.5), y = FEET;
          if (live.phase === 'won') { pose = 'cheer'; f = 0; y -= Math.round(Math.abs(Math.sin((s.t + lag) * Math.PI * 2.2)) * 4); }
          else if (s.t - s.joy < 0.6 && st !== 'step') { pose = 'cheer'; f = 0; y -= Math.round(Math.sin(Math.min(1, (s.t - s.joy) / 0.5) * Math.PI) * 3); }
          else if (u < 0.22) { pose = 'tap'; f = K.frame(u < 0.08 ? 1 : 0); }
          else if (st === 'step' || st === 'cook') { pose = K.pose(w, 'point', 'stand'); f = K.frame(0); }
          K.hero(w, x, y, pose, f, flip);
        };
        if (mateHere()) kid(mate(), 0.3);
        kid(who, 0);
        if (img) ctx.drawImage(img, 0, TOP, W, 42, 0, TOP, W, 42);
        // on the counter: the tool of the moment
        const f = live.need ? clamp(live.n / live.need, 0, 1) : 0, k = st === 'step' || st === 'cook' ? kind() : null;
        if (st === 'card' || st === 'pick') {                                        // the mixing bowl, filling
          rect(TX - 22, TY - 14, 44, 14, INK); rect(TX - 21, TY - 13, 42, 12, '#3E7BD6'); rect(TX - 21, TY - 13, 42, 2, '#7CC6F2'); rect(TX - 18, TY - 1, 36, 2, INK);
          live.in.forEach((food, i) => kFood(food, TX - 12 + i * 12, TY - 16));
          for (const q of s.fly) { const u = clamp((s.t - q.at) / 0.45, 0, 1), x = q.x + (TX - q.x) * u, y = q.y + (TY - 16 - q.y) * u - Math.sin(u * Math.PI) * 30; kFood(q.food, x, y, 2 - u); }
        } else if (k === 'board') {                                                  // the board: a whole thing at first, finer and finer
          rect(TX - 26, TY - 8, 52, 9, INK); rect(TX - 25, TY - 7, 50, 7, '#C98A4A'); rect(TX - 25, TY - 7, 50, 1, '#E0A868'); rect(TX + 20, TY - 6, 3, 3, INK);
          if (f < 0.3) kFood(main(), TX - 4, TY - 14, 2);
          const col = mainCol(), n = Math.round(f * 30);
          for (let i = 0; i < n; i++) rect(TX - 18 + ((i * 13) % 34), TY - 6 - ((i * 7) % 5), f > 0.6 ? 1 : 2, f > 0.6 ? 1 : 2, i % 3 ? col : kTint(col, -0.3));
          const u = s.t - Math.max(s.press.ken, s.press.kel), kx = TX + 12, ky = TY - 22 + (u < 0.08 ? 10 : 0);   // the knife, down at each tap
          rect(kx - 2, ky, 3, 14, '#B8BEC6'); rect(kx - 2, ky, 1, 14, '#FFF8E7'); rect(kx - 2, ky - 7, 3, 7, '#6B4423');
        } else if (k === 'pound') {                                                  // the mortar, the pestle coming down
          rect(TX - 16, TY - 18, 32, 18, INK); rect(TX - 15, TY - 17, 30, 16, '#A8A4A0'); rect(TX - 15, TY - 17, 30, 2, '#D0CCC6'); rect(TX - 12, TY - 1, 24, 2, INK);
          rect(TX - 12, TY - 16, 24, 4, f > 0.5 ? dishCol() : mainCol()); if (f <= 0.5) for (let i = 0; i < 6; i++) rect(TX - 10 + i * 4, TY - 17, 2, 1, kTint(mainCol(), -0.3));
          const u = s.t - Math.max(s.press.ken, s.press.kel), py = TY - 40 + (u < 0.08 ? 16 : 0);
          rect(TX + 2, py, 6, 24, INK); rect(TX + 3, py + 1, 4, 22, '#6B4423'); rect(TX + 3, py + 18, 4, 4, '#8A5A34');
        } else if (k === 'bowl') {                                                   // the bowl, the spoon going round with the finger (what was fried goes in golden)
          rect(TX - 24, TY - 16, 48, 16, INK); rect(TX - 23, TY - 15, 46, 14, '#3E7BD6'); rect(TX - 23, TY - 15, 46, 2, '#7CC6F2'); rect(TX - 20, TY - 1, 40, 2, INK);
          L.with.forEach((food, i) => { const col = cookOf('pan') === food ? kFried(BOOK.food[food].look[0], 0.75) : BOOK.food[food].look[0], a = s.spoon + i * 2.1; rect(TX + Math.cos(a) * 12 * (1 - f) - 3, TY - 15 + Math.sin(a) * 2, 6, 2, f > 0.7 ? dishCol() : col); });
          rect(TX - 20, TY - 14, 40, 1, kTint(dishCol(), 0.2));
          const a = s.spoon, sx = Math.round(TX + Math.cos(a) * 14), sy = Math.round(TY - 15 + Math.sin(a) * 3);
          rect(sx - 1, sy - 22, 3, 22, INK); rect(sx, sy - 21, 1, 20, '#D9A86A');
          if (f < 0.25 && s.t - s.idleAt > 2) { const h = s.t * 3; bits(HAND, Math.round(TX + Math.cos(h) * 18) - 2, Math.round(TY - 10 + Math.sin(h) * 8), '#FFF8E7'); }   // a finger showing how: round and round
        } else if (k === 'roll') {                                                   // the pastry board, the dough spreading under the pin
          rect(TX - 34, TY - 6, 68, 7, INK); rect(TX - 33, TY - 5, 66, 5, '#E6C9A0');
          const dw = Math.round(14 + f * 40); rect(TX - dw / 2 - 1, TY - 9, dw + 2, 5, INK); rect(TX - dw / 2, TY - 8, dw, 3, kTint(mainCol(), 0.3));
          const px = TX + s.pin; rect(px - 4, TY - 18, 8, 9, INK); rect(px - 3, TY - 17, 6, 7, '#D9A86A'); rect(px - 12, TY - 15, 24, 3, INK); rect(px - 11, TY - 14, 22, 1, '#B98850');
          if (f < 0.25 && s.t - s.idleAt > 2) bits(HAND, Math.round(TX + Math.sin(s.t * 4) * 22) - 2, TY - 22, '#FFF8E7');   // a finger showing how: back and forth
        } else if (k === 'crumb' && L.lay) {                                         // a chlebíček: the toppings on saucers in a row, the next one lit; laid on the slice one by one
          const all = dips(), next = nextDip(), done = dipsDone(), len = all.length, u = clamp((s.t - s.dipAt) / 0.25, 0, 1), end = done >= live.need;
          all.forEach((d, i) => {
            const sh = s.shake.food === 'dip' + i && s.t - s.shake.at < 0.5 ? Math.round(Math.sin(s.t * 50) * 2) : 0, lit = i === next && !end && Math.sin(s.t * 8) > -0.2;
            if (lit) rect(d.x - 14 + sh, d.y - 20, 28, 25, '#FFD43A');
            rect(d.x - 12 + sh, d.y - 1, 24, 5, INK); rect(d.x - 11 + sh, d.y, 22, 3, '#FFF8E7');      // a saucer
            kFood(d.food, d.x + sh, d.y - 9, 2);                                                     // the topping on it, as big as on the shelf
          });
          // a slice with its last topping on stays in the middle (with two it goes aside when the next slice gets its first
          // topping), so the last tap, still on its way to the room, never shows an empty slice and one put aside too many
          const set = done && done % len === 0 ? done / len - 1 : Math.floor(done / len), on = done - set * len;
          for (let i = 0; i < set; i++) kSlice(L.dips, len, TX + 30 + i * 6, TY - 8 - i * 4, 1);       // with two: the slice already made, put aside on the counter
          kSlice(L.dips, on, TX, TY - 14, 2, rect, on ? Math.round((1 - u) * 5) : 0);                    // the slice on the counter, the last topping coming down onto it
          if (!end && s.t - s.idleAt > 2) bits(HAND, all[next].x - 4, all[next].y + 6 + Math.round(Math.abs(Math.sin(s.t * 5)) * 3), '#FFF8E7');   // nobody tapping here: a finger under the next saucer
        } else if (k === 'crumb') {                                                  // the bowls in a row, the next one lit; the piece gets its coat
          const all = dips(), next = nextDip();
          all.forEach((d, i) => {
            const sh = s.shake.food === 'dip' + i && s.t - s.shake.at < 0.5 ? Math.round(Math.sin(s.t * 50) * 2) : 0, lit = i === next && Math.sin(s.t * 8) > -0.2;
            if (lit) rect(d.x - 14 + sh, d.y - 9, 28, 14, '#FFD43A');
            rect(d.x - 12 + sh, d.y - 7, 24, 10, INK); rect(d.x - 11 + sh, d.y - 6, 22, 8, '#FFF8E7'); rect(d.x - 9 + sh, d.y - 6, 18, 3, BOOK.food[d.food].look[0]);
          });
          const d = all[next], u = clamp((s.t - s.dipAt) / 0.3, 0, 1), coat = clamp(live.n / Math.max(1, live.need), 0, 1);
          const pc = coat > 0.66 ? '#D9A441' : coat > 0.33 ? '#E8C27A' : BOOK.food[main()].look[0];
          kPix(KFOOD[BOOK.food[main()].look[1]] || KFOOD.meat, d.x + 18, d.y - 22 + Math.round(Math.sin(u * Math.PI) * 8), pc, 2);
        } else if (k && K8.COOK.includes(k)) {                                        // the pot, pan or oven, and the bar to take it out
          const u = (s.t - live.cookAt) / K8.COOKLEN, inside = s.t >= live.cookAt, [ga, gb] = K8.GREEN[who];
          if (k === 'oven') {
            rect(TX - 26, TY - 44, 52, 44, INK); rect(TX - 25, TY - 43, 50, 42, '#E8E4DC'); rect(TX - 25, TY - 43, 50, 5, '#55545C');
            rect(TX - 19, TY - 34, 38, 26, INK); rect(TX - 18, TY - 33, 36, 24, inside ? (Math.sin(s.t * 6) > 0 ? '#E0862E' : '#D07020') : '#3B3A42');
            if (inside) { const c = cookOf('oven'); if (c) kFood(c, TX, TY - 21, 2); else kDish(cfg.dishes[live.dish], TX, TY - 20); }
          } else {
            rect(TX - 26, TY - 6, 52, 6, '#3B3A42');
            if (inside) for (let i = 0; i < 6; i++) rect(TX - 15 + i * 6, TY - 8 - (Math.floor(s.t * 10 + i) % 2), 2, 2, i % 2 ? '#7CC6F2' : '#E0862E');
            if (k === 'pot') { rect(TX - 18, TY - 28, 36, 20, INK); rect(TX - 17, TY - 27, 34, 18, '#55545C'); rect(TX - 20, TY - 28, 40, 3, INK); rect(TX - 16, TY - 26, 32, 2, cookOf('pot') && inside ? BOOK.food[cookOf('pot')].look[0] : inside && !L.lay ? dishCol() : '#7CC6F2'); rect(TX - 22, TY - 24, 3, 3, INK); rect(TX + 19, TY - 24, 3, 3, INK); }
            else { rect(TX - 18, TY - 14, 32, 6, INK); rect(TX - 17, TY - 13, 30, 4, '#3B3A42'); rect(TX + 14, TY - 13, 14, 3, INK);
              const c = cookOf('pan');
              if (inside && c) {                                                     // its pieces, browning as the needle runs, hopping in the fat
                const F = BOOK.food[c], P = KPIECE[F.look[1]], col = kFried(F.look[0], Math.round(clamp(u, 0, 1) * 10) / 10);   // in ten shades
                const at = P ? [[-11, -15], [-5, -15], [1, -15], [7, -15], [-8, -19], [4, -19]] : [[-9, -15], [-2, -15], [5, -15]];
                at.forEach(([dx, dy], i) => kPix(P || KFOOD[F.look[1]] || KFOOD.round, TX + dx, TY + dy - (Math.floor(s.t * 6 + i * 2) % 5 === 0 ? 1 : 0), col));
              } else if (inside) kDish(cfg.dishes[live.dish], TX - 2, TY - 15);
            }
            if (inside) for (let i = 0; i < 4; i++) { const v = (s.t * 0.8 + i / 4) % 1; rect(TX - 8 + i * 5 + Math.round(Math.sin(s.t * 3 + i) * 2), TY - 32 - v * 22, 2, 2, `rgba(255,248,231,${0.8 * (1 - v)})`); }
          }
          if (!inside) {                                                              // going in (cut up for the pan: three pieces, under the bar and down into it)
            const c = cookOf(k) || main(), F = BOOK.food[c], P = k === 'pan' && cookOf(k) && F && KPIECE[F.look[1]];
            if (P) { const y = TY - 22 - Math.round(clamp(live.cookAt - s.t, 0, 1) * 26); [[-7, 0], [6, -2], [0, -5]].forEach(([dx, dy]) => kPix(P, TX + dx, y + dy, F.look[0], 2)); }
            else kFood(c, TX, TY - 40 - Math.round((live.cookAt - s.t) * 20), 2);
          }
          // the bar: green where it is just right (this one's own: Kellyn's a little wider), a needle running along it
          const bx = TX - 40, by = TY - 66, bw = 80;
          rect(bx - 1, by - 1, bw + 2, 9, INK); rect(bx, by, bw, 7, '#FFF8E7'); rect(bx + Math.round(ga * bw), by, Math.round((gb - ga) * bw), 7, '#1FA463'); rect(bx + Math.round(gb * bw), by, bw - Math.round(gb * bw), 7, '#CC2233');
          const nx = bx + Math.round(clamp(u, 0, 1) * bw), early = s.t - s.early < 0.5 ? Math.round(Math.sin(s.t * 50) * 2) : 0;
          if (inside) { rect(nx - 1 + early, by - 4, 3, 15, INK); rect(nx + early, by - 3, 1, 13, '#FFD43A'); }
          if (inside && u >= ga && u <= gb) bits(KARROW, TX - 6, by - 16 - Math.round(Math.abs(Math.sin(s.t * 10)) * 3), '#7CE07C');
        } else if (st === 'done') {
          const u = clamp((s.t - live.doneAt) / 0.4, 0, 1);
          kDish(cfg.dishes[live.dish], TX, TY - 12 - Math.round(u * 14), 3);
          for (let i = 0; i < 6; i++) { const a = s.t * 2 + i; if (Math.sin(s.t * 9 + i * 2) > 0) rect(TX + Math.cos(a) * 34, TY - 26 + Math.sin(a) * 12, 2, 2, i % 2 ? '#FFD43A' : '#FFF8E7'); }
        }
        // how far the work has got: a bar under the tool
        if (st === 'step') { rect(TX - 21, TY + 8, 42, 6, INK); rect(TX - 20, TY + 9, Math.max(1, Math.round(40 * f)), 4, '#FFD43A'); }
        // the table at the front, with everything made so far: on its right, in rows of three from the front (the
        // grown-up's words take its left)
        for (let i = live.made.length - 1; i >= 0; i--) kDish(live.made[i], 144 + (i % 3) * 19, 278 - Math.floor(i / 3) * 13);
        for (const b of s.bits) rect(b.x, b.y, b.w, b.h || b.w, b.col);
        s.taps = s.taps.filter((p) => s.t - p.at < 0.3);
        for (const p of s.taps) { const u = (s.t - p.at) / 0.3, r = 2 + u * 7; for (let q = 0; q < 6; q++) { const a = (q / 6) * Math.PI * 2; rect(p.x + Math.cos(a) * r - 1, p.y + Math.sin(a) * r * 0.7 - 1, 2, 2, '#FFF8E7'); } }
      },
    };
  }

  // Serving (mode 'serve'), the busy kitchen. Guests order (tickets hang over the restaurant, each guest under theirs,
  // patience running down); food comes from the crates and goes through the stations its part needs, by hand (at the
  // island: stand there, Pracuj held is quicker, two at it twice as quick) or by itself (pot, pan, oven: take it out
  // in time, or it smokes and burns), then onto the pass, where it goes on the plate of the oldest order missing it.
  // A tap on a station walks there and does what can be done there (take, put down, work, or wait for the pot);
  // what cannot be done is said at once, with an arrow to where it goes. Pustit puts down what is held (back in its
  // crate, or on the nearest free counter). With two, Kellyn's corner is the crates and the island, Kendrick's the
  // stove and the pass, and the counters by the stove are where they hand things over (only advice: anyone may do
  // anything). "Pomoz!" over the other one while they work alone at something two would finish sooner.
  function KitchenServe(sc, place, sn) {
    const cfg = sc.kitchen, who = me(), ST = cfg.stations, SPEED = 90, max = sn.lives, camp = cfg.guests === 'campers', PASSY = 86;
    const isHand = (st) => K8.HAND.includes(st.k) || st.k === 'counter', isCook = (st) => K8.COOK.includes(st.k);
    const spotOf = (i) => { const st = ST[i], d = isCook(st) ? [-30, 16] : isHand(st) ? [0, 20] : [0, 30]; return { x: st.x + (st.sx !== undefined ? st.sx : d[0]), y: st.y + (st.sy !== undefined ? st.sy : d[1]) }; };
    const start = (w) => (w === 'kel' ? { x: 46, y: 160 } : { x: 146, y: 150 });
    const body0 = (w) => ({ ...start(w), to: null, go: null, face: w === 'kel' ? 1 : -1, stop: -9, act: null, hop: null, wait: null });
    const s = { t: 0, over: false, lost: false, me: body0(who), mate: body0(mate()), hold: false, tipTill: 0, seenNo: sn.no ? sn.no.n : 0, seenFed: sn.fed ? sn.fed.n : 0, bits: [], taps: [], pops: [], hintAt: -9, hintK: null,
      helpAt: null, syncT: 0, seen: {}, joy: -9, took: false, taught: {}, smokeBeep: 0, guestsGone: [], drop: {}, emit: {}, crates: null, endT: 0 };
    let live = sn;
    const view = stage('<span class="lives"></span><span class="count"></span><span class="clock"></span><span class="meter"><i></i></span>',
      !mateHere() ? 'Klepni na bednu s tím, co chtějí hosté!' : who === 'kel' ? 'Ber z beden, co chtějí hosté, a připrav to!' : 'Hlídej sporák a nos hotové jídlo na okénko!');
    const say = (text, secs = 2.6) => { view.tip.textContent = text; s.tipTill = s.t + secs; };
    view.tip.classList.add('up', 'kserve'); s.tipTill = 6;
    const help = add('<p class="pomoz" hidden>Pomoz!</p>');
    help.addEventListener('pointerdown', (e) => { e.preventDefault(); if (s.over || s.helpAt === null) return; beep(520, 660); const p = spotFor(s.helpAt); walk(p.x, p.y, { st: s.helpAt }); });
    const keys = pad([{ id: 'drop', label: 'Pustit', side: 'left', hidden: true, press: () => {
      const h = live.hand[who]; if (!h || s.over) return;
      beep(330, 260); perform('point', 1);
      Net.send({ type: 'ev', e: 'drop', x: Math.round(s.me.x), y: Math.round(s.me.y) });
      say(!h.step && !h.work ? 'Zpátky do bedny.' : ST.some((st, i) => st.k === 'counter' && !live.st[i]) ? 'Na pult.' : 'Do koše.', 1.6);
    } }, { id: 'work', label: 'Pracuj', big: true, press: () => hold(true), release: () => hold(false) }]);
    const nope = (id) => { beep(180); const b = K.ui.querySelector(`.key[data-k="${id}"]`); if (b && b.animate) b.animate([{ transform: 'translateX(-.3em)' }, { transform: 'translateX(.3em)' }, { transform: 'none' }], { duration: 300 }); };
    // ---- who does what, from the room's state ----
    const hasIt = (v) => v !== null && v !== undefined;
    const workingAt = (w) => { const at = live.at[w]; return hasIt(at) && !live.hand[w] && live.st[at] && !live.st[at].burnt && K8.next(BOOK, live.st[at]) === ST[at].k ? at : null; };
    const quick = (w) => (w === who ? s.hold : !!(live.hold && live.hold[w]));
    const hands = (i) => ['ken', 'kel'].filter((w) => workingAt(w) === i && (w === who || mateHere()));
    const rate = (i) => hands(i).reduce((a, w) => a + (quick(w) ? 1.5 : 1), 0);
    const body = (w) => (w === who ? s.me : s.mate);
    const wanted = (part) => live.orders.some((o) => BOOK.dishes[o.dish].parts.some((p, k) => p === part && !o.plate[k]));
    // how far along: the work by hand at its rate, the cooking by the clock, moved on smoothly between messages
    function progress(i) {
      const it = live.st[i]; if (!it) return 0;
      const st = ST[i], dt = Math.max(0, (s.over ? s.endT : s.t) - s.syncT), key = it.id + ':' + it.step;
      const f = isCook(st) ? clamp((it.work + dt) / K8.work(sc, st.k), 0, 1) : clamp((it.work + dt * rate(i)) / K8.work(sc, st.k), 0, 1);
      return (s.seen[key] = Math.max(s.seen[key] || 0, f));
    }
    const readyFor = (it) => (hasIt(it.ready) ? s.t - it.ready : -1);              // seconds since it was done cooking
    // ---- what a tap on a station is for, judged on this phone first ----
    function plan(i) {
      const st = ST[i], h = live.hand[who], it = live.st[i];
      if (h) {
        const nx = K8.next(BOOK, h);
        if (st.k === 'crate') return !h.step && !h.work && BOOK.parts[h.part].from === st.of ? { e: 'put' } : { why: 'wrong' };
        if (st.k === 'pass') return nx !== 'pass' ? { why: 'wrong' } : wanted(h.part) ? { e: 'put' } : { why: 'nobody' };
        if (it) return { why: 'full' };
        return st.k === 'counter' || nx === st.k ? { e: 'put' } : { why: 'wrong' };
      }
      if (st.k === 'crate') return { e: 'take' };
      if (st.k === 'pass') return { why: 'pass' };
      if (!it) return { why: 'empty' };
      if (isCook(st)) return it.burnt || hasIt(it.ready) ? { e: 'take' } : { why: 'cooking' };
      if (K8.HAND.includes(st.k) && !it.burnt && K8.next(BOOK, it) === st.k) return { e: 'at' };
      return { e: 'take' };
    }
    const where1 = (k) => { const free = ST.findIndex((q, j) => q.k === k && !live.st[j]); return free >= 0 ? free : ST.findIndex((q) => q.k === k); };
    function refuse(why, i) {
      beep(180); s.hintAt = s.t;
      const h = live.hand[who], nx = h ? K8.next(BOOK, h) : null;
      s.hintK = why === 'wrong' && nx ? nx : why === 'pass' ? null : s.hintK;
      const st = ST[i];
      perform('shrug', st && st.x < s.me.x ? -1 : 1);
      const text = {
        wrong: h ? (nx === 'pass' ? 'Hotovo! Nes to na okénko.' : `${kCap(kName(h))} patří ${KTO[nx]}.`) : 'Tam to nepatří.',
        full: 'Tady už něco leží.', nobody: 'Tohle si teď nikdo neobjednal. Dej to na pult.', hands: 'Ruce máš plné. Polož to, nebo klepni na Pustit.',
        busy: `Na tom už pracuje ${heroName(mate())}.`, cooking: st && st.k === 'oven' ? 'Ještě se to peče.' : 'Ještě se to vaří.', empty: 'Tady nic není.', pass: 'Sem se nosí hotové jídlo.',
      }[why] || 'To teď nejde.';
      say(text);
    }
    // ---- acting it out ----
    const ACTS = { point: 0.4, shrug: 0.4 };
    function perform(a, d) { const b = s.me; if (b.to) return hop(b, 2, 0.16); b.act = { a, at: s.t, d: d || b.face }; Net.send({ type: 'fx', k: 'act', a, d: b.act.d, x: Math.round(b.x), y: Math.round(b.y) }); }
    const hop = (b, h, dur) => { b.hop = { at: s.t, h, dur }; if (b === s.me) Net.send({ type: 'fx', k: 'hop', h, dur }); };
    const ripple = (x, y, ok) => s.taps.push({ x, y, ok, at: s.t });
    function walk(x, y, go) {
      const m = s.me;
      if (hasIt(live.at[who])) Net.send({ type: 'ev', e: 'at', st: -1 });          // leaving the place they worked at
      m.to = { x: clamp(x, 10, W - 10), y: clamp(y, 112, 250) }; m.go = go; m.act = null; m.wait = null;
      Net.send({ type: 'fx', k: 'walk', x: Math.round(m.to.x), y: Math.round(m.to.y) });
    }
    function arrive() {
      const go = s.me.go; s.me.go = null; if (!go || go.st === undefined) return;
      const p = plan(go.st);
      if (p.e) { Net.send({ type: 'ev', e: p.e, st: go.st }); if (p.e === 'at' && workingAt(mate()) === go.st) hop(s.me, 2, 0.2); }
      else if (p.why === 'cooking') { s.me.wait = go.st; say(ST[go.st].k === 'oven' ? 'Počkej, až se to upeče.' : 'Počkej, až se to uvaří.', 2); }
      else if (p.why !== 'empty') refuse(p.why, go.st);
    }
    function hold(on) {
      if (s.over) return;
      s.hold = on; Net.send({ type: 'ev', e: 'hold', on });
      if (!on) return;
      if (workingAt(who) !== null) { beep(660, 990); s.me.press = s.t; return; }
      if (s.me.to && s.me.go) { hop(s.me, 2, 0.16); return beep(520); }
      nope('work');
      const h = live.hand[who];
      if (h) { s.hintK = K8.next(BOOK, h); s.hintAt = s.t; say(K8.next(BOOK, h) === 'pass' ? 'Hotové! Nes to na okénko.' : `Nejdřív to dej ${KTO[K8.next(BOOK, h)]}.`); }
      else say('Pracuje se u ostrůvku: klepni na prkénko, mísu, hmoždíř nebo vál.');
    }
    // A station under the finger: the nearest whose drawing is there.
    function stationAt(x, y) {
      let best = -1, bd = 99;
      ST.forEach((st, i) => {
        const box = st.k === 'crate' ? [11, -12, 10] : isCook(st) ? [14, st.k === 'oven' ? -18 : -16, st.k === 'oven' ? 26 : 22] : st.k === 'pass' ? [18, -28, 8] : [11, -14, 26];
        const dx = Math.abs(x - st.x), dy = y - st.y;
        if (dx <= box[0] && dy >= box[1] && dy <= box[2] && dx + Math.abs(dy) * 0.3 < bd) { bd = dx + Math.abs(dy) * 0.3; best = i; }
      });
      return best;
    }
    const spotFor = (i) => { const a = spotOf(i), m = s.mate.to || s.mate; if (mateHere() && Math.abs(m.x - a.x) < 10 && Math.abs(m.y - a.y) < 8) return { x: a.x + (a.x > 150 ? -12 : 12), y: a.y + 2 }; return a; };
    // the tickets over the restaurant, and the guests under them
    const TICKET = 38, slotX = (k) => 3 + k * TICKET;
    const ticketAt = (x, y) => { if (y < 22 || y > 62) return null; const k = Math.floor((x - 3) / TICKET); return live.orders[k] || null; };
    const paint = () => {
      hearts(view.hud.firstElementChild, live.lives, max);
      view.hud.children[1].textContent = `${live.served} / ${live.need}`;
      const left = clamp(Math.ceil(cfg.seconds - Math.max(0, s.t)), 0, cfg.seconds); view.hud.querySelector('.clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      view.hud.lastElementChild.firstElementChild.style.width = clamp(live.served / live.need, 0, 1) * 100 + '%';
    };
    paint();
    const BITS = { board: ['#3DAA55', '#2E8B4E'], pound: ['#E2C27A', '#FFF8E7'], bowl: ['#7CC6F2', '#FFF8E7'], roll: ['#FFF8E7', '#F2DDB0'], crumb: ['#D9A441', '#FFF8E7'] };
    const TICK = { board: 1175, pound: 196, bowl: 880, roll: 523, crumb: 988 };
    return {
      s, kind: 'kitchen',
      peek: () => ({ mode: 'serve', me: { x: s.me.x, y: s.me.y, walking: !!s.me.to, wait: s.me.wait }, hand: live.hand[who], at: live.at[who], working: workingAt(who), hold: s.hold, help: s.helpAt, tip: view.tip.textContent,
        stations: ST.map((st, i) => ({ i, k: st.k, of: st.of, x: st.x, y: st.y, spot: spotOf(i), item: live.st[i] })), orders: live.orders.map((o) => ({ id: o.id, dish: o.dish, plate: o.plate, pat: o.pat / o.max })),
        served: live.served, need: live.need, lives: live.lives, burnt: live.burnt, t: s.t, mate: { x: s.mate.x, y: s.mate.y } }),
      sync(n) {
        const was = live;
        if (n.no && n.no.n !== s.seenNo) { s.seenNo = n.no.n; if (n.no.who === who) { live = n; refuse(n.no.why, n.no.st); } }
        // new orders: a ding, and the ticket drops in
        for (const o of n.orders) if (!was.orders.some((q) => q.id === o.id)) { s.drop[o.id] = s.t; beep(1568, 2093); }
        // a guest fed (a plate goes up, hearts), or one who left hungry (a cross little cloud)
        if (n.fed && n.fed.n !== s.seenFed) {
          s.seenFed = n.fed.n; const k = was.orders.findIndex((o) => o.id === n.fed.id);
          s.guestsGone.push({ id: n.fed.id, dish: n.fed.dish, k: Math.max(0, k), fed: true, at: s.t }); s.joy = s.t; beep(880, 1100, 1320);
          const p = ST.find((q) => q.k === 'pass'); if (p) plus('+1', p.x, p.y - 6);
          if (n.served === n.need - 1) cheer('Ještě jeden!'); else if (n.served === 1) cheer('Super!');
        }
        if (n.lives < was.lives) {
          for (const o of was.orders) if (!n.orders.some((q) => q.id === o.id) && !(n.fed && n.fed.id === o.id)) s.guestsGone.push({ id: o.id, k: was.orders.indexOf(o), fed: false, at: s.t });
          const el = view.hud.firstElementChild; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); beep(220, 160);
          say('Host odešel hladový!', 2);
        }
        if (n.burnt > was.burnt) { beep(160, 120); say('Spálilo se! Klepni na to a vyhoď to.', 2.6); }
        // something came into this one's hands: where it goes next (an arrow, and a word the first few times)
        const h0 = was.hand[who], h1 = n.hand[who];
        if (h1 && (!h0 || h0.id !== h1.id || h0.step !== h1.step)) {
          live = n; s.took = true; const nx = K8.next(BOOK, h1); s.hintK = nx; s.hintAt = s.t;
          if (h0 && h0.id === h1.id) { beep(660, 880); }
          const k = nx + (h1.step ? 'x' : '');
          if ((s.taught[k] || 0) < 2 || s.tipTill > s.t) { s.taught[k] = (s.taught[k] || 0) + 1; say(nx === 'pass' ? 'Hotovo! Nes to na okénko.' : `${kCap(kName(h1))} patří ${KTO[nx]}.`); }
          if (mateHere() && who === 'kel' && K8.COOK.includes(nx) && !s.taught.hand) { s.taught.hand = 1; say(`Polož to na pult u sporáku. ${heroName(mate())} to tam dá.`, 3.2); }
          if (mateHere() && who === 'ken' && h1.step === 0 && !s.taught.crate) { s.taught.crate = 1; say(`Bedny jsou hlavně pro ${heroName(mate())}. Ty hlídej sporák!`, 3); }
        }
        if (was.paused && !n.paused && s.hold) Net.send({ type: 'ev', e: 'hold', on: true });
        live = n; s.syncT = s.t; paint(); keys.show('drop', !s.over && !!live.hand[who]);
      },
      fx(m) {
        const b = s.mate;
        if (m.k === 'walk') { b.to = { x: m.x, y: m.y }; b.act = null; }
        else if (b.to && Math.abs(b.to.x - m.x) < 1 && Math.abs(b.to.y - m.y) < 1) { b.x = b.to.x; b.y = b.to.y; b.to = null; b.stop = s.t; }
        if (m.k === 'act' && ACTS[m.a]) b.act = { a: m.a, at: s.t, d: m.d === -1 ? -1 : 1 };
        if (m.k === 'hop') b.hop = { at: s.t, h: clamp(+m.h || 2, 1, 4), dur: clamp(+m.dur || 0.2, 0.1, 0.4) };
      },
      over(won) {
        s.over = true; s.endT = s.t; s.lost = !won; help.hidden = true; paint();
        const W8 = sc.say && sc.say.won;
        view.end(won, won ? (W8 ? W8[0] : 'Zvládnuto!') : live.lives <= 0 ? 'Hosté odešli hladoví.' : 'Směna skončila.', won ? (W8 ? W8[1] : `Uvařili jste ${live.served} jídel.`) : `Hotovo ${live.served} z ${live.need}. Zkuste to ještě jednou.`);
      },
      down(x, y) {
        if (s.over || y < 22) return;
        if (s.t < 0) { ripple(x, y, false); return hop(s.me, 3, 0.16); }
        const tk = ticketAt(x, y);
        if (tk) { beep(660); s.crates = { parts: BOOK.dishes[tk.dish].parts, at: s.t }; return say(`${BOOK.dishes[tk.dish].name}: ${BOOK.dishes[tk.dish].parts.map((p) => BOOK.food[BOOK.parts[p].from].name).join(' a ')}.`, 2.4); }
        const i = stationAt(x, y);
        if (i < 0) { ripple(x, y, false); return walk(x, y, null); }
        const p = plan(i);
        if (p.why && !['empty', 'cooking'].includes(p.why)) { ripple(x, y, false); return refuse(p.why, i); }
        ripple(x, y, true); beep(440);
        const sp = spotFor(i); walk(sp.x, sp.y, { st: i });
      },
      update(dt) {
        s.t = clock(live);
        for (const b of s.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; }
        s.bits = s.bits.filter((b) => s.t - b.at < b.life);
        if (s.over) return;
        for (const b of [s.me, s.mate]) {
          if (!b.to) continue;
          const dx = b.to.x - b.x, dy = b.to.y - b.y, d = Math.hypot(dx, dy), step = SPEED * dt;
          if (Math.abs(dx) > 0.5) b.face = Math.sign(dx);
          if (d <= step) { b.x = b.to.x; b.y = b.to.y; b.to = null; b.stop = s.t; if (b === s.me) arrive(); }
          else { b.x += (dx / d) * step; b.y += (dy / d) * step; }
        }
        for (const b of [s.me, s.mate]) if (b.act && s.t - b.act.at >= ACTS[b.act.a]) { b.face = b.act.d; b.act = null; }
        // waiting by the pot: out it comes the moment it is done
        const wt = s.me.wait;
        if (wt !== null && !s.me.to) { const it = live.st[wt]; if (!it) s.me.wait = null; else if (it.burnt || hasIt(it.ready)) { s.me.wait = null; Net.send({ type: 'ev', e: 'take', st: wt }); } }
        // the work: bits flying off it, a tick while one's own Pracuj is held
        ST.forEach((st, i) => {
          const r = rate(i); if (!r) return;
          s.emit[i] = (s.emit[i] || 0) + dt * hands(i).reduce((a, w) => a + (quick(w) ? 9 : 3), 0);
          for (; s.emit[i] >= 1; s.emit[i]--) { const c = BITS[st.k] || ['#FFF8E7']; s.bits.push({ x: st.x + (Math.random() - 0.5) * 10, y: st.y - 6, vx: (Math.random() - 0.5) * 24, vy: -10 - Math.random() * 12, g: 80, life: 0.5, w: 1 + (Math.random() < 0.4 ? 1 : 0), col: c[Math.floor(Math.random() * c.length)], at: s.t }); }
        });
        const mine = workingAt(who);
        if (s.hold && mine !== null && (s.tick = (s.tick || 0) - dt) <= 0) { s.tick = 0.28; beep(TICK[ST[mine].k] || 660); }
        keys.mark('work', mine !== null && !s.hold);
        // smoke: a warning beep now and then while something on the stove is about to burn
        const smoking = ST.some((st, i) => isCook(st) && live.st[i] && !live.st[i].burnt && readyFor(live.st[i]) > K8.KEEP);
        if (smoking && s.t - s.smokeBeep > 1.2) { s.smokeBeep = s.t; beep(300, 300); }
        // "Pomoz!" over the other one, alone at work two would finish sooner, while this one is free
        const at = mateHere() ? workingAt(mate()) : null;
        const free = !live.hand[who] && mine === null && !(s.me.go && s.me.go.st === at);
        const left = at !== null ? K8.work(sc, ST[at].k) * (1 - progress(at)) / Math.max(1, rate(at)) : 0;
        s.helpAt = at !== null && free && hands(at).length === 1 && left > (s.helpAt === at ? 0.8 : 1.6) ? at : null;
        help.hidden = s.helpAt === null;
        if (!help.hidden) { const pos = pinAt([clamp(Math.round(s.mate.x), 24, W - 24), Math.round(s.mate.y) - 58]); if (help.dataset.at !== pos) { help.dataset.at = pos; help.style.cssText = pos; } }
        if (s.tipTill && s.t > s.tipTill) { view.tip.textContent = ''; s.tipTill = 0; }
        paint();
      },
      draw() {
        K.background(sc.bg, 0, place.look);
        // the restaurant: a guest for each order, under its ticket, and the grown-ups of the house by the pass
        const mood = (o) => (o.pat / o.max > 0.5 ? 0 : o.pat / o.max > 0.25 ? 1 : 2);
        live.orders.forEach((o, k) => { const fid = Math.sin(s.t * 31) > 0 && mood(o) === 2 ? 1 : 0; kGuest(o.id, slotX(k) + 18 + fid, PASSY, mood(o), camp, 0, PASSY); });
        s.guestsGone = s.guestsGone.filter((g) => s.t - g.at < 1);
        for (const g of s.guestsGone) {
          const u = (s.t - g.at) / 1, x = slotX(g.k) + 18;
          if (g.fed) { kGuest(g.id, x, PASSY, 0, camp, Math.round(Math.abs(Math.sin(u * Math.PI * 3)) * 4), PASSY); kDish(g.dish, x, PASSY - 26 - Math.round(u * 6)); if (Math.sin(s.t * 12) > 0) { rect(x - 10, PASSY - 34 - u * 10, 2, 2, '#F08BA0'); rect(x + 9, PASSY - 36 - u * 12, 2, 2, '#F08BA0'); } }
          else { const y = Math.round(PASSY - 22 - u * 14); rect(x - 7, y - 3, 14, 7, '#7A6F6A'); rect(x - 5, y - 5, 10, 11, '#7A6F6A'); for (let q = 0; q < 4; q++) rect(x - 4 + q * 2, y - 1 + (q % 2) * 2, 2, 2, '#CC2233'); }
        }
        (cfg.host || []).forEach((id, i) => {
          if (!K.sprites[id]) return;
          const joy = s.t - s.joy < 0.6 && i === 0, x = 164 + i * 20;
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, PASSY); ctx.clip();
          K.figure(id, x, PASSY + 14 - (joy ? Math.round(Math.sin(((s.t - s.joy) / 0.6) * Math.PI) * 6) : 0), joy ? 'joy' : i ? 'three' : 'front', s.t, true, 0.42);
          ctx.restore();
        });
        // the tickets: the dish, what it is made of (and how), ticked off as it goes on the plate, and patience
        live.orders.forEach((o, k) => {
          const x = slotX(k), drop = s.drop[o.id] !== undefined ? clamp((s.t - s.drop[o.id]) / 0.3, 0, 1) : 1, y = Math.round(24 - (1 - drop) * 30);
          const f = clamp(o.pat / o.max, 0, 1), low = f < 0.25 && Math.sin(s.t * 12) > 0;
          rect(x - 1, y - 1, 36, 38, low ? '#CC2233' : INK); rect(x, y, 34, 36, '#FFF8E7'); rect(x + 15, y - 3, 4, 4, '#8D8C96');
          kDish(o.dish, x + 17, y + 8);
          const parts = BOOK.dishes[o.dish].parts;
          parts.forEach((p, j) => {
            const ry = y + (parts.length > 1 ? 19 + j * 9 : 23), P = BOOK.parts[p];
            kFood(P.from, x + 6, ry);
            P.steps.forEach((k8, q) => kTool(k8, x + 16 + q * 7, ry));
            if (o.plate[j]) { rect(x + 2, ry, 30, 1, '#1FA463'); rect(x + 26, ry - 3, 2, 2, '#1FA463'); rect(x + 28, ry - 5, 2, 2, '#1FA463'); rect(x + 24, ry - 1, 2, 2, '#1FA463'); }
          });
          rect(x + 2, y + 32, 30, 3, INK); rect(x + 3, y + 33, Math.max(1, Math.round(28 * f)), 1, f > 0.5 ? '#1FA463' : f > 0.25 ? '#FFD43A' : low ? '#FF8A7A' : '#CC2233');
        });
        // the kitchen, from the back to the front: crates, the stove's units, the island (one worktop with its tools),
        // the pass, and the two of them
        const things = [];
        const island = ST.map((st, i) => ({ st, i })).filter(({ st }) => isHand(st));
        const rows = {}; island.forEach((q) => { (rows[q.st.y] = rows[q.st.y] || []).push(q); });
        Object.keys(rows).forEach((y) => things.push([+y + 26, () => drawIsland(rows[y], +y)]));
        ST.forEach((st, i) => { if (!isHand(st)) things.push([st.y + (st.k === 'crate' ? 9 : isCook(st) ? 24 : 6), () => drawStation(st, i)]); });
        if (mateHere()) things.push([s.mate.y, () => kid(mate(), s.mate, 0.3)]);
        things.push([s.me.y, () => kid(who, s.me, 0)]);
        things.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());
        // where the thing in hand goes next (or what was asked for): an arrow over it; the crates a ticket starts from
        const h = live.hand[who], target = h ? K8.next(BOOK, h) : s.t - s.hintAt < 2 ? s.hintK : null;
        if (target && !s.me.to || (target && s.t - s.hintAt < 1)) {
          const big = s.t - s.hintAt < 1, bob = Math.round(Math.abs(Math.sin(s.t * (big ? 12 : 6))) * (big ? 5 : 3));
          const all = ST.map((st, i) => ({ st, i })).filter(({ st, i }) => st.k === target && (target === 'pass' || !live.st[i]));
          (all.length ? all : ST.map((st, i) => ({ st, i })).filter(({ st }) => st.k === target)).forEach(({ st }) => bits(KARROW, st.x - 6, st.y - (isCook(st) ? (st.k === 'oven' ? 34 : 32) : st.k === 'pass' ? 20 : 26) - bob, '#FFD43A'));
        }
        const crateHint = s.crates && s.t - s.crates.at < 2.4 ? s.crates.parts.map((p) => BOOK.parts[p].from) : !s.took && !h && live.orders[0] ? BOOK.dishes[live.orders[0].dish].parts.map((p) => BOOK.parts[p].from) : [];
        if (!h) ST.forEach((st) => { if (st.k === 'crate' && crateHint.includes(st.of)) { const b = Math.round(Math.abs(Math.sin(s.t * 5)) * 3); bits(HAND, st.x - 2 + b, st.y - 26 - b, '#FFF8E7'); } });
        for (const b of s.bits) rect(b.x, b.y, b.w, b.h || b.w, b.col);
        s.taps = s.taps.filter((p) => s.t - p.at < 0.35);
        for (const p of s.taps) { const u = (s.t - p.at) / 0.35, r = 2 + u * 8; for (let q = 0; q < 8; q++) { const a = (q / 8) * Math.PI * 2; rect(p.x + Math.cos(a) * r - 1, p.y + Math.sin(a) * r * 0.6 - 1, 2, 2, p.ok ? '#FFD43A' : '#FFF8E7'); } }
      },
    };
    // ---- drawing the kitchen ----
    function drawStation(st, i) {
      const x = Math.round(st.x), y = Math.round(st.y), it = live.st[i];
      if (st.k === 'crate') {
        kFood(st.of, x, y - 7);
        rect(x - 10, y - 3, 20, 13, INK); rect(x - 9, y - 2, 18, 11, '#B98850'); rect(x - 9, y - 2, 18, 2, '#D9A86A'); rect(x - 9, y + 3, 18, 1, '#8A5A2B'); rect(x - 9, y + 7, 18, 1, '#8A5A2B');
        rect(x - 7, y + 1, 2, 2, '#6B4423'); rect(x + 5, y + 1, 2, 2, '#6B4423');
        return;
      }
      if (st.k === 'pass') {                                                       // the hatch: a frame onto the restaurant, a warm steel shelf, a bell
        rect(x - 18, y - 26, 3, 28, INK); rect(x + 15, y - 26, 3, 28, INK); rect(x - 18, y - 28, 36, 3, INK);
        rect(x - 17, y - 25, 1, 26, '#FFD43A'); rect(x + 16, y - 25, 1, 26, '#FFD43A'); rect(x - 17, y - 27, 34, 1, '#FFD43A');
        rect(x - 16, y - 3, 32, 5, INK); rect(x - 15, y - 2, 30, 3, '#B8BEC6'); rect(x - 15, y - 2, 30, 1, '#FFF8E7');
        const ring = s.t - s.joy < 0.3 ? -1 : 0; rect(x + 5, y - 9 + ring, 9, 6, INK); rect(x + 6, y - 8 + ring, 7, 4, '#FFD43A'); rect(x + 7, y - 8 + ring, 2, 1, '#FFF1A8'); rect(x + 9, y - 11 + ring, 1, 2, INK);
        return;
      }
      const cooking = it && !it.burnt && !hasIt(it.ready) && K8.next(BOOK, it) === st.k, since = it ? readyFor(it) : -1, smoke = since > K8.KEEP, f = it ? progress(i) : 0;
      if (st.k === 'oven') {
        rect(x - 13, y - 16, 26, 42, INK); rect(x - 12, y - 15, 24, 40, '#E8E4DC'); rect(x - 12, y - 15, 24, 4, '#55545C');
        for (let q = 0; q < 3; q++) rect(x - 8 + q * 6, y - 14, 2, 2, '#FFF8E7');
        rect(x - 10, y - 8, 20, 14, INK); rect(x - 9, y - 7, 18, 12, cooking ? (Math.sin(s.t * 6) > 0 ? '#E0862E' : '#D07020') : it ? '#8A5A34' : '#3B3A42');
        rect(x - 9, y - 10, 18, 1, '#8D8C96');
        if (it) kItem(it, x, y - 1);
      } else {
        rect(x - 13, y - 2, 26, 26, INK); rect(x - 12, y - 1, 24, 24, '#E8E4DC'); rect(x - 12, y + 10, 24, 1, '#B8BEC6'); rect(x + 7, y + 4, 2, 4, '#8D8C96');
        rect(x - 13, y - 4, 26, 3, '#3B3A42');
        if (cooking) for (let q = 0; q < 5; q++) rect(x - 9 + q * 4, y - 5 - (Math.floor(s.t * 10 + q) % 2), 2, 1, q % 2 ? '#7CC6F2' : '#E0862E');
        if (st.k === 'pot') {
          rect(x - 10, y - 15, 20, 11, INK); rect(x - 9, y - 14, 18, 9, '#55545C'); rect(x - 11, y - 15, 22, 2, INK); rect(x - 12, y - 12, 2, 2, INK); rect(x + 10, y - 12, 2, 2, INK);
          if (it) { rect(x - 8, y - 13, 16, 2, it.burnt ? '#3A2F33' : BOOK.parts[it.part].look); if (!cooking) kItem(it, x, y - 20); }
        } else {
          rect(x - 11, y - 9, 22, 6, INK); rect(x - 10, y - 8, 20, 4, '#3B3A42'); rect(x - 10, y - 8, 20, 1, '#55545C'); rect(x - 22, y - 8, 12, 3, INK); rect(x - 21, y - 7, 10, 1, '#6B4423');
          if (it) kItem(it, x, y - 12);
        }
      }
      // the bar on its front: cooking, done (green, with steam), about to burn (smoking, red), burnt
      const by = st.k === 'oven' ? y + 9 : y + 15;
      if (it) {
        rect(x - 10, by, 20, 5, INK);
        if (it.burnt) { rect(x - 9, by + 1, 18, 3, '#3A2F33'); }
        else if (cooking) rect(x - 9, by + 1, Math.max(1, Math.round(18 * f)), 3, '#FFD43A');
        else if (smoke) rect(x - 9, by + 1, 18, 3, Math.sin(s.t * 14) > 0 ? '#CC2233' : '#FF8A7A');
        else rect(x - 9, by + 1, 18, 3, Math.sin(s.t * 6) > -0.3 ? '#1FA463' : '#7CE07C');
      }
      // steam over what is done, smoke over what is burning
      if (it && (hasIt(it.ready) || it.burnt)) {
        const col = it.burnt ? '#3A2F33' : smoke ? '#7A6F6A' : '#FFF8E7', top = st.k === 'oven' ? y - 18 : y - 18;
        for (let q = 0; q < 3; q++) { const v = (s.t * (smoke || it.burnt ? 1.3 : 0.7) + q / 3) % 1; rect(x - 4 + q * 4 + Math.round(Math.sin(s.t * 3 + q) * 2), top - v * 16, smoke || it.burnt ? 3 : 2, smoke || it.burnt ? 3 : 2, col); }
      }
    }
    function drawIsland(list, y) {
      const xs = list.map((q) => q.st.x), x0 = Math.min(...xs) - 11, x1 = Math.max(...xs) + 11;
      rect(x0, y - 5, x1 - x0, 32, INK); rect(x0 + 1, y - 4, x1 - x0 - 2, 7, '#D9B98A'); rect(x0 + 1, y - 4, x1 - x0 - 2, 1, '#EAD2A8'); rect(x0 + 1, y + 3, x1 - x0 - 2, 1, INK);
      rect(x0 + 1, y + 4, x1 - x0 - 2, 22, '#8A5A34');
      list.forEach(({ st, i }) => {
        const x = Math.round(st.x), it = live.st[i];
        rect(x - 9, y + 6, 18, 18, '#7A4E2C'); rect(x - 9, y + 6, 18, 1, '#A87048'); rect(x + 5, y + 13, 2, 3, '#FFD43A');   // its cupboard door
        if (st.k === 'board') { rect(x - 9, y - 4, 18, 5, INK); rect(x - 8, y - 3, 16, 3, '#C98A4A'); rect(x + 4, y - 9, 1, 6, '#B8BEC6'); rect(x + 4, y - 11, 1, 2, '#6B4423'); }
        else if (st.k === 'bowl') { rect(x - 8, y - 6, 16, 7, INK); rect(x - 7, y - 5, 14, 5, '#3E7BD6'); rect(x - 7, y - 5, 14, 1, '#7CC6F2'); }
        else if (st.k === 'pound') { rect(x - 6, y - 7, 12, 8, INK); rect(x - 5, y - 6, 10, 6, '#A8A4A0'); rect(x - 5, y - 6, 10, 1, '#D0CCC6'); rect(x + 2, y - 12, 3, 6, '#6B4423'); }
        else if (st.k === 'roll') { rect(x - 10, y - 2, 20, 3, '#E6C9A0'); rect(x - 9, y - 6, 18, 3, INK); rect(x - 8, y - 5, 16, 1, '#D9A86A'); }
        else if (st.k === 'crumb') { for (let q = 0; q < 3; q++) { rect(x - 10 + q * 7, y - 4, 6, 5, INK); rect(x - 9 + q * 7, y - 3, 4, 2, ['#FFF8E7', '#FFE58A', '#D9A441'][q]); } }
        else if (st.k === 'counter') { rect(x - 8, y - 3, 16, 5, '#FFF8E7'); for (let q = 0; q < 4; q++) rect(x - 8 + q * 4, y - 3, 2, 2, '#CC2233'); rect(x - 6, y - 1, 2, 2, '#CC2233'); rect(x - 2, y - 1, 2, 2, '#CC2233'); rect(x + 2, y - 1, 2, 2, '#CC2233'); rect(x + 6, y - 1, 2, 2, '#CC2233'); }   // a checked cloth: put it here
        if (it) kItem(it, x, y - 8);
        // how far the work has got: a bar on the door, quicker with arrows
        if (it && K8.HAND.includes(st.k) && !it.burnt && K8.next(BOOK, it) === st.k) {
          const f = progress(i), r = rate(i);
          rect(x - 9, y + 8, 18, 5, INK); rect(x - 8, y + 9, Math.max(1, Math.round(16 * f)), 3, r ? (r > 1 && Math.sin(s.t * 20) > 0 ? '#7CE07C' : '#1FA463') : Math.sin(s.t * 6) > 0 ? '#FFD43A' : '#B8862A');
          for (let q = 0; q < (r >= 2.5 ? 3 : r >= 2 ? 2 : r > 1 ? 1 : 0); q++) { const cx = x - 6 + q * 4 + (Math.floor(s.t * 10) % 2); for (let j = 0; j < 5; j++) rect(cx + (j < 3 ? j : 4 - j), y + 15 + j, 1, 1, '#E0862E'); }
        }
      });
    }
    // The two of them: running, working (strokes at the island, 3 a second, 8 with Pracuj), carrying what they hold
    // up in both hands (in front of them while running), a shrug or a point, hops; at the end cheering or dizzy.
    function kid(w, b, lag) {
      const h = live.hand[w], at = workingAt(w), a = b.act;
      let pose = 'stand', fr = K.loop(s.t + 9 + lag, 1.5), y = b.y, flip = b.face < 0, squash = s.t - b.stop < 0.06, k = -1;
      if (s.over) { if (s.lost) { pose = 'dizzy'; fr = s.t; } else { pose = 'cheer'; fr = 0; y -= Math.round(Math.abs(Math.sin((s.t + lag) * Math.PI * 2.2)) * 4); } }
      else if (b.to) { pose = 'run'; fr = s.t * 0.7; }
      else if (a && a.a === 'shrug') { pose = 'shrug'; fr = 0; flip = a.d < 0; }
      else if (a && a.a === 'point') { pose = 'point'; fr = K.frame(1); flip = a.d < 0; }
      else if (at !== null && !b.to) {
        const fast = quick(w), [up, down] = fast ? [0.07, 0.055] : [0.2, 0.13], p = ((s.t + lag) % (up + down) + up + down) % (up + down);
        k = p < up ? 0 : 1; pose = 'tap'; fr = K.frame(k); y += k; flip = ST[at].x < b.x;
        if (k === 1 && p - up < 0.05) squash = true;
      } else if (h) { pose = K.pose(w, 'lift', 'stand'); fr = 0; }
      if (b.hop && !s.over) { const v = s.t - b.hop.at; if (v < b.hop.dur) y -= Math.round(Math.sin((v / b.hop.dur) * Math.PI) * b.hop.h); }
      const x = Math.round(b.x); y = Math.round(y);
      ctx.save(); ctx.translate(x, y); if (squash) ctx.scale(1.04, 0.96); K.hero(w, 0, 0, pose, fr, flip); ctx.restore();
      if (h && !s.over) {
        const p = pose === 'run' ? K.hand(w, 'run', Math.floor(fr * 9), flip) : K.hand(w, pose === 'lift' ? 'lift' : 'stand', 0, flip);
        kItem(h, x + p.x, y + p.y - (pose === 'lift' ? 5 : 2));
      }
    }
  }

  // Pexeso: pairs of cards face down on the table. With two playing, one turns the first card over and the other
  // turns the second, looking for its pair; then they swap. Whoever waits may tap a card to point at it on the
  // partner's phone ("Tady!"), so they talk and help. A pair stays up and is named; otherwise both turn back over.
  // A tapped card turns at once on the phone that tapped it, and the pair is judged there at once; the room's answer
  // (and the other phone) follows. Too many wrong guesses and the game is lost, but the pairs found stay for another go.
  // A golden key, drawn pixel by pixel as finely as the characters: a round bow with a hole, the shaft, two teeth.
  const KEY = (() => {
    const w = 72, h = 30, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), E = [184, 134, 42], B = [255, 212, 58], L = [255, 241, 168];
    const put = (i, j, col) => img.data.set([...col, 255], (j * w + i) * 4);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const d = Math.hypot(i - 14.5, j - 14.5);
      const bow = d < 14.5 && d > 5.5, shaft = i >= 26 && i < 70 && j >= 11 && j < 19, cap = i >= 66 && i < 71 && j >= 9 && j < 21;
      const tooth = (i >= 50 && i < 56 && j >= 19 && j < 27) || (i >= 59 && i < 65 && j >= 19 && j < 25);
      if (!(bow || shaft || cap || tooth)) continue;
      const edge = (bow && (d > 12.5 || d < 7.5)) || (!bow && (j === 11 && !cap || j === 18 && !tooth || i === 70 || j === 9 || j === 20 || (tooth && (j >= 23 || i === 50 || i === 55 || i === 59 || i === 64))));
      const lit = bow ? d > 8.5 && d < 11.5 && i + j < 22 : (j === 12 || j === 13) && i > 28 && i < 66;
      put(i, j, edge ? E : lit ? L : B);
    }
    g.putImageData(img, 0, 0);
    return c;
  })();

  // A hand pointing down, for a partner's "Tady!": X outline, S skin, C a cuff in the colour of whoever points.
  const POINTER = ['....XXXXXXXX..', '....XCCCCCCX..', '...XSSSSSSSX..', '...XSSSSSSSSX.', '..XSSSSSSSSSX.', '..XSSSSSSSSSSX', '.XSSSSSSSSSSSX',
    'XSSSXSSSSSSSSX', 'XSSXXSSSSSSSSX', '.XX.XSSXSSXSSX', '....XSSXSSXXX.', '....XSSXXX....', '....XSSX......', '....XSSX......', '....XSSX......', '.....XX.......'];
  function Memory(sc, place, sn) {
    const cfg = sc.memory, who = me(), COLS = 4, CW = 40, CH = 44, GAP = 6, X0 = Math.round((W - (COLS * CW + (COLS - 1) * GAP)) / 2), Y0 = 30;   // the bench under the cards is where the two of them stand
    const FLIP = 0.26, REACH = 0.08;                                                   // seconds a card takes to turn over; and the hand to get to it first
    const s = { t: 0, over: false, lost: false, keyAt: null, endIn: 0, pend: [], bits: [], later: [], seen: new Set(), hint: null, hintAt: -9, xs: sn.misses, xsAt: -9, note: '', noteTill: 0, could: false, mateCould: false, pokeAt: -9, wave: -9, tipWas: null, hudWas: null, deal: clock(sn) < -0.6 };
    let live = sn;
    const card = sn.deck.map((f, i) => ({ up: sn.done.includes(i) || sn.open.includes(i), at: -9, pop: -9, bad: -9, wob: -9 }));
    for (const i of sn.done) s.seen.add('p' + sn.deck[i]);                            // pairs found before (a go after a lost one): no fuss over them again
    for (let k = 1; k <= sn.misses; k++) s.seen.add('m' + k);
    const view = stage('<span class="count"></span><span class="chyby"></span>', '');
    const two = () => !!live.turn;
    view.tip.classList.add('mem'); view.tip.classList.toggle('alone', !two());       // clear of the heroes under the cards
    const finish = (won) => view.end(won, won ? 'Všechny dvojice!' : 'Moc chyb!', won ? (cfg.won || 'Výborná paměť!') : live.done.length ? `Nalezené dvojice ${two() ? 'vám' : 'ti'} zůstanou.` : `${two() ? 'Zkuste' : 'Zkus'} to ještě jednou.`);
    const spot = (i) => ({ x: X0 + (i % COLS) * (CW + GAP), y: Y0 + Math.floor(i / COLS) * (CH + GAP) });
    const cardAt = (x, y) => live.deck.findIndex((f, i) => { const p = spot(i); return x >= p.x && x < p.x + CW && y >= p.y && y < p.y + CH; });
    // With two, each turns one card and the turn passes on. This phone knows it the moment its first card is tapped, before the room says so.
    const passed = () => two() && live.turn === who && !live.open.length && s.pend.length > 0;
    const turn = () => (passed() ? mate() : live.turn);
    const mine = () => !live.turn || turn() === who;
    const started = () => clock(live) >= 0;
    // The cards up on this phone: those the room has up, and those just tapped here that it has not answered yet.
    const opened = () => [...live.open, ...s.pend.map((p) => p.i).filter((i) => !live.open.includes(i) && !live.done.includes(i))];
    const isUp = (i) => live.done.includes(i) || opened().includes(i);
    const canAct = () => !s.over && started() && mine() && opened().length < 2;
    const say = (html, secs) => { s.note = html; s.noteTill = s.t + (secs || 2.2); };
    if (sn.done.length) say('Dvojice zůstaly!', 3);

    // A pair: both cards pop up with a sparkle, and the thing on them is named. A wrong pair: both shake.
    function burst(i) {
      const p = spot(i);
      for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + Math.random() * 0.4, v = 60 + Math.random() * 50; s.bits.push({ x: p.x + CW / 2, y: p.y + CH / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50, t: s.t, life: 0.5 + Math.random() * 0.3, c: k % 3 ? '#FFD43A' : '#FFF8E7' }); }
    }
    // Judged the moment the second card is tapped, on the phone that turned it; the other phone when the room says so.
    // `seen` keeps either from making the fuss twice. It shows once the card has finished turning, so it is seen first,
    // and once the room has taken the flip: one it refused must not cheer or shake, nor use up the fuss of the real one.
    function judge(a, b, misses, by) {
      const pair = live.deck[a] === live.deck[b], k = pair ? 'p' + live.deck[a] : 'm' + misses;
      if (s.seen.has(k)) return; s.seen.add(k);
      if (pair) s.finder = by;
      const name = cfg.faces[live.deck[a]][2];
      const ok = () => (pair ? live.done.includes(a) && live.done.includes(b) : live.open.includes(a) && live.open.includes(b));
      const show = pair
        ? () => { card[a].pop = card[b].pop = s.t; card[a].hold = card[b].hold = false; hud(); burst(a); burst(b); beep(660, 880, 1100); if (name) cheer(name + '!'); does(by, 'cheer'); if (two()) does(other(by), 'cheer', -1, 0.1); }
        : () => { card[a].bad = card[b].bad = s.t; s.xs = Math.max(s.xs, misses); hud(); beep(200, 160); if (live.maxMiss - misses === 1) say('Pozor, poslední šance!'); does(by, 'shrug'); if (two() && live.maxMiss - misses <= 1) kids[other(by)].wince = s.t; if (misses >= live.maxMiss) dizzyAt = s.t + SPAN.shrug; };
      const drop = () => { s.seen.delete(k); card[a].hold = card[b].hold = false; };
      const then = (at) => s.later.push({ at, fn: () => (ok() ? show() : s.pend.some((p) => p.i === a || p.i === b) ? then(s.t) : drop()) });   // no answer yet: look again next frame
      if (pair) card[a].hold = card[b].hold = true;                                  // not green until it is seen to be a pair
      then(s.t + REACH + FLIP);
    }
    // A partner's "Tady!": a hand taps on the card, with the word over it, on both phones; the line below says who.
    function hintOn(i, from, note) {
      hintOff();
      const p = spot(i);
      s.hint = { i, at: s.t, from, note, glide: still(from), el: add(`<p class="tady" style="${pinAt([p.x + CW / 2, p.y + 3])}">Tady!</p>`) };   // over the card's top edge: the top row's clear of the bar
      say(note, 3.5);
    }
    function hintOff() { if (s.hint) { s.hint.el.remove(); if (s.note === s.hint.note) s.noteTill = 0; } s.hint = null; }
    // Pairs found as a number; the wrong pairs as boxes filling up with red crosses, the empty ones what is left.
    // Both count what the cards have shown: a pair once it has popped, a cross once the wrong pair shakes.
    function hud() {
      const got = live.done.filter((i) => !card[i].hold).length, m = Math.min(live.misses, s.xs), key = `${got}/${m}/${live.maxMiss}`; if (key === s.hudWas) return;
      const fresh = s.hudWas !== null && m > +s.hudWas.split('/')[1]; s.hudWas = key;
      view.hud.querySelector('.count').innerHTML = `<i class="dvojice"></i>${got / 2}/${live.deck.length / 2}`;
      const el = view.hud.querySelector('.chyby');
      el.classList.toggle('warn', live.maxMiss - m <= 2);
      el.innerHTML = '<span>Chyby</span>' + Array.from({ length: live.maxMiss }, (_, k) => `<i class="${k < m ? 'x' : ''}${fresh && k === m - 1 ? ' new' : ''}"></i>`).join('');
    }
    // What to do now, in a few words: whose turn it is (with their face), and what the cards on the table ask for.
    function tip() {
      let html = '';
      if (s.over) html = '';
      else if (s.t < s.noteTill) html = s.note;
      else {
        const open = opened(), whose = turn(), name = two() ? esc(heroName(whose)) : '';
        if (open.length === 2) html = live.deck[open[0]] !== live.deck[open[1]] ? 'Zapamatuj si je!' : s.tipWas;
        else if (!two()) html = open.length ? 'Najdi k ní dvojici!' : 'Otoč kartičku.';
        else if (mine()) html = face(who, 3, 1) + (open.length ? 'Najdi k ní dvojici!' : 'Tvůj tah! Otoč kartičku.');
        else html = face(whose, 3, 1) + (open.length ? `${name} hledá. Ukaž ${whose === 'kel' ? 'jí' : 'mu'}, kde je!` : `Otáčí ${name}, pak ty.`);
      }
      if (html !== s.tipWas) { s.tipWas = html; view.tip.innerHTML = html; }
    }
    hud(); tip();

    // The two of them at the bench under the cards, Kendrick on the left and Kellyn on the right, facing in (alone: this
    // phone's hero in the middle, turning to the card in play). Every tap is acted out at once: a reach, the pointing
    // hand (its cuff in their shirt colour, a dotted line back to them) shooting to the card and flicking it over; a hop
    // for joy at a pair, the partner joining in; a shrug at a wrong one; a reach pulled back when a tap cannot act; a
    // point held on the card for a "Tady!". The partner's taps play the same on this phone, from the room's cards.
    const FOOT = 284, SPAN = { reach: 0.3, nope: 0.15, cheer: 0.6, shrug: 0.4 }, ONE = 1 / 55;   // ONE: a game pixel of their height
    const kids = { ken: { act: null, face: 0, hop: -9, bob: -9, wince: -9, look: null }, kel: { act: null, face: 0, hop: -9, bob: -9, wince: -9, look: null } };
    let dizzyAt = 1e9;                                                                 // lost: from the last wrong pair's shrug
    const other = (w) => (w === 'ken' ? 'kel' : 'ken'), hx = (w) => (two() ? (w === 'ken' ? 30 : 162) : 96), inward = (w) => (two() && w === 'kel' ? -1 : 1);
    const mid = (i) => { const p = spot(i); return { x: p.x + CW / 2, y: p.y + CH / 2 }; };
    const toward = (w, x) => (x < hx(w) - 4 ? -1 : x > hx(w) + 4 ? 1 : inward(w));
    const aim = (w, i) => { const x = mid(i).x; return x < hx(w) ? -1 : x > hx(w) ? 1 : inward(w); };   // pointing: to the card's side, even right above them
    // Kellyn's point k0 is drawn with her feet 7 px back on the sheet: put them where she stands, so she leans in.
    const plant = (w, o) => (w === 'kel' && o.pose === 'point' && !o.k ? 7 * o.face : 0);
    const point = (w) => K.pose(w, 'point', w === 'kel' ? 'shoot' : 'cheer'), flick = (w) => K.pose(w, 'tap', w === 'kel' ? 'shoot' : 'cheer');
    const hop = (u, up) => -Math.round(up * (u < 0.15 ? Math.sin((u / 0.15) * Math.PI / 2) : u < 0.3 ? Math.cos(((u - 0.15) / 0.15) * Math.PI / 2) : 0));   // up eased out, down eased in
    // A new reach (or "Tady!") while the hand is still out goes on from where the hand is, not back from the hero.
    const still = (w) => { const p = kids[w].ptr; return p && s.t - p.at < 0.06 ? p : null; };
    function does(w, k, i, delay) { kids[w].act = { k, i, at: s.t + (delay || 0), glide: k === 'reach' ? still(w) : null }; if (i >= 0) kids[w].face = toward(w, mid(i).x); }
    // A tap that cannot act: a reach pulled straight back (not cutting short a real reach, a cheer or a shrug). On the
    // partner's turn a look at them, and they bob: my turn!
    function nope(i, theirs, w = who) {
      const a = kids[w].act; if (!a || a.k === 'nope' || s.t - a.at >= SPAN[a.k]) does(w, 'nope', i);
      if (theirs && two()) { kids[w].look = { x: hx(other(w)), till: s.t + 0.4 }; kids[other(w)].bob = s.t; }
      if (w === who && two() && s.t - s.pokeAt > 0.25) { s.pokeAt = s.t; Net.send({ type: 'fx', k: 'nope', i, theirs: !!theirs }); }
    }
    // How a hero stands this frame: the pose and its frame (k for the hand), lifted by dy, stretched by sx and sy from the
    // feet, leaning (the head `lean` px over), which way they face, and the pointing hand if it is out.
    function acting(w) {
      const h = kids[w], t = s.t, a = h.act, u = a ? t - a.at : -1, open = opened(), lag = w === 'kel' ? 0.3 : 0;
      const o = { pose: 'stand', f: K.loop(t + lag, 1.5), k: 0, dy: 0, sx: 1, sy: 1, lean: 0, face: two() ? inward(w) : h.face || 1, hand: null };
      if (open.length) o.face = toward(w, mid(open[open.length - 1]).x);                 // watching the card in play
      if (s.hint && s.hint.from !== w) o.face = toward(w, mid(s.hint.i).x);               // the partner points at a card: look at it
      if (h.look && t < h.look.till) o.face = toward(w, h.look.x);
      const cheer = (v) => { o.pose = 'cheer'; o.f = 0; o.dy = hop(v, 4); if (v >= 0.3 && v < 0.36) { o.sx = 1.08; o.sy = 0.92; } };   // and the landing squash
      if (t >= dizzyAt && (!s.over || t - s.overAt < 1)) { o.pose = 'dizzy'; o.f = 0; o.lean = Math.round(Math.sin((t - dizzyAt) * 14)); return o; }   // lost: dizzy, swaying, then just standing
      if (s.over && !s.lost && t >= s.hopsAt) { const v = t - s.hopsAt - lag / 3; cheer(((v % 0.7) + 0.7) % 0.7); return o; }   // won: hopping for joy, one after the other
      if (s.over && w === (s.finder || who) && t >= s.liftAt && t < s.liftAt + 0.6) { o.pose = K.pose(w, 'lift', 'cheer'); o.f = K.frame(1); o.k = 1; return o; }   // the key held up
      if (s.hint && s.hint.from === w) {                                                 // "Tady!": pointing at the card for as long as it lasts
        o.pose = point(w); o.f = K.frame(0); o.face = aim(w, s.hint.i); o.hand = { i: s.hint.i, u: t - s.hint.at, held: true, glide: s.hint.glide }; return o;
      }
      if (a && u >= 0 && u < SPAN[a.k]) {
        if (a.k === 'reach') {                                                           // the reach, the flick as the card turns, and settling back
          o.face = aim(w, a.i); o.hand = { i: a.i, u, held: false, glide: a.glide };
          if (u < 0.08) { o.pose = point(w); o.f = K.frame(0); o.sx = 0.96; o.sy = 1.04; }
          else if (u < 0.16) { o.pose = flick(w); o.f = K.frame(1); o.k = 1; }
          else o.sy = 1 - ONE * Math.round(Math.sin(((u - 0.16) / 0.14) * Math.PI));
        } else if (a.k === 'nope') { o.face = aim(w, a.i); if (u < 0.09) { o.pose = point(w); o.f = K.frame(0); } else o.lean = -o.face; }   // a reach, pulled back
        else if (a.k === 'cheer') cheer(u);
        else { o.pose = K.pose(w, 'shrug', 'stand'); o.f = 0; o.lean = Math.round(Math.sin((u / 0.4) * 6 * Math.PI)); }   // a shrug, shaking the head
        return o;
      }
      if (started() && !s.over && (two() ? turn() === w : canAct())) o.lean = o.face;   // their turn: leaning in to the cards
      if (Math.floor((t + lag) * 1.5) % 2) o.sy += ONE;                                  // the breath
      const v = t - h.hop, b = t - h.bob, d = t - h.wince;
      if (v >= 0 && v < 0.25) o.dy = -Math.round(Math.sin((v / 0.25) * Math.PI) * 2);  // a turn begins: a hop with the ripple
      else if (b >= 0 && b < 0.2) o.dy = -Math.round(Math.sin((b / 0.2) * Math.PI) * 2);
      if (d >= 0 && d < 0.3) { o.sx = 1.02; o.sy = 1 - ONE; }                          // the last chance gone wrong: a wince
      return o;
    }
    // Where a hero's working hand is on the screen, as drawn this frame.
    const handAt = (w, o) => { const p = K.hand(w, o.pose, o.k, o.face < 0); return { x: hx(w) + plant(w, o) + p.x * o.sx - o.lean * ONE * p.y * o.sy, y: FOOT + o.dy + p.y * o.sy }; };
    function drawKid(w, o) {
      ctx.save(); ctx.translate(hx(w) + plant(w, o), FOOT + o.dy); if (o.lean) ctx.transform(1, 0, -o.lean * ONE, 1, 0, 0); ctx.scale(o.sx, o.sy);
      K.hero(w, 0, 0, o.pose, o.f, o.face < 0); ctx.restore();
      return o;
    }
    // The pointing hand, drawn once for each cuff colour (and once as its shadow), so it can grow as it shoots out.
    const pics = {};
    function handPic(c) {
      if (pics[c]) return pics[c];
      const p = pics[c] = document.createElement('canvas'), g = p.getContext('2d'); p.width = 14; p.height = 16;
      POINTER.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') { g.fillStyle = c === 'shade' ? 'rgba(43,31,26,.45)' : row[i] === 'X' ? INK : row[i] === 'C' ? c : '#F6D2B0'; g.fillRect(i, j, 1, 1); } });
      return p;
    }
    // Out from the hero's hand to the card in 80 ms (growing as it goes), with a dotted line in their colour back to them;
    // there it flicks the card over and comes back, or for a "Tady!" stays, tapping on it. Its shadow stays on the card.
    // While it would cover the hero it is still in their fist: not drawn. The line is drawn behind them, an arm reaching
    // out, and each dot has a pixel under it that shows on the street and the cards both (light under Kendrick's dark
    // shirt colour, dark under Kellyn's light one).
    function reachOut(w, o) {
      const h = o.hand, to = mid(h.i), hand = handAt(w, o);
      let e = 1, dip = 0, from = hand, k0 = 0.4;
      if (h.u < 0.08) { e = 1 - (1 - h.u / 0.08) ** 2; if (h.glide) { from = h.glide; k0 = h.glide.k; } }
      else if (h.held) dip = -Math.round(Math.abs(Math.sin((h.u - 0.08) * 5)) * 4);
      else if (h.u < 0.16) dip = Math.round(Math.sin(((h.u - 0.08) / 0.08) * Math.PI) * 2);
      else if (h.u < 0.24) e = 1 - ((h.u - 0.16) / 0.08) ** 2;
      else return null;
      const k = k0 + (1 - k0) * e, x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e + dip, bx = hx(w) + plant(w, o);
      if (from === hand && x + 9 * k > bx - 13 && x - 5 * k < bx + 13 && y + k > FOOT + o.dy - 56) return null;
      return { w, x, y, k, e, to, hand, cuff: WORLD.heroes[w].shirt };
    }
    function reachLine(p) {
      const cx = p.x + 2 * p.k, cy = p.y - 14 * p.k, n = Math.max(Math.abs(cx - p.hand.x), Math.abs(cy - p.hand.y)), [r, g, b] = [1, 3, 5].map((j) => parseInt(p.cuff.slice(j, j + 2), 16));
      const under = r * 0.3 + g * 0.59 + b * 0.11 > 128 ? 'rgba(43,31,26,.55)' : 'rgba(255,248,231,.8)';
      for (let j = 0; j < n; j += 2) { const px = p.hand.x + ((cx - p.hand.x) * j) / n, py = p.hand.y + ((cy - p.hand.y) * j) / n; rect(px, py + 1, 1, 1, under); rect(px, py, 1, 1, p.cuff); }
    }
    function reachHand(p) {
      const half = (v) => Math.round(v * 2) / 2;
      kids[p.w].ptr = { x: p.x, y: p.y, k: p.k, at: s.t };
      if (p.e >= 1) ctx.drawImage(handPic('shade'), p.to.x - 4, p.to.y - 13);
      ctx.drawImage(handPic(p.cuff), half(p.x - 5 * p.k), half(p.y - 15 * p.k), half(14 * p.k), half(16 * p.k));
    }

    const outline = (x, y, w, h, c, k) => { rect(x, y, w, k, c); rect(x, y + h - k, w, k, c); rect(x, y, k, h, c); rect(x + w - k, y, k, h, c); };
    function drawCard(i, f) {
      const c = card[i], p = spot(i), open = opened();
      let cx = p.x + CW / 2, cy = p.y + CH / 2, k = 1, lift = 0;
      if (s.deal) {                                                                  // dealt out from the bench as the game starts
        const d = (s.t - 0.15 - i * 0.05) / 0.4; if (d <= 0) return;
        if (d < 1) { const e = 1 + 1.8 * (d - 1) ** 3 + 0.8 * (d - 1) ** 2; cx = W / 2 + (cx - W / 2) * e; cy = H + 30 + (cy - H - 30) * e; }   // a little past its place, and back
      }
      // turning over: it narrows to an edge and widens again with the other side up, lifted a little on the way
      const v = clamp((s.t - c.at) / FLIP, 0, 1), up = v < 0.5 ? !c.up : c.up, kx = Math.max(0.08, Math.abs(Math.cos(v * Math.PI)));
      lift += Math.sin(v * Math.PI) * 4;
      const q = (s.t - c.pop) / 0.45; if (q >= 0 && q < 1) { k = 1 + 0.18 * Math.sin(q * Math.PI) * (1 - q * 0.6); lift += Math.sin(q * Math.PI) * 3; }   // a pair: up it jumps
      const b = (s.t - c.bad) / 0.55; if (b >= 0 && b < 1) cx += Math.sin(b * 40) * 3 * (1 - b);              // wrong: a shake that dies away
      const w = (s.t - c.wob) / 0.3; if (w >= 0 && w < 1) cx += Math.sin(w * 32) * 2 * (1 - w);              // not now: a little wobble
      const r = (s.t - s.wave - i * 0.035) / 0.25; if (r > 0 && r < 1 && !c.up) lift += Math.sin(r * Math.PI) * 3;   // your turn: a ripple across the cards
      cx = Math.round(cx); cy = Math.round(cy);
      const hw = Math.round(CW * kx * k / 2), hh = Math.round(CH * k / 2), y = cy - Math.round(lift);
      rect(cx - hw, cy - hh + 2, hw * 2, hh * 2, 'rgba(43,31,26,.5)');                // its shadow stays on the table
      const done = live.done.includes(i) && !c.hold, bad = open.length === 2 && open.includes(i) && live.deck[open[0]] !== live.deck[open[1]], pulse = Math.sin(s.t * 7) > 0;
      if (v >= 1 && !done) {                                                         // what to look at: the card whose pair is wanted, the cards to tap
        if (open.length === 1 && open[0] === i && canAct()) outline(cx - hw - 2, y - hh - 2, hw * 2 + 4, hh * 2 + 4, pulse ? '#FFD43A' : '#FFF1A8', 2);
        else if (!c.up && canAct()) outline(cx - hw - 1, y - hh - 1, hw * 2 + 2, hh * 2 + 2, `rgba(255,212,58,${(0.3 + 0.25 * Math.sin(s.t * 4)).toFixed(2)})`, 1);
        if (s.hint && s.hint.i === i) outline(cx - hw - 2, y - hh - 2, hw * 2 + 4, hh * 2 + 4, pulse ? '#FFD43A' : '#FFF8E7', 2);
      }
      ctx.save(); ctx.translate(cx, y); ctx.scale(kx * k, k);
      if (!up) {                                                                     // the back: a pattern of diamonds
        rect(-20, -22, CW, CH, '#7A4A22'); rect(-19, -21, CW - 2, CH - 2, '#CC2233'); rect(-17, -19, CW - 6, CH - 6, '#E8505E');
        for (let j = 0; j < 4; j++) for (let n = 0; n < 3; n++) rect(-13 + n * 10, -17 + j * 9 + (n % 2) * 4, 4, 4, '#FFD9A8');
      } else {                                                                       // the face: green round a pair found, red round a wrong one
        const edge = bad ? '#CC2233' : done ? '#1FA463' : '#B98850', thick = bad || done ? 2 : 1;
        rect(-20, -22, CW, CH, edge); rect(-20 + thick, -22 + thick, CW - 2 * thick, CH - 2 * thick, '#FFF8E7');
        const [sheet, pose] = cfg.faces[f], sp = K.sprites[sheet];
        if (sp) K.figure(sheet, 0, 17, pose, 0, false, Math.min(34 / sp.w, 35 / sp.h));
        if (done) { rect(12, -20, 7, 6, '#1FA463'); for (const [a, d] of [[1, 2], [2, 3], [3, 2], [4, 1], [5, 0]]) rect(13 + a - 1, -19 + d, 1, 2, '#FFF8E7'); }   // a tick in the corner
      }
      ctx.restore();
    }
    // The cards are cleared away and a golden key rises from under the last pair, turning, with a sparkle, and flies to the door.
    function drawKey(u) {
      const DOOR = [100, 114], v = clamp((u - 0.9) / 0.5, 0, 1), from = s.keyFrom || { x: W / 2, y: 150 };   // where the salon's door is on the picture
      if (v >= 1) {                                                                        // unlocked: the door glows
        const w = clamp((u - 1.4) / 0.6, 0, 1);
        for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = 6 + w * 30; rect(Math.round(DOOR[0] + Math.cos(a) * r), Math.round(DOOR[1] + Math.sin(a) * r), 3, 3, i % 2 ? '#FFF1A8' : '#FFD43A'); }
        return;
      }
      const e = Math.min(1, u / 0.8), out = 1 - (1 - e) ** 3, y0 = Math.round(from.y + (64 - from.y) * out + (e >= 1 ? Math.sin(u * 3) * 2 : 0)), x0 = from.x + (W / 2 - from.x) * out, turn = Math.cos(u * 5);
      const y = Math.round(y0 + (DOOR[1] - y0) * v), cx = Math.round(x0 + (DOOR[0] - x0) * v), size = (0.5 + 0.5 * out) * (1 - 0.6 * v);
      for (let i = 0; i < 8; i++) {                                                     // sparkles round it
        const a = i / 8 * Math.PI * 2 + u * 1.5, r = 22 + Math.sin(u * 4 + i) * 4;
        if (Math.sin(u * 9 + i * 2) > -0.2) rect(Math.round(cx + Math.cos(a) * r * size), Math.round(y + Math.sin(a) * r * 0.8 * size), 2, 2, i % 2 ? '#FFF1A8' : '#FFD43A');
      }
      ctx.save(); ctx.translate(cx, y); ctx.scale(Math.max(0.12, Math.abs(turn)) * size, size);
      ctx.drawImage(KEY, -KEY.width / 4, -KEY.height / 4, KEY.width / 2, KEY.height / 2);    // each of its pixels half a game pixel, as fine as the people
      ctx.restore();
    }

    return {
      s, kind: 'memory', acting, peek: () => ({ deck: live.deck, open: opened(), done: live.done, mine: canAct(), turn: live.turn, hint: s.hint && s.hint.i, spot }),
      sync(n) {
        const asked = new Set(s.pend.map((p) => p.i)), by = (a, b) => (!two() || asked.has(a) || asked.has(b) ? who : mate());
        s.pend = s.pend.filter((p) => !n.open.includes(p.i) && !n.done.includes(p.i));    // answered
        const was = live; live = n;
        if (two()) for (const i of [...n.open, ...n.done]) if (!was.open.includes(i) && !was.done.includes(i) && !asked.has(i)) { does(mate(), 'reach', i); s.mateCould = false; }   // the partner turned it: their reach
        for (const i of n.done) if (!was.done.includes(i)) { const j = n.done.find((q) => q !== i && n.deck[q] === n.deck[i]); judge(i, j, n.misses, by(i, j)); }   // turned on the other phone
        if (n.misses > was.misses) { s.xsAt = s.t; if (n.open.length === 2) judge(n.open[0], n.open[1], n.misses, by(n.open[0], n.open[1])); }
        hud();
      },
      over(won) {
        s.over = true; s.lost = !won; s.overAt = s.t; s.hopsAt = s.t + 0.7; hintOff(); tip(); if (!won) dizzyAt = Math.min(dizzyAt, s.t);
        if (won && cfg.key) {                                                         // the last pair has its moment; then the key comes out, flies to the door and unlocks it; then the card
          const p = spot(live.done[live.done.length - 1]); s.keyFrom = { x: p.x + CW / 2, y: p.y + CH / 2 };
          s.keyAt = s.liftAt = s.t + 0.8; s.hopsAt = s.keyAt + 1.4; s.endIn = 2.9;      // held up as it comes out; hops once the door clicks
        } else finish(won);
      },
      down(x, y) {
        const i = cardAt(x, y); if (s.over || i < 0) return;
        const c = card[i];
        if (!started()) { c.wob = s.t; beep(180); return nope(i); }                    // still being dealt
        if (!mine()) {                                                                 // the partner's turn: point at a card for them
          if (passed()) { c.wob = s.t; beep(180); nope(i, true); return say(face(mate(), 3, 1) + `Teď hledá ${esc(heroName(mate()))}.`, 1.5); }   // one card each: the second is the partner's
          if (isUp(i) || s.t - s.hintAt < 0.5) { c.wob = s.t; beep(180); return nope(i, true); }
          s.hintAt = s.t; beep(880, 1175); Net.send({ type: 'fx', k: 'hint', i });
          return hintOn(i, who, `${esc(heroName(mate()))} to uvidí.`);
        }
        const open = opened();
        if (isUp(i) || open.length >= 2) { c.wob = s.t; beep(180); return nope(i); }  // up already, or two are up: wait
        s.pend.push({ i, at: s.t });                                                   // it turns now, before the room hears of it
        beep(open.length ? 660 : 520); does(who, 'reach', i);
        Net.send({ type: 'ev', e: 'flip', i });
        if (open.length === 1) judge(open[0], i, live.misses + 1, who);
        hintOff();
      },
      fx(m) {
        if (m.k === 'nope' && WORLD.heroes[m.from] && m.from !== who && !s.over) { const i = m.i | 0; if (i >= 0 && i < live.deck.length) nope(i, !!m.theirs, m.from); return; }
        if (m.k !== 'hint' || s.over || !WORLD.heroes[m.from] || !mine()) return;      // given for a turn that is over already: no use now
        const i = m.i | 0; if (i < 0 || i >= live.deck.length || isUp(i)) return;
        hintOn(i, m.from, face(m.from, 3, 1) + `${esc(heroName(m.from))} radí: tady!`); beep(1320, 990);
      },
      update(dt) {
        s.t += dt;
        const reached = (i) => Math.max(s.t, ...Object.values(kids).map((h) => (h.act && h.act.k === 'reach' && h.act.i === i ? h.act.at + REACH : 0)));
        card.forEach((c, i) => { const u = isUp(i); if (u !== c.up) { c.up = u; c.at = u ? reached(i) : s.t; } });   // turning up once the hand is on it
        const late = s.pend.filter((p) => s.t - p.at > 2.5);                          // the room never took it: it turns back
        if (late.length) { s.pend = s.pend.filter((p) => !late.includes(p)); for (const p of late) card[p.i].wob = s.t; }
        const due = s.later.filter((l) => s.t >= l.at); if (due.length) { s.later = s.later.filter((l) => !due.includes(l)); due.forEach((l) => l.fn()); }
        for (const b of s.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 240 * dt; }
        s.bits = s.bits.filter((b) => s.t - b.t < b.life);
        if (s.hint && (s.t - s.hint.at > 3.5 || isUp(s.hint.i) || (s.hint.from === who) === mine())) hintOff();   // a hint lasts the turn it was given for
        if (live.misses > s.xs && s.t - s.xsAt > FLIP + 0.5) s.xs = live.misses;      // a cross whose shake was missed (a phone asleep) still shows
        hud();
        const can = canAct();                                                          // your turn now: the cards ripple, and with two, a chime
        if (can && !s.could) { s.wave = s.t; kids[who].hop = s.t; if (two() && clock(live) > 0.5) beep(660, 990); }
        s.could = can;
        const theirs = two() && !s.over && started() && turn() === mate() && opened().length < 2;   // and the partner's turn: they hop here too
        if (theirs && !s.mateCould) kids[mate()].hop = s.t;
        s.mateCould = theirs;
        tip();
        if (s.keyAt !== null && !s.rang && s.t >= s.keyAt) { s.rang = true; beep(660, 880, 1100, 1320); }
        if (s.keyAt !== null && !s.clicked && s.t - s.keyAt > 1.4) { s.clicked = true; beep(300, 600, 900); }
        if (s.endIn > 0 && (s.endIn -= dt) <= 0) finish(true);
      },
      draw() {
        K.background(sc.bg, 0, place.look);
        const u = s.keyAt === null ? -1 : s.t - s.keyAt, fade = clamp(u / 0.3, 0, 1);  // the key: the cards clear away
        rect(0, 22, W, H - 22, `rgba(43,31,26,${(0.55 * (1 - fade * 0.5)).toFixed(2)})`);
        if (fade < 1) {
          ctx.save(); ctx.globalAlpha = 1 - fade;
          live.deck.forEach((f, i) => drawCard(i, f));
          ctx.restore();
        }
        const cast = (two() ? ['ken', 'kel'] : [who]).map((w) => { const o = acting(w); return { w, o, p: o.hand && reachOut(w, o) }; });
        cast.forEach((c) => c.p && reachLine(c.p)); cast.forEach((c) => drawKid(c.w, c.o)); cast.forEach((c) => c.p && reachHand(c.p));
        for (const b of s.bits) {                                                      // sparkles: little squares, every third a cross
          const x = Math.round(b.x), y = Math.round(b.y);
          if (b.c === '#FFF8E7') { rect(x - 1, y, 3, 1, b.c); rect(x, y - 1, 1, 3, b.c); } else rect(x, y, 2, 2, b.c);
        }
        if (u >= 0) drawKey(u);
      },
    };
  }

  // The reef: the two of them are stranded on the rock, and a shark circles it. First throw lifebuoys to them: a needle
  // rises and falls by the hero, and a buoy thrown while it is in the green comes down in the ring on the rock. One buoy
  // at a time; after a miss a new one has to be fetched, and a press while there is none (or a finger hammering away)
  // only gets a "Počkej!". Now and then the shark dashes at the jetty: a buoy thrown just then is knocked away. Once
  // enough have reached them, they hold on to a raft and the heroes pull them across on a rope, a tap a tug, while the
  // shark bites the raft now and then and drags it back. With two, each loses only buoys of their own, and pulling in
  // turn (hej, rup!) pulls harder: the rope lights up.
  function Rescue(sc, place, sn) {
    const cfg = sc.rescue, who = me(), GY = sc.ground || GROUND, G = 520, VY = 300, HX = 34, HY = GY - 26, LAND = cfg.land;
    const X = sn.two ? { ken: 34, kel: 68 } : { ken: 34, kel: 34 }, FY = GY + 4;          // the heroes on the jetty: Kendrick behind, Kellyn ahead, on both phones
    // The drawn frames of a pose do not keep the feet in one place (the release steps back, the pull kicks them forward):
    // how far to shift each frame so the feet stay planted and the body moves instead.
    const PLANT = { ken: { throw: [0, 8], heave: [0, -17] }, kel: { throw: [0, 8], heave: [0, -13] } };
    const plant = (w, p, k) => ((PLANT[w] || {})[p] || [])[k] || 0;
    const plan = Room.course.rescue(sn.seed, sc, sn.two), WATER = 182, JET = { x: 48, y: 192 };   // where a buoy in the sea splashes; where the shark dashes at the jetty
    const FLY = (VY + Math.sqrt(VY * VY - 2 * G * (HY - LAND.y))) / G;                     // seconds a buoy flies before it comes down on the rock
    const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
    const s = { t: 0, over: false, lost: false, buoys: [], parts: [], u: 0, cool: 0, flying: false, mark: null, ring: null, noAt: -9, nos: 0, waitAt: -9, beepAt: -9,
      throwAt: -9, mateAt: -9, catchAt: -9, catcher: 0, pile: sn.hits, lunge: null, warned: false, tip: '', tipTill: 0, left: sn.left[who],
      taps: sn.tugs[who], sentTaps: sn.tugs[who], lastSend: 0, f: 0, tugAt: -9, mateTugAt: -9, beads: [], ropeAt: -9, said: -1, combo: 0,
      held: { ken: sn.left.ken > 0, kel: sn.left.kel > 0 }, heldAt: { ken: -9, kel: -9 }, react: {}, mateNoAt: -9, mateReady: -9, noFx: -9, owe: 0, ot: 0 };
    let live = sn, stage0 = sn.stage;
    const view = stage('<span class="lives buoys"></span><span class="count"></span><span class="meter"><i></i></span>', '');
    const keys = pad([{ id: 'act', label: sn.stage === 'pull' ? 'Táhni!' : 'Hoď', big: true, press: () => press() }], 'reef');
    const btn = K.ui.querySelector('.pad.reef [data-k="act"]');
    const wait = add(`<p class="reef-wait" style="${pinAt([17, 118])}">Počkej!</p>`);
    const pulling = () => live.stage === 'pull';
    const nowR = () => live.paused || Net.now();
    const pullT = () => (nowR() - live.pullAt) / 1000;                                  // stands still while paused
    const mine = () => live.left[who];
    const needle = () => (s.u < 1 ? s.u : 2 - s.u);                                     // up the meter and down again, steadily
    // a buoy in hand, and a finger that has been still for a moment: while it hammers away, the needle waits at the bottom
    const ready = () => !s.flying && s.cool <= 0 && mine() > 0 && s.t - s.noAt >= 0.4;
    const inGreen = (p) => p >= cfg.green[0] && p <= cfg.green[1];
    // the needle is slow for the first buoy and quicker with every one caught
    const speed = () => cfg.swing[0] + (cfg.swing[1] - cfg.swing[0]) * clamp(live.hits / Math.max(1, live.needHits - 1), 0, 1);
    const danger = () => !!s.lunge && s.t > s.lunge.at - 1.4 && s.t < s.lunge.at + 0.8;   // the shark is coming at the jetty: not now
    const throwNow = () => ready() && inGreen(needle()) && !danger();                   // the moment to throw
    // how far the raft has come: what the room counted, less what the shark has dragged back since, and the taps not yet counted
    // what a tap of mine counts, as the room counts it: more the longer the other has let go of the rope
    const weight = () => (live.two ? 1 + (live.needPull / cfg.pull - 1) * clamp((Net.now() - live.tugAt[mate()] - 400) / 800, 0, 1) : 1);
    const progress = () => Math.max(0, live.pull - Room.course.dragged(plan, live.pullAt, live.pullT, nowR())) + Math.max(0, s.taps - live.tugs[who]) * weight();
    const surge = (T) => plan.surges.find((q) => T > q.at - 1.2 && T < q.at + q.len + 0.8);
    const myTurn = () => live.two && live.lastTug === mate() && Net.now() - live.lastTugAt < 1000 && live.lastTugAt > s.lastSend;   // the rope is with me
    const bonus = () => myTurn() && live.turns >= 2 && Net.now() - live.lastTugAt >= 180 && Net.now() - live.comboAt >= 300;   // this tap will be one tug more
    // A line of advice for a while; then back to the one that stands (only the first throw has one).
    const say = (text, secs) => { s.tip = text; s.tipTill = secs ? s.t + secs : 0; };
    const advice = () => (pulling() ? '' : !live.hits && !s.pile ? 'Hoď, když je ručička v zeleném!' : live.two && mine() <= 0 ? `Došly ti kruhy. Hází ${heroName(mate())}.` : live.two && live.left[mate()] <= 0 ? `${heroName(mate())} nemá kruhy. Trefuj!` : '');
    const paint = () => {
      const lv = view.hud.children[0];
      if (lv.dataset.n !== String(mine())) {                                          // the buoy lost sinks away; one handed back pops in
        const was = lv.dataset.n === undefined ? mine() : +lv.dataset.n;
        hearts(lv, mine(), Math.max(sn.left[who], mine())); lv.dataset.n = mine();
        const i = lv.children[was > mine() ? mine() : mine() - 1]; if (i && was !== mine()) i.classList.add(was > mine() ? 'gone' : 'new');
      }
      view.hud.children[1].textContent = pulling() ? `${Math.min(Math.floor(s.f * live.needPull), live.needPull)} / ${live.needPull}` : `${s.pile} / ${live.needHits}`;
      view.hud.children[2].firstElementChild.style.width = (pulling() ? clamp(s.f, 0, 1) : clamp(s.pile / live.needHits, 0, 1)) * 100 + '%';
    };
    paint();
    function burst(x, y, n, colors, up, wide, fall) {                                    // a few pixels flying out: spray, sparkles
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
        s.parts.push({ x, y, vx: fall ? (Math.random() - 0.5) * wide : Math.cos(a) * wide, vy: fall ? -up * (0.55 + Math.random() * 0.6) : Math.sin(a) * up, g: fall ? 420 : 0, c: colors[i % colors.length], at: s.t, life: 0.45 + Math.random() * 0.25 });
      }
    }
    const spray = (x, y, n) => burst(x, y, n || 10, ['#FFFFFF', '#BFE8F5', '#FFFFFF', '#7FC8E8'], 120, 70, true);
    // Where a buoy thrown with the needle at p comes down, and what becomes of it (decided when it leaves the hand).
    function fate(p, t0) {
      const x = HX + (20 + 190 * p) * FLY, q = s.lunge;
      if (q && t0 > q.at - 0.25 && t0 < q.at + 0.8) return 'shark';
      return Math.abs(x - LAND.x) <= LAND.w ? 'hit' : x < LAND.x ? 'short' : 'long';
    }
    // A buoy thrown by w (oneself or the other one) to the same spot either way. It stays in the hand behind the head
    // for the wind-up (80 ms), leaves the hand as the arm comes over (see update), and comes down when it always did.
    function launch(p, w, real, out) {
      const land = HX + (20 + 190 * p) * FLY, knockAt = out === 'shark' ? Math.max(s.t + 0.12, s.lunge ? s.lunge.at : 0) : null;
      s.buoys.push({ by: w, at: s.t, wind: true, land, x: 0, y: 0, vx: 0, vy: 0, real, out, knockAt, knocked: false, spin: 0 });
    }
    function press() {                                                                    // throw a lifebuoy, or once they hold on, pull
      if (s.over) return;
      if (s.t < 0) { no(); return; }                                                      // 2, 1, Start! first
      if (pulling()) return tug();
      if (mine() <= 0) { no(); return; }
      if (!ready()) { no(); return; }                                                     // none in hand yet, or a finger hammering away
      if (s.u < cfg.green[0]) { no(true); return; }                                       // the needle is still climbing to the green: too soon, not a weak throw
      const p = needle(), out = fate(p, s.t);
      s.flying = true; s.u = 0; s.throwAt = s.t; s.mark = { p, at: s.t, ok: null }; s.nos = 0; s.held[who] = false; s.owe = 0;
      launch(p, who, true, out);
      beep(520, 780);
      Net.send({ type: 'fx', k: 'buoy', p, out });
    }
    // A press that cannot do anything now: the button shakes, "Počkej!" by the meter, and a low tick (not on every press of a hammering finger).
    // Each one holds the next buoy back a moment (see ready); one too soon on the climbing needle does not, it just says so.
    function no(soon) {
      if (!soon) s.noAt = s.t;
      s.waitAt = s.t; s.nos++; wait.textContent = soon ? 'Ještě ne!' : !pulling() && mine() <= 0 ? 'Nemáš kruh' : 'Počkej!';
      for (const el of [btn, wait]) if (el) { el.classList.remove('no', 'on'); void el.offsetWidth; el.classList.add(el === wait ? 'on' : 'no'); }
      if (s.t - s.beepAt > 0.3) { s.beepAt = s.t; beep(150); }
      if (s.t - s.noFx > 0.25) { s.noFx = s.t; Net.send({ type: 'fx', k: 'no' }); }      // the other phone shows the head shake too
      if (!pulling() && mine() > 0 && s.nos >= 4) say('Počkej na zelenou!', 2.5);
    }
    function tug() {
      const T = pullT();
      if (T < 0) { no(); return; }                                                        // 3, 2, 1 first
      const turn = myTurn(), gold = bonus();
      s.taps++; s.tugAt = s.t; s.beads.push({ at: s.t, w: who, gold });
      if (gold) beep(660, 880); else beep(300 + (s.taps % 4) * 40);
      if (turn) flush();                                                                  // pulling in turn: tell the room at once
    }
    function flush() {
      const n = Math.min(12, s.taps - s.sentTaps); if (n <= 0) return;
      Net.send({ type: 'ev', e: 'pull', n }); Net.send({ type: 'fx', k: 'tug', n });
      s.sentTaps += n; s.lastSend = Net.now();
    }
    // A buoy comes down: caught on the rock, or into the sea with a splash.
    function caught(b) {
      b.done = true; s.catchAt = s.t; s.catcher = (s.catcher + 1) % 2; s.ring = { at: s.t, ok: true }; s.react[b.by] = { at: s.t, ok: true };
      if (!b.real) s.mateReady = s.t + 0.5;                                                  // their next one, as soon as their phone gives it
      burst(LAND.x, LAND.y - 6, 12, ['#FFD43A', '#FFFFFF', '#7CE07C'], 50, 50, false);
      beep(660, 880, 1100);
      const id = (sc.cast || [])[s.catcher];
      plus(id === 'zofia' ? 'Chytila!' : 'Chytil!', LAND.x, LAND.y - 48);
      if (b.real) { s.pile = Math.max(s.pile, live.hits + 1); s.flying = false; s.cool = 0.5; if (s.mark) s.mark.ok = true; Net.send({ type: 'ev', e: 'hit' }); say('', 0); }
    }
    function splash(b) {
      b.done = true; const x = clamp(b.x, 6, 186), y = b.knocked ? JET.y + 2 : WATER;
      spray(x, y, 12); s.parts.push({ ring: true, x, y: y + 2, at: s.t, life: 0.5 });
      beep(180, 110);
      if (!b.knocked) { s.ring = { at: s.t, ok: false }; s.react[b.by] = { at: s.t, ok: false }; if (b.real) s.owe++; }
      if (!b.real) s.mateReady = s.t + 1.8;
      if (b.real) {
        s.flying = false; s.cool = 1.8;                                                      // a new buoy has to be fetched
        if (s.mark) s.mark.ok = false;
        if (!b.knocked) { Net.send({ type: 'ev', e: 'miss' }); say(b.out === 'short' ? 'Kousek dál!' : 'Moc daleko!', 1.6); }
      }
    }
    function knock(b) {                                                                      // the shark leaps into it: away it goes
      b.knocked = true; b.vx = -40 - Math.random() * 30; b.vy = -170; spray(b.x, b.y, 8); beep(130, 90); s.react[b.by] = { at: s.t, ok: false };
      if (b.real) { s.owe++; Net.send({ type: 'ev', e: 'miss' }); say('Žralok ho odrazil!', 1.8); }
    }
    // The shark during the throws: circling in front of the rock, or, during a dash, out to the jetty, up out of the
    // water and back. y is where the water is; `up` how far it leaps.
    function shark(t) {
      const a = t * 0.7, cx = 100 + Math.cos(a) * 64, cy = 180 + Math.sin(a) * 6, round = { x: cx, y: cy, left: Math.sin(a) > 0, size: 0.3 + 0.05 * (Math.sin(a) + 1) / 2, up: 0 };
      const q = s.lunge; if (!q) return round;
      if (t < q.at) { const e = ease((t - q.at + 1.4) / 1.4); return { x: cx + (JET.x - cx) * e, y: cy + (JET.y - cy) * e, left: JET.x < cx, size: round.size + (0.36 - round.size) * e, up: 0, warn: true }; }
      if (t < q.at + 0.8) { const u = (t - q.at) / 0.8; return { x: JET.x, y: JET.y, left: true, size: 0.36, up: Math.round(Math.sin(u * Math.PI) * 14), snap: true }; }
      const e = ease((t - q.at - 0.8) / 1.2); return { x: JET.x + (cx - JET.x) * e, y: JET.y + (cy - JET.y) * e, left: cx < JET.x, size: 0.36 + (round.size - 0.36) * e, up: 0 };
    }
    // The shark during the pull: off to the side of the raft, closer as time runs out; biting the raft during a surge.
    function sharkPull(T, rx, ry) {
      const q = surge(T), d0 = 8 + 50 * (1 - clamp(T / cfg.seconds, 0, 1));
      const k = !q ? 0 : T < q.at ? ease((T - q.at + 1.2) / 1.2) : T < q.at + q.len ? 1 : 1 - ease((T - q.at - q.len) / 0.8);
      const d = d0 + (3 - d0) * k, shake = k === 1 ? Math.round(Math.sin(T * 40)) : 0;
      return { x: rx + 12 + d + shake, y: ry + 4 + Math.round(Math.sin(T * 2.3) * 3 * (1 - k)), left: true, size: 0.3 + 0.1 * s.f, up: 0, warn: !!q && T < q.at, bite: k === 1 };
    }
    function drawShark(f) {
      if (!K.has('aussie', 'fin')) return;
      if (f.up) rect(f.x - 10, f.y - 1, 20, 1, '#FFFFFF');                                 // where it broke the water
      K.figure('aussie', f.x, f.y - f.up, Math.floor(s.t * 5) % 2 ? 'fin' : 'fin2', 0, f.left, f.size);
      if (f.warn && Math.floor(s.t * 6) % 2) {                                              // "!" over it: here it comes
        const x = Math.round(f.x) - 1, y = Math.round(f.y - 34);
        rect(x - 1, y - 1, 5, 12, INK); rect(x, y, 3, 6, '#FF5A4A'); rect(x, y + 8, 3, 2, '#FF5A4A');
      }
    }
    // The ring on the rock where a buoy must come down, a bright patch going round it. Blinking when it is the moment to throw;
    // green for a moment after a catch, red after a miss. Drawn in two halves: the back behind their feet, the front before.
    function ring(front) {
      const r = s.ring, age = r ? s.t - r.at : 9, flash = age < 0.5, lit = throwNow();
      const c = flash ? (r.ok ? '#7CE07C' : Math.floor(age * 10) % 2 ? '#FF5A4A' : '#FFFFFF') : lit && Math.floor(s.t * 8) % 2 ? '#FFFFFF' : '#FFD43A';
      const rx = LAND.w + (flash && r.ok ? Math.round(age * 12) : lit ? 1 : 0), ry = Math.round(rx / 3.6), N = 72, spin = Math.floor(s.t * 24);
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2; if ((Math.sin(a) >= 0) !== front) continue;
        const x = LAND.x + Math.round(Math.cos(a) * rx), y = LAND.y - 3 + Math.round(Math.sin(a) * ry);
        rect(x, y + 1, 1, 1, INK); rect(x, y, 1, 1, !flash && (k + spin) % 24 < 4 ? '#FFFFFF' : c);   // a bright patch going round
      }
    }
    const buoyPic = (x, y, size) => { if (K.has('beach', 'buoy')) K.figure('beach', x, y, 'buoy', 0, false, size); else rect(x - 4, y - 8, 8, 8, '#CC2233'); };
    // What a hero on the jetty is doing at this moment, the same on both phones (the other one's from their fx): a pose
    // and its frame, a nudge (a lean, a hop, a shake), a slump (a row or two squashed out, the feet where they are) and
    // where their buoy is: in the hands, or behind the head in the wind-up.
    function doing(w, bite) {
      const own = w === who, lag = w === 'kel' ? 0.37 : 0, t0 = own ? s.throwAt : s.mateAt, th = s.t - t0, tg = s.t - (own ? s.tugAt : s.mateTugAt);
      const no = s.t - (own ? s.waitAt : s.mateNoAt), shake = no < 0.2 ? (Math.floor(no * 30) % 2 ? 1 : -1) : 0;
      const r = s.react[w], ra = !r ? 9 : r.at >= t0 ? s.t - Math.max(r.at, t0 + 0.23) : s.t - r.at;   // how it went: once the arm has come over (a knock can come sooner)
      const a = { p: 'stand', f: 0, k: K.loop(s.t + lag, 1.5), dx: 0, dy: 0, sq: 0, buoy: null, by: 0 };
      const at = (p, k) => { a.p = p; a.f = k; a.k = K.frame(k); a.dx = plant(w, p, k); if (p === 'jump') a.dy = 2; };   // 'jump' stands in for 'heave' drawn at the ground
      if (s.over) { if (s.lost) at('dizzy', 0); else { at('cheer', 0); a.dy = -Math.round(Math.abs(Math.sin(s.ot * 5 + lag * 4)) * 4); } return a; }
      if (pulling()) {                                                 // on the rope: gripping it low and breathing; a tug pulls it back, leaning 2 px
        if (tg < 0.15) { at(K.pose(w, 'heave', 'surf'), 1); a.dx -= 2; } else { at(K.pose(w, 'heave', 'jump'), 0); a.sq = Math.floor(s.t * 1.5 + lag) % 2; }
        a.dx += (bite ? 1 : 0) + shake;                                // the shark bites: dragged 1 px forward
        return a;
      }
      const nx = next(w);                                              // the next buoy coming into the hands in nx s
      if (th < 0.08) { at(K.pose(w, 'throw', w === 'kel' ? 'aim' : 'cheer'), 0); a.dx -= 1; a.buoy = w === 'kel' ? 'up' : 'back'; }   // the wind-up, leaning back
      else if (th < 0.23) at(K.pose(w, 'throw', w === 'kel' ? 'shoot' : 'cheer'), 1);                              // let go
      else if (r && r.ok && ra >= 0 && ra < 0.4) { at('cheer', 0); a.dy = -Math.round(Math.sin((ra / 0.4) * Math.PI) * 4); }  // caught on the rock: a hop
      else if (r && !r.ok && ra >= 0 && ra < 0.3) { at(K.pose(w, 'shrug', 'stand'), 0); a.sq = 2; }                // in the sea, or knocked away: a shrug, slumping
      else if (th < 0.45) { const u = (th - 0.23) / 0.22; at(K.pose(w, 'throw', w === 'kel' ? 'shoot' : 'cheer'), 1); a.dx += u < 0.5 ? 1 : 2; a.sq = u > 0.3 && u < 0.8 ? 1 : 0; }   // the follow-through, settling forward
      else if (nx !== null && nx > 0 && nx <= 0.2) at(K.pose(w, 'heave', 'jump'), 0);                             // down to the pile for the next
      else if (s.held[w]) { a.buoy = 'hands'; a.dy = s.t - s.heldAt[w] < 0.15 ? -1 : 0; a.by = -shake; }         // ready; refused: a head shake, the buoy wobbles
      else if (no < 0.2) a.sq = 2;                                                                                  // empty hands: a look down at the pile
      a.dx += shake;                                                                                                // a press that could not do anything: a head shake
      return a;
    }
    // How long until a hero has the next buoy in the hands (null: none on the way): one's own when the wait after the last
    // runs out, the other one's when their phone gives it (see update).
    const next = (w) => (s.held[w] || live.left[w] <= 0 ? null : w === who ? (s.flying ? null : s.cool) : s.buoys.some((b) => b.by === w) ? null : s.mateReady - s.t);
    const body = (w, a, x, y) => {
      if (!a.sq) return K.hero(w, x, y, a.p, a.k);
      ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(1, 1 - a.sq / 50); K.hero(w, 0, 0, a.p, a.k); ctx.restore();
    };
    const grip = (w, a) => { const h = K.hand(w, a.p, a.f); return { x: X[w] + a.dx + h.x, y: FY + a.dy + h.y }; };                     // where their hands are
    // a buoy in them: held by its lower rim, bobbing; Kellyn's wind-up hand is by her ear, so hers is held up in front of her ponytail
    const hold = (w, a) => { const h = grip(w, a); buoyPic(h.x + (a.buoy === 'up' ? -6 : 0), h.y + 8 + a.by + (a.buoy === 'hands' ? Math.floor(s.t * 3) % 2 - 4 : a.buoy === 'up' ? -2 : 0), 0.3); };
    // The buoys still to throw, a little pile at each one's feet (up to three); the next comes out of it into the hands.
    const pile = (w) => {
      const n = Math.min(3, Math.max(0, live.left[w] - (w === who ? s.owe : 0) - (s.held[w] || s.buoys.some((b) => b.by === w && !b.knocked) ? 1 : 0)));
      for (let i = 0; i < n; i++) buoyPic(X[w] + (w === 'kel' ? 13 : 11) + [0, 7, 3][i], FY - 2 - [0, 0, 5][i], 0.22);   // a step back on the planks: the feet stand before it
    };
    const HOLD = { sami: [40, 52], zofia: [30, 39] };                                       // where Sami's and Žofia's reaching hands are ('act')
    return {
      s, kind: 'rescue', peek: () => ({ stage: live.stage, meter: needle(), cool: ready() ? 0 : 1, danger: danger(), pullT: pullT(), left: mine(), f: s.f }),
      sync(n) {
        live = n;
        if (n.stage !== stage0) { stage0 = n.stage; keys.label('act', 'Táhni!'); beep(520, 660, 780); s.buoys = []; s.ropeAt = s.t; say('', 0); }
        if (n.left[who] < s.left) { const lv = view.hud.children[0]; lv.classList.remove('hit'); void lv.offsetWidth; lv.classList.add('hit'); }   // a buoy lost
        if (n.left[who] > s.left && !s.over) { cheer('Máš nový kruh!'); beep(520, 660, 880); }   // the other one's catch brought one back
        if (n.left[who] < s.left) s.owe = Math.max(0, s.owe - (s.left - n.left[who]));     // the room has counted the lost one: the pile by the feet goes by it again
        s.left = n.left[who];
        if (n.hits > s.pile) s.pile = n.hits;
        paint();
      },
      fx(m) {
        if (m.k === 'buoy' && !pulling()) { s.mateAt = s.t; s.held[mate()] = false; launch(+m.p || 0, mate(), false, m.out); beep(600); }   // the same buoy, from their hands to the same spot
        if (m.k === 'tug' && pulling()) { s.mateTugAt = s.t; s.beads.push({ at: s.t, w: mate(), gold: false }); }
        if (m.k === 'no') s.mateNoAt = s.t;                                                  // a press that could not do anything: they shake their head
      },
      over(won) { s.over = true; s.lost = !won; wait.remove(); if (won && pulling()) s.f = 1; paint(); view.end(won, won ? 'Jsou na molu!' : pulling() ? 'Žralok byl rychlejší!' : 'Došly záchranné kruhy!', won ? 'Žralok odplouvá s prázdnou.' : 'Zkuste to ještě jednou.'); },
      down() { press(); },
      update(dt) {
        if (s.over) { s.ot += dt; return; }                                                  // the clock for the cheering at the end
        s.t = clock(live);
        if (!pulling()) {
          // a dash at the jetty: decided as it starts, from the first buoy caught on (and more often for the last one)
          if (s.lunge && s.t > s.lunge.at + 2) s.lunge = null;
          if (!s.lunge) s.lunge = plan.lunges.find((q) => s.t > q.at - 1.4 && s.t < q.at - 1.0 && live.hits >= (q.late ? live.needHits - 1 : 1)) || null;
          if (s.lunge && !s.warned && s.t > s.lunge.at - 1.4) { s.warned = true; say('Pozor, žralok! Počkej.', 2.2); beep(220, 180); }
          if (ready() && s.t > 0) s.u = (s.u + speed() * dt) % 2; else s.u = 0;             // a new buoy: the needle starts from the bottom
          if (!s.flying && s.cool > 0) s.cool -= dt;
          // a buoy in the hands: one's own once the needle runs again (and still there while a hammering finger holds the
          // needle back), the other one's when their phone gives them the next (0.5 s after a catch, 1.8 s after a miss)
          if (!s.held[who] && ready()) { s.held[who] = true; s.heldAt[who] = s.t; }
          if (mine() <= 0) s.held[who] = false;
          const m = mate();
          if (!s.held[m] && live.left[m] > 0 && s.t >= s.mateReady && !s.buoys.some((b) => b.by === m)) { s.held[m] = true; s.heldAt[m] = s.t; }
          if (live.left[m] <= 0) s.held[m] = false;
          for (const b of s.buoys) {
            if (b.wind) {                                                                    // the wind-up: still in the hand behind the head
              if (s.t - b.at < 0.08) continue;
              // let go from the hand as the arm comes over, on a curve that comes down where and when it always did
              const p = K.pose(b.by, 'throw', b.by === 'kel' ? 'shoot' : 'cheer'), h = K.hand(b.by, p, 1), F = Math.max(0.2, FLY - (s.t - b.at));
              b.wind = false; b.x = X[b.by] + plant(b.by, p, 1) + h.x; b.y = FY + h.y + 2;
              b.vx = (b.land - b.x) / F; b.vy = -((b.y - LAND.y) / F + (G * F) / 2);
            }
            if (b.knockAt !== null && !b.knocked && s.t >= b.knockAt) knock(b);
            b.x += b.vx * dt; b.vy += G * dt; b.y += b.vy * dt; b.spin += dt * (b.knocked ? 16 : 5);
            if (!b.knocked && b.out === 'hit' && b.vy > 0 && b.y >= LAND.y) caught(b);
            else if (b.vy > 0 && b.y >= (b.knocked ? JET.y + 2 : WATER)) splash(b);
          }
          s.buoys = s.buoys.filter((b) => !b.done);
          keys.mark('act', throwNow());
        } else {
          const T = pullT(), q = surge(T);
          if (T < 0) say(`${live.two ? 'Připravte' : 'Připrav'} se… ${Math.ceil(-T)}`, 0);
          else if (q && T < q.at) say('Pozor, žralok!', 0);
          else if (q && T < q.at + q.len) say('Žralok tahá! Rychle!', 0);
          else if (T < 3) say(live.two ? 'Ťukejte střídavě: hej, rup!' : 'Ťukej rychle, táhni!', 0);
          else say('', 0);
          if (q && T >= q.at && s.said !== q.at) { s.said = q.at; beep(200, 150, 120); }
          if (s.taps > s.sentTaps && Net.now() - s.lastSend > 120) flush();
          keys.mark('act', T >= 0 && ((q && T >= q.at && T < q.at + q.len) || myTurn()));
          s.f += (clamp(progress() / live.needPull, 0, 1) - s.f) * Math.min(1, dt * 10);   // eased: the raft glides after every tug
          const combo = live.two && Net.now() - live.comboAt < 1200 ? live.combo : 0;
          if (combo > s.combo && combo % 4 === 0) plus('Hej rup!', 60, HY - 30, '#FFD43A');
          s.combo = combo;
        }
        if (s.tipTill && s.t > s.tipTill) say('', 0);
        const text = s.tip || advice();
        if (view.tip.textContent !== text) view.tip.textContent = text;
        if (s.t - s.waitAt > 0.7) wait.classList.remove('on');
        for (const q of s.parts) if (!q.ring) { q.x += q.vx * dt; q.vy += q.g * dt; q.y += q.vy * dt; }
        s.parts = s.parts.filter((q) => s.t - q.at < q.life);
        s.beads = s.beads.filter((b) => s.t - b.at < 0.35);
        paint();
      },
      draw() {
        K.background(sc.bg, 0, place.look);
        const f = pulling() ? s.f : 0, T = pullT();
        // the stranded two: on the rock, then on the raft coming across, bigger as they come
        const tugged = pulling() && s.t - Math.max(s.tugAt, s.mateTugAt) < 0.1;               // a tug: the raft jolts toward the jetty, the rope snaps straight
        const rx = LAND.x + (132 - LAND.x) * f, ry = LAND.y - 4 + (cfg.jetty - LAND.y + 4) * f + (pulling() ? Math.round(Math.sin(s.t * 3) * 1) + (tugged ? 1 : 0) : 0), far = 0.31 + 0.13 * f;
        const sh = pulling() ? sharkPull(T, rx, ry) : shark(s.t);
        const team = [who].concat(mateHere() ? [mate()] : []).sort((a, b) => X[a] - X[b]), look = {};   // back to front
        for (const w of team) look[w] = doing(w, sh.bite);
        const joy = pulling() && f > 0.97 && !sh.bite, sk = pulling() && sh.bite ? (Math.floor(s.t * 20) % 2 ? 1 : -1) : 0;   // on the raft: holding the rope end, shaken while it bites
        let inHands = null;                                                                   // the rope where the heroes hold it: drawn again over them
        if (!pulling()) {
          ring(false);
          // the buoys they have caught, in a little pile by the tower; the newest pops in
          for (let i = 0; i < s.pile; i++) { const pop = i === s.pile - 1 && s.t - s.catchAt < 0.25 ? 0.06 : 0; buoyPic(122 + (i % 3) * 7 + (i >= 3 ? 3 : 0), 140 - Math.floor(i / 3) * 6, 0.2 + pop); }
        } else {
          if (K.has('beach', 'raft')) K.figure('beach', rx, ry + 6, 'raft', 0, false, 0.5 + 0.2 * f);
          // the rope, thrown over first: from the hands of the one behind, through the other one's hands, out to Sami's and
          // Žofia's on the raft. Slack, snapped straight by a tug, taut and red while the shark pulls, golden where both
          // pull in turn; let go at the end, it lies on the planks.
          const out = ease((s.t - s.ropeAt) / 0.6), bite = sh.bite, gold = clamp(s.combo / 8, 0, 1);
          const pts = s.over ? [{ x: X[team[team.length - 1]] + 16, y: FY }] : team.map((w) => grip(w, look[w])), long = pts.length;
          const ends = joy || !sc.cast ? [{ x: rx - 8, y: ry - 6 }] : sc.cast.map((id, i) => { const [hx, hy] = HOLD[id] || [30, 40]; return { x: rx - 10 + i * 20 + sk - Math.round(hx * far), y: ry - Math.round(hy * far) }; });
          const last = pts[long - 1];
          pts.push({ x: last.x + (ends[0].x - last.x) * out, y: last.y + (ends[0].y - last.y) * out });
          if (out >= 1) pts.push(...ends.slice(1));
          const segs = []; let len = 0;
          for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.hypot(b.x - a.x, b.y - a.y); segs.push({ a, b, n, at: len, sag: bite || tugged ? 0 : i === long ? 5 : 1 }); len += n; }
          const along = (d) => {
            const g = segs.find((q) => d <= q.at + q.n) || segs[segs.length - 1], u = clamp((d - g.at) / Math.max(1, g.n), 0, 1);
            return { x: Math.round(g.a.x + (g.b.x - g.a.x) * u), y: Math.round(g.a.y + (g.b.y - g.a.y) * u + Math.sin(u * Math.PI) * g.sag) };
          };
          const strand = (d1) => {
            for (let d = 0; d <= Math.min(len, d1); d++) {
              const u = d / Math.max(1, len), p = along(d), y = p.y + (bite ? Math.round(Math.sin(s.t * 50 + d * 0.7)) : 0);
              const x = p.x + (s.lost ? Math.round(Math.sin(d * 0.2) * 2 * u) : 0);          // let go after a lost pull: slack, in waves
              rect(x, y + 1, 1, 1, INK); rect(x, y, 1, 1, bite ? '#E0735A' : u < gold ? '#FFD43A' : '#D9C08A');
            }
            const dAt = (i) => (i < segs.length ? segs[i].at : len);                          // how far along the rope a hand is
            if (!s.over) for (const b of s.beads) {                                           // every tug runs along the rope, from the hands that pulled to the raft
              const d0 = dAt(Math.max(0, team.indexOf(b.w))), p = along(d0 + (dAt(long) - d0) * clamp((s.t - b.at) / 0.35, 0, 1));
              rect(p.x - 1, p.y - 1, b.gold ? 4 : 3, b.gold ? 3 : 2, b.gold ? '#FFD43A' : '#FFFFFF');
            }
          };
          strand(len);
          if (!s.over) inHands = () => strand((long > 1 ? segs[long - 2].at + segs[long - 2].n : 0) + 12);   // from the one behind through the other's hands, and a little on
        }
        (sc.cast || []).forEach((id, i) => {
          const catching = !pulling() && i === s.catcher && s.t - s.catchAt < 0.9, hop = pulling() ? 0 : Math.round(Math.abs(Math.sin(s.t * 4 + i * 1.7)) * 3);
          const pose = pulling() ? (joy ? 'joy' : 'act') : catching ? (s.t - s.catchAt < 0.3 ? 'act' : 'joy') : Math.floor(s.t * 1.3 + i) % 3 === 0 ? 'joy' : 'front';   // waving and calling, catching, holding on to the rope
          K.figure(id, rx - 10 + i * 20 + sk, ry - (catching ? 0 : hop), pose, s.t, true, far);
        });
        if (!pulling()) ring(true);
        drawShark(sh);
        for (const q of s.parts) {
          const u = (s.t - q.at) / q.life;
          if (q.ring) { const r = 3 + Math.round(u * 9); rect(q.x - r, q.y, 2, 1, '#FFFFFF'); rect(q.x + r - 1, q.y, 2, 1, '#FFFFFF'); rect(q.x - Math.round(r / 2), q.y + 1, 1, 1, '#BFE8F5'); rect(q.x + Math.round(r / 2), q.y + 1, 1, 1, '#BFE8F5'); }
          else if (u < 0.85 || Math.floor(s.t * 20) % 2) rect(q.x, q.y, 1, 1, q.c);
        }
        // the heroes (see doing), the buoys left at their feet, a buoy in their hands; then the buoys in the air, from the hand on
        if (!pulling() && !s.over) team.forEach(pile);
        for (const w of pulling() ? team.slice().reverse() : team) {                         // on the rope the one behind is drawn over: Kellyn leans back behind him, not over his face
          const a = look[w];
          if (a.buoy === 'back') hold(w, a);                                                   // behind the head: drawn behind it
          body(w, a, X[w] + a.dx, FY + a.dy);
          if (a.buoy === 'hands' || a.buoy === 'up') hold(w, a);
        }
        if (inHands) inHands();
        for (const b of s.buoys) {                                                            // a buoy in the air, turning
          if (b.wind) continue;
          const k = Math.floor(b.spin) % 4, w = k === 1 || k === 3 ? 0.27 : 0.3;
          buoyPic(b.x, b.y + 6, w);
        }
        if (pulling() && live.two && T >= 0 && !s.over) {                                     // whose turn it is to pull: an arrow over them
          const turn = myTurn() ? X[who] : live.lastTug === who && Net.now() - live.lastTugAt < 1000 ? X[mate()] : null;
          if (turn !== null) {
            const y = GY - 62 + Math.round(Math.sin(s.t * 8) * 2);
            for (const [dy, w] of [[0, 3], [1, 3], [2, 3], [3, 9], [4, 7], [5, 5], [6, 3], [7, 1]]) { rect(turn - (w >> 1) - 1, y + dy, w + 2, 1, INK); }
            for (const [dy, w] of [[0, 1], [1, 1], [2, 1], [3, 7], [4, 5], [5, 3], [6, 1]]) rect(turn - (w >> 1), y + dy, w, 1, '#FFD43A');
            rect(turn - 1, y - 1, 3, 1, INK); rect(turn, y + 8, 1, 1, INK);
          }
        }
        if (!pulling() && !s.over && mine() > 0) {                                            // the throwing meter, by the hero
          const mx = 6 + (s.t - s.waitAt < 0.3 ? Math.round(Math.sin(s.t * 70) * 2) : 0), my = 116, mh = 90, p = needle(), lo = cfg.green[0], hi = cfg.green[1], lit = throwNow();
          rect(mx - 1, my - 1, 10, mh + 2, INK); rect(mx, my, 8, mh, '#3A2F33');
          rect(mx, my + Math.round(mh * (1 - hi)), 8, Math.round(mh * (hi - lo)), lit ? (Math.floor(s.t * 8) % 2 ? '#7CE07C' : '#1FA463') : '#1FA463');
          const gy = my + Math.round(mh * (1 - (lo + hi) / 2));                               // a little ring by the green: this is the ring on the rock
          for (const [dx, dy] of [[-2, -1], [-1, -2], [0, -2], [1, -2], [2, -1], [-3, 0], [3, 0], [-2, 1], [-1, 2], [0, 2], [1, 2], [2, 1]]) { rect(mx + 14 + dx, gy + dy + 1, 1, 1, INK); rect(mx + 14 + dx, gy + dy, 1, 1, lit ? '#FFFFFF' : '#FFD43A'); }
          if (s.mark && s.t - s.mark.at < 3 && s.mark.ok !== null) rect(mx + 8, my + Math.round(mh * (1 - s.mark.p)) - 1, 3, 3, s.mark.ok ? '#7CE07C' : '#FF5A4A');   // where the last one was thrown
          const c = danger() ? '#FF5A4A' : !ready() ? '#8A8F9C' : lit ? '#FFFFFF' : '#FFD43A', ny = my + Math.round(mh * (1 - p)) - 1;
          rect(mx - 4, ny - 1, 16, 5, INK); rect(mx - 3, ny, 14, 3, c);
        }
      },
    };
  }

  // ---- The pergola in Jáchymov (Tower with `parts` and `officers`), drawn here until its pictures come:
  // art/CHATGPT-OSTROV.md P25 (a 'pergola' sheet: the pieces and the café) and P26 (an 'official' sheet: walk1, walk2,
  // look, reach, stamp, sip, eat, shrug). Each is drawn from its sheet as soon as one exists.
  // A piece of the pergola, its feet at (x, y), k times its size; `hot`: an official is unscrewing it (a red blink, a tremble).
  const PIECE = { post: [6, 46], beam: [76, 6], slat: [8, 6], lights: [76, 4], sign: [34, 14] }, WOOD = ['#B8794A', '#D69A63', '#8E5A33'];
  const HOTEL = ['o.o.ooo.ooo.ooo.o..', 'o.o.o.o..o..o...o..', 'ooo.o.o..o..oo..o..', 'o.o.o.o..o..o...o..', 'o.o.ooo..o..ooo.ooo'];
  function piece(kind, x, y, k = 1, t = 0, hot = false) {
    if (K.has('pergola', kind)) return K.figure('pergola', x, y, kind, 0, false, 0.5 * k);
    const [w, h] = PIECE[kind], L = -Math.floor(w / 2), T = -h;
    ctx.save(); ctx.translate(Math.round(x) + (hot ? (Math.floor(t * 20) % 2 ? 1 : -1) : 0), Math.round(y)); if (k !== 1) ctx.scale(k, k);
    if (kind === 'lights') {
      for (let i = 0; i < w; i++) {
        const sag = Math.round(Math.sin((i / w) * Math.PI * 4) ** 2 * 2);
        rect(L + i, T + sag, 1, 1, '#2F4F3A');
        if (i % 6 === 3) rect(L + i, T + sag + 1, 2, 2, ['#FFD43A', '#FF5A6E', '#7FD3FF', '#7CE07C'][(Math.floor(i / 6) + Math.floor(t * 3)) % 4]);
      }
    } else {
      rect(L, T, w, h, INK); rect(L + 1, T + 1, w - 2, h - 2, kind === 'sign' ? '#F6E7C8' : WOOD[0]);
      if (kind === 'post') { rect(L + 1, T + 1, 1, h - 2, WOOD[1]); rect(L + w - 2, T + 1, 1, h - 2, WOOD[2]); rect(L - 1, -2, w + 2, 2, '#7A7F87'); }
      if (kind === 'beam') { rect(L + 1, T + 1, w - 2, 1, WOOD[1]); rect(L + 1, T + h - 2, w - 2, 1, WOOD[2]); for (const dx of [-30, 30]) rect(dx - 1, T + 2, 2, 2, '#4A4F57'); }
      if (kind === 'slat') rect(L + 3, T + 2, 2, 2, WOOD[2]);
      if (kind === 'sign') { rect(L + 1, T + 1, w - 2, 1, '#CC2233'); rect(L + 1, T + h - 2, w - 2, 1, '#CC2233'); bits(HOTEL, L + 8, T + 5, '#2E5E9E'); rect(L + 3, T + 6, 2, 2, '#FFD43A'); rect(L + w - 5, T + 6, 2, 2, '#FFD43A'); }
      rect(L + 1, T, w - 2, 1, '#F4F8FC');                                                    // snow on top
    }
    if (hot && Math.floor(t * 7) % 2) { ctx.globalAlpha = 0.55; rect(L, T, w, h, '#FF5A4A'); ctx.globalAlpha = 1; }
    ctx.restore();
  }
  // Kellyn's brass tray, held level at (x, y): a cup of coffee and a piece of baklava with a pistachio on top (`empty`:
  // just served, both on their way).
  function tray(x, y, empty) {
    x = Math.round(x); y = Math.round(y);
    rect(x - 4, y, 9, 1, '#D9A441'); rect(x - 4, y + 1, 9, 1, '#B8862A');
    if (empty) return;
    rect(x - 3, y - 2, 3, 2, '#FFFFFF'); rect(x - 3, y - 2, 3, 1, '#4A2E1E');
    rect(x + 1, y - 2, 3, 2, '#D9A441'); rect(x + 2, y - 2, 1, 1, '#7CB342');
  }
  // Káva and baklava as little pictures of 12×10, for the officials' bubbles, the flights and the keys: a white cup of
  // dark coffee on its saucer, steaming; a golden diamond with pistachio on top. `pix` draws one with its top left at
  // (x, y) on the picture, or onto any canvas context `g`, k px a pixel; `picCanvas` makes one a key's picture.
  const PIX = { X: INK, w: '#FFFFFF', s: '#B8C0CC', b: '#4A2E1E', c: '#7A4A2E', y: '#F2C55C', o: '#D9A441', d: '#A8741E', g: '#7CB342', G: '#4E8A2A', p: '#F4F7FA' };
  const KAVA = ['....w..w....', '...w..w.....', '..XXXXXXX...', '..XbbbbbXXX.', '..XwwwwwX.X.', '..XwwwwwXXX.', '..XswwwsX...', 'XXXXXXXXXXXX', '.XsssssssX..', '..XXXXXXX...'];
  const BAKL = ['.....XX.....', '....XgGX....', '...XyggyX...', '..XyyyyyyX..', '.XooooooooX.', 'XddddddddddX', '.XooooooooX.', '..XyyyyyyX..', '...XddddX...', '....XXXX....'];
  function pix(rows, x, y, g = null, k = 1) {
    const put = g ? (i, j, c) => { g.fillStyle = c; g.fillRect(i * k, j * k, k, k); } : (i, j, c) => rect(Math.round(x) + i, Math.round(y) + j, 1, 1, c);
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') put(i, j, PIX[row[i]]); });
  }
  const picCanvas = (rows) => { const c = document.createElement('canvas'); c.className = 'pic'; c.width = 48; c.height = 40; pix(rows, 0, 0, c.getContext('2d'), 4); return c; };
  // What an official wants, in a bubble over his head, its tail's tip at (x, y): the picture (`what`: 'kava' or
  // 'baklava'), and over it how long he still waits (`frac`, green, yellow, red); `hot`: he is unscrewing, it blinks red.
  function wantBubble(x, y, what, frac, hot, t) {
    x = clamp(Math.round(x), 10, 182); y = Math.round(y);
    const top = y - 18, edge = hot && Math.floor(t * 8) % 2 ? '#CC2233' : INK;
    rect(x - 9, top - 1, 18, 16, edge); rect(x - 8, top, 16, 14, '#FFF8E7'); rect(x - 2, top + 15, 4, 1, edge); rect(x - 1, top + 16, 2, 2, edge);
    pix(what === 'baklava' ? BAKL : KAVA, x - 6, top + 2);
    if (frac !== null && frac !== undefined) { const f = clamp(frac, 0, 1); rect(x - 8, top - 5, 16, 3, INK); rect(x - 7, top - 4, Math.max(1, Math.round(14 * f)), 1, f > 0.5 ? '#1FA463' : f > 0.25 ? '#FFD43A' : '#FF5A4A'); }
  }
  // A cup on its saucer standing at (x, y), steaming.
  function cup(x, y, t) {
    x = Math.round(x); y = Math.round(y);
    rect(x - 2, y - 1, 5, 1, '#F4F7FA'); rect(x - 1, y - 3, 3, 2, '#FFFFFF'); rect(x - 1, y - 3, 3, 1, '#4A2E1E');
    for (let k = 0; k < 2; k++) { const u = (t * 0.7 + k * 0.5) % 1; rect(x + k + Math.round(Math.sin(u * 6 + k)), y - 5 - Math.round(u * 5), 1, 1, `rgba(255,255,255,${(1 - u).toFixed(2)})`); }
  }
  // A white café chair standing at (x, y), its back to the side `back` (-1 left, 1 right, 0 behind: seen from the front).
  function chair(x, y, back) {
    x = Math.round(x); y = Math.round(y);
    const c = '#F4F7FA', d = '#B8C0CC';
    if (back) { const bx = back < 0 ? x - 4 : x + 3; rect(bx, y - 24, 1, 10, c); rect(x - 3, y - 14, 7, 1, c); rect(x - 3, y - 13, 1, 13, d); rect(x + 3, y - 13, 1, 13, c); }
    else { rect(x - 3, y - 24, 7, 1, c); rect(x - 3, y - 23, 1, 9, d); rect(x + 3, y - 23, 1, 9, d); rect(x - 3, y - 14, 7, 1, c); rect(x - 3, y - 13, 1, 13, d); rect(x + 3, y - 13, 1, 13, d); }
  }
  // The little round white table, its foot at (x, y), with a dusting of snow on top.
  function cafe(x, y) {
    x = Math.round(x); y = Math.round(y);
    rect(x - 1, y - 12, 2, 12, '#5B524E'); rect(x - 4, y - 1, 8, 1, '#5B524E');
    rect(x - 8, y - 14, 16, 2, '#F4F7FA'); rect(x - 8, y - 12, 16, 1, '#B8C0CC'); rect(x - 6, y - 15, 12, 1, '#FFFFFF');
  }
  // A grown-up who has no sheet of their own, drawn here in the characters' proportions: feet at (x, y), facing right
  // (flip: left), k times the size. Poses: stand, walk, leave (the clipboard under the arm), look (studying the
  // clipboard, a pen going), reach (both arms up high), stamp / bang (the stamp up, and down), sit, sip (a cup at the
  // lips), eat (a bite of baklava at the lips, eyes shut), shrug; sitf, sipf and eatf: sitting, seen from the front.
  // `id` picks the scarf.
  const LOOKS = { officer: { h: 58, skin: '#EBC09A', tache: '#6B4A35', hat: '#3E3A36', band: '#24211F', coat: '#6E7787', shade: '#596170', legs: '#3B4150', scarf: ['#C8323F', '#2E7EA8', '#6E9A2E'] } };
  function grownUp(L, x, y, pose, t, flip, k = 1, id = 0) {
    const front = pose === 'sitf' || pose === 'sipf' || pose === 'eatf', sit = /^(si[tp]|eat)/.test(pose), sip = pose.startsWith('sip'), eat = pose.startsWith('eat'), walk = pose === 'walk' || pose === 'leave';
    const D = sit ? 12 : 0, step = walk ? Math.floor(t * 6) % 2 : 0, sc = L.scarf[id % L.scarf.length] || L.scarf[0];
    const R = (dx, dy, w, h, c) => rect(Math.round(x + (flip && !front ? -(dx + w) : dx) * k), Math.round(y + dy * k), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), c);
    const board = (bx, by) => { R(bx, by, 6, 8, '#A0703F'); R(bx + 1, by + 2, 4, 5, '#FFF8E7'); R(bx + 2, by, 2, 1, '#B8C0CC'); R(bx + 1, by + 3, 3, 1, '#8A8F9C'); };
    // legs and shoes
    if (sit && front) { R(-5, -18, 10, 4, L.legs); R(-5, -14, 4, 12, L.legs); R(1, -14, 4, 12, L.legs); R(-6, -2, 5, 2, INK); R(1, -2, 5, 2, INK); }
    else if (sit) { R(-4, -18, 11, 4, L.legs); R(3, -14, 4, 12, L.legs); R(3, -2, 6, 2, INK); }
    else if (walk && step) { R(-6, -22, 4, 20, L.legs); R(-7, -2, 5, 2, INK); R(2, -22, 4, 19, L.legs); R(2, -3, 6, 2, INK); }
    else if (walk) { R(-4, -22, 4, 19, L.legs); R(-5, -3, 5, 2, INK); R(0, -22, 4, 20, L.legs); R(0, -2, 6, 2, INK); }
    else { R(-5, -22, 4, 20, L.legs); R(-6, -2, 5, 2, INK); R(1, -22, 4, 20, L.legs); R(1, -2, 6, 2, INK); }
    const tip = pose === 'reach' ? -1 : 0;                                                   // on tiptoe
    // the long grey coat, the scarf
    R(-7, -46 + D + tip, 14, 30 - D, L.coat);
    if (front) { R(-7, -46 + D, 1, 30 - D, L.shade); R(6, -46 + D, 1, 30 - D, L.shade); R(0, -44 + D, 1, 28 - D, L.shade); }
    else { R(-7, -46 + D + tip, 2, 30 - D, L.shade); R(4, -38 + D + tip, 1, 1, INK); R(4, -32 + D + tip, 1, 1, INK); }
    R(-5, -46 + D + tip, 10, 2, sc); R(front ? 1 : 2, -44 + D + tip, 2, 5, sc);
    // the head: glasses, moustache, the felt hat
    const hy = -58 + D + tip;
    R(-5, hy, 10, 12, L.skin);
    if (front) { R(-4, hy + 3, 3, 3, INK); R(1, hy + 3, 3, 3, INK); if (!eat) { R(-3, hy + 4, 1, 1, '#CFE8F5'); R(2, hy + 4, 1, 1, '#CFE8F5'); } R(-1, hy + 3, 2, 1, INK); R(-2, hy + 8, 5, 1, L.tache); }   // (eating his baklava: eyes shut, no light in the glasses)
    else {
      const up = pose === 'look' ? -1 : 0;
      R(5, hy + 6, 1, 2, L.skin); R(-3, hy + 5, 2, 3, '#D9A882');                             // the nose, an ear
      R(1, hy + 3 + up, 3, 3, INK); if (!eat) R(2, hy + 4 + up, 1, 1, '#CFE8F5'); R(-2, hy + 3 + up, 3, 1, INK);
      R(1, hy + 8, 5, 1, L.tache);
    }
    R(-4, hy - 3, 8, 3, L.hat); R(-4, hy - 1, 8, 1, L.band); R(-6, hy, 12, 1, L.hat);
    // the arms, the clipboard and the stamp
    const S = -45 + D + tip;                                                                 // the shoulders
    if (pose === 'reach') { R(0, S - 21, 3, 21, L.coat); R(-4, S - 21, 3, 21, L.shade); R(0, S - 24, 3, 3, L.skin); R(-4, S - 24, 3, 3, L.skin); }
    else if (pose === 'shrug') { R(-12, S, 7, 2, L.shade); R(5, S, 7, 2, L.coat); R(-13, S - 3, 2, 3, L.skin); R(11, S - 3, 2, 3, L.skin); board(-15, S + 2); }
    else if (pose === 'stamp') { R(1, S - 12, 3, 12, L.coat); R(1, S - 15, 3, 3, L.skin); R(2, S - 18, 1, 3, '#8A5A2B'); R(0, S - 20, 5, 2, '#CC2233'); board(-8, S + 6); }
    else if (pose === 'bang') { R(1, S, 9, 3, L.coat); R(10, S - 1, 3, 3, L.skin); R(11, S + 2, 1, 2, '#8A5A2B'); R(9, S + 4, 5, 2, '#CC2233'); board(-8, S + 6); }
    else if (pose === 'look') { R(0, S + 3, 6, 3, L.coat); board(4, S - 3); R(5 + (Math.floor(t * 8) % 3), S + 1, 1, 1, INK); }
    else if (sip) { R(0, S, 3, 7, L.coat); R(2, S - 3, 3, 4, L.coat); R(3, S - 6, 3, 3, L.skin); R(front ? 2 : 5, S - 7, 3, 2, '#FFFFFF'); R(front ? 2 : 5, S - 7, 3, 1, '#4A2E1E'); }
    else if (eat) { R(0, S, 3, 7, L.coat); R(2, S - 3, 3, 4, L.coat); R(3, S - 6, 3, 3, L.skin); R(front ? 2 : 5, S - 7, 3, 2, '#D9A441'); R(front ? 3 : 6, S - 8, 1, 1, '#7CB342'); }
    else if (sit) { R(-1, S, 3, 10, L.coat); R(2, S + 8, 4, 3, L.coat); R(5, S + 8, 3, 3, L.skin); }
    else if (pose === 'leave') { R(-2, S, 3, 15, L.coat); R(-2, S + 15, 3, 3, L.skin); R(-5, S + 5, 9, 2, '#A0703F'); }
    else { const sw = walk ? (step ? 2 : -2) : 0; R(-1 + sw, S, 3, 15, L.coat); R(-1 + sw, S + 15, 3, 3, L.skin); board(sw - 2, S + 16); }
  }
  // The official from the building office: from his sheet once there is one, else drawn in code.
  const OFFICIAL = { walk: ['walk1', 'walk2'], leave: ['walk1', 'walk2'], look: 'look', reach: 'reach', stamp: 'stamp', bang: 'stamp', sit: 'sip', sitf: 'sip', sip: 'sip', sipf: 'sip', eat: 'eat', eatf: 'eat', shrug: 'shrug', stand: 'look' };
  function official(x, y, pose, t, flip, id) {
    const m = OFFICIAL[pose] || 'look', sheet = Array.isArray(m) ? m[Math.floor(t * 6) % 2] : m;
    if (K.has('official', sheet)) return K.figure('official', x, y, sheet, t, flip);
    grownUp(LOOKS.officer, x, y, pose, t, flip, 1, id);
  }

  // The tower: Sami's house in Sydney goes up storey by storey. Kendrick drives the crane along its arm (◀ ▶, or a
  // finger on the picture), and Kellyn works the hook (the big button, or a tap anywhere): down to the pile for a storey,
  // and over the house she lets it go. On one device, one player does both. The storey swings on its rope: driving
  // makes it swing harder, a crane that stands still lets it calm down, so the driver can steady it for the one who
  // lets go. The button turns green when letting go now lands the storey. A press answers at once on its own phone (the
  // hook goes down, the storey falls) and the room only confirms it; a press that cannot work now shakes the button and
  // says why. Every fifth storey gets a flag: a lost game goes on from there. A perfect landing gives a heart back.
  function Tower(sc, place, sn) {
    const cfg = sc.tower, who = me(), GY = 236, SH = 25, JIB = 30, CABLE = 26, SW = 40, HANG = 10;   // HANG: rope from the hook to the storey
    // The pergola (`parts`): every piece has a slot of its own [piece, x, where its feet stand]; with `officers`, Kendrick
    // works the crane and the hook (as one alone does) and Kellyn keeps the officials busy with káva and baklava (`serves`).
    const P = cfg.parts || null, CREW = !!cfg.officers, HOOK = CREW ? 'ken' : 'kel';
    const TERR = 206, STEPS = [[190, 236], [188, 236], [176, 206]], SEATS = [118, 150, 134], KELX = 100;   // the terrace floor, the way up it (half in sight at the first step), the café's seats, Kellyn's spot
    const castX = (i) => (CREW ? 162 + i * 22 : 150 + i * 24);                     // where the grown-ups watch from (at the pergola, clear of the café)
    // whose numbers the officials go by (room.js course.cop: alone as Kendrick or as Kellyn, or two), and how long Kellyn
    // may serve nobody before Kendrick may (with two)
    const modeOf = () => live.mode || (live.two ? 'two' : 'ken'), idle = (CREW && Room.course.copVal(cfg.officers.idle, sn.mode || (sn.two ? 'two' : 'ken'))) || 15;
    // with two at the pergola, Kendrick may serve once Kellyn has served nobody for `idle` s (`fallback`); he is
    // `helping` while someone then wants something (his own key opens at that moment: see update)
    const fallback = () => CREW && two() && who === 'ken' && s.endT === null && s.t - (live.kelAt || 0) >= idle;
    const helping = () => fallback() && s.copsNow.some((c) => c.want);
    const two = () => mateHere(), steers = () => !two() || who === 'ken', drops = () => !two() || who === HOOK, serves = () => CREW && (!two() || who === 'kel' || fallback());
    // the officials who want something, the most urgent first: of those on their round (wanting káva) the nearest to
    // taking a piece, then those at the table (wanting baklava), whose cup runs out first
    const byUrgency = (list) => [...list.filter((c) => c.want === 'kava').sort((a, b) => a.left - b.left), ...list.filter((c) => c.want === 'baklava').sort((a, b) => a.left - b.left)];
    const mostUrgent = (list) => byUrgency(list)[0] || null;
    // this phone's own serve to him is still on its way to the room (it answers, or 2 s later it flies back)
    const pending = (c) => !!(s.pours && s.pours[c.id] && s.t - s.pours[c.id].at < 2);
    // the official who most needs serving now (the key, the hand, a tap anywhere): never one whose serve is on its way
    const urgent = () => mostUrgent((s.copsNow || []).filter((c) => c.want && !pending(c)));
    // a piece was taken a moment ago: the next one waits at least `gap` s (room.js copsTick), and the hook meanwhile not
    const gapOn = () => !!(live.took && s.t < live.took.t + (Room.course.copVal(cfg.officers.gap, modeOf()) || 0.9));
    const POSES = ['floor', 'plants', 'lights'];
    const STACK = cfg.stack || 24, LIFT = 1, LEAD = 0.15, LATE = 0.5, CALM = 0.4, G = 900, EVERY = cfg.check || 5;   // LEAD: how far ahead the green button looks; LATE: how long after it a press still counts (a young finger is slow)
    // The pile stands on a platform always this high on the screen: on the ground at first; once the camera rises with
    // the house, a hoist carries it up beside the house, so the pile and the hook fetching from it stay in sight.
    const PILE = GY + 2, pileY = (k) => PILE - k * SH * 0.8;
    const DECK = 95, KX = 50, LX = 78;                                              // the deck's far end; where Kendrick and Kellyn stand on it
    const s = { t: 0, over: false, lost: false, crane: sn.crane, cv: 0, mateCrane: sn.crane, cx: sn.crane, px: sn.crane, v: 0, amp: CALM, lag: 0, lagV: 0,
      sent: 0, told: 0, wire: {}, craneFx: sn.crane, craneEv: sn.crane, fxAt: 0, cam: 0, fall: null, seen: sn.last ? sn.last.n : 0, target: null, lifts: sn.lifts, liftAt: -9, grabbed: true, pend: null,
      bits: [], bump: -9, knock: -9, shake: -9, openAt: -9, flagAt: -9, flagK: 0, litLast: -9, litX: 0, said: '', saidUntil: 0, saidIn: '', state: '', stateAt: 0, painted: '',
      // the two of them acting it out (see draw): the arrow held, which way the crane goes, a finger pointed at, the
      // button pressed (or refused), the hook's clunk, a landing, a perfect one, the roof, the end; which way each faces
      arrow: 0, dir: 1, driving: false, driveAt: -9, relAt: -9, pointAt: -9, pointX: 0, pressAt: -9, noAt: -9, noPoint: false, clunkAt: -9,
      hopAt: -9, joyAt: -9, roof: false, overAt: -9, lit: false, face: { ken: false, kel: false } };
    // The pergola's officials, as this phone shows them (see update): where each is drawn (`copsNow`, `mem`), the káva
    // and baklava in the air (`cups`) and those flying back (`backs`: the room never took them), this phone's own serves
    // the room has not answered yet (`pours`, by official), a piece flying back onto the pile (`yank`), when something
    // was handed out (by Kendrick with two: `helpAt`), refused, eaten; the screws left in the piece being unscrewed; how
    // often the tips were said; what the room had last (so a phone opened in the middle replays nothing)
    if (CREW) Object.assign(s, { copsNow: [], mem: {}, cups: [], backs: [], pours: {}, yank: null, pourAt: -9, helpAt: -9, shrugAt: -9, yankAt: -9, sitAt: -9, nobodyAt: -9, endT: null,
      screws: 0, knockN: 0, eatN: 0, hurryAt: -9, ateSaid: !!sn.ate, homeSaid: false, helpSaid: false, keyOn: null, keyPic: '',
      tookN: sn.took ? sn.took.n : 0, cops: (sn.cops || []).map((c) => ({ ...c })), takes: {}, bangs: {}, knocked: Object.fromEntries((sn.cops || []).map((c) => [c.id, true])) });
    let live = sn;
    const view = stage('<span class="lives"></span><span class="count"></span><span class="meter flags"><i></i></span>', '');
    view.tip.classList.add('low');
    const mateName = () => heroName(mate());
    const built = () => live.floors.length - 1;                                    // storeys already standing on the lobby
    const crane = () => (steers() ? s.crane : s.cx);
    // Where storey i (a floors index) stands: at the pergola, its own slot, its feet where its piece goes, as big as it is
    const part = (i) => P[clamp(i, 1, P.length) - 1];
    const footY = (i) => (P ? part(i)[2] : GY - i * SH), wide = (i) => (P ? PIECE[part(i)[0]][0] : SW), tall = (i) => (P ? PIECE[part(i)[0]][1] : SH);
    const spot = (i, x) => (P ? part(i)[1] : x);                                  // where a landed one is drawn: pieces click into their slots
    const planks = (n) => Math.min(5, Math.max(0, n)), boardsTop = (n) => PILE - 1 - planks(n) * 4;   // the pergola's timber pile: up to five boards
    // where the next one goes: on top of the house, or the next piece's slot
    const top = () => (P ? part(live.floors.length)[1] : live.floors[live.floors.length - 1]);
    const slack = () => Room.course.slack(cfg.slack, built());
    const wind = (t = s.t) => Room.course.wind(t, built());
    const hookAt = (t) => crane() + s.v * (t - s.t) + s.lag + Room.course.sway(t, built(), s.amp);   // where the storey hangs, now or a moment ahead
    const hook = () => hookAt(s.t);
    const pose = (i, n) => (i === 0 ? 'lobby' : i === n - 1 ? 'roof' : POSES[i % 3]);
    const holding = () => (s.pend ? s.pend.k === 'pick' : live.holding);          // what this phone did counts until the room answers
    const busy = () => Net.now() < live.busyUntil || s.t - s.liftAt < LIFT || !!(s.fall && !s.fall.landed && !s.fall.passed);
    const overStack = () => Math.abs(crane() - STACK) <= 12;
    const done = () => !!live.endAt || shown() >= live.need;                        // the roof is on (or the last heart gone): nothing more to fetch
    const overHouse = () => Math.abs(crane() + s.lag + wind() - top()) <= slack();  // the swing goes back and forth over the top of the house
    const lands = (t, k) => Math.abs(hookAt(t) - top()) <= slack() * k;
    // green: it lands if let go now, and still will a moment from now (a child's finger is a little late)
    const lit = () => !s.over && s.t >= 0 && !busy() && !done() && (holding() ? lands(s.t, 1) && lands(s.t + LEAD, 0.85) : overStack());
    // how many storeys are drawn: the room's, with one that this phone has let go landing (or still falling) on top
    const shown = () => { let k = live.floors.length; if (s.fall && s.fall.ok) k = s.fall.landed ? Math.max(k, s.fall.i + 1) : Math.min(k, s.fall.i); return k; };
    const flags = () => Array.from({ length: Math.ceil((live.need - 1) / EVERY) - 1 }, (_, k) => (k + 1) * EVERY);
    const paint = () => {
      // a heart goes when the storey falls past, and one given back comes when the storey lands
      const k = shown() - 1, f = s.fall, lives = live.lives + (f && !f.ok && !f.passed && f.sure ? 1 : 0) - (f && f.back && !f.landed ? 1 : 0), key = `${lives}/${k}/${live.need}`;
      if (key === s.painted) return; s.painted = key;
      hearts(view.hud.children[0], lives, live.maxLives || sn.lives);
      view.hud.children[1].textContent = `${k} / ${live.need - 1}`;                // storeys built on top of the lobby
      const m = view.hud.children[2];
      m.innerHTML = `<i style="width:${clamp(k / (live.need - 1), 0, 1) * 100}%"></i>` + flags().map((f) => `<b class="${k >= f ? 'on' : ''}" style="left:${f / (live.need - 1) * 100}%"></b>`).join('');
    };
    const again = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
    // A short tip, for a few seconds (`say`), or the one for what is to be done now (see update).
    const say = (text, secs = 3, state) => { s.said = text; s.saidAt = s.t; s.saidUntil = s.t + secs; s.saidIn = state || ''; view.tip.textContent = text; };   // `state`: gone once that is sorted out
    // The pergola's own words (Sydney's stay inline below)
    const T = { solo: { fetch: 'Jeď pro další díl.', pick: 'Zvedni díl!', bring: 'Vez díl nad terasu.', aim: 'Když tlačítko svítí zeleně, pusť!' },
      over: 'Nejdřív jeď nad terasu.', last: 'Už jen cedule! Pozor, fouká vítr.', from: (k) => `Stavíte dál od ${k}. dílu.`,
      come: { serve: 'Úředník! Klepni na něj: dostane kávu.', solo: 'Úředník! Klepni na něj: dostane kávu.', build: () => `Úředník! ${mateName()} mu dá kávu.` },
      eat: { solo: 'Sedí u kávy. Klepni na něj znovu: baklava!', serve: 'Sedí u kávy. Klepni na něj: baklava!' }, ate: 'Baklava! Teď si chvíli posedí.',
      hurry: 'Rychle, dej mu kávu!', took: 'Úředník sundal díl. Postav ho znovu.', tookServe: 'Příště mu dej kávu dřív.',
      home: { solo: 'Úředníci odešli domů. Dostav to v klidu.', build: 'Úředníci odešli domů. Dostavte to v klidu.', serve: 'Úředníci odešli domů.' },
      help: () => `${mateName()} nehraje? Klepni na úředníka sám.`,
      nobody: 'Teď tu žádný úředník není.', none: 'Teď nikdo nic nechce.', wait: 'Počkej, úředník sundává díl.' };
    const TIPS = P ? { solo: T.solo } : {
      solo: { fetch: 'Jeď pro další patro.', pick: 'Zvedni patro!', bring: 'Vez patro nad dům.', aim: 'Když tlačítko svítí zeleně, pusť!' },
      drive: { fetch: 'Jeď pro další patro.', pick: () => `${mateName()} zvedá patro.`, bring: 'Vez patro nad dům.', aim: 'Zastav, ať se to nehoupe.' },
      hook: { fetch: () => `Počkej, až ${mateName()} dojede nad hromádku.`, pick: 'Zvedni patro!', bring: () => `Počkej, až ${mateName()} dojede nad dům.`, aim: 'Když tlačítko svítí zeleně, pusť!' },
    };
    // (at the pergola with two, Kendrick does both, like one alone, and Kellyn serves)
    const role = () => (!two() || (steers() && drops()) ? 'solo' : steers() ? 'drive' : drops() ? 'hook' : 'serve');
    const tipFor = (state) => { const t = (TIPS[role()] || {})[state]; return typeof t === 'function' ? t() : t || ''; };
    // The hook cannot do that now: the button shakes, a low beep, and (when there is one) why.
    // Whoever works the hook shakes her head with the button, and (`point`: it is the crane that is in the wrong place)
    // points at Kendrick to drive, on his phone too (alone: at the pile, or at the house).
    function no(text, point) {
      beep(180);
      const b = K.ui.querySelector('.key[data-k="drop"]');
      if (b) { again(b, 'no'); clearTimeout(s.noT); s.noT = setTimeout(() => b.classList.remove('no'), 400); }   // shaken once, it can turn green again
      if (text) say(text, 2.5, s.state);
      if (!text && s.t - s.pressAt < 0.4) return;                                  // a second tap on a slam still going: the slam plays on
      s.noAt = s.t; s.noPoint = !!point;
      if (two()) Net.send({ type: 'fx', k: 'no', p: point ? 1 : 0 });
    }
    paint();
    if (live.from) { say('Stavíte dál od vlajky!', 3); s.flagAt = clock(live); s.flagK = live.from; }   // the flag pops up now, in the countdown
    // The arrows for whoever drives the crane, the big button for whoever works the hook (alone: both).
    const hold = (to) => ({ press: () => { if (!s.over) { s.target = to; s.arrow = to < 96 ? -1 : 1; } }, release: () => { s.target = null; s.arrow = 0; } });
    // (at the pergola, a key for káva and baklava, showing the picture of what the most urgent official wants: big for
    // Kellyn, who has only that; small beside Zvedni for one alone; with two, Kendrick's is hidden till he may serve)
    const keys = pad([...(steers() ? [{ id: 'left', side: 'left', ...hold(12) }, { id: 'right', side: 'left', ...hold(168) }] : []), ...(CREW ? [{ id: 'coffee', pic: true, big: !drops(), hidden: !serves(), press: () => coffee() }] : []), ...(drops() ? [{ id: 'drop', label: 'Zvedni', big: true, press: () => hookIt() }] : [])], 'tower');
    if (CREW) { keys.pic('coffee', picCanvas(KAVA)); s.keyPic = 'kava'; s.keyOn = serves(); }
    function hookIt() {
      if (s.over) return;
      if (s.t < 0 || busy() || done()) return no();                                // still counting down, the hook on its way, or all done
      return holding() ? dropIt() : pickIt();
    }
    function pickIt() {
      if (!overStack()) return no(steers() ? 'Nejdřív jeď nad hromádku.' : `Počkej, až ${mateName()} dojede nad hromádku.`, true);
      if (CREW && s.copsNow.some((c) => c.coming && c.left <= 0) && !gapOn()) return no(T.wait);    // an official is taking a piece: the hook waits for him
      beep(440, 520); s.liftAt = s.t; s.grabbed = false; s.pend = { k: 'pick', at: s.t }; s.litLast = -9;   // down it goes, right away
      s.pressAt = s.t;                                                              // and the button is slammed
      Net.send({ type: 'ev', e: 'pick', x: crane() });
    }
    function dropIt() {
      // green is a promise: a press a moment after it went out still goes where it was green (drifting over, at most
      // a few pixels, as it falls)
      const now = hook(), late = s.t - s.litLast <= LATE && Math.abs(now - top()) > slack();
      const x = late ? now + clamp(s.litX - now, -10, 10) : now, off = x - top(), ok = Math.abs(off) <= slack();
      if (!ok && !overHouse()) return no(steers() ? (P ? T.over : 'Nejdřív jeď nad dům.') : `Počkej, až ${mateName()} dojede nad dům.`, true);
      if (!ok && Math.abs(off) > slack() * 1.8) return no('Ještě ne! Počkej na zelenou.');   // nowhere near: not a storey thrown away
      beep(330); s.openAt = s.t; s.pend = { k: 'drop', at: s.t }; s.litLast = -9; s.pressAt = s.t;
      fall({ x, x0: now, ok, perfect: ok && Math.abs(off) <= 2.5 }, false);
      Net.send({ type: 'ev', e: 'drop', x, x0: now });
    }
    // A storey let go: it falls from where it hung, on this phone straight away; `sure` once the room has said how it went.
    function fall(r, sure) {
      s.fall = { x: r.x, x0: r.x0 === undefined ? r.x : r.x0, ok: r.ok, perfect: r.perfect, back: !!r.back, sure, at: s.t, i: live.floors.length, from: JIB + CABLE + HANG + tall(live.floors.length) - Math.round(s.cam), landed: false, passed: false, hearted: false };
    }
    function heartBack(f) {                                                         // a perfect landing gave a lost heart back
      if (f.hearted || !f.back || !f.landed) return; f.hearted = true;
      plus('+♥', spot(f.i, f.x), footY(f.i) + Math.round(s.cam) - tall(f.i) - 4, '#FF6B8A'); again(view.hud.children[0], 'gain'); beep(880, 1320);
    }
    function dust(x, y, n, colors, up) {
      for (let k = 0; k < n; k++) {
        const side = k % 2 ? 1 : -1, sp = 12 + ((k * 37) % 23);
        s.bits.push({ x, y, vx: up ? (k - n / 2) * 9 : side * sp, vy: up ? -30 - ((k * 53) % 40) : -6 - ((k * 29) % 14), c: colors[k % colors.length], at: s.t, life: up ? 0.8 : 0.5 });
      }
    }
    // The storey has landed (or gone past the top of the house): the thud, the dust, and what it means.
    function landed(f) {
      const y = footY(f.i), x = Math.round(spot(f.i, f.x)), hw = wide(f.i) / 2, th = tall(f.i);
      s.bump = s.t; s.hopAt = s.t; if (f.perfect) s.joyAt = s.t; if (f.i >= live.need - 1) s.roof = true;   // they hop (a perfect one: cheer; the roof: for good)
      dust(x - hw, y, 6, ['#E9E2D6', '#CFC6B8']); dust(x + hw, y, 6, ['#E9E2D6', '#CFC6B8']);
      if (f.perfect) { cheer('Perfektní!'); beep(660, 880, 1100); dust(x, y - th, 10, ['#FFD43A', '#FFF1A8', '#FFFFFF'], true); }
      else beep(392, 523);
      heartBack(f);
      const k = f.i, last = k >= live.need - 1;
      if (last) { s.saidUntil = 0; dust(x, y - th - 10, 24, ['#FF4D4D', '#FFD43A', '#3E7BD6', '#1FA463', '#F0448F', '#FFFFFF'], true); beep(523, 659, 784, 1047); return; }
      if (k % EVERY === 0) { s.flagAt = s.t; s.flagK = k; if (!f.perfect) cheer('Vlajka!'); if (k === EVERY) say('Kdyby to spadlo, začnete tady.', 3.5); }
      if (k === 8 && !P) say(role() === 'hook' ? 'Fouká vítr! Pouštěj na zelenou.' : 'Fouká vítr! Drž patro nad domem.', 3.5);
      if (k === live.need - 2) say(P ? T.last : 'Už jen střecha!', 3);
    }
    function missed(f) {
      s.shake = s.t; beep(220, 165, 110);
      again(view.hud.children[0], 'hit');
      const hw = wide(f.i) / 2;
      if (Math.abs(f.x - top()) < hw * 2) dust(f.x > top() ? top() + hw : top() - hw, footY(f.i), 6, ['#CFC6B8', '#9C948A']);   // it scraped the edge
      if (drops()) say(role() === 'solo' && s.amp > 0.6 ? 'Zastav a počkej, ať se to nehoupe.' : 'Když tlačítko svítí zeleně, pusť!', 3);
      else if (steers() && s.amp > 0.6) say('Zastav, ať se to nehoupe.', 3);       // the driver can calm it for the next one (never Kellyn at the café)
    }
    function steer(x) {
      const was = s.crane;
      s.crane = clamp(x, 12, 168);
      if (s.crane !== x && Math.abs(s.cv) > 30) s.knock = s.t;                       // the end of the arm: a little knock
      if (s.crane !== was) tellCrane();
    }
    // The crane's place: to the other phone often (fx, every 60 ms), to the room now and then (ev, every 140 ms). Only a
    // few of each are on their way at once (fx 3, ev 1; one unanswered for 3 s counts as lost), and the newest place
    // goes as soon as one is answered (also once the crane has stopped: see update). On a slow line the crane then never
    // takes up all of an old phone's six connections to the server, so a pick, a drop or a káva goes at once instead of
    // queueing behind it (with 600 ms each way they piled up till the browser dropped them). A quick line: as before.
    function tellCrane() {
      const now = Net.now();
      if (s.craneFx !== s.crane && now - s.sent > 60 && wire('fx', 3, { type: 'fx', k: 'crane', x: s.crane })) { s.sent = now; s.craneFx = s.crane; }
      if (s.craneEv !== s.crane && now - s.told > 140 && wire('ev', 1, { type: 'ev', e: 'crane', x: s.crane })) { s.told = now; s.craneEv = s.crane; }
    }
    function wire(k, most, m) {
      const t = Date.now(), w = (s.wire[k] = (s.wire[k] || []).filter((at) => t - at < 3000));
      if (w.length >= most) return false;
      w.push(t);
      Promise.resolve(Net.send(m)).catch(() => {}).then(() => { s.wire[k] = s.wire[k].filter((at) => at !== t); });
      return true;
    }
    // a line of whole pixels from (x0, y0) to (x1, y1)
    function line(x0, y0, x1, y1, c) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let k = 0; k <= n; k++) rect(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), 1, 1, c);
    }
    const easeInOut = (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u));
    const easeOut = (u) => 1 - (1 - u) * (1 - u) * (1 - u);
    // The crane's remote, centred on (x, y), drawn in the heroes' finer pixels (half a pixel of the picture) so that it
    // sits in their hands: a yellow box with two little buttons, its stick (pushed the way it drives), an antenna with a
    // tip that blinks (fast while it drives); alone, with the hook's big button on top as well (green when it is the
    // moment, white and down when it is slammed).
    const fine = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x / 2, y / 2, w / 2, h / 2); };
    function remote(x, y, face, push, big, hit) {
      const X = Math.round(x * 2), Y = Math.round(y * 2), w = big ? 18 : 14, l = X - w / 2, sx = big ? X - face * 6 : X, ax = face < 0 ? l + 1 : l + w - 2;
      fine(l, Y - 4, w, 10, INK); fine(l + 1, Y - 3, w - 2, 8, '#FFD43A'); fine(l + 1, Y - 3, w - 2, 1, '#FFF1A8'); fine(l + 1, Y + 4, w - 2, 1, '#D9A520');
      fine(X - 3, Y, 2, 2, '#CC2233'); fine(X + 1, Y, 2, 2, '#3E7BD6');
      fine(ax, Y - 12, 1, 8, '#B8C0CC'); fine(ax - 1, Y - 14, 3, 3, Math.floor(s.t * (push ? 10 : 3)) % 2 ? '#7CE07C' : '#FFFFFF');   // light on Kendrick's black shirt
      for (let k = 0; k < 3; k++) fine(sx - 1 + k * push, Y - 5 - k, 2, 1, '#B8C0CC');   // the stick, tilted the way it drives
      fine(sx - 2 + 3 * push, Y - 10, 4, 4, INK); fine(sx - 1 + 3 * push, Y - 10, 2, 3, '#CC2233'); fine(sx - 1 + 3 * push, Y - 10, 1, 1, '#FF8A8A');
      if (big) { const bx = X + face * 3, d = hit ? 1 : 0; fine(bx - 4, Y - 8 + d, 8, 4 - d, INK); fine(bx - 3, Y - 8 + d, 6, 3 - d, hit ? '#FFFFFF' : s.lit ? '#7CE07C' : '#FF6B5A'); fine(bx - 2, Y - 8 + d, 2, 1, hit ? '#FFFFFF' : s.lit ? '#CFF5C8' : '#FFB0A6'); }
    }
    // Kellyn's button on a post in front of her: a grey post, a mushroom cap at her fist, yellow (green when it is the
    // moment); slammed, it goes down a pixel and flashes white.
    function post(x, y, hit, down) {
      const c = y - 20 + (down ? 1 : 0), fill = hit ? '#FFFFFF' : s.lit ? '#7CE07C' : '#FFD43A', shine = hit ? '#FFFFFF' : s.lit ? '#CFF5C8' : '#FFF1A8';
      rect(x - 1, y - 16, 2, 16, '#7A6F6A'); rect(x, y - 16, 1, 16, '#5B524E'); rect(x - 3, y - 1, 6, 1, '#5B524E');
      rect(x - 3, c, 6, 1, INK); rect(x - 4, c + 1, 8, 3, INK); rect(x - 3, c + 1, 6, 2, fill); rect(x - 2, c + 1, 2, 1, shine);
    }
    // One of the two on the deck, acting out what goes on (newest wins): the end; a storey falling past (a duck, then a
    // shake); Kendrick at the remote (points at a finger, leans into the drive, sways back when he lets go, a jolt at the
    // end of the arm); Kellyn at her button (the fist up with a squash, slammed down, a bounce; a hop when the hook
    // clunks; refused: a shake of the head, then pointing at him); a landing (a hop; a perfect one: a cheer). Otherwise
    // they rest, breathing, turned to the hook.
    function kid(w, hx) {
      const x = two() && w === 'kel' ? (CREW ? KELX : LX) : KX, op = !two() || w === 'ken', hk = !two() || w === HOOK;
      // at the pergola with two, Kellyn stands in front of the terrace with her tray, turned to the official who most
      // needs serving: she holds the tray out (or tilts it), shrugs at nobody there or a piece taken, and cheers at
      // each káva and baklava
      const srv = CREW && two() && w === 'kel', aim = srv && urgent();
      if (aim) hx = aim.x;
      const held = hk && s.t - s.pressAt < 0.4 && s.noAt < s.pressAt;                    // in a slam: turned as it began (alone, the drive may end in it)
      if (!held) { if (hx < x - 4) s.face[w] = true; else if (hx > x + 4) s.face[w] = false; }
      // (the breath on a clock that is never below 0: in the countdown a two-frame pose would have no frame to show)
      let pose = 'stand', f = K.loop((s.t % 60) + 60 + (w === 'kel' ? 0.3 : 0), 1.5), dx = 0, dy = 0, lean = 0, squash = false, push = 0, hit = false, down = false;
      const u = s.t - s.pressAt, n = s.t - s.noAt, m = s.t - s.shake, joy = s.t - s.joyAt, hop = s.t - s.hopAt, clunk = s.t - s.clunkAt;
      if (s.over && s.lost) { if (s.t - s.overAt < 1) { pose = 'dizzy'; f = s.t; } }
      else if (s.over || s.roof) { pose = 'cheer'; f = 0; dy = -Math.round(Math.abs(Math.sin(s.t * 6)) * 6); }
      else if (m < 0.35) { pose = 'jump'; f = 0; dy = 2; }                                // drawn at the deck: a crouch
      else {
        if (m < 0.65) dx = Math.floor(m * 50) % 2 ? 1 : -1;
        if (srv) {
          const pour = s.t - s.pourAt, no = s.t - Math.max(s.shrugAt, s.yankAt), sat = s.t - s.sitAt;   // (pourAt: her own serve)
          if (pour < 0.35) { pose = 'throw'; f = K.frame(pour < 0.15 ? 0 : 1); }
          else if (no < 0.6) { pose = 'shrug'; f = 0; }
          else if (sat < 0.5) { pose = 'cheer'; f = 0; dy -= Math.round(Math.sin((sat / 0.5) * Math.PI) * 4); }
        }
        if (op) {
          const p = s.t - s.pointAt, d = s.t - Math.max(s.driveAt, s.pointAt + 0.2), r = s.t - s.relAt, driving = s.driving && !s.over;
          if ((driving || r < 0.12) && !held) s.face[w] = s.dir < 0;                         // facing the way it goes
          if (p < 0.2) { pose = 'point'; f = K.frame(0); if (!held) s.face[w] = s.pointX < x; }
          else if (driving) lean = d < 0.08 ? -0.04 : d < 0.16 ? -0.04 + ((d - 0.08) / 0.08) * 0.12 : 0.08;   // a pixel back, then into it (2 at the chest, 4 at the head)
          else if (r < 0.12) lean = -0.03;                                                  // the load swings past: he sways back a pixel
          if (driving) push = s.dir;
          if (s.t - s.knock < 0.08) dy += 1;
        }
        if (hk) {
          if (n < u) {
            if (n < 0.3) dx += Math.floor(n / 0.075) % 2 ? 1 : -1;                         // in step with the button's shake
            else if (n < 0.7 && s.noPoint) { pose = 'point'; f = K.frame(1); s.face[w] = (two() && !CREW ? KX : holding() ? top() : STACK) < x; }
          } else if (u < 0.4) {
            if (two() && !CREW) s.face[w] = false;                                          // facing her button
            if (u < 0.06) { if (op) pose = 'stand'; else { pose = 'tap'; f = K.frame(0); } squash = true; }   // (alone: still holding the remote)
            else if (u < 0.26) { pose = 'tap'; f = K.frame(1); down = true; hit = u < 0.16; }
            else if (u < 0.32) dy -= 1;
          }
          if (clunk < 0.2) dy -= Math.round(Math.sin((clunk / 0.2) * Math.PI) * 2);
        }
        if (joy < 0.6) { pose = 'cheer'; f = 0; if (joy < 0.4) dy -= Math.round(Math.sin((joy / 0.4) * Math.PI) * 6); }
        else if (hop < 0.2) dy -= Math.round(Math.sin((hop / 0.2) * Math.PI) * 3);
      }
      const flip = s.face[w], F = flip ? -1 : 1, X = x + dx, Y = PILE + dy, k = -lean * F;    // k: the lean, as a skew about the feet
      if (w === 'kel' && two() && !CREW) post(LX + 12, PILE, hit, down);
      ctx.save(); ctx.translate(X, Y);
      if (k) ctx.transform(1, 0, k, 1, 0, 0);
      if (squash) ctx.scale(1.04, 0.92);
      K.hero(w, 0, 0, pose, f, flip);
      ctx.restore();
      if (srv) { const h = K.hand('kel', pose === 'throw' || pose === 'shrug' || pose === 'cheer' ? pose : 'stand', pose === 'throw' ? 1 : 0, flip); tray(X + h.x, Y + h.y + (pose === 'stand' ? 1 : 0), pose === 'throw'); }
      if (!op) return null;
      // the remote, where the hands are in this pose (waved in the fist away from Kellyn; fallen out of them when
      // dizzy), drawn once both of them are (so that she never hides it)
      const at = (p, i, ox = 0, oy = 0) => { const h = K.hand(w, p, i, flip); return [h.x + ox * F, h.y + oy]; };
      const up = [at('cheer', 0, -3, -2), at('cheer', 1, 4, -2)].sort((a, b) => a[0] - b[0])[0];
      const [rx, ry] = pose === 'tap' ? at('tap', 1, -2, 5) : pose === 'point' ? [-5 * F, w === 'kel' ? -20 : -23] : pose === 'cheer' ? up
        : pose === 'jump' ? [6 * F, -17] : pose === 'dizzy' ? [-14 * F, -3] : at('stand', 0);
      return () => remote(X + rx + k * ry, Y + ry * (squash ? 0.92 : 1), F, push, !two() || CREW, hit);
    }
    // ---- the pergola's officials (CREW) ----
    // A point u (0 to 1) of the way along a path of [x, y] points.
    function along(path, u) {
      const len = path.slice(1).map((q, k) => Math.hypot(q[0] - path[k][0], q[1] - path[k][1])), all = len.reduce((a, b) => a + b, 0);
      let d = clamp(u, 0, 1) * all;
      for (let k = 0; k < len.length; k++) {
        if (d <= len[k] || k === len.length - 1) { const e = len[k] ? Math.min(1, d / len[k]) : 1; return [path[k][0] + (path[k + 1][0] - path[k][0]) * e, path[k][1] + (path[k + 1][1] - path[k][1]) * e]; }
        d -= len[k];
      }
      return path[0];
    }
    // Where an official is, and how he stands, at his point of the round (r: Room.course.cop): up the steps from the
    // street (or from his seat) to stand by the newest piece, facing it; looking at it, reaching up, stamping it; to his
    // seat at the café and sipping there, or with his baklava eating it (the first faces right, the second left, the
    // third us, behind the table); off down the steps and away.
    function copPlace(c, r, mem) {
      const n = live.floors.length, tx = clamp((n > 1 ? part(n - 1)[1] : 134) + 8 - c.id * 11, 96, 172), u = r.len ? clamp(r.u / r.len, 0, 1) : 1;   // (each a little apart)
      if (r.sub === 'walk') {
        const path = c.from >= 0 ? [[SEATS[c.from], TERR], [tx, TERR]] : [...STEPS, [tx, TERR]], [x, y] = along(path, u), [x2] = along(path, Math.min(1, u + 0.05));
        return { x, y, pose: u >= 1 ? 'look' : 'walk', flip: u >= 1 || x2 < x - 0.01 };
      }
      if (r.sub === 'look' || r.sub === 'reach') return { x: tx, y: TERR, pose: r.sub, flip: true };
      if (r.sub === 'take') return { x: tx, y: TERR, pose: r.u % 1 >= 0.5 && r.u % 1 < 0.65 ? 'bang' : 'stamp', flip: true };
      const from = mem.from || [tx, TERR];
      if (r.sub === 'tosit') { const [x, y] = along([from, ...(from[1] > TERR + 2 ? [[176, TERR]] : []), [SEATS[c.id], TERR]], u); return { x, y, pose: 'walk', flip: SEATS[c.id] < from[0] }; }
      if (r.sub === 'sit') return { x: SEATS[c.id], y: TERR, pose: (c.ate ? (r.u % 1.6 < 0.8 ? 'eat' : 'sit') : r.u % 2.4 < 0.7 ? 'sip' : 'sit') + (c.id === 2 ? 'f' : ''), flip: c.id === 1, seated: true };
      if (r.sub === 'leave') { const [x, y] = along([from, [176, TERR], [188, 236], [206, 236]], u); return { x, y, pose: 'leave', flip: false }; }
      return null;                                                                          // gone
    }
    // Those setting off up the steps by now whom the room has not listed yet: official i sets off at `at[i]` exactly
    // (room.js copsCome), and is drawn from then on, not from the room's next tick (up to a quarter of a second later,
    // and later still with a slow line); a tap on him already serves him (the room adds him first).
    function setting(ct) {
      const O = cfg.officers, M = modeOf(), at = Room.course.copVal(O.at, M) || [], cap = Room.course.copVal(O.cap, M) || Infinity, out = [];
      if (s.endT !== null || live.endAt || (live.taken | 0) >= cap) return out;
      for (let i = (live.cops || []).length; i < at.length && ct >= at[i]; i++) out.push({ id: i, ph: 'go', at: at[i], from: -1, got: 0, ate: false, hold: false });
      return out;
    }
    // Every frame: where each official is drawn (eased, so a change of plan never jumps; back from away he comes in from
    // the street), whether he is on a round now (`coming`), what a tap on him gives now (`want`: káva on his round,
    // baklava once he sits at his cup), how long till something happens (`left`: he takes a piece, or gets up) and his
    // patience bar (`frac`); the screws popping out one by one as he unscrews a piece. Once the pergola stands (or has
    // fallen) they freeze, and those on a round shrug.
    function copsUpdate(dt) {
      const ct = s.endT === null ? s.t : s.endT, list = [], M = modeOf(), O = cfg.officers, g = Room.course.copVal(O.go, M);
      let screws = 0;
      for (const c of [...(live.cops || []), ...setting(ct)]) {
        const r = Room.course.cop(O, c, ct, M), mem = s.mem[c.id] || (s.mem[c.id] = { x: STEPS[0][0], y: STEPS[0][1], from: null, gone: true });
        const w = copPlace(c, r, mem);
        if (!w) { mem.gone = true; continue; }
        if (mem.gone) { mem.x = w.x; mem.y = w.y; mem.gone = false; } else { const e = Math.min(1, dt * 10); mem.x += (w.x - mem.x) * e; mem.y += (w.y - mem.y) * e; }
        const coming = c.ph === 'go' && ct >= c.at && s.endT === null, stuck = s.endT !== null && c.ph === 'go' && ct >= c.at;
        const want = s.endT === null && ct >= c.at ? r.want || null : null, walk = c.from >= 0 ? g[0] / 2 : g[0];
        const left = want === 'kava' ? (r.hold ? g[2] + g[3] : Math.max(0, r.due - ct)) : want === 'baklava' ? Math.max(0, r.due - ct) : null;
        const frac = want === 'kava' ? (r.hold ? (g[2] + g[3]) / (walk + g[1] + g[2] + g[3]) : (r.due - ct) / Math.max(0.1, r.due - c.at)) : want === 'baklava' ? (r.due - ct) / Math.max(0.1, r.due - c.at - 1.2) : null;
        // a knock as he first sets off up the steps (who should give him káva said only the first two times)
        if (coming && !s.knocked[c.id]) { s.knocked[c.id] = true; beep(300, 300); if (s.knockN++ < 2) say(role() === 'serve' ? T.come.serve : !two() ? T.come.solo : T.come.build(), 3); }
        // sat at his cup: baklava! (said only the first two times, alone or on Kellyn's phone)
        if (want === 'baklava' && !mem.asked) { mem.asked = true; if ((role() === 'serve' || !two()) && s.eatN++ < 2) say(role() === 'serve' ? T.eat.serve : T.eat.solo, 3); }
        if (want !== 'baklava') mem.asked = false;
        list.push({ id: c.id, ph: c.ph, sub: r.sub, r, x: mem.x, y: mem.y, pose: stuck ? 'shrug' : w.pose, flip: w.flip, seated: !!w.seated, left, coming, want, frac,
          ate: !!c.ate, hold: !!r.hold, by: c.by, eat: c.ate && c.ph === 'sit' ? clamp((r.due - ct) / Math.max(0.1, Room.course.copVal(O.eat, M) || 1), 0, 1) : 0 });
        if (coming && r.sub === 'take') {                                                  // he starts on it: hurry! and bang, bang, bang, a screw popping out at each
          const key = c.id + ':' + c.at, n = clamp(3 - Math.floor((3 * r.u) / r.len), 1, 3);
          if (!s.takes[key]) { s.takes[key] = true; beep(300, 300); if (serves() && s.t - s.hurryAt > 8) { s.hurryAt = s.t; say(T.hurry, 2.5); } }
          if (s.bangs[key] !== undefined && n < s.bangs[key]) { beep(140); popScrew(); }
          s.bangs[key] = n; screws = screws ? Math.min(screws, n) : n;
        }
      }
      // the bubbles (`tipX`, `tipY`: the tip of the tail): over the hat of one standing, lower over one seated (over the
      // table for the one behind it); the most urgent placed first (one whose serve is on its way after the rest), each
      // next one raised till it clears those placed, so every picture is seen whole; drawn the other way round
      // (`bubbles`), so the most urgent is on top
      const order = [...byUrgency(list.filter((c) => c.want && !pending(c))), ...byUrgency(list.filter((c) => c.want && pending(c)))], placed = [];
      for (const c of order) {
        c.tipX = clamp(Math.round(c.x), 10, 182); c.tipY = Math.round(c.y - (c.seated && c.id !== 2 ? 50 : 62));
        while (placed.some((o) => Math.abs(o.tipX - c.tipX) < 18 && Math.abs(o.tipY - c.tipY) < 23)) c.tipY -= 12;
        placed.push(c);
      }
      s.copsNow = list; s.bubbles = order.reverse(); s.screws = screws;
    }
    // A screw out of the piece being unscrewed (the newest), popping off: also the last one, as the piece is taken.
    function popScrew(i = live.floors.length - 1) {
      if (!P || i < 1 || screwsBehind(i)) return;
      const j = clamp(i, 1, P.length), x = part(j)[1], y = footY(j) - tall(j) / 2, side = s.bits.length % 2 ? 1 : -1;
      s.bits.push({ x, y, vx: side * 20, vy: -40, c: '#B8C0CC', at: s.t, life: 0.5 });
    }
    // What the room says has happened to them: one has come (a knock, and who should give him káva), one has sat down to
    // his cup or got his baklava (it flies to him from the tray, or from Kladis; this phone's own is already flying), one
    // has taken a piece (it flies back onto the pile), all have gone home (the cap: the kids finish in peace), the end.
    function copSync(n) {
      const prev = new Map(s.cops.map((c) => [c.id, c]));
      for (const c of n.cops || []) {
        // one new to the room was drawn setting off already (see setting): a serve to him may come with him
        const p = prev.get(c.id) || { ph: 'go', at: (Room.course.copVal(cfg.officers.at, n.mode || modeOf()) || [])[c.id], ate: false }, mem = s.mem[c.id];
        const kava = c.ph === 'sit' && (p.ph !== 'sit' || p.at !== c.at), bakl = c.ph === 'sit' && c.ate && (!p.ate || kava);
        for (const what of [...(kava ? ['kava'] : []), ...(bakl ? ['baklava'] : [])]) {
          // this phone's own serve, whatever he got for it (a baklava tap that reached the room just after he got up is
          // his káva: never wasted): its flight is already in the air, showing what he really got
          const mine = !!s.pours[c.id] && (!two() || c.by === who);
          if (mine) { delete s.pours[c.id]; for (const q of s.cups) if (q.mine && q.id === c.id) q.what = what; }
          else { s.cups.push({ id: c.id, at: s.t, what, by: c.by }); if (c.by === 'ken' && two()) s.helpAt = s.t; else s.pourAt = s.t; }
          s.sitAt = s.t;                                                                  // Kladis is glad, Kellyn cheers
          if (what === 'kava') { beep(660, 990); if (mem) plus('Mňam!', mem.x, mem.y - 64); }
          else { beep(660, 880, 1100); if (mem) plus('Mňam!', mem.x, mem.y - 52); if (!s.ateSaid) { s.ateSaid = true; if (serves()) say(T.ate, 3); } }
        }
        if (p.ph === c.ph && p.at === c.at) continue;
        if (mem) mem.from = [mem.x, mem.y];
      }
      if (n.took && n.took.n !== s.tookN) {
        s.tookN = n.took.n; s.yank = { i: n.took.i, at: s.t, dusted: false }; s.yankAt = s.t; beep(220, 165); popScrew(n.took.i);
        say(role() === 'serve' ? T.tookServe : T.took, 3);
        if (s.fall && s.fall.i >= n.floors.length) s.fall = null;                         // never drawn again where it stood
      }
      // enough taken: every one of them goes home, and the kids finish in peace (Fadi jumps for joy, Kellyn cheers;
      // said over the piece taken just now)
      const cap = Room.course.copVal(cfg.officers.cap, n.mode || modeOf()) || Infinity, home = (l) => l.length > 0 && l.every((c) => c.ph === 'done');
      if (!s.homeSaid && home(n.cops || []) && !home(s.cops) && (n.taken | 0) >= cap && !n.endAt) {
        s.homeSaid = true; s.joyAt = s.t; s.sitAt = s.t; say(T.home[role() === 'serve' ? 'serve' : two() ? 'build' : 'solo'], 3.5);
      }
      s.cops = (n.cops || []).map((c) => ({ ...c }));
      if (n.endAt && s.endT === null) s.endT = s.t;
    }
    // Whom a tap at (x, y) lands on: of those who want something, the one whose bubble holds the finger, else those
    // whose box (from his bubble down to his feet) holds it, standing on his round or seated at the table; of those, the
    // most urgent (two standing a few pixels apart: never just the first), and one whose serve is still on its way
    // only when it is nobody else (a second tap on him then does nothing).
    const inBubble = (c, x, y) => c.tipY !== undefined && Math.abs(x - c.tipX) <= 10 && y >= c.tipY - 24 && y <= c.tipY;
    const inBox = (c, x, y) => (c.seated
      ? Math.abs(x - c.x) <= 12 && y >= Math.min(c.y - 84, c.tipY - 24) && y <= c.y + 4
      : Math.abs(x - Math.min(184, c.x)) <= 14 && y >= Math.min(c.y - 86, c.tipY - 24) && y <= c.y + 6);
    const copHit = (x, y) => {
      const l = (s.copsNow || []).filter((c) => c.want), bub = l.filter((c) => inBubble(c, x, y)), box = l.filter((c) => inBox(c, x, y)), free = (h) => h.filter((c) => !pending(c));
      return mostUrgent(free(bub)) || mostUrgent(free(box)) || mostUrgent(bub) || mostUrgent(box);
    };
    // Káva or baklava for an official: the one tapped, or the most urgent. It answers at once: the cup (or the baklava)
    // flies to him now, and the room confirms it (or, 2 s later, it flies back: he had just taken a piece or got up).
    // With nobody there, only a soft blip and a shrug (a small child tapping away is never scolded).
    function coffee(id) {
      if (s.over || s.t < 0 || !serves()) return;
      const c = id !== undefined ? (s.copsNow || []).find((q) => q.id === id && q.want) : urgent();
      if (!c && id === undefined && (s.copsNow || []).some((q) => q.want)) return;     // all who want something have theirs on its way
      if (!c) { if (s.t - s.nobodyAt > 0.6) { s.nobodyAt = s.t; s.shrugAt = s.t; beep(587); say((s.copsNow || []).length ? T.none : T.nobody, 2); } return; }   // (they sit eating, or walk off)
      if (pending(c)) return;                                                           // one serve to him in the air at a time (a double tap)
      beep(520, 780); if (two() && who === 'ken') s.helpAt = s.t; else s.pourAt = s.t; if (steers()) { s.pointAt = s.t; s.pointX = c.x; }
      s.cups.push({ id: c.id, at: s.t, what: c.want, by: who, mine: true }); s.pours[c.id] = { what: c.want, at: s.t };
      Net.send({ type: 'ev', e: 'coffee', id: c.id });
    }
    // The café under the pergola: the chairs, whoever sits at his coffee (behind the table, the third), the table with
    // the cups of those sitting there, and a baklava on its plate for each who has had his (smaller as he eats it); two
    // little hearts rising over him, one each second.
    function drawCafe() {
      chair(SEATS[0], TERR, -1); chair(SEATS[1], TERR, 1); chair(SEATS[2], TERR, 0);
      const seated = s.copsNow.filter((c) => c.seated);
      for (const c of seated) official(c.x, c.y, c.pose, s.t, c.flip, c.id);
      cafe(SEATS[2], TERR);
      for (const c of seated) {
        const x = SEATS[2] + [-5, 5, 0][c.id];
        if (!c.pose.startsWith('sip')) cup(x, TERR - 14, s.t + c.id);
        if (c.ate) { const bx = x + (c.id === 1 ? -5 : 3); rect(bx - 1, TERR - 15, 5, 1, '#F4F7FA'); rect(bx, TERR - 17, Math.max(1, Math.ceil(3 * c.eat)), 2, '#D9A441'); rect(bx + 1, TERR - 17, 1, 1, '#7CB342'); }
        if (c.ate) for (let k = 0; k < 2; k++) {
          const u = ((s.t + k) % 2) / 2, hx = Math.round(c.x + (k ? 3 : -3) + Math.sin(u * 6) * 1.5), hy = Math.round(c.y - 50 - u * 14);
          ctx.globalAlpha = 1 - u; rect(hx - 1, hy, 1, 1, '#FF6B8A'); rect(hx + 1, hy, 1, 1, '#FF6B8A'); rect(hx - 1, hy + 1, 3, 1, '#FF6B8A'); rect(hx, hy + 2, 1, 1, '#FF6B8A'); ctx.globalAlpha = 1;
        }
      }
    }
    // Those on their feet (their bubbles come last, over everything: see draw). `low`: those down on the street or the
    // steps (coming up, or going away), drawn in front of the kids; those on the terrace stand in front of the grown-ups.
    function drawCops(low) {
      for (const c of s.copsNow) if (!c.seated && (c.y > TERR + 1) === low) official(c.x, c.y, c.pose, s.t, c.flip, c.id);
    }
    // Káva or baklava on its way to an official (from Kellyn's tray, or from Kladis), one the room never took flying back
    // to where it came from, and a piece taken flying back onto the pile.
    function drawFlights() {
      const kladis = [castX(Math.max(0, (sc.cast || []).indexOf('kladis'))), PILE - 40], from = (by) => (two() && by === 'kel' ? [KELX + 6, PILE - 22] : kladis);
      const thing = (what, x, y) => { if (what === 'baklava') pix(BAKL, x - 6, y - 5); else { rect(Math.round(x) - 1, Math.round(y) - 2, 3, 2, '#FFFFFF'); rect(Math.round(x) - 1, Math.round(y) - 2, 3, 1, '#4A2E1E'); rect(Math.round(x) - 2, Math.round(y), 5, 1, '#F4F7FA'); } };
      s.cups = s.cups.filter((q) => s.t - q.at < 0.45);
      for (const q of s.cups) {
        const c = s.copsNow.find((o) => o.id === q.id); if (!c) continue;
        const u = (s.t - q.at) / 0.45, f = from(q.by), ty = c.seated ? c.y - 30 : c.y - 40;
        thing(q.what, f[0] + (c.x - f[0]) * u, f[1] + (ty - f[1]) * u - Math.sin(u * Math.PI) * 24);
      }
      s.backs = s.backs.filter((q) => s.t - q.at < 0.6);
      for (const q of s.backs) {
        const u = (s.t - q.at) / 0.6, f = from(q.by);
        thing(q.what, q.x + (f[0] - q.x) * u, q.y + (f[1] - q.y) * u - Math.sin(u * Math.PI) * 18);
      }
      const yk = s.yank;
      if (yk && P) {
        const u = (s.t - yk.at) / 0.8, i = clamp(yk.i, 1, P.length);
        if (u >= 1) { if (!yk.dusted) { yk.dusted = true; dust(STACK, PILE - 6, 4, ['#E9E2D6', '#CFC6B8']); } if (u > 1.5) s.yank = null; }
        else {
          const x = part(i)[1] + (STACK - part(i)[1]) * u, y = footY(i) - tall(i) / 2 + (PILE - 8 - footY(i) + tall(i) / 2) * u - Math.sin(u * Math.PI) * 30;
          ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(u * Math.PI * 3); piece(part(i)[0], 0, Math.round(tall(i) * (1 - u * 0.5) / 2), 1 - u * 0.5, s.t); ctx.restore();
        }
      }
    }
    // The screws still in the piece being unscrewed (the newest), one fewer at each bang: in front of whoever stands
    // there, so they are seen, unless one of the grown-ups stands in front of that piece (`screwsBehind`: then they are
    // drawn with the pieces, hidden behind him as the piece is, and none pop off over his head).
    const screwsBehind = (i = live.floors.length - 1) => {
      if (!P || i < 1) return false;
      const j = Math.min(i, P.length), x = part(j)[1], y = footY(j) - tall(j) / 2;
      return y > GY - 60 && (sc.cast || []).some((id, k) => Math.abs(castX(k) - x) <= 8);
    };
    function drawScrews() {
      const i = live.floors.length - 1;
      if (!s.screws || !P || i < 1) return;
      const j = Math.min(i, P.length), [w, h] = PIECE[part(j)[0]], flat = w >= h, d = flat && w < 12 ? 3 : 4;
      const x0 = part(j)[1] - 1 + (Math.floor(s.t * 20) % 2 ? 1 : -1), y0 = footY(j) - Math.floor(h / 2) - 1;
      for (let k = 0; k < s.screws; k++) { const x = flat ? x0 + (k - 1) * d : x0, y = flat ? y0 : y0 + (k - 1) * d; rect(x, y, 2, 2, '#B8C0CC'); rect(x + 1, y + 1, 1, 1, '#5B6270'); }   // a screw head with its slot
    }
    // Over everything: the screws (see above), a bubble over each official who wants something (what, and how long he
    // still waits; blinking red while he unscrews; placed in copsUpdate), and on the phone that serves, a hand pointing at
    // the most urgent one (for Kellyn always; for Kendrick once it gets close: he reaches up, unscrews or waits, or the
    // cup at the table is half gone).
    function drawWants() {
      if (!screwsBehind()) drawScrews();
      for (const c of s.bubbles || []) wantBubble(c.tipX, c.tipY, c.want, c.frac, !c.seated && c.sub === 'take', s.t);   // (the most urgent last, on top)
      const u = !s.over && serves() ? urgent() : null;
      if (!u) return;
      const kel = (two() && who === 'kel') || (!two() && modeOf() === 'kel');
      if (kel || u.hold || u.sub === 'reach' || u.sub === 'take' || (u.seated && u.frac < 0.5)) pointHand(u.seated ? u.x : Math.min(180, u.x), u.y - (u.seated ? 24 : 30), u.sub === 'take' ? s.t * 2 : s.t, true);
    }
    // Snow falling on Jáchymov.
    function snow() {
      for (let k = 0; k < 20; k++) {
        const x = Math.round((((k * 53 + Math.sin(s.t + k) * 6) % W) + W) % W), y = Math.round((k * 37 + s.t * (14 + (k % 4) * 4)) % H);
        if (k % 3) rect(x, y, 1, 1, '#FFFFFF'); else { rect(x - 1, y, 3, 1, '#FFFFFF'); rect(x, y - 1, 1, 3, '#FFFFFF'); }
      }
    }
    return {
      s, kind: 'tower',
      peek: () => ({ steers: steers(), drops: drops(), crane: crane(), hook: hook(), top: top(), busy: busy(), floors: live.floors.length, need: live.need, holding: holding(), stack: STACK,
        lit: lit(), amp: s.amp, slack: slack(), wind: wind(), state: s.state, tip: view.tip.textContent, lives: live.lives, check: live.check,
        ...(CREW ? { slot: live.floors.length, serves: serves(), taken: live.taken | 0, served: live.served | 0, ate: live.ate | 0, helped: live.helped | 0, helping: helping(), screws: s.screws,
          cops: s.copsNow.map(({ id, ph, sub, x, y, left, coming, want, seated, ate, hold, frac }) => ({ id, ph, sub, x, y, left, coming, want, seated, ate, hold, frac })) } : {}) }),
      steerTo: (x) => { s.target = x; },
      sync(n) {
        if (n.lifts !== s.lifts) {                                                   // a storey picked up: on this phone already, or now
          s.lifts = n.lifts;
          if (s.pend && s.pend.k === 'pick') s.pend = null; else { s.liftAt = s.t; s.grabbed = false; beep(300, 400); if (s.t - s.pressAt > 0.6) s.pressAt = s.t; }   // she slammed her button
        }
        if (n.last && n.last.n !== s.seen) {                                         // a storey let go
          s.seen = n.last.n;
          if (s.pend && s.pend.k === 'drop' && s.fall && !s.fall.sure) {             // this phone's own: the room has the last word
            Object.assign(s.fall, { ok: n.last.ok, perfect: n.last.perfect, back: !!n.last.back, x: n.last.x, sure: true });
            heartBack(s.fall);
          } else { s.openAt = s.t; beep(330); fall(n.last, true); if (s.t - s.pressAt > 0.6) s.pressAt = s.t; }   // the other phone let it go
          if (s.pend && s.pend.k === 'drop') s.pend = null;
        }
        if (!steers() && Net.now() - s.fxAt > 300) s.mateCrane = n.crane;             // the room hears the crane less often than the phone does
        if (CREW) copSync(n);
        live = n; paint();
        if (CREW && s.ran) copsUpdate(0);                                            // a tap before the next frame goes by what the room says now (no serve to one just served)
      },
      fx(m) {
        if (m.k === 'crane' && !steers()) { s.mateCrane = m.x; s.fxAt = Net.now(); }
        if (m.k === 'no') { s.noAt = s.t; s.noPoint = !!m.p; }                         // she could not: she shakes her head (and points at him) here too
      },
      over(won) {
        s.over = true; s.lost = !won; s.overAt = s.t; s.lit = false; paint(); keys.mark('drop', false); keys.mark('coffee', false); if (CREW) s.pours = {};
        const [a, b] = (cfg.say && cfg.say.won) || ['Dům stojí!', 'Sydney má nový mrakodrap.'];
        view.end(won, won ? a : 'Spadlo to.', won ? b : live.check ? (P ? T.from(live.check) : `Stavíte dál od ${live.check}. patra.`) : 'Zkuste to ještě jednou.');
      },
      down(x, y) {
        if (s.over || y < 22) return;
        const hit = serves() && copHit(x, y); if (hit) return coffee(hit.id);        // at the pergola: a tap on an official gives him káva or baklava
        if (CREW && !two() && x >= 172) {                                            // alone, right of where the crane can go: the most urgent one standing there (on the steps)
          const near = (s.copsNow || []).filter((c) => c.want && !c.seated && c.x >= 160), r = mostUrgent(near.filter((c) => !pending(c))) || mostUrgent(near);
          if (r) return coffee(r.id);
        }
        if (serves() && !steers()) return coffee();                                  // Kellyn there: a tap anywhere serves the most urgent one
        if (drops() && !steers()) return hookIt();                                   // Kellyn: a tap anywhere works the hook
        if (steers()) { s.target = x; s.pointAt = s.t; s.pointX = x; }               // Kendrick: the crane heads for the finger (he points at it)
      },
      move(x, y) { if (!s.over && steers()) s.target = x; },
      update(dt) {
        s.t = clock(live);
        if (CREW) { copsUpdate(dt); s.ran = true; }
        if (!s.over) {
          // the crane speeds up and slows down rather than jumping: it heads for the finger (or the end of the arm, while an arrow is held)
          if (steers()) {
            const want = s.target === null ? 0 : clamp((s.target - s.crane) * 6, -110, 110);
            s.cv += (want - s.cv) * Math.min(1, dt * (s.target === null ? 20 : 10));   // let go: it brakes, rolling on a few pixels
            if (Math.abs(s.cv) > 0.3) steer(s.crane + s.cv * dt); else s.cv = 0;
            if ((s.crane <= 12 && s.cv < 0) || (s.crane >= 168 && s.cv > 0)) s.cv = 0;
            if (s.target !== null && Math.abs(s.target - s.crane) < 0.5 && Math.abs(s.cv) < 4) s.target = null;
            tellCrane();                                                               // where it stopped, if not told yet
          } else s.cx += (s.mateCrane - s.cx) * Math.min(1, dt * 14);                // the partner's crane, smoothed between messages
          // the swing: driving pumps it up, standing still lets it calm down; the load trails a moving crane and swings past when it stops
          const c = crane(), v = dt > 0 ? (c - s.px) / dt : 0; s.px = c;
          s.v += (v - s.v) * Math.min(1, dt * 12);
          const speed = Math.abs(s.v);
          if (speed > 8) s.amp = Math.min(1, s.amp + dt * speed / 110 * 0.9);
          else s.amp = CALM + (s.amp - CALM) * Math.exp(-dt / 1.6);
          s.lagV += ((-s.v * 0.1 - s.lag) * 40 - s.lagV * 6) * dt; s.lag += s.lagV * dt;
          if (s.pend && s.t - s.pend.at > 1.5) s.pend = null;                        // the room never took it: go by what it says
          // Kendrick at the remote drives while an arrow is held or the crane heads for a finger; on the other phone,
          // while the partner's crane is seen moving (the last pixel or so it rolls in by itself, not driven)
          // (rolled a pixel past the finger counts as there: he does not turn round for the crane settling back; a slow
          // drag drives too, the crane a little behind the finger and going its way)
          const err = s.target === null ? 0 : clamp(s.target, 12, 168) - s.crane;
          const rolling = s.target === null || (s.driving ? err * s.dir <= 0 || (Math.abs(err) < 1.5 && Math.abs(s.cv) < 5)
            : Math.abs(err) < 4 && !(Math.abs(err) >= 2 && err * s.cv > 0 && Math.abs(s.cv) > 8));
          const go = steers() ? s.arrow || (rolling ? 0 : Math.sign(err) || s.dir) : Math.abs(s.v) > (s.driving ? 5 : 8) ? Math.sign(s.v) : 0;
          if (go && !s.driving) { s.driving = true; s.driveAt = s.t; }
          if (!go && s.driving) { s.driving = false; s.relAt = s.t; }
          if (go) s.dir = go;
          // the hook's button: Zvedni over the pile, Pusť! with a storey; green when it is the moment (and so is the one
          // in the picture, on both phones)
          const g = s.lit = lit();
          if (drops()) {
            keys.label('drop', holding() ? 'Pusť!' : 'Zvedni'); keys.mark('drop', g);
            if (g && holding()) { s.litLast = s.t; s.litX = hook(); }
          }
          // what to do now, as a tip: right away while they learn (the first two storeys), later only when it takes long
          const state = busy() || done() ? 'busy' : !holding() ? (overStack() ? 'pick' : 'fetch') : overHouse() ? 'aim' : 'bring';
          if (state !== s.state) { s.state = state; s.stateAt = s.t; }
          if (s.saidIn && s.saidIn !== state && s.t - s.saidAt > 1.2) s.saidUntil = 0;     // sorted out: gone, but not before it can be read
          let tip = '';
          if (CREW) {
            // the káva key: green while someone wants something who has no serve on its way, with the picture of what the
            // most urgent one wants; with two, Kendrick's opens the moment Kellyn has served nobody for a while and somebody
            // wants something (he is told so once), and stays open till she serves again; never once all have gone home
            if (two() && who === 'ken') s.helpOpen = fallback() && !(live.cops || []).every((c) => c.ph === 'done') && (s.helpOpen || helping());
            const u = urgent(), on = two() && who === 'ken' ? !!s.helpOpen : serves(), pic = u && u.want === 'baklava' ? 'baklava' : 'kava';
            if (on !== s.keyOn) { s.keyOn = on; keys.show('coffee', on); if (on && two() && who === 'ken' && !s.helpSaid) { s.helpSaid = true; say(T.help(), 3.5); } }
            keys.mark('coffee', on && !!u);
            if (pic !== s.keyPic) { s.keyPic = pic; keys.pic('coffee', picCanvas(pic === 'baklava' ? BAKL : KAVA)); }
            // this phone's own serve the room never took (he had just taken a piece, or got up): it flies back, she shrugs
            for (const id of Object.keys(s.pours)) {
              const q = s.pours[id]; if (s.t - q.at <= 2) continue;
              const m = s.mem[id]; s.backs.push({ id: +id, at: s.t, what: q.what, by: who, x: m ? m.x : W - 20, y: m ? m.y - 40 : TERR - 40 }); delete s.pours[id]; s.shrugAt = s.t;
            }
          }
          if (s.t < s.saidUntil) tip = s.said;
          else if (role() === 'serve') tip = s.copsNow.some((c) => c.want === 'kava') ? T.come.serve : s.copsNow.some((c) => c.want === 'baklava') ? T.eat.serve : '';   // Kellyn at the café
          else if (state !== 'busy' && s.t > 0.5) {
            const learning = built() < 2, wait = s.t - s.stateAt;
            const due = state !== 'aim' ? wait > (learning ? 0.4 : 6) : role() === 'drive' ? s.amp > 0.62 && wait > 1.5 : wait > (learning ? 1.2 : 5);
            if (due) tip = tipFor(state);
          }
          if (view.tip.textContent !== tip) view.tip.textContent = tip;
        }
        // the storey in the air: has it landed, or gone past the house?
        const f = s.fall;
        if (f) {
          const u = s.t - f.at, y = f.from + 0.5 * G * u * u, land = footY(f.i);
          if (f.ok && !f.landed && y >= land) { f.landed = true; f.landAt = s.t; landed(f); }
          if (!f.ok && !f.passed && y >= land) { f.passed = true; f.passAt = s.t; missed(f); }
          if (u > 2.2) s.fall = null;
        }
        // the lift: the hook reaches the pile (a clunk), then it comes up with a storey that starts to swing
        if (!s.grabbed && s.t - s.liftAt >= LIFT * 0.4) {
          s.grabbed = true; beep(140); s.amp = Math.max(s.amp, 0.65); s.clunkAt = s.t;
          dust(STACK, (P ? boardsTop(live.need - live.floors.length) : pileY(Math.max(0, Math.min(3, live.need - live.floors.length) - 1)) - SH * 0.8) - Math.round(s.cam), 4, ['#E9E2D6', '#CFC6B8']);
        }
        for (const b of s.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 90 * dt; }
        s.bits = s.bits.filter((b) => s.t - b.at < b.life);
        const want = P ? 0 : Math.max(0, shown() * SH - (GY - 170));                // the camera rises with the house, easing in (the pergola is low: no need)
        s.cam += (want - s.cam) * Math.min(1, dt * 3);
        paint();
      },
      draw() {
        const shake = s.t - s.shake < 0.3 ? Math.round(Math.sin(s.t * 70) * 2) : 0;
        ctx.save(); ctx.translate(shake, 0);
        const cam = Math.round(s.cam), img = K.picture(sc.bg), back = Math.round(cam * 0.5);
        if (img) { ctx.drawImage(img, 0, back); if (back > 0) ctx.drawImage(img, 0, 0, W, 1, 0, 0, W, back + 1); }   // the sky stretches up as the camera rises
        else K.background(sc.bg, 0, place.look);
        const sy = (y) => y + cam, n = live.need, f = s.fall, ft = f ? s.t - f.at : 0;
        const dip = s.t - s.bump < 0.12 ? 1 : 0;                                    // a landing pushes the house down a pixel
        if (CREW) drawCafe();                                                       // the café, under the pergola
        // the house so far (a storey still in the air is drawn by its fall; one that has landed here but not yet in the room's list, from the fall)
        const xs = live.floors.slice(), danger = CREW && s.copsNow.some((c) => c.coming && c.sub === 'take');   // (the newest piece trembles while an official unscrews it)
        if (f && f.ok && f.landed && f.i >= xs.length) xs[f.i] = f.x;
        xs.forEach((x, i) => {
          if (f && f.ok && f.i === i && !f.landed) return;
          const settle = f && f.ok && f.i === i && s.t - f.landAt < 0.16 ? (s.t - f.landAt < 0.08 ? 2 : 1) : 0;   // it sinks in a little and comes back up
          if (P) { if (i > 0) piece(part(i)[0], part(i)[1], sy(footY(i)) + dip + settle, 1, s.t, danger && i === xs.length - 1); return; }   // the terrace itself is in the picture
          if (K.has('storeys', pose(i, n))) K.figure('storeys', x, sy(GY - i * SH) + dip + settle, pose(i, n), 0, false);
          else { rect(x - SW / 2, sy(GY - (i + 1) * SH), SW, SH, INK); rect(x - SW / 2 + 1, sy(GY - (i + 1) * SH) + 1, SW - 2, SH - 2, '#E6CFA0'); }
        });
        if (CREW && screwsBehind()) drawScrews();                                  // (behind Fadi, with its piece)
        // a white flash round a storey that landed perfectly
        if (f && f.ok && f.perfect && f.landed && s.t - f.landAt < 0.18) {
          const w = wide(f.i), h = tall(f.i), x = Math.round(spot(f.i, f.x)) - Math.floor(w / 2), y = sy(footY(f.i) - h);
          rect(x - 1, y - 1, w + 2, 1, '#FFFFFF'); rect(x - 1, y + h, w + 2, 1, '#FFFFFF'); rect(x - 1, y, 1, h, '#FFFFFF'); rect(x + w, y, 1, h, '#FFFFFF');
        }
        // a flag every few storeys: where a lost game goes on from (it pops up when it is reached)
        for (const k of flags()) {
          if (k >= xs.length || (f && f.ok && f.i === k && !f.landed)) continue;
          const grow = k === s.flagK ? clamp((s.t - s.flagAt) / 0.3, 0, 1) : 1;
          const px = Math.round(spot(k, xs[k])) + Math.floor(wide(k) / 2) - 2, py = sy(footY(k)) - tall(k) + dip, h = Math.round(14 * easeOut(grow));
          rect(px, py - h + 4, 1, h, '#5A4A40');
          if (h > 8) { const wave = Math.floor(s.t * 4) % 2; rect(px + 1, py - h + 4, 6, 4, '#CC2233'); rect(px + 1, py - h + 5, 6 - wave, 1, '#E8505E'); rect(px + 7 - wave, py - h + 4 + wave, 1, 4 - 2 * wave, '#CC2233'); }
        }
        // the pile of storeys waiting, as many as are still to come (up to three), on its platform; under a raised one the
        // hoist's mast, down to the ground (or out of the picture)
        const left = live.need - live.floors.length - (holding() ? 1 : 0) - (f && f.ok && !f.sure && f.i >= live.floors.length ? 1 : 0);
        const lifting = s.t - s.liftAt < LIFT, pileN = Math.min(P ? 5 : 3, left + (lifting && !s.grabbed ? 1 : 0)), ground = Math.min(H, sy(GY + 2));
        if (ground > PILE + 2) {
          rect(STACK - 12, PILE + 2, 1, ground - PILE - 2, '#B8860B'); rect(STACK + 11, PILE + 2, 1, ground - PILE - 2, '#B8860B');
          for (let y = PILE + 6; y < ground; y += 6) rect(STACK - 11, y, 22, 1, '#F2C94C');
        }
        // the deck runs on to where the two of them stand (so they ride up with the pile), on a strut once it is raised
        if (ground > PILE + 16) line(STACK + 11, PILE + 16, KX + 16, PILE + 2, '#B8860B');
        rect(STACK - 15, PILE - 1, DECK - STACK + 16, 3, INK); rect(STACK - 14, PILE - 1, DECK - STACK + 14, 1, '#F2C94C');
        if (P) {                                                                    // the pergola's timber: boards (with the lights or the sign on top, when that is next)
          const nb = planks(pileN), next = live.floors.length + (holding() && !(lifting && !s.grabbed) ? 1 : 0) + (f && f.ok && !f.sure && f.i >= live.floors.length ? 1 : 0);
          for (let k = 0; k < nb; k++) { const y = PILE - 4 - k * 4; rect(STACK - 12, y, 24, 3, INK); rect(STACK - 11, y, 22, 2, WOOD[0]); rect(STACK - 11, y, 22, 1, WOOD[1]); }
          if (nb) rect(STACK - 10, boardsTop(pileN), 20, 1, '#F4F8FC');
          if (nb && next <= P.length && (part(next)[0] === 'lights' || part(next)[0] === 'sign')) piece(part(next)[0], STACK, boardsTop(pileN), 0.5, s.t);
        } else for (let k = 0; k < pileN; k++) if (K.has('storeys', 'floor')) K.figure('storeys', STACK, pileY(k), POSES[(live.floors.length + k + 1) % 3], 0, false, 0.4);
        // Sami and Žofia watch from the quay (at the bottom of the picture once it has gone down out of it), turning to
        // us and back now and then: Sami jumps for joy at a perfect storey, Žofia at a flag, and gasps at one that falls
        const gy = Math.min(sy(GY + 4), H - 2), party = s.over ? !s.lost : s.roof;
        (sc.cast || []).forEach((id, i) => {
          let pose = Math.floor((s.t + i * 1.3) / (3 + i * 0.6)) % 2 ? 'front' : 'three', dy = 0;
          if (s.over && s.lost) { pose = id === 'zofia' ? 'act' : 'three'; dy = id === 'zofia' ? 0 : 1; }
          else if (party) pose = Math.floor(s.t * 2.5 + i) % 2 ? 'joy' : 'cheer';
          else if (id === 'sami' && s.t - s.joyAt < 0.5) pose = 'joy';
          else if (id === 'zofia' && s.t - s.shake < 0.6) pose = 'act';
          else if (id === 'zofia' && s.t - s.flagAt < 0.6) pose = 'joy';
          // at the pergola: Fadi jumps for joy at a perfect piece (and when the officials all go home) and whistles,
          // looking away, while an official is at one; Kladis is glad of each káva and baklava (alone, or when Kendrick
          // serves with two, she hands it over), and gasps at a fall
          else if (CREW && id === 'fadi' && s.t - s.joyAt < 0.5) pose = 'joy';
          else if (CREW && id === 'fadi' && s.copsNow.some((c) => c.coming && c.sub !== 'walk')) pose = 'back';
          else if (CREW && id === 'kladis' && s.t - s.sitAt < 0.6) pose = 'joy';
          else if (CREW && id === 'kladis' && (s.t - s.shake < 0.6 || (!two() && s.t - s.pourAt < 0.4) || s.t - s.helpAt < 0.4)) pose = 'act';
          K.figure(id, castX(i), gy + dy, pose, s.t, true);
        });
        if (CREW) drawCops(false);                                                  // the officials on the terrace: in front of the grown-ups, behind the kids
        const hookX = holding() ? hook() : crane();                                              // they turn to look at it
        (two() ? ['kel', 'ken'] : [who]).map((w) => kid(w, hookX)).forEach((hands) => hands && hands());   // he is in front: his arm pointing her way stays seen
        if (CREW) { drawCops(true); drawFlights(); }                                              // those on the steps (in front), cups on their way, a piece taken flying back
        const wnd = wind();
        if (Math.abs(wnd) > 1) for (let k = 0; k < 7; k++) {                                      // the wind, as streaks blowing across the sky
          const dir = Math.sign(Math.cos(s.t * 0.35 + 1)) || 1, sp = 40 + Math.abs(wnd) * 6, y = 44 + ((k * 37) % 150);
          const x = ((k * 53 + dir * s.t * sp) % (W + 40) + W + 40) % (W + 40) - 20;
          rect(Math.round(x), y, 14, 1, 'rgba(255,255,255,.7)'); rect(Math.round(x) + (dir > 0 ? -6 : 14), y + 2, 6, 1, 'rgba(255,255,255,.5)');
        }
        // the crane: only its arm across the top (the mast is out of the picture), the cabin, the trolley, the cable and the hook
        rect(4, JIB, 188, 5, '#B8860B'); rect(4, JIB + 1, 188, 1, '#F2C94C'); for (let x = 6; x < 190; x += 6) rect(x, JIB + 2, 1, 2, '#F2C94C');
        rect(172, JIB - 9, 18, 9, '#B8860B'); rect(174, JIB - 7, 7, 5, '#BFE3F2');                    // the cabin
        const knock = s.t - s.knock < 0.15 ? 1 : 0, c = Math.round(crane()) + (s.crane >= 168 ? -knock : knock);
        const held = holding() && !lifting, aiming = held && !busy() && !s.over;
        // where the crane should go next: a yellow arrow on the arm, and little marks running along it towards there
        const goal = held ? Math.round(top() - wnd) : STACK;
        if (!s.over && !busy() && !done() && Math.abs(goal - c) > (held ? 4 : 8)) {
          const bob = Math.floor(s.t * 4) % 2;
          for (let k = 0; k < 5; k++) { rect(goal - 5 + k, JIB - 8 - bob + k, 11 - 2 * k, 1, '#FFD43A'); rect(goal - 6 + k, JIB - 8 - bob + k, 1, 1, INK); rect(goal + 5 - k, JIB - 8 - bob + k, 1, 1, INK); }
          rect(goal - 6, JIB - 9 - bob, 13, 1, INK);
          const dir = Math.sign(goal - c), run = (s.t * 30) % 8;
          for (let x = c + dir * (8 + run); dir > 0 ? x < goal - 4 : x > goal + 4; x += dir * 8) rect(Math.round(x), JIB + 2, 2, 2, '#FFFFFF');
        }
        // fetching: the hook goes down to the pile (eased), takes a storey and brings it up; the storey starts to swing
        const base = JIB + CABLE, u = lifting ? (s.t - s.liftAt) / LIFT : -1;
        const pileTop = P ? boardsTop(left + 1) - tall(live.floors.length) * 0.8 - HANG : pileY(Math.max(0, Math.min(3, left + 1) - 1)) - SH * 0.8 - HANG;
        let hx = c + s.lag * 0.5, hy = base, load = false, size = 0.5;
        if (lifting) {
          if (u < 0.4) hy = base + (pileTop - base) * easeInOut(u / 0.4);
          else if (u < 0.52) hy = pileTop;
          else { const k = (u - 0.52) / 0.48, e = easeOut(k); hy = pileTop + (base - pileTop) * e; hx = c + (hook() - c) * k * k; size = k < 0.15 ? 0.4 : k < 0.3 ? 0.45 : 0.5; }
          load = u >= 0.4;
          if (u >= 0.4 && u < 0.52) size = 0.4;
        } else if (held) { hx = hook(); load = true; }
        if (!lifting && s.t - s.liftAt < LIFT + 0.25) hy += Math.round(Math.sin((s.t - s.liftAt - LIFT) / 0.25 * Math.PI) * 2);   // the rope gives a little at the top
        hx = Math.round(hx); hy = Math.round(hy);
        rect(c - 5, JIB + 5, 10, 3, INK);                                                      // the trolley, its wheels turning as it goes
        if (Math.abs(s.v) > 8) { const w = Math.floor(s.t * 12) % 2; rect(c - 4 + w, JIB + 5, 1, 1, '#F2C94C'); rect(c + 2 + w, JIB + 5, 1, 1, '#F2C94C'); }
        line(c, JIB + 8, hx, hy - 3, '#46536A');                                               // the cable
        rect(hx - 2, hy - 3, 5, 3, '#F2C94C'); rect(hx - 2, hy - 3, 5, 1, '#B8860B');          // the hook block
        const open = s.t - s.openAt < 0.25;                                                     // letting go: the hook opens
        rect(hx, hy, 1, 2, INK);
        if (open) { rect(hx - 2, hy + 2, 2, 1, INK); rect(hx + 1, hy + 2, 2, 1, INK); } else { rect(hx - 1, hy + 2, 3, 1, INK); rect(hx - 2, hy + 1, 1, 1, INK); }
        if (load) {
          const i = live.floors.length + (f && f.ok && !f.sure && f.i >= live.floors.length ? 1 : 0), py = hy + HANG;
          if (P) { const j = Math.min(i, P.length), kk = size / 0.5, hw = Math.min(15, Math.round(wide(j) / 2)); line(hx, hy + 2, hx - hw, py, '#46536A'); line(hx, hy + 2, hx + hw, py, '#46536A'); piece(part(j)[0], hx, py + tall(j) * kk, kk, s.t); }
          else {
          line(hx, hy + 2, hx - 15, py, '#46536A'); line(hx, hy + 2, hx + 15, py, '#46536A');   // the slings
          if (K.has('storeys', pose(i, n))) K.figure('storeys', hx, py + SH * size * 2, pose(i, n), 0, false, size);
          }
        }
        // aiming: the strip on top of the house where it has to land, and a line straight down from the storey (green: let go now)
        if (aiming) {
          const ty = sy(footY(live.floors.length)), g = lit(), sl = Math.round(slack()), tx = Math.round(top());
          rect(tx - sl, ty - 1, sl * 2 + 1, 1, g ? '#7CE07C' : 'rgba(255,248,231,.45)');
          for (let y = hy + HANG + tall(live.floors.length) + 3; y < ty - 3; y += 5) rect(hx, y, 1, 3, g ? 'rgba(124,224,124,.9)' : 'rgba(255,248,231,.35)');
          rect(hx - 2, ty - 3, 5, 1, g ? '#7CE07C' : 'rgba(255,248,231,.6)');
        }
        if (!held && !lifting && !s.over && !busy() && !done()) for (let y = JIB + 10; y < (P ? boardsTop(pileN) - 4 : pileY(Math.max(0, pileN - 1)) - SH); y += 7) rect(STACK, y, 1, 3, 'rgba(255,212,58,.55)');   // where to fetch the next one
        // a storey on its way down: onto the house, or past it and off the screen
        if (f && (!f.landed || !f.ok)) {
          const i = f.i, land = footY(i), yy = f.from + 0.5 * G * ft * ft;
          const past = f.passed ? s.t - f.passAt : 0, side = Math.sign(f.x - top()) || 1, reach = Math.min(1, ft / Math.sqrt(Math.max(1, 2 * (land - f.from) / G)));
          const x = f.x0 + ((P && f.ok ? spot(i) : f.x) - f.x0) * easeOut(reach) + (f.passed ? side * (40 * past + 60 * past * past) : 0);   // (a pergola piece glides into its slot)
          if (f.ok || sy(yy) < H + SH * 2) {
            if (P) piece(part(i)[0], Math.round(x), Math.round(sy(Math.min(yy, f.ok ? land : yy))), 1, s.t);
            else K.figure('storeys', Math.round(x), Math.round(sy(Math.min(yy, f.ok ? land : yy))), pose(i, n), 0, false);
          }
        }
        for (const b of s.bits) rect(Math.round(b.x), Math.round(sy(b.y)), 2, 2, b.c);         // dust and sparkles
        if (P) snow();
        if (CREW) drawWants();                                                                    // the officials' bubbles and the pointing hand, over everything
        ctx.restore();
      },
    };
  }

  // Moving in (Byt). The flat is seen like a dollhouse: the bedroom above, the living room below. What was found on the
  // kerb waits in a heap on a moving blanket along the bottom. Take a piece and it hops up above the finger and grows to
  // its real size; its place lights up (a faint dashed silhouette of it, with an arrow over it), and near it the piece
  // is drawn in: let go and it drops into place with a thud and a puff of dust. Let go anywhere else and it slides back
  // to the heap. A tap turns a piece round: the bed and the plant must face the way their silhouettes do (left at their
  // place the wrong way round, they wait there for a tap). The rug goes down first, for the sofa and the table to stand
  // on. All the while the sun goes down in the windows and the rooms grow dim; the lamp, once it stands, lights the
  // living room. Everything in before night: the lights come on, and Sami and Žofia come in.
  // With two, both drag at once, each on their own phone. A piece one of them holds has their colour on both phones and
  // the other cannot take it; where it is being dragged is sent over a few times a second. The room says what counts.
  // Nobody keeps a piece for long: held still for 8 s (a resting finger), or with two for 20 s, it trembles and goes home.
  // Sklep (Babi Monika's cellar) is played the same way, with its own pieces (`sheet`), no evening but the vánočka
  // baking upstairs, the light on a timer switch (`light`) and, at the end, the one shut in walking out (`rescue`).
  const FLAT = {
    COL: { ken: '#3E7BD6', kel: '#F0448F' },                                                   // Kendrick blue, Kellyn pink
    // a level's own sheet for its pieces (flat.sheet: the cellar's); Byt's come from the furniture and kerb sheets
    own: Object.fromEntries(places.flatMap((p) => p.scenes).filter((x) => x.play === 'flat' && x.flat && x.flat.sheet).flatMap((x) => x.flat.places.map(([k]) => [k, x.flat.sheet]))),
    look: (k, placed) => (FLAT.own[k] ? [FLAT.own[k], k] : k === 'rugroll' ? (placed ? ['kerb', 'rug'] : ['furniture', 'rugroll']) : k === 'bed' ? ['kerb', 'bed'] : ['furniture', k]),
    size(k, placed) { const [a, b] = FLAT.look(k, placed), sp = K.sprites[a]; return (sp && sp.sizes && sp.sizes[b]) || [60, 60]; },
    // a piece with its feet at (x, y): f < 0 turns it round, sx and sy squash it (a thud, a turn half done)
    draw(k, placed, x, y, size, f, sx = 1, sy = 1) {
      const [sheet, pose] = FLAT.look(k, placed); if (!K.has(sheet, pose)) return;
      ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale((f < 0 ? -1 : 1) * sx, sy); K.figure(sheet, 0, 0, pose, 0, false, size); ctx.restore();
    },
    // how big a piece is drawn: a place's size above 1 is its height in game pixels (the cellar's, whatever its
    // picture), below 1 a share of its picture (Byt's)
    fit: (p) => (p.size > 1 ? p.size / FLAT.size(p.k, true)[1] : p.size),
    // the rug under everything, then what stands on another piece (z) in front of it, then from the back forward
    order: (a, b) => (b.k === 'rugroll') - (a.k === 'rugroll') || (a.z || 0) - (b.z || 0) || a.y - b.y,
    // everything in its place, as the flat stands once they have moved in (the rug first, then from the back forward)
    furnish(sc) {
      Room.course.flat(1, sc).pieces.sort(FLAT.order).forEach((p) => FLAT.draw(p.k, true, p.x, p.y, FLAT.fit(p), p.face || 1));
    },
    // The heap, on a moving blanket along the bottom: in the order the seed chose, each piece shrunk to fit a box of
    // 23 x 21 and packed from left to right, every other one a little further back.
    heap(L) {
      const N = L.pieces.length, small = L.pieces.map((p) => { const [w, h] = FLAT.size(p.k, false); return Math.min(23 / w, 21 / h); });
      const wide = (id) => FLAT.size(L.pieces[id].k, false)[0] * small[id];
      const gap = (184 - L.order.reduce((a, id) => a + wide(id), 0)) / (N - 1), heap = [];
      L.order.reduce((x, id, i) => { heap[id] = { x: x + wide(id) / 2, y: 283 - (i % 2 ? 0 : 3) }; return x + wide(id) + gap; }, 4);
      return { small, heap };
    },
    // what the heap lies on: Byt's moving blanket with two boxes, or a level's own (`mat`: the cellar's old canvas sheet)
    blanket(F) {
      const M = F.mat || ['#4C5772', '#76829F', '#3A4258', '#5E6B8C'];
      rect(3, 263, 186, 21, M[0]); rect(3, 263, 186, 1, M[1]); rect(3, 283, 186, 1, M[2]);
      for (let x = 6; x < 188; x += 7) for (let y = 266; y < 282; y += 5) rect(x + ((y / 5) % 2 ? 3 : 0), y, 2, 1, M[3]);
      if (!F.mat && K.has('kerb', 'box')) { K.figure('kerb', 46, 273, 'box', 0, false, 0.3); K.figure('kerb', 148, 274, 'box', 0, true, 0.28); }
    },
    // Someone shut in behind the door (`rescue`, `door` [x0, y0, x1, y1]): a hand waving in its slat window, quick and
    // with a "!" while they call out.
    wave(F, t, loud) {
      const [x0, y0, x1] = F.door, x = Math.round((x0 + x1) / 2 + Math.sin(t * (loud ? 14 : 4)) * 3), y = y0 + 14, SK = '#E8B58A';
      rect(x - 2, y, 4, 5, SK); rect(x - 2, y - 2, 1, 2, SK); rect(x, y - 3, 1, 3, SK); rect(x + 1, y - 2, 1, 2, SK); rect(x - 3, y + 1, 1, 2, SK);
      rect(x - 2, y + 5, 4, 2, '#7A4E8C');                                                      // a bit of her sleeve
      if (loud) { rect(x + 5, y - 12, 7, 9, '#FFF8E7'); rect(x + 8, y - 10, 1, 4, INK); rect(x + 8, y - 5, 1, 1, INK); }
    },
    // While the story is told (`pile`): the heap as it lies when the game starts, and the hand in the door.
    pile(sc, seed, t) {
      const L = Room.course.flat(seed, sc), { small, heap } = FLAT.heap(L);
      FLAT.blanket(sc.flat);
      L.pieces.forEach((p, id) => FLAT.draw(p.k, false, heap[id].x, heap[id].y, small[id], p.f));
      if (sc.flat.rescue) FLAT.wave(sc.flat, t, false);
    },
  };
  // a level's own pieces must not take a name of Byt's (its pieces would be drawn from the other sheet)
  console.assert(!places.flatMap((p) => p.scenes).some((x) => x.play === 'flat' && !(x.flat && x.flat.sheet) && x.flat.places.some(([k]) => FLAT.own[k])), 'a flat level reuses a piece name of another');
  // Little pictures drawn pixel by pixel: '#' ink, 'o' the fill colour.
  function bits(rows, x, y, fill) {
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') rect(Math.round(x) + i, Math.round(y) + j, 1, 1, row[i] === '#' ? INK : fill); });
  }
  const HAND = ['...##.......', '..#oo#......', '..#oo#......', '..#oo####...', '..#oo#oo####', '###oooooo#o#', '#o#oooooooo#', '#ooooooooo#.', '.#oooooooo#.', '..#ooooooo#.', '...#######..'];
  const TURN = ['#############', '#ooo#ooooooo#', '#oo##ooooooo#', '#o#########o#', '#oo##ooooooo#', '#ooo#ooooooo#', '#ooooooo#ooo#', '#ooooooo##oo#', '#o#########o#', '#ooooooo##oo#', '#ooooooo#ooo#', '#############'];
  const DOWN = ['#########', '#ooooooo#', '.#ooooo#.', '..#ooo#..', '...#o#...', '....#....'];

  function Flat(sc, place, sn) {
    const who = me(), L = Room.course.flat(sn.seed, sc), P = L.pieces.map((p) => ({ ...p, size: FLAT.fit(p) })), N = P.length, COL = FLAT.COL;
    const SNAP = 18, CARRY = 6, ROOMS = 142;                     // SNAP: how near its place a piece drops in; CARRY: the finger holds it this far above its feet
    const PANES = [[141, 16, 188, 100], [4, 148, 49, 226]];       // the window panes: the bedroom's on the right, the living room's on the left
    const LAMP = P.findIndex((p) => p.k === 'lamp');
    const F = sc.flat;
    const NAME = F.names || { rugroll: 'koberec' };                                           // "Nejdřív …"
    const FLATNAME = F.held || { bed: 'postel', sofa: 'gauč', shelf: 'knihovnu' };             // "Kendrick drží …"
    // A level's own ways (Byt sets none of them): the piece that always waits the wrong way round, the evening (or the
    // vánočka upstairs), the light on a timer switch, who is let out at the end, who comes in when it is lost, where
    // the two of them glance when time runs short, and the texts.
    const WRONG = F.wrong || 'bed', EVENING = F.evening !== false, LIGHT = F.light || null, RESCUE = F.rescue || null;
    const COMFORT = 'comfort' in F ? F.comfort : 'zofia', GLANCE = F.glance || [-1, 1];
    const SAY = { start: 'Táhni věci na svá místa.', dusk: 'Stmívá se!', lost: 'Setmělo se.', won: ['Nastěhováno!', 'Všechno je na svém místě.'], ...(F.say || {}) };
    const forUs = (x) => (Array.isArray(x) ? x[mateHere() ? 0 : 1] : x);                    // a text as [with two, alone] (the cellar's), or one for both

    const { small, heap } = FLAT.heap(L);                                                      // the heap on its blanket (see FLAT.heap)
    let live = sn;
    const s = { t: 0, over: false, lost: false, hold: null, quiet: 0, dust: [], rings: [], tipAt: 0, seenNo: sn.no ? sn.no.n : 0, keepAt: 0, sent: '', sentAt: 0, mate: null,
      finale: 0, lit: 0, lampAt: -9, pulse: { id: -1, at: -9 }, prefer: null, dusk: false, tick: 0, duskAt: -99, lostAt: 0,
      myLight: 0, dark: false, outs: 0, switchAt: -9, callAt: -9, freeSaid: false };      // the cellar: the light, as pressed here; her calls
    // Each piece as this phone shows it: where its feet are, how big, which way round, and when its little animations began.
    // `placed` and `park` are what this phone expects before the room has answered (the room has the last word). Back
    // in the game after a reload, what is already in (or waiting at its place) starts there, not in the heap.
    const V = P.map((p, id) => {
      const r = sn.pieces[id], there = r.done || !!r.rest;
      return { x: there ? p.x : heap[id].x, y: there ? p.y : heap[id].y, k: there ? p.size : small[id], f: r.f, lift: 0, placed: r.done, park: !!r.rest, pend: 0, back: false,
        at: { grab: -9, thud: -9, flip: -9, shake: -9, wob: -9, unroll: -9 } };
    });
    const view = stage(`<span class="dots"></span><span class="sky${F.clock ? ' ' + F.clock : ''}"><i></i></span>`, SAY.start);   // the cellar: the vánočka baking ('oven')
    view.tip.classList.add('up'); s.tipAt = 0.01;
    const dots = view.hud.querySelector('.dots'), sun = view.hud.querySelector('.sky i');
    dots.innerHTML = P.map(() => '<i></i>').join('');
    const say = (text) => { view.tip.textContent = text; s.tipAt = s.t || 0.01; };
    const q = (id) => live.pieces[id];
    const placed = (id) => V[id].placed;
    const ready = (id) => P[id].after < 0 || placed(P[id].after);
    // The cellar's light (flat.light): on until the room's time, or this phone's own press if the room has not heard it
    // yet; out, nothing new can be taken up. Never dark during a pause or once it is over.
    const lightTill = () => Math.max(live.lightTill || 0, s.myLight);
    const darkNow = () => !!LIGHT && !s.over && !live.paused && Net.now() > lightTill();
    const fits = (id, f) => !P[id].face || P[id].face === f;
    const mine = (id) => !!s.hold && s.hold.id === id;
    const theirs = (id) => !mine(id) && !placed(id) && hands(id).some((w) => w !== who);
    // With two, the heavy pieces (flat.heavy) are carried together, one end each: they come up off the floor only while
    // both hold them (the room's `by` and `with`); what one holds alone stays put, straining, and waits for the other.
    const heavy = (id) => mateHere() && (sc.flat.heavy || []).includes(P[id].k);
    const hands = (id) => [q(id).by, q(id).with].filter(Boolean);
    const lifted = (id) => !heavy(id) || hands(id).length > 1;
    const shared = (id) => mine(id) && heavy(id) && hands(id).includes(mate());
    const waiting = (id) => heavy(id) && !mine(id) && !placed(id) && hands(id).length === 1 && hands(id)[0] === mate();
    const parked = (id) => !placed(id) && !mine(id) && !theirs(id) && V[id].park;
    const home = (id) => (placed(id) || parked(id) ? { x: P[id].x, y: P[id].y, k: P[id].size } : { x: heap[id].x, y: heap[id].y, k: small[id] });
    const pulse = (id) => { s.pulse = { id, at: s.t }; };
    const done = () => V.filter((v) => v.placed).length;
    // Where the piece in hand is headed: under the finger once it has hopped up, drawn in when close to its place. The
    // piece on screen eases after it, so letting go (and the green "drop it here") is judged by the finger, never by
    // a piece still catching up after a quick flick.
    function aim(h, hop = clamp((s.t - h.at) / 0.18, 0, 1)) {
      const p = P[h.id], x = h.fx + h.ox * (1 - hop), y = h.fy + h.oy * (1 - hop) + CARRY * hop;
      const pull = ready(h.id) ? clamp(1 - Math.hypot(x - p.x, y - p.y) / (SNAP * 1.6), 0, 1) * 0.6 : 0;
      return { x: x + (p.x - x) * pull, y: y + (p.y - y) * pull };
    }
    // Carried together: halfway between where each of the two fingers would take it (the partner's comes with 'move').
    function joint(h, hop) { const a = aim(h, hop); return heavy(h.id) && s.mate && s.mate.id === h.id ? { x: (a.x + s.mate.x) / 2, y: (a.y + s.mate.y) / 2 } : a; }
    const close = (h) => { const a = joint(h, 1); return Math.hypot(a.x - P[h.id].x, a.y - P[h.id].y) <= SNAP; };
    // Held without moving for a while (a resting finger), or kept from the partner for long: soon it goes home.
    const STILL = 8, LONG = 20;
    const still = (h) => (heavy(h.id) && !lifted(h.id) ? STILL + 6 : STILL);                         // one end of a heavy one: longer, to wait for the other
    const tired = () => !!s.hold && (s.t - s.hold.still > still(s.hold) - 3 || (mateHere() && s.t - s.hold.at > LONG - 3));
    let painted = '';
    function paint() {
      const n = done(), u = clamp(s.t / live.seconds, 0, 1), late = !s.over && live.seconds - s.t < 15, key = `${n} ${Math.round(u * 200)} ${late}`;
      if (key === painted) return; painted = key;                                                // the bar changes only now and then
      dots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < n));
      sun.style.left = `${Math.round(u * 1000) / 10}%`; sun.classList.toggle('moon', u > 0.8); sun.parentNode.classList.toggle('late', late);
    }
    paint();

    // ---- the evening: the sky in the windows, the light in the rooms ----
    // Which pixels of the picture are sky (read from the picture once: light blue or white cloud inside the panes), and a
    // few spots on the buildings and the bridge where lights come on at night.
    let glass = null;
    function readGlass(img) {
      try {
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, W, H).data, sky = g.createImageData(W, H), r = K.rng(5), stars = [], lights = [];
        PANES.forEach(([x0, y0, x1, y1], pane) => {
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const i = (y * W + x) * 4, R = d[i], G = d[i + 1], B = d[i + 2];
            if (B >= 248 && R >= 80 && G >= 190) { sky.data.set([255, 255, 255, 255], i); if (r() < 0.012) stars.push([x, y, r() * 6]); continue; }
            const frame = R < 80 && G < 85 && B < 100, leaf = G > R + 15 && G > B;
            const city = pane ? y > 168 && y < 214 : y > 49 && y < 63 && B > R + 30;             // the towers; the harbour bridge
            if (!frame && !leaf && city && r() < 0.05) lights.push([x, y, r() * 6, r()]);
          }
        });
        const mask = document.createElement('canvas'); mask.width = W; mask.height = H; mask.getContext('2d').putImageData(sky, 0, 0);
        return { mask, stars, lights };
      } catch (e) { return { mask: null, stars: [], lights: [] }; }               // a picture that cannot be read: the windows stay as they are
    }
    // Where the evening has got to, from 0 (the start) to 1 (night): the sky's colour at the top and at the horizon, how
    // much it covers the day in the picture, and the light in the rooms (the rooms are multiplied by it).
    const KEYS = [[0, '#8FD3F4', '#C5EAFB', 0, '#FFFFFF'], [0.4, '#7FC4EE', '#FFE2A8', 0.3, '#FFFFFF'], [0.62, '#E9875A', '#FFC46B', 0.85, '#FFE3CC'],
      [0.82, '#5A3F7E', '#E06A5A', 0.93, '#C2B6DA'], [1, '#141A3C', '#2B2F5E', 0.97, '#8C90C8']];
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, b, e) => (typeof a === 'string' ? rgb(a) : a).map((v, i) => Math.round(v + ((typeof b === 'string' ? rgb(b) : b)[i] - v) * e));
    const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
    function evening(u) {
      let i = 0; while (i < KEYS.length - 2 && u > KEYS[i + 1][0]) i++;
      const a = KEYS[i], b = KEYS[i + 1], e = clamp((u - a[0]) / (b[0] - a[0]), 0, 1);
      return { top: mix(a[1], b[1], e), low: mix(a[2], b[2], e), cover: a[3] + (b[3] - a[3]) * e, room: mix(a[4], b[4], e) };
    }
    const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const lg = layer.getContext('2d');
    // paint something into the panes only where the picture shows sky (behind the bridge, the towers and the frames)
    function inSky(paint, alpha) {
      if (!glass || !glass.mask) return;
      lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, W, H); paint(lg);
      lg.globalCompositeOperation = 'destination-in'; lg.drawImage(glass.mask, 0, 0);
      ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(layer, 0, 0); ctx.restore();
    }
    const disc = (g, cx, cy, r, col) => { g.fillStyle = col; for (let dy = -r; dy <= r; dy++) { const w = Math.round(Math.sqrt(r * r - dy * dy)); g.fillRect(Math.round(cx) - w, Math.round(cy) + dy, 2 * w + 1, 1); } };
    function sky(ev) {
      // in bands four pixels high, darker at the top, as the sky is painted in the picture
      inSky((g) => PANES.forEach(([x0, y0, x1, y1]) => { for (let y = y0; y < y1; y += 4) { g.fillStyle = css(mix(ev.top, ev.low, Math.min(1, (y - y0) / (y1 - y0 - 20)))); g.fillRect(x0, y, x1 - x0, 4); } }), ev.cover);
    }
    function sunAndStars(u) {
      // the sun sinks in the bedroom window behind the bridge into the harbour; then the moon rises in the other one
      if (u > 0.22 && u < 0.8) { const e = (u - 0.22) / 0.58; inSky((g) => { disc(g, 172, 24 + e * 50, 6, css(mix('#FFE45C', '#FF7A3A', e))); disc(g, 172, 24 + e * 50, 3, css(mix('#FFF6C0', '#FFB060', e))); }, 1); }
      if (u > 0.72) { const e = clamp((u - 0.72) / 0.28, 0, 1); inSky((g) => { disc(g, 30, 206 - e * 40, 5, '#F4F0DC'); g.fillStyle = '#D8D2B8'; g.fillRect(28, 204 - e * 40, 2, 2); g.fillRect(32, 207 - e * 40, 2, 1); }, Math.min(1, e * 3)); }
      const night = clamp((u - 0.7) / 0.25, 0, 1); if (!night || !glass) return;
      for (const [x, y, ph] of glass.stars) if (Math.sin(s.t * 2 + ph) > -0.4) rect(x, y, 1, 1, `rgba(255,248,231,${night * 0.9})`);
      for (const [x, y, ph, k] of glass.lights) if (k < night) rect(x, y, 1, 1, Math.sin(s.t * 1.3 + ph) > -0.8 ? '#FFD27A' : '#E0A84A');   // the city's lights come on one by one
    }
    // The rooms grow dim; the lamp, once it stands, lights the living room warmly; at the end every light is on.
    const WARM = '#FFF0D8', LAMPLIT = '#FFE0B8';
    function dim(u, ev) {
      const lamp = placed(LAMP), night = clamp((u - 0.45) / 0.55, 0, 1);
      const up = mix(ev.room, WARM, s.lit), down = mix(lamp ? mix(ev.room, LAMPLIT, 0.75) : ev.room, WARM, s.lit);
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = css(up); ctx.fillRect(0, 0, W, ROOMS); ctx.fillStyle = css(down); ctx.fillRect(0, ROOMS, W, H - ROOMS);
      ctx.restore();
      if (!lamp) return;
      const p = P[LAMP], flash = clamp(1 - (s.t - s.lampAt) / 0.5, 0, 1), a = Math.max(0.25 + night * 0.75, s.lit) + flash;   // switched on: a bright moment
      const cy = p.y - FLAT.size('lamp', true)[1] * p.size + 6;                                                  // the shade
      ctx.save(); ctx.beginPath(); ctx.rect(0, ROOMS + 4, W, 282 - ROOMS - 4); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
      for (const [r, al] of [[52, 0.035], [36, 0.05], [22, 0.07], [11, 0.09]]) disc(ctx, p.x, cy, r, `rgba(255,178,92,${al * a})`);
      ctx.restore();
    }

    // ---- the cellar (no evening): snow falling past its little window, the bulbs alight while the light is on (and
    // brighter at the end); out, the cellar goes dark but for a little daylight at the window, and the switch by the
    // stairs glows, with the hand pressing it when nobody does. The two of them stay in sight, drawn over the dark.
    // Just before the light goes out, it flickers. ----
    function cellar(t) {
      if (F.window) { const [x0, y0, x1, y1] = F.window; for (let i = 0; i < 6; i++) rect(x0 + (i * 7 + Math.floor(t * 3)) % (x1 - x0), y0 + (Math.floor(t * 8) + i * 11) % (y1 - y0), 1, 1, '#FFFFFF'); }
      const lit = !darkNow() || !!s.finale;
      for (const [x, y] of F.bulbs || []) {
        if (!lit) { rect(x - 2, y - 2, 5, 5, '#5C564E'); continue; }
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const [r, a] of [[30, 0.04], [18, 0.06], [9, 0.09]]) disc(ctx, x, y, r, `rgba(255,214,140,${a * (1 + s.lit)})`);
        ctx.restore(); rect(x - 1, y - 1, 3, 3, '#FFF8E7');
      }
    }
    function darkness(t) {
      const left = (lightTill() - Net.now()) / 1000, d = darkNow(), flick = !d && !s.over && !live.paused && left > 0 && left < 1.5 && Math.floor(t * 10) % 4 === 0;
      if (!d && !flick) return;
      rect(0, 0, W, H, `rgba(12,14,32,${d ? 0.6 : 0.25})`);
      if (!d) return;
      if (F.window) { const [x0, y0, x1, y1] = F.window, img = K.picture(sc.bg); ctx.save(); ctx.globalAlpha = 0.5; ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0); ctx.restore(); }
      const [sx, sy] = LIGHT.at, pu = 0.5 + 0.5 * Math.sin(t * 6);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [r, a] of [[12, 0.08], [7, 0.12]]) disc(ctx, sx, sy, r, `rgba(240,138,36,${a * (1 + pu)})`); ctx.restore();
      rect(sx - 4, sy - 5, 9, 11, '#3A332E'); rect(sx - 2, sy - 2, 4, 4, pu > 0.5 ? '#FFB060' : '#F08A24');
      if (!s.hold && (s.quiet > 2 || t - s.switchAt < 2)) bits(HAND, sx - 3, sy + 4 + (t % 0.5 < 0.2 ? 2 : 0), '#FFF8E7');   // the hand presses the switch
    }
    // the switch pressed (by a tap on it, even with a second finger while carrying): on again here at once, the room
    // told; this phone's hero, if not carrying, runs over and presses it
    function press() {
      s.myLight = Net.now() + (live.lightFor || LIGHT.one) * 1000; s.switchAt = s.t; s.quiet = 0; beep(660, 990); litTip();
      Net.send({ type: 'ev', e: 'light' }); if (!s.hold) acts('switch', {});
    }
    // the light on again (pressed here or on the other phone): the word about the dark goes at once, not after its 3 s
    function litTip() { if ([SAY.dark, ...(SAY.out || [])].includes(view.tip.textContent)) { view.tip.textContent = ''; s.tipAt = 0; } }
    const wave = (t) => { if (RESCUE && !s.finale) FLAT.wave(F, t, t - s.callAt < 2); };     // her hand in the door's window

    // ---- the silhouettes: a piece's shape, filled, and a dashed line round it, one game pixel each like the picture ----
    const sheets = {}, shapes = {};
    const sheetImg = (name) => { if (!sheets[name]) { sheets[name] = new Image(); sheets[name].src = K.asset(`assets/sprites/${K.sprites[name].file}`); } return sheets[name]; };
    function shape(k, size) {
      const key = k + size; if (shapes[key]) return shapes[key];
      const [sheet, pose] = FLAT.look(k, true), sp = K.sprites[sheet]; if (!sp) return null;
      const img = sheetImg(sheet); if (!img.complete || !img.naturalWidth) return null;      // still loading: next time
      const w = Math.ceil(sp.w * size), h = Math.ceil(sp.h * size), c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, sp.poses[pose][0] * sp.w, 0, sp.w, sp.h, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data, fill = g.createImageData(w, h), dash = g.createImageData(w, h);
      const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 110;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!on(x, y)) continue;
        fill.data.set([255, 255, 255, 255], (y * w + x) * 4);
        if ((!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) && ((x + y) >> 1) % 2 === 0) dash.data.set([255, 255, 255, 255], (y * w + x) * 4);
      }
      const canvas = (data) => { const e = document.createElement('canvas'); e.width = w; e.height = h; e.getContext('2d').putImageData(data, 0, 0); return e; };
      return (shapes[key] = { fill: canvas(fill), dash: canvas(dash), ox: Math.floor(sp.w / 2) * size, oy: sp.h * size, top: FLAT.size(k, true)[1] * size });
    }
    const tmp = document.createElement('canvas'), tg = tmp.getContext('2d');
    function stencil(c, col, alpha, sh, x, y, f) {                    // a shape drawn all in one colour
      if (tmp.width < c.width || tmp.height < c.height) { tmp.width = Math.max(tmp.width, c.width); tmp.height = Math.max(tmp.height, c.height); }
      tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, tmp.width, tmp.height); tg.drawImage(c, 0, 0);
      tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, c.width, c.height);
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(Math.round(x), Math.round(y)); if (f < 0) ctx.scale(-1, 1);
      ctx.drawImage(tmp, 0, 0, c.width, c.height, -sh.ox, -sh.oy, c.width, c.height); ctx.restore();
    }
    // A place: faint while waiting, lit and pulsing with an arrow when it is where the piece in hand goes (or what has to
    // go first), green when the piece is close enough to drop in. The partner's goal shows in their colour.
    // The pale dashes have a dark pixel under each, so a waiting place reads on the floor and the walls; on the busy
    // rug (the coffee table's place) it is the other way round: a pale shape with dark dashes.
    function ghost(id, how, quiet) {
      const p = P[id], sh = shape(p.k, p.size); if (!sh) return;
      const f = p.face || V[id].f, beat = 0.5 + 0.5 * Math.sin(s.t * 9), rug = p.after >= 0 && placed(p.after);
      if (how === 'wait' && rug) { stencil(sh.fill, '#FFF8E7', 0.4, sh, p.x, p.y, f); stencil(sh.dash, INK, 0.85, sh, p.x, p.y, f); }
      else if (how === 'wait') { stencil(sh.fill, INK, 0.13, sh, p.x, p.y, f); stencil(sh.dash, INK, 0.55, sh, p.x, p.y + 1, f); stencil(sh.dash, '#FFF8E7', 0.9, sh, p.x, p.y, f); }
      if (how === 'later') { stencil(sh.fill, INK, 0.06, sh, p.x, p.y, f); stencil(sh.dash, INK, 0.25, sh, p.x, p.y + 1, f); stencil(sh.dash, '#FFF8E7', 0.4, sh, p.x, p.y, f); }
      if (how === 'aim') { stencil(sh.fill, '#FFD43A', 0.3 + 0.3 * beat, sh, p.x, p.y, f); stencil(sh.dash, INK, 0.8, sh, p.x, p.y, f); if (!quiet) arrow(id, sh); }
      if (how === 'near') { stencil(sh.fill, '#7CE07C', 0.7, sh, p.x, p.y, f); stencil(sh.dash, '#1FA463', 1, sh, p.x, p.y, f); }
      if (how === 'mate') { stencil(sh.fill, COL[mate()], 0.18, sh, p.x, p.y, f); stencil(sh.dash, COL[mate()], 0.9, sh, p.x, p.y, f); }
    }
    // The arrow bounces over a place; where something already stands over it (the sofa behind the coffee table), it
    // points up at it from the floor in front instead, so it is never read as pointing at the wrong piece.
    function arrow(id, sh) {
      const p = P[id], x = p.x, y = p.y - sh.top - 4, bob = Math.round(Math.abs(Math.sin(s.t * 6)) * 3);
      const hid = [...P.keys()].some((j) => {
        if (j === id || !placed(j) || P[j].k === 'rugroll') return false;
        const [w, h] = FLAT.size(P[j].k, true), q = P[j];
        return Math.abs(x - q.x) < w * q.size / 2 + 4 && y - 3 > q.y - h * q.size - 2 && y - 3 < q.y;
      });
      if (!hid) return bits(DOWN, x - 4, y - 6 - bob, '#FFD43A');
      bits([...DOWN].reverse(), x - 4, p.y + 2 + bob, '#FFD43A');
    }
    const turnBadge = (x, y) => bits(TURN, x - 6, y - 12 - Math.round(Math.abs(Math.sin(s.t * 5)) * 2), '#FFD43A');

    // ---- a piece, with its little animations ----
    function piece(id) {
      const v = V[id], p = P[id], t = s.t, isIn = placed(id), ease = (at, len) => clamp((t - at) / len, 0, 1);
      let sx = 1, sy = 1, dx = 0, dy = -Math.round(v.lift * 3);
      const g = ease(v.at.grab, 0.3); if (g < 1) { const b = Math.sin(g * Math.PI); sx *= 1 + 0.14 * b; sy *= 1 + 0.14 * b; dy -= Math.round(b * 3); }    // taken: a hop
      const th = ease(v.at.thud, 0.32); if (th < 1) { const b = Math.sin(th * Math.PI) * (1 - th); sy *= 1 - 0.24 * b; sx *= 1 + 0.14 * b; }   // put down: squashed, and up again
      const fl = ease(v.at.flip, 0.2); if (fl < 1) sx *= 2 * fl - 1;                                                    // turned: it narrows and opens the other way round
      const sk = ease(v.at.shake, 0.4); if (sk < 1) dx += Math.round(Math.sin(sk * 40) * 2.5 * (1 - sk));               // no: a shake
      const wb = ease(v.at.wob, 0.5); if (wb < 1) dx += Math.round(Math.sin(wb * 22) * 2 * (1 - wb));                   // back in the heap: a wobble
      if (mine(id) && tired()) dx += Math.round(Math.sin(t * 30));                                                     // held too long: it trembles before it goes home
      const by = mine(id) ? who : theirs(id) ? q(id).by : null;
      if (by) {                                                                                                         // in someone's hand: their colour under it
        const [w] = FLAT.size(p.k, false), hw = Math.max(4, Math.round(w * v.k * 0.42));
        rect(v.x - hw, v.y - 1, 2 * hw, 3, COL[by]); rect(v.x - hw + 2, v.y - 2, 2 * hw - 4, 5, COL[by]);
      }
      const un = ease(v.at.unroll, 0.45);
      if (p.k === 'rugroll' && isIn && un < 1) {                                                                          // the rug unrolls from the end it was pushed from
        const [w, h] = FLAT.size('rugroll', true), rw = w * p.size, dir = v.unroll || 1, x0 = p.x - dir * rw / 2, edge = Math.round(x0 + dir * rw * un);
        ctx.save(); ctx.beginPath(); ctx.rect(Math.min(x0 - 1, edge), p.y - h * p.size - 2, Math.abs(edge - x0) + 1, h * p.size + 4); ctx.clip(); FLAT.draw(p.k, true, p.x, p.y, p.size, v.f); ctx.restore();
        rect(edge - 2, p.y - h * p.size - 1, 4, h * p.size + 1, '#A4302A'); rect(edge - (dir > 0 ? 1 : 0), p.y - h * p.size, 1, h * p.size - 1, '#D9564A');
        return;
      }
      FLAT.draw(p.k, isIn, v.x + dx, v.y + dy, v.k, v.f, sx, sy);
    }
    // The thud of a piece going in, on this phone at once (or when the room says the partner put one in): a squash,
    // dust puffing out both ways along the floor, and +1 in the colour of whoever did it. The rug unrolls.
    function landed(id, w) {
      const v = V[id], p = P[id], [pw, ph] = FLAT.size(p.k, true), half = pw * p.size / 2;
      v.at.thud = s.t; if (p.k === 'rugroll') v.at.unroll = s.t;
      for (let i = 0; i < 12; i++) { const dir = i % 2 ? 1 : -1; s.dust.push({ x: p.x + dir * half * (0.5 + Math.random() * 0.5), y: p.y - 1, vx: dir * (12 + Math.random() * 26), vy: -(4 + Math.random() * 16), at: s.t }); }
      drum('kick'); beep(523, 784);
      plus('+1', p.x, p.y - ph * p.size - 4, COL[w] || '#FFD43A');
      if (id === LAMP) { s.lampAt = s.t; beep(1319); }
      const k = kids[w], A = k && k.act, side = p.k === WRONG && v.park ? v.f : A && A.name === 'grab' && A.id === id ? A.side : k && k.side;   // the waiting bed: patted at its foot
      v.unroll = side > 0 ? -1 : 1;                                                                   // the rug unrolls away from whoever pushes it
      if (k && !s.over) act(k, 'drop', { id, side });                                               // whoever put it in nudges it and cheers
      const n = done(); if (n === 1) cheer('Super!'); else if (n === 5) cheer('Paráda!');
      const c = (SAY.calls || []).find(([at]) => at === n); if (c && !s.over) { say(forUs(c[1])); s.callAt = s.t; }   // the cellar: she calls through the door
      paint();
    }

    // ---- taking, dragging and letting go ----
    // The piece under the finger: one in the heap, one left standing at its place, or one the partner holds (to say so);
    // pieces already in only bob. A finger near the heap takes the nearest piece there, so small fingers never miss.
    // A heavy piece the partner holds by one end comes first: a finger anywhere on it takes the other end, even where
    // a smaller piece in the heap lies across it.
    function pick(x, y) {
      const box = (id) => { const v = V[id], [w, h] = FLAT.size(P[id].k, placed(id)), pad = v.k < 0.3 ? 6 : 3; return [v.x - w * v.k / 2 - pad, v.x + w * v.k / 2 + pad, v.y - h * v.k - pad - 3, v.y + pad]; };
      for (let id = 0; id < N; id++) if (waiting(id)) { const [x0, x1, y0, y1] = box(id); if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return id; }
      for (const loose of [true, false]) {
        let best = null, bd = 1e9;
        for (let id = 0; id < N; id++) {
          if (placed(id) === loose) continue;
          const [x0, x1, y0, y1] = box(id); if (x < x0 || x > x1 || y < y0 || y > y1) continue;
          const d = Math.hypot(x - V[id].x, y - (y0 + y1) / 2); if (d < bd) { bd = d; best = id; }
        }
        if (best === null && loose && y > 256) for (let id = 0; id < N; id++) { const d = Math.abs(V[id].x - x); if (!placed(id) && !parked(id) && !theirs(id) && d < 16 && d < bd) { bd = d; best = id; } }
        if (best !== null) return best;
      }
      return null;
    }
    function putIn(id, at = P[id]) {                     // close enough, the right way round: in it goes at once here; the room confirms
      const v = V[id];
      v.placed = true; v.park = false; v.pend = s.t; landed(id, who);
      Net.send({ type: 'ev', e: 'place', id, x: Math.round(at.x), y: Math.round(at.y), f: v.f });   // where the finger put it
    }
    // Back to the heap, or (park) left standing at its place the wrong way round, for a tap. This phone decides which,
    // and says so: the room never parks a piece by itself, so both phones always agree with what was just seen here.
    function letGo(id, park) {
      const v = V[id], p = P[id];
      v.park = park; v.back = !park;
      Net.send({ type: 'ev', e: 'drop', id, x: Math.round(park ? p.x : v.x), y: Math.round(park ? p.y : v.y), f: v.f, park: park ? 1 : 0 });
    }
    // the room said no (or this phone saw it would): back it goes, and why
    function refused(id, why) {
      const v = V[id];
      if (why === 'taken') {                                                       // the other one had it first (a race over the network)
        if (mine(id)) s.hold = null;
        if (v.placed && !q(id).done) { v.placed = false; v.pend = 0; paint(); }
        v.at.shake = s.t; beep(180); acts('tug', { id, side: Math.sign(v.x - their.x) || 1 }); return say(`To nese ${heroName(q(id).by || mate())}.`);
      }
      if (why === 'dark') { if (q(id).done) return; if (mine(id)) s.hold = null; v.placed = false; v.pend = 0; v.back = true; v.at.shake = s.t; s.myLight = 0; s.switchAt = s.t; beep(180); return say(SAY.dark); }   // the light was out after all
      v.placed = false; v.pend = 0; v.back = true; beep(220, 175);
      if (why === 'heavy') { v.at.shake = s.t; acts('shrug', { id }); return say(`Sám to neuneseš. ${heroName(mate())} musí chytit druhý konec.`); }
      if (why === 'order') { pulse(P[id].after); say(`Nejdřív ${NAME[P[P[id].after].k] || 'to druhé'}!`); acts('point', { id: P[id].after }); }
      else if (why === 'face') { v.park = true; v.back = false; say('Klepnutím otočíš.'); acts('park', { id, side: my.side }); }
      else { pulse(id); acts('shrug', { id }); }
    }
    // What to do next, shown by a hand: on this phone's list, the first piece that is free and may go in now. With two,
    // Kendrick's list starts in the bedroom (the bed has to be turned) and Kellyn's with the rug, so they split the work.
    // A level may give lists of its own (`list`: Kendrick's with two, and the other).
    const LIST = (F.list ? F.list[who === 'ken' && mateHere() ? 'ken' : 'kel'] : who === 'ken' && mateHere() ? ['bed', 'shelf', 'chair', 'rugroll', 'lamp', 'armchair', 'plant', 'sofa', 'table'] : ['rugroll', 'sofa', 'table', 'lamp', 'armchair', 'plant', 'bed', 'shelf', 'chair'])
      .map((k) => P.findIndex((p) => p.k === k));
    const free = (id) => id >= 0 && !placed(id) && ready(id) && !theirs(id) && !mine(id);
    // one waiting for a tap comes first; then one that has just gone home by itself (the hand shows where it goes)
    const next = () => [...P.keys()].find(parked) ?? [...P.keys()].find(waiting) ?? (s.prefer && s.t - s.prefer.at < 6 && free(s.prefer.id) ? s.prefer.id : LIST.find(free));

    // ---- the two of them in the flat (at 0.4: about 44 px tall), acting out every touch ----
    // Each stands on the floor of the room they are in. A touch moves this phone's hero in the same frame: a dash to the
    // piece and a grip; along the floor it is pulled (ahead of it, facing it), held higher it is carried overhead (the
    // hands at its underside); in it goes with a nudge and a cheer (the rug pushed open, the lamp pointed up at); back to
    // the heap with a shrug and a trot; what must go first is pointed at; a tap turns hero and piece round together; a
    // piece that is in gets a pat, the partner's a tug. The partner's hero does the same here, from what their phone
    // sends (fx 'move' and 'act') and from the room (a piece of theirs going in).
    const ST = F.start || { x: { ken: 178, kel: 166 }, y: 252 };                          // where they come in: Byt's door; the foot of the cellar's stairs
    const SIZE = 0.4, FLOORS = [[98, 136], [229, 282]], DOOR = ST.x, DOORY = ST.y, BLANKET = 258;
    const DOORAT = { ken: DOORY - 4, kel: DOORY + 3 };                                   // in the doorway, Kendrick a step behind his sister
    const aloft = (y) => y > FLOORS[0][1] + 1 && y < FLOORS[1][0] - 1;                    // between the floors: in mid-leap (or holding something up)
    const floorOf = (y) => (y < ROOMS ? 0 : 1), onFloor = (y) => clamp(y, ...FLOORS[floorOf(y)]);
    const reach = (w) => Math.max(-K.hand(w, 'lift', 0, false, SIZE).y, 35);             // the raised hands (Kellyn's load goes over her head)
    const halfOf = (id, k = V[id].k) => FLAT.size(P[id].k, placed(id))[0] * k / 2;
    const bump = (e, h) => -Math.round(Math.sin(clamp(e, 0, 1) * Math.PI) * h);          // a hop h px high, e from 0 to 1
    const WHAT = ['.ooo.', 'o...o', '....o', '..oo.', '..o..', '.....', '..o..'];
    const kid = (w, i) => ({ w, x: DOOR[w], y: DOORAT[w], face: -1, side: 1, dir: 1, push: 0, px: 0, step: 0, act: null, look: null, carry: null, left: null, leftAt: -99, near: false, hopAt: -99, restAt: -99, back: null, lag: i * 0.7 });
    const kids = { [who]: kid(who, 0), [mate()]: kid(mate(), 1) }, my = kids[who], their = kids[mate()];
    // beside a piece (its feet at `at`, `k` its size), on `side` of it (-1: left), or the other side at a wall
    function beside(id, side, at = V[id], k = V[id].k) {
      const d = halfOf(id, k) + 5; if (at.x + side * d < 6 || at.x + side * d > 186) side = -side;
      return { x: clamp(at.x + side * d, 6, 186), y: onFloor(at.y), side };
    }
    const look = (a, pose, f, o) => { a.look = { pose, f, ...o }; };
    // an act starts on the floor: from mid-air (what was held up let go of) the hero first drops onto it
    const act = (a, name, o = {}) => {
      const fy = onFloor(a.y), fall = Math.abs(fy - a.y) > 2 ? clamp(Math.abs(fy - a.y) / 300, 0.08, 0.2) : 0;
      a.act = { name, at: s.t + fall, x0: a.x, y0: fy, fall, ya: a.y, ...o }; if (!fall) a.y = fy;
      if (['drop', 'shrug', 'park', 'turn'].includes(name)) { a.left = o.id; a.leftAt = s.t; }
    };
    // this phone's hero acts at once, and the partner's phone is told (an fx is passed on as it is)
    const acts = (name, o) => { act(my, name, o); if (mateHere()) Net.send({ type: 'fx', k: 'act', a: name, ...o }); };
    // Getting to T for an act: a quick run of `go` s (a little longer when far), or, on the other floor, a leap there in
    // an arc. Returns the time since arriving (negative while still on the way).
    function arrive(a, A, T, u, go = 0.15) {
      if (A.go === undefined) { const d = Math.hypot(T.x - A.x0, T.y - A.y0); A.leap = floorOf(T.y) !== floorOf(A.y0); A.go = d < 3 ? 0 : A.leap || d > 80 ? go + 0.08 : go; A.h = Math.min(12, 3 + d / 16); }
      if (u >= A.go) { a.x = T.x; a.y = T.y; return u - A.go; }
      const e = u / A.go, m = A.leap ? e * e * (3 - 2 * e) : 1 - (1 - e) * (1 - e);
      a.x = A.x0 + (T.x - A.x0) * m; a.y = A.y0 + (T.y - A.y0) * m; a.face = Math.sign(T.x - A.x0) || a.face;
      if (A.leap) look(a, 'jump', 0, { dy: bump(e, A.h) }); else look(a, 'run', u * 1.6);
      return u - A.go;
    }
    // Beside a piece for a grip, a nudge or a turn: close by (a step or two), a shuffle there while the act already plays;
    // further, a run (or a leap) there first, so nobody slides across a piece in a frozen pose.
    function come(a, A, T, u) {
      if (A.d === undefined) A.d = Math.hypot(T.x - A.x0, T.y - A.y0);
      if (A.d > 16) return arrive(a, A, T, u);
      const e = clamp(u / 0.1, 0, 1); a.x = A.x0 + (T.x - A.x0) * e; a.y = A.y0 + (T.y - A.y0) * e; return u;
    }
    function ended(a) { const A = a.act; a.act = null; a.restAt = s.t; if (A.then !== undefined) act(a, 'point', { id: A.then }); }
    // an act, frame by frame: where the hero is, which way round, and the pose
    function acting(a) {
      const A = a.act, u = s.t - A.at, w = a.w;
      if (u < 0) { const e = 1 + u / A.fall; a.y = A.ya + (A.y0 - A.ya) * e * e; return look(a, 'jump', 0); }   // down onto the floor first
      if (A.fall) { a.y = A.y0; A.fall = 0; }
      if (A.name === 'grab') {                        // to the piece, on the side the hero is on, and the grip: crouched, a little squashed
        const T = beside(A.id, A.side), g = come(a, A, T, u); if (g < 0) return;
        a.face = -T.side; a.side = T.side;
        if (g < 0.12) { const b = Math.sin((g / 0.12) * Math.PI); return look(a, 'heave', K.frame(0), { sy: 1 - 0.1 * b, sx: 1 + 0.04 * b }); }
        return ended(a);
      }
      if (A.name === 'turn') {                        // round with the piece: narrowing and opening the other way as it does, with a hop
        const T = beside(A.id, A.side), g = come(a, A, T, u); if (g < 0) return;
        const e = clamp(g / 0.2, 0, 1); a.side = T.side; a.face = -T.side;
        if (e < 1) return look(a, 'heave', K.frame(0), { sx: 1 - 2 * e, dy: bump(e, 2) });
        a.face = T.side; return ended(a);
      }
      if (A.name === 'pat') {                         // a piece that is in: a pat, with a hop
        const p = P[A.id], T = beside(A.id, A.side, p, p.size), g = arrive(a, A, T, u); if (g < 0) return;
        a.face = -T.side; a.side = T.side;
        if (g < 0.15) return look(a, 'tap', K.frame(1), { dy: bump(g / 0.15, 2) });
        return ended(a);
      }
      if (A.name === 'tug') {                         // what the partner holds: a tug, shaking, then letting go a step back
        const T = beside(A.id, A.side), g = arrive(a, A, T, u); if (g < 0) return;
        a.face = -T.side;
        if (g < 0.3) return look(a, 'heave', K.frame(1), { dx: Math.floor(g / 0.05) % 2 ? 1 : -1 });
        a.x = T.x + T.side * 4 * clamp((g - 0.3) / 0.1, 0, 1);
        if (g < 0.4) return look(a, 'stand', K.loop(s.t + a.lag, 1.5));
        return ended(a);
      }
      if (A.name === 'huh') {                         // a tap on nothing: a look at the ripple and a puzzled little hop
        if (Math.abs(A.tx - a.x) > 2) a.face = Math.sign(A.tx - a.x);
        if (u < 0.4) return look(a, 'stand', K.loop(s.t + a.lag, 1.5), { dy: bump(u / 0.15, 1), what: true });
        return ended(a);
      }
      if (A.name === 'point') {                       // what has to go in first: a turn toward its place and a point at it
        if (Math.abs(P[A.id].x - a.x) > 2) a.face = Math.sign(P[A.id].x - a.x);
        if (u < 0.6) return look(a, 'point', K.frame(1));
        return ended(a);
      }
      if (A.name === 'park') {                        // waiting at its place for a tap: a shrug beside it
        const p = P[A.id], T = beside(A.id, A.side, p, p.size), g = come(a, A, T, u); if (g < 0) return;
        a.face = -T.side; a.side = T.side;
        if (g < 0.3) return look(a, 'shrug', 0);
        return ended(a);
      }
      if (A.name === 'shrug') {                       // not here: a shrug, then a trot back to the heap beside it
        if (u < 0.3) return look(a, 'shrug', 0);
        const h = heap[A.id], side = Math.sign(A.x0 - h.x) || 1, T = { x: clamp(h.x + side * 6, 6, 186), y: BLANKET }, e = clamp((u - 0.3) / 0.4, 0, 1), m = e * (2 - e);
        a.x = A.x0 + (T.x - A.x0) * m; a.y = A.y0 + (T.y - A.y0) * m; if (Math.abs(T.x - A.x0) > 2) a.face = Math.sign(T.x - A.x0);
        if (e < 1) return look(a, a.y > FLOORS[0][1] + 1 && a.y < FLOORS[1][0] - 1 ? 'jump' : 'run', u * 1.4);
        return ended(a);
      }
      if (A.name === 'drop') {                        // in: a nudge with a lean into it, then a cheer with a hop
        const p = P[A.id];
        if (p.k === 'rugroll') {                      // the rug: crouched, pushing the roll open along the floor, from the end the hero is at
          const dir = V[A.id].unroll || 1, rw = FLAT.size('rugroll', true)[0] * p.size, edge = p.x - dir * rw / 2 + dir * rw * clamp(u / 0.45, 0, 1), off = Math.max(4, K.hand(w, 'heave', 0, false, SIZE).x) + 2;
          const e = clamp(u / 0.08, 0, 1); a.x = A.x0 + (edge - dir * off - A.x0) * e; a.y = A.y0 + (onFloor(p.y) - A.y0) * e; a.face = dir; a.side = dir;
          if (u < 0.45) return look(a, 'heave', K.frame(0));
          if (u < 0.95) return look(a, 'cheer', 0, { dy: bump((u - 0.45) / 0.5, 4) });
          return ended(a);
        }
        const T = beside(A.id, A.side, p, p.size), g0 = come(a, A, T, u); if (g0 < 0) return;
        a.face = -T.side; a.side = T.side;
        let g = g0;
        if (g < 0.15) return look(a, 'tap', K.frame(1), { dx: -T.side });
        g -= 0.15;
        if (p.k === 'lamp') { if (g < 0.3) return look(a, 'point', K.frame(0)); g -= 0.3; }   // it lights up: pointed up at
        if (g < 0.5) return look(a, 'cheer', 0, { dy: bump(g / 0.5, 4) });
        return ended(a);
      }
      if (A.name === 'switch') {                      // to the light switch on the wall by the stairs, and a press
        const g = arrive(a, A, { x: LIGHT.at[0] - 6, y: FLOORS[0][0] + 2 }, u, 0.2); if (g < 0) return;
        a.face = 1; if (g < 0.25) return look(a, 'tap', K.frame(1), { dy: bump(g / 0.25, 2) }); return ended(a);
      }
      if (A.name === 'night') {                       // night fell first: to the door, and down on the floor, sleepy
        const g = arrive(a, A, { x: DOOR[w], y: DOORAT[w] }, u, 0.3); if (g < 0) return;
        a.face = -1; return look(a, 'dizzy', 0);
      }
      ended(a);
    }
    // carrying: along the floor, ahead of it, facing it, pulling it hand over hand (a step every 6 px); held higher (between
    // the rooms, lifted), under its near edge with the hands at its underside, still facing it (a step every 4 px), and
    // up off the floor with it when it goes up between the rooms (climbing with it over the head); otherwise a leap
    // between the floors; a hop when its place turns green
    function carrying(a, id, dt) {
      const v = V[id], [lo, hi] = FLOORS[floorOf(v.y)], low = v.y >= lo - 16;
      a.push = clamp(a.push + v.x - a.px, -12, 12); a.px = v.x; if (Math.abs(a.push) >= 12) a.dir = Math.sign(a.push);   // which way it goes, with some slack
      let tx, ty, pose, k;
      const end = heavy(id) && hands(id).length > 1 && my.carry === id && their.carry === id ? (a.w === 'ken' ? -1 : 1) : 0;   // carried together: one at each end
      if (low) { const T = beside(id, end || a.dir); tx = T.x; ty = clamp(v.y, lo, hi); a.side = T.side; a.face = -T.side; pose = 'heave'; k = (1 + Math.floor(a.step / 6)) % 2; }
      else { const side = end || Math.sign(a.x - v.x) || a.side; tx = clamp(v.x + side * halfOf(id) / 2, 6, 186); ty = clamp(v.y + reach(a.w), FLOORS[0][0], FLOORS[1][1]); a.side = side; a.face = -side; pose = 'lift'; k = Math.floor(a.step / 4) % 2; }
      const e = 1 - Math.exp(-dt * (low ? 18 : 40)), nx = a.x + (tx - a.x) * e, ny = a.y + (ty - a.y) * e;   // what is held up goes where the hands go
      a.step += Math.abs(nx - a.x) + Math.abs(ny - a.y) * 0.3; a.x = nx; a.y = ny;
      const near = mine(id) ? ready(id) && close(s.hold) && fits(id, v.f) : ready(id) && fits(id, v.f) && Math.hypot(v.x - P[id].x, v.y - P[id].y) <= SNAP;
      if (near && !a.near) a.hopAt = s.t; a.near = near;
      if (aloft(a.y) && (low || Math.abs(ty - a.y) > 12)) return look(a, 'jump', 0);
      look(a, pose, K.frame(k), { dy: bump((s.t - a.hopAt) / 0.2, 2) });
    }
    // resting where the last thing was done (off the moving blanket, so the heap stays in sight), breathing; facing the
    // piece the other one carries, the hand that shows what to do, or the next piece; at dusk a glance at the window
    function resting(a, dt, other, tip, hand) {
      const fy = onFloor(a.y); if (Math.abs(fy - a.y) > 1) { a.y += (fy - a.y) * (1 - Math.exp(-dt * 18)); return look(a, 'jump', 0); }   // let go of in mid-leap: down onto the floor
      if (a.y > BLANKET + 1) {                                                                // a little hop back off the blanket
        if (!a.back || a.back.at !== a.restAt || a.y > a.back.y0) a.back = { at: a.restAt, y0: a.y };
        a.y = Math.max(BLANKET, a.y - 130 * dt);
        return look(a, 'jump', 0, { dy: bump((a.back.y0 - a.y) / Math.max(1, a.back.y0 - BLANKET), 4) });
      }
      const o = a === my ? their : my, away = Math.sign(a.x - o.x) || (a.w === 'ken' ? 1 : -1);    // standing in the other one: a step aside
      if (mateHere() && Math.abs(o.x - a.x) < 12 && Math.abs(o.y - a.y) < 16 && a.x + away * 2 > 6 && a.x + away * 2 < 186) { a.x += away * 40 * dt; a.face = away; return look(a, 'run', s.t); }
      const at = other !== null ? V[other].x : hand ? hintX(tip) : tip !== undefined ? V[tip].x : null;
      if (s.t - s.duskAt < 0.4) a.face = floorOf(a.y) ? GLANCE[0] : GLANCE[1];             // the living room's window is on the left, the bedroom's on the right (the cellar: up the stairs)
      else if (s.t - a.restAt > 0.5 && at !== null && Math.abs(at - a.x) > 6) a.face = Math.sign(at - a.x);
      look(a, 'stand', K.loop(s.t + a.lag, 1.5));
    }
    const hintX = (id) => { const v = V[id], c = (s.t % 2.6) / 2.6, e = clamp((c - 0.15) / 0.5, 0, 1), m = e < 0.5 ? 2 * e * e : 1 - 2 * (1 - e) * (1 - e); return fits(id, v.f) ? v.x + (P[id].x - v.x) * m : v.x; };
    function heroes(dt) {
      const tip = !s.over && !s.hold ? next() : undefined, hand = tip !== undefined && s.t > 0.3 && (s.quiet > 5 || done() === 0);
      const theirsNow = [...P.keys()].find(theirs), mineNow = s.hold ? s.hold.id : null;
      for (const a of [my, their]) {
        let carry = a === my ? mineNow : s.mate && (theirs(s.mate.id) || shared(s.mate.id)) ? s.mate.id : theirsNow ?? (mineNow !== null && shared(mineNow) ? mineNow : null);
        if (carry !== a.left || s.t - a.leftAt > 0.6) a.left = null; else carry = null;     // just let go of (in, or on its way back): not carried any more
        if (carry !== a.carry) {
          if (carry !== null) {                                                            // taken: here at once (down), the partner's from the room
            const A = a.act, then = A && A.name === 'point' && s.t - A.at < 0.3 ? A.id : undefined;      // the partner's point at the rug's place may come first
            if (a !== my && !(A && A.id === carry)) act(a, 'grab', { id: carry, side: Math.sign(a.x - V[carry].x) || 1, then });
            a.px = V[carry].x; a.push = 0; a.dir = Math.sign(a.x - V[carry].x) || 1; a.near = false;
          }
          a.carry = carry;
        }
        if (a.act) acting(a);
        if (a.act) continue;
        if (a.carry !== null) carrying(a, a.carry, dt); else resting(a, dt, a === my ? theirsNow ?? null : mineNow, tip, hand);
      }
    }
    function drawHero(a) {
      const L = a.look || { pose: 'stand', f: 0 }, x = Math.round(a.x + (L.dx || 0)), y = Math.round(a.y + (L.dy || 0)), flip = a.face < 0, sx = L.sx ?? 1, sy = L.sy ?? 1;
      if (sx !== 1 || sy !== 1) { ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); K.hero(a.w, 0, 0, L.pose, L.f, flip, SIZE); ctx.restore(); }
      else K.hero(a.w, x, y, L.pose, L.f, flip, SIZE);
      if (L.what) { bits(WHAT.map((r) => r.replace(/o/g, '#')), x - 1, y - 53, INK); bits(WHAT, x - 2, y - 54, '#FFF8E7'); }   // '?'
    }
    // under: those holding a piece up (drawn before it, their hands at its underside); the others in front, their hands on it
    function drawHeroes(under) {
      (mateHere() ? [my, their] : [my]).filter((a) => (!!a.look && a.look.pose === 'lift') === under).sort((a, b) => a.y - b.y).forEach(drawHero);
      if (under || !s.lost || !COMFORT || !K.has(COMFORT, 'act')) return;
      // night fell: Žofia comes in at the door to the two sleepy movers, and is sorry for them (nobody, in the cellar)
      const u = s.t - s.lostAt, e = clamp(u / 0.3, 0, 1);
      K.figure(COMFORT, 176 + (142 - 176) * e, DOORY, u < 0.3 ? 'run' : u < 1.3 ? 'act' : 'stand', u, u < 0.3, SIZE);
    }

    return {
      s, kind: 'flat',
      peek: () => ({ t: s.t, over: s.over, holding: s.hold ? s.hold.id : null, next: next(), kids: [my, their].map((a) => ({ w: a.w, x: Math.round(a.x), y: Math.round(a.y), face: a.face, act: a.act && a.act.name, pose: a.look && a.look.pose })), pieces: P.map((p, id) => {
        const v = V[id], [, h] = FLAT.size(p.k, placed(id));
        return { id, k: p.k, done: placed(id), by: q(id).by, heavy: heavy(id), hands: hands(id), lifted: lifted(id), face: p.face, f: v.f, ready: ready(id), parked: parked(id), at: { x: Math.round(v.x), y: Math.round(v.y - h * v.k / 2) }, to: { x: p.x, y: p.y - CARRY } };
      }), ...(LIGHT ? { dark: darkNow(), light: { x: LIGHT.at[0], y: LIGHT.at[1], till: lightTill() }, wrong: WRONG, order: F.list ? F.list[who === 'ken' && mateHere() ? 'ken' : 'kel'] : null, freed: !!s.finale } : {}) }),
      sync(n) {
        live = n;
        if (n.paused && s.hold) { V[s.hold.id].back = true; s.hold = null; }           // a pause lets go of what is held (the room does too)
        if (n.no && n.no.n !== s.seenNo) { s.seenNo = n.no.n; if (n.no.who === who) refused(n.no.id, n.no.why); }   // the room said no to this phone: why
        n.pieces.forEach((r, id) => {
          const v = V[id];
          if (r.done && mine(id)) s.hold = null;                                         // the partner put in what we carried together
          if (r.done) { if (!v.placed) { if (r.f !== v.f) { v.f = r.f; v.at.flip = s.t; } v.placed = true; landed(id, r.who || mate()); } v.pend = 0; v.park = false; return; }   // turned and in at once (the waiting bed): seen turning
          const hs = [r.by, r.with].filter(Boolean);
          if (hs.length && !hs.includes(who) && (mine(id) || v.pend) && !heavy(id)) refused(id, 'taken');      // both went for it at once: the other was first
          if (mine(id) && heavy(id)) {                                                  // carried together: the other let go, and down it went
            if (hs.includes(who)) { s.hold.ok = true; if (hs.length > 1 && !s.hold.two) { s.hold.two = true; if (r.by === who) { say('Hej rup! Neste to spolu.'); beep(523, 659); } } }
            else if (s.hold.ok) { s.hold = null; if (!r.rest) { v.back = true; v.at.wob = s.t; beep(330, 262); say(`${heroName(mate())} to pustil${mate() === 'kel' ? 'a' : ''}.`); } }   // (or stood it at its place)
          }
          if (waiting(id) && s.waitSaid !== id) { s.waitSaid = id; pulse(id); say(`${heroName(mate())} drží ${FLATNAME[P[id].k] || 'to'}. Chyť to z druhé strany!`); }
          if (!waiting(id) && s.waitSaid === id) s.waitSaid = null;
          if (r.by !== who && !mine(id) && !v.pend) {                                    // what nobody here holds, the room knows best
            v.park = !!r.rest;
            if (r.f !== v.f) { v.f = r.f; v.at.flip = s.t; }
          }
        });
        if (s.mate && n.pieces[s.mate.id].by !== mate()) s.mate = null;
        paint();
      },
      fx(m) {
        if (m.k === 'act' && ['turn', 'pat', 'huh', 'tug', 'shrug', 'park', 'point', 'switch'].includes(m.a) && !s.over && (m.a === 'huh' || P[m.id | 0])) {   // what the partner's hero does
          if (m.a === 'point' && their.act && their.act.name === 'grab') { their.act.then = m.id | 0; return; }
          return act(their, m.a, { id: m.id | 0, side: m.side === -1 ? -1 : 1, tx: +m.tx || 0 });
        }
        if (m.k !== 'move') return;
        const id = m.id | 0, f = m.f === -1 ? -1 : 1; if (!P[id]) return;
        s.mate = { id, x: +m.x || 0, y: +m.y || 0 };
        if (V[id].f !== f && !mine(id)) { V[id].f = f; V[id].at.flip = s.t; }
      },
      over(won) {
        s.over = true; s.lost = !won; s.hold = null; paint();
        if (!won) { s.lostAt = s.t; act(my, 'night'); act(their, 'night'); }                                    // to the door, sleepy
        if (!won) return view.end(false, SAY.lost, mateHere() ? 'Zkuste to znovu.' : 'Zkus to znovu.');   // alone: to one child
        s.finale = Math.max(0.01, s.t); cheer(SAY.won[0]); beep(1047, 1319, 1568);
        setTimeout(() => { if (view.hud.isConnected) view.end(true, SAY.won[0], SAY.won[1]); }, RESCUE ? 3600 : 2900);   // first the lights and the visitors (or the door opening)
      },
      down(x, y, finger) {
        if (s.over || y < 22) return;
        if (LIGHT && Math.abs(x - LIGHT.at[0]) <= 12 && Math.abs(y - LIGHT.at[1]) <= 14) return press();   // the light switch (a second finger may press it too)
        if (s.hold) { const o = pick(x, y); if (o !== null && o !== s.hold.id && !placed(o)) V[o].at.shake = s.t; return; }   // one piece at a time: a second finger (or a palm) only nudges another
        const id = pick(x, y);
        if (id === null) { s.rings.push({ x, y, at: s.t }); s.quiet = 99; acts('huh', { tx: Math.round(x) }); return beep(330); }   // nothing there: a ripple, and the hand shows what to do
        const v = V[id];
        if (placed(id)) { v.at.thud = s.t; acts('pat', { id, side: Math.sign(my.x - P[id].x) || 1 }); return beep(784, 988); }   // in already: it bobs
        if (s.t < 0) { v.at.shake = s.t; beep(180); acts('huh', { tx: Math.round(v.x) }); return say('Ještě chvilku…'); }
        if (darkNow()) { v.at.shake = s.t; s.switchAt = s.t; beep(180); acts('huh', { tx: LIGHT.at[0] }); return say(SAY.dark); }   // in the dark nothing new is taken up
        if (theirs(id) && !waiting(id)) { v.at.shake = s.t; beep(180); acts('tug', { id, side: Math.sign(v.x - their.x) || 1 }); return say(`To nese ${heroName(q(id).by)}.`); }
        const join = waiting(id);
        s.hold = { id, finger, fx: x, fy: y, sx: x, sy: y, ox: v.x - x, oy: v.y - y, at: s.t, moved: false, parked: parked(id), still: s.t, lx: x, ly: y, ok: false };
        if (heavy(id)) say(join ? 'Hej rup! Neste to spolu.' : `Je to těžké. ${heroName(mate())}, chyť to z druhé strany!`);
        v.at.grab = s.t; v.back = false; s.quiet = 0; beep(523, 698);
        Net.send({ type: 'ev', e: 'grab', id }); s.keepAt = s.t;
        act(my, 'grab', { id, side: s.hold.parked && P[id].k === WRONG ? -v.f : join ? -(their.side || 1) : Math.sign(my.x - v.x) || 1, then: ready(id) ? undefined : P[id].after });   // the hero dashes to it and grips it (the waiting bed: at its foot)
        if (!ready(id)) { pulse(P[id].after); say(`Nejdřív ${NAME[P[P[id].after].k] || 'to druhé'}!`); if (mateHere()) Net.send({ type: 'fx', k: 'act', a: 'point', id: P[id].after }); }   // the rug first: its place lights up
      },
      move(x, y, dx, finger) {
        const h = s.hold; if (!h || finger !== h.finger) return; h.fx = x; h.fy = y;                                 // only the finger that holds it drags it
        if (Math.hypot(x - h.sx, y - h.sy) > 4) h.moved = true;
        if (Math.hypot(x - h.lx, y - h.ly) > 3) { h.still = s.t; h.lx = x; h.ly = y; }
      },
      up(x, y, tapped, finger) {
        const h = s.hold; if (!h || finger !== h.finger) return;
        s.hold = null; s.quiet = 0;
        const id = h.id, v = V[id], p = P[id];
        if (s.over) return;
        if (live.paused) { v.back = true; return; }                                                                    // let go during a pause: it just goes back
        if (heavy(id) && !lifted(id) && !(tapped && !h.moved)) { letGo(id, h.parked && !fits(id, v.f)); return; }      // one end of a heavy one, let go: it never came up
        if (tapped && !h.moved) {                                                                                      // a tap: turned round, where it was
          v.f = -v.f; v.at.flip = s.t; if (p.face && fits(id, v.f)) beep(698, 880, 1175); else beep(698, 523);     // turned the way its place wants: a happy note
          if (h.parked && fits(id, v.f) && ready(id)) return putIn(id);                                                // now it fits: in it goes
          acts('turn', { id, side: my.side });
          return letGo(id, h.parked && !fits(id, v.f));
        }
        if (close(h)) {
          if (!ready(id)) { letGo(id, false); return refused(id, 'order'); }
          if (!fits(id, v.f)) { letGo(id, true); v.at.wob = s.t; beep(330, 440); acts('park', { id, side: my.side }); return say('Klepnutím otočíš.'); }   // waits at its place for a tap
          return putIn(id, joint(h, 1));
        }
        letGo(id, false); beep(330, 262); pulse(id); acts('shrug', { id });                                            // not here: back to the heap, and its place blinks
      },
      update(dt) {
        s.t = clock(live);
        const u = clamp(s.t / live.seconds, 0, 1);
        if (!s.hold) s.quiet += dt;
        for (let id = 0; id < N; id++) {
          const v = V[id], p = P[id], held = mine(id), other = theirs(id);
          let tx, ty, tk, rate;
          if ((held || other) && heavy(id) && !lifted(id)) {                                                          // one end held: it strains, and stays
            const hm = home(id); tx = hm.x; ty = hm.y - 1; tk = hm.k; rate = 14; if (s.t - v.at.shake > 0.9) v.at.shake = s.t;
          }
          else if (held) { const a = joint(s.hold); tx = a.x; ty = a.y; tk = p.size; rate = heavy(id) ? 14 : 30; }    // follows the finger (or the two fingers), hopping up above it
          else if (other) { const m = s.mate && s.mate.id === id ? s.mate : null, hm = home(id); tx = m ? m.x : hm.x; ty = m ? m.y : hm.y - 4; tk = m ? p.size : hm.k; rate = 14; }
          else { const hm = home(id); tx = hm.x; ty = hm.y; tk = hm.k; rate = placed(id) ? 30 : 11; }
          v.x += (tx - v.x) * (1 - Math.exp(-dt * rate)); v.y += (ty - v.y) * (1 - Math.exp(-dt * rate)); v.k += (tk - v.k) * (1 - Math.exp(-dt * 12));
          if (v.back && Math.hypot(tx - v.x, ty - v.y) < 1) { v.back = false; v.at.wob = s.t; }                       // landed back in the heap: a wobble
          v.lift += ((held || other ? (lifted(id) ? 1 : 0.3) : 0) - v.lift) * (1 - Math.exp(-dt * 16));
          if (v.placed && v.pend && s.t - v.pend > 4 && !q(id).done) refused(id, 'far');                               // no answer from the room: try again
        }
        // Held still for long (a finger resting), or with two kept from the other for long: after a tremble it goes home
        // with a soft sound (not a mistake), its place blinks and the hand shows the way, so nobody blocks the other.
        if (s.hold && !s.over && (s.t - s.hold.still > still(s.hold) || (mateHere() && s.t - s.hold.at > LONG))) {
          const id = s.hold.id; s.hold = null; letGo(id, false); pulse(id); s.prefer = { id, at: s.t }; s.quiet = 99; beep(392, 523); acts('shrug', { id });   // the hero shrugs and goes back with it
        }
        if (s.hold && !s.over) {                                                                                       // still holding it: the room hears so now and then
          if (s.t - s.keepAt > 1.2) { s.keepAt = s.t; Net.send({ type: 'ev', e: 'grab', id: s.hold.id }); }
          const v = V[s.hold.id], src = heavy(s.hold.id) ? aim(s.hold) : v, at = `${Math.round(src.x)},${Math.round(src.y)},${v.f}`;   // carried together: where my finger would take it
          if (mateHere() && at !== s.sent && Net.now() - s.sentAt > 70) { s.sent = at; s.sentAt = Net.now(); Net.send({ type: 'fx', k: 'move', id: s.hold.id, x: Math.round(src.x), y: Math.round(src.y), f: v.f }); }
        }
        if (!s.over && s.t > 0) {
          const left = live.seconds - s.t;
          if (u > 0.6 && !s.dusk) { s.dusk = true; s.duskAt = s.t; say(forUs(SAY.dusk)); beep(440, 330); }
          if (left <= 10 && Math.ceil(left) !== s.tick) { s.tick = Math.ceil(left); beep(988); }                   // the last ten seconds tick away
        }
        if (LIGHT && !s.over) {                                                                                         // the cellar's light goes out: a click, and (twice) a word
          const d = darkNow();
          if (d && !s.dark) { s.dark = true; beep(330, 220); if (++s.outs <= 2) say(SAY.out[mateHere() ? 0 : 1]); }
          else if (!d && s.dark) { s.dark = false; litTip(); }
        }
        if (s.finale) s.lit = clamp((s.t - s.finale) / 0.6, 0, 1);
        s.dust = s.dust.filter((d) => s.t - d.at < 0.6); for (const d of s.dust) { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 60 * dt; d.vx *= 1 - dt * 3; }
        s.rings = s.rings.filter((r) => s.t - r.at < 0.4);
        if (s.tipAt && s.t - s.tipAt > 3) { view.tip.textContent = ''; s.tipAt = 0; }
        heroes(dt);
        paint();
      },
      draw() {
        const img = K.picture(sc.bg); if (!img) return K.background(sc.bg);
        if (EVENING && !glass) glass = readGlass(img);
        const u = s.lost ? 1 : clamp(s.t / live.seconds, 0, 1), ev = EVENING ? evening(u) : null, t = s.t;
        ctx.drawImage(img, 0, 0);
        if (EVENING) sky(ev); else cellar(t);
        // what stands in the rooms, from the back to the front, the rug under everything; the dark comes over them
        const inRoom = [...P.keys()].filter((id) => placed(id)).sort((a, b) => FLAT.order(P[a], P[b]));
        for (const id of inRoom) piece(id);
        if (EVENING) { dim(u, ev); sunAndStars(u); }
        wave(t);
        // where things go: the place for the piece in hand lit up (or the rug's, if that has to go first), and the hint's
        const hold = s.hold ? s.hold.id : -1, hv = hold >= 0 ? V[hold] : null;
        const near = hold >= 0 && ready(hold) && close(s.hold);                                      // judged by the finger, as letting go is
        const tip = !s.over && hold < 0 ? next() : undefined, showHint = tip !== undefined && !darkNow() && s.t > 0.3 && (s.quiet > 5 || done() === 0);   // in the dark the hand shows the switch
        const pulsing = s.t - s.pulse.at < 1.6 ? s.pulse.id : -1;
        for (let id = 0; id < N; id++) {
          if (placed(id) || parked(id) || s.over) continue;
          const goal = id === hold ? (ready(id) ? (near && fits(id, hv.f) ? 'near' : 'aim') : 'later') : null;   // green: let go and it is in
          const blocker = hold >= 0 && !ready(hold) && P[hold].after === id;
          ghost(id, goal || (blocker || id === pulsing || waiting(id) || (showHint && id === tip) ? 'aim' : theirs(id) ? 'mate' : ready(id) ? 'wait' : 'later'), id === hold && near);   // no arrow once it is there
        }
        // left standing at their place the wrong way round: they wait for a tap
        for (let id = 0; id < N; id++) if (parked(id)) { piece(id); if (!s.over) turnBadge(P[id].x + 8, P[id].y - P[id].size * FLAT.size(P[id].k, true)[1]); }
        // the heap: a moving blanket with two boxes (the cellar: an old canvas sheet), and what is still on it
        if (done() < N && !s.finale) FLAT.blanket(F);
        for (let id = 0; id < N; id++) if (!placed(id) && !parked(id) && !mine(id) && !theirs(id)) piece(id);
        if (LIGHT) darkness(t);                                                                     // the light out: dark over all but the two of them
        if (!s.finale) drawHeroes(true);                                                            // the two of them: under what they lift,
        for (let id = 0; id < N; id++) if (theirs(id)) piece(id);
        if (hold >= 0) piece(hold);
        if (!s.finale) drawHeroes(false);                                                           // in front of what they pull
        if (near && !fits(hold, hv.f)) turnBadge(hv.x + 10, hv.y - P[hold].size * FLAT.size(P[hold].k, false)[1] - 2);   // close, but the wrong way round
        for (const d of s.dust) { const a = 1 - (t - d.at) / 0.6; rect(d.x, d.y, 2, 2, `rgba(233,220,194,${a})`); }
        for (const r of s.rings) { const e = (t - r.at) / 0.4, rad = 2 + e * 7; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; rect(r.x + Math.cos(a) * rad, r.y + Math.sin(a) * rad, 1, 1, `rgba(255,248,231,${1 - e})`); } }
        if (showHint) hint(tip);
        if (s.finale) (RESCUE ? freed() : visitors());
      },
    };

    // The hand that shows what to do: it takes the piece from the heap and carries a pale copy of it to its place; a piece
    // the wrong way round it taps instead, for turning.
    function hint(id) {
      const v = V[id], p = P[id], c = (s.t % 2.6) / 2.6, hx = (x, y, a) => { ctx.save(); ctx.globalAlpha = a; bits(HAND, x - 3, y, '#FFF8E7'); ctx.restore(); };
      const [, h] = FLAT.size(p.k, parked(id)), from = { x: v.x, y: v.y - h * v.k / 2 };
      if (!fits(id, v.f)) { const press = c % 0.5 < 0.2 ? 2 : 0; turnBadge(v.x + 8, v.y - h * v.k); return hx(from.x, from.y + press, 1); }
      const e = clamp((c - 0.15) / 0.5, 0, 1), m = e < 0.5 ? 2 * e * e : 1 - 2 * (1 - e) * (1 - e), fade = c > 0.85 ? (1 - c) / 0.15 : 1;
      const x = from.x + (p.x - from.x) * m, y = from.y + (p.y - h * p.size / 2 - from.y) * m;
      if (c > 0.15) { ctx.save(); ctx.globalAlpha = 0.55 * fade; FLAT.draw(p.k, false, x, y + h * (v.k + (p.size - v.k) * m) / 2 + 2, v.k + (p.size - v.k) * m, v.f); ctx.restore(); }
      hx(x, y + (c < 0.15 ? 2 : 0), fade);
    }
    // At the end Sami and Žofia come in at the door and are thrilled; the two of them cheer at the front. The visitors
    // stop just inside the door, clear of the armchair, and jump for joy: up in the air with their arms high, a rest on
    // the floor between the jumps.
    // In the cellar, at the end the light turns warm, the door swings open and the one shut in walks out (`rescue`),
    // holding what she found, until it flies into the bag (the thing's `after`); she is glad, and the two cheer at the front.
    function cookbook(x, y) {                             // the thing in her hands: its picture, or a little red-and-white checked book
      const id = sc.thing && sc.thing.id, sp = K.sprites.loot;
      if (id && sp && sp.sizes && sp.sizes[id]) return thingAt(id, x, y, 10);
      x = Math.round(x); y = Math.round(y); rect(x - 5, y - 4, 10, 8, '#7E1A22');
      for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) if ((i >> 1) % 2 === (j >> 1) % 2) rect(x - 4 + i, y - 3 + j, 1, 1, '#FFF8E7');
      rect(x - 4, y + 3, 8, 1, '#E8DCC0');
    }
    function freed() {
      const FREE = [152, 266];                            // where she stops, in front of her door
      const u = s.t - s.finale, [x0, y0, x1, y1] = F.door, o = clamp(u / 0.3, 0, 1), gw = Math.round((x1 - x0 - 2) * o);
      rect(x0 + 1, y0 + 1, gw, y1 - y0 - 1, '#2B1F1A');                                               // the door swings open
      const lw = Math.max(2, x1 - x0 - 2 - gw); rect(x0 + 1 + gw, y0 + 1, lw, y1 - y0 - 1, '#8A5A2B'); rect(x0 + 1 + gw, y0 + 1, 1, y1 - y0 - 1, '#6E4522');
      const walk = clamp((u - 0.3) / 1.2, 0, 1), there = walk >= 1, e = 1 - (1 - walk) * (1 - walk), hx = (x0 + x1) / 2;
      const x = hx + (FREE[0] - hx) * e, y = y1 + (FREE[1] - y1) * e, after = ((sc.thing && sc.thing.after) || 1400) / 1000;
      if (u > 0.3 && K.sprites[RESCUE]) {
        const hop = u > after + 0.6 ? Math.round(Math.max(0, Math.sin(u * 6)) * 6) : there ? 0 : Math.round(Math.abs(Math.sin(u * 9)));
        // her sheet faces right: turned round while she runs left out of the door, and once there, to the kids on the left
        const flip = there ? x > 40 : FREE[0] < hx;
        K.figure(RESCUE, x, y - hop, !there ? 'run' : u < after + 0.6 ? 'stand' : hop > 2 ? 'joy' : 'cheer', u * 0.8, flip, 0.4);   // out through the door, then turned to the kids
        if (u < after) {                                                                                // the thing in her hands, until it flies into the bag:
          const bx = x + (there ? -7 : -4), by = y - 22, fr = (sc.thing && sc.thing.from) || [bx, by];   // just before, she holds it up
          const k = clamp((u - after + 0.4) / 0.3, 0, 1);                                               // where its flight starts (`from`)
          cookbook(bx + (fr[0] - bx) * k, by + (fr[1] - by) * k);
        }
      }
      if (u > 1.5 && !s.freeSaid && SAY.free) { s.freeSaid = true; say(forUs(SAY.free)); }
      const kids = mateHere() ? [who, mate()] : [who];
      kids.forEach((w, i) => { const hop = Math.round(Math.abs(Math.sin(u * 6 + i * 2)) * 6); K.hero(w, 40 + i * 30, 279 - hop, 'cheer', u, i === 1); });
    }
    function visitors() {
      const u = s.t - s.finale, walk = clamp((u - 0.3) / 1.1, 0, 1), there = walk >= 1, e = 1 - (1 - walk) * (1 - walk);   // they slow down as they arrive
      (sc.cast || []).forEach((id, i) => {
        if (!K.sprites[id]) return;
        const x = 176 + (162 + i * 17 - 176) * e, y = 250 + (262 + i * 4 - 250) * e;
        const hop = there ? Math.round(Math.max(0, Math.sin(u * 6 + i * 1.7)) * 6) : Math.round(Math.abs(Math.sin(u * 9 + i)));
        if (u > 0.3) K.figure(id, x, y - hop, there ? (hop > 2 ? 'joy' : 'cheer') : 'run', u * 0.8, there, 0.4);   // walking in faces left; then they turn to the room
      });
      const kids = mateHere() ? [who, mate()] : [who];
      kids.forEach((w, i) => { const hop = Math.round(Math.abs(Math.sin(u * 6 + i * 2)) * 6); K.hero(w, 40 + i * 30, 279 - hop, 'cheer', u, i === 1); });
    }
  }

  // ---- Malování: a winter picture painted together on an easel (play 'paint', world.js `paint`) ----
  // The picture is made in code from the shapes in world.js (Room.course.paint), for each layer: the colour its paint
  // shows at every pixel, where paint sticks (its shape and 3 px round it, so nothing is spoiled by going over a line)
  // and the cells the room counts. Paint is an amount per pixel (0 to 1000) that only ever grows, added up the same way
  // in any order, so the same strokes make the same picture on both phones. Shown in quarters with an ordered dither,
  // so it stays pixel art. The trees, the light in the window, the smoke and the snowflakes are drawn over it.
  const PAINT = (() => {
    const made = new WeakMap(), pics = new Map();
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
    const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const hash = (n) => { let h = Math.imul((n | 0) ^ 0x5bd1e995, 0x2c1b3c6d); h ^= h >>> 15; h = Math.imul(h, 0x297a2d39); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
    const PENCIL = rgb('#6F6A66'), LINEN = rgb('#F3EDDF');
    const fr = (c, x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
    // Everything about one painting that never changes, worked out once (about 30 ms).
    function geo(sc) {
      const cfg = sc.paint; if (made.has(cfg)) return made.get(cfg);
      const R = Room.course.paint(sc), { S, N, C, HOR } = R, NP = S * S, cb = cfg.cabin;
      const mtn = new Int8Array(NP), lit = new Uint8Array(NP), cap = new Uint8Array(NP), lake = new Uint8Array(NP), cab = new Uint8Array(NP);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const p = y * S + x, px = x + 0.5, py = y + 0.5, m = R.mountain(px, py);
        mtn[p] = m; lit[p] = m >= 0 && R.lit(px, py, m) ? 1 : 0; cap[p] = R.cap(px, py) ? 1 : 0; lake[p] = py >= HOR && R.lake(px, py) ? 1 : 0;
        cab[p] = R.inRect(px, py, cb.window) ? 4 : R.inRect(px, py, cb.door) ? 5 : R.inRect(px, py, cb.chimney) ? 3 : R.inPoly(px, py, cb.roof) ? 2 : R.inRect(px, py, cb.walls) ? 1 : 0;
      }
      const skyCol = (c, y) => { const t = Math.min(1, y / (HOR - 4)); return t < 0.58 ? mix(c[0], c[1], Math.pow(t / 0.58, 1.3)) : mix(c[1], c[2], (t - 0.58) / 0.42); };
      const skyC = cfg.steps.find((st) => st.k === 'sky').colors.map(rgb);
      // the colour a layer's paint shows at a pixel, and how much it covers what is under it; null: not this layer's
      function field(k, c, x, y, p) {
        if (k === 'sky') {
          if (y >= HOR + 1) return null;
          let v = skyCol(c, y);
          for (const [cy, ph] of [[30, 0], [47, 2], [66, 4.5], [84, 1.3]]) {                         // thin clouds lit from below
            const dy = Math.abs(y - cy - Math.sin(x * 0.045 + ph) * 3), w = clamp((Math.sin(x * 0.06 + ph * 1.7) + 0.2) / 0.9, 0, 1);
            if (dy < 2.2 && w > 0) v = mix(v, mix(c[1], [255, 240, 230], 0.4), (1 - dy / 2.2) * 0.36 * w);
          }
          if (y < 34 && hash(p * 7 + 3) > 0.993) v = [236, 238, 250];                                 // the first stars
          return [v, 1];
        }
        if (k === 'hills') {
          const m = mtn[p]; if (m < 0) return null;
          let v = lit[p] ? c[0] : c[1];
          if (m === 0) v = mix(v, skyCol(skyC, y), 0.35);                                              // the far one, paler in the air
          if (m === 2) v = mix(v, [40, 44, 70], 0.1);
          v = mix(v, [201, 198, 222], clamp((y - (HOR - 34)) / 34, 0, 1) * 0.3);                        // misty at the foot
          if (!lit[p] && (x * 3 + y * 2) % 13 === 0) v = mix(v, [40, 44, 70], 0.12);                  // lines in the rock
          return [v, 1];
        }
        if (k === 'peaks') {
          if (cap[p]) return [lit[p] ? c[0] : c[1], 1];
          if (mtn[p] >= 0 && y >= HOR - 12 && y < HOR + 1) return [mix(c[0], c[1], 0.25), 0.12 + clamp((y - (HOR - 12)) / 12, 0, 1) * 0.73];   // the mist: thin above
          return null;
        }
        if (k === 'snow') {
          if (y < HOR - 1) return null;
          if (lake[p]) {
            const [lx, ly, lw, lh] = cfg.lake, e = ((x + 0.5 - lx) / lw) ** 2 + ((y + 0.5 - ly) / lh) ** 2, my = 2 * HOR - y - 1;
            let v = c[0]; const q = my >= 0 && my < S ? my * S + x : -1;
            if (q >= 0 && mtn[q] >= 0) v = mix(v, lit[q] ? [150, 160, 200] : [118, 128, 172], 0.45);   // the mountains mirrored in the ice
            if (y % 3 === 0 && hash((y << 8) + (x >> 3)) > 0.6) v = mix(v, [235, 244, 250], 0.5);
            if (e > 0.75) v = mix(v, [140, 165, 192], 0.45);                                             // its rim
            return [v, 1];
          }
          let v = c[1];
          const d = Math.sin(x * 0.07 + y * 0.21) + Math.sin(x * 0.15 - y * 0.09 + 1.7);
          if (d > 0.9) v = mix(v, [196, 210, 230], Math.min(1, (d - 0.9) * 0.9) * 0.7);                 // blue shadows in the drifts
          if (y < HOR + 4) v = mix(v, [214, 222, 236], 0.55);
          const sx = cb.walls[0], sy = cb.walls[1] + cb.walls[3];
          if (x >= sx - 9 && x < sx && y >= sy - 10 && y < sy + 2) v = mix(v, [190, 200, 222], 0.5);     // the cabin's shadow
          return [v, 1];
        }
        if (k === 'cabin') {
          const q = cab[p]; if (!q) return null;
          if (q === 1) { let v = (y - cb.walls[1]) % 3 === 2 ? [107, 66, 38] : c[0]; if (x >= cb.walls[0] + cb.walls[2] / 2) v = mix(v, [176, 120, 72], 0.25); return [v, 1]; }   // logs
          if (q === 2) return [!R.inPoly(x + 0.5, y + 1.5, cb.roof) ? [90, 58, 34] : x + 0.5 < cb.roof[1][0] ? [178, 192, 214] : [222, 230, 242], 1];   // snow on the roof, its wooden edge under it
          if (q === 3) return [y < cb.chimney[1] + 1 ? [238, 242, 248] : [140, 75, 59], 1];
          if (q === 4) return [[59, 47, 44], 1];
          return [[90, 58, 34], 1];
        }
        return null;
      }
      // for the pencil lines: the parts of a layer's shape (a line is drawn where they meet, on the inner side)
      const label = (k, p, y) => (k === 'sky' ? (y + 0.5 < HOR && mtn[p] < 0 ? 1 : 0) : k === 'hills' ? (mtn[p] >= 0 ? mtn[p] * 2 + 1 + lit[p] : 0)
        : k === 'peaks' ? cap[p] : k === 'snow' ? (y + 0.5 >= HOR ? 1 + lake[p] : 0) : k === 'cabin' ? cab[p] : 0);
      const edgeBits = new Uint16Array(NP), base = new Uint8ClampedArray(NP * 3);
      for (let p = 0; p < NP; p++) { const n = (hash(p) - 0.5) * 7; for (let i = 0; i < 3; i++) base[p * 3 + i] = LINEN[i] + n; }   // the linen
      const steps = cfg.steps.map((st, s) => {
        const c = st.colors.map(rgb), F = new Uint8ClampedArray(NP * 3), A = new Uint8Array(NP), core = new Uint8Array(NP);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const p = y * S + x, f = field(st.k, c, x, y, p); if (!f) continue;
          const b = BAYER[(y & 3) * 4 + (x & 3)];
          for (let i = 0; i < 3; i++) F[p * 3 + i] = Math.floor(f[0][i] / 8 + b) * 8;
          A[p] = Math.round(f[1] * 255); core[p] = 1;
        }
        let mask = core;                                                                               // and a little round it, with the colour next to it
        for (let it = 0; it < (st.k === 'cabin' ? 2 : 3); it++) {
          const next = mask.slice();
          for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
            const p = y * S + x; if (mask[p]) continue;
            for (const [dx, dy] of NB) {
              const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
              const q = yy * S + xx; if (!mask[q]) continue;
              next[p] = 1; F[p * 3] = F[q * 3]; F[p * 3 + 1] = F[q * 3 + 1]; F[p * 3 + 2] = F[q * 3 + 2]; A[p] = A[q]; break;
            }
          }
          mask = next;
        }
        const rs = R.steps[s], zone = new Uint8Array(N * N);                                            // whose cell it is with two: 1 Kendrick's, 2 Kellyn's
        rs.cells.forEach((cell, i) => { zone[cell] = rs.who[i] === 'ken' ? 1 : 2; });
        const edges = [], ezone = [];
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const p = y * S + x, l = label(st.k, p, y); if (!l) continue;
          const edge = NB.slice(0, 4).some(([dx, dy]) => { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= S || yy >= S) return false; const m = label(st.k, yy * S + xx, yy); return m !== l && (m === 0 || m < l); });
          if (!edge) continue;
          edgeBits[p] |= 1 << s; edges.push(p);
          const ci = Math.floor(x / C), cj = Math.floor(y / C);
          let z = zone[cj * N + ci];
          for (const [dx, dy] of NB) { if (z) break; const i2 = ci + dx, j2 = cj + dy; if (i2 >= 0 && j2 >= 0 && i2 < N && j2 < N) z = zone[j2 * N + i2]; }
          ezone.push(z);
        }
        // the colour on each kid's brush: the middle of their part
        const pick = (w) => {
          const list = rs.cells.filter((_, i) => !w || rs.who[i] === w), cell = list[list.length >> 1]; if (cell === undefined) return st.colors[0];
          const p = (Math.floor(cell / N) * C + 2) * S + (cell % N) * C + 2; return `rgb(${F[p * 3]},${F[p * 3 + 1]},${F[p * 3 + 2]})`;
        };
        return { k: st.k, F, A, core, mask, zone, edges: Int32Array.from(edges), ezone: Uint8Array.from(ezone), paintable: core.some((v) => v), tip: { ken: pick('ken'), kel: pick('kel'), all: pick(null) } };
      });
      const g = { R, cfg, S, N, C, HOR, NP, steps, base, edgeBits };
      made.set(cfg, g);
      return g;
    }
    const layers = (g) => g.steps.map((st) => (st.paintable ? new Uint16Array(g.NP) : null));
    // One dab of the brush at (cx, cy) on layer s, radius r: most paint in the middle, streaks of the bristles along the
    // way it moves (ux, uy). Only where the layer's paint sticks, or (`inside`, rebuilt from cells) inside its lines.
    function stamp(g, A, s, cx, cy, r, ux, uy, k, inside) {
      const S = g.S, st = g.steps[s], M = inside ? st.core : st.mask, rr = r * r;
      const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(S - 1, Math.floor(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(S - 1, Math.floor(cy + r));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const ox = x + 0.5 - cx, oy = y + 0.5 - cy, d2 = ox * ox + oy * oy; if (d2 >= rr) continue;
        const p = y * S + x; if (!M[p]) continue;
        let f = 1 - d2 / rr;
        if (ux || uy) f *= 0.7 + 0.6 * hash(Math.floor((oy * ux - ox * uy) * 1.4 + 64) * 31 + s);
        const inc = Math.round(240 * k * f); if (inc > 0) { const v = A[p] + inc; A[p] = v > 1000 ? 1000 : v; }
      }
      return x1 >= x0 && y1 >= y0 ? [x0, y0, x1, y1] : null;
    }
    const grow = (a, b) => (!b ? a : !a ? b.slice() : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    // A stroke through points (whole canvas pixels, [x0, y0, x1, y1, …]): a firm dab where it starts, then dabs every
    // r/5 pixels along each piece. `from`: where the stroke was before these points.
    function stroke(g, A, s, pts, r, from, start) {
      let box = null, last = from, sp = Math.max(1, r / 5);
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const x = pts[i], y = pts[i + 1];
        if (!last || (start && i === 0)) box = grow(box, stamp(g, A, s, x, y, r, 0, 0, 2.5, false));
        else {
          const dx = x - last[0], dy = y - last[1], len = Math.sqrt(dx * dx + dy * dy);
          if (len) { const n = Math.ceil(len / sp); for (let k = 1; k <= n; k++) box = grow(box, stamp(g, A, s, last[0] + (dx * k) / n, last[1] + (dy * k) / n, r, dx / len, dy / len, 1, false)); }
        }
        last = [x, y];
      }
      return { box, last };
    }
    const cellXY = (g, c) => [(c % g.N) * g.C + g.C / 2, Math.floor(c / g.N) * g.C + g.C / 2];
    // Painted enough to count: the four pixels in the middle of the cell, on average.
    const covered = (g, A, c) => { const S = g.S, x = (c % g.N) * g.C + 1, y = Math.floor(c / g.N) * g.C + 1, p = y * S + x; return A[p] + A[p + 1] + A[p + S] + A[p + S + 1] >= 1800; };
    // A soft blob of paint on one cell, inside the lines (a cell the room has but this phone never saw painted).
    const blob = (g, A, s, c) => { const [x, y] = cellXY(g, c); return stamp(g, A, s, x, y, 4.6, 0, 0, 5, true); };
    // When a layer is done its paint settles into the bits of its shape no cell counts (behind the mountains, the edges);
    // a layer done well (`full`: gold, `cfg.gold` of it painted) flows into the last bare spots too and looks finished.
    function settle(g, A, s, full) {
      const st = g.steps[s], S = g.S, N = g.N, C = g.C;
      for (let p = 0; p < g.NP; p++) if (st.core[p] && (full || !st.zone[Math.floor(Math.floor(p / S) / C) * N + Math.floor((p % S) / C)])) A[p] = 1000;
    }
    const wellDone = (g, s, pct) => pct >= g.cfg.gold && g.R.steps[s].cells.length > 0;
    // A layer painted back from the room's cells (a phone coming in, a reload, the painting kept in the save). In a
    // finished layer a thin line or a speck left between strokes (most cells round it painted) gets a thin coat, as it had.
    function fill(g, A, s, bits, done, full) {
      const rs = g.R.steps[s], N = g.N;
      rs.cells.forEach((c, i) => { if (bits[i]) blob(g, A, s, c); });
      if (!done) return;
      rs.cells.forEach((c, i) => {
        if (bits[i]) return;
        let n = 0; const ci = c % N, cj = Math.floor(c / N);
        for (const [dx, dy] of NB) { const i2 = ci + dx, j2 = cj + dy; if (i2 < 0 || j2 < 0 || i2 >= N || j2 >= N) continue; const k = rs.at.get(j2 * N + i2); if (k !== undefined && bits[k]) n++; }
        if (n >= 5) { const [x, y] = cellXY(g, c); stamp(g, A, s, x, y, 4.6, 0, 0, 1.8, true); }
      });
      settle(g, A, s, full !== undefined ? full : wellDone(g, s, bits.reduce((a, b) => a + b, 0) / Math.max(1, bits.length)));
    }
    // The picture as pixels into `out` (RGBA) for x0..x1, y0..y1: the linen, every layer by how much paint it has
    // (in quarters, dithered), the pencil lines of the layers still to paint (`pencil`: from that layer on), and a light
    // tint of the kid's colour on the cells of their part of layer `cur` not painted yet (`tint`: 1 Kendrick's,
    // 2 Kellyn's, 3 all, in the colour `tintC`).
    function compose(g, out, L, o, x0 = 0, y0 = 0, x1 = g.S - 1, y1 = g.S - 1) {
      const { S, N, C, steps, base, edgeBits } = g, n = steps.length, pen = o.pencil === undefined ? -1 : o.pencil, cur = o.cur, tint = o.tint ? rgb(o.tintC) : null;
      const Z = tint && steps[cur] ? steps[cur].zone : null, TL = Z && L[cur];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const p = y * S + x, b = BAYER[(y & 3) * 4 + (x & 3)];
        let r = base[p * 3], gg = base[p * 3 + 1], bb = base[p * 3 + 2];
        for (let s = 0; s < n; s++) {
          const A = L[s], a = A ? A[p] : 0; if (!a) continue;
          const st = steps[s], q = (Math.min(4, Math.floor(a * 0.004 + b)) * 0.25 * st.A[p]) / 255; if (!q) continue;
          r += (st.F[p * 3] - r) * q; gg += (st.F[p * 3 + 1] - gg) * q; bb += (st.F[p * 3 + 2] - bb) * q;
        }
        if (TL && ((x + y) & 1) === 0 && TL[p] < 450) { const z = Z[Math.floor(y / C) * N + Math.floor(x / C)]; if (z & o.tint) { r += (tint[0] - r) * 0.22; gg += (tint[1] - gg) * 0.22; bb += (tint[2] - bb) * 0.22; } }
        if (pen >= 0 && edgeBits[p] >> pen) { r += (PENCIL[0] - r) * 0.4; gg += (PENCIL[1] - gg) * 0.4; bb += (PENCIL[2] - bb) * 0.4; }
        const i = p * 4; out[i] = r; out[i + 1] = gg; out[i + 2] = bb; out[i + 3] = 255;
      }
    }
    // A tree with its foot at (x, y) on the canvas (drawn at ox, oy): tiers of dark green with snow on them, smaller
    // further back; `n` of its 4 tiers grown.
    const treeH = (g, y) => 10 + (y - g.HOR) * 0.45;
    function tree(c, g, ox, oy, x, y, n) {
      const h = treeH(g, y), X = Math.round(ox + x), Y = Math.round(oy + y);
      fr(c, X - 1, Y - 3, 2, 3, '#5A3A22');
      for (let t = 0; t < n; t++) {
        const w = h * 0.36 * (1 - t * 0.17), th = Math.max(3, Math.round(h * 0.3)), by = Math.round(Y - 3 - t * h * 0.19);
        for (let r = 0; r < th; r++) {
          const half = Math.max(1, Math.round((w * (r + 1)) / th)), yy = by - th + r;
          fr(c, X - half, yy, half, 1, '#2E4A3A'); fr(c, X, yy, half + 1, 1, '#3F6B4F');
          if (r === 0) fr(c, X - 1, yy, 2, 1, '#EEF2F8');
          else if (r === 1) fr(c, X - 1, yy, 3, 1, '#DCE4EE');
          else if (r === th - 1 && half > 2) { fr(c, X + Math.round(half * 0.3), yy, 2, 1, '#E4EAF2'); fr(c, X - Math.round(half * 0.7), yy, 2, 1, '#B9C6D6'); }   // a little snow on its branches
        }
      }
    }
    // The light in the window, smoke from the chimney, snowflakes in the sky (`e`: { lit, smoke, flakes }), at time t.
    function extras(c, g, ox, oy, e, t) {
      const cb = g.cfg.cabin, [wx, wy, ww, wh] = cb.window;
      if (e.lit) {
        fr(c, ox + wx - 2, oy + wy - 2, ww + 4, wh + 4, 'rgba(255,214,122,0.3)');
        fr(c, ox + wx - 1, oy + cb.walls[1] + cb.walls[3] + 1, ww + 2, 2, 'rgba(255,214,122,0.35)');      // its light on the snow
        fr(c, ox + wx, oy + wy, ww, wh, '#FFD27A'); fr(c, ox + wx + ww / 2 - 0.5, oy + wy, 1, wh, '#7A4A2A'); fr(c, ox + wx, oy + wy + wh / 2 - 0.5, ww, 1, '#7A4A2A');
      }
      if (e.smoke) {
        const [hx, hy, hw] = cb.chimney;
        for (let k = 0; k < 5; k++) {
          const u = (t * 0.35 + k / 5) % 1, x = ox + hx + hw / 2 - u * 14 + Math.sin(u * 6 + k) * 1.5, y = oy + hy - 1 - u * 22, sz = Math.round(2 + u * 3);
          fr(c, x - sz / 2, y - sz / 2, sz, sz, `rgba(138,146,168,${(0.8 * (1 - u)).toFixed(2)})`); fr(c, x - sz / 2, y - sz / 2, sz - 1, 1, `rgba(236,238,244,${(0.7 * (1 - u)).toFixed(2)})`);
        }
      }
      (e.flakes || []).forEach(([x, y], k) => {
        const X = ox + x, Y = oy + y + Math.round(Math.sin(t * 1.5 + k) * 0.6), tw = Math.sin(t * 3 + k * 1.7) > 0.6;
        fr(c, X - 1, Y, 3, 1, '#FFFFFF'); fr(c, X, Y - 1, 1, 3, '#FFFFFF');
        if (tw) { fr(c, X - 2, Y, 1, 1, 'rgba(255,255,255,0.6)'); fr(c, X + 2, Y, 1, 1, 'rgba(255,255,255,0.6)'); fr(c, X, Y - 2, 1, 1, 'rgba(255,255,255,0.6)'); fr(c, X, Y + 2, 1, 1, 'rgba(255,255,255,0.6)'); }
      });
    }
    // Where trees and snowflakes go on the picture shown when none has been painted yet.
    function plain(g) {
      const trees = [];
      for (const [x, y] of [[8, 120], [24, 150], [10, 140], [40, 164], [62, 172], [82, 152], [104, 166], [110, 146], [172, 118], [170, 152]]) if (g.R.treeOk(x, y, trees)) trees.push({ x, y, n: 4 });
      return { done: null, trees, lit: 1, smoke: 1, flakes: [[20, 14], [62, 24], [100, 10], [150, 30], [80, 36], [130, 16]] };
    }
    // The finished painting as a little canvas of its own: from a painting kept in the save, or (none) the whole picture.
    function picture(sc, rec) {
      const key = rec ? `p${rec.at}:${rec.done.join('').length}:${rec.trees.length}` : 'plain'; if (pics.has(key)) return pics.get(key);
      const g = geo(sc), L = layers(g), e = rec ? { trees: rec.trees.map(([x, y, n]) => ({ x, y, n })), lit: rec.lit, smoke: rec.smoke, flakes: rec.flakes } : plain(g);
      g.steps.forEach((st, s) => { if (!st.paintable) return; const n = g.R.steps[s].cells.length; fill(g, L[s], s, rec ? Room.course.unhex(rec.done[s], n) : new Uint8Array(n).fill(1), true); });
      const cv = document.createElement('canvas'); cv.width = cv.height = g.S;
      const c = cv.getContext('2d'), im = c.createImageData(g.S, g.S);
      compose(g, im.data, L, {}); c.putImageData(im, 0, 0);
      e.trees.slice().sort((a, b) => a.y - b.y).forEach((t) => tree(c, g, 0, 0, t.x, t.y, t.n));
      extras(c, g, 0, 0, e, 0.4);
      pics.set(key, cv);
      return cv;
    }
    // A canvas made smaller in halves, smoothly, then to `w` across (for hanging it on a wall).
    function shrink(src, w) {
      let cur = src;
      while (cur.width / 2 >= w * 1.5) { const c2 = document.createElement('canvas'); c2.width = c2.height = Math.round(cur.width / 2); const x = c2.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(cur, 0, 0, c2.width, c2.height); cur = c2; }
      const out = document.createElement('canvas'); out.width = out.height = w; const x = out.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(cur, 0, 0, w, w);
      return out;
    }
    function small(sc, rec, w) {
      const key = `s${w}:${rec ? `${rec.at}:${rec.done.join('').length}:${rec.trees.length}` : 'plain'}`;
      if (!pics.has(key)) pics.set(key, shrink(picture(sc, rec), w));
      return pics.get(key);
    }
    // The pencil sketch on its own, small: for the easel while the story is told.
    function sketch(sc, w) {
      const key = `k${w}`; if (pics.has(key)) return pics.get(key);
      const g = geo(sc), cv = document.createElement('canvas'); cv.width = cv.height = g.S;
      const c = cv.getContext('2d'), im = c.createImageData(g.S, g.S); compose(g, im.data, [], { pencil: 0 }); c.putImageData(im, 0, 0);
      pics.set(key, shrink(cv, w));
      return pics.get(key);
    }
    // A wooden easel with a canvas of w x w at (x, y), its legs down to `floor`; `pic` on it.
    function easel(x, y, w, floor, pic) {
      const mid = x + w / 2;
      rect(mid - 1, y + w, 3, floor - 12 - y - w, '#5E3C22');                                        // the back leg
      for (const [a, b] of [[x + 4, x - 4], [x + w - 5, x + w + 3]]) for (let yy = y + w; yy < floor; yy++) rect(a + ((b - a) * (yy - y - w)) / (floor - y - w), yy, 3, 1, '#7A4E2C');
      rect(x - 3, y - 3, w + 6, w + 6, '#7A4E2C'); rect(x - 3, y - 3, w + 6, 1, '#A87A4C'); rect(x - 2, y - 2, w + 4, w + 4, '#5E3C22');
      rect(x - 6, y + w + 1, w + 12, 3, '#8A5A34'); rect(x - 6, y + w + 1, w + 12, 1, '#B08458'); rect(x - 6, y + w + 4, w + 12, 1, '#4A2E1A');   // the ledge
      rect(mid - 2, y - 8, 4, 6, '#7A4E2C');                                                          // the clamp on top
      if (pic) ctx.drawImage(pic, x, y, w, w); else rect(x, y, w, w, '#F3EDDF');
    }
    return { geo, layers, stamp, stroke, covered, blob, settle, wellDone, fill, compose, tree, treeH, extras, picture, small, sketch, easel, cellXY, fr };
  })();

  // The level: the canvas on the easel fills the screen, the palette on a stool and the two of them with their brushes
  // below. Six layers, one after the other: drag to paint (each kid's part of the layer tinted in their colour, its
  // outline glowing), tap trees onto the snow and tap them to grow, tap the window, the chimney and the sky at the
  // end. A layer is done with Hotovo (both of them) once enough of it is painted, or by itself when nearly all is.
  // No clock, nothing to lose. What one paints shows on the other phone stroke by stroke (`fx` 'st'); the cells go to
  // the room (`ev` 'cells'), which keeps count, and any cell this phone never saw painted is painted in from there.
  function Paint(sc, place, sn) {
    const who = me(), cfg = sc.paint, g = PAINT.geo(sc), R = g.R, S = g.S, N = g.N, [OX, OY] = cfg.canvas, NS = cfg.steps.length, COL = FLAT.COL;
    const L = PAINT.layers(g), cv = document.createElement('canvas'); cv.width = cv.height = S;
    const cvx = cv.getContext('2d'), img = cvx.createImageData(S, S);
    let live = sn, own = new Uint8Array(0), sentAt = new Float64Array(0), roomBits = new Uint8Array(0), roomFor = '';
    const s = { t: 0, over: false, endAt: 0, endShown: false, step: -1, stroke: null, pts: [], start: false, fxK: 0, fxR: 6, fxAt: 0, flushAt: 0, repairAt: 0, seen: new Map(), dirty: null, full: true, look: '',
      idleAt: 0, hint: null, hintFor: '', tipFor: -1, tipAt: 0, firstAt: -1, sayAt: -99, said: '', encAt: 0, enc: 0, mixed: false, sparks: [], sparkAt: -9,
      mate: { last: null, at: -9, r: 6 }, paintingAt: -9, pend: [], grow: {}, lit: false, smoke: false, flakes: [], dry: null, rings: [], planted: false, html: '', hud: '' };
    const two = () => !!live.two && mateHere();
    const stepCfg = () => cfg.steps[live.step];
    const brushR = () => { const st = stepCfg(); return st && st.r ? st.r[live.two ? (who === 'kel' ? 0 : 1) : 2] : 6; };
    const tipOf = (st) => st.tip[live.two ? (who === 'ken' ? 0 : 1) : 2];
    const myZone = () => (two() ? (who === 'ken' ? 1 : 2) : 3);
    const view = stage('<span class="dots"></span><span class="pname"></span><span class="meter"><i></i></span>', '');
    view.tip.classList.add('paint');
    const dots = view.hud.querySelector('.dots'), pname = view.hud.querySelector('.pname'), meter = view.hud.querySelector('.meter'), bar = meter.querySelector('i');
    dots.innerHTML = cfg.steps.map(() => '<i></i>').join('');
    const keys = pad([{ id: 'done', label: 'Hotovo ✓', side: 'right', big: true, hidden: true, press: hotovo }]);
    const tip = (html) => { if (s.html !== html) { s.html = html; view.tip.innerHTML = html; } };
    const say = (text, mood) => { s.said = (mood !== undefined ? face('monika', mood) : '') + esc(text); s.sayAt = s.t; };
    const bare = (k, i) => !roomBits[i] && !PAINT.covered(g, L[k], R.steps[k].cells[i]);
    const dirty = (box) => { if (box) s.dirty = !s.dirty ? box.slice() : [Math.min(s.dirty[0], box[0]), Math.min(s.dirty[1], box[1]), Math.max(s.dirty[2], box[2]), Math.max(s.dirty[3], box[3])]; };
    const room = () => Room.course.paintStep(sc, live);
    const unhexOf = (() => { const memo = new Map(); return (k, h) => { const key = `${k}:${h}`; if (!memo.has(key)) { if (memo.size > 40) memo.clear(); memo.set(key, Room.course.unhex(h, R.steps[k].cells.length)); } return memo.get(key); }; })();

    // ---- the painting on this phone, from the room ----
    function rebuild() {
      L.forEach((A, k) => {
        if (!A) return; A.fill(0);
        if (k < live.step) PAINT.fill(g, A, k, unhexOf(k, live.done[k] || ''), true, PAINT.wellDone(g, k, live.pct[k] || 0));
        else if (k === live.step) PAINT.fill(g, A, k, unhexOf(k, live.cov || ''), false);
      });
      s.full = true;
    }
    function newStep() {
      const n = R.steps[live.step] ? R.steps[live.step].cells.length : 0;
      own = new Uint8Array(n); sentAt = new Float64Array(n).fill(-99); roomFor = ''; roomBits = new Uint8Array(n);
      s.firstAt = -1; s.idleAt = s.t; s.hint = null; s.sparks = []; s.planted = false; s.full = true;
    }
    function readRoom() {
      if (roomFor === live.cov && roomBits.length === (R.steps[live.step] ? R.steps[live.step].cells.length : 0)) return;
      roomFor = live.cov; roomBits = R.steps[live.step] ? unhexOf(live.step, live.cov || '') : new Uint8Array(0);
    }
    // cells the room counts but this phone never saw painted (a stroke lost on the way, a phone that came in late):
    // after a moment, painted in from there
    function repair() {
      for (let k = 0; k <= Math.min(live.step, NS - 1); k++) {
        const A = L[k]; if (!A) continue;
        const bits = k < live.step ? unhexOf(k, live.done[k] || '') : roomBits, cells = R.steps[k].cells;
        for (let i = 0; i < cells.length; i++) {
          if (!bits[i] || PAINT.covered(g, A, cells[i])) continue;
          const key = k * 4096 + i, at = s.seen.get(key);
          if (at === undefined) s.seen.set(key, s.t);
          else if (s.t - at > 1.5) { dirty(PAINT.blob(g, A, k, cells[i])); s.seen.delete(key); if (k !== live.step) s.full = true; }
        }
      }
    }
    // the cells of this layer my own strokes have covered, and those the room has not got yet go to it (again after
    // 3 s if the room still has not got them), at most 150 in a message
    function mine(box, k) {
      if (!box || k !== live.step || !L[k]) return;
      const at = R.steps[k].at, A = L[k];
      for (let j = Math.floor(box[1] / g.C); j <= Math.floor(box[3] / g.C); j++) for (let i = Math.floor(box[0] / g.C); i <= Math.floor(box[2] / g.C); i++) {
        const c = j * N + i, n = at.get(c); if (n !== undefined && !own[n] && PAINT.covered(g, A, c)) own[n] = 1;
      }
    }
    function flush(now) {
      if (!own.length || s.over || live.phase !== 'play') return;
      if (!now && Net.now() - s.flushAt < 400) return;
      s.flushAt = Net.now(); readRoom();
      const cells = R.steps[live.step].cells, out = [];
      for (let i = 0; i < own.length && out.length < 150; i++) if (own[i] && !roomBits[i] && s.t - sentAt[i] > 3) { out.push(cells[i]); sentAt[i] = s.t; }
      if (out.length) Net.send({ type: 'ev', e: 'cells', l: live.step, c: out });
    }
    // my stroke to the other phone, a few points at a time; each piece starts from the point the last one ended at (or,
    // `s`, is the start of a stroke), so it is painted the same whatever order the pieces arrive in
    function sendFx() {
      if (!s.pts.length || (!s.start && s.pts.length <= 2)) return;
      if (mateHere()) Net.send({ type: 'fx', k: 'st', l: s.fxK, r: s.fxR, ...(s.start ? { s: 1 } : {}), p: s.pts });
      s.pts = s.pts.slice(-2); s.start = false; s.fxAt = Net.now();
    }

    // ---- what the fingers do ----
    const inCanvas = (x, y, m = 0) => x >= OX - m && x < OX + S + m && y >= OY - m && y < OY + S + m;
    const open = () => !s.over && live.phase === 'play' && !live.paused && Net.now() >= live.stepAt && !!stepCfg();
    function target(cx, cy) {                                                                        // the cabin layer: what a tap there is for
      const cb = cfg.cabin, [wx, wy, ww, wh] = cb.window, [hx, hy, hw] = cb.chimney;
      if (cx >= wx - 4 && cx < wx + ww + 4 && cy >= wy - 4 && cy < wy + wh + 4) return 'window';
      if (cx >= hx - 4 && cx < hx + hw + 4 && cy >= hy - 6 && cy < hy + 4) return 'chimney';
      if (cy < g.HOR - 6) return 'sky';
      return null;
    }
    function treesNow() {                                                                           // the room's, with my own not answered yet
      const list = live.trees.map((t) => ({ id: t.id, x: t.x, y: t.y, n: Math.max(t.n, s.grow[t.id] && s.t - s.grow[t.id].at < 3 ? s.grow[t.id].n : 0) }));
      for (const p of s.pend) if (s.t - p.at < 3 && !live.trees.some((t) => Math.abs(t.x - p.x) <= 1 && Math.abs(t.y - p.y) <= 1)) list.push({ id: -1, x: p.x, y: p.y, n: 1 });
      return list;
    }
    const flakesNow = () => [...live.flakes, ...s.flakes.filter((f) => s.t - f.at < 3 && !live.flakes.some((q) => q[0] === f.x && q[1] === f.y)).map((f) => [f.x, f.y])];
    function treeTap(cx, cy) {
      const list = treesNow();
      const tall = (t) => { const h = PAINT.treeH(g, t.y); return 3 + (t.n - 1) * h * 0.19 + Math.max(3, Math.round(h * 0.3)); };   // as grown so far
      const hit = list.filter((t) => Math.abs(cx - t.x) <= 6 && cy <= t.y + 3 && cy >= t.y - tall(t) - 2).sort((a, b) => b.y - a.y)[0];   // the one in front
      if (hit) {
        if (hit.id < 0) return;
        if (hit.n >= 4) { say('Ten už je velký. Zasaď další!'); return beep(330); }
        s.grow[hit.id] = { n: hit.n + 1, at: s.t }; Net.send({ type: 'ev', e: 'grow', l: live.step, id: hit.id }); return beep(660 + hit.n * 110);
      }
      const x = Math.round(cx), y = Math.round(clamp(cy + 3, cfg.trees.band[0], cfg.trees.band[1])), [lx, ly, lw, lh] = cfg.lake, cb = cfg.cabin;
      s.rings.push({ x: OX + cx, y: OY + cy, at: s.t });
      if (cy < g.HOR - 4) { say('Stromečky rostou na sněhu.'); return beep(220); }
      if (list.length >= cfg.trees.most) { say('Víc stromečků se už nevejde.'); return beep(220); }
      if (!R.treeOk(x, y, list)) {
        const ice = ((x - lx) / (lw + 4)) ** 2 + ((y - ly) / (lh + 3)) ** 2 <= 1, home = x >= cb.roof[0][0] - 4 && x < cb.roof[2][0] + 4 && y >= cb.roof[1][1] - 4 && y < cb.walls[1] + cb.walls[3] + 4;
        say(ice ? 'Na led ne. Na sníh!' : home ? 'Kousek dál od chaloupky.' : 'Kousek dál od stromečku.'); return beep(220);
      }
      s.pend.push({ x, y, at: s.t }); Net.send({ type: 'ev', e: 'plant', l: live.step, x, y }); beep(523, 659);
      if (!s.planted) { s.planted = true; say('Klepej na stromek, ať vyroste.'); }
    }
    function cabinTap(cx, cy) {
      const tg = target(cx, cy); if (!tg) return;
      if (tg === 'window') { if (live.lit || s.lit) return; s.lit = true; Net.send({ type: 'ev', e: 'lit', l: live.step }); return beep(880, 1175); }
      if (tg === 'chimney') { if (live.smoke || s.smoke) return; s.smoke = true; Net.send({ type: 'ev', e: 'smoke', l: live.step }); return beep(440, 523); }
      const x = Math.round(cx), y = Math.round(cy), all = flakesNow();
      if (x < 2 || x >= S - 2 || y < 2) return;
      if (all.length >= 16) { say('Sněhu už je dost.'); return beep(330); }
      if (all.some((f) => Math.abs(f[0] - x) < 4 && Math.abs(f[1] - y) < 4)) return;
      s.flakes.push({ x, y, at: s.t }); Net.send({ type: 'ev', e: 'flake', l: live.step, x, y }); beep(1320);
    }
    function hotovo() {
      if (s.over || !open() || !room().enough) return;
      flush(true); Net.send({ type: 'ev', e: 'next', l: live.step }); beep(520, 660);
    }

    // ---- drawing ----
    function draft() {                                                                                // the picture's pixels, where they changed
      const tint = live.phase === 'play' && !s.over && L[live.step] ? myZone() : 0, look = `${live.step} ${tint} ${who}`;
      if (look !== s.look) { s.look = look; s.full = true; }
      const box = s.full ? [0, 0, S - 1, S - 1] : s.dirty; if (!box) return;
      PAINT.compose(g, img.data, L, { pencil: s.over ? -1 : live.step, cur: live.step, tint, tintC: COL[who] }, box[0], box[1], box[2], box[3]);
      cvx.putImageData(img, 0, 0, box[0], box[1], box[2] - box[0] + 1, box[3] - box[1] + 1);
      s.full = false; s.dirty = null;
    }
    function outline() {                                                                              // the layer being painted: its lines glow, mine moving
      const st = g.steps[live.step]; if (!st || s.over || Net.now() < live.stepAt) return;
      const E = st.edges, Z = st.ezone, mz = myZone(), ph = Math.floor(s.t * 6);
      ctx.fillStyle = COL[who];
      for (let i = 0; i < E.length; i++) { const z = Z[i]; if (z && !(z & mz)) continue; const x = E[i] % S, y = (E[i] / S) | 0; if (((x + y + ph) >> 2) & 1) ctx.fillRect(OX + x, OY + y, 1, 1); }
      if (mz !== 3) {
        ctx.globalAlpha = 0.5; ctx.fillStyle = COL[mate()];
        for (let i = 0; i < E.length; i++) { const z = Z[i]; if (!z || z & mz) continue; const x = E[i] % S, y = (E[i] / S) | 0; if (((x + y) >> 2) & 1) ctx.fillRect(OX + x, OY + y, 1, 1); }
        ctx.globalAlpha = 1;
      }
    }
    function ring(x, y, r, col, a) {
      ctx.globalAlpha = a; ctx.fillStyle = col;
      const n = Math.max(12, Math.round(r * 4));
      for (let k = 0; k < n; k++) { const u = (k / n) * Math.PI * 2; ctx.fillRect(Math.round(x + Math.cos(u) * r), Math.round(y + Math.sin(u) * r), 1, 1); }
      ctx.globalAlpha = 1;
    }
    function hand(x, y) { bits(HAND, Math.round(x) - 3, Math.round(y), '#FFF8E7'); }
    // with nothing done for a while: the hand shows where (the biggest bare patch of my part, a spot for a tree, the
    // window or the chimney)
    function findHint() {
      const st = stepCfg(), k = live.step; if (!st) return null;
      const cb = cfg.cabin, taps = () => (!live.lit && !s.lit ? { x: cb.window[0] + 3, y: cb.window[1] + 3, tap: true } : !live.smoke && !s.smoke ? { x: cb.chimney[0] + 2, y: cb.chimney[1] + 1, tap: true } : null);
      if (st.k === 'trees') {
        const list = treesNow(), young = list.find((t) => t.id >= 0 && t.n < 4); if (young) return { x: young.x, y: young.y - 4, tap: true };
        for (const [x, y] of [[8, 120], [24, 150], [10, 140], [40, 164], [62, 172], [82, 152], [104, 166], [110, 146], [172, 118], [170, 152]]) if (R.treeOk(x, y, list)) return { x, y: y - 3, tap: true };
        return null;
      }
      if (st.k === 'cabin' && (!live.two || who === 'kel') && taps()) return taps();
      if (!L[k]) return null;
      readRoom();
      const rs = R.steps[k], mz = myZone(), counts = new Map();
      let best = null, most = 0;
      rs.cells.forEach((c, i) => { if ((rs.who[i] === 'ken' ? 1 : 2) & mz && bare(k, i)) counts.set(c, i); });
      if (!counts.size && st.k === 'cabin' && taps()) return taps();                                 // Kendrick's walls done, and Kellyn has not tapped yet
      if (!counts.size) rs.cells.forEach((c, i) => { if (bare(k, i)) counts.set(c, i); });
      for (const c of counts.keys()) {
        let n = 0; const ci = c % N, cj = Math.floor(c / N);
        for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (counts.has((cj + dj) * N + ci + di) && ci + di >= 0 && ci + di < N) n++;
        if (n > most) { most = n; best = c; }
      }
      if (best === null) return null;
      const [x, y] = PAINT.cellXY(g, best); return { x, y, tap: false };
    }
    function kids() {
      const list = two() ? ['ken', 'kel'] : [who];
      const st = g.steps[Math.min(live.step, NS - 1)];
      for (const w of list) {
        const left = w === 'ken', x = left ? 34 : 158, flip = !left, mineK = w === who;
        if (s.over && s.t - s.endAt > 0.4) { const hop = Math.round(Math.abs(Math.sin(s.t * 6 + (left ? 0 : 2))) * 6); K.hero(w, x, 284 - hop, 'cheer', s.t, flip); continue; }
        const busy = mineK ? s.t - s.paintingAt < 0.35 : s.t - s.mate.at < 0.35, f = Math.floor(s.t * 7) % 2;
        const pose = busy ? 'point' : 'stand';
        K.hero(w, x, 284, pose, busy ? K.frame(f) : K.loop(s.t + (left ? 0 : 0.4), 1.5), flip);
        const h = K.hand(w, pose, busy ? f : 0, flip), hx = Math.round(x + h.x), hy = Math.round(284 + h.y), d = flip ? -1 : 1;
        for (let k = 0; k < 8; k++) rect(hx + Math.round(d * k * 0.6), hy - k, 1, 1, '#8A5A34');            // the brush, its tip in the colour of my part
        rect(hx + Math.round(d * 4.8) - 1, hy - 10, 3, 3, INK);
        rect(hx + Math.round(d * 4.8), hy - 9, 1, 1, st ? st.tip[live.two ? w : 'all'] : '#FFFFFF');
      }
    }
    function palette() {                                                                              // the palette on a stool, the layer's colours on it
      rect(80, 254, 32, 3, '#7A4E2C'); rect(80, 254, 32, 1, '#A87A4C'); rect(83, 257, 3, 27, '#5E3C22'); rect(106, 257, 3, 27, '#5E3C22'); rect(94, 257, 3, 22, '#4A2E1A');
      for (let j = 0; j < 12; j++) { const hw = Math.round(17 * Math.sqrt(1 - ((j - 5.5) / 6) ** 2)); rect(96 - hw - 1, 241 + j, hw * 2 + 2, 1, INK); rect(96 - hw, 241 + j, hw * 2, 1, '#D8B27A'); }
      rect(103, 249, 3, 2, '#B08458');
      const st = cfg.steps[Math.min(live.step, NS - 1)], mz = g.steps[Math.min(live.step, NS - 1)].tip[live.two ? who : 'all'];
      st.colors.forEach((c, i) => {
        const x = 84 + i * 8, y = 244 + (i % 2) * 3;
        rect(x - 1, y - 1, 7, 6, INK); rect(x, y, 5, 4, c); rect(x + 1, y, 2, 1, 'rgba(255,255,255,0.5)');
      });
      rect(84 + st.colors.length * 8, 245, 6, 5, INK); rect(85 + st.colors.length * 8, 246, 4, 3, mz);       // my own mix
    }
    function signature() { const K2 = ['#..#', '#.#.', '##..', '#.#.', '#..#']; bits(K2, OX + 153, OY + 167, INK); rect(OX + 158, OY + 169, 1, 1, INK); bits(K2, OX + 160, OY + 167, INK); }

    rebuild(); s.step = live.step; newStep(); readRoom();
    if (live.resumed) say('Pokračujeme, kde jste skončili.', 3);

    return {
      sync(sn2) {
        live = sn2;
        if (live.step !== s.step) {
          const was = s.step;
          if (was >= 0 && live.step > was) {
            for (let k = was; k < live.step && k < NS; k++) if (L[k]) { if (k > was) PAINT.fill(g, L[k], k, unhexOf(k, live.done[k] || ''), false); PAINT.settle(g, L[k], k, PAINT.wellDone(g, k, live.pct[k] || 0)); }
            if (s.stroke) { sendFx(); s.stroke = null; }
            const gold = !!live.gold[was];
            s.dry = { at: s.t, k: was }; cheer(gold ? 'Zlatá tečka!' : 'Krásně!'); beep(...(gold ? [784, 988, 1319] : [523, 659, 784]));
          } else rebuild();
          s.step = live.step; newStep();
        }
        readRoom();
        s.pend = s.pend.filter((p) => s.t - p.at < 3 && !live.trees.some((t) => Math.abs(t.x - p.x) <= 1 && Math.abs(t.y - p.y) <= 1));
      },
      over() {
        if (s.over) return;
        s.over = true; s.endAt = s.t; s.stroke = null; keys.show('done', false); s.full = true;
        for (let k = 0; k < NS; k++) if (L[k] && k < live.done.length) PAINT.settle(g, L[k], k, PAINT.wellDone(g, k, live.pct[k] || 0));
        beep(523, 659, 784, 1047);
      },
      fx(m) {
        if (m.k !== 'st' || !Array.isArray(m.p)) return;
        const k = m.l | 0; if (!L[k]) return;
        const pts = m.p.slice(0, 80).map((v) => Math.round(+v) || 0), r = clamp(+m.r || 6, 2, 14); if (pts.length < 2) return;
        const res = m.s ? PAINT.stroke(g, L[k], k, pts, r, null, true) : PAINT.stroke(g, L[k], k, pts.slice(2), r, [pts[0], pts[1]], false);
        s.mate.last = res.last; s.mate.at = s.t; s.mate.r = r; dirty(res.box);
        if (!s.mixed && res.box && k === live.step && two()) {                                       // our colours met
          const at = R.steps[k].at;
          for (let j = Math.floor(res.box[1] / g.C); j <= Math.floor(res.box[3] / g.C) && !s.mixed; j++) for (let i = Math.floor(res.box[0] / g.C); i <= Math.floor(res.box[2] / g.C); i++) { const n = at.get(j * N + i); if (n !== undefined && own[n]) { s.mixed = true; say('Vaše barvy se potkaly a smíchaly!', 3); break; } }
        }
      },
      down(x, y, id) {
        if (s.stroke || !open() || !L[live.step] || !inCanvas(x, y, 4)) return;
        const cx = Math.round(clamp(x - OX, 0, S - 1)), cy = Math.round(clamp(y - OY, 0, S - 1));
        if (stepCfg().k === 'cabin' && target(cx, cy) === 'sky') return;                              // a snowflake (a stroke may start on the window or the chimney: a tap there still lights it)
        const k = live.step, r = brushR(), res = PAINT.stroke(g, L[k], k, [cx, cy], r, null, true);
        s.stroke = { id, last: res.last, k, r }; s.pts = [cx, cy]; s.start = true; s.fxK = k; s.fxR = r;
        dirty(res.box); mine(res.box, k);
        s.paintingAt = s.t; s.idleAt = s.t; s.hint = null; if (s.firstAt < 0) s.firstAt = s.t;
      },
      move(x, y, dx, id) {
        if (!s.stroke || s.stroke.id !== id) return;
        if (!open() || s.stroke.k !== live.step) { sendFx(); s.stroke = null; return; }
        const cx = Math.round(clamp(x - OX, -4, S + 3)), cy = Math.round(clamp(y - OY, -4, S + 3)), [lx, ly] = s.stroke.last;
        if ((cx - lx) ** 2 + (cy - ly) ** 2 < 4) return;                                             // on by 2 px at least
        const k = live.step, res = PAINT.stroke(g, L[k], k, [cx, cy], s.stroke.r, s.stroke.last, false);
        s.stroke.last = res.last; s.pts.push(cx, cy); dirty(res.box); mine(res.box, k);
        s.paintingAt = s.t; s.idleAt = s.t;
        if (s.pts.length >= 20 || Net.now() - s.fxAt > 100) sendFx();
        flush(false);
      },
      up(x, y, tapped, id) { if (!s.stroke || s.stroke.id !== id) return; sendFx(); s.stroke = null; flush(true); },
      tap(x, y) {
        const st = stepCfg(); if (!st || !open() || !inCanvas(x, y)) return;
        s.idleAt = s.t; s.hint = null;
        if (st.k === 'trees') treeTap(x - OX, y - OY);
        else if (st.k === 'cabin') cabinTap(x - OX, y - OY);
      },
      leave() { sendFx(); flush(true); },
      peek: () => ({ step: live.step, phase: live.phase, n: live.n, q: room(), over: s.over, hint: s.hint, pend: s.pend.length, tip: view.tip.textContent, r: brushR(), two: two(), drying: Net.now() < live.stepAt, done: (() => { const b = K.ui.querySelector('[data-k="done"]'); return !!b && !b.hidden; })(),
        cov: R.steps.map((rs, k) => (L[k] ? Room.course.hex(rs.cells.map((c) => (PAINT.covered(g, L[k], c) ? 1 : 0))) : '')),
        px: () => { const d = new Uint8ClampedArray(S * S * 4); PAINT.compose(g, d, L, {}); let b = ''; for (let i = 0; i < d.length; i += 4) b += String.fromCharCode(d[i], d[i + 1], d[i + 2]); return btoa(b); } }),
      update(dt) {
        s.t += dt;
        const st = stepCfg(), q = room(), drying = Net.now() < live.stepAt;
        if (s.t - s.repairAt > 1) { s.repairAt = s.t; repair(); }
        if (s.stroke && Net.now() - s.fxAt > 100) sendFx();
        if (!s.stroke && Net.now() - s.flushAt > 2000) flush(true);                                    // anything the room missed, again
        // the bar: the layers done (gold for a clean one), the one now, how far it is
        const hud = `${live.step} ${live.gold.join()} ${Math.round(q.pct * 50)} ${q.enough}`;
        if (hud !== s.hud) {
          s.hud = hud;
          dots.querySelectorAll('i').forEach((d, i) => { d.classList.toggle('on', i < live.step); d.classList.toggle('gold', i < live.step && !!live.gold[i]); d.classList.toggle('now', i === live.step && !s.over); });
          pname.textContent = st ? st.name : ''; bar.style.width = `${Math.round(Math.min(1, q.pct) * 100)}%`; meter.classList.toggle('ok', !!q.enough);
        }
        const voted = !!(live.ok && live.ok[who]), theyVoted = !!(live.ok && live.ok[mate()]);
        keys.show('done', !s.over && !!st && q.enough && !drying); keys.enable('done', !voted); keys.mark('done', theyVoted && !voted);
        // what the line at the bottom says: drying, waiting for the other one, the layer's job, a word from Babi Monika
        if (st && !drying && s.tipFor !== live.step) { s.tipFor = live.step; s.tipAt = s.t; }
        if (s.t - s.encAt > 22 && s.t - s.paintingAt < 4 && s.firstAt >= 0 && s.t - s.firstAt > 8 && s.t - s.sayAt > 8 && !s.over) {
          s.encAt = s.t;
          const more = { sky: 'To je ale nebe!', hills: 'Hory jako opravdové.', snow: 'Jako opravdový sníh.', trees: 'Stromečky jsou rády, když jich je víc.', cabin: 'V chaloupce bude teplo.' }[st && st.k];
          const all = ['Krásně.', 'Jen pomaloučku, není kam spěchat.', more].filter(Boolean);
          say(all[s.enc++ % all.length], 3);
        }
        let html = '';
        if (s.over) html = '';
        else if (drying) html = 'Barva schne…';
        else if (st && two() && voted && !theyVoted) html = esc(`Čeká se na ${heroName(mate())}…`);
        else if (st && two() && theyVoted && !voted && q.enough) html = esc(`${heroName(mate())} má hotovo. Ty taky?`);
        else if (s.t - s.sayAt < 3.5) html = s.said;
        else if (st && (s.firstAt < 0 || s.t - s.firstAt < 6) && s.t - s.tipAt < 16) html = esc(tipOf(st));
        else if (st && st.r && q.pct >= 0.8 && !q.auto && s.sparks.length) html = face('monika', 3) + esc('Ještě kousek bílého plátna, tady.');
        tip(html);
        // the bare spots left once most is done: up to three sparkles
        if (st && L[live.step] && q.pct >= 0.8 && !drying && s.t - s.sparkAt > 3) {
          s.sparkAt = s.t; readRoom();
          const rs = R.steps[live.step], left = [];
          rs.cells.forEach((c, i) => { if (bare(live.step, i)) left.push(c); });
          s.sparks = left.length ? [0, 1, 2].map((k) => left[Math.floor(((k * 0.37 + 0.13) % 1) * left.length)]).filter((c, i, a) => a.indexOf(c) === i) : [];
        } else if (!st || q.pct < 0.8) s.sparks = [];
        if (!s.over && st && !drying && s.t - s.idleAt > 5 && !s.stroke) { const want = `${live.step} ${q.pct.toFixed(2)} ${live.trees.length} ${live.lit} ${live.smoke}`; if (!s.hint || s.hintFor !== want) { s.hintFor = want; s.hint = findHint(); } }
        else s.hint = null;
        s.rings = s.rings.filter((r) => s.t - r.at < 0.4);
        if (s.over && !s.endShown && s.t - s.endAt > 2.6) { s.endShown = true; view.end(true, 'Obraz je hotový!', 'Krásná zimní krajina. Babi Monika ji pověsí na zeď.'); }
      },
      draw() {
        const pic = K.picture(sc.bg); if (!pic) return K.background(sc.bg);
        ctx.drawImage(pic, 0, 0);
        draft();
        // the easel: its legs and ledge, a wooden edge round the canvas; the canvas itself
        PAINT.easel(OX, OY, S, 286, cv);
        ctx.save(); ctx.beginPath(); ctx.rect(OX, OY, S, S); ctx.clip();
        treesNow().sort((a, b) => a.y - b.y).forEach((t) => PAINT.tree(ctx, g, OX, OY, t.x, t.y, t.n));
        PAINT.extras(ctx, g, OX, OY, { lit: live.lit || s.lit, smoke: live.smoke || s.smoke, flakes: flakesNow() }, s.t);
        outline();
        if (s.dry && s.t - s.dry.at < 1.2) {                                                          // the layer just done dries: a shine runs across it
          const u = (s.t - s.dry.at) / 1.2, rs = R.steps[s.dry.k];
          rs.cells.forEach((c) => { const i = c % N, j = Math.floor(c / N); if (Math.abs(i + j - u * 2 * N) < 1.2 && (c * 7) % 3 === 0) { const [x, y] = PAINT.cellXY(g, c); rect(OX + x - 1, OY + y, 3, 1, '#FFF8E7'); rect(OX + x, OY + y - 1, 1, 3, '#FFF8E7'); } });
        }
        for (const c of s.sparks) { const [x, y] = PAINT.cellXY(g, c); glint(OX + x, OY + y, s.t + c * 0.13, 1.1); }
        if (s.stroke) ring(OX + s.stroke.last[0], OY + s.stroke.last[1], s.stroke.r, COL[who], 0.8);
        if (s.mate.last && s.t - s.mate.at < 0.8) ring(OX + s.mate.last[0], OY + s.mate.last[1], s.mate.r, COL[mate()], 0.8 * (1 - (s.t - s.mate.at) / 0.8));
        for (const r of s.rings) ring(r.x, r.y, 3 + ((s.t - r.at) / 0.4) * 5, '#FFF8E7', 1 - (s.t - r.at) / 0.4);
        if (s.over && s.t - s.endAt > 0.3) signature();
        ctx.restore();
        if (s.hint) {                                                                                 // the hand: tapping, or sweeping over the bare patch
          const c = s.t % 1.6, x = OX + s.hint.x + (s.hint.tap ? 0 : Math.sin(s.t * 3) * 10), y = OY + s.hint.y + (s.hint.tap && c < 0.25 ? 2 : 0);
          hand(x, y);
        }
        if (s.over) {                                                                                 // a gold frame closes round it
          const e = clamp((s.t - s.endAt) / 0.6, 0, 1), w = Math.round(1 + e * 3);
          ctx.globalAlpha = e;
          rect(OX - w, OY - w, S + 2 * w, w, '#D9A441'); rect(OX - w, OY + S, S + 2 * w, w, '#8A6420'); rect(OX - w, OY, w, S, '#E8BC52'); rect(OX + S, OY, w, S, '#A87A2E');
          rect(OX - w, OY - w, S + 2 * w, 1, '#FFE08A');
          ctx.globalAlpha = 1;
        }
        palette();
        kids();
        if (s.over && s.t - s.endAt > 0.5 && K.sprites.monika) {                                       // Babi Monika comes to see it, and is so happy
          const u = s.t - s.endAt - 0.5, walk = clamp(u / 1.1, 0, 1), e = 1 - (1 - walk) * (1 - walk), x = 210 + (124 - 210) * e, there = walk >= 1;
          const hop = there ? Math.round(Math.max(0, Math.sin(u * 6)) * 6) : 0;
          K.figure('monika', x, 284 - hop, there ? (hop > 2 ? 'joy' : 'cheer') : 'run', u * 0.8, true);
        }
      },
    };
  }

  // ---- the end of a place with a finale of its own (Ostrov: Christmas evening at Babi Monika's): its picture, the
  // painting from Malování framed on the wall under the lamp (the default winter picture if they have none), snow in
  // the window, the tree's lights twinkling, Babi Monika and the kids together, and the place's `done` lines told one
  // after the other in the story's box; then back to the map ----
  function Finale(place) {
    let t = 0, line = 0, box = null, saidAt = 0;
    const sc = place.scenes.find((x) => x.play === 'paint'), lines = place.done || [];
    const rec = () => (st() && st().save.paint) || null;
    const SNOWING = Array.from({ length: 16 }, (_, k) => [152 + ((k * 23) % 36), (k * 41) % 56, 5 + (k % 4) * 2, k * 1.9]);
    const LIGHTS = Array.from({ length: 26 }, (_, k) => { const y = 98 + k * 3.6, hw = Math.max(3, (y - 88) * 0.24); return [Math.round(168 + (((k * 37) % 100) / 100 * 2 - 1) * hw * 0.85), Math.round(y)]; });
    function show() {
      if (box) box.remove(); box = null; saidAt = t;
      if (line >= lines.length) {
        const card = add('<div class="card low"><h2>Hotovo!</h2><button class="btn">Na mapu</button></div>');
        card.querySelector('button').addEventListener('click', () => { beep(520, 660); Net.send({ type: 'home' }); });
        return;
      }
      const [key, text] = lines[line], name = key === 'hero' ? heroName() : key ? personName(key) : '', said = Array.isArray(text) ? text[mateHere() ? 0 : 1] : text;   // [with two, alone]
      box = add(`<div class="say">${key === 'hero' ? face(me(), 1) : key ? face(key, 3) : ''}${name ? `<b>${esc(name)}</b>` : ''}<p>${esc(said)}</p><i>&gt;</i></div>`);
      box.addEventListener('click', next);
    }
    function next() { beep(440); line++; show(); }
    const speaking = () => (line < lines.length ? lines[line][0] : 'all');
    return {
      enter() { show(); beep(523, 659, 784, 1047); },
      tap() { if (box) next(); },
      update(dt) { t += dt; },
      draw() {
        if (!K.picture(place.finale)) return K.background(place.finale);
        K.background(place.finale);
        ctx.save(); ctx.beginPath(); ctx.rect(152, 28, 36, 52); ctx.clip();                              // snow falling past the window
        for (const [x0, y0, v, ph] of SNOWING) { const x = x0 + Math.round(Math.sin(t * 1.2 + ph) * 2), y = 28 + Math.floor((y0 + t * v) % 56); rect(x, y, 1, 1, '#FFFFFF'); if (v > 8) rect(x + 1, y, 1, 1, 'rgba(255,255,255,0.5)'); }
        ctx.restore();
        rect(169, 28, 2, 52, '#F6F2EA'); rect(152, 58, 36, 2, '#F6F2EA');                                // the window's bars stay in front
        const blink = Math.floor(t * 2.5);
        LIGHTS.forEach(([x, y], k) => rect(x, y, 1, 1, ['#FFD43A', '#FF5A6E', '#7FD3FF', '#FFF8E7'][(k + blink) % 4]));
        if (Math.floor(t * 3) % 2) rect(168, 81, 1, 1, '#FFF8E7');
        // the painting under the lamp, in a gilded frame, lit from above
        const pic = sc ? PAINT.small(sc, rec(), 50) : null;
        rect(85, 41, 58, 58, '#7A5418'); rect(86, 42, 56, 56, '#D9A441'); rect(86, 42, 56, 1, '#FFE08A'); rect(86, 42, 1, 56, '#F2CF6A'); rect(141, 42, 1, 56, '#A87A2E'); rect(86, 97, 56, 1, '#8A6420');
        rect(88, 44, 52, 52, '#5E4420');
        if (pic) ctx.drawImage(pic, 89, 45);
        ctx.globalAlpha = 0.12; rect(89, 45, 50, 18, '#FFE9B8'); ctx.globalAlpha = 1;
        // Babi Monika and the kids, in front of the tree and the table; whoever speaks has a little hop
        const who = me(), kids = mateHere() ? [who, mate()] : [who], key = speaking(), u = t - saidAt;
        const hop = (on, ph) => (on && u < 0.6 ? Math.round(Math.sin((u / 0.6) * Math.PI) * 4) : key === 'all' ? Math.round(Math.max(0, Math.sin(t * 5 + ph)) * 5) : 0);
        if (K.sprites.monika) { const h = hop(key === 'monika', 1.3); K.figure('monika', 126, 218 - h, key === 'all' ? (h > 2 ? 'joy' : 'cheer') : key === 'monika' ? 'front' : 'three', t, true); }
        kids.forEach((w, i) => { const h = hop(key === 'hero', i * 2), x = kids.length > 1 ? 66 + i * 28 : 86; K.hero(w, x, 218 - h, key === 'hero' || key === 'all' ? 'cheer' : 'stand', t, false); });
      },
    };
  }

  // ---- a place is finished: the people are free, and now they can be named ----
  const Rescued = (place) => {
    if (place.finale) return Finale(place);                                            // a place that ends with a scene of its own (Ostrov: Christmas)
    let t = 0;
    return {
      enter() {
        const lines = (place.done || []).map(([key, text]) => (key ? `<p class="line">${face(key, 1)}<span><strong>${esc(personName(key))}:</strong> ${esc(text)}</span></p>` : `<p>${esc(text)}</p>`)).join('');
        const card = add(`<div class="card top"><h2>${place.saves.length ? 'Zachráněno!' : 'Hotovo!'}</h2>${lines}<button class="btn">${place.saves.length ? 'Dál' : 'Na mapu'}</button></div>`);
        card.querySelector('button').addEventListener('click', () => { beep(520, 660); Net.send({ type: 'home' }); });
        beep(520, 660, 780, 1040);
      },
      update(dt) { t += dt; },
      draw() {
        const sc = place.scenes[place.scenes.length - 1], gy = sc.ground || GROUND, two = mateHere();
        K.background(sc.bg, 0, place.look);
        if (sc.play === 'flat' && K.picture(sc.bg)) FLAT.furnish(sc);                     // the flat they have just moved into
        K.hero(me(), two ? 30 : 52, gy - Math.abs(Math.sin(t * 6)) * 6, 'cheer', t);
        if (two) K.hero(mate(), 66, gy - Math.abs(Math.sin(t * 6 + 2)) * 6, 'cheer', t);
        place.saves.forEach((sv, i) => {
          const hop = Math.round(Math.max(0, Math.sin(t * 6 + i * 1.7)) * 6);                  // jumping for joy: arms up in the air, a rest on the floor between
          if (K.sprites[sv.id]) K.figure(sv.id, 118 + i * 40, gy - hop, hop > 2 ? 'joy' : 'cheer', t, true);
          else { rect(104 + i * 26, gy - 30, 12, 30, INK); rect(105 + i * 26, gy - 29, 10, 28, '#FFD43A'); }
        });
      },
    };
  };

  // ---- the album: everyone rescued so far ----
  // ---- saving. The game saves by itself: the room counts a level the moment it is won, and every phone keeps a
  // copy. The save code carries it to another phone or browser: how many levels are done (they are played in
  // order), as the word of the last one won and four digits that check it, e.g. KOALA-4721. A place that opens on its
  // day (Ostrov) is a story of its own, played whenever it opens: once some of it is won, four more digits say how far
  // in it, e.g. KOALA-4721-0388. Nothing is kept on the server for it, so it works even after the server has
  // forgotten everything.
  const storyOf = (p) => Room.branchOf(WORLD, p);
  const STORIES = ['', ...new Set(places.map(storyOf).filter(Boolean))];                // the main story first
  const storyPlaces = (b) => places.filter((p) => storyOf(p) === b);
  const storyScenes = (b) => storyPlaces(b).flatMap((p) => p.scenes);
  const SCENES = storyScenes('');
  const doneIn = (b) => {
    let n = 0;
    for (const p of storyPlaces(b)) { const pr = progress(p); if (pr.done) { n += p.scenes.length; continue; } n += Math.min(pr.scene | 0, p.scenes.length); break; }
    return n;
  };
  const levelsDone = () => STORIES.map(doneIn);                                         // how far in each story
  const digits = (n, k = 0) => String((n * 1543 + 2718 + k * 4099) % 10000).padStart(4, '0');   // k: which story (the main one as it always was)
  const codeOf = (ns) => {
    let last = ns.length; while (last > 1 && !ns[last - 1]) last--;                      // the stories with nothing won at the end are left out
    return `${ns[0] ? SCENES[ns[0] - 1].code || 'MISE' : 'START'}-${ns.slice(0, last).map((n, k) => digits(n, k)).join('-')}`;
  };
  const fromCode = (text) => {
    const d = (String(text).match(/\d/g) || []).join('');
    if (!d.length || d.length % 4 || d.length / 4 > STORIES.length) return null;
    const ns = d.match(/\d{4}/g).map((q, k) => { for (let n = 0; n <= storyScenes(STORIES[k]).length; n++) if (digits(n, k) === q) return n; return null; });
    return ns.includes(null) ? null : STORIES.map((_, k) => ns[k] || 0);
  };
  const progressFor = (ns) => Object.fromEntries(STORIES.flatMap((b, k) => {
    let n = ns[k] || 0;
    return storyPlaces(b).map((p) => { const m = Math.min(p.scenes.length, n); n -= m; return [p.id, { scene: m, done: m === p.scenes.length }]; });
  }));
  const Saves = {
    enter() {
      const bar = add('<div class="bar"><button data-back>&lt; Zpět</button><span>Uložení</span></div>');
      bar.querySelector('[data-back]').addEventListener('click', () => { beep(440); backToMap(); });
      const box = add(`<div class="saves">
        <p>Hra se ukládá sama po každé vyhrané úrovni.</p>
        <p class="code"></p>
        <p class="small">To je váš kód. Vyfoťte si ho nebo opište. Na jiném telefonu ho zadáte a hrajete dál.</p>
        <form><input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="Zadej kód" aria-label="Kód"><button class="btn">Načíst</button></form>
        <p class="note" aria-live="polite"></p>
        <button class="btn red" data-new>Nová hra</button>
      </div>`);
      const code = box.querySelector('.code'), note = box.querySelector('.note');
      const show = () => { code.textContent = codeOf(levelsDone()); };
      show();
      box.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const field = box.querySelector('input'), ns = fromCode(field.value), had = levelsDone();
        if (ns === null) { beep(180); note.textContent = 'Tenhle kód neznám. Zkontrolujte čísla.'; return; }
        if (ns.every((n, k) => n <= had[k])) { beep(180); note.textContent = 'Tady už jste stejně daleko, nebo dál. Odehrané úrovně si zahrajete znovu: klepněte na ně na mapě.'; return; }
        beep(520, 660, 780); field.value = '';
        Net.send({ type: 'load', places: progressFor(ns) });
        // the first story with something still to play that is open now (Ostrov before Christmas is not, but is said)
        const left = (j) => ns[j] < storyScenes(STORIES[j]).length;
        const shut = (b) => !OPEN && storyPlaces(b).every((p) => { const at = Room.opensOf(WORLD, p); return at && !(Net.now() >= at); });
        const k = STORIES.findIndex((b, j) => left(j) && !shut(b)), wait = STORIES.find((b, j) => left(j) && shut(b));
        const o = wait && ((p) => (p.opens ? p : WORLD.regions[p.region]))(storyPlaces(wait)[0]);   // a place on its own day, or its region
        note.textContent = `Načteno! ${k >= 0 ? `Pokračujete: ${storyScenes(STORIES[k])[ns[k]].name}.` : `Všechno je hotové.${o ? ` ${o.name} se otevře ${o.xmas ? 'na Boží hod ráno' : 'už brzy'}.` : ''}`}`;
        setTimeout(show, 600);
      });
      box.querySelector('[data-new]').addEventListener('click', () => {
        beep(330);
        const ask = add(`<div class="card"><h2>Nová hra?</h2><p>Všechno odehrané se smaže, i na druhém telefonu. Kód si nejdřív vyfoťte, kdybyste se chtěli vrátit.</p>
          <div class="two"><button class="btn red" data-a="yes">Smazat</button><button class="btn" data-a="no">Ne</button></div></div>`);
        ask.addEventListener('click', (e) => {
          const b = e.target.closest('[data-a]'); if (!b) return;
          ask.remove();
          if (b.dataset.a === 'no') return beep(440);
          beep(660, 520, 330);
          Net.send({ type: 'restart' });
          setTimeout(backToMap, 500);
        });
      });
    },
    draw() { rect(0, 0, W, H, '#3A2F33'); },
  };

  const Album = {
    enter() {
      const bar = add('<div class="bar"><button data-back>&lt; Zpět</button><span>Album</span></div>');
      bar.querySelector('[data-back]').addEventListener('click', () => { away = false; shown = null; route(); });
      const people = places.flatMap((p) => p.saves);
      add(`<div class="album">${people.map((s) => {
        const got = st().save.album.includes(s.id), sp = K.sprites[s.id], x = got && sp && sp.extra;
        const pic = x ? `<img alt="" src="${K.asset(`assets/sprites/${x.file}`)}" style="width:${x.w / 8}em;height:${x.h / 8}em">` : '';
        const head = got ? face(s.id, 3) || `<span>${esc(s.name.charAt(0))}</span>` : '<span>?</span>';
        return `<div data-got="${got ? 1 : 0}">${head}${got ? esc(s.name) : '???'}${pic}</div>`;
      }).join('')}</div>`);
    },
    draw() { rect(0, 0, W, H, '#3A2F33'); },
  };

  K.net = Net;                                 // for looking in from outside when testing
  go(Title);
  // Every other picture, asked for while the title is up, so a level opens without waiting for its pictures.
  setTimeout(() => [...new Set(WORLD.places.flatMap((p) => p.scenes.map((s) => s.music)).filter(Boolean))].forEach(K.loadTune), 1500);
  setTimeout(() => K.preload([...((window.ASSETS && window.ASSETS.bg) || []).map((id) => `assets/bg/${id}.png`),
    ...Object.values(K.sprites).flatMap((sp) => [sp.file, sp.faces && sp.faces.file, sp.still && sp.still.file].filter(Boolean)).map((f) => `assets/sprites/${f}`)]), 400);
  if (save.who) Title.join(save.who);          // back again: straight to one's seat
})();
