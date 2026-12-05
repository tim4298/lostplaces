'use strict';
// ── ROUTENPLANER ──
// Wird nach app.js geladen. Benutzt: map, places, escHtml, closeDetail (app.js)
// und createPlaceSearch, parseCoordinates, geocodeSearch, searchOwnPlaces, formatCoords (search.js).
//
//   openRoutePlanner(opts)   opts.destinationPlaceId → eigener Ort als Ziel, opts.tab 'plan'|'saved'
//   closeRoutePlanner()      Panel zu, Route bleibt auf der Karte
//   clearRoute()             Linie + Marker + Ergebnis weg
//
// Gespeicherte Routen ("Meine Routen", Supabase-Tabelle public.routes, nur eigene Zeilen per RLS):
//   window.LPRoutes = { list(), get(id), open(id), openPlanner(opts), save(route), refresh() }
//   Event window 'lp:routes-changed' (detail.routes = list()) nach Laden/Speichern/Ändern/Löschen/Abmelden.
//   Route-Objekt: { id, name, status:'planned'|'done', date:'YYYY-MM-DD'|null,
//                   stops:[{placeId?, name, lat, lng}], distanceKm, durationMin, createdAt, updatedAt }
//   Die Linie wird nicht gespeichert, sondern beim Öffnen neu über OSRM berechnet.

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
  save:   '<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M8 3v5h7V3"/><path d="M8 21v-7h8v7"/>',
  check:  '<path d="M20 6 9 17l-5-5"/>',
  edit:   '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  share:  '<path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M12 3v12M7 8l5-5 5 5"/>',
  cal:    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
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
  dirty: false,            // Stationen geändert, Ergebnis noch nicht neu berechnet → nicht speichern
  lastRoute: null,         // OSRM-Ergebnis der letzten Berechnung (oder null = Luftlinie)
  tab: 'plan',             // 'plan' | 'saved'
  loadedId: null,          // geöffnete gespeicherte Route (Planer zeigt deren Stopps)
  saveForm: false,         // Speicher-Formular im Planer offen
  editId: null,            // Route, die in "Meine Routen" gerade bearbeitet wird
  saving: false,
  // gespeicherte Routen
  routes: [],
  routesState: 'idle',     // 'idle' | 'loading' | 'ready' | 'error'
  routesUid: null,
  listMsg: null,           // { text, kind }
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
    <div class="rp-tabs" role="tablist" aria-label="Routenplaner">
      <button class="rp-tab is-active" type="button" role="tab" data-tab="plan" id="rpTabPlan" aria-controls="rpViewPlan" aria-selected="true">${rpIco('nav')}Planen</button>
      <button class="rp-tab" type="button" role="tab" data-tab="saved" id="rpTabSaved" aria-controls="rpViewSaved" aria-selected="false" tabindex="-1">${rpIco('save')}Meine Routen<span class="rp-tab-count" hidden></span></button>
    </div>
    <div class="rp-mini" aria-live="polite"></div>
    <div class="rp-body rp-view-plan" id="rpViewPlan" role="tabpanel" aria-labelledby="rpTabPlan">
      <div class="rp-loaded" hidden></div>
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
      <div class="rp-save"></div>
    </div>
    <div class="rp-body rp-view-saved" id="rpViewSaved" role="tabpanel" aria-labelledby="rpTabSaved" hidden></div>`;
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
  el.querySelectorAll('.rp-tab').forEach(t => t.addEventListener('click', () => rpSetTab(t.dataset.tab, { focus: false })));
  el.querySelector('.rp-tabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    rpSetTab(RP.tab === 'plan' ? 'saved' : 'plan', { focusTab: true });
  });
  // Speichern-Bereich + "Meine Routen": Klicks/Absenden über data-act
  el.addEventListener('click', rpOnAction);
  el.addEventListener('submit', rpOnSubmit);
  el.addEventListener('change', rpOnFormChange);
  el.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    // Offenes Formular zuerst schließen, erst dann das Panel
    if (e.target.closest && e.target.closest('.rp-form')) {
      if (RP.editId) { const was = RP.editId; RP.editId = null; rpRenderSaved(); rpFocusItem(was, '[data-act="edit"]'); }
      else { RP.saveForm = false; rpRenderSave(); el.querySelector('.rp-save-open')?.focus(); }
      return;
    }
    closeRoutePlanner();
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
  if (RP.hasRoute) { RP.dirty = true; rpRenderSave(); }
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
  const wantTab = opts && (opts.tab === 'saved' || opts.tab === 'plan') ? opts.tab
    : (opts && opts.destinationPlaceId != null ? 'plan' : RP.tab);
  rpSetTab(wantTab, { focus: false });
  if (opts && opts.noFocus) return;
  const empty = RP.stops.find(s => !s.input.value.trim());
  setTimeout(() => {
    if (RP.tab === 'saved') { RP.panel.querySelector('#rpTabSaved')?.focus({ preventScroll: true }); return; }
    (empty ? empty.input : RP.panel.querySelector('.rp-calc')).focus({ preventScroll: true });
  }, 60);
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
    RP.lastRoute = route;
    RP.dirty = false;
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
  RP.lastRoute = null;
  RP.dirty = false;
  RP.saveForm = false;
  document.querySelector('.btn-route-planner')?.classList.remove('has-route');
  if (RP.panel) {
    RP.panel.querySelector('.rp-result').innerHTML = '';
    RP.panel.querySelector('.rp-mini').innerHTML = '';
    RP.panel.classList.remove('has-result');
    rpMsg('');
    rpRenderSave();
  }
}

function clearRoute() {
  clearTimeout(RP.recalcTimer);
  RP.autoRecalc = false;
  RP.pendingRecalc = false;
  rpClearResult();
  rpSetLoaded(null);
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
  rpRenderSave();
  RP.panel.querySelector('.rp-mini').innerHTML = route
    ? `<b>${rpFmtDuration(route.duration)}</b> · ${rpFmtDist(route.distance)} · ${pts.length} Stationen`
    : `<b>${rpFmtDist(airTotal)}</b> Luftlinie · ${pts.length} Stationen`;
}

/* ═════════ GESPEICHERTE ROUTEN ("Meine Routen") ═════════ */

/* ── Hilfen ── */
function rpCanSave() {
  const preview = typeof previewMode !== 'undefined' && previewMode;
  return !preview && !!window._currentUser && !!window._sb;
}
function rpAskLogin() {
  if (typeof requireLogin === 'function') requireLogin('Melde dich an, um Routen zu speichern.');
}
function rpToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function rpCleanDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d ? v : null;
}
function rpFmtDate(v) { const [y, m, d] = String(v).split('-'); return `${d}.${m}.${y}`; }
function rpNum(v, digits) {
  const n = Number(v);
  if (v == null || v === '' || !isFinite(n) || n < 0) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
function rpClone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function rpOwnPlaces() {
  if (typeof window.getPlaces === 'function') { try { return window.getPlaces() || []; } catch (e) { /* weiter */ } }
  return typeof places !== 'undefined' && Array.isArray(places) ? places : [];
}
// Eigener Ort zu einem gespeicherten Stopp (gleiche ID und höchstens 300 m entfernt), sonst null
function rpOwnPlaceFor(stop) {
  if (!stop || stop.placeId == null || stop.placeId === '') return null;
  const p = rpOwnPlaces().find(x => String(x.id) === String(stop.placeId));
  if (!p || !isFinite(+p.lat) || !isFinite(+p.lng)) return null;
  return rpHaversine({ lat: +p.lat, lng: +p.lng }, stop) <= 300 ? p : null;
}
function rpCleanStops(list, { checkOwn = false } = {}) {
  if (!Array.isArray(list)) return [];
  return list.filter(s => s && isFinite(+s.lat) && isFinite(+s.lng)
      && Math.abs(+s.lat) <= 90 && Math.abs(+s.lng) <= 180)
    .slice(0, RP_MAX_STOPS)
    .map(s => {
      const out = {
        name: String(s.name == null ? '' : s.name).trim().slice(0, 200),
        lat: Math.round(+s.lat * 1e6) / 1e6,
        lng: Math.round(+s.lng * 1e6) / 1e6,
      };
      if (!out.name) out.name = formatCoords(out.lat, out.lng);
      const keep = s.placeId != null && s.placeId !== '' && (typeof s.placeId === 'string' || typeof s.placeId === 'number');
      if (keep && (!checkOwn || rpOwnPlaceFor({ placeId: s.placeId, lat: out.lat, lng: out.lng }))) out.placeId = s.placeId;
      return out;
    });
}
// Supabase-Zeile → Route-Objekt (Format siehe Kopf der Datei)
function rpRowToRoute(row) {
  const d = row && row.data && typeof row.data === 'object' ? row.data : {};
  return {
    id: row.id,
    name: String(d.name || 'Route'),
    status: d.status === 'done' ? 'done' : 'planned',
    date: rpCleanDate(d.date),
    stops: rpCleanStops(d.stops),
    distanceKm: rpNum(d.distanceKm, 1),
    durationMin: rpNum(d.durationMin, 0),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}
// Route-Objekt → gespeicherte Daten (ohne id/createdAt – die kommen aus der Tabelle)
function rpRouteData(r) {
  return {
    name: String(r.name || '').trim().slice(0, 120) || 'Route',
    status: r.status === 'done' ? 'done' : 'planned',
    date: rpCleanDate(r.date),
    stops: rpCleanStops(r.stops),
    distanceKm: rpNum(r.distanceKm, 1),
    durationMin: rpNum(r.durationMin, 0),
  };
}
function rpFind(id) { return RP.routes.find(r => r.id === id) || null; }
function rpErrText(e) {
  const m = e && e.message ? e.message : String(e || '');
  if (/failed to fetch|network/i.test(m)) return 'Keine Verbindung zum Server. Bitte später erneut versuchen.';
  if (/routes_data_size/.test(m)) return 'Die Route ist zu groß zum Speichern.';
  return m || 'Unbekannter Fehler';
}
const RP_SELECT = 'id,data,created_at,updated_at';

function rpEmit() {
  rpUpdateCount();
  window.dispatchEvent(new CustomEvent('lp:routes-changed', { detail: { routes: LPRoutes.list() } }));
}
function rpUpdateCount() {
  const el = RP.panel && RP.panel.querySelector('.rp-tab-count');
  if (!el) return;
  const n = rpCanSave() ? RP.routes.length : 0;
  el.textContent = n;
  el.hidden = !n;
}
function rpUpsertLocal(route) {
  const i = RP.routes.findIndex(r => r.id === route.id);
  if (i >= 0) RP.routes[i] = route; else RP.routes.unshift(route);
}

/* ── Supabase ── */
async function rpLoadRoutes() {
  if (!rpCanSave()) {
    RP.routes = []; RP.routesState = 'idle'; RP.routesUid = null;
    rpRenderSaved(); rpRenderLoaded();
    return;
  }
  const uid = window._currentUser.uid;
  RP.routesUid = uid;
  RP.routesState = 'loading';
  rpRenderSaved();
  try {
    const { data, error } = await window._sb.from('routes').select(RP_SELECT).order('created_at', { ascending: false });
    if (error) throw error;
    if (!window._currentUser || window._currentUser.uid !== uid) return;   // inzwischen abgemeldet/gewechselt
    RP.routes = (data || []).map(rpRowToRoute);
    RP.routesState = 'ready';
  } catch (e) {
    if (!window._currentUser || window._currentUser.uid !== uid) return;
    console.error('Routen laden fehlgeschlagen:', e);
    RP.routesState = 'error';
    RP.listMsg = { text: 'Routen konnten nicht geladen werden: ' + rpErrText(e), kind: 'error' };
  }
  rpRenderSaved();
  rpRenderLoaded();
  rpEmit();
}
async function rpInsertRoute(data) {
  const { data: row, error } = await window._sb.from('routes').insert({ data }).select(RP_SELECT).single();
  if (error) throw error;
  const route = rpRowToRoute(row);
  rpUpsertLocal(route);
  return route;
}
async function rpUpdateRoute(id, data) {
  const { data: row, error } = await window._sb.from('routes').update({ data }).eq('id', id).select(RP_SELECT).single();
  if (error) throw error;
  const route = rpRowToRoute(row);
  rpUpsertLocal(route);
  return route;
}
async function rpDeleteRoute(id) {
  const { error } = await window._sb.from('routes').delete().eq('id', id);
  if (error) throw error;
  RP.routes = RP.routes.filter(r => r.id !== id);
}

/* ── Reiter Planen / Meine Routen ── */
function rpSetTab(tab, opts = {}) {
  if (!RP.panel) return;
  RP.tab = tab === 'saved' ? 'saved' : 'plan';
  RP.panel.querySelectorAll('.rp-tab').forEach(t => {
    const on = t.dataset.tab === RP.tab;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
    if (on && opts.focusTab) t.focus();
  });
  RP.panel.querySelector('.rp-view-plan').hidden = RP.tab !== 'plan';
  RP.panel.querySelector('.rp-view-saved').hidden = RP.tab !== 'saved';
  RP.panel.classList.toggle('is-tab-saved', RP.tab === 'saved');
  if (RP.tab === 'saved') {
    if (rpCanSave() && (RP.routesState === 'idle' || RP.routesUid !== window._currentUser.uid)) rpLoadRoutes();
    else rpRenderSaved();
  }
  rpSyncSheet();
}

/* ── Hinweis "Gespeicherte Route geöffnet" im Planer ── */
function rpSetLoaded(id) {
  RP.loadedId = id || null;
  rpRenderLoaded();
  if (RP.tab === 'saved') rpRenderSaved();
}
function rpRenderLoaded() {
  if (!RP.panel) return;
  const box = RP.panel.querySelector('.rp-loaded');
  const r = RP.loadedId ? rpFind(RP.loadedId) : null;
  if (!r) { box.hidden = true; box.innerHTML = ''; return; }
  const st = r.status === 'done' ? 'Gemacht' : 'Geplant';
  box.hidden = false;
  box.innerHTML = `${rpIco('save')}<span>Gespeicherte Route: <b>${escHtml(r.name)}</b> · ${st}${r.date ? ' ' + rpFmtDate(r.date) : ''}</span>`;
}

/* ── Formular (Speichern im Planer + Bearbeiten in der Liste) ── */
function rpFormHtml(kind, v) {
  const p = 'rpf-' + kind;
  const done = v.status === 'done';
  const btns = kind === 'save'
    ? (RP.loadedId && rpFind(RP.loadedId)
        ? `<button class="btn btn-primary" type="submit" value="update">${rpIco('save')}Gespeicherte Route aktualisieren</button>
           <button class="btn btn-secondary" type="submit" value="new">Als neue Route speichern</button>`
        : `<button class="btn btn-primary" type="submit" value="new">${rpIco('save')}Speichern</button>`)
      + `<button class="btn btn-ghost" type="button" data-act="save-cancel">Abbrechen</button>`
    : `<button class="btn btn-primary" type="submit" value="edit">${rpIco('check')}Übernehmen</button>
       <button class="btn btn-ghost" type="button" data-act="edit-cancel">Abbrechen</button>`;
  return `<form class="rp-form" data-form="${kind}" novalidate>
      ${kind === 'save' ? '<div class="rp-form-title">Route speichern</div>' : ''}
      <label class="rp-f-label" for="${p}-name">Name</label>
      <input class="rp-f-input" id="${p}-name" name="name" type="text" maxlength="120" autocomplete="off" value="${escHtml(v.name || '')}" />
      <fieldset class="rp-seg">
        <legend class="rp-f-label">Status</legend>
        <label><input type="radio" name="status" value="planned" ${done ? '' : 'checked'} /><span>${rpIco('cal')}Geplant</span></label>
        <label><input type="radio" name="status" value="done" ${done ? 'checked' : ''} /><span>${rpIco('check')}Gemacht</span></label>
      </fieldset>
      <label class="rp-f-label" for="${p}-date"><span class="rp-date-lbl">${done ? 'Gemacht am' : 'Geplant für'}</span> <small>(optional)</small></label>
      <input class="rp-f-input rp-f-date" id="${p}-date" name="date" type="date" value="${escHtml(v.date || '')}" />
      <div class="rp-f-err" role="alert"></div>
      <div class="rp-f-btns">${btns}</div>
    </form>`;
}
function rpReadForm(form) {
  const name = form.elements.name.value.trim();
  const status = (form.querySelector('input[name="status"]:checked') || {}).value === 'done' ? 'done' : 'planned';
  const raw = form.elements.date.value;
  const date = rpCleanDate(raw);
  let err = '';
  if (!name) err = 'Bitte einen Namen eingeben.';
  else if (raw && !date) err = 'Das Datum ist ungültig.';
  else if (status === 'done' && date && date > rpToday()) err = 'Ein Datum in der Zukunft passt nicht zu „Gemacht“.';
  return { name: name.slice(0, 120), status, date, err };
}
function rpFormError(form, text) {
  const el = form.querySelector('.rp-f-err');
  el.textContent = text || '';
  if (text) form.elements.name.focus();
}
function rpFormBusy(form, on) {
  form.querySelectorAll('button, input').forEach(b => { b.disabled = on; });
  form.classList.toggle('is-busy', on);
}
function rpOnFormChange(e) {
  const form = e.target.closest && e.target.closest('.rp-form');
  if (!form || e.target.name !== 'status') return;
  const done = e.target.value === 'done';
  form.querySelector('.rp-date-lbl').textContent = done ? 'Gemacht am' : 'Geplant für';
  const d = form.elements.date;
  if (done && (!d.value || d.value > rpToday())) d.value = rpToday();
}

/* ── Speichern-Bereich im Planer ── */
function rpRenderSave() {
  if (!RP.panel) return;
  const box = RP.panel.querySelector('.rp-save');
  if (!RP.hasRoute) { box.innerHTML = ''; RP.saveForm = false; return; }
  const form = box.querySelector('.rp-form');
  if (RP.saveForm && form) {                 // Formular offen lassen (Eingaben behalten)
    form.querySelectorAll('button[type="submit"]').forEach(b => { b.disabled = RP.dirty || RP.saving; });
    const err = form.querySelector('.rp-f-err');
    if (RP.dirty && !err.textContent) err.textContent = 'Stationen geändert – warte, bis die Route neu berechnet ist.';
    else if (!RP.dirty && /^Stationen geändert/.test(err.textContent)) err.textContent = '';
    return;
  }
  if (RP.saveForm) {
    const loaded = RP.loadedId ? rpFind(RP.loadedId) : null;
    const pts = RP.lastPts || [];
    const def = loaded
      ? { name: loaded.name, status: loaded.status, date: loaded.date }
      : { name: pts.length ? `${rpStopName(pts[0])} → ${rpStopName(pts[pts.length - 1])}`.slice(0, 120) : '', status: 'planned', date: '' };
    box.innerHTML = rpFormHtml('save', def);
    rpRenderSave();                          // Knöpfe passend zu "dirty" setzen
    return;
  }
  const note = RP.saveNote ? `<p class="rp-save-note" role="status">${rpIco('check')}${escHtml(RP.saveNote)}</p>` : '';
  box.innerHTML = `
    <button class="btn btn-secondary btn-block rp-save-open" type="button" data-act="save-open" ${RP.dirty ? 'disabled' : ''}>
      ${rpIco('save')}${RP.loadedId && rpFind(RP.loadedId) ? 'Route speichern / aktualisieren' : 'Route speichern'}
    </button>
    ${note}
    ${rpCanSave() ? '' : '<p class="rp-note">Zum Speichern anmelden – gespeicherte Routen findest du unter „Meine Routen“.</p>'}`;
}
function rpStopName(p) {
  if (!p) return '';
  if (p.type === 'gps') return 'Standort (beim Speichern)';
  return String(p.label || '').trim() || formatCoords(p.lat, p.lng);
}
function rpCurrentStops() {
  return rpCleanStops((RP.lastPts || []).map(p => ({
    name: rpStopName(p), lat: p.lat, lng: p.lng,
    placeId: p.type === 'own' ? p.placeId : undefined,
  })), { checkOwn: true });
}
function rpCurrentStats() {
  const pts = RP.lastPts || [];
  if (RP.lastRoute) return { distanceKm: rpNum(RP.lastRoute.distance / 1000, 1), durationMin: Math.max(1, Math.round(RP.lastRoute.duration / 60)) };
  let air = 0;
  for (let i = 0; i < pts.length - 1; i++) air += rpHaversine(pts[i], pts[i + 1]);
  return { distanceKm: rpNum(air / 1000, 1), durationMin: null };     // nur Luftlinie, keine Fahrzeit
}

async function rpSaveCurrent(form, mode) {
  if (!rpCanSave()) { rpAskLogin(); return; }
  if (!RP.hasRoute || RP.dirty || !RP.lastPts) { rpFormError(form, 'Bitte zuerst die Route berechnen.'); return; }
  const v = rpReadForm(form);
  if (v.err) { rpFormError(form, v.err); return; }
  const stops = rpCurrentStops();
  if (stops.length < 2) { rpFormError(form, 'Eine Route braucht mindestens Start und Ziel.'); return; }
  const data = { name: v.name, status: v.status, date: v.date, stops, ...rpCurrentStats() };
  const updateId = mode === 'update' && RP.loadedId && rpFind(RP.loadedId) ? RP.loadedId : null;
  RP.saving = true;
  rpFormBusy(form, true);
  rpFormError(form, '');
  try {
    const route = updateId ? await rpUpdateRoute(updateId, data) : await rpInsertRoute(data);
    RP.saveForm = false;
    RP.saveNote = updateId ? 'Route aktualisiert.' : 'Gespeichert unter „Meine Routen“.';
    rpSetLoaded(route.id);
    rpRenderSave();
    RP.panel.querySelector('.rp-save-open')?.focus({ preventScroll: true });
    clearTimeout(RP.noteTimer);
    RP.noteTimer = setTimeout(() => { RP.saveNote = ''; if (!RP.saveForm) rpRenderSave(); }, 5000);
    rpEmit();
  } catch (e) {
    console.error('Route speichern fehlgeschlagen:', e);
    rpFormBusy(form, false);
    rpFormError(form, 'Speichern fehlgeschlagen: ' + rpErrText(e));
  } finally {
    RP.saving = false;
    if (RP.saveForm) rpRenderSave();
  }
}

/* ── Liste "Meine Routen" ── */
function rpSortPlanned(a, b) {
  const da = a.date || '9999-99-99', db = b.date || '9999-99-99';
  if (da !== db) return da < db ? -1 : 1;
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
}
function rpSortDone(a, b) {
  const da = a.date || '0000-00-00', db = b.date || '0000-00-00';
  if (da !== db) return da > db ? -1 : 1;
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
}
function rpItemHtml(r) {
  if (RP.editId === r.id) {
    return `<li class="rp-item is-editing" data-id="${escHtml(r.id)}">${rpFormHtml('edit', r)}</li>`;
  }
  const today = rpToday();
  const planned = r.status !== 'done';
  const overdue = planned && r.date && r.date < today;
  const name = escHtml(r.name);
  const date = r.date
    ? `<span class="rp-item-date">${rpIco('cal')}${rpFmtDate(r.date)}${overdue ? ' <em>überfällig</em>' : ''}</span>`
    : (planned ? '<span class="rp-item-date is-none">ohne Datum</span>' : '');
  const bits = [`${r.stops.length} Stopps`];
  if (r.distanceKm != null) bits.push(r.distanceKm.toLocaleString('de-DE', { maximumFractionDigits: r.distanceKm < 10 ? 1 : 0 }) + ' km');
  if (r.durationMin != null) bits.push(rpFmtDuration(r.durationMin * 60));
  const canShare = window.LPInbox && typeof window.LPInbox.shareRoute === 'function';
  return `<li class="rp-item${planned ? '' : ' is-done'}${overdue ? ' is-overdue' : ''}${RP.loadedId === r.id ? ' is-loaded' : ''}" data-id="${escHtml(r.id)}">
      <button class="rp-item-main" type="button" data-act="open" title="Route öffnen und auf der Karte zeigen">
        <span class="rp-item-name">${name}</span>
        <span class="rp-item-meta">${date}${date ? '<span class="rp-dot">·</span>' : ''}${bits.join(' · ')}</span>
        <span class="rp-item-stops">${escHtml(r.stops.map(s => s.name).join(' → '))}</span>
      </button>
      <div class="rp-item-btns">
        ${planned ? `<button class="rp-iconbtn rp-item-done" type="button" data-act="done" title="Als gemacht markieren" aria-label="${name} als gemacht markieren">${rpIco('check')}</button>` : ''}
        <button class="rp-iconbtn" type="button" data-act="edit" title="Umbenennen / Datum / Status ändern" aria-label="${name} bearbeiten">${rpIco('edit')}</button>
        ${canShare ? `<button class="rp-iconbtn" type="button" data-act="share" title="Route teilen" aria-label="${name} teilen">${rpIco('share')}</button>` : ''}
        <button class="rp-iconbtn rp-item-del" type="button" data-act="delete" title="Route löschen" aria-label="${name} löschen">${rpIco('trash')}</button>
      </div>
    </li>`;
}
function rpRenderSaved() {
  if (!RP.panel) return;
  rpUpdateCount();
  const view = RP.panel.querySelector('.rp-view-saved');
  if (!rpCanSave()) {
    view.innerHTML = `<div class="rp-empty">${rpIco('save')}
        <p>Hier landen deine gespeicherten Routen – geplante und schon gemachte.</p>
        <button class="btn btn-primary" type="button" data-act="login">Zum Speichern anmelden</button>
      </div>`;
    return;
  }
  const msg = RP.listMsg
    ? `<div class="rp-msg is-${RP.listMsg.kind || 'warn'}" role="status">${rpIco('alert')}<span>${escHtml(RP.listMsg.text)}</span></div>` : '';
  if (RP.routesState === 'loading' && !RP.routes.length) {
    view.innerHTML = `<div class="rp-msg is-loading"><span class="ps-spin" aria-hidden="true"></span>Routen werden geladen…</div>`;
    return;
  }
  if (RP.routesState === 'error' && !RP.routes.length) {
    view.innerHTML = `${msg}<button class="btn btn-ghost rp-retry" type="button" data-act="retry">Erneut versuchen</button>`;
    return;
  }
  if (!RP.routes.length) {
    view.innerHTML = `${msg}<div class="rp-empty">${rpIco('route')}
        <p>Noch keine Routen gespeichert. Berechne eine Route und tippe auf „Route speichern“.</p>
        <button class="btn btn-secondary" type="button" data-act="to-plan">Route planen</button>
      </div>`;
    return;
  }
  const planned = RP.routes.filter(r => r.status !== 'done').sort(rpSortPlanned);
  const done = RP.routes.filter(r => r.status === 'done').sort(rpSortDone);
  const group = (title, list, empty) => `
    <section class="rp-group">
      <h3 class="rp-group-title">${title} <span>${list.length}</span></h3>
      ${list.length ? `<ul class="rp-list">${list.map(rpItemHtml).join('')}</ul>` : `<p class="rp-group-empty">${empty}</p>`}
    </section>`;
  view.innerHTML = msg
    + group('Geplant', planned, 'Keine geplanten Routen.')
    + group('Gemacht', done, 'Noch keine Route als gemacht markiert.');
}
function rpFocusItem(id, sel) {
  const li = RP.panel && [...RP.panel.querySelectorAll('.rp-item')].find(x => x.dataset.id === id);
  const el = li && (li.querySelector(sel) || li.querySelector('.rp-item-main'));
  if (el) el.focus({ preventScroll: false });
}

async function rpListUpdate(id, patch, okText) {
  const r = rpFind(id);
  if (!r) return false;
  RP.listMsg = null;
  try {
    await rpUpdateRoute(id, { ...rpRouteData(r), ...patch });
    rpRenderSaved();
    rpRenderLoaded();
    rpEmit();
    return true;
  } catch (e) {
    console.error('Route ändern fehlgeschlagen:', e);
    RP.listMsg = { text: (okText || 'Ändern') + ' fehlgeschlagen: ' + rpErrText(e), kind: 'error' };
    rpRenderSaved();
    return false;
  }
}

/* ── Klicks + Absenden im Panel ── */
function rpOnAction(e) {
  const b = e.target.closest && e.target.closest('[data-act]');
  if (!b || !RP.panel.contains(b) || b.disabled) return;
  const act = b.dataset.act;
  const li = b.closest('.rp-item');
  const id = li ? li.dataset.id : null;
  switch (act) {
    case 'save-open': {
      if (!rpCanSave()) { rpAskLogin(); return; }
      RP.saveForm = true; RP.saveNote = '';
      rpRenderSave();
      const inp = RP.panel.querySelector('.rp-save .rp-f-input');
      if (inp) { inp.focus(); inp.select(); }
      return;
    }
    case 'save-cancel':
      RP.saveForm = false; rpRenderSave();
      RP.panel.querySelector('.rp-save-open')?.focus();
      return;
    case 'login': rpAskLogin(); return;
    case 'retry': RP.listMsg = null; rpLoadRoutes(); return;
    case 'to-plan': rpSetTab('plan', { focusTab: true }); return;
    case 'open': if (id) LPRoutes.open(id); return;
    case 'edit': {
      RP.editId = id; RP.listMsg = null; rpRenderSaved();
      const inp = li && [...RP.panel.querySelectorAll('.rp-item')].find(x => x.dataset.id === id)?.querySelector('.rp-f-input');
      if (inp) { inp.focus(); inp.select(); }
      return;
    }
    case 'edit-cancel': { const was = RP.editId; RP.editId = null; rpRenderSaved(); rpFocusItem(was, '[data-act="edit"]'); return; }
    case 'done': {
      const r = rpFind(id); if (!r) return;
      const today = rpToday();
      b.disabled = true;
      rpListUpdate(id, { status: 'done', date: r.date && r.date <= today ? r.date : today }, 'Markieren')
        .then(ok => { if (ok) rpFocusItem(id, '[data-act="edit"]'); });
      return;
    }
    case 'share': {
      const r = rpFind(id);
      if (r && window.LPInbox && typeof window.LPInbox.shareRoute === 'function') window.LPInbox.shareRoute(rpClone(r));
      return;
    }
    case 'delete': {
      const r = rpFind(id); if (!r) return;
      if (!confirm(`Route „${r.name}“ wirklich löschen?\nDas kann nicht rückgängig gemacht werden.`)) return;
      RP.listMsg = null;
      b.disabled = true;
      rpDeleteRoute(id).then(() => {
        if (RP.loadedId === id) rpSetLoaded(null);
        if (RP.editId === id) RP.editId = null;
        rpRenderSaved();
        rpRenderSave();
        rpEmit();
        (RP.panel.querySelector('.rp-item-main') || RP.panel.querySelector('#rpTabSaved'))?.focus();
      }).catch(err => {
        console.error('Route löschen fehlgeschlagen:', err);
        RP.listMsg = { text: 'Löschen fehlgeschlagen: ' + rpErrText(err), kind: 'error' };
        rpRenderSaved();
      });
      return;
    }
  }
}
async function rpOnSubmit(e) {
  const form = e.target.closest && e.target.closest('.rp-form');
  if (!form) return;
  e.preventDefault();
  const mode = (e.submitter && e.submitter.value) || (form.dataset.form === 'edit' ? 'edit' : (RP.loadedId ? 'update' : 'new'));
  if (form.dataset.form === 'save') { rpSaveCurrent(form, mode); return; }
  // Bearbeiten in der Liste
  const id = RP.editId;
  const v = rpReadForm(form);
  if (v.err) { rpFormError(form, v.err); return; }
  rpFormBusy(form, true);
  const r = rpFind(id);
  if (!r) { RP.editId = null; rpRenderSaved(); return; }
  try {
    await rpUpdateRoute(id, { ...rpRouteData(r), name: v.name, status: v.status, date: v.date });
    RP.editId = null;
    rpRenderSaved();
    rpRenderLoaded();
    rpFocusItem(id, '[data-act="edit"]');
    rpEmit();
  } catch (err) {
    console.error('Route ändern fehlgeschlagen:', err);
    rpFormBusy(form, false);
    rpFormError(form, 'Speichern fehlgeschlagen: ' + rpErrText(err));
  }
}

/* ── Gespeicherte Route im Planer öffnen ── */
async function rpOpenSaved(id) {
  let r = rpFind(id);
  if (!r && rpCanSave() && RP.routesState !== 'ready') { await rpLoadRoutes(); r = rpFind(id); }
  if (!r || r.stops.length < 2) return false;
  openRoutePlanner({ tab: 'plan', noFocus: true });
  clearRoute();
  RP.editId = null;
  // Anzahl der Felder angleichen
  while (RP.stops.length > r.stops.length) {
    const s = RP.stops.pop();
    s.ctrl.destroy(); s.li.remove();
  }
  while (RP.stops.length < r.stops.length && RP.stops.length < RP_MAX_STOPS) rpAddStop(RP.stops.length);
  r.stops.forEach((s, i) => {
    const stop = RP.stops[i];
    if (!stop) return;
    const own = rpOwnPlaceFor(s);
    rpSetStop(stop, own
      ? { type: 'own', placeId: own.id, lat: +own.lat, lng: +own.lng, label: String(own.name || s.name), sub: String(own.category || '') }
      // eigener Ort gelöscht oder fremder Stopp: gespeicherter Name + Koordinaten bleiben
      : { type: 'saved', lat: s.lat, lng: s.lng, label: s.name || formatCoords(s.lat, s.lng), sub: formatCoords(s.lat, s.lng) });
  });
  rpRefreshStops();
  rpSetLoaded(r.id);
  await calculateRoute();
  return true;
}

/* ── Öffentliche Schnittstelle ── */
window.LPRoutes = {
  /** Alle gespeicherten Routen (Kopien), neueste zuerst. Gast/Vorschau: [] */
  list() {
    if (!rpCanSave()) return [];
    return RP.routes.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).map(rpClone);
  },
  /** Eine Route (Kopie) oder null */
  get(id) { return rpCanSave() ? rpClone(rpFind(id)) : null; },
  /** Route in den Planer laden und berechnen. Promise<boolean> (false = nicht gefunden) */
  open(id) { return rpOpenSaved(id); },
  /** Planer öffnen; opts.tab = 'plan' | 'saved' ("Meine Routen") */
  openPlanner(opts) { openRoutePlanner(opts || {}); },
  /** Route als NEUE Route speichern (z. B. aus der Inbox übernommen).
   *  Nimmt ein Route-Objekt (id/createdAt werden ignoriert). Promise<Route>, wirft Error bei Fehler.
   *  Gast: öffnet die Anmeldung und wirft Error. */
  async save(route) {
    if (!rpCanSave()) { rpAskLogin(); throw new Error('Zum Speichern anmelden.'); }
    const r = route || {};
    const data = {
      name: String(r.name || '').trim().slice(0, 120) || 'Route',
      status: r.status === 'done' ? 'done' : 'planned',
      date: rpCleanDate(r.date),
      stops: rpCleanStops(r.stops, { checkOwn: true }),   // placeId nur behalten, wenn es ein eigener Ort ist
      distanceKm: rpNum(r.distanceKm, 1),
      durationMin: rpNum(r.durationMin, 0),
    };
    if (data.stops.length < 2) throw new Error('Die Route hat zu wenige gültige Stopps.');
    try {
      const saved = await rpInsertRoute(data);
      rpRenderSaved();
      rpEmit();
      return rpClone(saved);
    } catch (e) {
      throw new Error('Route speichern fehlgeschlagen: ' + rpErrText(e));
    }
  },
  /** Routen neu vom Server laden */
  refresh() { return rpLoadRoutes(); },
};

/* ── Benutzerwechsel: Route mit alten Orten entfernen, Routen des neuen Benutzers laden ── */
window.addEventListener('lp:auth', e => {
  clearRoute();
  RP.stops.forEach(s => { if (s.value && (s.value.type === 'own' || s.value.type === 'saved')) { s.ctrl.clear(); s.value = null; } });
  RP.routes = []; RP.routesState = 'idle'; RP.routesUid = null;
  RP.editId = null; RP.listMsg = null; RP.saveNote = '';
  const user = e && e.detail && e.detail.user;
  if (user) rpLoadRoutes();
  else { rpRenderSaved(); rpEmit(); }
});
