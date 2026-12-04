'use strict';
// ── ROUTENPLANER ──
// Wird nach app.js geladen. Benutzt: map, places, escHtml, closeDetail (app.js)
// und createPlaceSearch, parseCoordinates, geocodeSearch, searchOwnPlaces, formatCoords (search.js).
//
//   openRoutePlanner(opts)   opts.destinationPlaceId → eigener Ort als Ziel
//   closeRoutePlanner()      Panel zu, Route bleibt auf der Karte
//   clearRoute()             Linie + Marker + Ergebnis weg

const RP_MAX_STOPS = 11;           // Start + 9 Zwischenstopps + Ziel (mehr nimmt Google Maps nicht)
const RP_ICONS = {
  route:  '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
  x:      '<path d="M18 6 6 18M6 6l12 12"/>',
  up:     '<path d="m6 15 6-6 6 6"/>',
  down:   '<path d="m6 9 6 6 6-6"/>',
  plus:   '<path d="M12 5v14M5 12h14"/>',
  swap:   '<path d="M7 4v16M7 20l-3-3M7 20l3-3"/><path d="M17 20V4M17 4l-3 3M17 4l3 3"/>',
  gps:    '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="2.2"/>',
  nav:    '<path d="M3 11 21 3l-8 18-2-8z"/>',
  trash:  '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
  ext:    '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  alert:  '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  chev:   '<path d="m6 9 6 6 6-6"/>',
};
function rpIco(n, cls = '') { return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${RP_ICONS[n] || ''}</svg>`; }

const RP = {
  panel: null,
  listEl: null,
  stops: [],               // [{ li, input, ctrl, value }]  erster = Start, letzter = Ziel
  layer: null,             // L.layerGroup mit Linie + Markern
  busy: false,
  hasRoute: false,
  runId: 0,
  autoRecalc: false,       // true, sobald einmal berechnet wurde → Änderungen an Stationen rechnen neu
  recalcTimer: null,
  pendingRecalc: false,
};

/* ── Hilfen ── */
function rpIsMobile() { return window.matchMedia('(max-width: 768px)').matches; }

function rpFmtDuration(sec) {
  const min = Math.max(1, Math.round(sec / 60));
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} Std${m ? ' ' + m + ' Min' : ''}` : `${m} Min`;
}
function rpFmtDist(m) {
  const km = m / 1000;
  if (km < 1) return `${Math.round(m)} m`;
  return km.toLocaleString('de-DE', { maximumFractionDigits: km < 10 ? 1 : 0 }) + ' km';
}
function rpHaversine(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function rpLatLng(p) { return `${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}`; }

/* ── Panel aufbauen (einmalig, per JavaScript) ── */
function rpBuildPanel() {
  if (RP.panel) return;
  const host = document.querySelector('.map-area') || document.body;
  const el = document.createElement('section');
  el.className = 'rp-panel';
  el.id = 'routePlanner';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', 'rpTitle');
  el.hidden = true;
  el.innerHTML = `
    <div class="rp-head">
      <button class="rp-grip" type="button" aria-label="Routenplaner ein-/ausklappen" title="Ein-/ausklappen">${rpIco('chev')}</button>
      <div class="rp-title" id="rpTitle">${rpIco('route')}Route planen</div>
      <button class="rp-iconbtn rp-close" type="button" aria-label="Routenplaner schließen (Route bleibt)" title="Schließen – die Route bleibt auf der Karte">${rpIco('x')}</button>
    </div>
    <div class="rp-mini" aria-live="polite"></div>
    <div class="rp-body">
      <ol class="rp-stops" aria-label="Stationen"></ol>
      <div class="rp-tools">
        <button class="rp-link rp-add" type="button">${rpIco('plus')}Zwischenstopp</button>
        <button class="rp-link rp-reverse" type="button" title="Start und Ziel tauschen">${rpIco('swap')}Umdrehen</button>
      </div>
      <div class="rp-actions">
        <button class="btn btn-primary rp-calc" type="button">${rpIco('nav')}Route berechnen</button>
        <button class="btn btn-ghost rp-clear" type="button" title="Linie und Marker von der Karte entfernen">${rpIco('trash')}Route löschen</button>
      </div>
      <div class="rp-msg" role="status" aria-live="polite"></div>
      <div class="rp-result"></div>
    </div>`;
  host.appendChild(el);
  RP.panel = el;
  RP.listEl = el.querySelector('.rp-stops');

  el.querySelector('.rp-close').addEventListener('click', closeRoutePlanner);
  el.querySelector('.rp-grip').addEventListener('click', () => {
    rpSetCollapsed(!el.classList.contains('is-collapsed'));
    // Handy: Blatt ist jetzt höher/niedriger → Route neu einpassen, damit sie nicht darunter liegt
    if (rpIsMobile() && RP.hasRoute) rpFit();
  });
  el.querySelector('.rp-add').addEventListener('click', () => { const s = rpAddStop(RP.stops.length - 1); if (s) { s.input.focus(); rpStopsChanged(); } });
  el.querySelector('.rp-reverse').addEventListener('click', () => { RP.stops.reverse(); rpRefreshStops(); rpStopsChanged(); });
  el.querySelector('.rp-calc').addEventListener('click', () => calculateRoute());
  el.querySelector('.rp-clear').addEventListener('click', clearRoute);
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); closeRoutePlanner(); }
  });
  // Handy: Zoom-Knöpfe + Kartenhinweis über das Blatt schieben (Höhe als CSS-Variable)
  if (window.ResizeObserver) new ResizeObserver(rpSyncSheet).observe(el);
  // Klicks im Panel sollen nicht auf die Karte durchgehen
  if (window.L && L.DomEvent) { L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el); }

  rpAddStop(0); rpAddStop(1);
}

function rpSetCollapsed(on) {
  if (!RP.panel) return;
  RP.panel.classList.toggle('is-collapsed', on);
  RP.panel.querySelector('.rp-grip').setAttribute('aria-expanded', on ? 'false' : 'true');
  rpSyncSheet();
}

function rpSyncSheet() {
  const host = RP.panel && RP.panel.parentElement;
  if (!host) return;
  const open = !RP.panel.hidden;
  host.classList.toggle('rp-sheet-open', open);
  host.style.setProperty('--rp-sheet-h', open ? RP.panel.offsetHeight + 'px' : '0px');
}

/* ── Stationen ── */
function rpAddStop(index) {
  if (RP.stops.length >= RP_MAX_STOPS) { rpMsg(`Höchstens ${RP_MAX_STOPS - 2} Zwischenstopps.`, 'warn'); return null; }
  const li = document.createElement('li');
  li.className = 'rp-stop';
  li.innerHTML = `
    <span class="rp-badge" aria-hidden="true"></span>
    <div class="rp-field"><input class="rp-input" type="text" spellcheck="false" autocomplete="off" /></div>
    <div class="rp-stop-btns">
      <button class="rp-iconbtn rp-gps" type="button" title="Mein Standort als Start" aria-label="Mein Standort als Start">${rpIco('gps')}</button>
      <button class="rp-iconbtn rp-up" type="button" title="Nach oben" aria-label="Station nach oben">${rpIco('up')}</button>
      <button class="rp-iconbtn rp-down" type="button" title="Nach unten" aria-label="Station nach unten">${rpIco('down')}</button>
      <button class="rp-iconbtn rp-del" type="button" title="Entfernen" aria-label="Station entfernen">${rpIco('x')}</button>
    </div>`;
  const input = li.querySelector('.rp-input');
  const stop = { li, input, ctrl: null, value: null };
  stop.ctrl = createPlaceSearch(input, {
    anchorEl: li.querySelector('.rp-field'),
    onSelect(r) {
      stop.value = r;
      li.classList.remove('is-error');
      // Weiter zum nächsten leeren Feld
      const next = RP.stops.find(s => !s.input.value.trim());
      if (next && next !== stop) next.input.focus();
      rpStopsChanged();
    },
    onInput() { stop.value = null; li.classList.remove('is-error'); rpStopsChanged(); },
  });
  li.querySelector('.rp-gps').addEventListener('click', () => rpUseMyLocation(stop));
  li.querySelector('.rp-up').addEventListener('click', () => rpMove(stop, -1));
  li.querySelector('.rp-down').addEventListener('click', () => rpMove(stop, 1));
  li.querySelector('.rp-del').addEventListener('click', () => rpRemove(stop));
  RP.stops.splice(index, 0, stop);
  rpRefreshStops();
  return stop;
}

function rpMove(stop, dir) {
  const i = RP.stops.indexOf(stop), j = i + dir;
  if (i < 0 || j < 0 || j >= RP.stops.length) return;
  [RP.stops[i], RP.stops[j]] = [RP.stops[j], RP.stops[i]];
  rpRefreshStops();
  const btn = stop.li.querySelector(dir < 0 ? '.rp-up' : '.rp-down');
  (btn.disabled ? stop.input : btn).focus();
  rpStopsChanged();
}

function rpRemove(stop) {
  if (RP.stops.length <= 2) {                // Start/Ziel bleiben, nur leeren
    stop.ctrl.clear(); stop.value = null; stop.input.focus(); rpStopsChanged(); return;
  }
  const i = RP.stops.indexOf(stop);
  stop.ctrl.destroy();
  stop.li.remove();
  RP.stops.splice(i, 1);
  rpRefreshStops();
  rpStopsChanged();
}

/* ── Stationen geändert, nachdem schon eine Route berechnet wurde ──
   Alle Felder gesetzt → entprellt neu berechnen. Sonst altes Ergebnis + Linie entfernen,
   damit nichts Veraltetes stehen bleibt (neu gerechnet wird, sobald alles gesetzt ist). */
function rpStopsChanged() {
  if (!RP.autoRecalc) return;
  clearTimeout(RP.recalcTimer);
  RP.runId++;                                // laufende Berechnung mit alten Stationen verwerfen
  const complete = RP.stops.length >= 2 && RP.stops.every(s => s.value && s.input.value.trim());
  if (complete) {
    rpMsg('Stationen geändert – Route wird neu berechnet…', 'loading');
    RP.recalcTimer = setTimeout(() => calculateRoute({ auto: true }), 500);
  } else {
    rpClearResult();
    rpMsg('Stationen geändert. Sobald alle Felder ausgefüllt sind, wird die Route neu berechnet.', 'warn');
  }
}

function rpRefreshStops() {
  const n = RP.stops.length;
  RP.stops.forEach((s, i) => {
    const kind = i === 0 ? 'start' : i === n - 1 ? 'end' : 'via';
    s.li.dataset.kind = kind;
    s.li.querySelector('.rp-badge').textContent = i + 1;
    const ph = kind === 'start' ? 'Start: Ort, Adresse oder Koordinaten'
      : kind === 'end' ? 'Ziel: Ort, Adresse oder Koordinaten' : `Zwischenstopp ${i}`;
    s.input.placeholder = ph;
    s.input.setAttribute('aria-label', kind === 'start' ? 'Start' : kind === 'end' ? 'Ziel' : `Zwischenstopp ${i}`);
    s.li.querySelector('.rp-up').disabled = i === 0;
    s.li.querySelector('.rp-down').disabled = i === n - 1;
    s.li.querySelector('.rp-del').title = n <= 2 ? 'Feld leeren' : 'Station entfernen';
    RP.listEl.appendChild(s.li);             // Reihenfolge im DOM angleichen
  });
  const add = RP.panel && RP.panel.querySelector('.rp-add');
  if (add) add.disabled = n >= RP_MAX_STOPS;
}

function rpSetStop(stop, result) {
  stop.value = result;
  stop.ctrl.setValue(result.label, result);
  stop.li.classList.remove('is-error');
}

function rpUseMyLocation(stop) {
  if (!navigator.geolocation) { rpMsg('Dein Browser kann den Standort nicht bestimmen.', 'error'); return; }
  stop.li.classList.add('is-locating');
  rpMsg('Standort wird bestimmt…', 'loading');
  navigator.geolocation.getCurrentPosition(pos => {
    stop.li.classList.remove('is-locating');
    rpSetStop(stop, { type: 'gps', lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'Mein Standort', sub: formatCoords(pos.coords.latitude, pos.coords.longitude) });
    rpMsg('');
    rpStopsChanged();
  }, err => {
    stop.li.classList.remove('is-locating');
    const msg = err && err.code === 1 ? 'Standort-Zugriff wurde nicht erlaubt.' : 'Standort konnte nicht bestimmt werden.';
    rpMsg(msg, 'error');
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
}

/* ── Öffnen / Schließen ── */
function openRoutePlanner(opts = {}) {
  rpBuildPanel();
  if (opts && opts.destinationPlaceId != null) {
    const p = (typeof places !== 'undefined' ? places : []).find(x => x.id === opts.destinationPlaceId);
    if (p) {
      rpSetStop(RP.stops[RP.stops.length - 1], {
        type: 'own', placeId: p.id, lat: +p.lat, lng: +p.lng, label: String(p.name || 'Ort'), sub: String(p.category || ''),
      });
      rpStopsChanged();
    }
  }
  // Detail-Panel liegt über der Karte: schließen, wenn es das Routen-Panel verdecken würde
  // (Handy immer, sonst nur bei schmaler Karte)
  const detail = document.getElementById('detailPanel');
  if (detail && detail.classList.contains('open') && typeof closeDetail === 'function') {
    const area = RP.panel.parentElement.getBoundingClientRect();
    const dr = detail.getBoundingClientRect();
    if (rpIsMobile() || dr.left - area.left < 370 + 36) closeDetail();
  }
  if (rpIsMobile()) document.getElementById('sidebar')?.classList.remove('open');
  RP.panel.hidden = false;
  rpSetCollapsed(false);
  document.querySelector('.btn-route-planner')?.classList.add('is-open');
  const empty = RP.stops.find(s => !s.input.value.trim());
  setTimeout(() => (empty ? empty.input : RP.panel.querySelector('.rp-calc')).focus({ preventScroll: true }), 60);
}

function closeRoutePlanner() {
  if (!RP.panel) return;
  RP.stops.forEach(s => s.ctrl.close());
  RP.panel.hidden = true;
  rpSyncSheet();
  document.querySelector('.btn-route-planner')?.classList.remove('is-open');
}

function toggleRoutePlanner() { if (RP.panel && !RP.panel.hidden) closeRoutePlanner(); else openRoutePlanner(); }

/* ── Meldungen ── */
function rpMsg(text, kind = '') {
  if (!RP.panel) return;
  const el = RP.panel.querySelector('.rp-msg');
  el.className = 'rp-msg' + (kind ? ' is-' + kind : '');
  el.innerHTML = !text ? '' : kind === 'loading'
    ? `<span class="ps-spin" aria-hidden="true"></span>${escHtml(text)}`
    : (kind === 'error' || kind === 'warn' ? rpIco('alert') : '') + escHtml(text);
}

/* ── Stationen in Koordinaten umwandeln ── */
async function rpResolveStop(stop) {
  if (stop.value) return stop.value;
  const q = stop.input.value.trim();
  if (!q) return null;
  const c = parseCoordinates(q);
  if (c) return { type: 'coords', lat: c.lat, lng: c.lng, label: formatCoords(c.lat, c.lng) };
  const own = searchOwnPlaces(q, 1);
  if (own.length && own[0].label.toLowerCase() === q.toLowerCase()) return own[0];
  const geo = await geocodeSearch(q);
  if (geo.length) return geo[0];
  if (own.length) return own[0];
  return null;
}

/* ── Berechnen ── */
async function calculateRoute(opts = {}) {
  const auto = !!(opts && opts.auto);        // automatisch nach Änderung der Stationen
  clearTimeout(RP.recalcTimer);
  if (RP.busy) { RP.pendingRecalc = true; return; }
  RP.pendingRecalc = false;
  rpBuildPanel();
  RP.stops.forEach(s => s.ctrl.close());
  const filled = RP.stops.filter(s => s.input.value.trim() || s.value);
  const first = RP.stops[0], last = RP.stops[RP.stops.length - 1];
  RP.stops.forEach(s => s.li.classList.remove('is-error'));
  if (!first.input.value.trim() || !last.input.value.trim() || filled.length < 2) {
    [first, last].forEach(s => { if (!s.input.value.trim()) s.li.classList.add('is-error'); });
    rpMsg('Bitte Start und Ziel angeben.', 'error');
    return;
  }
  RP.busy = true;
  const runId = ++RP.runId;
  const calcBtn = RP.panel.querySelector('.rp-calc');
  calcBtn.disabled = true;
  try {
    rpMsg('Orte werden gesucht…', 'loading');
    const pts = [];
    for (const s of filled) {
      let r = null;
      try { r = await rpResolveStop(s); } catch (e) { console.warn(e); }
      if (!r) {
        s.li.classList.add('is-error');
        rpMsg(`„${s.input.value.trim()}“ wurde nicht gefunden. Bitte einen Vorschlag aus der Liste wählen.`, 'error');
        return;
      }
      if (!s.value) rpSetStop(s, r);
      pts.push(r);
    }
    rpMsg('Route wird berechnet…', 'loading');
    let route = null, failReason = '';
    try {
      route = await rpFetchOsrm(pts);
    } catch (e) {
      failReason = e && e.message ? e.message : String(e);
      console.warn('OSRM:', failReason);
    }
    if (runId !== RP.runId) return;
    rpDraw(pts, route);
    rpShowResult(pts, route);
    RP.autoRecalc = true;
    rpMsg(route ? '' : 'Straßenroute konnte nicht berechnet werden. Gestrichelt: Luftlinie zwischen den Stationen.', route ? '' : 'warn');
    if (rpIsMobile() && !auto) rpSetCollapsed(true);
    rpFit();
  } finally {
    RP.busy = false;
    calcBtn.disabled = false;
    // Während der Berechnung wurde nochmal etwas geändert → mit aktuellem Stand neu rechnen
    if (RP.pendingRecalc) { RP.pendingRecalc = false; RP.recalcTimer = setTimeout(() => calculateRoute({ auto: true }), 50); }
  }
}

async function rpFetchOsrm(pts) {
  const coords = pts.map(p => `${(+p.lng).toFixed(6)},${(+p.lat).toFixed(6)}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ac.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.code !== 'Ok' || !data.routes || !data.routes.length) {
      throw new Error(data.message || data.code || ('HTTP ' + res.status));
    }
    const r = data.routes[0];
    return {
      duration: r.duration, distance: r.distance,
      legs: (r.legs || []).map(l => ({ duration: l.duration, distance: l.distance })),
      line: (r.geometry && r.geometry.coordinates || []).map(([lng, lat]) => [lat, lng]),
    };
  } finally { clearTimeout(t); }
}

/* ── Zeichnen ── */
function rpDraw(pts, route) {
  rpClearLayers();
  RP.layer = L.layerGroup().addTo(map);
  if (route && route.line.length > 1) {
    L.polyline(route.line, { className: 'rp-line-casing', weight: 9, opacity: 1, interactive: false }).addTo(RP.layer);
    L.polyline(route.line, { className: 'rp-line', weight: 5, opacity: 1, interactive: false }).addTo(RP.layer);
  } else {
    // Ersatz: gerade, gestrichelte Verbindungen mit Luftlinien-Entfernung
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const line = L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { className: 'rp-line-air', weight: 4, opacity: 1, dashArray: '8 10' }).addTo(RP.layer);
      line.bindTooltip(`Luftlinie ${rpFmtDist(rpHaversine(a, b))}`, { sticky: true, className: 'lp-tooltip' });
    }
  }
  pts.forEach((p, i) => {
    const kind = i === 0 ? 'is-start' : i === pts.length - 1 ? 'is-end' : 'is-via';
    L.marker([p.lat, p.lng], {
      icon: L.divIcon({ className: 'rp-marker-wrap', html: `<div class="rp-marker ${kind}"><span>${i + 1}</span></div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
      zIndexOffset: 1000, keyboard: false,
    }).bindTooltip(`<b>${i + 1}.</b> ${escHtml(p.label)}`, { direction: 'top', offset: [0, -14], className: 'lp-tooltip' })
      .addTo(RP.layer);
  });
  RP.hasRoute = true;
  RP.lastPts = pts;
  document.querySelector('.btn-route-planner')?.classList.add('has-route');
}

function rpFit() {
  if (!RP.layer || !RP.lastPts) return;
  const bounds = L.latLngBounds(RP.lastPts.map(p => [p.lat, p.lng]));
  RP.layer.eachLayer(l => { if (l.getBounds) bounds.extend(l.getBounds()); });
  if (!bounds.isValid()) return;
  const mapRect = map.getContainer().getBoundingClientRect();
  let tl = [40, 40], br = [60, 40];
  if (RP.panel && !RP.panel.hidden) {
    const r = RP.panel.getBoundingClientRect();
    if (rpIsMobile()) br = [40, Math.max(40, mapRect.bottom - r.top + 20)];
    else if (r.right - mapRect.left < mapRect.width * 0.6) tl = [r.right - mapRect.left + 24, 40];
  }
  map.flyToBounds(bounds, { paddingTopLeft: tl, paddingBottomRight: br, maxZoom: 15, duration: 0.9 });
}

function rpClearLayers() {
  if (RP.layer) { map.removeLayer(RP.layer); RP.layer = null; }
}

// Linie, Marker und Ergebnis entfernen (Stationen + automatisches Neuberechnen bleiben)
function rpClearResult() {
  RP.runId++;
  rpClearLayers();
  RP.hasRoute = false;
  RP.lastPts = null;
  document.querySelector('.btn-route-planner')?.classList.remove('has-route');
  if (RP.panel) {
    RP.panel.querySelector('.rp-result').innerHTML = '';
    RP.panel.querySelector('.rp-mini').innerHTML = '';
    RP.panel.classList.remove('has-result');
    rpMsg('');
  }
}

function clearRoute() {
  clearTimeout(RP.recalcTimer);
  RP.autoRecalc = false;
  RP.pendingRecalc = false;
  rpClearResult();
}

/* ── Ergebnis anzeigen ── */
function rpGoogleUrl(pts) {
  const origin = pts[0], dest = pts[pts.length - 1];
  const via = pts.slice(1, -1).slice(0, 9);
  let url = `https://www.google.com/maps/dir/?api=1&origin=${rpLatLng(origin)}&destination=${rpLatLng(dest)}`;
  if (via.length) url += `&waypoints=${via.map(rpLatLng).map(encodeURIComponent).join('%7C')}`;
  return url + '&travelmode=driving';
}

function rpShowResult(pts, route) {
  const box = RP.panel.querySelector('.rp-result');
  const air = [];
  for (let i = 0; i < pts.length - 1; i++) air.push(rpHaversine(pts[i], pts[i + 1]));
  const airTotal = air.reduce((a, b) => a + b, 0);

  const head = route
    ? `<div class="rp-sum"><div class="rp-sum-time">${rpFmtDuration(route.duration)}</div><div class="rp-sum-dist">${rpFmtDist(route.distance)} · Auto</div></div>`
    : `<div class="rp-sum is-air"><div class="rp-sum-time">${rpFmtDist(airTotal)}</div><div class="rp-sum-dist">Luftlinie · keine Fahrzeit</div></div>`;

  const legs = pts.slice(0, -1).map((a, i) => {
    const b = pts[i + 1];
    const leg = route && route.legs[i];
    const val = leg ? `<b>${rpFmtDuration(leg.duration)}</b> · ${rpFmtDist(leg.distance)}` : `${rpFmtDist(air[i])} <small>Luftlinie</small>`;
    return `<li class="rp-leg">
        <span class="rp-leg-nums"><i>${i + 1}</i>→<i>${i + 2}</i></span>
        <span class="rp-leg-names" title="${escHtml(a.label)} → ${escHtml(b.label)}">${escHtml(a.label)} → ${escHtml(b.label)}</span>
        <span class="rp-leg-val">${val}</span>
      </li>`;
  }).join('');

  const tooMany = pts.length - 2 > 9 ? `<p class="rp-note">Google Maps übernimmt höchstens 9 Zwischenstopps.</p>` : '';
  box.innerHTML = `${head}
    ${pts.length > 2 || !route ? `<ol class="rp-legs">${legs}</ol>` : ''}
    <a class="btn btn-secondary btn-block rp-gmaps" href="${escHtml(rpGoogleUrl(pts))}" target="_blank" rel="noopener">In Google Maps öffnen ${rpIco('ext')}</a>
    ${tooMany}
    ${route ? '<p class="rp-note">Route: OSRM (OpenStreetMap). Fahrzeiten sind Schätzungen.</p>' : ''}`;
  RP.panel.classList.add('has-result');
  RP.panel.querySelector('.rp-mini').innerHTML = route
    ? `<b>${rpFmtDuration(route.duration)}</b> · ${rpFmtDist(route.distance)} · ${pts.length} Stationen`
    : `<b>${rpFmtDist(airTotal)}</b> Luftlinie · ${pts.length} Stationen`;
}

/* ── Benutzerwechsel: Route mit alten Orten entfernen ── */
window.addEventListener('lp:auth', () => {
  clearRoute();
  RP.stops.forEach(s => { if (s.value && s.value.type === 'own') { s.ctrl.clear(); s.value = null; } });
});
