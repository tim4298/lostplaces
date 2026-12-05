'use strict';
// ── TUTORIAL ──
// Schritt-für-Schritt-Erklärung aller Funktionen.
// Das komplette DOM wird beim ersten Öffnen per JavaScript erzeugt (index.html bleibt unverändert).
// Bereitgestellt: openTutorial(), closeTutorial()
// Benutzt (falls vorhanden): openAuth(), openMap(), window._currentUser, Body-Klasse view-app

(function () {
  // ════════════════════ ILLUSTRATIONEN (Inline-SVG/HTML, keine Bilder) ════════════════════

  // Kartenhintergrund (Straßen, Fluss, Parks) – für Karte, Suche und Route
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

  // Kleine Strich-Symbole (wie in der App)
  const ICO = {
    funnel: '<svg class="lpt-svgi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5z"/></svg>',
    layers: '<svg class="lpt-svgi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    sun: '<svg class="lpt-svgi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg class="lpt-svgi" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    search: '<svg class="lpt-svgi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>',
  };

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
          <div class="lpt-field">markus_privat<i class="lpt-caret"></i></div>
          <div class="lpt-label">Passwort</div>
          <div class="lpt-field">••••••••</div>
          <div class="lpt-mbtn">Anmelden</div>
        </div>
        <div class="lpt-acc a1">👤 <b>markus_privat</b></div>
        <div class="lpt-acc a2">🛡️ Clan <b>Ruhrpott-Crew</b></div>
      </div>`,

    map: `
      <div class="lpt-ill lpt-ill-map">
        <div class="lpt-mapbox">
          ${MAP_BG}
          <div class="lpt-pin v" style="left:56px; top:96px"><span class="lpt-pin-head"><span>🏭</span></span><i class="lpt-fav">★</i></div>
          <div class="lpt-pin w" style="left:92px; top:196px"><span class="lpt-pin-head"><span>🏥</span></span></div>
          <div class="lpt-pin v" style="left:186px; top:206px"><span class="lpt-pin-head"><span>⛪</span></span></div>
          <div class="lpt-cluster lpt-pulse" style="left:150px; top:150px">3</div>
          <div class="lpt-switch"><span class="lpt-chip on">Karte</span><span class="lpt-chip">Satellit</span></div>
          <div class="lpt-layers">${ICO.layers}</div>
          <div class="lpt-opts">
            <div class="lpt-label">Kartensprache</div>
            <div class="lpt-seg3"><span class="on">Deutsch</span><span>Englisch</span><span>Original</span></div>
            <div class="lpt-toggle-row">Namen anzeigen <i class="lpt-toggle on"></i></div>
          </div>
          <div class="lpt-zoom"><span>+</span><span>−</span></div>
        </div>
      </div>`,

    search: `
      <div class="lpt-ill lpt-ill-search">
        <div class="lpt-mapbox">
          ${MAP_BG}
          <div class="lpt-pin h lpt-bob" style="left:206px; top:178px"><span class="lpt-pin-head"><span>📍</span></span></div>
        </div>
        <div class="lpt-mock lpt-sbox">
          <div class="lpt-sfield">${ICO.search}<span>51°27'00"N 7°06'00"E</span><i class="lpt-caret"></i></div>
          <div class="lpt-sres">
            <div class="on"><span>🧭</span><b>51.45000, 7.10000</b><em>Koordinaten</em></div>
            <div><span>🏭</span><b>Alte Spinnerei</b><em>dein Ort</em></div>
            <div><span>🌍</span><b>Essen, Deutschland</b><em>Ort</em></div>
          </div>
        </div>
        <div class="lpt-fmt f1">51.45, 7.10</div>
        <div class="lpt-fmt f2">maps.google.com/…</div>
      </div>`,

    form: `
      <div class="lpt-ill lpt-ill-form">
        <div class="lpt-mock lpt-form">
          <div class="lpt-h">Neuen Ort eintragen</div>
          <div class="lpt-label"><b>1</b> Name &amp; Kategorie</div>
          <div class="lpt-field" style="margin-bottom:5px">Alte Spinnerei</div>
          <div class="lpt-row">
            <span class="lpt-cat on">🏭</span><span class="lpt-cat">🏥</span><span class="lpt-cat">🏰</span><span class="lpt-cat">🏨</span><span class="lpt-cat">⛪</span><span class="lpt-cat">🪖</span><span class="lpt-cat">🚉</span><span class="lpt-cat">🏗️</span>
          </div>
          <div class="lpt-label"><b>2</b> Standort</div>
          <div class="lpt-row">
            <div class="lpt-field lpt-grow">51.45000, 7.10000<i class="lpt-caret"></i></div><span class="lpt-pick">📍 Karte</span>
          </div>
          <div class="lpt-label">Begleitung</div>
          <div class="lpt-row">
            <span class="lpt-chip lpt-status">Alleine</span><span class="lpt-chip lpt-status on-g">Mit Freunden</span>
          </div>
          <div class="lpt-row" style="margin:0">
            <div class="lpt-field lpt-grow" style="color:var(--muted)">lena, jonas</div><span class="lpt-share">🛡️ Im Clan teilen <i class="lpt-toggle on"></i></span>
          </div>
        </div>
      </div>`,

    list: `
      <div class="lpt-ill lpt-ill-list">
        <div class="lpt-mock lpt-side">
          <div class="lpt-side-head">
            <div class="lpt-filters">
              <span class="lpt-chip">Alle</span><span class="lpt-chip">Keine</span><span class="lpt-chip on lpt-fbtn">${ICO.funnel} Filter <i>2</i></span>
            </div>
            <div class="lpt-count-row">2 von 9 Orten</div>
          </div>
          <div class="lpt-item on"><div class="lpt-item-n">🏭 Alte Spinnerei <i>★</i></div><span class="lpt-tag g">✓ Besucht — Fabrik</span></div>
          <div class="lpt-item"><div class="lpt-item-n">🏰 Schloss Nebelstein <i>★</i></div><span class="lpt-tag g">✓ Besucht — Schloss</span></div>
          <div class="lpt-item"><div class="lpt-item-n">🏨 Grandhotel Seeblick</div><span class="lpt-tag g">✓ Besucht — Hotel</span></div>
        </div>
        <div class="lpt-mock lpt-fmenu">
          <div class="lpt-ck on"><i></i>Besucht</div>
          <div class="lpt-ck"><i></i>Merkliste</div>
          <div class="lpt-ck on"><i></i>★ Favoriten</div>
          <div class="lpt-fsep"></div>
          <div class="lpt-dd">Kategorie <span>▾</span></div>
          <div class="lpt-dd">Schwierigkeit <span>▾</span></div>
          <div class="lpt-ck"><i></i>mit Fotos</div>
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
            <div class="lpt-rhere">🧭 Route hierher planen</div>
            <div class="lpt-actions"><span class="lpt-edit">✎ Bearbeiten</span><span class="lpt-del">🗑 Löschen</span></div>
          </div>
        </div>
        <div class="lpt-light"></div>
      </div>`,

    route: `
      <div class="lpt-ill lpt-ill-route">
        <div class="lpt-mapbox">
          ${MAP_BG}
          <svg viewBox="0 0 300 130" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
            <path class="lpt-routeline" d="M30 104 C 70 106, 80 70, 118 66 S 190 74, 210 48 S 250 22, 268 26"/>
            <circle cx="30" cy="104" r="7" class="f-bg"/><circle cx="30" cy="104" r="4.5" class="f-accent"/>
          </svg>
          <div class="lpt-pin v" style="left:118px; top:66px"><span class="lpt-pin-head"><span>🏭</span></span></div>
          <div class="lpt-pin h" style="left:268px; top:26px"><span class="lpt-pin-head"><span>🏰</span></span></div>
        </div>
        <div class="lpt-mock lpt-rcard">
          <div class="lpt-rstop"><i class="a">A</i><div class="lpt-field">Köln</div></div>
          <div class="lpt-rstop"><i class="m"></i><div class="lpt-field">🏭 Alte Spinnerei</div></div>
          <div class="lpt-rstop"><i class="b">B</i><div class="lpt-field">🏰 Schloss Nebelstein</div></div>
          <div class="lpt-radd">+ Zwischenstopp</div>
          <div class="lpt-res">
            <div><span class="lpt-dur">2h 10min</span> <span class="lpt-dist">· 168 km</span></div>
            <span class="lpt-gm">Google Maps ↗</span>
          </div>
        </div>
      </div>`,

    clans: `
      <div class="lpt-ill lpt-ill-clans">
        <div class="lpt-mock lpt-chat">
          <div class="lpt-chat-head">🛡️ <b>Ruhrpott-Crew</b><span>4 Mitglieder</span></div>
          <div class="lpt-chat-body">
            <div class="lpt-msg"><em>lena</em>Wie wär’s mit dem hier?</div>
            <div class="lpt-shared">🏥 <b>Sanatorium am Waldrand</b></div>
            <div class="lpt-poll">
              <div class="lpt-poll-q">Sollen wir dort hin?</div>
              <div class="lpt-bar yes"><span style="width:75%"></span><em>Ja · 3</em></div>
              <div class="lpt-bar no"><span style="width:25%"></span><em>Nein · 1</em></div>
            </div>
            <div class="lpt-decide">👑 markus: Kommt auf „Wollen wir hin“ ✓</div>
          </div>
        </div>
        <div class="lpt-roles">
          <span title="Anführer">👑</span><span title="Vize-Anführer">⭐</span><span>👤</span><span>👤</span>
        </div>
      </div>`,

    theme: `
      <div class="lpt-ill lpt-ill-theme">
        <div class="lpt-tw dark">
          <div class="lpt-tw-bar"><b>LOST<span>PLACES</span></b><i class="lpt-tw-btn">${ICO.moon}</i></div>
          <div class="lpt-tw-map"><i class="p1"></i><i class="p2"></i><i class="p3"></i></div>
        </div>
        <div class="lpt-tw light">
          <div class="lpt-tw-bar"><b>LOST<span>PLACES</span></b><i class="lpt-tw-btn">${ICO.sun}</i></div>
          <div class="lpt-tw-map"><i class="p1"></i><i class="p2"></i><i class="p3"></i></div>
        </div>
        <div class="lpt-tswitch"><span class="m">${ICO.moon}</span><span class="s">${ICO.sun}</span><i></i></div>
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
        <div class="lpt-pin v lpt-bob d3" style="left:232px; top:206px"><span class="lpt-pin-head"><span>🏗️</span></span></div>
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
          ${li('🗺️', 'Alle deine Orte auf einer Karte – als Straßenkarte oder Satellitenbild.')}
          ${li('📷', 'Zu jedem Ort Fotos, Notizen, Zustand und Gefahrenhinweise.')}
          ${li('🚗', 'Routen mit Zwischenstopps planen – mit Fahrzeit und Strecke.')}
          ${li('🛡️', 'Mit Freunden im <b>Clan</b> Orte teilen, chatten und abstimmen.')}
          ${li('📅', 'Im <b>Kalender</b> siehst du besuchte und geplante Orte und Routen.')}
          ${li('📬', 'In der <b>Inbox</b> landen Nachrichten, Clan-Einladungen und geteilte Orte.')}
        </ul>
        <p class="lpt-note">In ein paar kurzen Schritten zeigen wir dir alles.
        <span class="lpt-hide-touch">Blättern geht auch mit den Pfeiltasten ← →.</span>
        Auf dem Handy kannst du wischen.</p>`,
    },
    {
      key: 'Account', ill: 'account',
      title: 'Anmelden – ganz ohne E-Mail',
      html: () => `
        <p>Du brauchst nur einen <b>Benutzernamen</b> (z.&nbsp;B. <b>markus</b>) und ein <b>Passwort mit mindestens 6 Zeichen</b>.
        Eine E-Mail-Adresse ist nicht nötig.</p>
        <ul class="lpt-list">
          ${li('🔒', 'Deine Orte sind privat: Jeder Account sieht nur seine eigenen Orte.')}
          ${li('🛡️', 'Mit Freunden unterwegs? Gründet einen <b>Clan</b> – jeder behält seinen eigenen Account. Mehr dazu im Schritt „Clans“.')}
          ${li('👤', 'Du kannst auch mehrere eigene Accounts anlegen, jeder mit seiner eigenen Karte.')}
          ${li('👀', `Ohne Account kannst du die Karte mit <b>Beispiel-Orten</b> ansehen. Eigene Orte speichern geht erst nach dem ${ui('Anmelden')}.`)}
        </ul>`,
    },
    {
      key: 'Karte', ill: 'map',
      title: 'Die Karte erkunden',
      html: () => `
        <p>Oben schaltest du die Ansicht um: ${ui('Karte')} ${ui('Satellit')}.</p>
        <ul class="lpt-list">
          ${li('🛰️', '<b>Karte</b> = Straßenkarte, <b>Satellit</b> = Luftbild.')}
          ${li('🗂️', '<b>Kartensprache</b>-Knopf (Weltkugel): Deutsch, Englisch oder Original (Landessprache) und <b>Namen anzeigen</b> – blendet Orts- und Ländernamen ein oder aus, auch auf dem Satellitenbild.')}
          ${li('🔍', `Zoomen mit dem Mausrad, mit zwei Fingern oder mit ${ui('+')} ${ui('−')}.`)}
          ${li('📡', `${ui('Mein Standort')} bei den Zoom-Knöpfen zeigt dich als blauen Punkt auf der Karte. Nochmal klicken schaltet ihn aus.`)}
          ${li('🔢', 'Liegen Orte nah beieinander, werden sie zu einem <b>goldenen Kreis mit Zahl</b> zusammengefasst. Ein Klick darauf zoomt hinein.')}
          ${li('🏭', 'Jede Stecknadel zeigt das Symbol der Kategorie: <span class="lpt-dot g"></span> grün = besucht, <span class="lpt-dot b"></span> blau = Merkliste. Ein kleiner goldener <b>Stern</b> = Favorit.')}
        </ul>`,
    },
    {
      key: 'Suche', ill: 'search',
      title: 'Suchen: Orte, Koordinaten, deine Orte',
      html: () => `
        <p>Das Suchfeld oben findet fast alles. Schon beim Tippen erscheinen Vorschläge –
        ein Klick darauf, und die Karte springt hin.</p>
        <ul class="lpt-list">
          ${li('🌍', '<b>Echte Orte weltweit:</b> Städte, Dörfer, Adressen.')}
          ${li('📌', '<b>Deine eigenen Orte</b> – einfach den Namen eintippen.')}
          ${li('🧭', '<b>Koordinaten</b> in allen üblichen Schreibweisen, z.&nbsp;B. <code>51.45, 7.10</code> oder <code>51°27\'00"N 7°06\'00"E</code> – sogar ein kopierter <b>Google-Maps-Link</b> klappt.')}
        </ul>`,
    },
    {
      key: 'Ort eintragen', ill: 'form',
      title: 'Einen Ort eintragen',
      html: () => `
        <p>Klick oben rechts auf ${ui('+ Ort hinzufügen')}. Pflicht sind nur der <b>Name</b> und der <b>Standort</b>.</p>
        <ul class="lpt-list">
          ${li('🏷️', 'Zuerst Name und Kategorie, z.&nbsp;B. Fabrik, Krankenhaus, Gasthaus, Haus oder Sonstiges.')}
          ${li('📍', `Gleich danach der <b>Standort</b>: ein einziges Feld für die Koordinaten – einfach aus Google Maps kopieren und einfügen. Oder ${ui('Auf Karte auswählen')}: Das Formular verschwindet kurz, du klickst auf die Stelle, fertig.`)}
          ${li('📊', `Status: ${ui('Möchte ich besuchen')} ist vorausgewählt. Du kannst auch ${ui('Besucht')} ankreuzen – oder <b>beides</b>, wenn du nochmal hin willst. Dazu Schwierigkeit 1–5, Zustand und Gefahren.`)}
          ${li('👥', 'Bei besuchten Orten: Datum und <b>Begleitung</b> – Freunde mit Account oder einfach nur ein Name.')}
          ${li('🛡️', 'Bist du in einem Clan, kannst du den Ort dort <b>optional teilen</b>.')}
          ${li('⭐', `Favorit, Notizen und Fotos dazu – dann ${ui('Speichern')}.`)}
        </ul>`,
    },
    {
      key: 'Liste & Filter', ill: 'list',
      title: 'Orte finden und filtern',
      html: () => `
        <p>In der Seitenleiste links stehen alle deine Orte.
        Auf dem Handy öffnest du die Liste mit dem Knopf ${ui('☰')} oben links.</p>
        <ul class="lpt-list">
          ${li('🎛️', `${ui('Alle')} zeigt alle Orte, ${ui('Keine')} blendet alle aus.`)}
          ${li(ICO.funnel, `${ui('Filter')} öffnet ein Menü zum Ankreuzen: <b>Besucht</b>, <b>Merkliste</b>, <b>Favoriten</b> – mehrere gleichzeitig, z.&nbsp;B. Favoriten + Besucht zeigt beides. Dazu Kategorie, Schwierigkeit, Zustand, Begleitung, mit Gefahrenhinweis, mit Fotos, mit Notizen.`)}
          ${li('🔢', 'Filter gelten für <b>Karte und Liste</b>. Die Anzahl „x von y“ zeigt, wie viele Orte gerade passen.')}
          ${li('🔎', `Das Feld ${ui('Orte durchsuchen…')} durchsucht die Liste nach Name und Kategorie.`)}
        </ul>`,
    },
    {
      key: 'Details', ill: 'detail',
      title: 'Details, Fotos & Bearbeiten',
      html: () => `
        <p>Klick auf einen Ort in der Karte oder in der Liste: Die Karte fliegt hin, seine Stecknadel wird <b>rot</b>
        und die Detailansicht öffnet sich.</p>
        <ul class="lpt-list">
          ${li('📋', 'Du siehst Koordinaten, Schwierigkeit, Zustand, Datum, Gefahren, Begleitung und Notizen.')}
          ${li('🖼️', 'Klick auf ein Foto zeigt es groß. Noch ein Klick oder Esc schließt es wieder.')}
          ${li('🧭', `${ui('Route hierher planen')} öffnet den Routenplaner mit diesem Ort.`)}
          ${li('✏️', `${ui('Bearbeiten')} öffnet das Formular mit allen Angaben.`)}
          ${li('🗑️', `${ui('Löschen')} löscht den Ort – erst nach einer Sicherheitsfrage. Gelöscht ist dann wirklich weg.`)}
        </ul>`,
    },
    {
      key: 'Routenplaner', ill: 'route',
      title: 'Touren planen mit dem Routenplaner',
      html: () => `
        <p>Den Routenplaner öffnest du oben mit ${ui('Route')} – oder im Detail eines Ortes mit ${ui('Route hierher planen')}.</p>
        <ul class="lpt-list">
          ${li('✍️', '<b>Start</b>, bis zu 9 <b>Zwischenstopps</b> und <b>Ziel</b> eintragen – jeweils eine Stadt oder Adresse, Koordinaten oder einer deiner Orte.')}
          ${li('⏱️', 'Du bekommst die ungefähre <b>Fahrzeit</b> und <b>Strecke</b> mit dem Auto.')}
          ${li('〰️', 'Die Route wird als <b>Linie auf der Karte</b> gezeigt.')}
          ${li('↗️', 'Ein Klick öffnet die Route mit <b>allen Stopps in Google Maps</b> – praktisch zum Navigieren unterwegs.')}
        </ul>`,
    },
    {
      key: 'Clans', ill: 'clans',
      title: 'Clans – gemeinsam auf Tour',
      html: () => `
        <p>Mit Freunden unterwegs? Gründet einen <b>Clan</b>. Den Knopf ${ui('Clans')} siehst du oben, sobald du angemeldet bist (auf kleinen Bildschirmen im Menü ${ui('⋯')}).</p>
        <ul class="lpt-list">
          ${li('➕', 'Clan gründen und Freunde per <b>Benutzername</b> oder <b>Einladungslink</b> einladen.')}
          ${li('👑', 'Es gibt vier Rollen: <b>Anführer</b>, <b>Vize-Anführer</b>, <b>Veteran</b> und <b>Mitglied</b>.')}
          ${li('📋', 'Zwei gemeinsame Listen: <b>„Gemeinsam besucht“</b> und <b>„Wollen wir hin“</b>.')}
          ${li('💬', 'Im <b>Clan-Chat</b> (in Echtzeit) teilt ihr Orte und startet Umfragen <b>„Sollen wir dort hin?“</b>. Alle stimmen ab – der Anführer oder Vize entscheidet, ob der Ort auf die gemeinsame Liste kommt.')}
          ${li('🗺️', 'Die <b>Clan-Karte</b> zeigt nur die Orte deines Clans – und ob du selbst schon dort warst.')}
        </ul>`,
    },
    {
      key: 'Hell & Dunkel', ill: 'theme',
      title: 'Hell oder dunkel – wie du magst',
      html: () => `
        <p>Standard ist der dunkle Modus. In der Lobby gibt es oben den Knopf <b>Sonne/Mond</b>, auf der Karte findest du "Heller Modus" / "Dunkler Modus" im Menü ${ui('⋯')} oben rechts.</p>
        <ul class="lpt-list">
          ${li('💾', 'Deine Wahl wird gemerkt – beim nächsten Besuch in diesem Browser ist sie schon eingestellt.')}
          ${li('☀️', 'Tipp: Draußen bei Sonne ist hell oft besser lesbar, abends ist dunkel angenehmer für die Augen.')}
        </ul>`,
    },
    {
      key: 'Sicherheit', ill: 'safety',
      title: 'Sicher unterwegs – unsere Regeln',
      html: () => `
        <p>Lostplaces sind spannend, aber nicht ungefährlich. Bitte halte dich an diese Regeln:</p>
        <ul class="lpt-list lpt-rules">
          ${li('🚫', 'Betreten ist oft <b>verboten</b> (Hausfriedensbruch). Nur wenn du dir <b>absolut sicher</b> bist, dass der Ort aufgegeben und der Natur überlassen wurde – frei zugänglich, nicht umzäunt oder verschlossen, keine Verbotsschilder –, stört es den Besitzer meist nicht. Im Zweifel: draußen bleiben oder den Eigentümer fragen.')}
          ${li('🤲', 'Nichts mitnehmen, nichts zerstören, nichts beschmieren. Nur Fotos machen.')}
          ${li('👥', '<b>Nie allein</b> gehen und jemandem sagen, wo du bist. Handy laden, Taschenlampe mitnehmen.')}
          ${li('⚠️', 'Auf Gefahren achten: morsche Böden, Einsturzgefahr, Glasscherben, Schimmel. Feste Schuhe tragen.')}
          ${li('🤫', 'Standorte <b>nicht öffentlich teilen</b> – nur mit Leuten, denen du vertraust, z.&nbsp;B. in deinem Clan.')}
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
