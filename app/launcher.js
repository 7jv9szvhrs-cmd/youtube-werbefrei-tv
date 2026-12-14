/*
 * YouTube Werbefrei – Startbildschirm der App.
 *
 * Ablauf beim Öffnen der App:
 *  1. Hintergrunddienst starten bzw. erreichen (http://127.0.0.1:8091).
 *  2. Läuft die App noch nicht im Debug-Modus: Dienst bittet den Fernseher,
 *     die App im Debug-Modus neu zu starten (dauert 2–3 Sekunden, einmalig pro Start).
 *  3. Sobald der Werbefilter verbunden ist: YouTube TV öffnen.
 */
(function () {
  'use strict';

  var SERVICE = 'http://127.0.0.1:8091';
  var YOUTUBE_URL = 'https://www.youtube.com/tv';
  var KEYS = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop',
    'MediaFastForward', 'MediaRewind', 'MediaTrackNext', 'MediaTrackPrevious',
    'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Info', 'Caption'];

  var serviceStarts = 0;
  var connectPolls = 0;
  var finished = false;

  function $(id) { return document.getElementById(id); }
  function setStatus(text) { $('status').textContent = text; }
  // Normalerweise nur Ladekreis wie bei YouTube; Text erst nach 8 Sekunden.
  setTimeout(function () { if (!finished) $('status').style.visibility = 'visible'; }, 8000);

  function showError(html) {
    finished = true;
    $('spinner').style.display = 'none';
    $('status').style.display = 'none';
    var el = $('error');
    el.innerHTML = html + '<div class="hint">Zurück-Taste: App schließen · OK-Taste: erneut versuchen</div>';
    el.style.display = 'block';
  }

  function exitApp() {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) { window.close(); }
  }

  function request(method, path, cb) {
    var xhr = new XMLHttpRequest();
    xhr.open(method, SERVICE + path, true);
    xhr.timeout = 4000;
    xhr.onload = function () {
      var data = null;
      try { data = JSON.parse(xhr.responseText); } catch (e) { /* leer */ }
      cb(null, data, xhr.status);
    };
    xhr.onerror = function () { cb(new Error('Dienst nicht erreichbar')); };
    xhr.ontimeout = function () { cb(new Error('Zeitüberschreitung')); };
    xhr.send();
  }

  function launchService(cb) {
    try {
      var pkgId = tizen.application.getCurrentApplication().appInfo.packageId;
      tizen.application.launchAppControl(
        new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/service'),
        pkgId + '.Service',
        function () { cb(null); },
        function (e) { cb(e); }
      );
    } catch (e) { cb(e); }
  }

  function registerKeys() {
    if (!window.tizen || !tizen.tvinputdevice) return;
    for (var i = 0; i < KEYS.length; i++) {
      try { tizen.tvinputdevice.registerKey(KEYS[i]); } catch (e) { /* Taste fehlt am Modell */ }
    }
  }

  function openYouTube() {
    finished = true;
    setStatus('YouTube wird geöffnet …');
    registerKeys();
    request('POST', '/prepare', function () {
      location.href = YOUTUBE_URL;
    });
  }

  function devModeError() {
    showError(
      '<h2>Entwicklermodus noch nicht richtig eingestellt</h2>' +
      'Damit der Werbefilter laden kann, braucht der Fernseher diese Einstellung:<br>' +
      '1. In der <b>Apps</b>-Übersicht <code>1 2 3 4 5</code> drücken<br>' +
      '2. <b>Developer mode</b> auf <b>On</b><br>' +
      '3. <b>Host PC IP</b> auf <code>127.0.0.1</code> setzen<br>' +
      '4. Fernseher komplett neu starten'
    );
  }

  function check() {
    if (finished) return;
    request('GET', '/status', function (err, s) {
      if (err || !s) {
        if (serviceStarts >= 4) {
          return showError('<h2>Hintergrunddienst startet nicht</h2>' +
            'Bitte die App schließen und erneut öffnen. Hilft das nicht, den Fernseher neu starten.');
        }
        serviceStarts++;
        setStatus('Werbefilter wird vorbereitet …');
        return launchService(function () { setTimeout(check, 1500); });
      }

      if (s.connected) return openYouTube();

      if (s.phase === 'connecting' || s.phase === 'relaunching') {
        connectPolls++;
        if (connectPolls > 40) {
          return showError('<h2>Werbefilter konnte sich nicht verbinden</h2>' +
            (s.error || 'Zeitüberschreitung') + '<br>Bitte die App erneut öffnen.');
        }
        setStatus('Werbefilter wird verbunden …');
        return setTimeout(check, 500);
      }

      if (s.phase === 'error') {
        return showError('<h2>Fehler beim Start</h2>' + (s.error || 'Unbekannter Fehler') +
          '<br>Bitte die App erneut öffnen.');
      }

      if (!s.canDebug) return devModeError();

      // App einmalig im Debug-Modus neu starten lassen.
      setStatus('Werbefilter wird aktiviert …');
      request('POST', '/relaunch', function (e, r, code) {
        if (code === 409) return devModeError();
        exitApp();
      });
    });
  }

  document.addEventListener('keydown', function (ev) {
    if (!finished) return;
    if (ev.keyCode === 10009) exitApp();               // Zurück
    if (ev.keyCode === 13 && $('error').style.display === 'block') location.reload(); // OK
  });

  check();
})();
