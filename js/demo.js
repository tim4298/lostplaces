'use strict';
// ── BEISPIEL-ORTE für Lobby-Karte und Karten-Vorschau ──
// Frei erfunden. Namen und Koordinaten zeigen bewusst KEINE echten Lostplaces.
// Voraussichtliche Besuchsdaten (plannedDate) relativ zu heute, damit der Kalender immer etwas zeigt.
function demoDateFromToday(days) {
  const t = new Date(); t.setDate(t.getDate() + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
const DEMO_PLACES = [
  { id: 'demo_1', name: 'Alte Spinnerei (Beispiel)', category: 'Fabrik', status: 'visited', lat: 51.45, lng: 7.10, note: 'Beispiel-Eintrag: Große Werkshallen, viel Graffiti, Dach teilweise eingestürzt.', photoIds: [], fav: true, difficulty: 2, danger: 'Lose Bodenplatten', date: '2026-05-14', condition: 'Verfallen', visitedWith: 'friends', companions: ['markus', 'lisa'], companionNames: ['Onkel Fritz'], revisit: true },
  { id: 'demo_2', name: 'Sanatorium am Waldrand (Beispiel)', category: 'Krankenhaus', status: 'wishlist', lat: 52.62, lng: 13.05, note: 'Beispiel-Eintrag: Ehemalige Heilstätte, mehrere Gebäude.', photoIds: [], fav: false, difficulty: 4, danger: 'Einsturzgefahr, Wachdienst', date: '', condition: 'Ruine', plannedDate: demoDateFromToday(12) },
  { id: 'demo_3', name: 'Grandhotel Seeblick (Beispiel)', category: 'Hotel', status: 'visited', lat: 47.75, lng: 12.45, note: 'Beispiel-Eintrag: Ballsaal mit altem Kronleuchter.', photoIds: [], fav: true, difficulty: 3, danger: '', date: '2025-09-02', condition: 'Mittel', visitedWith: 'alone', companions: [] },
  { id: 'demo_4', name: 'Bunkeranlage Nord (Beispiel)', category: 'Militär', status: 'wishlist', lat: 53.55, lng: 9.20, note: 'Beispiel-Eintrag: Taschenlampe nicht vergessen.', photoIds: [], fav: false, difficulty: 5, danger: 'Kein Licht, Wasser im Keller', date: '', condition: 'Gut', plannedDate: demoDateFromToday(-5) },
  { id: 'demo_5', name: 'Kapelle im Tal (Beispiel)', category: 'Kirche', status: 'visited', lat: 50.35, lng: 11.95, note: 'Beispiel-Eintrag: Kleine Kapelle mit bunten Fenstern.', photoIds: [], fav: false, difficulty: 1, danger: '', date: '2026-03-21', condition: 'Mittel' },
  { id: 'demo_6', name: 'Verlassener Bahnhof (Beispiel)', category: 'Bahnhof', status: 'wishlist', lat: 48.95, lng: 9.80, note: 'Beispiel-Eintrag: Stellwerk noch vorhanden.', photoIds: [], fav: false, difficulty: 2, danger: 'Gleise teils noch in Betrieb – Abstand halten', date: '', condition: 'Verfallen' },
  { id: 'demo_7', name: 'Schloss Nebelstein (Beispiel)', category: 'Schloss', status: 'visited', lat: 50.95, lng: 6.40, note: 'Beispiel-Eintrag: Treppenhaus mit Stuckdecke.', photoIds: [], fav: true, difficulty: 3, danger: 'Morsche Treppenstufen', date: '2025-11-08', condition: 'Verfallen', visitedWith: 'friends', companions: ['lisa'] },
  { id: 'demo_8', name: 'Freizeitpark Sonnenland (Beispiel)', category: 'Freizeitpark', status: 'wishlist', lat: 49.60, lng: 8.10, note: 'Beispiel-Eintrag: Alte Achterbahn, überwuchert.', photoIds: [], fav: false, difficulty: 2, danger: '', date: '', condition: 'Ruine', plannedDate: demoDateFromToday(40) },
  { id: 'demo_9', name: 'Dorfschule (Beispiel)', category: 'Schule', status: 'visited', lat: 51.85, lng: 10.60, note: 'Beispiel-Eintrag: Tafeln und Bänke noch da.', photoIds: [], fav: false, difficulty: 1, danger: '', date: '2026-07-01', condition: 'Gut' },
  { id: 'demo_10', name: 'Gasthof zur Linde (Beispiel)', category: 'Gasthaus', status: 'wishlist', lat: 48.40, lng: 11.25, note: 'Beispiel-Eintrag: Alter Tanzsaal im Obergeschoss.', photoIds: [], fav: false, difficulty: 2, danger: 'Morsche Dielen', condition: 'Verfallen' },
  { id: 'demo_11', name: 'Villa am Hang (Beispiel)', category: 'Haus', status: 'visited', revisit: true, lat: 50.10, lng: 8.30, note: 'Beispiel-Eintrag: Wintergarten, verwilderter Garten.', photoIds: [], fav: false, difficulty: 2, danger: '', date: '2026-08-15', condition: 'Mittel', visitedWith: 'alone', companions: [], plannedDate: demoDateFromToday(75) },
];
