'use strict';
// ── KARTENANSICHTEN: Karte / Satellit, Kartensprache, Namen ein/aus ──
// Wird direkt nach js/app.js geladen. app.js erzeugt `map` (Leaflet) und `clusterGroup`;
// die globale Funktion switchLayer(name) in app.js leitet hierher weiter.
//
// Technik:
//  • Karte und Satellit: MapLibre GL als Leaflet-Ebene (Plugin @maplibre/maplibre-gl-leaflet).
//    Straßenkarte = Vektor-Stil von OpenFreeMap (frei, ohne Key). Satellit = Esri World Imagery
//    plus nur die Beschriftungs-/Grenz-Ebenen des OpenFreeMap-Stils darüber.
//    Sprache: text-field der Beschriftungs-Ebenen auf name:de / name:en / name umstellen.
//    Namen aus: Beschriftungs-Ebenen weglassen.
//  • Ohne WebGL oder wenn die Bibliotheken nicht laden: einfache Leaflet-Kacheln
//    (OSM / Esri), Sprache und Namen sind dann nicht umschaltbar.
// Die MapLibre-Skripte werden mit `defer` geladen (MAP-LIBS-Bereich im <head>) und stehen
// erst ab DOMContentLoaded bereit – deshalb startet init() erst dann.
// (Die frühere 3D-Ansicht wurde in Update 4 entfernt.)

(function () {
  const STORE_KEY = 'lp-map-settings';
  const OFM_STYLES = 'https://tiles.openfreemap.org/styles/';
  const ESRI_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const ATTR_OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const ATTR_OFM = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ' + ATTR_OSM;
  const ATTR_ESRI = 'Satellit © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics';

  // Esri World Imagery liefert in Mitteleuropa bis Stufe 19 überall echte Bilder (geprüft 04.12.2026:
  // Wien/Essen/München/Waldviertel; ab 20 teils nur "Map data not yet available"-Kacheln).
  // Darüber wird das Bild von Stufe 19 vergrößert (Overzoom) – unscharf, aber man kommt näher ran.
  const ESRI_MAX_ZOOM = 19;

  const VIEWS = ['street', 'satellite'];
  const LANGS = { de: 'Deutsch', en: 'Englisch', orig: 'Original' };

  // ── Einstellungen (localStorage) ──
  const settings = { view: 'street', lang: 'de', labels: true };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (VIEWS.includes(saved.view)) settings.view = saved.view;   // alte Einstellung '3d' fällt auf Karte zurück
    if (LANGS[saved.lang]) settings.lang = saved.lang;
    if (typeof saved.labels === 'boolean') settings.labels = saved.labels;
  } catch (e) { /* kaputte Einstellungen ignorieren */ }
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  const isLight = () => document.documentElement.dataset.theme === 'light';

  let inited = false;
  let glReady = false;          // MapLibre + Plugin + WebGL vorhanden
  let curView = settings.view;  // aktuelle Ansicht: 'street' | 'satellite'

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

  // Beschriftung + Grenzen für den Satelliten (aus "liberty", für Luftbild umgefärbt)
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
  function esriLayer(forDark) {
    return { id: 'esri-imagery', type: 'raster', source: 'esri',
             paint: forDark ? { 'raster-brightness-max': 0.85, 'raster-saturation': -0.08 } : {} };
  }

  async function buildSatelliteStyle() {
    const ov = await overlayParts();
    return {
      version: 8, glyphs: ov.glyphs, sprite: ov.sprite,
      sources: { esri: esriSource(), openmaptiles: ov.omt },
      layers: [esriLayer(!isLight())].concat(settings.labels ? ov.layers : [])
    };
  }

  // ═════════ KARTE (Leaflet + MapLibre-Ebene) ═════════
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
    const kind = curView;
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

  // ═════════ ANSICHT WECHSELN ═════════
  function setActiveButtons() {
    // Umschalter in der Kopfzeile + Auswahl im „Mehr“-Menü (js/header.js): data-view="street|satellite"
    document.querySelectorAll('[data-view]').forEach(b => {
      const on = b.dataset.view === curView;
      b.classList.toggle('active', on);
      if (b.getAttribute('role') === 'radio') b.setAttribute('aria-checked', on ? 'true' : 'false');
      else b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  async function setView(name) {
    if (!VIEWS.includes(name)) return;
    const changed = name !== curView || !(glLayer || rasterLayer);
    curView = name;
    settings.view = name; saveSettings();
    setActiveButtons();
    if (!inited) return;
    if (changed) await apply2d();
  }

  function refreshStyles() { apply2d(); }

  // ═════════ KARTENSPRACHE-MENÜ ═════════
  // Knopf „Kartensprache“ (Beschriftung auf breiten Bildschirmen, sonst nur Symbol mit Titel).
  // Das Fenster enthält Sprache + „Namen anzeigen“. Auf dem Handy öffnet es das „Mehr“-Menü
  // (js/header.js) über MapLayers.openOptions().
  const ICO_LANG = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
  let optOpen = () => {};
  function buildOptionsMenu() {
    const host = document.getElementById('mapOptions');
    if (!host || host.dataset.built) return;
    host.dataset.built = '1';
    host.innerHTML = `
      <button type="button" class="btn btn-ghost hd-btn hd-lbl-1500 map-opt-btn" id="mapOptBtn" aria-haspopup="true" aria-expanded="false"
        aria-controls="mapOptPanel" aria-label="Kartensprache" title="Kartensprache">
        ${ICO_LANG}
        <span class="btn-label map-opt-label">Kartensprache</span>
      </button>
      <div class="map-opt-panel" id="mapOptPanel" role="dialog" aria-label="Kartensprache" hidden>
        <div class="map-opt-title">Kartensprache</div>
        <div class="map-opt-seg" role="radiogroup" aria-label="Kartensprache">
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
    optOpen = open;
    btn.addEventListener('click', (e) => { e.stopPropagation(); open(panel.hidden); });
    document.addEventListener('click', (e) => { if (!panel.hidden && !e.target.closest('#mapOptions')) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { open(false); if (btn.offsetParent) btn.focus(); } });
    panel.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
    document.getElementById('mapOptLabels').addEventListener('change', (e) => setLabels(e.target.checked));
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
  function init() {
    if (inited) return;
    inited = true;
    glReady = !!(window.maplibregl && L.maplibreGL) && webglSupported();
    buildOptionsMenu();
    setActiveButtons();
    apply2d();
  }

  // Ereignisse anderer Programmteile
  window.addEventListener('lp:theme', () => { if (inited) refreshStyles(); });
  window.addEventListener('lp:view', (e) => {
    if (e.detail && e.detail.view === 'app') setTimeout(resizeGl, 60);
  });
  window.addEventListener('resize', () => setTimeout(resizeGl, 60));

  window.MapLayers = {
    setView,
    getView: () => curView,
    setLang, setLabels,
    openOptions: () => { const b = document.getElementById('mapOptBtn'); if (b) b.click(); },
    closeOptions: () => optOpen(false),
    getSettings: () => Object.assign({}, settings),
    get2dGlMap: () => (glLayer ? glLayer.getMaplibreMap() : null)
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
