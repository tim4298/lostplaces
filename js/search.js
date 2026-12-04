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

// Koordinaten aus Karten-Links (Google Maps/Earth, OpenStreetMap, Apple, geo:)
function _psCoordsFromUrl(text) {
  let s = text;
  try { s = decodeURIComponent(text); } catch (e) { /* kaputte %-Folge: Original nehmen */ }
  const N = '([-+]?\\d{1,3}(?:\\.\\d+)?)';
  const pats = [
    new RegExp('!3d' + N + '!4d' + N),                                   // Google: genauer Ort
    new RegExp('/(?:search|place|dir)/(?:[^/?#]*/)?' + N + '\\s*,\\s*' + N), // Google: /maps/search/48.17,+16.37
    new RegExp('[?&](?:q|query|ll|sll|daddr|destination|center|c|coordinate)=(?:loc:)?' + N + '\\s*,\\s*' + N),
    new RegExp('@' + N + ',' + N),                                       // Google Maps/Earth: Kartenmitte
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
  if (/^(https?:\/\/|www\.|maps\.|earth\.|goo\.gl|g\.co\/|geo:)/i.test(s) || /google\.[a-z.]+\/maps|openstreetmap\.org|earth\.google\.|maps\.apple/i.test(s)) {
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

/* ═════════ KARTEN-LINKS ═════════
   Lange Links (Google Maps/Earth, Apple Karten, OSM) liest parseCoordinates direkt.
   Kurzlinks (maps.app.goo.gl/…, goo.gl/maps/…, maps.apple/p/…) enthalten keine Koordinaten;
   der Browser darf sie wegen CORS nicht selbst auflösen → Supabase Edge Function
   "resolve-maplink" (Quelltext: supabase/functions/resolve-maplink/index.ts) folgt den
   Weiterleitungen (nur erlaubte Karten-Hosts) und gibt End-Adresse + Koordinaten zurück. */
const MAPLINK_FN_URL = 'https://umdsgbyllgvgirtgsfxl.supabase.co/functions/v1/resolve-maplink';
const _PS_SHORT_RE = /^(?:https?:\/\/)?(?:www\.)?(?:maps\.app\.goo\.gl|earth\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|maps\.apple(?:\.com)?\/p)(?:[\/?#]|$)/i;
const _PS_MAPLINK_RE = /^(?:https?:\/\/)?(?:(?:www\.)?google\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})\/maps|maps\.google\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})[\/?#]|earth\.google\.com[\/?#]|maps\.apple\.com[\/?#]|maps\.apple\/)/i;

// Kurzlink, der erst aufgelöst werden muss?
function isMapShortLink(text) { return _PS_SHORT_RE.test(String(text || '').trim()); }
// Irgendein Link von Google Maps/Earth oder Apple Karten (lang oder kurz)?
function isMapLink(text) {
  const s = String(text || '').trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return false;
  return _PS_SHORT_RE.test(s) || _PS_MAPLINK_RE.test(s);
}
// Alte Namen (app.js benutzt sie im Koordinatenfeld)
const GOOGLE_SHORTLINK_HINT = 'Kurzlink wird gelesen …';
function isGoogleShortLink(text) { return isMapShortLink(text); }

function formatCoords(lat, lng) { return `${(+lat).toFixed(5)}, ${(+lng).toFixed(5)}`; }

const _psLinkCache = new Map();
/**
 * Liest einen Karten-Link (auch Kurzlink) → Promise<{ type:'coords', lat, lng, label, sub } | null>.
 * null = Link enthält keinen Ort. Wirft bei Netzwerkfehlern.
 */
async function resolveMapLink(text) {
  let s = String(text || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  const direct = _psCoordsFromUrl(s);
  if (direct) return { type: 'coords', lat: direct.lat, lng: direct.lng, label: formatCoords(direct.lat, direct.lng), sub: 'Aus Karten-Link' };
  if (!isMapLink(s)) return null;
  if (_psLinkCache.has(s)) return _psLinkCache.get(s);

  const headers = {};
  if (typeof SUPABASE_KEY === 'string') headers.apikey = SUPABASE_KEY;   // Publishable Key (auth.js)
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  let d;
  try {
    const res = await fetch(MAPLINK_FN_URL + '?url=' + encodeURIComponent(s), { headers, signal: ctl.signal });
    if (res.status === 400) { _psLinkCache.set(s, null); return null; }
    if (!res.ok) throw new Error('Link-Auflösung: HTTP ' + res.status);
    d = await res.json();
  } finally { clearTimeout(timer); }

  let out = null;
  const lat = Number(d && d.lat), lng = Number(d && d.lng);
  const name = d && typeof d.name === 'string' ? d.name.slice(0, 200) : '';
  if (d && d.lat != null && _psValidLatLng(lat, lng)) {
    out = { type: 'coords', lat, lng, label: name || formatCoords(lat, lng), sub: name ? formatCoords(lat, lng) : 'Aus Karten-Link' };
  } else if (name) {
    // End-Adresse enthält nur einen Namen (z. B. /maps/place/Stephansdom) → über die Suche finden
    const hits = await geocodeSearch(name, 3);
    if (hits && hits[0]) out = Object.assign({}, hits[0], { sub: (hits[0].sub ? hits[0].sub + ' · ' : '') + 'aus Karten-Link' });
  }
  _psLinkCache.set(s, out);
  if (_psLinkCache.size > 40) _psLinkCache.delete(_psLinkCache.keys().next().value);
  return out;
}

/* ═════════ ORTSSUCHE WELTWEIT ═════════
   • Photon (photon.komoot.io, OpenStreetMap-Daten): Hauptsuche beim Tippen. Findet Geschäfte,
     Lokale, Sehenswürdigkeiten, Straßen, Städte und verzeiht Tippfehler. Fair-Use: "Anfragen in
     vernünftigem Rahmen" → entprellt (450 ms nach dem letzten Tastendruck), Ergebnisse gemerkt,
     Anfragen nacheinander mit Abstand, veraltete Suchen werden abgebrochen.
   • Nominatim (OSM Foundation): NUR auf ausdrücklichen Wunsch (Enter / Suchknopf), wenn Photon
     nichts findet oder nicht erreichbar ist. Regeln: max. 1 Anfrage/Sekunde, KEINE Suche beim
     Tippen (Autocomplete verboten), Ergebnisse cachen.
   Ergebnisse: { type:'geo', lat, lng, label, sub, bbox?, zoom? } */
const PHOTON_URL = 'https://photon.komoot.io/api/';
const _phCache = new Map();
let _phLast = 0;
let _phChain = Promise.resolve();
let _phBlockedUntil = 0;   // nach Fehler/Drosselung (HTTP 429) eine Weile Pause, kein Nachhaken

// Kartenmitte als Vorliebe (näher = weiter oben)
function _psBias() {
  try {
    if (typeof map !== 'undefined' && map && typeof map.getCenter === 'function') {
      const c = map.getCenter();
      return { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
    }
  } catch (e) { /* Karte noch nicht bereit */ }
  return null;
}

const _PS_KINDS = {
  restaurant: 'Restaurant', fast_food: 'Imbiss', cafe: 'Café', bar: 'Bar', pub: 'Lokal', biergarten: 'Biergarten',
  ice_cream: 'Eissalon', mall: 'Einkaufszentrum', supermarket: 'Supermarkt', bakery: 'Bäckerei', department_store: 'Kaufhaus',
  place_of_worship: 'Gotteshaus', church: 'Kirche', cathedral: 'Dom', hotel: 'Hotel', hostel: 'Hostel', guest_house: 'Pension',
  station: 'Bahnhof', halt: 'Haltestelle', bus_stop: 'Haltestelle', tram_stop: 'Haltestelle', subway_entrance: 'U-Bahn',
  attraction: 'Sehenswürdigkeit', museum: 'Museum', viewpoint: 'Aussichtspunkt', castle: 'Burg/Schloss', ruins: 'Ruine',
  monument: 'Denkmal', memorial: 'Gedenkstätte', park: 'Park', industrial: 'Industrie', works: 'Fabrik', mine: 'Bergwerk',
  hospital: 'Krankenhaus', school: 'Schule', university: 'Universität', theatre: 'Theater', cinema: 'Kino',
  bunker: 'Bunker', military: 'Militär', theme_park: 'Freizeitpark', zoo: 'Zoo', stadium: 'Stadion',
  city: 'Stadt', town: 'Stadt', village: 'Dorf', hamlet: 'Weiler', suburb: 'Stadtteil', quarter: 'Viertel',
  neighbourhood: 'Viertel', municipality: 'Gemeinde', county: 'Bezirk', state: 'Bundesland', country: 'Land',
  peak: 'Berg', lake: 'See', river: 'Fluss', island: 'Insel', forest: 'Wald', wood: 'Wald',
};
function _psKind(p) {
  if (p.osm_key === 'highway' && !/stop|platform|bus/.test(p.osm_value || '')) return 'Straße';
  if (p.osm_key === 'building' && p.osm_value === 'yes') return 'Gebäude';
  if (p.osm_key === 'historic' && !_PS_KINDS[p.osm_value]) return 'Historischer Ort';
  return _PS_KINDS[p.osm_value] || '';
}
const _PS_AREA_TYPES = ['city', 'district', 'county', 'state', 'country', 'locality'];

function _psFromPhoton(f) {
  const p = (f && f.properties) || {};
  const c = (f && f.geometry && f.geometry.coordinates) || [];
  const lat = parseFloat(c[1]), lng = parseFloat(c[0]);
  const streetLine = [p.street, p.housenumber].filter(Boolean).join(' ');
  const town = p.city || p.town || p.village || p.locality || p.county || '';
  const label = p.name || streetLine || town || p.state || p.country || '';
  const kind = _psKind(p);
  const place = [p.postcode, town].filter(Boolean).join(' ');
  const sub = [];
  const add = (x) => { x = String(x || '').trim(); if (x && x !== label && !sub.includes(x)) sub.push(x); };
  add(kind);
  if (p.name) add(streetLine);
  add(p.district && p.district !== town ? (place ? place + ' – ' + p.district : p.district) : place);
  add(p.country);
  const isArea = p.osm_key === 'place' || p.osm_key === 'boundary' || _PS_AREA_TYPES.includes(p.type);
  const ext = Array.isArray(p.extent) && p.extent.length === 4 ? p.extent.map(Number) : null;  // [W, N, O, S]
  return {
    type: 'geo', lat, lng, label, sub: sub.slice(0, 4).join(', '),
    bbox: isArea && ext && ext.every(isFinite) ? [[ext[3], ext[0]], [ext[1], ext[2]]] : null,
    zoom: isArea ? null : (p.osm_key === 'highway' ? 16 : 17),
    _hay: [p.name, p.street, p.housenumber, p.postcode, p.city, p.district, p.locality, p.county, p.state, p.country, kind].filter(Boolean).join(' '),
    _street: p.osm_key === 'highway', _town: town,
  };
}

function photonSearch(query, limit = 8, bias) {
  const q = String(query || '').trim();
  if (!q) return Promise.resolve([]);
  const b = bias || null;
  const bz = b ? Math.max(4, Math.min(14, Math.round(b.zoom || 10))) : 0;
  const key = _psFold(q) + '|' + limit + '|' + (b ? b.lat.toFixed(1) + ',' + b.lng.toFixed(1) + ',' + bz : '-');
  if (_phCache.has(key)) return Promise.resolve(_phCache.get(key));
  const run = async () => {
    if (_phCache.has(key)) return _phCache.get(key);
    if (Date.now() < _phBlockedUntil) throw new Error('Photon: Pause nach Fehler');
    const wait = _phLast + 350 - Date.now();               // Anfragen nicht aufeinanderhäufen
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    _phLast = Date.now();
    let url = `${PHOTON_URL}?q=${encodeURIComponent(q)}&limit=${limit}&lang=de`;
    if (b) url += `&lat=${b.lat.toFixed(4)}&lon=${b.lng.toFixed(4)}&zoom=${bz}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    let data;
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Error('Photon: HTTP ' + res.status);
      data = await res.json();
    } catch (err) {
      _phBlockedUntil = Date.now() + 30000;          // Server überlastet/drosselt: 30 s Ruhe
      throw err;
    } finally { clearTimeout(timer); }
    const out = ((data && data.features) || []).map(_psFromPhoton)
      .filter(r => r.label && isFinite(r.lat) && isFinite(r.lng));
    _phCache.set(key, out);
    if (_phCache.size > 150) _phCache.delete(_phCache.keys().next().value);
    return out;
  };
  const p = _phChain.then(run, run);
  _phChain = p.catch(() => {});
  return p;
}

// ── Tolerantes Vergleichen (Tippfehler, Umlaute, zusammen/getrennt geschrieben) ──
function _psFold2(s) { return _psFold(s).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/[^a-z0-9]+/g, ' ').trim(); }
function _psWords(q) { return _psFold2(q).split(' ').filter(Boolean); }
function _psLev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
function _psPrep(r) {
  if (r._prep) return r._prep;
  const hay = _psFold2(r._hay || r.label + ' ' + (r.sub || ''));
  const toks = hay.split(' ').filter(Boolean);
  const pairs = toks.slice(0, -1).map((t, i) => t + toks[i + 1]);   // "kartner strasse" → "kartnerstrasse"
  r._prep = { hay, joined: hay.replace(/ /g, ''), toks: toks.concat(pairs) };
  return r._prep;
}
function _psWordHit(w, prep) {
  if (prep.hay.includes(w) || prep.joined.includes(w)) return true;
  if (w.length < 4) return false;
  const max = w.length >= 8 ? 2 : 1;
  for (const t of prep.toks) {
    if (t.length + max < w.length) continue;
    if (_psLev(w, t, max) <= max || (t.length > w.length && _psLev(w, t.slice(0, w.length), max) <= max)) return true;
  }
  return false;
}
function _psMatchesAll(r, words) { const prep = _psPrep(r); return words.every(w => _psWordHit(w, prep)); }

function _psDist(a, b) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function _psInBbox(r, bb) {
  const padLat = (bb[1][0] - bb[0][0]) * 0.05, padLng = (bb[1][1] - bb[0][1]) * 0.05;
  return r.lat >= bb[0][0] - padLat && r.lat <= bb[1][0] + padLat && r.lng >= bb[0][1] - padLng && r.lng <= bb[1][1] + padLng;
}
// Doppelte weg: gleicher Name ganz in der Nähe (z. B. mehrere Abschnitte derselben Straße)
function _psDedupe(list) {
  const out = [];
  for (const r of list) {
    const name = _psFold2(r.label);
    const dupe = out.some(o => _psFold2(o.label) === name && _psDist(o, r) < ((o._street || r._street) ? 2500 : 400));
    if (!dupe) out.push(r);
  }
  return out;
}
// "Kaerntner strasse" → "Kaerntnerstrasse" (Photon findet zusammengeschriebene Straßennamen oft besser)
function _psJoinStreet(q) {
  return q.replace(/(\S{3,})\s+(stra(?:ss|ß)e|str\.?|gasse|weg|platz|allee|ring|ufer|damm)(?=\s|,|$)/gi, (m, a, b) => a + b.toLowerCase());
}

/**
 * Tolerante Suche wie bei großen Karten-Apps (nur Photon, für Vorschläge beim Tippen).
 * 1) ganze Anfrage · 2) Straßenname zusammengeschrieben · 3) "Was + Wo" getrennt suchen
 *    (z. B. "leburger donauzentrum" → "Le Burger" in der Nähe von "Donau Zentrum").
 * opts: { limit=6, bias, isStale() } – isStale() = true bricht weitere Anfragen ab.
 */
async function smartPlaceSearch(query, opts = {}) {
  const q = String(query || '').trim().replace(/\s+/g, ' ');
  const limit = opts.limit || 6;
  const bias = opts.bias === undefined ? _psBias() : opts.bias;
  const stale = typeof opts.isStale === 'function' ? opts.isStale : () => false;
  const finish = (list) => _psDedupe(list).slice(0, limit);
  const words = _psWords(q);
  if (!words.length) return [];

  const base = await photonSearch(q, 8, bias);
  const good = base.filter(r => _psMatchesAll(r, words));
  if (good.length) return finish(good.concat(base));

  const joined = _psJoinStreet(q);
  if (joined !== q && !stale()) {
    const res = await photonSearch(joined, 8, bias);
    const g = res.filter(r => _psMatchesAll(r, words));
    if (g.length) return finish(g.concat(res));
  }

  // "Was + Wo": hinteren Teil als Ort suchen, vorderen Teil dort in der Nähe
  const raw = q.split(' ');
  const splits = raw.length >= 2 ? [raw.length - 1] : [];
  if (raw.length >= 3) splits.push(1);
  let headOnly = [];
  for (const k of splits) {
    if (stale()) return [];
    const headQ = raw.slice(0, k).join(' '), tailQ = raw.slice(k).join(' ');
    const headW = _psWords(headQ), tailW = _psWords(tailQ);
    if (!headW.length || !tailW.length) continue;
    const tail = await photonSearch(tailQ, 5, bias);
    let anchors = tail.filter(r => _psMatchesAll(r, tailW));
    if (!anchors.length) anchors = tail.slice(0, 2);
    const a0 = anchors[0];
    const hb = a0 ? { lat: a0.lat, lng: a0.lng, zoom: a0.bbox ? 11 : 15 } : bias;
    if (stale()) return [];
    let head = (await photonSearch(headQ, 12, hb)).filter(r => _psMatchesAll(r, headW));
    if (!head.length && _psJoinStreet(headQ) !== headQ && !stale()) {
      head = (await photonSearch(_psJoinStreet(headQ), 12, hb)).filter(r => _psMatchesAll(r, headW));
    }
    if (!head.length) continue;
    if (!headOnly.length) headOnly = head;
    // a) Adresse enthält schon den "Wo"-Teil (z. B. Stadtname)
    const byText = head.filter(r => _psMatchesAll(r, tailW));
    if (byText.length) return finish(byText);
    // b) räumlich: im Gebiet (Stadt/Bezirk) oder höchstens 700 m vom Ort entfernt
    const near = [];
    for (const h of head) {
      for (const t of anchors.slice(0, 5)) {
        const inside = t.bbox ? _psInBbox(h, t.bbox) : _psDist(h, t) <= 700;
        if (!inside) continue;
        near.push(Object.assign({}, h, {
          sub: (t.bbox ? 'in ' : 'nahe ') + t.label + (h.sub ? ' · ' + h.sub : ''),
          _d: _psDist(h, t), _prep: null,
        }));
        break;
      }
    }
    if (near.length) return finish(near.sort((x, y) => x._d - y._d));
  }
  // Nichts Genaues: bestes Ergebnis zeigen statt "nichts gefunden"
  return finish(headOnly.concat(base));
}

/* Nominatim – nur nach Enter/Suchknopf (siehe oben). Höchstens 1 Anfrage pro Sekunde. */
const _psGeoCache = new Map();
let _psGeoLast = 0;
let _psGeoChain = Promise.resolve();

function nominatimSearch(query, limit = 5) {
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
    let out = (Array.isArray(data) ? data : []).map(d => {
      const parts = String(d.display_name || '').split(',').map(x => x.trim()).filter(Boolean);
      const bb = Array.isArray(d.boundingbox) ? d.boundingbox.map(Number) : null; // [südl, nördl, westl, östl]
      return {
        type: 'geo', lat: parseFloat(d.lat), lng: parseFloat(d.lon),
        label: parts[0] || d.name || query,
        sub: parts.slice(1, 4).join(', '),
        fullLabel: d.display_name || '',
        bbox: bb && bb.every(isFinite) ? [[bb[0], bb[2]], [bb[1], bb[3]]] : null,
        _street: d.category === 'highway',
        zoom: d.category === 'highway' ? 16 : null,
      };
    }).filter(r => isFinite(r.lat) && isFinite(r.lng));
    out = _psDedupe(out);
    _psGeoCache.set(key, out);
    if (_psGeoCache.size > 60) _psGeoCache.delete(_psGeoCache.keys().next().value);
    return out;
  };
  const p = _psGeoChain.then(run, run);
  _psGeoChain = p.catch(() => {});
  return p;
}

/**
 * Für "Text → Ort auflösen" (Routenplaner, Karten-Links mit Ortsnamen):
 * erst die tolerante Photon-Suche, bei leerem Ergebnis/Fehler Nominatim.
 */
async function geocodeSearch(query, limit = 5) {
  let res = [], err = null;
  try { res = await smartPlaceSearch(query, { limit }); } catch (e) { err = e; }
  if (res.length) return res;
  try { return await nominatimSearch(query, limit); }
  catch (e) { throw err || e; }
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
  link:  '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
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
 *   includeCoords    = true  – Gruppe "Koordinaten" (inkl. Karten-Links, auch Kurzlinks)
 *   includeGeocoder  = true  – Gruppe "Orte weltweit" (Photon beim Tippen, Nominatim nach Enter)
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
  let geoExtended = false;   // Nominatim (nach Enter) schon gefragt?
  let geoTimer = null, geoToken = 0;
  let linkState = 'idle';    // idle | loading | done | error   (Karten-Links)
  let linkResult = null;
  let wantFirst = false;     // Enter gedrückt, während noch gesucht wird

  const ctrl = { input: inputEl, selected: null };

  function query() { return inputEl.value.trim(); }
  const linkMode = (q) => o.includeCoords && !parseCoordinates(q) && isMapLink(q);

  function build() {
    const q = query();
    const groups = [];
    const coords = o.includeCoords ? parseCoordinates(q) : null;
    if (coords) {
      const fromLink = /^(https?:\/\/|www\.)/i.test(q) || isMapLink(q);
      groups.push({ title: fromLink ? 'Aus Karten-Link' : 'Koordinaten', items: [{ type: 'coords', lat: coords.lat, lng: coords.lng, label: formatCoords(coords.lat, coords.lng), sub: fromLink ? 'Koordinate aus dem Link' : 'Koordinate' }] });
      return groups;
    }
    if (linkMode(q)) {
      groups.push({ title: 'Aus Karten-Link', items: linkResult ? [linkResult] : [], state: linkState, kind: 'link' });
      return groups;
    }
    if (o.includeOwnPlaces && q.length >= 1) {
      const own = searchOwnPlaces(q);
      if (own.length) groups.push({ title: 'Deine Orte', items: own });
    }
    if (o.includeGeocoder && q.length >= 3 && (geoState !== 'idle' || geoResults.length)) {
      groups.push({ title: 'Orte weltweit', items: geoResults, state: geoState, kind: 'geo' });
    }
    return groups;
  }

  function render() {
    const q = query();
    const groups = build();
    items = [];
    let html = '';
    for (const g of groups) {
      if (!g.items.length && !g.state) continue;
      html += `<div class="ps-group" role="presentation">${_psEsc(g.title)}</div>`;
      for (const r of g.items) {
        const i = items.push(r) - 1;
        const icon = r.type === 'own' ? `<span class="ps-emoji" aria-hidden="true">${r.emoji}</span>`
          : r.type === 'coords' ? _psIco(g.kind === 'link' ? 'link' : 'cross') : _psIco('pin');
        html += `<div class="ps-item ps-${r.type}" role="option" id="${uid}-o${i}" data-i="${i}" aria-selected="false">
            ${icon}<span class="ps-text"><span class="ps-label">${_psEsc(r.label)}</span>${r.sub ? `<span class="ps-sub">${_psEsc(r.sub)}</span>` : ''}</span>
          </div>`;
      }
      if (g.kind === 'link') {
        if (g.state === 'loading') html += `<div class="ps-note"><span class="ps-spin" aria-hidden="true"></span>Link wird gelesen…</div>`;
        else if (g.state === 'error') html += `<div class="ps-note ps-note-err">${_psIco('info')}Link konnte gerade nicht gelesen werden. Öffne ihn und kopiere die Koordinaten.</div>`;
        else if (g.state === 'done' && !g.items.length) html += `<div class="ps-note">${_psIco('info')}In diesem Link steht kein Ort.</div>`;
        continue;
      }
      if (g.state === 'loading' && !g.items.length) html += `<div class="ps-note"><span class="ps-spin" aria-hidden="true"></span>${geoExtended ? 'Erweiterte Suche…' : 'Suche weltweit…'}</div>`;
      else if (g.state === 'error') html += `<div class="ps-note ps-note-err">${_psIco('info')}${geoExtended ? 'Ortssuche gerade nicht erreichbar.' : 'Schnellsuche gerade nicht erreichbar – Enter drücken für die erweiterte Suche.'}</div>`;
      else if (g.state === 'done' && !g.items.length) html += `<div class="ps-note">${geoExtended ? 'Nichts gefunden.' : 'Nichts gefunden – Enter drücken für die erweiterte Suche.'}</div>`;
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

  function afterResults() {
    if (!wantFirst) return;
    if (items.length) { wantFirst = false; choose(0); return; }
    // Enter gedrückt, Photon fand nichts → einmal Nominatim fragen
    if (geoState !== 'loading' && !geoExtended && o.includeGeocoder && !linkMode(query())) { runExtended(query(), geoToken); return; }
    wantFirst = false;
  }

  function scheduleGeo() {
    clearTimeout(geoTimer);
    const q = query();
    geoExtended = false;
    if (linkMode(q)) {
      geoState = 'idle'; geoResults = [];
      const token = ++geoToken;
      linkState = 'loading'; linkResult = null;
      geoTimer = setTimeout(() => runLink(q, token), 150);
      return;
    }
    linkState = 'idle'; linkResult = null;
    if (!o.includeGeocoder || q.length < 3 || parseCoordinates(q)) { geoState = 'idle'; geoResults = []; return; }
    const token = ++geoToken;
    geoState = 'loading'; geoResults = [];
    geoTimer = setTimeout(() => runGeo(q, token), 450);   // entprellt (Fair-Use)
  }
  function runLink(q, token) {
    resolveMapLink(q).then(res => {
      if (token !== geoToken) return;
      linkResult = res ? Object.assign({}, res, { type: res.type === 'geo' ? 'geo' : 'coords' }) : null;
      linkState = 'done'; render(); afterResults();
    }).catch(err => {
      if (token !== geoToken) return;
      console.warn(err);
      linkResult = null; linkState = 'error'; render(); wantFirst = false;
    });
  }
  function runGeo(q, token) {
    smartPlaceSearch(q, { isStale: () => token !== geoToken }).then(res => {
      if (token !== geoToken) return;
      geoResults = res; geoState = 'done'; render(); afterResults();
    }).catch(err => {
      if (token !== geoToken) return;
      console.warn(err);
      // Photon nicht erreichbar → nach Enter Nominatim versuchen
      geoResults = []; geoState = 'error'; render();
      if (wantFirst && !geoExtended) runExtended(q, token); else wantFirst = false;
    });
  }
  // Erweiterte Suche (Nominatim) – nur nach Enter/Suchknopf
  function runExtended(q, token) {
    geoExtended = true; geoState = 'loading'; render();
    nominatimSearch(q).then(res => {
      if (token !== geoToken) return;
      geoResults = _psDedupe(geoResults.concat(res)); geoState = 'done'; render();
      if (wantFirst) { wantFirst = false; if (items.length) choose(0); }
    }).catch(err => {
      if (token !== geoToken) return;
      console.warn(err);
      geoState = geoResults.length ? 'done' : 'error'; render(); wantFirst = false;
    });
  }

  function choose(i) {
    const r = items[i];
    if (!r) return;
    ctrl.selected = r;
    if (o.fillInput) inputEl.value = r.label;
    clearTimeout(geoTimer); geoToken++; geoState = 'idle'; geoResults = []; linkState = 'idle'; linkResult = null; wantFirst = false;
    hide();
    if (typeof o.onSelect === 'function') o.onSelect(r, ctrl);
  }

  // Enter / Such-Knopf: markierten oder ersten Vorschlag nehmen
  function submit() {
    const q = query();
    if (!q) return;
    if (active >= 0 && items[active] && !box.hidden) { choose(active); return; }
    if (geoState === 'idle' && linkState === 'idle') scheduleGeo();   // z.B. nach einer Auswahl erneut Enter
    render();
    if (items.length) { choose(0); return; }
    wantFirst = true;
    if (linkState === 'loading') { clearTimeout(geoTimer); runLink(q, geoToken); return; }
    if (geoState === 'loading') { clearTimeout(geoTimer); runGeo(q, geoToken); return; }   // nicht auf die Entprellung warten
    if ((geoState === 'done' || geoState === 'error') && !geoExtended && o.includeGeocoder) { runExtended(q, geoToken); return; }
    wantFirst = false;
  }

  function onInput() {
    ctrl.selected = null;
    active = -1;
    const q = query();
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
  function onFocus() { if (query() && !ctrl.selected) { if (geoState === 'idle' && linkState === 'idle') scheduleGeo(); render(); } }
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
  function cancelGeo() { clearTimeout(geoTimer); geoToken++; geoState = 'idle'; geoResults = []; linkState = 'idle'; linkResult = null; wantFirst = false; }
  ctrl.close = () => { cancelGeo(); hide(); };
  ctrl.submit = submit;
  ctrl.clear = () => { inputEl.value = ''; ctrl.selected = null; cancelGeo(); hide(); };
  ctrl.setValue = (text, result) => { inputEl.value = text || ''; ctrl.selected = result || null; cancelGeo(); hide(); };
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
  const coordText = formatCoords(r.lat, r.lng);
  _psTargetMarker.bindTooltip(_psEsc(r.label) + (r.label === coordText ? '' : `<br><small>${_psEsc(coordText)}</small>`),
    { direction: 'top', offset: [0, -12], className: 'lp-tooltip' });
  _psTargetMarker.on('click', _psRemoveTarget);
}

function initHeaderSearch() {
  const input = document.getElementById('citySearchInput');
  if (!input) return;
  input.placeholder = 'Ort, Lokal, Adresse, Koordinaten oder Link…';
  const ctrl = createPlaceSearch(input, {
    anchorEl: input.closest('.city-search-wrap') || input,
    onSelect(r) {
      input.blur();
      if (r.type === 'own') { _psRemoveTarget(); openDetail(r.placeId); return; }
      showSearchTarget(r);
      if (r.bbox) map.flyToBounds(r.bbox, { maxZoom: 16, duration: 1.2 });
      else map.flyTo([r.lat, r.lng], r.zoom || (r.type === 'coords' ? 16 : 14), { duration: 1.2 });
    },
    onInput(text) { if (!text.trim()) _psRemoveTarget(); },
  });
  const btn = document.getElementById('citySearchBtn');
  if (btn && ctrl) btn.addEventListener('click', () => { if (input.value.trim()) ctrl.submit(); else input.focus(); });
  window._headerSearch = ctrl;
}

/* ═════════ KOORDINATENFELD IM FORMULAR: Karten-Links automatisch lesen ═════════
   app.js prüft das Feld #fieldCoords mit parseCoordinates (lange Links gehen direkt).
   Kurzlinks und Links nur mit Ortsnamen werden hier aufgelöst und durch "lat, lng" ersetzt. */
let _psCoordFieldTimer = null, _psCoordFieldToken = 0;
function _psCoordFieldInput(e) {
  const input = e.target;
  if (!input || input.id !== 'fieldCoords') return;
  clearTimeout(_psCoordFieldTimer);
  const text = input.value.trim();
  if (!text || parseCoordinates(text) || !isMapLink(text)) return;
  const token = ++_psCoordFieldToken;
  const hint = document.getElementById('coordHint');
  const say = (msg, cls) => {
    if (!hint) return;
    hint.textContent = msg;
    hint.classList.remove('is-ok', 'is-bad');
    if (cls) hint.classList.add(cls);
    input.classList.toggle('is-invalid', cls === 'is-bad');
  };
  _psCoordFieldTimer = setTimeout(() => {
    say('Link wird gelesen …', '');
    resolveMapLink(text).then(r => {
      if (token !== _psCoordFieldToken || input.value.trim() !== text) return;
      if (!r) { say('In diesem Link steht kein Ort – öffne ihn und kopiere die Koordinaten.', 'is-bad'); return; }
      input.value = `${r.lat.toFixed(6)}, ${r.lng.toFixed(6)}`;
      if (typeof updateCoordHint === 'function') updateCoordHint();
      else say('✓ ' + formatCoords(r.lat, r.lng), 'is-ok');
      input.dispatchEvent(new CustomEvent('lp:coords-from-link', { bubbles: true, detail: r }));
    }).catch(err => {
      if (token !== _psCoordFieldToken) return;
      console.warn(err);
      say('Link konnte gerade nicht gelesen werden – öffne ihn und kopiere die Koordinaten.', 'is-bad');
    });
  }, 200);
}
document.addEventListener('input', _psCoordFieldInput);

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHeaderSearch);
else initHeaderSearch();
