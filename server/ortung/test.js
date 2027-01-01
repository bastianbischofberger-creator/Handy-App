/* Kurzer Test des Lesens (ohne Firebase, ohne Netz): node test.js */
'use strict';
const assert = require('assert');
const { lesen } = require('./lesen.js');
const J = 1767300000000;
// neue Traccar Client App (JSON)
let r = lesen('POST', '/', 'application/json', JSON.stringify({ device_id: '483920', location: { timestamp: '2026-01-01T20:40:00.000Z',
  coords: { latitude: 47.4655, longitude: 9.5619, accuracy: 12.4, speed: 3, heading: 90 }, battery: { level: 0.82, is_charging: true } } }), J);
assert.deepStrictEqual([r.kennung, r.lat, r.lng, r.acc, r.batt, r.laden, r.t], ['483920', 47.4655, 9.5619, 12, 82, true, Date.parse('2026-01-01T20:40:00.000Z')]);
// alte Form: Felder in der Adresse, Zeit in Sekunden
r = lesen('POST', '/?id=TLF1&lat=47.1&lon=9.2&timestamp=1767290000&accuracy=30&batt=55', '', '', J);
assert.deepStrictEqual([r.kennung, r.lat, r.lng, r.acc, r.batt, r.t], ['TLF1', 47.1, 9.2, 30, 55, 1767290000000]);
// Formular, location=lat,lon
r = lesen('POST', '/', 'application/x-www-form-urlencoded', 'deviceid=abc&location=47.2,9.3', J);
assert.deepStrictEqual([r.kennung, r.lat, r.lng, r.t], ['abc', 47.2, 9.3, J]);
// Zeit in der Zukunft → jetzt
r = lesen('GET', '/?id=x&lat=47&lon=9&timestamp=' + (J / 1000 + 3600), '', '', J); assert.strictEqual(r.t, J);
// Fehler
assert.ok(lesen('POST', '/', 'application/json', '{kaputt', J).fehler);
assert.ok(lesen('GET', '/?lat=47&lon=9', '', '', J).fehler);
assert.strictEqual(lesen('GET', '/?id=x', '', '', J).fehler, 'keine Position');
assert.ok(lesen('GET', '/?id=<script>&lat=47&lon=9', '', '', J).fehler);
console.log('Alle Tests bestanden');
