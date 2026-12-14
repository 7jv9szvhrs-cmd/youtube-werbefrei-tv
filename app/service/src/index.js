'use strict';
/*
 * YouTube Werbefrei – Hintergrunddienst (läuft auf dem Fernseher).
 *
 * Aufgabe:
 *  1. Die App über die eingebaute Entwickler-Schnittstelle des Fernsehers (sdb,
 *     Port 26101) im Debug-Modus neu starten.
 *  2. Sich mit dem Web-Inspector der App verbinden (Chrome DevTools Protocol).
 *  3. Den Werbefilter (userScript) in jede YouTube-Seite der App laden.
 *
 * Die App-Oberfläche (index.html) fragt den Dienst über http://127.0.0.1:8091 ab.
 */

var http = require('http');
var os = require('os');

var PORT = 8091;
var MAX_CDP_ATTEMPTS = 25;

function createService(deps) {
  var tizen = deps.tizen;
  var adbhost = deps.adbhost;
  var CDP = deps.CDP;
  var userScript = deps.userScript;
  var log = deps.log || function () {};
  var setTimeoutFn = deps.setTimeout || setTimeout;

  var packageId = tizen.application.getAppInfo().packageId;
  var appId = packageId + '.App';
  var isTizen3 = false;
  try {
    isTizen3 = String(tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version')).indexOf('3.0') === 0;
  } catch (e) { /* ältere APIs */ }

  var state = {
    phase: 'idle',      // idle | relaunching | connecting | connected | error
    error: null,
    canDebug: null,
    port: null
  };
  var client = null;

  // ---------------------------------------------------------------- Hilfen
  function getDeviceIps() {
    var ips = [];
    try {
      var ifaces = os.networkInterfaces();
      Object.keys(ifaces).forEach(function (name) {
        ifaces[name].forEach(function (a) {
          if ((a.family === 'IPv4' || a.family === 4) && !a.internal) ips.push(a.address);
        });
      });
    } catch (e) { /* ignorieren */ }
    ips.push('127.0.0.1');
    return ips;
  }

  function checkDeveloperMode(cb) {
    if (deps.fetchDeviceInfo) return deps.fetchDeviceInfo(done);
    var req = http.get({ host: '127.0.0.1', port: 8001, path: '/api/v2/' }, function (res) {
      var body = '';
      res.on('data', function (c) { body += c; });
      res.on('end', function () {
        try { done(null, JSON.parse(body)); } catch (e) { done(e); }
      });
    });
    req.on('error', done);
    req.setTimeout(3000, function () { req.abort(); });

    function done(err, json) {
      if (err || !json || !json.device) {
        state.canDebug = false;
        return cb(false);
      }
      var ip = json.device.developerIP;
      state.canDebug = json.device.developerMode === '1' && (ip === '127.0.0.1' || ip === '1.0.0.127');
      cb(state.canDebug);
    }
  }

  // ------------------------------------------------------- Werbefilter laden
  function injectInto(cdp) {
    // Variante A: vor jedem neuen Dokument (neuere Tizen-Versionen)
    try {
      var p = cdp.Page.addScriptToEvaluateOnNewDocument({ source: userScript });
      if (p && p.catch) {
        p.catch(function () {
          // Variante B: ältere Chromium-Versionen (Tizen 3/4)
          try {
            var q = cdp.Page.addScriptToEvaluateOnLoad({ scriptSource: userScript });
            if (q && q.catch) q.catch(function () {});
          } catch (e) { /* nicht unterstützt */ }
        });
      }
    } catch (e) { /* nicht unterstützt */ }
  }

  function onContextCreated(cdp, msg) {
    // Variante C (wie TizenBrew): in jeden neuen JavaScript-Kontext auswerten.
    // Der Filter prüft selbst, ob er auf youtube.com läuft, und lädt sich nur einmal.
    var ctx = msg && msg.context;
    if (!ctx) return;
    var r = cdp.Runtime.evaluate({ expression: userScript, contextId: ctx.id });
    if (r && r.catch) r.catch(function () {});
  }

  // ---------------------------------------------------- Debugger verbinden
  function connectDebugger(port, attempt) {
    var hosts = getDeviceIps();
    var host = hosts[(attempt - 1) % hosts.length];
    state.phase = 'connecting';
    log('Verbinde Debugger ' + host + ':' + port + ' (Versuch ' + attempt + ')');

    var retried = false;
    function retry(err) {
      if (retried) return;
      retried = true;
      if (attempt >= MAX_CDP_ATTEMPTS) {
        state.phase = 'error';
        state.error = 'Keine Verbindung zum Debugger: ' + (err && err.message ? err.message : err);
        return;
      }
      setTimeoutFn(function () { connectDebugger(port, attempt + 1); }, 750);
    }

    try {
      var emitter = CDP({ host: host, port: port, local: true }, function (cdp) {
        client = cdp;
        cdp.on('Runtime.executionContextCreated', function (msg) { onContextCreated(cdp, msg); });
        cdp.on('disconnect', function () {
          log('Debugger getrennt (App beendet)');
          if (client === cdp) client = null;
          state.phase = 'idle';
          state.port = null;
        });
        var r1 = cdp.Runtime.enable();
        if (r1 && r1.catch) r1.catch(function () {});
        var r2 = cdp.Page.enable();
        if (r2 && r2.catch) r2.catch(function () {});
        injectInto(cdp);
        state.phase = 'connected';
        state.error = null;
        log('Debugger verbunden, Werbefilter aktiv');
      });
      if (emitter && emitter.on) emitter.on('error', retry);
    } catch (e) {
      retry(e);
    }
  }

  // ------------------------------------------- App im Debug-Modus starten
  function parseDebugPort(text) {
    if (text.indexOf('debug') === -1) return null;
    var m = /port\s*[:=]\s*(\d{2,5})/i.exec(text) || /:\s*(\d{2,5})/.exec(text);
    return m ? Number(m[1]) : null;
  }

  function relaunchInDebug() {
    state.phase = 'relaunching';
    state.error = null;
    var adb;
    try {
      adb = adbhost.createConnection({ host: '127.0.0.1', port: 26101 });
    } catch (e) {
      state.phase = 'error';
      state.error = 'sdb nicht erreichbar: ' + e.message;
      return;
    }
    adb._stream.on('error', function (e) {
      if (state.phase === 'relaunching') {
        state.phase = 'error';
        state.error = 'sdb-Verbindung fehlgeschlagen: ' + e.message;
      }
    });
    adb._stream.on('connect', function () {
      log('sdb verbunden, starte ' + appId + ' im Debug-Modus');
      var shell = adb.createStream('shell:0 debug ' + appId + (isTizen3 ? ' 0' : ''));
      var buffer = '';
      var found = false;
      shell.on('data', function (data) {
        if (found) return;
        buffer += data.toString();
        var port = parseDebugPort(buffer);
        if (port) {
          found = true;
          state.port = port;
          connectDebugger(port, 1);
          setTimeoutFn(function () { try { adb._stream.end(); } catch (e) { /* egal */ } }, 1000);
        }
      });
    });
  }

  // -------------------------------------------------------- HTTP-Schnittstelle
  function status() {
    return {
      phase: state.phase,
      connected: state.phase === 'connected' && !!client,
      canDebug: state.canDebug,
      error: state.error,
      appId: appId
    };
  }

  function handle(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

    var path = req.url.split('?')[0];
    if (path === '/status') {
      if (state.canDebug === null || !state.canDebug) {
        return checkDeveloperMode(function () { res.end(JSON.stringify(status())); });
      }
      return res.end(JSON.stringify(status()));
    }
    if (path === '/relaunch' && req.method === 'POST') {
      return checkDeveloperMode(function (ok) {
        if (!ok) {
          res.statusCode = 409;
          return res.end(JSON.stringify(status()));
        }
        res.end(JSON.stringify({ ok: true }));
        // Kurz warten, damit die App sich vorher selbst beenden kann.
        setTimeoutFn(relaunchInDebug, 1000);
      });
    }
    if (path === '/prepare' && req.method === 'POST') {
      if (client) injectInto(client);
      return res.end(JSON.stringify({ ok: !!client }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'unbekannt' }));
  }

  var server = null;
  function start(cb) {
    server = http.createServer(handle);
    server.on('error', function (e) { log('Server-Fehler: ' + e.message); });
    server.listen(deps.port || PORT, '127.0.0.1', cb);
    return server;
  }
  function stop() {
    if (server) server.close();
    if (client) try { client.close(); } catch (e) { /* egal */ }
  }

  return {
    start: start,
    stop: stop,
    status: status,
    _internal: { parseDebugPort: parseDebugPort, relaunchInDebug: relaunchInDebug, state: state }
  };
}

module.exports.createService = createService;

// ------------------------------------------------- Einstiegspunkte für Tizen
var instance = null;

module.exports.onStart = function () {
  console.log('YouTube Werbefrei Dienst gestartet');
  instance = createService({
    tizen: global.tizen,
    adbhost: require('adbhost'),
    CDP: require('chrome-remote-interface'),
    userScript: require('./userScript.generated.js'),
    log: function (m) { console.log('[YT-Werbefrei] ' + m); }
  });
  instance.start();
};

module.exports.onRequest = function () { /* nichts zu tun */ };

module.exports.onExit = function () {
  if (instance) instance.stop();
};
