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

  const VIEWS = ['street', 'satellite', '3d'];
  const LANGS = { de: 'Deutsch', en: 'Englisch', orig: 'Original' };

  // ── Einstellungen (localStorage) ──
  const settings = { view: 'street', lang: 'de', labels: true };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (VIEWS.includes(saved.view)) settings.view = saved.view;
    if (LANGS[saved.lang]) settings.lang = saved.lang;
    if (typeof saved.labels === 'boolean') settings.labels = saved.labels;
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
    return { type: 'raster', tiles: [ESRI_URL], tileSize: 256, maxzoom: 19 };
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
      layers: [esriLayer(!isLight() && !opts.terrain)].concat(settings.labels ? ov.layers : [])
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
    return placesList().map(p => [p.id, p.lat, p.lng, p.status, p.fav ? 1 : 0, p.category, p.name,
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
          pitch: 60, bearing: 0, maxPitch: 80, attributionControl: false
        });
        map3d.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
        // OpenFreeMap/OSM-Hinweis bringt die Vektorquelle selbst mit; Esri und Gelände hier ergänzen
        map3d.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: [ATTR_ESRI, ATTR_TERRAIN] }), 'bottom-left');
        map3d.once('load', () => {
          // eingeklappt starten (Knopf "i" klappt auf)
          const a = el.querySelector('.maplibregl-ctrl-attrib');
          if (a) a.classList.remove('maplibregl-compact-show');
          // falls sich die 2D-Karte während des Ladens bewegt hat (z.B. Vorschau zoomt auf die Orte)
          if (is3d) sync3dFrom2d(false);
        });
        map3d.on('moveend', () => {
          if (syncing || !is3d) return;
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
  function buildOptionsMenu() {
    const host = document.getElementById('mapOptions');
    if (!host || host.dataset.built) return;
    host.dataset.built = '1';
    host.innerHTML = `
      <button type="button" class="map-opt-btn" id="mapOptBtn" aria-haspopup="true" aria-expanded="false"
        aria-controls="mapOptPanel" title="Kartenoptionen">
        <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>
        <span class="sr-only">Kartenoptionen</span>
      </button>
      <div class="map-opt-panel" id="mapOptPanel" role="dialog" aria-label="Kartenoptionen" hidden>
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
    document.getElementById('mapOptLabels').addEventListener('change', (e) => setLabels(e.target.checked));
    updateOptionsUi();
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
    apply2d();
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
  window.addEventListener('lp:view', (e) => {
    if (e.detail && e.detail.view === 'app' && is3d && map3d) setTimeout(() => { map3d.resize(); render3dMarkers(true); }, 60);
  });
  window.addEventListener('resize', () => { if (map3d && is3d) map3d.resize(); });

  window.MapLayers = {
    setView,
    getView: () => (is3d ? '3d' : view2d),
    setLang, setLabels,
    getSettings: () => Object.assign({}, settings),
    refresh3d: () => render3dMarkers(true),
    get3dMap: () => map3d,
    get2dGlMap: () => (glLayer ? glLayer.getMaplibreMap() : null)
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
