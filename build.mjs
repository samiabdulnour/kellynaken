// Builds the site: the game from game/ into docs/, ready for server.mjs (or any web host) to serve.
//   node build.mjs
// docs/       the game, played by the two of them together, each on their own device
// docs/v2/    the same two-phone game with every level open: its own room on the server, its own save on the phones
// docs/v3/    the same game for trying levels out: played alone on one device, every level open, its own save
import fs from 'node:fs';
import crypto from 'node:crypto';

const here = new URL('.', import.meta.url).pathname;
const read = (p) => fs.readFileSync(here + p, 'utf8');

// Every build gets a version, made from the game's files: the page asks for its scripts, styles and pictures with it,
// so after an update a phone fetches the new files at once and never mixes them with ones it still has from before.
const walk = (dir) => fs.readdirSync(here + dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name])).sort();
const build = crypto.createHash('sha256'); for (const f of walk('game')) build.update(f).update(fs.readFileSync(here + f));
const BUILD = build.digest('hex').slice(0, 10);
// The stylesheet asks for the game's own font (game/assets/fonts/) with the version too.
const gameCss = read('game/game.css').replace(/url\((assets\/[\w./-]+)\)/g, (m, f) => `url(${f}?v=${BUILD})`);
if (!gameCss.includes(`.woff2?v=${BUILD})`)) throw new Error('could not put the version into the font links');
const gamePage = (extra) => {
  let page = read('game/index.html').replace(/(href|src)="((?:assets\/(?:fonts\/|icons\/)?)?[\w.-]+\.(?:css|js|woff2|png|webmanifest))"/g, (m, a, f) => `${a}="${f}?v=${BUILD}"`);
  page = page.replace('<script src="assets/manifest.js', `<script>window.BUILD = '${BUILD}';${extra || ''}</script>\n<script src="assets/manifest.js`);
  if (!page.includes(`window.BUILD = '${BUILD}'`)) throw new Error('could not put the version into the game page');
  // The page preloads the bold font (the title needs it at once). It must ask for exactly what game.css asks for, or the font downloads twice.
  for (const [, f] of page.matchAll(/rel="preload" href="([^"]+)"/g)) if (!gameCss.includes(`url(${f})`)) throw new Error('the page preloads what game.css does not ask for: ' + f);
  if (!page.includes(`app.webmanifest?v=${BUILD}"`)) throw new Error('could not put the version into the web app manifest link');
  return page;
};
// The web app manifest: what a phone needs to put the game on its home screen and open it full screen from there.
// Its addresses are relative, so the front page, /v2/ and /v3/ each open as their own app; its icons carry the version too.
const manifest = (extra) => JSON.stringify({ ...JSON.parse(read('game/app.webmanifest').replace(/"(assets\/icons\/[\w.-]+\.png)"/g, `"$1?v=${BUILD}"`)), ...extra }, null, 2) + '\n';
fs.rmSync(here + 'docs', { recursive: true, force: true });       // docs/ is only ever what this build makes
fs.cpSync(here + 'game', here + 'docs', { recursive: true });
fs.writeFileSync(here + 'docs/index.html', gamePage());
fs.writeFileSync(here + 'docs/game.css', gameCss);
fs.writeFileSync(here + 'docs/app.webmanifest', manifest());
fs.writeFileSync(here + 'docs/.nojekyll', '');                    // GitHub Pages: serve the files as they are
fs.cpSync(here + 'game', here + 'docs/v2', { recursive: true });
fs.writeFileSync(here + 'docs/v2/index.html', gamePage(" window.OPEN = true; window.ROOM = 'v2';").replace('<title>Kellyn a Ken</title>', '<title>Kellyn a Ken · v2</title>')
  .replace('content="Kellyn a Ken">', 'content="K a K v2">'));
fs.writeFileSync(here + 'docs/v2/game.css', gameCss);
fs.writeFileSync(here + 'docs/v2/app.webmanifest', manifest({ name: 'Kellyn a Ken · v2', short_name: 'K a K v2' }));
fs.cpSync(here + 'game', here + 'docs/v3', { recursive: true });
fs.writeFileSync(here + 'docs/v3/index.html', gamePage(' window.INSPECT = true;').replace('<title>Kellyn a Ken</title>', '<title>Kellyn a Ken · zkušební verze</title>')
  .replace('content="Kellyn a Ken">', 'content="K a K zkouška">'));
fs.writeFileSync(here + 'docs/v3/game.css', gameCss);
fs.writeFileSync(here + 'docs/v3/app.webmanifest', manifest({ name: 'Kellyn a Ken · zkušební verze', short_name: 'K a K zkouška' }));

console.log(`Built docs/, docs/v2/ and docs/v3/ (version ${BUILD})`);
