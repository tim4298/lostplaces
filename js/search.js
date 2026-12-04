'use strict';
// ── SUCHE: Koordinaten erkennen + gemeinsame Such-Komponente ──
// Wird VOR app.js geladen. Benutzt zur Laufzeit (nicht beim Laden) aus app.js:
// places, CATEGORY_ICONS, escHtml, openDetail, map.
//
//   parseCoordinates(text)            → { lat, lng } oder null
//   formatCoords(lat, lng)            → "48.20930, 16.37250"
//   createPlaceSearch(inputEl, opts)  → Steuer-Objekt (siehe unten)
//
// Ergebnis-Format bei onSelect: { type: 'own'|'coords'|'geo', lat, lng, label, sub, placeId?, bbox? }

/* ═════════ KOORDINATEN ERKENNEN ═════════ */

function _psValidLatLng(lat, lng) {
  if (!isFinite(lat) || !isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat: Math.round(lat * 1e7) / 1e7, lng: Math.round(lng * 1e7) / 1e7 };
}

// Koordinaten aus Karten-Links (Google Maps, OpenStreetMap, Apple, geo:)
function _psCoordsFromUrl(text) {
  let s = text;
  try { s = decodeURIComponent(text); } catch (e) { /* kaputte %-Folge: Original nehmen */ }
  const N = '([-+]?\\d{1,3}(?:\\.\\d+)?)';
  const pats = [
    new RegExp('!3d' + N + '!4d' + N),                                   // Google: genauer Ort
    new RegExp('[?&](?:q|query|ll|sll|daddr|destination|center|c)=(?:loc:)?' + N + '\\s*,\\s*' + N),
    new RegExp('@' + N + ',' + N),                                       // Google: Kartenmitte
    new RegExp('mlat=' + N + '&mlon=' + N),                              // OSM-Marker
    new RegExp('map=\\d+(?:\\.\\d+)?/' + N + '/' + N),                   // OSM: #map=15/48.2/16.3
    new RegExp('^geo:' + N + ',' + N, 'i'),
  ];
  for (const re of pats) {
    const m = re.exec(s);
    if (m) { const r = _psValidLatLng(parseFloat(m[1]), parseFloat(m[2])); if (r) return r; }
  }
  return null;
}

/**
 * Erkennt Koordinaten in fast allen üblichen Schreibweisen.
 * Beispiele: "48.2093, 16.3725" · "48,2093, 16,3725" · "48.2093;16.3725" · "48.2093 16.3725"
 *   48°12'33.5"N 16°22'21.0"E · "N 48° 12.558' E 016° 22.350'" · "48.2 N 16.3 O"
 *   Google-Maps-Links mit "@48.2,16.3," oder "q=48.2,16.3"
 * Gibt { lat, lng } zurück oder null.
 */
function parseCoordinates(text) {
  if (text == null) return null;
  let s = String(text).trim();
  if (!s || s.length > 2000) return null;

  // 1) Links
  if (/^(https?:\/\/|www\.|maps\.|goo\.gl|geo:)/i.test(s) || /google\.[a-z.]+\/maps|openstreetmap\.org/i.test(s)) {
    return _psCoordsFromUrl(s);
  }
  if (s.length > 120) return null;

  // 2) Zeichen vereinheitlichen
  s = s
    .replace(/[′’‘´`ʹ]/g, "'")
    .replace(/[″“”„ʺ]/g, '"')
    .replace(/''/g, '"')
    .replace(/[º˚◦]/g, '°')
    .replace(/[−–—]/g, '-')
    .replace(/ /g, ' ')
    .toUpperCase()
    .replace(/\b(LATITUDE|LONGITUDE|LAT|LNG|LON|LONG|BREITE|LÄNGE|LAENGE)\b\s*[:=]?/g, ' ')
    .replace(/\b(NORD|NORTH)\b/g, 'N').replace(/\b(SÜD|SUED|SOUTH)\b/g, 'S')
    .replace(/\b(OST|EAST)\b/g, 'E').replace(/\b(WEST)\b/g, 'W')
    .replace(/(^|[^A-Z])O(?=[^A-Z]|$)/g, '$1E')          // O = Ost
    .replace(/^\s*[([{]\s*|\s*[)\]}]\s*$/g, '');           // (48.2, 16.3)

  // Deutsche Dezimalkommas: nur wenn kein Punkt vorkommt ("48,2093, 16,3725")
  if (!s.includes('.')) s = s.replace(/(\d+),(\d+)/g, '$1.$2');

  // Nur Ziffern, Trenner, Grad-Zeichen und Himmelsrichtungen erlaubt
  if (!/^[\d\s.,;:\/°'"+\-NSEW]+$/.test(s)) return null;
  if (!/\d/.test(s)) return null;

  // 3) In Teile zerlegen: Himmelsrichtung | Zahl mit Einheit | Trenner
  const tokens = s.match(/[NSEW]|[-+]?\d+(?:\.\d+)?\s*[°'"]?|[,;\/:]/g);
  if (!tokens) return null;
  // Prüfen, ob nichts übrig blieb (z.B. "1.2.3")
  if (tokens.join('').replace(/\s/g, '') !== s.replace(/\s/g, '')) return null;

  const comps = [];
  let cur = null, pendingHemi = null, bad = false;
  const close = () => { if (cur) { comps.push(cur); cur = null; } };

  for (const raw of tokens) {
    const t = raw.replace(/\s/g, '');
    if (/^[NSEW]$/.test(t)) {
      if (cur && !cur.hemi) { cur.hemi = t; close(); }        // Nachgestellt: 48.2 N
      else { close(); if (pendingHemi) { bad = true; break; } pendingHemi = t; } // Vorangestellt: N 48.2
      continue;
    }
    if (/^[,;\/:]$/.test(t)) {
      if (pendingHemi) { bad = true; break; }
      close(); continue;
    }
    const unit = /[°'"]$/.test(t) ? t.slice(-1) : '';
    const n = parseFloat(unit ? t.slice(0, -1) : t);
    if (unit === "'") {
      if (!cur || cur.min != null || cur.sec != null || cur.bareDeg) { bad = true; break; }
      cur.min = n; cur.hasUnit = true;
    } else if (unit === '"') {
      if (!cur || cur.sec != null || cur.bareDeg || cur.bareMin) { bad = true; break; }
      cur.sec = n; cur.hasUnit = true;
    } else {
      // Geocaching-Format "N 48° 12.558 E 16° 22.350": Minuten ohne Apostroph –
      // nur direkt nach vorangestellter Himmelsrichtung + Gradzahl mit °-Zeichen
      if (unit === '' && cur && cur.hemi && cur.degSign && cur.min == null && cur.sec == null && !/^[-+]/.test(t)) {
        cur.min = n; cur.bareMin = true;
        continue;
      }
      close();
      cur = { hemi: pendingHemi, deg: n, degStr: t, min: null, sec: null, hasUnit: unit === '°', degSign: unit === '°', bareDeg: unit === '' };
      pendingHemi = null;
    }
  }
  close();
  if (bad || pendingHemi || comps.length !== 2) return null;
  // Minuten ohne Apostroph nur, wenn BEIDE Teile Himmelsrichtung und °-Zeichen haben
  if (comps.some(c => c.bareMin) && !comps.every(c => c.hemi && c.degSign)) return null;

  const vals = [];
  for (const c of comps) {
    if (c.min != null && (c.min < 0 || c.min >= 60)) return null;
    if (c.sec != null && (c.sec < 0 || c.sec >= 60)) return null;
    if ((c.min != null || c.sec != null) && !Number.isInteger(c.deg) && !/\.0*$/.test(c.degStr)) return null;
    const neg = c.degStr.startsWith('-');
    if (c.hemi && neg) return null;                       // "-48 N" ist widersprüchlich
    let v = Math.abs(c.deg) + (c.min || 0) / 60 + (c.sec || 0) / 3600;
    if (neg || c.hemi === 'S' || c.hemi === 'W') v = -v;
    vals.push({ v, axis: c.hemi ? (c.hemi === 'N' || c.hemi === 'S' ? 'lat' : 'lng') : null });
  }

  let lat, lng;
  const [a, b] = vals;
  if (a.axis && b.axis) {
    if (a.axis === b.axis) return null;
    lat = a.axis === 'lat' ? a.v : b.v; lng = a.axis === 'lng' ? a.v : b.v;
  } else if (a.axis === 'lng' || b.axis === 'lat') {
    lat = b.v; lng = a.v;                                  // "16.3 E 48.2"
  } else {
    lat = a.v; lng = b.v;                                  // Standard: Breite, Länge
  }
  return _psValidLatLng(lat, lng);
}

// Google-Kurzlinks (maps.app.goo.gl/…, goo.gl/maps/…) enthalten keine Koordinaten –
// die echte Adresse kennt nur Google (Weiterleitung), der Browser darf sie hier nicht abrufen.
const GOOGLE_SHORTLINK_HINT = 'Kurzlinks können nicht gelesen werden – öffne den Link und kopiere die Koordinaten.';
function isGoogleShortLink(text) {
  return /^(?:https?:\/\/)?(?:www\.)?(?:maps\.app\.goo\.gl|goo\.gl\/maps)(?:[\/?#]|$)/i.test(String(text || '').trim());
}

function formatCoords(lat, lng) { return `${(+lat).toFixed(5)}, ${(+lng).toFixed(5)}`; }

/* ═════════ ORTSSUCHE WELTWEIT (Nominatim) ═════════
   Höchstens 1 Anfrage pro Sekunde (Nutzungsregeln) – gilt für alle Suchfelder gemeinsam. */
const _psGeoCache = new Map();
let _psGeoLast = 0;
let _psGeoChain = Promise.resolve();

function geocodeSearch(query, limit = 5) {
  const key = query.trim().toLowerCase() + '|' + limit;
  if (_psGeoCache.has(key)) return Promise.resolve(_psGeoCache.get(key));
  const run = async () => {
    if (_psGeoCache.has(key)) return _psGeoCache.get(key);
    const wait = _psGeoLast + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    _psGeoLast = Date.now();
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit}&accept-language=de&q=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Ortssuche: HTTP ' + res.status);
    const data = await res.json();
    const out = (Array.isArray(data) ? data : []).map(d => {
      const parts = String(d.display_name || '').split(',').map(x => x.trim()).filter(Boolean);
      const bb = Array.isArray(d.boundingbox) ? d.boundingbox.map(Number) : null; // [südl, nördl, westl, östl]
      return {
        type: 'geo', lat: parseFloat(d.lat), lng: parseFloat(d.lon),
        label: parts[0] || d.name || query,
        sub: parts.slice(1, 4).join(', '),
        fullLabel: d.display_name || '',
        bbox: bb && bb.every(isFinite) ? [[bb[0], bb[2]], [bb[1], bb[3]]] : null,
      };
    }).filter(r => isFinite(r.lat) && isFinite(r.lng));
    _psGeoCache.set(key, out);
    if (_psGeoCache.size > 60) _psGeoCache.delete(_psGeoCache.keys().next().value);
    return out;
  };
  const p = _psGeoChain.then(run, run);
  _psGeoChain = p.catch(() => {});
  return p;
}

/* ═════════ EIGENE ORTE DURCHSUCHEN ═════════ */
function _psFold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
}
function searchOwnPlaces(query, limit = 6) {
  const list = (typeof places !== 'undefined' && Array.isArray(places)) ? places : [];
  const q = _psFold(query).trim();
  if (!q) return [];
  const words = q.split(/\s+/);
  const hits = [];
  for (const p of list) {
    const name = _psFold(p.name), hay = name + ' ' + _psFold(p.category);
    if (!words.every(w => hay.includes(w))) continue;
    const score = name.startsWith(q) ? 0 : (' ' + name).includes(' ' + words[0]) ? 1 : name.includes(words[0]) ? 2 : 3;
    hits.push({ p, score });
  }
  hits.sort((a, b) => a.score - b.score || String(a.p.name).localeCompare(String(b.p.name), 'de'));
  return hits.slice(0, limit).map(({ p }) => ({
    type: 'own', placeId: p.id, lat: +p.lat, lng: +p.lng,
    label: String(p.name || ''), sub: String(p.category || ''),
    emoji: (typeof CATEGORY_ICONS !== 'undefined' && CATEGORY_ICONS[p.category]) || '🏗️',
  }));
}

/* ═════════ SUCH-KOMPONENTE ═════════ */
const _PS_ICONS = {
  pin:   '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  cross: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  info:  '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
};
function _psIco(n) { return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${_PS_ICONS[n] || ''}</svg>`; }
function _psEsc(s) {
  return (typeof escHtml === 'function') ? escHtml(s)
    : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
let _psUid = 0;

/**
 * Macht aus einem <input> ein Suchfeld mit Vorschlagsliste.
 * opts: {
 *   onSelect(result, ctrl)   – wird bei Auswahl aufgerufen
 *   placeholder              – optional
 *   includeOwnPlaces = true  – Gruppe "Deine Orte"
 *   includeCoords    = true  – Gruppe "Koordinaten"
 *   includeGeocoder  = true  – Gruppe "Orte weltweit" (Nominatim)
 *   fillInput        = true  – nach Auswahl den Namen ins Feld schreiben
 *   anchorEl                 – Element, unter dem die Liste erscheint (Standard: das Feld)
 *   onInput(text, ctrl)      – optional, bei jeder Eingabe
 * }
 * Rückgabe: { input, open(), close(), clear(), setValue(text, result?), submit(), selected, destroy() }
 */
function createPlaceSearch(inputEl, opts = {}) {
  if (!inputEl) return null;
  const o = Object.assign({ includeOwnPlaces: true, includeCoords: true, includeGeocoder: true, fillInput: true }, opts);
  const uid = 'ps' + (++_psUid);
  const anchor = o.anchorEl || inputEl;

  const box = document.createElement('div');
  box.className = 'ps-dropdown';
  box.id = uid + '-list';
  box.setAttribute('role', 'listbox');
  box.hidden = true;
  document.body.appendChild(box);

  if (o.placeholder) inputEl.placeholder = o.placeholder;
  inputEl.setAttribute('autocomplete', 'off');
  inputEl.setAttribute('role', 'combobox');
  inputEl.setAttribute('aria-autocomplete', 'list');
  inputEl.setAttribute('aria-expanded', 'false');
  inputEl.setAttribute('aria-controls', box.id);

  let items = [];            // auswählbare Ergebnisse (in Anzeige-Reihenfolge)
  let active = -1;
  let geoState = 'idle';     // idle | loading | done | error
  let geoResults = [];
  let geoTimer = null, geoToken = 0;
  let wantFirst = false;     // Enter gedrückt, während die Weltsuche noch lädt
  let lastQuery = null;

  const ctrl = { input: inputEl, selected: null };

  function query() { return inputEl.value.trim(); }

  function build() {
    const q = query();
    const groups = [];
    const coords = o.includeCoords ? parseCoordinates(q) : null;
    if (coords) {
      groups.push({ title: 'Koordinaten', items: [{ type: 'coords', lat: coords.lat, lng: coords.lng, label: formatCoords(coords.lat, coords.lng), sub: 'Koordinate' }] });
    }
    if (o.includeOwnPlaces && q.length >= 1) {
      const own = searchOwnPlaces(q);
      if (own.length) groups.push({ title: 'Deine Orte', items: own });
    }
    if (o.includeGeocoder && !coords && q.length >= 3 && (geoState !== 'idle' || geoResults.length)) {
      groups.push({ title: 'Orte weltweit', items: geoResults, state: geoState });
    }
    return groups;
  }

  function render() {
    const q = query();
    if (o.includeCoords && isGoogleShortLink(q)) {   // statt "Nichts gefunden"
      items = []; active = -1;
      box.innerHTML = `<div class="ps-note">${_psIco('info')}${_psEsc(GOOGLE_SHORTLINK_HINT)}</div>`;
      highlight();
      if (document.activeElement === inputEl) show();
      return;
    }
    const groups = build();
    items = [];
    let html = '';
    for (const g of groups) {
      if (!g.items.length && !g.state) continue;
      html += `<div class="ps-group" role="presentation">${_psEsc(g.title)}</div>`;
      for (const r of g.items) {
        const i = items.push(r) - 1;
        const icon = r.type === 'own' ? `<span class="ps-emoji" aria-hidden="true">${r.emoji}</span>`
          : r.type === 'coords' ? _psIco('cross') : _psIco('pin');
        html += `<div class="ps-item ps-${r.type}" role="option" id="${uid}-o${i}" data-i="${i}" aria-selected="false">
            ${icon}<span class="ps-text"><span class="ps-label">${_psEsc(r.label)}</span>${r.sub ? `<span class="ps-sub">${_psEsc(r.sub)}</span>` : ''}</span>
          </div>`;
      }
      if (g.state === 'loading' && !g.items.length) html += `<div class="ps-note"><span class="ps-spin" aria-hidden="true"></span>Suche weltweit…</div>`;
      else if (g.state === 'error') html += `<div class="ps-note ps-note-err">${_psIco('info')}Ortssuche gerade nicht erreichbar.</div>`;
      else if (g.state === 'done' && !g.items.length) html += `<div class="ps-note">Nichts gefunden.</div>`;
    }
    if (!html && q) {
      html = q.length < 3 && o.includeGeocoder
        ? `<div class="ps-note">Weiter tippen…</div>`
        : `<div class="ps-note">Keine Treffer.</div>`;
    }
    box.innerHTML = html;
    if (active >= items.length) active = items.length - 1;
    highlight();
    if (html && document.activeElement === inputEl) show(); else if (!html) hide();
  }

  function highlight() {
    box.querySelectorAll('.ps-item').forEach(el => {
      const on = +el.dataset.i === active;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) el.scrollIntoView({ block: 'nearest' });
    });
    if (active >= 0) inputEl.setAttribute('aria-activedescendant', `${uid}-o${active}`);
    else inputEl.removeAttribute('aria-activedescendant');
  }

  function position() {
    if (box.hidden) return;
    const r = anchor.getBoundingClientRect();
    if (!r.width && !r.height) { hide(); return; }
    const vw = window.innerWidth, vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, 280), vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - width - 8);
    const below = vh - r.bottom - 12, above = r.top - 12;
    const up = below < 220 && above > below;
    box.style.width = width + 'px';
    box.style.left = left + 'px';
    box.style.maxHeight = Math.max(140, Math.min(360, up ? above - 6 : below - 6)) + 'px';
    if (up) { box.style.top = ''; box.style.bottom = (vh - r.top + 6) + 'px'; }
    else    { box.style.bottom = ''; box.style.top = (r.bottom + 6) + 'px'; }
  }
  function show() {
    if (box.hidden) { box.hidden = false; inputEl.setAttribute('aria-expanded', 'true'); }
    position();
  }
  function hide() {
    box.hidden = true; active = -1;
    inputEl.setAttribute('aria-expanded', 'false');
    inputEl.removeAttribute('aria-activedescendant');
  }

  function scheduleGeo() {
    clearTimeout(geoTimer);
    const q = query();
    if (!o.includeGeocoder || q.length < 3 || parseCoordinates(q) || isGoogleShortLink(q)) { geoState = 'idle'; geoResults = []; return; }
    const token = ++geoToken;
    geoState = 'loading'; geoResults = [];
    geoTimer = setTimeout(() => runGeo(q, token), 450);   // entprellt
  }
  function runGeo(q, token) {
    geocodeSearch(q).then(res => {
      if (token !== geoToken) return;
      geoResults = res; geoState = 'done'; render();
      if (wantFirst) { wantFirst = false; if (items.length) choose(0); }
    }).catch(err => {
      if (token !== geoToken) return;
      console.warn(err);
      geoResults = []; geoState = 'error'; render();
      if (wantFirst) { wantFirst = false; if (items.length) choose(0); }
    });
  }

  function choose(i) {
    const r = items[i];
    if (!r) return;
    ctrl.selected = r;
    if (o.fillInput) { inputEl.value = r.label; lastQuery = query(); }
    clearTimeout(geoTimer); geoToken++; geoState = 'idle'; geoResults = []; wantFirst = false;
    hide();
    if (typeof o.onSelect === 'function') o.onSelect(r, ctrl);
  }

  // Enter / Such-Knopf: markierten oder ersten Vorschlag nehmen
  function submit() {
    const q = query();
    if (!q) return;
    if (o.includeCoords && isGoogleShortLink(q)) { inputEl.focus(); render(); return; }   // nur Hinweis zeigen
    if (active >= 0 && items[active] && !box.hidden) { choose(active); return; }
    if (geoState === 'idle') scheduleGeo();            // z.B. nach einer Auswahl erneut Enter
    render();
    if (items.length) { choose(0); return; }
    if (geoState === 'loading') {
      wantFirst = true;
      clearTimeout(geoTimer);                          // nicht auf die Entprellung warten
      runGeo(q, geoToken);
    }
  }

  function onInput() {
    ctrl.selected = null;
    active = -1;
    const q = query();
    lastQuery = q;
    wantFirst = false;
    scheduleGeo();
    if (!q) { hide(); box.innerHTML = ''; }
    else render();
    if (typeof o.onInput === 'function') o.onInput(inputEl.value, ctrl);
  }
  function onKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (box.hidden) { if (query()) { render(); show(); } return; }
      e.preventDefault();
      if (!items.length) return;
      if (e.key === 'ArrowDown') active = active < items.length - 1 ? active + 1 : 0;
      else active = active > 0 ? active - 1 : items.length - 1;
      highlight();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      if (!box.hidden) { e.preventDefault(); e.stopPropagation(); hide(); }
    } else if (e.key === 'Tab') {
      hide();
    }
  }
  function onFocus() { if (query() && !ctrl.selected) { if (geoState === 'idle') scheduleGeo(); render(); } }
  function onBlur() { setTimeout(() => { if (document.activeElement !== inputEl) hide(); }, 120); }
  function onBoxDown(e) { e.preventDefault(); }           // Fokus im Feld lassen (Maus + Touch)
  function onBoxClick(e) {
    const el = e.target.closest('.ps-item');
    if (el) choose(+el.dataset.i);
  }
  function onBoxMove(e) {
    const el = e.target.closest('.ps-item');
    if (el && +el.dataset.i !== active) { active = +el.dataset.i; highlight(); }
  }
  function onDocDown(e) {
    if (box.hidden) return;
    if (e.target === inputEl || box.contains(e.target)) return;
    hide();
  }
  const onReflow = () => position();

  inputEl.addEventListener('input', onInput);
  inputEl.addEventListener('keydown', onKey);
  inputEl.addEventListener('focus', onFocus);
  inputEl.addEventListener('blur', onBlur);
  box.addEventListener('mousedown', onBoxDown);
  box.addEventListener('click', onBoxClick);
  box.addEventListener('mousemove', onBoxMove);
  document.addEventListener('pointerdown', onDocDown, true);
  window.addEventListener('resize', onReflow);
  window.addEventListener('scroll', onReflow, true);

  ctrl.open = () => { render(); show(); };
  function cancelGeo() { clearTimeout(geoTimer); geoToken++; geoState = 'idle'; geoResults = []; wantFirst = false; }
  ctrl.close = () => { cancelGeo(); hide(); };
  ctrl.submit = submit;
  ctrl.clear = () => { inputEl.value = ''; ctrl.selected = null; lastQuery = ''; cancelGeo(); hide(); };
  ctrl.setValue = (text, result) => { inputEl.value = text || ''; ctrl.selected = result || null; lastQuery = query(); cancelGeo(); hide(); };
  ctrl.destroy = () => {
    clearTimeout(geoTimer); geoToken++;
    inputEl.removeEventListener('input', onInput);
    inputEl.removeEventListener('keydown', onKey);
    inputEl.removeEventListener('focus', onFocus);
    inputEl.removeEventListener('blur', onBlur);
    document.removeEventListener('pointerdown', onDocDown, true);
    window.removeEventListener('resize', onReflow);
    window.removeEventListener('scroll', onReflow, true);
    box.remove();
  };
  return ctrl;
}

/* ═════════ SUCHE OBEN IM HEADER ═════════ */
let _psTargetMarker = null;
function _psRemoveTarget() { if (_psTargetMarker) { map.removeLayer(_psTargetMarker); _psTargetMarker = null; } }

// Zeigt einen gefundenen Punkt (Koordinate / Weltort) kurz auf der Karte
function showSearchTarget(r) {
  _psRemoveTarget();
  // Offenes Detail-Panel zeigt sonst noch den alten Ort
  if (document.getElementById('detailPanel')?.classList.contains('open') && typeof closeDetail === 'function') closeDetail();
  _psTargetMarker = L.marker([r.lat, r.lng], {
    icon: L.divIcon({ className: 'ps-target-wrap', html: '<div class="ps-target"><span></span></div>', iconSize: [26, 26], iconAnchor: [13, 13] }),
    keyboard: false, interactive: true, zIndexOffset: 900,
  }).addTo(map);
  _psTargetMarker.bindTooltip(_psEsc(r.label) + (r.type === 'coords' ? '' : `<br><small>${_psEsc(formatCoords(r.lat, r.lng))}</small>`),
    { direction: 'top', offset: [0, -12], className: 'lp-tooltip' });
  _psTargetMarker.on('click', _psRemoveTarget);
}

function initHeaderSearch() {
  const input = document.getElementById('citySearchInput');
  if (!input) return;
  const ctrl = createPlaceSearch(input, {
    anchorEl: input.closest('.city-search-wrap') || input,
    onSelect(r) {
      input.blur();
      if (r.type === 'own') { _psRemoveTarget(); openDetail(r.placeId); return; }
      showSearchTarget(r);
      if (r.bbox) map.flyToBounds(r.bbox, { maxZoom: 15, duration: 1.2 });
      else map.flyTo([r.lat, r.lng], r.type === 'coords' ? 16 : 14, { duration: 1.2 });
    },
    onInput(text) { if (!text.trim()) _psRemoveTarget(); },
  });
  const btn = document.getElementById('citySearchBtn');
  if (btn && ctrl) btn.addEventListener('click', () => { if (input.value.trim()) ctrl.submit(); else input.focus(); });
  window._headerSearch = ctrl;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHeaderSearch);
else initHeaderSearch();
