/*
 * YouTube Werbefrei – eigener Werbefilter für YouTube TV (youtube.com/tv)
 * auf Samsung-Fernsehern mit Tizen.
 *
 * Funktionsweise:
 *  1. JSON.parse wird umhüllt: Jede Server-Antwort von YouTube wird vor der
 *     Weitergabe an den Player von Werbe-Einträgen befreit.
 *  2. Sicherheitsnetz: Läuft trotzdem eine Werbung, wird sie ans Ende
 *     gespult und "Überspringen" gedrückt.
 *
 * Wird von der App "YouTube Werbefrei" automatisch in YouTube TV geladen.
 */
(function () {
  'use strict';

  // Nur auf YouTube laufen und nur einmal pro Seite.
  var host = (window.location && window.location.hostname) || '';
  if (!/(^|\.)youtube\.com$/.test(host)) return;
  if (window.__ytWerbefrei) return;
  window.__ytWerbefrei = true;

  var LOG = '[YT-Werbefrei]';

  // Schlüssel, die komplett entfernt werden (Werbeplanung im Player).
  var AD_KEYS = {
    adPlacements: function () { return []; },
    adSlots: function () { return []; },
    playerAds: function () { return false; },
    adBreakHeartbeatParams: function () { return null; }
  };

  // Einträge in Listen (Startseite, Regale), die nur Werbung sind.
  var AD_RENDERERS = [
    'adSlotRenderer',
    'promotedVideoRenderer',
    'tvMastheadRenderer',
    'tvMastheadAdRenderer',
    'promotedSparklesWebRenderer',
    'statementBannerRenderer'
  ];

  var stats = { removedKeys: 0, removedItems: 0, skipped: 0 };

  function isAdItem(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    for (var i = 0; i < AD_RENDERERS.length; i++) {
      if (Object.prototype.hasOwnProperty.call(item, AD_RENDERERS[i])) return true;
    }
    return false;
  }

  /** Entfernt rekursiv alle Werbe-Daten. Verändert das Objekt direkt. */
  function stripAds(node, depth) {
    if (!node || typeof node !== 'object' || depth > 60) return node;

    if (Array.isArray(node)) {
      for (var i = node.length - 1; i >= 0; i--) {
        if (isAdItem(node[i])) {
          node.splice(i, 1);
          stats.removedItems++;
        } else {
          stripAds(node[i], depth + 1);
        }
      }
      return node;
    }

    for (var key in node) {
      if (!Object.prototype.hasOwnProperty.call(node, key)) continue;
      if (Object.prototype.hasOwnProperty.call(AD_KEYS, key)) {
        node[key] = AD_KEYS[key]();
        stats.removedKeys++;
        continue;
      }
      var val = node[key];
      if (val && typeof val === 'object') stripAds(val, depth + 1);
    }

    // Player soll glauben, es gibt keine Werbung für diese Wiedergabe.
    if (node.contentPlaybackContext && typeof node.contentPlaybackContext === 'object') {
      node.contentPlaybackContext.isInlinePlaybackNoAd = true;
    }
    return node;
  }

  // ---- 1. JSON.parse umhüllen -------------------------------------------
  var originalParse = JSON.parse;
  var patchedParse = function () {
    var result = originalParse.apply(this, arguments);
    try {
      stripAds(result, 0);
    } catch (e) {
      console.warn(LOG, 'Filterfehler', e);
    }
    return result;
  };
  JSON.parse = patchedParse;
  window.JSON.parse = patchedParse;

  // YouTube TV hält eigene Referenzen auf JSON in window._yttv – mitpatchen.
  function patchYttv() {
    var y = window._yttv;
    if (!y) return;
    for (var k in y) {
      try {
        if (y[k] && y[k].JSON && y[k].JSON.parse !== patchedParse) {
          y[k].JSON.parse = patchedParse;
        }
      } catch (e) { /* ignorieren */ }
    }
  }
  patchYttv();
  setInterval(patchYttv, 2000);

  // ---- 2. Sicherheitsnetz: laufende Werbung überspringen -----------------
  function skipRunningAd() {
    var player = document.querySelector('.html5-video-player');
    var adShowing = player && (player.classList.contains('ad-showing') ||
                               player.classList.contains('ad-interrupting'));
    if (!adShowing) return;

    var video = document.querySelector('video');
    if (video && isFinite(video.duration) && video.duration > 0) {
      video.muted = true;
      video.currentTime = video.duration;
    }
    var btn = document.querySelector(
      '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, ' +
      '[class*="skip-ad"], [class*="SkipAd"], ytlr-skip-button-renderer'
    );
    if (btn) btn.click();
    stats.skipped++;
    console.log(LOG, 'Laufende Werbung übersprungen');
  }

  // Nach einer übersprungenen Werbung Ton wieder einschalten.
  function restoreSound() {
    var player = document.querySelector('.html5-video-player');
    var video = document.querySelector('video');
    if (video && video.muted && player && !player.classList.contains('ad-showing')) {
      video.muted = false;
    }
  }

  setInterval(function () {
    try { skipRunningAd(); restoreSound(); } catch (e) { /* ignorieren */ }
  }, 500);

  // ---- App sauber beenden, wenn YouTube "Beenden" auslöst ----------------
  try {
    if (window.tizen && window.tizen.application) {
      window.close = function () {
        window.tizen.application.getCurrentApplication().exit();
      };
    }
  } catch (e) { /* ignorieren */ }

  window.__ytWerbefreiStats = stats;
  window.__ytWerbefreiStrip = stripAds; // für Tests
  console.log(LOG, 'geladen');
})();
