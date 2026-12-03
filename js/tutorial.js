'use strict';
// ── TUTORIAL ──
// Schritt-für-Schritt-Erklärung aller Funktionen.
// Das komplette DOM wird beim ersten Öffnen per JavaScript erzeugt (index.html bleibt unverändert).
// Bereitgestellt: openTutorial(), closeTutorial()
// Benutzt (falls vorhanden): openAuth(), openMap(), window._currentUser, Body-Klasse view-app

(function () {
  // ════════════════════ ILLUSTRATIONEN (Inline-SVG/HTML, keine Bilder) ════════════════════

  // Kartenhintergrund (Straßen, Fluss, Parks) – für Schritt 3 und 7
  const MAP_BG = `
    <svg viewBox="0 0 300 240" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="300" height="240" class="f-panel"/>
      <ellipse cx="60" cy="190" rx="70" ry="40" class="f-green" opacity=".10"/>
      <ellipse cx="250" cy="70" rx="60" ry="34" class="f-green" opacity=".08"/>
      <path d="M-10 150 C 60 120, 90 190, 160 160 S 260 110, 320 140" class="s-blue" stroke-width="12" opacity=".28" stroke-linecap="round"/>
      <g class="s-border" stroke-width="7" stroke-linecap="round">
        <path d="M-10 70 L 320 100"/><path d="M110 -10 L 140 250"/><path d="M200 -10 C 190 80, 230 150, 210 250"/>
      </g>
      <g class="s-border" stroke-width="2.5" opacity=".8">
        <path d="M-10 30 L 320 50"/><path d="M40 -10 L 60 250"/><path d="M-10 215 L 320 200"/><path d="M260 -10 L 275 250"/>
      </g>
    </svg>`;

  // Kartenpin-Form (SVG)
  const pinPath = 'M0 -24 C -10 -24 -16 -16 -16 -9 C -16 2 0 14 0 14 C 0 14 16 2 16 -9 C 16 -16 10 -24 0 -24 Z';

  const ILL = {
    welcome: `
      <div class="lpt-ill lpt-ill-welcome">
        <svg viewBox="0 0 300 230" width="300" height="230" aria-hidden="true">
          <circle cx="232" cy="52" r="56" class="f-accent" opacity=".07"/>
          <circle cx="232" cy="52" r="24" class="f-accent" opacity=".9"/>
          <circle cx="223" cy="46" r="24" class="f-bg" opacity=".55"/>
          <g class="f-accent" opacity=".6"><circle cx="40" cy="30" r="1.4"/><circle cx="92" cy="18" r="1"/><circle cx="160" cy="34" r="1.2"/><circle cx="276" cy="110" r="1"/><circle cx="20" cy="96" r="1"/></g>
          <rect x="0" y="186" width="300" height="44" class="f-panel"/>
          <path d="M0 186 L300 186" class="s-border" stroke-width="2"/>
          <!-- Fabrikhalle mit Sägezahndach -->
          <path d="M30 186 V122 L62 100 V122 L94 100 V122 L126 100 V122 L158 100 V186 Z" class="f-surface" stroke-width="2" style="stroke:var(--border)"/>
          <!-- Schornstein, oben abgebrochen -->
          <path d="M166 186 V66 L172 60 L178 68 L184 62 V186 Z" class="f-surface" style="stroke:var(--border)" stroke-width="2"/>
          <g class="f-border"><rect x="166" y="80" width="18" height="3"/><rect x="166" y="96" width="18" height="3"/></g>
          <!-- Turmhaus mit kaputtem Dach -->
          <path d="M190 186 V132 L206 120 L218 128 L224 118 L250 134 V186 Z" class="f-surface" style="stroke:var(--border)" stroke-width="2"/>
          <!-- Fenster -->
          <g>
            <rect x="42"  y="132" width="16" height="20" class="f-accent lpt-flicker"/>
            <rect x="74"  y="132" width="16" height="20" class="f-bg"/>
            <rect x="106" y="132" width="16" height="20" class="f-bg"/>
            <path d="M106 132 h16 v20 l-6 -8 l-4 5 l-6 -9 z" class="f-accent" opacity=".35"/>
            <rect x="138" y="132" width="12" height="20" class="f-bg"/>
            <rect x="42"  y="160" width="16" height="16" class="f-bg"/>
            <rect x="74"  y="160" width="16" height="26" class="f-bg"/>
            <rect x="106" y="160" width="16" height="16" class="f-accent" opacity=".25"/>
            <rect x="200" y="144" width="12" height="16" class="f-bg"/>
            <rect x="226" y="144" width="12" height="16" class="f-accent" opacity=".5"/>
            <rect x="212" y="166" width="16" height="20" class="f-bg"/>
          </g>
          <!-- Efeu -->
          <path d="M30 186 C 34 170, 26 160, 32 146 S 30 128, 36 120" class="s-green" stroke-width="2.5" stroke-linecap="round" opacity=".8"/>
          <path d="M250 186 C 246 172, 254 162, 248 150" class="s-green" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>
          <!-- Pins -->
          <g class="lpt-bob" ><g transform="translate(78 78)"><path d="${pinPath}" class="f-green"/><circle cy="-9" r="6" class="f-bg"/></g></g>
          <g class="lpt-bob d2"><g transform="translate(220 104)"><path d="${pinPath}" class="f-blue"/><circle cy="-9" r="6" class="f-bg"/></g></g>
          <g class="lpt-bob d3"><g transform="translate(140 64) scale(1.2)"><path d="${pinPath}" class="f-accent2"/><circle cy="-9" r="6" class="f-bg"/></g></g>
        </svg>
        <div class="lpt-word">LOST<span>PLACES</span></div>
      </div>`,

    account: `
      <div class="lpt-ill lpt-ill-account">
        <div class="lpt-mock lpt-login">
          <div class="lpt-h">LOST<span>PLACES</span></div>
          <div class="lpt-label">Benutzername</div>
          <div class="lpt-field">tim_privat<i class="lpt-caret"></i></div>
          <div class="lpt-label">Passwort</div>
          <div class="lpt-field">••••••••</div>
          <div class="lpt-mbtn">Anmelden</div>
        </div>
        <div class="lpt-acc a1">👤 <b>tim_privat</b></div>
        <div class="lpt-acc a2">👥 <b>tim_und_freunde</b></div>
      </div>`,

    map: `
      <div class="lpt-ill lpt-ill-map">
        <div class="lpt-mapbox">
          ${MAP_BG}
          <div class="lpt-pin v" style="left:62px; top:120px"><span class="lpt-pin-head"><span>🏭</span></span><i class="lpt-fav">★</i></div>
          <div class="lpt-pin w" style="left:236px; top:150px"><span class="lpt-pin-head"><span>🏥</span></span></div>
          <div class="lpt-pin v" style="left:150px; top:196px"><span class="lpt-pin-head"><span>⛪</span></span></div>
          <div class="lpt-cluster lpt-pulse" style="left:172px; top:104px">3</div>
          <div class="lpt-search">🔍 Ruhrgeb<i class="lpt-caret"></i></div>
          <div class="lpt-sugg"><div>Ruhrgebiet, Deutschland</div><div>Ruhr, Nordrhein-Westfalen</div></div>
          <div class="lpt-switch"><span class="lpt-chip on">Karte</span><span class="lpt-chip">Satellit</span></div>
          <div class="lpt-zoom"><span>+</span><span>−</span></div>
        </div>
      </div>`,

    form: `
      <div class="lpt-ill lpt-ill-form">
        <div class="lpt-mock lpt-form">
          <div class="lpt-h">Neuen Ort eintragen</div>
          <div class="lpt-label">Name des Ortes *</div>
          <div class="lpt-field" style="margin-bottom:8px">Alte Spinnerei<i class="lpt-caret"></i></div>
          <div class="lpt-row">
            <span class="lpt-cat on">🏭</span><span class="lpt-cat">🏥</span><span class="lpt-cat">🏰</span><span class="lpt-cat">🏨</span><span class="lpt-cat">⛪</span><span class="lpt-cat">🪖</span><span class="lpt-cat">🚉</span><span class="lpt-cat">…</span>
          </div>
          <div class="lpt-row">
            <span class="lpt-chip lpt-status on-g">✓ Bereits besucht</span><span class="lpt-chip lpt-status">★ Möchte ich</span>
          </div>
          <div class="lpt-row" style="align-items:center">
            <span class="lpt-label" style="margin:0 4px 0 0">Schwierigkeit</span>
            <span class="lpt-chip lpt-diff on">1</span><span class="lpt-chip lpt-diff on">2</span><span class="lpt-chip lpt-diff on">3</span><span class="lpt-chip lpt-diff">4</span><span class="lpt-chip lpt-diff">5</span>
          </div>
          <div class="lpt-row" style="margin:0">
            <span class="lpt-pick">📍 Auf Karte auswählen</span><span class="lpt-photo">📷</span><span class="lpt-photo" style="color:var(--gold)">★</span>
          </div>
        </div>
        <div class="lpt-pin v lpt-bob lpt-dropping" style="position:absolute"><span class="lpt-pin-head"><span>🏭</span></span></div>
      </div>`,

    list: `
      <div class="lpt-ill lpt-ill-list">
        <div class="lpt-mock lpt-side">
          <div class="lpt-side-head">
            <div class="lpt-filters">
              <span class="lpt-chip">Alle</span><span class="lpt-chip on-g">Besucht</span><span class="lpt-chip">Merkliste</span><span class="lpt-chip">★ Favoriten</span><span class="lpt-chip">Keine</span>
            </div>
            <div class="lpt-field" style="color:var(--muted)">Orte durchsuchen…</div>
          </div>
          <div class="lpt-sec"><span class="lpt-dot g"></span>Besucht (1)</div>
          <div class="lpt-item on"><div class="lpt-item-n">🏭 Alte Spinnerei <i>★</i></div><span class="lpt-tag g">✓ Besucht — Fabrik</span></div>
          <div class="lpt-sec"><span class="lpt-dot b"></span>Möchte ich besuchen (1)</div>
          <div class="lpt-item"><div class="lpt-item-n">🪖 Bunkeranlage Nord</div><span class="lpt-tag b">★ Merkliste — Militär</span></div>
        </div>
      </div>`,

    detail: `
      <div class="lpt-ill lpt-ill-detail">
        <div class="lpt-mock lpt-det">
          <div class="lpt-det-head"><span>Details</span><span>✕</span></div>
          <div class="lpt-det-body">
            <div class="lpt-det-name">🏭 Alte Spinnerei <i>★ Favorit</i></div>
            <div class="lpt-det-meta">51.45000, 7.10000 · Schwierigkeit ●●○○○</div>
            <div class="lpt-danger">⚠️ Lose Bodenplatten</div>
            <div class="lpt-photos"><div class="lpt-ph p1"></div><div class="lpt-ph p2"></div><div class="lpt-ph p3"></div></div>
            <div class="lpt-actions"><span class="lpt-edit">✎ Bearbeiten</span><span class="lpt-del">🗑 Löschen</span></div>
          </div>
        </div>
        <div class="lpt-light"></div>
      </div>`,

    route: `
      <div class="lpt-ill lpt-ill-route">
        <div class="lpt-mapbox">
          ${MAP_BG}
          <svg viewBox="0 0 300 150" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
            <path class="lpt-routeline" d="M34 118 C 80 120, 90 60, 140 70 S 220 40, 252 36"/>
            <circle cx="34" cy="118" r="7" class="f-bg"/><circle cx="34" cy="118" r="4.5" class="f-accent"/>
          </svg>
          <div class="lpt-pin h" style="left:252px; top:36px"><span class="lpt-pin-head"><span>🏰</span></span></div>
        </div>
        <div class="lpt-mock lpt-rcard">
          <div class="lpt-rtitle">🚗 Routenplaner</div>
          <div class="lpt-rrow"><div class="lpt-field">Köln<i class="lpt-caret"></i></div><span class="lpt-mbtn" style="padding:7px 10px">Los</span></div>
          <div class="lpt-res">
            <div><div class="lpt-dur">🚗 1h 25min</div><div class="lpt-dist">112.4 km · Auto</div></div>
            <span class="lpt-gm">In Google Maps öffnen ↗</span>
          </div>
        </div>
      </div>`,

    safety: `
      <div class="lpt-ill lpt-ill-safety">
        <div class="lpt-grid">
          <div class="lpt-tile warn"><span>🚫</span><em>Oft verboten</em></div>
          <div class="lpt-tile"><span>📷</span><em>Nur Fotos</em></div>
          <div class="lpt-tile"><span>🤲</span><em>Nichts zerstören</em></div>
          <div class="lpt-tile"><span>👥</span><em>Nie allein</em></div>
          <div class="lpt-tile warn"><span>⚠️</span><em>Gefahren</em></div>
          <div class="lpt-tile"><span>🤫</span><em>Geheim halten</em></div>
        </div>
      </div>`,

    go: `
      <div class="lpt-ill lpt-ill-go">
        <div class="lpt-ring r3"></div><div class="lpt-ring r2"></div><div class="lpt-ring r1"></div>
        <div class="lpt-pin v lpt-bob"    style="left:40px;  top:64px"><span class="lpt-pin-head"><span>🏰</span></span></div>
        <div class="lpt-pin w lpt-bob d2" style="left:262px; top:84px"><span class="lpt-pin-head"><span>🚉</span></span></div>
        <div class="lpt-pin v lpt-bob d3" style="left:232px; top:206px"><span class="lpt-pin-head"><span>🏚</span></span></div>
        <div class="lpt-pin w lpt-bob"    style="left:66px;  top:196px"><span class="lpt-pin-head"><span>🎢</span></span></div>
        <svg class="lpt-bigpin lpt-bob d2" viewBox="-18 -26 36 42" aria-hidden="true">
          <path d="${pinPath}" class="f-accent"/><circle cy="-9" r="6.5" class="f-bg"/><circle cy="-9" r="3" class="f-accent2"/>
        </svg>
      </div>`,
  };

  // ════════════════════ TEXTE DER SCHRITTE ════════════════════
  const ui = t => `<span class="lpt-ui">${t}</span>`;
  const li = (icon, html) => `<li><span class="lpt-ic" aria-hidden="true">${icon}</span><span>${html}</span></li>`;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const STEPS = [
    {
      key: 'Willkommen', ill: 'welcome',
      title: 'Willkommen bei Lostplaces',
      html: () => `
        <p>Lostplaces ist deine Karte für verlassene Orte: alte Fabriken, Krankenhäuser, Schlösser, Bunker und vieles mehr.
        Du trägst Orte ein, die du schon besucht hast oder noch besuchen möchtest.</p>
        <ul class="lpt-list">
          ${li('🗺️', 'Alle deine Orte auf einer Karte – auch als Luftbild.')}
          ${li('📷', 'Zu jedem Ort Fotos, Notizen, Zustand und Gefahrenhinweise.')}
          ${li('🚗', 'Fahrzeit und Route zum Ort mit einem Klick.')}
        </ul>
        <p class="lpt-note">In ein paar kurzen Schritten zeigen wir dir alles.
        <span class="lpt-hide-touch">Blättern geht auch mit den Pfeiltasten ← →.</span>
        Auf dem Handy kannst du wischen.</p>`,
    },
    {
      key: 'Account', ill: 'account',
      title: 'Anmelden – ganz ohne E-Mail',
      html: () => `
        <p>Du brauchst nur einen <b>Benutzernamen</b> und ein <b>Passwort mit mindestens 6 Zeichen</b>.
        Eine E-Mail-Adresse ist nicht nötig.</p>
        <ul class="lpt-list">
          ${li('👤', 'Du kannst mehrere Accounts haben – zum Beispiel einen nur für dich und einen, den du mit Freunden teilst.')}
          ${li('👥', 'Geteilter Account: Wer die Zugangsdaten kennt, sieht dieselben Orte und kann sie auch bearbeiten.')}
          ${li('🔒', 'Jeder Account sieht nur seine eigenen Orte.')}
          ${li('👀', `Ohne Account kannst du die Karte mit <b>Beispiel-Orten</b> ansehen. Eigene Orte speichern geht erst nach dem ${ui('Anmelden')}.`)}
        </ul>`,
    },
    {
      key: 'Karte', ill: 'map',
      title: 'Die Karte erkunden',
      html: () => `
        <p>Oben in der Leiste suchst du nach einer <b>Stadt oder einem Ort</b>. Schon beim Tippen erscheinen Vorschläge –
        mit Enter springst du zum ersten Treffer.</p>
        <ul class="lpt-list">
          ${li('🛰️', `${ui('Karte')} / ${ui('Satellit')} schaltet zwischen Straßenkarte und Luftbild um.`)}
          ${li('🔍', `Zoomen mit dem Mausrad, mit zwei Fingern oder mit ${ui('+')} ${ui('−')} unten rechts.`)}
          ${li('🔢', 'Liegen Orte nah beieinander, werden sie zu einem <b>goldenen Kreis mit Zahl</b> zusammengefasst. Ein Klick darauf zoomt hinein.')}
          ${li('🏭', 'Jede Stecknadel zeigt das Symbol der Kategorie: <span class="lpt-dot g"></span> grün = besucht, <span class="lpt-dot b"></span> blau = Merkliste. Ein kleiner goldener <b>Stern</b> = Favorit.')}
        </ul>`,
    },
    {
      key: 'Ort eintragen', ill: 'form',
      title: 'Einen Ort eintragen',
      html: () => `
        <p>Klick oben rechts auf ${ui('+ Ort hinzufügen')}. Pflicht sind nur der <b>Name</b> und der <b>Standort</b>.</p>
        <ul class="lpt-list">
          ${li('📍', `Standort: Koordinaten eintippen (Breitengrad / Längengrad) – oder ${ui('Auf Karte auswählen')} und dann auf die Karte klicken. Esc bricht ab.`)}
          ${li('🏷️', `Kategorie wählen (10 Stück, z. B. Fabrik, Krankenhaus, Bunker) und den Status: ${ui('Bereits besucht')} oder ${ui('Möchte ich besuchen')}.`)}
          ${li('📊', 'Schwierigkeit von 1 bis 5, Zustand des Gebäudes, Gefahrenhinweise und Besuchsdatum.')}
          ${li('⭐', 'Als Favorit markieren, Notizen schreiben und Fotos hochladen – auch mehrere auf einmal.')}
          ${li('💾', `${ui('Speichern')} – der Ort ist sofort in deinem Account gespeichert.`)}
        </ul>`,
    },
    {
      key: 'Liste & Filter', ill: 'list',
      title: 'Orte finden und filtern',
      html: () => `
        <p>In der Seitenleiste links stehen alle deine Orte, aufgeteilt in <b>Besucht</b> und <b>Möchte ich besuchen</b>.
        Auf dem Handy öffnest du die Liste mit dem Knopf ${ui('☰')} oben links.</p>
        <ul class="lpt-list">
          ${li('🎨', '<span class="lpt-dot g"></span> <b>Grün</b> = schon besucht, <span class="lpt-dot b"></span> <b>Blau</b> = Merkliste (möchte ich besuchen).')}
          ${li('🎛️', `Die Filter ${ui('Alle')} ${ui('Besucht')} ${ui('Merkliste')} ${ui('★ Favoriten')} ${ui('Keine')} bestimmen, welche Orte auf der Karte zu sehen sind. „Keine“ blendet alle aus.`)}
          ${li('🔎', `Das Feld ${ui('Orte durchsuchen…')} durchsucht die Liste nach Name und Kategorie.`)}
          ${li('👆', 'Ein Klick auf einen Eintrag öffnet seine Details.')}
        </ul>`,
    },
    {
      key: 'Details', ill: 'detail',
      title: 'Details, Fotos & Bearbeiten',
      html: () => `
        <p>Klick auf einen Ort in der Karte oder in der Liste: Die Karte fliegt hin, seine Stecknadel wird <b>rot</b>
        und rechts öffnet sich die Detailansicht.</p>
        <ul class="lpt-list">
          ${li('📋', 'Du siehst Koordinaten, Schwierigkeit, Zustand, Datum, Gefahren und Notizen.')}
          ${li('🖼️', 'Klick auf ein Foto zeigt es groß. Noch ein Klick oder Esc schließt es wieder.')}
          ${li('✏️', `${ui('Bearbeiten')} öffnet das Formular mit allen Angaben.`)}
          ${li('🗑️', `${ui('Löschen')} löscht den Ort – erst nach einer Sicherheitsfrage. Gelöscht ist dann wirklich weg.`)}
        </ul>`,
    },
    {
      key: 'Routenplaner', ill: 'route',
      title: 'Hinkommen mit dem Routenplaner',
      html: () => `
        <p>Ganz unten in der Detailansicht eines Ortes findest du den <b>Routenplaner</b>.</p>
        <ul class="lpt-list">
          ${li('✍️', `Startpunkt eintippen, z. B. eine Stadt oder Adresse – dann ${ui('Los')} oder Enter.`)}
          ${li('⏱️', 'Du bekommst die ungefähre <b>Fahrzeit</b> und <b>Entfernung</b> mit dem Auto.')}
          ${li('↗️', `${ui('In Google Maps öffnen ↗')} startet dieselbe Route in Google Maps – praktisch zum Navigieren unterwegs.`)}
        </ul>`,
    },
    {
      key: 'Sicherheit', ill: 'safety',
      title: 'Sicher unterwegs – unsere Regeln',
      html: () => `
        <p>Lostplaces sind spannend, aber nicht ungefährlich. Bitte halte dich an diese Regeln:</p>
        <ul class="lpt-list lpt-rules">
          ${li('🚫', 'Betreten ist oft <b>verboten</b>. Achte auf Schilder und frag im Zweifel den Eigentümer.')}
          ${li('🤲', 'Nichts mitnehmen, nichts zerstören, nichts beschmieren. Nur Fotos machen.')}
          ${li('👥', '<b>Nie allein</b> gehen und jemandem sagen, wo du bist. Handy laden, Taschenlampe mitnehmen.')}
          ${li('⚠️', 'Auf Gefahren achten: morsche Böden, Einsturzgefahr, Glasscherben, Schimmel. Feste Schuhe tragen.')}
          ${li('🤫', 'Standorte <b>nicht öffentlich teilen</b> – so bleiben die Orte geschützt.')}
        </ul>`,
    },
    {
      key: 'Los geht\'s', ill: 'go',
      title: 'Bereit für dein erstes Abenteuer?',
      html: () => {
        const user = window._currentUser;
        const inApp = document.body.classList.contains('view-app');
        if (user) {
          return `
            <p>Du bist angemeldet als <b>${esc(user.username || '')}</b>. Trag jetzt deinen ersten Ort ein
            oder stöbere in deiner Karte.</p>
            <div class="lpt-cta">
              <button type="button" class="lpt-btn lpt-btn-primary" data-lpt-action="map">${inApp ? 'Los geht’s' : 'Zur Karte'} →</button>
            </div>
            <p class="lpt-note">Dieses Tutorial findest du jederzeit wieder über den Knopf ${ui('Tutorial')} oben.</p>`;
        }
        return `
          <p>Schau dir zuerst die Karte mit Beispiel-Orten an – oder erstelle direkt einen Account
          und trag deinen ersten eigenen Ort ein.</p>
          <div class="lpt-cta">
            <button type="button" class="lpt-btn lpt-btn-primary" data-lpt-action="map">🗺️ Karte ansehen</button>
            <button type="button" class="lpt-btn" data-lpt-action="register">Account erstellen</button>
          </div>
          <p><button type="button" class="lpt-link" data-lpt-action="login">Schon einen Account? Anmelden</button></p>
          <p class="lpt-note">Dieses Tutorial findest du jederzeit wieder über den Knopf ${ui('Tutorial')} oben.</p>`;
      },
    },
  ];

  // ════════════════════ ZUSTAND ════════════════════
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  let root = null, dialog = null, els = {};
  let current = 0;
  let isOpen = false;
  let lastFocus = null;
  let closeTimer = null;
  let touch = null;

  // ════════════════════ DOM AUFBAUEN (einmalig) ════════════════════
  function build() {
    root = document.createElement('div');
    root.id = 'lpTutorial';
    root.className = 'lpt-root';
    root.hidden = true;
    root.innerHTML = `
      <div class="lpt-backdrop" data-lpt-close></div>
      <div class="lpt-dialog" role="dialog" aria-modal="true" aria-labelledby="lptTitle" aria-describedby="lptText" tabindex="-1">
        <div class="lpt-head">
          <div class="lpt-progress" role="group" aria-label="Schritte">
            ${STEPS.map((s, i) => `<button type="button" class="lpt-seg" data-lpt-step="${i}" aria-label="Schritt ${i + 1}: ${esc(s.key)}"></button>`).join('')}
          </div>
          <button type="button" class="lpt-x" data-lpt-close aria-label="Tutorial schließen">✕</button>
        </div>
        <div class="lpt-stage" aria-hidden="true">
          <div class="lpt-num"></div>
          <div class="lpt-ill-slot"></div>
        </div>
        <div class="lpt-content">
          <div class="lpt-content-inner">
            <div class="lpt-kicker"></div>
            <h2 class="lpt-title" id="lptTitle" tabindex="-1"></h2>
            <div class="lpt-text" id="lptText"></div>
          </div>
        </div>
        <div class="lpt-foot">
          <span class="lpt-count" aria-live="polite"></span>
          <button type="button" class="lpt-link lpt-skip" data-lpt-close>Überspringen</button>
          <button type="button" class="lpt-btn lpt-prev" data-lpt-prev aria-label="Zurück">←<span class="lpt-prev-label"> Zurück</span></button>
          <button type="button" class="lpt-btn lpt-btn-primary lpt-next" data-lpt-next></button>
        </div>
      </div>`;
    document.body.appendChild(root);

    dialog = root.querySelector('.lpt-dialog');
    els = {
      segs: Array.from(root.querySelectorAll('.lpt-seg')),
      num: root.querySelector('.lpt-num'),
      slot: root.querySelector('.lpt-ill-slot'),
      content: root.querySelector('.lpt-content'),
      kicker: root.querySelector('.lpt-kicker'),
      title: root.querySelector('.lpt-title'),
      text: root.querySelector('.lpt-text'),
      count: root.querySelector('.lpt-count'),
      skip: root.querySelector('.lpt-skip'),
      prev: root.querySelector('.lpt-prev'),
      next: root.querySelector('.lpt-next'),
    };

    // Klicks (Delegation)
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-lpt-close],[data-lpt-prev],[data-lpt-next],[data-lpt-step],[data-lpt-action]');
      if (!t || !root.contains(t)) return;
      if (t.hasAttribute('data-lpt-close')) closeTutorial();
      else if (t.hasAttribute('data-lpt-prev')) go(current - 1);
      else if (t.hasAttribute('data-lpt-next')) { if (current === STEPS.length - 1) closeTutorial(); else go(current + 1); }
      else if (t.hasAttribute('data-lpt-step')) go(parseInt(t.getAttribute('data-lpt-step'), 10));
      else if (t.hasAttribute('data-lpt-action')) runAction(t.getAttribute('data-lpt-action'));
    });

    // Wischen (Handy)
    dialog.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) { touch = null; return; }
      touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }, { passive: true });
    dialog.addEventListener('touchend', e => {
      if (!touch) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - touch.x, dy = p.clientY - touch.y;
      const fast = Date.now() - touch.t < 800;
      touch = null;
      if (fast && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx < 0 && current < STEPS.length - 1) go(current + 1);
        else if (dx > 0 && current > 0) go(current - 1);
      }
    }, { passive: true });
  }

  // ════════════════════ SCHRITT ANZEIGEN ════════════════════
  function render(dir) {
    const s = STEPS[current];
    const n = STEPS.length;
    const two = x => String(x).padStart(2, '0');

    els.num.textContent = two(current + 1);
    els.slot.innerHTML = ILL[s.ill] || '';
    els.kicker.textContent = `${two(current + 1)} · ${s.key}`;
    els.title.textContent = s.title;
    els.text.innerHTML = s.html();
    els.count.innerHTML = `Schritt <b>${current + 1}</b> von ${n}`;
    els.content.scrollTop = 0;

    els.segs.forEach((b, i) => {
      b.classList.toggle('lpt-current', i === current);
      b.classList.toggle('lpt-done', i < current);
      if (i === current) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });

    const first = current === 0, last = current === n - 1;
    // Fokus nicht verlieren, wenn der Zurück-Knopf gleich deaktiviert wird
    if (first && document.activeElement === els.prev) els.next.focus();
    els.prev.disabled = first;
    els.next.textContent = last ? 'Fertig ✓' : 'Weiter →';
    els.skip.hidden = last;
    if (last && document.activeElement === els.skip) els.next.focus();

    // sanfter Übergang (bei "Bewegung reduzieren" aus)
    dialog.classList.remove('lpt-go-next', 'lpt-go-prev');
    if (dir && !reduceMotion.matches) {
      void dialog.offsetWidth; // Animation neu starten
      dialog.classList.add(dir > 0 ? 'lpt-go-next' : 'lpt-go-prev');
    }
  }

  function go(i) {
    if (!isOpen || i < 0 || i >= STEPS.length || i === current) return;
    const dir = i > current ? 1 : -1;
    current = i;
    render(dir);
  }

  // ════════════════════ AKTIONEN (letzter Schritt) ════════════════════
  function runAction(action) {
    closeTutorial({ restoreFocus: false });
    if (action === 'map') {
      // Eingeloggt und schon auf der Karte → nur schließen (kein Neuladen nötig)
      if (window._currentUser && document.body.classList.contains('view-app')) return restoreFocusTo(lastFocus);
      if (typeof openMap === 'function') openMap();
    } else if (action === 'register' || action === 'login') {
      if (typeof openAuth === 'function') openAuth(action);
    }
  }

  // ════════════════════ TASTATUR + FOKUS ════════════════════
  function focusables() {
    return Array.from(dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter(el => !el.disabled && !el.hidden && el.offsetParent !== null);
  }

  function onKey(e) {
    if (!isOpen) return;
    const k = e.key;
    if (k === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      closeTutorial();
    } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
      e.preventDefault(); e.stopPropagation();
      go(current + (k === 'ArrowRight' ? 1 : -1));
    } else if (k === 'Home' || k === 'End') {
      e.preventDefault(); e.stopPropagation();
      go(k === 'Home' ? 0 : STEPS.length - 1);
    } else if (k === 'Tab') {
      e.stopPropagation();
      const list = focusables();
      if (!list.length) { e.preventDefault(); dialog.focus(); return; }
      const firstEl = list[0], lastEl = list[list.length - 1];
      const a = document.activeElement;
      const inside = dialog.contains(a);
      if (e.shiftKey && (!inside || a === firstEl || a === dialog || a === els.title)) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && (!inside || a === lastEl)) { e.preventDefault(); firstEl.focus(); }
    }
  }

  // Fokus bleibt im Dialog, auch wenn er per Klick o. ä. rausrutscht
  function onFocusIn(e) {
    if (isOpen && root && !root.contains(e.target)) {
      e.stopPropagation();
      dialog.focus();
    }
  }

  function restoreFocusTo(el) {
    if (el && typeof el.focus === 'function' && document.contains(el) && el.offsetParent !== null) {
      try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
    }
  }

  // ════════════════════ ÖFFNEN / SCHLIESSEN ════════════════════
  function openTutorial() {
    if (!root) build();
    clearTimeout(closeTimer);
    if (!isOpen) {
      const a = document.activeElement;
      lastFocus = a && a !== document.body && !(root && root.contains(a)) ? a : null;
    }
    isOpen = true;
    current = 0;           // immer bei Schritt 1 beginnen
    render(0);
    root.hidden = false;
    void root.offsetWidth; // damit die Einblend-Animation startet
    root.classList.add('lpt-open');
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocusIn, true);
    // Fokus in den Dialog (Screenreader lesen Titel + Text vor)
    dialog.focus({ preventScroll: true });
  }

  function closeTutorial(opts) {
    if (!root || !isOpen) return;
    const restore = !(opts && opts.restoreFocus === false);
    isOpen = false;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocusIn, true);
    root.classList.remove('lpt-open');
    const finish = () => { if (!isOpen) root.hidden = true; };
    if (reduceMotion.matches) finish();
    else closeTimer = setTimeout(finish, 320);
    if (restore) restoreFocusTo(lastFocus);
  }

  window.openTutorial = openTutorial;
  window.closeTutorial = closeTutorial;
})();
