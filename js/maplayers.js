'use strict';
// ── KARTENANSICHTEN: Karte / Satellit / 3D, Beschriftungssprache, Namen ein/aus ──
// Wird direkt nach js/app.js geladen. app.js erzeugt `map` (Leaflet) und `clusterGroup`;
// die globale Funktion switchLayer(name) in app.js leitet hierher weiter.
//
// Technik:
//  • 2D-Karte und Satellit: MapLibre GL als Leaflet-Ebene (Plugin @maplibre/maplibre-gl-leaflet).
//    Straßenkarte = Vektor-Stil von OpenFreeMap (frei, ohne Key). Satellit = Esri World Imagery
//    plus nur die Beschriftungs-/Grenz-Ebenen des OpenFreeMap-Stils darüber.
//    Sprache: text-field der Beschriftungs-Ebenen auf name:de / name:en / name umstellen.
//    Namen aus: Beschriftungs-Ebenen weglassen.
//  • 3D: eigene MapLibre-Karte (#map3d) über der Leaflet-Karte, Satellitenbild + Gelände
//    (AWS Terrain Tiles, Terrarium-Format). Orte als HTML-Marker.
//  • Ohne WebGL oder wenn die Bibliotheken nicht laden: einfache Leaflet-Kacheln wie früher
//    (OSM / Esri), Sprache und Namen sind dann nicht umschaltbar.
// Die MapLibre-Skripte werden mit `defer` geladen (MAP-LIBS-Bereich im <head>) und stehen
// erst ab DOMContentLoaded bereit – deshalb startet init() erst dann.

(function () {
  const STORE_KEY = 'lp-map-settings';
  const OFM_STYLES = 'https://tiles.openfreemap.org/styles/';
  const ESRI_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

  const ATTR_OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const ATTR_OFM = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ' + ATTR_OSM;
  const ATTR_ESRI = 'Satellit © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics';
  const ATTR_TERRAIN = 'Gelände: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Mapzen Terrain Tiles</a>';

  // Esri World Imagery liefert in Mitteleuropa bis Stufe 19 überall echte Bilder (geprüft 04.12.2026:
  // Wien/Essen/München/Waldviertel; ab 20 teils nur "Map data not yet available"-Kacheln).
  // Darüber wird das Bild von Stufe 19 vergrößert (Overzoom) – unscharf, aber man kommt näher ran.
  const ESRI_MAX_ZOOM = 19;
  const MAX_ZOOM_3D = 21;        // MapLibre-Zoom (≈ Leaflet 22), also 2 Stufen Overzoom
  const MAX_PITCH_3D = 85;

  const VIEWS = ['street', 'satellite', '3d'];
  const VIEW_LABELS = { street: 'Karte', satellite: 'Satellit', '3d': '3D' };
  const LANGS = { de: 'Deutsch', en: 'Englisch', orig: 'Original' };

  // ── Einstellungen (localStorage) ──
  const settings = { view: 'street', lang: 'de', labels: true, buildings: false };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (VIEWS.includes(saved.view)) settings.view = saved.view;
    if (LANGS[saved.lang]) settings.lang = saved.lang;
    if (typeof saved.labels === 'boolean') settings.labels = saved.labels;
    if (typeof saved.buildings === 'boolean') settings.buildings = saved.buildings;
  } catch (e) { /* kaputte Einstellungen ignorieren */ }
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  const isLight = () => document.documentElement.dataset.theme === 'light';
  const tell = (msg) => { if (typeof showHint === 'function') showHint(msg); else alert(msg); };

  let inited = false;
  let glReady = false;          // MapLibre + Plugin + WebGL vorhanden
  let view2d = settings.view === '3d' ? 'satellite' : settings.view; // aktuelle 2D-Ansicht
  let is3d = false;

  // ── WebGL-Test ──
  function webglSupported() {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }

  // ═════════ STILE (OpenFreeMap) ═════════
  const styleCache = {};
  function fetchStyle(name) {
    if (!styleCache[name]) {
      styleCache[name] = fetch(OFM_STYLES + name)
        .then(r => { if (!r.ok) throw new Error('Stil ' + name + ': HTTP ' + r.status); return r.json(); })
        .catch(err => { delete styleCache[name]; throw err; });
    }
    return styleCache[name];
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // Ausdruck für den Beschriftungstext je Sprache. name:latin = lateinische Umschrift als Ersatz.
  function nameExpr(lang) {
    if (lang === 'de') return ['coalesce', ['get', 'name:de'], ['get', 'name_de'], ['get', 'name:latin'], ['get', 'name']];
    if (lang === 'en') return ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];
    return ['get', 'name']; // Original = Landessprache
  }
  function isNameLayer(l) {
    return l.type === 'symbol' && l.layout && l.layout['text-field'] != null
      && JSON.stringify(l.layout['text-field']).indexOf('name') !== -1;
  }
  function withLang(layers, lang) {
    const expr = nameExpr(lang);
    layers.forEach(l => { if (isNameLayer(l)) l.layout['text-field'] = expr; });
    return layers;
  }

  // Straßenkarte: hell = "liberty" (bunt, wie OSM), dunkel = "dark"
  async function buildStreetStyle() {
    const base = clone(await fetchStyle(isLight() ? 'liberty' : 'dark'));
    let layers = base.layers;
    if (!settings.labels) layers = layers.filter(l => l.type !== 'symbol');
    else withLang(layers, settings.lang);
    base.layers = layers;
    return base;
  }

  // Beschriftung + Grenzen für Satellit/3D (aus "liberty", für Luftbild umgefärbt)
  async function overlayParts() {
    const base = await fetchStyle('liberty');
    const keepSym = ['place', 'water_name'];
    const layers = [];
    base.layers.forEach(src => {
      const sl = src['source-layer'];
      if (src.type === 'line' && sl === 'boundary') {
        const l = clone(src);
        l.paint = Object.assign({}, l.paint, { 'line-color': 'rgba(255,255,255,0.55)' });
        layers.push(l);
      } else if (src.type === 'symbol' && keepSym.includes(sl) && isNameLayer(src)) {
        const l = clone(src);
        l.paint = Object.assign({}, l.paint, {
          'text-color': sl === 'water_name' ? '#bfe0ff' : '#ffffff',
          'text-halo-color': 'rgba(0,0,0,0.85)', 'text-halo-width': 1.4, 'text-halo-blur': 0.5
        });
        if (l.layout['icon-image']) l.layout['icon-image'] = ''; // keine schwarzen Punkte auf dem Luftbild
        layers.push(l);
      }
    });
    withLang(layers, settings.lang);
    return { layers, glyphs: base.glyphs, sprite: base.sprite, omt: clone(base.sources.openmaptiles) };
  }

  function esriSource() {
    return { type: 'raster', tiles: [ESRI_URL], tileSize: 256, maxzoom: ESRI_MAX_ZOOM };
  }
  // "Gebäude in 3D": einfache Klötze aus den OpenStreetMap-Gebäudeumrissen (OpenFreeMap).
  // Keine echten 3D-Modelle – das Satellitenbild darunter bleibt flach.
  function buildingsLayer() {
    return {
      id: 'lp-buildings-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building',
      minzoom: 14,
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 5], 0, '#d9d2c3', 60, '#c8b89a'],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, ['coalesce', ['get', 'render_height'], 5]],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.72,
      },
    };
  }
  function esriLayer(forDark) {
    return { id: 'esri-imagery', type: 'raster', source: 'esri',
             paint: forDark ? { 'raster-brightness-max': 0.85, 'raster-saturation': -0.08 } : {} };
  }

  async function buildSatelliteStyle(opts) {
    opts = opts || {};
    const ov = await overlayParts();
    const style = {
      version: 8, glyphs: ov.glyphs, sprite: ov.sprite,
      sources: { esri: esriSource(), openmaptiles: ov.omt },
      layers: [esriLayer(!isLight() && !opts.terrain)]
        .concat(opts.terrain && settings.buildings ? [buildingsLayer()] : [])
        .concat(settings.labels ? ov.layers : [])
    };
    if (opts.terrain) {
      style.sources.terrain = {
        type: 'raster-dem', tiles: [TERRAIN_URL], encoding: 'terrarium', tileSize: 256, maxzoom: 15
      };
      style.terrain = { source: 'terrain', exaggeration: 1.3 };
      style.sky = {
        'sky-color': '#5d7fa6', 'horizon-color': '#c9d6e2', 'fog-color': '#c9d6e2',
        'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75, 'atmosphere-blend': 0.6
      };
    }
    return style;
  }

  // ═════════ 2D (Leaflet) ═════════
  let glLayer = null;
  let rasterLayer = null;      // Ersatz ohne WebGL / bei Fehlern
  let attribution = '';
  let styleToken = 0;          // verhindert, dass ein alter (langsamer) Stil einen neueren überschreibt

  function setAttribution(text) {
    if (!map.attributionControl) return;
    if (attribution) map.attributionControl.removeAttribution(attribution);
    attribution = text;
    if (text) map.attributionControl.addAttribution(text);
  }

  function showRaster(kind) {
    if (glLayer) { map.removeLayer(glLayer); glLayer = null; }
    if (rasterLayer) map.removeLayer(rasterLayer);
    rasterLayer = kind === 'satellite'
      ? L.tileLayer(ESRI_URL, { maxZoom: 19, className: 'tiles-sat' })
      : L.tileLayer(OSM_URL, { maxZoom: 19, className: 'tiles-dark' });
    rasterLayer.addTo(map);
    rasterLayer.bringToBack();
    setAttribution(kind === 'satellite' ? ATTR_ESRI : ATTR_OSM);
  }

  function ensureGlLayer() {
    if (glLayer) return glLayer.getMaplibreMap();
    glLayer = L.maplibreGL({
      style: { version: 8, sources: {}, layers: [] },
      attributionControl: false, className: 'lp-gl-canvas'
    });
    glLayer.addTo(map); // wirft, wenn WebGL doch nicht geht
    return glLayer.getMaplibreMap();
  }
  // Das Plugin passt bei Größenänderung nur den Rahmen an, nicht die Zeichenfläche von MapLibre
  // (z.B. wenn die Karte beim Start noch versteckt war) – deshalb hier nachziehen.
  function resizeGl() {
    if (!glLayer || !glLayer._map) return;
    const g = glLayer.getMaplibreMap();
    if (!g) return;
    glLayer._resizeContainer();
    g.resize();
    glLayer._update();
  }
  map.on('resize', () => setTimeout(resizeGl, 30));

  async function apply2d() {
    const token = ++styleToken;
    const kind = view2d;
    if (!glReady) { showRaster(kind); updateOptionsUi(); return; }
    let style;
    try {
      style = kind === 'satellite' ? await buildSatelliteStyle() : await buildStreetStyle();
    } catch (err) {
      console.warn('Kartenstil konnte nicht geladen werden – einfache Karte wird benutzt.', err);
      if (token === styleToken) showRaster(kind);
      return;
    }
    if (token !== styleToken) return;
    try {
      const gl = ensureGlLayer();
      gl.setStyle(style, { diff: false });
      resizeGl();
      if (rasterLayer) { map.removeLayer(rasterLayer); rasterLayer = null; }
      setAttribution(kind === 'satellite' ? ATTR_ESRI + ' | ' + ATTR_OFM : ATTR_OFM);
    } catch (err) {
      console.warn('WebGL-Karte nicht möglich – einfache Karte wird benutzt.', err);
      glReady = false;
      if (glLayer) { try { map.removeLayer(glLayer); } catch (e) {} glLayer = null; }
      showRaster(kind);
      updateOptionsUi();
    }
  }

  // ═════════ 3D (eigene MapLibre-Karte) ═════════
  let map3d = null;
  let markers3d = [];
  let sig3d = '';
  let poll3d = null;
  let syncing = false;   // Schutz gegen Endlos-Hin-und-her beim Abgleich 2D <-> 3D
  const container3d = () => document.getElementById('map3d');

  function placeVisible(p) {
    // Clan-Karte (clans.js) blendet eigene Orte aus → auch in 3D
    if (typeof window.areOwnPlacesVisible === "function" && !window.areOwnPlacesVisible()) return false;
    if (typeof window.isPlaceVisible === 'function') return !!window.isPlaceVisible(p);
    try { // Ersatz: so wie auf der 2D-Karte (Marker im Cluster = sichtbar)
      if (typeof markerMap !== 'undefined' && markerMap[p.id]) return clusterGroup.hasLayer(markerMap[p.id]);
    } catch (e) {}
    return true;
  }
  function currentActiveId() { return typeof activeId !== 'undefined' ? activeId : null; }
  function placesList() { return (typeof places !== 'undefined' && Array.isArray(places)) ? places : []; }

  function signature() {
    const act = currentActiveId();
    return placesList().map(p => [p.id, p.lat, p.lng, p.status, p.revisit ? 1 : 0, p.fav ? 1 : 0, p.category, p.name,
      placeVisible(p) ? 1 : 0, p.id === act ? 1 : 0].join('~')).join('|');
  }

  function render3dMarkers(force) {
    if (!map3d) return;
    const sig = signature();
    if (!force && sig === sig3d) return;
    sig3d = sig;
    markers3d.forEach(m => m.remove());
    markers3d = [];
    const act = currentActiveId();
    placesList().forEach(p => {
      if (!placeVisible(p) || isNaN(p.lat) || isNaN(p.lng)) return;
      // gleiche Stecknadel wie auf der 2D-Karte (makeIcon aus app.js)
      const icon = makeIcon(p, p.id === act);
      const size = icon.options.iconSize || [40, 46];
      const anchor = icon.options.iconAnchor || [20, 41];
      const el = document.createElement('div');
      el.className = 'map-pin-wrap lp3d-pin';
      el.style.width = size[0] + 'px';
      el.style.height = size[1] + 'px';
      el.innerHTML = icon.options.html; // Text darin ist in makeIcon bereits sicher (nur Emoji/Klassen)
      el.title = p.name || '';            // als Text gesetzt, kein HTML
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', p.name || 'Ort');
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (typeof pickingMode !== 'undefined' && pickingMode) return;
        openDetail(p.id);
        // Ort links neben dem Detail-Panel zeigen (Verschiebung aus app.js, Handy: 0)
        const shift = typeof detailPanelShiftX === 'function' ? detailPanelShiftX() : 0;
        map3d.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map3d.getZoom(), 14), offset: [-shift, 0], essential: true });
      });
      const mk = new maplibregl.Marker({ element: el, anchor: 'top-left', offset: [-anchor[0], -anchor[1]] })
        .setLngLat([p.lng, p.lat]).addTo(map3d);
      markers3d.push(mk);
    });
  }

  // ── Kamera-Knöpfe in 3D: Norden, Drehen links/rechts, Neigen, Rundflug ──
  const CAM_ICONS = {
    north: '<path d="M12 3 7.5 13h9z" class="cam-n"/><path d="M12 21l4.5-8h-9z"/>',
    left:  '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/>',
    right: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/>',
    tilt:  '<path d="M3 18h18"/><path d="M6 18 12 6l6 12"/><path d="M9.5 12.5h5"/>',
    orbit: '<ellipse cx="12" cy="12" rx="9" ry="4"/><circle cx="12" cy="12" r="2"/><path d="m19 8.5 2-.5-.4 2"/>',
  };
  const camIco = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${CAM_ICONS[n]}</svg>`;
  let camEl = null;

  class CameraControl {
    onAdd() {
      const el = document.createElement('div');
      el.className = 'maplibregl-ctrl maplibregl-ctrl-group lp3d-cam';
      el.innerHTML = `
        <button type="button" data-cam="north" title="Nach Norden ausrichten" aria-label="Nach Norden ausrichten"><span class="lp3d-compass">${camIco('north')}</span></button>
        <button type="button" data-cam="left" title="Nach links drehen" aria-label="Nach links drehen">${camIco('left')}</button>
        <button type="button" data-cam="right" title="Nach rechts drehen" aria-label="Nach rechts drehen">${camIco('right')}</button>
        <button type="button" data-cam="tilt" title="Neigen (flach / schräg / stark)" aria-label="Neigen">${camIco('tilt')}</button>
        <button type="button" data-cam="orbit" title="Rundflug: langsam um die Kartenmitte drehen" aria-label="Rundflug" aria-pressed="false">${camIco('orbit')}</button>`;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-cam]');
        if (!b || !map3d) return;
        const a = b.dataset.cam;
        if (a !== 'orbit') stopOrbit();
        if (a === 'north') map3d.easeTo({ bearing: 0, duration: 600 });
        else if (a === 'left') map3d.easeTo({ bearing: map3d.getBearing() - 45, duration: 600 });
        else if (a === 'right') map3d.easeTo({ bearing: map3d.getBearing() + 45, duration: 600 });
        else if (a === 'tilt') {
          const p = map3d.getPitch();
          const next = p < 30 ? 50 : p < 65 ? 75 : p < 80 ? MAX_PITCH_3D : 0;
          map3d.easeTo({ pitch: next, duration: 600 });
        } else if (a === 'orbit') { if (orbiting) stopOrbit(); else startOrbit(); }
      });
      camEl = el;
      updateCompass();
      return el;
    }
    onRemove() { if (camEl) camEl.remove(); camEl = null; }
  }
  function updateCompass() {
    if (!camEl || !map3d) return;
    const c = camEl.querySelector('.lp3d-compass');
    if (c) c.style.transform = `rotateX(${map3d.getPitch() / 2}deg) rotateZ(${-map3d.getBearing()}deg)`;
  }

  // Rundflug: dreht die Kamera langsam um die Kartenmitte (eine Runde ≈ 50 s)
  let orbiting = false, orbitRaf = 0, orbitLast = 0;
  let map3dLoaded = false;
  const ORBIT_DEG_PER_SEC = 360 / 50;
  function orbitStep(t) {
    if (!orbiting || !map3d) return;
    const dt = orbitLast ? Math.min(250, t - orbitLast) : 16;
    orbitLast = t;
    map3d.setBearing((map3d.getBearing() + ORBIT_DEG_PER_SEC * dt / 1000) % 360);
    orbitRaf = requestAnimationFrame(orbitStep);
  }
  function setOrbitButton(on) {
    const b = camEl && camEl.querySelector('[data-cam="orbit"]');
    if (b) { b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }
  function startOrbit() {
    if (!map3d || !is3d || orbiting) return;
    orbiting = true; orbitLast = 0;
    setOrbitButton(true);
    const go = () => { if (orbiting) orbitRaf = requestAnimationFrame(orbitStep); };
    if (map3d.getPitch() < 50) { map3d.easeTo({ pitch: 60, duration: 700 }); setTimeout(go, 720); }
    else go();
  }
  function stopOrbit() {
    if (!orbiting) return;
    orbiting = false;
    cancelAnimationFrame(orbitRaf);
    setOrbitButton(false);
    // 2D-Karte nachziehen (während des Rundflugs ausgelassen)
    if (map3d && is3d) map3d.fire('moveend');
  }

  // Desktop: Detail-Panel deckt rechts einen Teil der 3D-Karte ab → Mitte in den freien Teil legen
  function detailCover() {
    const panel = document.getElementById('detailPanel');
    if (!panel || !panel.classList.contains('open') || matchMedia('(max-width: 768px)').matches) return 0;
    const covered = panel.offsetWidth + (parseFloat(getComputedStyle(panel).right) || 0);
    const w = container3d() ? container3d().clientWidth : 0;
    return w - covered >= 240 ? covered : 0;
  }

  /** Ort in 3D zeigen: nah heran, schräg, optional mit Rundflug um den Ort. */
  async function view3dAt(lat, lng, opts) {
    opts = opts || {};
    lat = +lat; lng = +lng;
    if (!isFinite(lat) || !isFinite(lng)) return false;
    stopOrbit();
    if (!is3d) {
      map.setView([lat, lng], Math.max(map.getZoom(), 17), { animate: false });
      await setView('3d');
      if (!is3d || !map3d) return false;
    }
    // Handy: Detail-Blatt deckt alles ab → schließen, damit man die 3D-Ansicht sieht
    if (matchMedia('(max-width: 768px)').matches && typeof closeDetail === 'function'
        && document.getElementById('detailPanel')?.classList.contains('open')) closeDetail();
    const right = detailCover();
    const fly = () => {
      map3d.flyTo({
        center: [lng, lat], zoom: opts.zoom || 17.2, pitch: 65, bearing: map3d.getBearing(),
        padding: { top: 0, bottom: 0, left: 0, right }, duration: 2200, essential: true,
      });
      if (opts.orbit !== false) map3d.once('moveend', () => { if (is3d) startOrbit(); });
    };
    if (map3dLoaded) fly(); else map3d.once('load', fly);   // erst nach dem ersten Abgleich mit 2D
    return true;
  }

  // "In 3D ansehen" im Detail-Panel (Inhalt baut app.js; der Knopf wird hier ergänzt)
  function addDetailButton() {
    const body = document.getElementById('detailBody');
    if (!body || body.querySelector('.btn-view-3d')) return;
    const content = body.querySelector('.detail-content');
    if (!content) return;
    const id = currentActiveId();
    const p = placesList().find(x => x.id === id);
    if (!p) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary btn-block btn-view-3d';
    btn.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 20 6.5-11 4 6.5 2.5-3.5L21 20z"/><path d="M8 4.5 9.5 7 11 4.5"/></svg>In 3D ansehen`;
    btn.title = 'Ort in der 3D-Satellitenansicht zeigen, mit Rundflug';
    btn.addEventListener('click', () => {
      if (!glReady || !window.maplibregl) { tell('3D ist in diesem Browser nicht verfügbar (WebGL fehlt).'); return; }
      view3dAt(p.lat, p.lng, { orbit: true });
    });
    const route = content.querySelector('.btn-route-here');
    if (route) route.insertAdjacentElement('afterend', btn); else content.appendChild(btn);
  }
  function watchDetailPanel() {
    const body = document.getElementById('detailBody');
    const panel = document.getElementById('detailPanel');
    if (body) new MutationObserver(addDetailButton).observe(body, { childList: true });
    // Panel zu → Mitte wieder auf die ganze 3D-Karte legen
    if (panel) new MutationObserver(() => {
      if (!panel.classList.contains('open') && map3d && is3d && map3d.getPadding().right) {
        map3d.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 });
      }
    }).observe(panel, { attributes: true, attributeFilter: ['class'] });
  }

  async function enter3d() {
    if (!glReady || !window.maplibregl) {
      tell('3D ist in diesem Browser nicht verfügbar (WebGL fehlt). Die normale Karte bleibt aktiv.');
      setActiveButtons();
      return false;
    }
    const el = container3d();
    if (!el) return false;
    let style;
    try { style = await buildSatelliteStyle({ terrain: true }); }
    catch (err) {
      console.warn(err);
      tell('3D-Ansicht konnte nicht geladen werden. Bitte später erneut versuchen.');
      setActiveButtons();
      return false;
    }
    const c = map.getCenter();
    const camera = { center: [c.lng, c.lat], zoom: Math.max(1, map.getZoom() - 1) };
    document.body.classList.add('map-3d');
    is3d = true;
    try {
      if (!map3d) {
        map3d = new maplibregl.Map({
          container: el, style, center: camera.center, zoom: camera.zoom,
          pitch: 60, bearing: 0, maxPitch: MAX_PITCH_3D, maxZoom: MAX_ZOOM_3D, attributionControl: false,
          locale: { 'NavigationControl.ZoomIn': 'Näher heran', 'NavigationControl.ZoomOut': 'Weiter weg',
                    'NavigationControl.ResetBearing': 'Nach Norden ausrichten' }
        });
        map3d.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
        map3d.addControl(new CameraControl(), 'bottom-right');
        // Rundflug stoppt, sobald man die Karte selbst anfasst
        ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach(t => map3d.getCanvasContainer().addEventListener(t, () => stopOrbit(), { passive: true }));
        map3d.on('rotate', updateCompass);
        map3d.on('pitch', updateCompass);
        // OpenFreeMap/OSM-Hinweis bringt die Vektorquelle selbst mit; Esri und Gelände hier ergänzen
        map3d.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: [ATTR_ESRI, ATTR_TERRAIN] }), 'bottom-left');
        map3d.once('load', () => {
          map3dLoaded = true;
          // eingeklappt starten (Knopf "i" klappt auf)
          const a = el.querySelector('.maplibregl-ctrl-attrib');
          if (a) a.classList.remove('maplibregl-compact-show');
          // falls sich die 2D-Karte während des Ladens bewegt hat (z.B. Vorschau zoomt auf die Orte)
          if (is3d) sync3dFrom2d(false);
        });
        map3d.on('moveend', () => {
          if (syncing || !is3d || orbiting) return;
          const cc = map3d.getCenter();
          syncing = true;
          map.setView([cc.lat, cc.lng], Math.round(map3d.getZoom() + 1), { animate: false });
          syncing = false;
        });
        // Standort wählen (Formular) funktioniert auch in 3D
        map3d.on('click', (e) => {
          if (typeof pickingMode !== 'undefined' && pickingMode) {
            map.fire('click', { latlng: L.latLng(e.lngLat.lat, e.lngLat.lng) });
          }
        });
        map3d.on('error', (e) => { if (e && e.error) console.warn('3D-Karte:', e.error.message || e.error); });
        const gl = map3d.getCanvas();
        gl.addEventListener('webglcontextlost', () => {
          tell('Die 3D-Ansicht wurde vom Browser beendet. Zurück zur normalen Karte.');
          setView(view2d);
        });
      } else {
        map3d.setStyle(style, { diff: false });
        map3d.resize();
        map3d.jumpTo({ center: camera.center, zoom: camera.zoom, pitch: Math.max(map3d.getPitch(), 45) });
      }
    } catch (err) {
      console.warn('3D nicht möglich:', err);
      document.body.classList.remove('map-3d');
      is3d = false;
      if (map3d) { try { map3d.remove(); } catch (e) {} map3d = null; }
      tell('3D wird von diesem Gerät nicht unterstützt (WebGL). Die normale Karte bleibt aktiv.');
      setActiveButtons();
      return false;
    }
    render3dMarkers(true);
    clearInterval(poll3d);
    poll3d = setInterval(() => { if (is3d) render3dMarkers(false); }, 1200);
    if (!sessionStorage.getItem('lp-3d-hint')) {
      try { sessionStorage.setItem('lp-3d-hint', '1'); } catch (e) {}
      tell(matchMedia('(hover: none)').matches
        ? '3D: Mit zwei Fingern neigen und drehen'
        : '3D: Rechte Maustaste (oder Strg + Ziehen) zum Neigen und Drehen');
    }
    return true;
  }

  function leave3d() {
    if (!is3d) return;
    stopOrbit();
    is3d = false;
    clearInterval(poll3d);
    document.body.classList.remove('map-3d');
    if (map3d) {
      const cc = map3d.getCenter();
      syncing = true;
      map.setView([cc.lat, cc.lng], Math.round(map3d.getZoom() + 1), { animate: false });
      syncing = false;
    }
    setTimeout(() => map.invalidateSize(), 0);
  }

  // Bewegungen der (unsichtbaren) 2D-Karte – z.B. Stadtsuche, Klick in der Liste – auch in 3D zeigen
  const origFlyTo = map.flyTo;
  map.flyTo = function (latlng, zoom, options) {
    if (is3d) return origFlyTo.call(this, latlng, zoom, Object.assign({}, options, { animate: false }));
    return origFlyTo.apply(this, arguments);
  };
  function sync3dFrom2d(animate) {
    if (!map3d) return;
    const c = map.getCenter();
    const z = map.getZoom() - 1;
    const cc = map3d.getCenter();
    if (Math.abs(cc.lat - c.lat) < 1e-6 && Math.abs(cc.lng - c.lng) < 1e-6 && Math.abs(map3d.getZoom() - z) < 0.5) return;
    syncing = true;
    if (!animate || !map3d.loaded()) {
      map3d.jumpTo({ center: [c.lng, c.lat], zoom: z });
      syncing = false;
      return;
    }
    map3d.once('moveend', () => { syncing = false; });
    map3d.flyTo({ center: [c.lng, c.lat], zoom: z, duration: 1200, essential: true });
    setTimeout(() => { syncing = false; }, 1600);
  }
  map.on('moveend', () => {
    if (!is3d || syncing || !map3d) return;
    sync3dFrom2d(true);
  });

  // ═════════ ANSICHT WECHSELN ═════════
  function setActiveButtons() {
    const cur = is3d ? '3d' : view2d;
    [['btnStreet', 'street'], ['btnSatellite', 'satellite'], ['btn3d', '3d']].forEach(([id, v]) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.classList.toggle('active', v === cur);
      b.setAttribute('aria-pressed', v === cur ? 'true' : 'false');
    });
    // Kompakt-Menü (kleine Bildschirme): gleiche Auswahl im Optionen-Menü + aktuelle Ansicht am Knopf
    document.querySelectorAll('#mapOptPanel [data-view]').forEach(b => {
      const on = b.dataset.view === cur;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const curEl = document.getElementById('mapOptCur');
    if (curEl) curEl.textContent = VIEW_LABELS[cur] || '';
  }

  async function setView(name) {
    if (!VIEWS.includes(name)) return;
    if (!inited) { settings.view = name; if (name !== '3d') view2d = name; saveSettings(); return; }
    if (name === '3d') {
      if (is3d) return;
      settings.view = '3d'; saveSettings();
      setActiveButtons();
      const ok = await enter3d();
      if (!ok) { settings.view = view2d; saveSettings(); }
      setActiveButtons();
      updateOptionsUi();
      return;
    }
    const changed2d = name !== view2d || !(glLayer || rasterLayer);
    view2d = name;
    settings.view = name; saveSettings();
    leave3d();
    setActiveButtons();
    updateOptionsUi();
    if (changed2d) await apply2d();
  }

  function refreshStyles() {
    apply2d();
    if (is3d && map3d) {
      buildSatelliteStyle({ terrain: true }).then(st => { if (map3d) map3d.setStyle(st, { diff: false }); })
        .catch(err => console.warn(err));
    }
  }

  // ═════════ OPTIONEN-MENÜ ═════════
  // Knopf mit Beschriftung "Sprache". Reicht der Platz in der Kopfzeile nicht, zuerst nur Symbol,
  // dann wandern auch Karte/Satellit/3D in dieses Menü (Knopf zeigt dann die aktuelle Ansicht).
  const ICO_LAYERS = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>';
  function buildOptionsMenu() {
    const host = document.getElementById('mapOptions');
    if (!host || host.dataset.built) return;
    host.dataset.built = '1';
    host.innerHTML = `
      <button type="button" class="map-opt-btn" id="mapOptBtn" aria-haspopup="true" aria-expanded="false"
        aria-controls="mapOptPanel" title="Sprache der Karte, Namen und Gebäude in 3D">
        ${ICO_LAYERS}
        <span class="map-opt-label">Sprache</span>
        <span class="map-opt-cur" id="mapOptCur"></span>
        <svg class="ic map-opt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        <span class="sr-only map-opt-sr">Kartenoptionen</span>
      </button>
      <div class="map-opt-panel" id="mapOptPanel" role="dialog" aria-label="Kartenoptionen" hidden>
        <div class="map-opt-views">
          <div class="map-opt-title">Ansicht</div>
          <div class="map-opt-seg" role="radiogroup" aria-label="Kartenansicht">
            ${VIEWS.map(v => `<button type="button" role="radio" data-view="${v}">${VIEW_LABELS[v]}</button>`).join('')}
          </div>
        </div>
        <div class="map-opt-title">Sprache der Karte</div>
        <div class="map-opt-seg" role="radiogroup" aria-label="Sprache der Karte">
          ${Object.keys(LANGS).map(k => `<button type="button" role="radio" data-lang="${k}">${LANGS[k]}</button>`).join('')}
        </div>
        <p class="map-opt-hint">Original = Namen in der Landessprache</p>
        <label class="map-opt-toggle">
          <input type="checkbox" id="mapOptLabels" />
          <span class="map-opt-switch" aria-hidden="true"></span>
          <span>Namen anzeigen</span>
        </label>
        <p class="map-opt-hint">Länder, Städte und Orte auf Karte und Satellitenbild</p>
        <label class="map-opt-toggle">
          <input type="checkbox" id="mapOptBuildings" />
          <span class="map-opt-switch" aria-hidden="true"></span>
          <span>Gebäude in 3D</span>
        </label>
        <p class="map-opt-hint">Nur in der 3D-Ansicht: einfache Blöcke aus OpenStreetMap-Umrissen. Keine echten 3D-Modelle – Häuser im Satellitenbild bleiben flach.</p>
        <p class="map-opt-note" id="mapOptNote" hidden></p>
      </div>`;
    const btn = document.getElementById('mapOptBtn');
    const panel = document.getElementById('mapOptPanel');
    const open = (yes) => {
      panel.hidden = !yes;
      btn.setAttribute('aria-expanded', yes ? 'true' : 'false');
      btn.classList.toggle('active', yes);
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); open(panel.hidden); });
    document.addEventListener('click', (e) => { if (!panel.hidden && !e.target.closest('#mapOptions')) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); } });
    panel.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
    panel.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { open(false); setView(b.dataset.view); }));
    document.getElementById('mapOptLabels').addEventListener('change', (e) => setLabels(e.target.checked));
    document.getElementById('mapOptBuildings').addEventListener('change', (e) => setBuildings(e.target.checked));
    updateOptionsUi();
    setActiveButtons();
  }

  function updateOptionsUi() {
    const panel = document.getElementById('mapOptPanel');
    if (!panel) return;
    panel.querySelectorAll('[data-lang]').forEach(b => {
      const on = b.dataset.lang === settings.lang;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.disabled = !glReady;
    });
    const cb = document.getElementById('mapOptLabels');
    cb.checked = settings.labels;
    cb.disabled = !glReady;
    const bb = document.getElementById('mapOptBuildings');
    bb.checked = settings.buildings;
    bb.disabled = !glReady;
    const note = document.getElementById('mapOptNote');
    note.hidden = glReady;
    note.textContent = glReady ? '' : 'In diesem Browser nicht verfügbar (WebGL fehlt) – es wird die einfache Karte gezeigt.';
  }

  function setLang(lang) {
    if (!LANGS[lang] || lang === settings.lang) return;
    settings.lang = lang; saveSettings();
    updateOptionsUi();
    refreshStyles();
  }
  function setLabels(on) {
    on = !!on;
    if (on === settings.labels) return;
    settings.labels = on; saveSettings();
    updateOptionsUi();
    refreshStyles();
  }
  function setBuildings(on) {
    on = !!on;
    if (on === settings.buildings) return;
    settings.buildings = on; saveSettings();
    updateOptionsUi();
    if (!map3d) return;                                      // gilt beim ersten Öffnen von 3D
    if (!map3d.isStyleLoaded()) {                            // Stil lädt noch → neu aufbauen
      if (is3d) buildSatelliteStyle({ terrain: true }).then(st => { if (map3d) map3d.setStyle(st, { diff: false }); }).catch(err => console.warn(err));
      return;
    }
    try {
      if (!on && map3d.getLayer('lp-buildings-3d')) map3d.removeLayer('lp-buildings-3d');
      if (on && !map3d.getLayer('lp-buildings-3d')) {
        const firstLabel = (map3d.getStyle().layers || []).find(l => l.type === 'symbol');
        map3d.addLayer(buildingsLayer(), firstLabel ? firstLabel.id : undefined);
      }
    } catch (err) { console.warn(err); refreshStyles(); }
    if (on && is3d && map3d.getZoom() < 15) tell('Gebäude erscheinen beim Heranzoomen (ab Straßen-Ebene).');
  }

  // ── Platz in der Kopfzeile prüfen: 0 = alles mit Text, 1 = Sprache nur Symbol, 2 = alles im Menü ──
  let fitLevel = -1, fitBusy = false, fitRaf = 0;
  function rectsOverlap(a, b) { return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; }
  function headerFits(ctrls) {
    const header = ctrls.closest('.app-header');
    if (ctrls.scrollWidth > ctrls.clientWidth + 1) return false;
    if (header && header.scrollWidth > header.clientWidth + 1) return false;
    const search = ctrls.querySelector('.city-search-wrap');
    if (search && search.getBoundingClientRect().width < 190) return false;   // Suche braucht Platz
    // nichts darf sich mit den Knöpfen rechts oder dem Logo überschneiden
    const parts = [ctrls.querySelector('.map-switcher'), document.getElementById('mapOptions')]
      .filter(el => el && el.offsetParent !== null).map(el => el.getBoundingClientRect());
    const others = header ? [...header.children].filter(el => el !== ctrls && el.offsetParent !== null) : [];
    for (const o of others) {
      const r = o.getBoundingClientRect();
      if (!r.width) continue;
      if (parts.some(p => rectsOverlap(p, r))) return false;
    }
    const vw = document.documentElement.clientWidth;
    return parts.every(p => p.right <= vw + 0.5 && p.left >= -0.5);
  }
  function fitHeader() {
    const ctrls = document.querySelector('.app-header .header-controls');
    if (!ctrls || fitBusy || !ctrls.getBoundingClientRect().width) return;
    fitBusy = true;
    let lvl = 0;
    for (; lvl <= 2; lvl++) {
      ctrls.classList.toggle('mo-l1', lvl === 1);
      ctrls.classList.toggle('mo-l2', lvl === 2);
      if (lvl === 2 || headerFits(ctrls)) break;
    }
    if (lvl !== fitLevel) {
      fitLevel = lvl;
      const btn = document.getElementById('mapOptBtn');
      if (btn) {
        btn.title = lvl === 2 ? 'Kartenansicht, Sprache, Namen und Gebäude in 3D' : 'Sprache der Karte, Namen und Gebäude in 3D';
        const sr = btn.querySelector('.map-opt-sr');
        if (sr) sr.textContent = lvl === 2 ? 'Kartenansicht und Optionen' : 'Kartenoptionen';
      }
    }
    fitBusy = false;
  }
  function scheduleFit() { clearTimeout(fitRaf); fitRaf = setTimeout(fitHeader, 40); }

  // ═════════ START ═════════
  function appVisible() {
    const w = document.getElementById('appWrapper');
    return !!w && w.style.display !== 'none' && w.offsetParent !== null;
  }

  function init() {
    if (inited) return;
    inited = true;
    glReady = !!(window.maplibregl && L.maplibreGL) && webglSupported();
    buildOptionsMenu();
    setActiveButtons();
    watchDetailPanel();
    apply2d();
    // Kopfzeile: Platz für die Kartenknöpfe prüfen (auch wenn sich Knöpfe rechts ändern, z. B. nach Login)
    const header = document.querySelector('.app-header');
    if (header && window.ResizeObserver) new ResizeObserver(scheduleFit).observe(header);
    const right = header && header.querySelector('.header-right');
    if (right && window.ResizeObserver) new ResizeObserver(scheduleFit).observe(right);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit);
    scheduleFit();
    if (settings.view === '3d') {
      if (appVisible()) setView('3d');
      else {
        // 3D erst starten, wenn die Karte sichtbar ist (sonst hat der Container keine Größe)
        const onView = (e) => {
          if (e.detail && e.detail.view === 'app') {
            window.removeEventListener('lp:view', onView);
            setTimeout(() => { if (settings.view === '3d' && !is3d) setView('3d'); }, 80);
          }
        };
        window.addEventListener('lp:view', onView);
      }
    }
  }

  // Ereignisse anderer Programmteile
  window.addEventListener('lp:theme', () => { if (inited) refreshStyles(); });
  window.addEventListener('lp:filter-change', () => render3dMarkers(true));
  window.addEventListener('lp:places-loaded', () => render3dMarkers(true));
  window.addEventListener('lp:own-places-visible', () => render3dMarkers(true));   // Clan-Karte
  window.addEventListener('lp:auth', scheduleFit);
  window.addEventListener('lp:view', (e) => {
    if (e.detail && e.detail.view === 'app' && is3d && map3d) setTimeout(() => { map3d.resize(); render3dMarkers(true); }, 60);
    scheduleFit();
  });
  window.addEventListener('resize', () => { if (map3d && is3d) map3d.resize(); scheduleFit(); });

  window.MapLayers = {
    setView,
    getView: () => (is3d ? '3d' : view2d),
    setLang, setLabels, setBuildings,
    view3dAt,                                   // (lat, lng, { orbit=true, zoom }) → Ort in 3D zeigen
    startOrbit, stopOrbit,
    getSettings: () => Object.assign({}, settings),
    refresh3d: () => render3dMarkers(true),
    get3dMap: () => map3d,
    get2dGlMap: () => (glLayer ? glLayer.getMaplibreMap() : null)
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
