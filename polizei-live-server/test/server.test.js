// Automatischer Test des Servers: node --test test/*.test.js
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 18000 + Math.floor(Math.random() * 1000);
const B = 'http://127.0.0.1:' + PORT;
let proc, dir;
const api = async (m, p, tok, body) => {
  const r = await fetch(B + p, { method: m, headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body && JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lagelive-'));
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), DATEN_ORDNER: dir, ADMIN_PASSWORT: 'start-passwort', APP_ORDNER: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/status'); return; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
});
after(() => { proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

let admin, max, maxId, lageId;
test('Anmelden, Pflicht zum Passwortwechsel, Benutzer anlegen', async () => {
  assert.equal((await api('POST', '/api/anmelden', null, { name: 'admin', passwort: 'falsch' })).status, 401);
  const r = await api('POST', '/api/anmelden', null, { name: 'admin', passwort: 'start-passwort' });
  assert.equal(r.status, 200); admin = r.data.token;
  assert.equal((await api('GET', '/api/lagen', admin)).data.code, 'pw_wechseln');
  assert.equal((await api('POST', '/api/passwort', admin, { alt: 'start-passwort', neu: 'kurz' })).status, 400);
  assert.equal((await api('POST', '/api/passwort', admin, { alt: 'start-passwort', neu: 'Admin-Passwort-1' })).status, 200);
  const u = await api('POST', '/api/benutzer', admin, { name: 'm.muster', anzeige: 'Max Muster' });
  assert.equal(u.status, 200); assert.ok(u.data.einmalPasswort); maxId = u.data.benutzer.id;
  const l = await api('POST', '/api/anmelden', null, { name: 'm.muster', passwort: u.data.einmalPasswort });
  max = l.data.token;
  await api('POST', '/api/passwort', max, { alt: u.data.einmalPasswort, neu: 'Max-Passwort-12' });
  assert.equal((await api('POST', '/api/benutzer', max, { name: 'x' })).status, 403, 'nur Admins legen Benutzer an');
});

test('Lage anlegen, Änderungen, Live-Verbindung', async () => {
  const r = await api('POST', '/api/lagen', admin, { titel: 'Test', zustand: { pin: { latitude: 47.4, longitude: 9.3 } }, alle_recht: 'bearbeiten' });
  lageId = r.data.lage.id;
  const ctrl = new AbortController();
  const res = await fetch(B + '/api/lagen/' + lageId + '/live?seit=0', { headers: { Authorization: 'Bearer ' + max }, signal: ctrl.signal });
  const reader = res.body.getReader(); let text = '';
  const until = async (s) => { while (!text.includes(s)) { const { value } = await reader.read(); text += Buffer.from(value).toString(); } };
  await until('event: voll');
  const op = await api('POST', '/api/lagen/' + lageId + '/aenderungen', admin, { ops: [{ k: 's:abc', v: { typeId: 'x', coordinate: { latitude: 1, longitude: 2 } } }], client: 'c1' });
  assert.equal(op.data.rev, 1);
  await until('"rev":1');
  assert.match(text, /event: ops/);
  ctrl.abort();
  const g = await api('GET', '/api/lagen/' + lageId, max);
  assert.deepEqual(Object.keys(g.data.lage.zustand).sort(), ['pin', 's:abc']);
  assert.equal((await api('POST', '/api/lagen/' + lageId + '/aenderungen', admin, { ops: [{ k: '../böse', v: {} }] })).status, 400);
});

test('Rechte: nur ansehen, kein Zugriff, abgeschlossen', async () => {
  await api('PATCH', '/api/lagen/' + lageId, admin, { alle_recht: 'lesen' });
  assert.equal((await api('POST', '/api/lagen/' + lageId + '/aenderungen', max, { ops: [{ k: 'pin', v: null }] })).status, 403);
  await api('PATCH', '/api/lagen/' + lageId, admin, { alle_recht: '' });
  assert.equal((await api('GET', '/api/lagen/' + lageId, max)).status, 404);
  assert.equal((await api('GET', '/api/lagen', max)).data.lagen.length, 0);
  await api('PATCH', '/api/lagen/' + lageId, admin, { rechte: [{ benutzer_id: maxId, recht: 'bearbeiten' }] });
  assert.equal((await api('POST', '/api/lagen/' + lageId + '/aenderungen', max, { ops: [{ k: 'pin', v: null }] })).status, 200);
  await api('PATCH', '/api/lagen/' + lageId, admin, { archiviert: true });
  assert.equal((await api('POST', '/api/lagen/' + lageId + '/aenderungen', admin, { ops: [{ k: 'pin', v: null }] })).status, 409);
  const v = await api('GET', '/api/lagen/' + lageId + '/verlauf', admin);
  assert.equal(v.data.verlauf.length, 2);
});

test('Gesperrte Benutzer sind sofort abgemeldet', async () => {
  await api('PATCH', '/api/benutzer/' + maxId, admin, { aktiv: false });
  assert.equal((await api('GET', '/api/ich', max)).status, 401);
});

test('Sicherung wird erstellt', () => {
  const files = fs.readdirSync(path.join(dir, 'backup'));
  assert.ok(files.some((f) => /^lagekarte-\d{4}-\d\d-\d\d\.db$/.test(f)));
});
