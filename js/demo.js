'use strict';
// ── BEISPIEL-ORTE für Lobby-Karte und Karten-Vorschau ──
// Frei erfunden. Namen und Koordinaten zeigen bewusst KEINE echten Lostplaces.
const DEMO_PLACES = [
  { id: 'demo_1', name: 'Alte Spinnerei (Beispiel)', category: 'Fabrik', status: 'visited', lat: 51.45, lng: 7.10, note: 'Beispiel-Eintrag: Große Werkshallen, viel Graffiti, Dach teilweise eingestürzt.', photos: [], fav: true, difficulty: 2, danger: 'Lose Bodenplatten', date: '2026-05-14', condition: 'Verfallen' },
  { id: 'demo_2', name: 'Sanatorium am Waldrand (Beispiel)', category: 'Krankenhaus', status: 'wishlist', lat: 52.62, lng: 13.05, note: 'Beispiel-Eintrag: Ehemalige Heilstätte, mehrere Gebäude.', photos: [], fav: false, difficulty: 4, danger: 'Einsturzgefahr, Wachdienst', date: '', condition: 'Ruine' },
  { id: 'demo_3', name: 'Grandhotel Seeblick (Beispiel)', category: 'Hotel', status: 'visited', lat: 47.75, lng: 12.45, note: 'Beispiel-Eintrag: Ballsaal mit altem Kronleuchter.', photos: [], fav: true, difficulty: 3, danger: '', date: '2025-09-02', condition: 'Mittel' },
  { id: 'demo_4', name: 'Bunkeranlage Nord (Beispiel)', category: 'Militär', status: 'wishlist', lat: 53.55, lng: 9.20, note: 'Beispiel-Eintrag: Taschenlampe nicht vergessen.', photos: [], fav: false, difficulty: 5, danger: 'Kein Licht, Wasser im Keller', date: '', condition: 'Gut' },
  { id: 'demo_5', name: 'Kapelle im Tal (Beispiel)', category: 'Kirche', status: 'visited', lat: 50.35, lng: 11.95, note: 'Beispiel-Eintrag: Kleine Kapelle mit bunten Fenstern.', photos: [], fav: false, difficulty: 1, danger: '', date: '2026-03-21', condition: 'Mittel' },
  { id: 'demo_6', name: 'Verlassener Bahnhof (Beispiel)', category: 'Bahnhof', status: 'wishlist', lat: 48.95, lng: 9.80, note: 'Beispiel-Eintrag: Stellwerk noch vorhanden.', photos: [], fav: false, difficulty: 2, danger: 'Gleise teils noch in Betrieb – Abstand halten', date: '', condition: 'Verfallen' },
  { id: 'demo_7', name: 'Schloss Nebelstein (Beispiel)', category: 'Schloss', status: 'visited', lat: 50.95, lng: 6.40, note: 'Beispiel-Eintrag: Treppenhaus mit Stuckdecke.', photos: [], fav: true, difficulty: 3, danger: 'Morsche Treppenstufen', date: '2025-11-08', condition: 'Verfallen' },
  { id: 'demo_8', name: 'Freizeitpark Sonnenland (Beispiel)', category: 'Freizeitpark', status: 'wishlist', lat: 49.60, lng: 8.10, note: 'Beispiel-Eintrag: Alte Achterbahn, überwuchert.', photos: [], fav: false, difficulty: 2, danger: '', date: '', condition: 'Ruine' },
  { id: 'demo_9', name: 'Dorfschule (Beispiel)', category: 'Schule', status: 'visited', lat: 51.85, lng: 10.60, note: 'Beispiel-Eintrag: Tafeln und Bänke noch da.', photos: [], fav: false, difficulty: 1, danger: '', date: '2026-07-01', condition: 'Gut' },
];
