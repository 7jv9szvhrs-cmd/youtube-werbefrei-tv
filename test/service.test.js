// Testet den Hintergrunddienst mit nachgebautem Fernseher (sdb + Debugger simuliert).
const assert = require('assert');
const http = require('http');
const path = require('path');
const { EventEmitter } = require('events');

const fakeTizen = {
  application: { getAppInfo: () => ({ packageId: 'YtWerbFrei' }) },
  systeminfo: { getCapability: () => '6.5' },
};

function call(port, method, p) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ code: res.statusCode, data: JSON.parse(body || 'null'), cors: res.headers['access-control-allow-origin'] }));
    });
    req.on('error', reject);
    req.end();
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const { createService } = require('../app/service/src/index.js');

  // ---- nachgebautes sdb ----
  const shellCommands = [];
  const fakeAdb = {
    createConnection(opts) {
      assert.deepStrictEqual(opts, { host: '127.0.0.1', port: 26101 });
      const stream = new EventEmitter();
      stream.end = () => {};
      const conn = {
        _stream: stream,
        createStream(cmd) {
          shellCommands.push(cmd);
          const shell = new EventEmitter();
          setTimeout(() => {
            shell.emit('data', Buffer.from('... launch app in '));
            shell.emit('data', Buffer.from('debug mode ... port: 41234\n'));
          }, 10);
          return shell;
        },
      };
      setTimeout(() => stream.emit('connect'), 10);
      return conn;
    },
  };

  // ---- nachgebauter Debugger (Chrome DevTools Protocol) ----
  const cdpCalls = [];
  let cdpClient = null;
  let cdpAttempts = 0;
  function fakeCDP(opts, onConnect) {
    cdpAttempts++;
    const em = new EventEmitter();
    cdpCalls.push(opts);
    if (cdpAttempts === 1) {
      setTimeout(() => em.emit('error', new Error('ECONNREFUSED')), 5); // 1. Versuch scheitert
      return em;
    }
    const client = new EventEmitter();
    client.evaluated = [];
    client.newDocScripts = [];
    client.Runtime = {
      enable: () => Promise.resolve(),
      evaluate: (a) => { client.evaluated.push(a); return Promise.resolve(); },
    };
    client.Page = {
      enable: () => Promise.resolve(),
      addScriptToEvaluateOnNewDocument: (a) => { client.newDocScripts.push(a.source); return Promise.resolve(); },
    };
    client.close = () => {};
    cdpClient = client;
    setTimeout(() => onConnect(client), 5);
    return em;
  }

  let devInfo = { device: { developerMode: '1', developerIP: '192.168.0.10' } };
  const svc = createService({
    tizen: fakeTizen,
    adbhost: fakeAdb,
    CDP: fakeCDP,
    userScript: 'FILTER_SCRIPT',
    fetchDeviceInfo: (cb) => cb(null, devInfo),
    port: 18091,
  });
  await new Promise((r) => svc.start(r));

  // 1. Entwicklermodus mit falscher IP -> kein Debug möglich
  let r = await call(18091, 'GET', '/status');
  assert.strictEqual(r.cors, '*');
  assert.strictEqual(r.data.canDebug, false);
  assert.strictEqual(r.data.connected, false);
  r = await call(18091, 'POST', '/relaunch');
  assert.strictEqual(r.code, 409);

  // 2. Richtig eingestellt (127.0.0.1) -> Neustart im Debug-Modus
  devInfo = { device: { developerMode: '1', developerIP: '127.0.0.1' } };
  r = await call(18091, 'GET', '/status');
  assert.strictEqual(r.data.canDebug, true);
  r = await call(18091, 'POST', '/relaunch');
  assert.strictEqual(r.code, 200);
  await wait(3500); // 1 s Wartezeit + sdb + Debugger-Wiederholung

  assert.deepStrictEqual(shellCommands, ['shell:0 debug YtWerbFrei.App']);
  assert.ok(cdpCalls.length >= 2, 'Debugger-Verbindung wird wiederholt');
  assert.strictEqual(cdpCalls[0].port, 41234);
  r = await call(18091, 'GET', '/status');
  assert.strictEqual(r.data.connected, true);
  assert.deepStrictEqual(cdpClient.newDocScripts, ['FILTER_SCRIPT']);

  // 3. Neue Seite (YouTube) -> Werbefilter wird eingespielt
  cdpClient.emit('Runtime.executionContextCreated', { context: { id: 7 } });
  assert.deepStrictEqual(cdpClient.evaluated, [{ expression: 'FILTER_SCRIPT', contextId: 7 }]);
  r = await call(18091, 'POST', '/prepare');
  assert.strictEqual(r.data.ok, true);

  // 4. App beendet -> Dienst setzt sich zurück, nächster Start aktiviert erneut
  cdpClient.emit('disconnect');
  r = await call(18091, 'GET', '/status');
  assert.strictEqual(r.data.connected, false);
  assert.strictEqual(r.data.phase, 'idle');

  // 5. Port aus verschiedenen sdb-Ausgaben lesen
  const { parseDebugPort } = svc._internal;
  assert.strictEqual(parseDebugPort('... successfully launched pid = 123 with debug 1 port: 37011'), 37011);
  assert.strictEqual(parseDebugPort('debug:45678'), 45678);
  assert.strictEqual(parseDebugPort('noch nichts'), null);

  svc.stop();

  // 6. Das gebaute Paket lässt sich laden und startet seinen Server
  global.tizen = fakeTizen;
  const dist = require(path.join(__dirname, '..', 'app', 'service', 'dist', 'index.js'));
  assert.strictEqual(typeof dist.onStart, 'function');
  dist.onStart();
  await wait(200);
  r = await call(8091, 'GET', '/status');
  assert.strictEqual(r.data.appId, 'YtWerbFrei.App');
  assert.strictEqual(r.data.connected, false);
  dist.onExit();

  console.log('Hintergrunddienst: alle Tests bestanden ✔');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
