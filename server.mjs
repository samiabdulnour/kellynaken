// Serves the game from docs/ and runs the room the two of them play in together, each on their own device.
//   node server.mjs            (PORT defaults to 8080)
// No dependencies. The rules live in game/room.js, which the page also loads; here they run for real, with one seat
// per hero: Kendrick ("ken") and Kellyn ("kel"). The page listens on a server-sent event stream and posts its moves back.
//   /api/stream   the room's state, as it changes (one seat per hero; the same device can take its seat again)
//   /api/act      a move from one hero
//   /api/ping     a knock that keeps the free server awake; says which build it serves (a page played alone asks)
// A second room, `?room=v2` on the stream (and `room: 'v2'` in a move), is the /v2/ page's: the same two-phone game
// with every level open, for trying levels out together. It never touches the real game's room, nor it the other's.
// (The game itself lived at /v2/ long ago: the room's old paths there, /v2/api/..., still lead to the real game's room.)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, 'docs');
const PORT = Number(process.env.PORT) || 8080;
const WHO = ['ken', 'kel'];
const CORS = { 'Access-Control-Allow-Origin': '*' };

// ---- the room ----
globalThis.window = globalThis;                      // the game's files hang their things on `window`
await import('./game/world.js');
await import('./game/room.js');
// The build the site serves, sent with the room's state: a page left open from before an update then loads the new one.
const BUILD = (() => { try { return (fs.readFileSync(path.join(SITE, 'index.html'), 'utf8').match(/window\.BUILD = '(\w+)'/) || [])[1] || ''; } catch (e) { return ''; } })();
// CLOCK_SHIFT: only for trying things out locally, never set on the live server: moves the room's clock (and with it
// both phones') by this many milliseconds or to this moment (e.g. CLOCK_SHIFT=2026-12-25T06:59:30Z), to see a place open.
const SHIFT = (() => { const v = process.env.CLOCK_SHIFT || ''; return !v ? 0 : /^-?\d+$/.test(v) ? +v : (Date.parse(v) || Date.now()) - Date.now(); })();
// A room: who is connected in it (`seats`: { res, id }), a seat just left (its timer), and the device that last held each seat.
// `open`: every level may be played (the /v2/ room).
function makeRoom(open) {
  const seats = { ken: null, kel: null }, leaving = {}, last = {};
  const game = globalThis.Room.create({
    world: globalThis.WORLD, solo: false, open, now: () => Date.now() + SHIFT,
    emit: (to, msg) => { const line = `data: ${JSON.stringify(msg.type === 'state' && BUILD ? { ...msg, build: BUILD } : msg)}\n\n`; for (const w of WHO) if ((to === 'all' || to === w) && seats[w]) seats[w].res.write(line); },
  });
  return { seats, leaving, last, game };
}
const ROOMS = { '': makeRoom(false), v2: makeRoom(true) };   // the real game's, and /v2/'s
// The room a request names; the old paths under /v2/api/ are always the real game's.
const roomOf = (url, name) => { const n = url.pathname.startsWith('/v2/') ? '' : name || ''; return typeof n === 'string' && Object.hasOwn(ROOMS, n) ? ROOMS[n] : null; };
// Something on every stream at least every 10 s: a phone whose stream has gone quiet for 20 s opens it afresh. A named
// event, so a page from before this ignores it.
setInterval(() => { for (const r of Object.values(ROOMS)) for (const w of WHO) if (r.seats[w]) r.seats[w].res.write('event: ping\ndata: 1\n\n'); }, 10000);
setInterval(() => { for (const r of Object.values(ROOMS)) r.game.tick(); }, 250);   // games that run on their own between messages (the salon)
// In a walk (or the flat, or a learn kitchen) a phone that drops out for a moment, in a tunnel or a lift or asleep,
// keeps its seat for 15 s: the other waits for it rather than the level ending for both (a walk says so). Only while
// it is being played: at its story or its end card, and everywhere else, 4 s, as always. A learn kitchen dropped all
// the same goes on later from the dish it was on.
function inWalk(game) {
  const sn = game.state.scene, w = game.state.where; if (!sn || sn.phase !== 'play' || !w || w.screen !== 'scene') return false;
  const p = globalThis.WORLD.places.find((q) => q.id === w.place), sc = p && p.scenes[sn.index];
  return !!sc && (sc.play === 'platform' || sc.play === 'flat' || (sc.play === 'kitchen' && sc.kitchen.mode === 'learn'));
}
function sit(room, req, res, who, id, save) {
  const { seats, leaving, last, game } = room;
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no', ...CORS });
  res.write('retry: 1500\n\n');
  if (seats[who] && seats[who].id !== id) { res.write(`data: ${JSON.stringify({ type: 'taken' })}\n\n`); return res.end(); }   // another device already plays this hero
  if (seats[who]) seats[who].res.end();              // the same device coming back
  seats[who] = { res, id }; last[who] = id;
  clearTimeout(leaving[who]); leaving[who] = null;
  game.join(who, save);
  req.on('close', () => {
    if (!seats[who] || seats[who].res !== res) return;
    seats[who] = null;
    leaving[who] = setTimeout(() => { leaving[who] = null; if (!seats[who]) game.leave(who); }, inWalk(game) ? 15000 : 4000);   // a short blip in the connection is forgiven
  });
}

// ---- http ----
const MIME = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.ico': 'image/x-icon', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS }); res.end(JSON.stringify(obj)); };
function readBody(req, done) {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 2000) req.destroy(); });
  req.on('end', () => { let b = {}; try { b = JSON.parse(body || '{}'); } catch (e) {} done(b && typeof b === 'object' ? b : {}); });
}
function serveFile(res, pathname, search) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { res.writeHead(400); return res.end('Bad request'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(SITE, path.normalize(rel));
  if (!file.startsWith(SITE + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, buf) => {
    // A folder asked for without its last slash (/v3): send the browser to /v3/, so the page's own files are found.
    if (err && err.code === 'EISDIR') { res.writeHead(301, { Location: pathname + '/' + (search || ''), 'Cache-Control': 'no-cache' }); return res.end(); }
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' });
    res.end(buf);
  });
}
const API = { '/api/stream': 'stream', '/api/act': 'act', '/api/ping': 'ping', '/v2/api/stream': 'stream', '/v2/api/act': 'act', '/coop/ping': 'ping' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const api = API[url.pathname];
  if (api === 'ping') return json(res, 200, { ok: true, build: BUILD });
  if (api === 'stream' && req.method === 'GET') {
    const who = url.searchParams.get('who'), id = url.searchParams.get('id') || '', room = roomOf(url, url.searchParams.get('room'));
    if (!WHO.includes(who) || !id) return json(res, 400, { error: 'who must be ken or kel, with an id' });
    if (!room) return json(res, 400, { error: 'no such room' });
    let save = null; try { save = JSON.parse(url.searchParams.get('save') || 'null'); } catch (e) {}
    return sit(room, req, res, who, id, save);
  }
  if (api === 'act' && req.method === 'POST') {
    // From the device in the seat, or the one that held it a moment ago and may still come back. Who sent it and from
    // which device stay here: the move goes on without them (the other phone never learns this one's key).
    return readBody(req, (b) => {
      const { who, key, room: name, ...m } = b, room = roomOf(url, name);
      const ok = !!room && WHO.includes(who) && (room.seats[who] ? room.seats[who].id === key : !!room.leaving[who] && room.last[who] === key);
      if (ok) room.game.act(who, m); json(res, 200, { ok });
    });
  }
  if (api || /^\/(api|v2\/api|coop)\//.test(url.pathname)) return json(res, 404, { error: 'unknown' });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveFile(res, url.pathname, url.search);
}).listen(PORT, () => console.log(`Kellyn a Ken on http://localhost:${PORT}`));
