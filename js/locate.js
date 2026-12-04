'use strict';
// ── MEIN STANDORT ──
// Knopf über den Zoom-Knöpfen. Klick: Browser fragt nach dem Standort, die Karte springt hin,
// blauer Punkt + Genauigkeitskreis folgen der Bewegung (watchPosition). Nochmal klicken = aus.
// Wird nach app.js geladen (braucht die globale Karte `map`). Funktioniert auch in der Vorschau ohne Login.
(function () {
  if (typeof L === 'undefined' || typeof map === 'undefined') return;

  const S = {
    on: false,        // Standortverfolgung aktiv (auch während des Wartens auf die erste Position)
    fix: false,       // schon eine Position erhalten
    follow: false,    // Karte folgt dem Punkt (bis man sie selbst verschiebt)
    watchId: null,
    dot: null,
    circle: null,
    btn: null,
    lastLatLng: null,
  };

  const ICON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.2"/>' +
    '<path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>';

  function tell(msg) {
    if (typeof showHint === 'function') {
      showHint(msg);
      // Fehlertexte sind länger als die Standard-Einblendezeit
      const h = document.getElementById('mapHint');
      if (h) { clearTimeout(h._t); h._t = setTimeout(() => { h.style.opacity = '0'; }, 5000); }
    } else alert(msg);
  }

  function setButton(state) { // 'off' | 'loading' | 'on'
    if (!S.btn) return;
    S.btn.classList.toggle('is-loading', state === 'loading');
    S.btn.classList.toggle('is-on', state === 'on');
    S.btn.setAttribute('aria-pressed', state === 'off' ? 'false' : 'true');
    S.btn.title = state === 'off' ? 'Mein Standort anzeigen' : 'Mein Standort ausschalten';
  }

  function clearLayers() {
    if (S.dot) { map.removeLayer(S.dot); S.dot = null; }
    if (S.circle) { map.removeLayer(S.circle); S.circle = null; }
  }

  function stop() {
    if (S.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(S.watchId);
    S.watchId = null;
    S.on = false; S.fix = false; S.follow = false; S.lastLatLng = null;
    clearLayers();
    setButton('off');
  }

  function onPosition(pos) {
    if (!S.on) return;
    const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
    const acc = Math.max(pos.coords.accuracy || 0, 1);
    S.lastLatLng = ll;

    if (!S.dot) {
      S.dot = L.marker(ll, {
        icon: L.divIcon({ className: 'lp-me-wrap', html: '<div class="lp-me-dot"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        interactive: false, keyboard: false, zIndexOffset: 5000,
      }).addTo(map);
    } else S.dot.setLatLng(ll);

    if (!S.circle) {
      S.circle = L.circle(ll, { radius: acc, className: 'lp-me-acc', interactive: false,
        color: '#3b82f6', weight: 1, opacity: 0.55, fillColor: '#3b82f6', fillOpacity: 0.14 }).addTo(map);
    } else { S.circle.setLatLng(ll); S.circle.setRadius(acc); }

    if (!S.fix) {
      // Erste Position: hinspringen (Genauigkeitskreis sichtbar, aber nicht weiter als Zoom 17)
      S.fix = true;
      S.follow = true;
      setButton('on');
      map.fitBounds(S.circle.getBounds(), { maxZoom: 17, padding: [40, 40], animate: true });
      if (acc > 1500) tell('Dein Standort ist nur ungefähr bekannt (ca. ' + Math.round(acc / 1000) + ' km genau).');
    } else if (S.follow) {
      map.panTo(ll, { animate: true });
    }
  }

  function onError(err) {
    // Wartezeit-Überschreitung nach einer erfolgreichen Position ist unkritisch (watchPosition läuft weiter)
    if (err.code === 3 && S.fix) return;
    let msg;
    if (err.code === 1) msg = 'Standort-Zugriff verweigert. Erlaube den Standort in den Browser-Einstellungen (Schloss-Symbol neben der Adresse) und versuche es nochmal.';
    else if (err.code === 2) msg = 'Dein Standort ist gerade nicht verfügbar. Prüfe, ob Ortungsdienste/GPS eingeschaltet sind.';
    else if (err.code === 3) msg = 'Die Standortbestimmung hat zu lange gedauert. Bitte versuche es nochmal.';
    else msg = 'Standort konnte nicht ermittelt werden.';
    stop();
    tell(msg);
  }

  function start() {
    if (!('geolocation' in navigator)) {
      tell('Dein Browser unterstützt keine Standortabfrage.');
      return;
    }
    if (window.isSecureContext === false) {
      tell('Der Standort funktioniert nur über eine sichere Verbindung (https).');
      return;
    }
    S.on = true; S.fix = false; S.follow = false;
    setButton('loading');
    try {
      S.watchId = navigator.geolocation.watchPosition(onPosition, onError,
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    } catch (e) {
      stop();
      tell('Standort konnte nicht ermittelt werden.');
    }
  }

  function toggle() { if (S.on) stop(); else start(); }

  // Eigenes Verschieben der Karte beendet das Mitfahren (Punkt wandert trotzdem weiter)
  map.on('dragstart', () => { S.follow = false; });

  // Lobby sichtbar → Ortung beenden (spart Akku, Karte ist ohnehin verdeckt)
  window.addEventListener('lp:view', (e) => { if (e.detail && e.detail.view === 'landing' && S.on) stop(); });

  const LocateControl = L.Control.extend({
    options: { position: 'bottomright' },
    onAdd() {
      const bar = L.DomUtil.create('div', 'leaflet-bar lp-locate');
      const a = L.DomUtil.create('a', 'lp-locate-btn', bar);
      a.href = '#';
      a.setAttribute('role', 'button');
      a.setAttribute('aria-label', 'Mein Standort');
      a.innerHTML = ICON;
      S.btn = a;
      setButton('off');
      L.DomEvent.disableClickPropagation(bar);
      L.DomEvent.on(a, 'click', (e) => { L.DomEvent.preventDefault(e); toggle(); });
      return bar;
    },
  });
  // Nach dem Zoom-Steuerelement hinzufügen → erscheint darüber
  new LocateControl().addTo(map);
})();
