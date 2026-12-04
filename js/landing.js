'use strict';
// ── LOBBY / STARTSEITE ──
// Läuft nach auth.js. Baut die Hero-Karte (eigene Leaflet-Instanz, nicht die App-Karte),
// Scroll-Animationen, die klebende Leiste und das sanfte Scrollen zu den Abschnitten.

(function () {
  const landing = document.getElementById('landing');
  if (!landing) return;

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero = landing.querySelector('.lp-hero');
  const topbar = document.getElementById('lpTopbar');
  let heroMap = null;
  let heroTiles = null;
  let heroBounds = null;
  let ticking = false;     // für die Scroll-Leiste
  let resizeTimer = null;

  // ── Hell/Dunkel ──
  const TILE_URLS = {
    dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    light: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  };
  function currentTheme() {
    const t = (typeof window.getTheme === 'function' && window.getTheme()) || document.documentElement.dataset.theme;
    return t === 'light' ? 'light' : 'dark';
  }
  function tileUrl(theme) { return TILE_URLS[theme] || TILE_URLS.dark; }
  function makeTiles(theme) {
    return L.tileLayer(tileUrl(theme), {
      maxZoom: 16,
      attribution: 'Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS user community',
    });
  }
  function applyTheme(theme) {
    if (!heroMap || !heroTiles) return; // Karte noch nicht gebaut → nimmt beim Bauen das aktuelle Thema
    const t = theme === 'light' ? 'light' : 'dark';
    if (heroTiles._url === tileUrl(t)) return;
    // Nicht setUrl() benutzen: Leaflet rechnet beim Neuzeichnen dann mit krummer Zoomstufe
    // (zoomSnap: 0) und baut ungültige Kachel-Adressen. Darum Ebene austauschen.
    const old = heroTiles;
    heroTiles = makeTiles(t).addTo(heroMap);
    heroTiles.once('load', () => { if (heroMap.hasLayer(old)) heroMap.removeLayer(old); });
    setTimeout(() => { if (heroMap.hasLayer(old)) heroMap.removeLayer(old); }, 4000); // falls 'load' ausbleibt
  }
  window.addEventListener('lp:theme', e => {
    applyTheme(e.detail && e.detail.theme ? e.detail.theme : currentTheme());
  });

  // ── Hero-Karte ──
  // Wird erst gebaut, wenn die Lobby wirklich sichtbar ist (sonst hat der Container Größe 0).
  function initHeroMap() {
    if (heroMap || typeof L === 'undefined') return;
    const el = document.getElementById('lpHeroMap');
    if (!el) return;

    heroMap = L.map(el, {
      zoomControl: false,
      attributionControl: false, // Quellenangabe steht sichtbar unten rechts im Hero
      dragging: false,
      touchZoom: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      tap: false,
      zoomSnap: 0,
      fadeAnimation: true,
      zoomAnimation: false,
      markerZoomAnimation: false,
      inertia: false,
    });

    // Grundkarte von Esri (gleicher Anbieter wie das Satellitenbild der App):
    // dunkel = World Dark Gray Base, hell = World Light Gray Base (folgt dem Hell/Dunkel-Modus).
    // Hinweis: CARTO dark_all liefert inzwischen nur noch Kacheln mit "API KEY REQUIRED".
    heroTiles = makeTiles(currentTheme()).addTo(heroMap);

    const demo = (typeof DEMO_PLACES !== 'undefined' && Array.isArray(DEMO_PLACES)) ? DEMO_PLACES : [];
    const pts = demo.map(p => [p.lat, p.lng]);

    // Leuchtende Marker (rein dekorativ, nicht anklickbar)
    demo.forEach((p, i) => {
      const icon = L.divIcon({
        className: '',
        html: `<div class="lp-glow${p.status === 'wishlist' ? ' is-wish' : ''}" style="--lp-pd:${(i * 0.37) % 3.2}s"></div>`,
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });
      L.marker([p.lat, p.lng], { icon, interactive: false, keyboard: false }).addTo(heroMap);
    });

    // Eine gestrichelte „Route“ zwischen zwei Beispielorten als Andeutung des Routenplaners
    const a = demo.find(p => p.id === 'demo_1');
    const b = demo.find(p => p.id === 'demo_9');
    if (a && b) {
      const mid = [(a.lat + b.lat) / 2 + 0.35, (a.lng + b.lng) / 2];
      // Farbe kommt aus dem CSS (.lp-hero-route → var(--lp-gold))
      L.polyline([[a.lat, a.lng], mid, [b.lat, b.lng]], {
        weight: 2, opacity: 0.55, interactive: false, smoothFactor: 1, className: 'lp-hero-route',
      }).addTo(heroMap);
    }

    heroBounds = pts.length ? L.latLngBounds(pts) : L.latLngBounds([[47.3, 5.9], [55, 15]]);
    fitHero();
  }

  // Karte so ausrichten, dass die Beispielorte im sichtbaren Bereich liegen.
  // Der Karten-Container ist größer als der Hero (wegen der Drift), daher großzügiges Padding.
  function fitHero() {
    if (!heroMap) return;
    heroMap.invalidateSize(false);
    const size = heroMap.getSize();
    if (!size.x || !size.y) return;
    const padX = Math.round(size.x * 0.18);
    const padY = Math.round(size.y * 0.16);
    heroMap.fitBounds(heroBounds, { padding: [padY, padX], animate: false });
  }

  // ── Sichtbarkeit der Lobby ──
  function onShow() {
    landing.classList.remove('lp-paused');
    // showView() hat #landing schon eingeblendet → Größe ist jetzt messbar
    if (!heroMap) initHeroMap();
    else { applyTheme(currentTheme()); fitHero(); }
    updateTopbar();
  }
  function onHide() {
    landing.classList.add('lp-paused');
  }

  window.addEventListener('lp:view', e => {
    if (e.detail && e.detail.view === 'landing') onShow();
    else onHide();
  });

  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (heroMap && landing.style.display !== 'none') fitHero();
    }, 200);
  });

  // ── Klebende Leiste: dunkel hinterlegen, sobald gescrollt wird ──
  function updateTopbar() {
    ticking = false;
    if (topbar) topbar.classList.toggle('is-scrolled', landing.scrollTop > 24);
  }
  landing.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(updateTopbar); }
  }, { passive: true });

  // ── Sanftes Scrollen zu Abschnitten (ohne #hash in der Adresszeile) ──
  landing.addEventListener('click', e => {
    const link = e.target.closest('a[data-lp-scroll]');
    if (!link) return;
    const id = (link.getAttribute('href') || '').slice(1);
    const target = id && document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    if (id === 'lp-top') landing.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    else target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  });

  // ── Scroll-Animationen ──
  if (!reduceMotion && 'IntersectionObserver' in window) {
    landing.classList.add('lp-anim');
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { root: landing, rootMargin: '0px 0px -8% 0px', threshold: 0 });
    landing.querySelectorAll('.lp-reveal').forEach(el => io.observe(el));
  }

  // Hero-Animationen anhalten, wenn der Hero aus dem Bild gescrollt ist (spart Akku)
  if (hero && 'IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      entries.forEach(entry => hero.classList.toggle('lp-offscreen', !entry.isIntersecting));
    }, { root: landing, threshold: 0 }).observe(hero);
  }

  // Startzustand: Lobby evtl. schon sichtbar, bevor dieses Skript lief (auth.js entscheidet das)
  if (document.body.classList.contains('view-landing') && landing.style.display !== 'none') onShow();
  else landing.classList.add('lp-paused');
})();
