// Testet den Werbefilter mit nachgebauten YouTube-Antworten (ohne Fernseher).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const timers = [];
const sandbox = {
  console: { log() {}, warn: console.warn },
  JSON: { parse: JSON.parse, stringify: JSON.stringify },
  setInterval: (fn) => timers.push(fn),
  setTimeout: () => {},
  document: { readyState: 'complete', body: null, querySelector: () => null },
  isFinite,
};
sandbox.window = sandbox;
sandbox.location = { hostname: 'www.youtube.com' };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'userScript.js'), 'utf8'), sandbox);

// Ergebnis zurück in normale Node-Objekte holen (die Sandbox hat eigene Array-Prototypen).
const parse = (obj) => JSON.parse(JSON.stringify(sandbox.JSON.parse(JSON.stringify(obj))));

// 1. Player-Antwort mit Werbeplanung
const player = parse({
  videoDetails: { videoId: 'abc', title: 'Test' },
  streamingData: { formats: [{ itag: 18 }] },
  adPlacements: [{ adPlacementRenderer: {} }],
  adSlots: [{ adSlotRenderer: {} }],
  playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
  playbackContext: { contentPlaybackContext: { foo: 1 } },
});
assert.deepStrictEqual(player.adPlacements, []);
assert.deepStrictEqual(player.adSlots, []);
assert.strictEqual(player.playerAds, false);
assert.strictEqual(player.videoDetails.title, 'Test');
assert.deepStrictEqual(player.streamingData.formats, [{ itag: 18 }]);
assert.strictEqual(player.playbackContext.contentPlaybackContext.isInlinePlaybackNoAd, true);

// 2. Startseite mit Werbe-Kacheln zwischen normalen Videos
const browse = parse({
  contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content: {
    sectionListRenderer: { contents: [
      { tvMastheadRenderer: {} },
      { adSlotRenderer: {} },
      { shelfRenderer: { content: { horizontalListRenderer: { items: [
        { tileRenderer: { contentId: 'v1' } },
        { adSlotRenderer: {} },
        { tileRenderer: { contentId: 'v2' } },
      ] } } } },
    ] } } } } } },
});
const sections = browse.contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content.sectionListRenderer.contents;
assert.strictEqual(sections.length, 1);
const items = sections[0].shelfRenderer.content.horizontalListRenderer.items;
assert.deepStrictEqual(items.map((i) => i.tileRenderer.contentId), ['v1', 'v2']);

// 3. Normale Daten bleiben unverändert
assert.deepStrictEqual(parse({ a: 1, b: [1, 2, { c: 'x' }] }), { a: 1, b: [1, 2, { c: 'x' }] });
assert.strictEqual(parse(42), 42);
assert.strictEqual(parse('text'), 'text');
assert.strictEqual(parse(null), null);

// 4. Sicherheitsnetz spult laufende Werbung ans Ende
const video = { duration: 15, currentTime: 2, muted: false };
let clicked = false;
sandbox.document.querySelector = (sel) => {
  if (sel === '.html5-video-player') return { classList: { contains: (c) => c === 'ad-showing' } };
  if (sel === 'video') return video;
  if (sel.includes('skip')) return { click: () => { clicked = true; } };
  return null;
};
timers.forEach((fn) => fn());
assert.strictEqual(video.currentTime, 15);
assert.strictEqual(clicked, true);

// 5. Auf fremden Seiten (z. B. Startbildschirm der App) passiert nichts
const other = { console: sandbox.console, JSON: { parse: JSON.parse }, setInterval: () => { throw new Error('darf nicht laufen'); },
  setTimeout: () => {}, document: sandbox.document, location: { hostname: '' }, isFinite };
other.window = other;
vm.createContext(other);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'userScript.js'), 'utf8'), other);
assert.strictEqual(other.JSON.parse, JSON.parse);
assert.strictEqual(other.__ytWerbefrei, undefined);

console.log('Werbefilter: alle Tests bestanden ✔');
