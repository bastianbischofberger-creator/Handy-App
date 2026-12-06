'use strict';
// Polizei Lagekarte · Zusatzmodul «Live-Zusammenarbeit» (Server)
//
// Läuft auf einem Server des Kunden. Mehrere Geräte arbeiten nach dem Anmelden gleichzeitig an derselben Lage,
// Änderungen erscheinen sofort bei allen. Ohne Anmeldung arbeitet die App wie bisher nur lokal.
//
// Bewusst ohne fremde Pakete: nur Node.js (ab Version 22.13) mit eingebautem SQLite.
// Damit gibt es keine Lizenz-Abhängigkeiten und keine Updates von Drittpaketen.
//
// Start:   node server.js
// Befehle: node server.js backup                       (Sicherung sofort erstellen)
//          node server.js passwort <benutzername>      (neues Einmal-Passwort setzen, z. B. wenn der Admin es vergessen hat)
// Einstellungen über Umgebungsvariablen, siehe README.md.

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

process.removeAllListeners('warning'); // «SQLite is an experimental feature» nicht bei jedem Start ins Protokoll
const { DatabaseSync } = require('node:sqlite');

const VERSION = '1.0.0';
const env = process.env;
const num = (v, d) => (v === undefined || v === '' || isNaN(+v) ? d : +v);
const CONF = {
  port: num(env.PORT, 8080),
  daten: env.DATEN_ORDNER || path.join(__dirname, 'daten'),
  urspruenge: (env.ERLAUBTE_URSPRUENGE || '*').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
  sitzungStunden: num(env.SITZUNG_STUNDEN, 24 * 14),
  lageTage: num(env.LAGE_AUFBEWAHRUNG_TAGE, 30), // 0 = nie automatisch löschen
  protokollTage: num(env.PROTOKOLL_AUFBEWAHRUNG_TAGE, 180),
  backupTage: num(env.BACKUP_AUFBEWAHRUNG_TAGE, 14),
  backupStunde: num(env.BACKUP_STUNDE, 3),
  // App-Dateien gleich mitliefern: APP_ORDNER, sonst Ordner «app» neben server.js (falls dort die Polizei Lagekarte liegt)
  appOrdner: env.APP_ORDNER || (fs.existsSync(path.join(__dirname, 'app', 'privat', 'index.html')) ? path.join(__dirname, 'app') : ''),
  hinterProxy: env.HINTER_PROXY === '1',
};
const MAX_BODY = 2 * 1024 * 1024, MAX_ZUSTAND = 8 * 1024 * 1024, MAX_OPS = 3000, MAX_WERT = 200 * 1024;
const RECHTE = ['lesen', 'bearbeiten', 'verwalten'];
const rang = (r) => RECHTE.indexOf(r);

fs.mkdirSync(CONF.daten, { recursive: true });
const DB_DATEI = path.join(CONF.daten, 'lagekarte.db');
const BACKUP_ORDNER = path.join(CONF.daten, 'backup');

// ---------- Datenbank ----------
const db = new DatabaseSync(DB_DATEI);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS benutzer (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, anzeige TEXT NOT NULL, pw TEXT NOT NULL,
  rolle TEXT NOT NULL DEFAULT 'benutzer', aktiv INTEGER NOT NULL DEFAULT 1, pw_wechseln INTEGER NOT NULL DEFAULT 1, erstellt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sitzungen (
  token TEXT PRIMARY KEY, benutzer_id INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  erstellt INTEGER NOT NULL, ablauf INTEGER NOT NULL, geraet TEXT);
CREATE TABLE IF NOT EXISTS lagen (
  id TEXT PRIMARY KEY, titel TEXT NOT NULL, ersteller INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  erstellt INTEGER NOT NULL, geaendert INTEGER NOT NULL, rev INTEGER NOT NULL DEFAULT 0, zustand TEXT NOT NULL DEFAULT '{}',
  ansicht TEXT, alle_recht TEXT NOT NULL DEFAULT 'bearbeiten', archiviert INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lage_rechte (
  lage_id TEXT NOT NULL REFERENCES lagen(id) ON DELETE CASCADE, benutzer_id INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  recht TEXT NOT NULL, PRIMARY KEY (lage_id, benutzer_id));
CREATE TABLE IF NOT EXISTS aenderungen (
  lage_id TEXT NOT NULL REFERENCES lagen(id) ON DELETE CASCADE, rev INTEGER NOT NULL, benutzer_id INTEGER, zeit INTEGER NOT NULL,
  ops TEXT NOT NULL, PRIMARY KEY (lage_id, rev));
CREATE TABLE IF NOT EXISTS protokoll (id INTEGER PRIMARY KEY, zeit INTEGER NOT NULL, benutzer_id INTEGER, aktion TEXT NOT NULL, detail TEXT);
`);
const q = (sql) => db.prepare(sql);
const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const now = () => Date.now();
function protokoll(benutzerId, aktion, detail) {
  q('INSERT INTO protokoll (zeit, benutzer_id, aktion, detail) VALUES (?, ?, ?, ?)').run(now(), benutzerId ?? null, aktion, detail ? String(detail).slice(0, 500) : null);
}

// ---------- Passwörter und Sitzungen ----------
function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return 'scrypt$32768$' + salt.toString('base64') + '$' + h.toString('base64');
}
const DUMMY_HASH = hashPw(crypto.randomBytes(12).toString('hex'));
function checkPw(pw, stored) {
  const [alg, n, salt, h] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64'), want.length, { N: +n, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(want, got);
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const zufallsPw = () => crypto.randomBytes(9).toString('base64').replace(/[+/]/g, 'x');
const pwRegel = (pw) => (typeof pw === 'string' && pw.length >= 10 && pw.length <= 200 ? null : 'Das Passwort braucht mindestens 10 Zeichen.');
const oeffentlich = (u) => ({ id: u.id, name: u.name, anzeige: u.anzeige, rolle: u.rolle, aktiv: !!u.aktiv, pw_wechseln: !!u.pw_wechseln });

// Erster Start: Administrator anlegen
if (!q('SELECT COUNT(*) AS n FROM benutzer').get().n) {
  const name = env.ADMIN_BENUTZER || 'admin';
  const pw = env.ADMIN_PASSWORT || zufallsPw();
  q('INSERT INTO benutzer (name, anzeige, pw, rolle, pw_wechseln, erstellt) VALUES (?, ?, ?, ?, 1, ?)').run(name, 'Administrator', hashPw(pw), 'admin', now());
  protokoll(null, 'admin_angelegt', name);
  console.log('Erster Start: Administrator «' + name + '» angelegt.' + (env.ADMIN_PASSWORT ? '' : ' Einmal-Passwort: ' + pw)
    + ' Beim ersten Anmelden muss ein eigenes Passwort gesetzt werden.');
}

// ---------- Befehle ----------
function backup() {
  fs.mkdirSync(BACKUP_ORDNER, { recursive: true });
  const d = new Date();
  const tag = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const ziel = path.join(BACKUP_ORDNER, 'lagekarte-' + tag + '.db');
  if (fs.existsSync(ziel)) fs.unlinkSync(ziel);
  db.prepare('VACUUM INTO ?').run(ziel);
  // alte Sicherungen löschen
  const grenze = now() - CONF.backupTage * 86400000;
  for (const f of fs.readdirSync(BACKUP_ORDNER)) {
    const p = path.join(BACKUP_ORDNER, f);
    if (/^lagekarte-\d{4}-\d\d-\d\d\.db$/.test(f) && fs.statSync(p).mtimeMs < grenze) fs.unlinkSync(p);
  }
  return ziel;
}
if (process.argv[2] === 'backup') { console.log('Sicherung erstellt: ' + backup()); process.exit(0); }
if (process.argv[2] === 'passwort') {
  const u = q('SELECT * FROM benutzer WHERE name = ?').get(process.argv[3] || '');
  if (!u) { console.error('Benutzer nicht gefunden.'); process.exit(1); }
  const pw = zufallsPw();
  q('UPDATE benutzer SET pw = ?, pw_wechseln = 1, aktiv = 1 WHERE id = ?').run(hashPw(pw), u.id);
  q('DELETE FROM sitzungen WHERE benutzer_id = ?').run(u.id);
  protokoll(null, 'passwort_konsole', u.name);
  console.log('Einmal-Passwort für «' + u.name + '»: ' + pw);
  process.exit(0);
}

// ---------- Aufräumen (Datenschutz) und Sicherung ----------
function aufraeumen() {
  const t = now();
  q('DELETE FROM sitzungen WHERE ablauf < ?').run(t);
  if (CONF.lageTage > 0) {
    const alt = q('SELECT id, titel FROM lagen WHERE geaendert < ?').all(t - CONF.lageTage * 86400000);
    for (const l of alt) {
      q('DELETE FROM lagen WHERE id = ?').run(l.id);
      protokoll(null, 'lage_auto_geloescht', l.titel);
      schliesseLive(l.id, 'geloescht');
    }
  }
  if (CONF.protokollTage > 0) q('DELETE FROM protokoll WHERE zeit < ?').run(t - CONF.protokollTage * 86400000);
  // tägliche Sicherung ab der eingestellten Stunde
  if (CONF.backupTage > 0 && new Date().getHours() >= CONF.backupStunde) {
    const d = new Date();
    const tag = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (!fs.existsSync(path.join(BACKUP_ORDNER, 'lagekarte-' + tag + '.db'))) {
      try { console.log('Sicherung erstellt: ' + backup()); } catch (e) { console.error('Sicherung fehlgeschlagen:', e.message); }
    }
  }
}

// ---------- Live-Verbindungen (Server-Sent Events) ----------
const live = new Map(); // lageId -> Set of { res, user, client }
function sende(res, event, data) { res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); }
function anwesende(lageId) {
  const s = live.get(lageId); if (!s) return [];
  const m = new Map();
  for (const c of s) m.set(c.user.id, c.user.anzeige);
  return [...m.values()];
}
function anAlle(lageId, event, data) {
  const s = live.get(lageId); if (!s) return;
  for (const c of s) sende(c.res, event, data);
}
function schliesseLive(lageId, grund, nurUserId) {
  const s = live.get(lageId); if (!s) return;
  for (const c of [...s]) {
    if (nurUserId != null && c.user.id !== nurUserId) continue;
    sende(c.res, grund, {}); c.res.end(); s.delete(c);
  }
  if (!s.size) live.delete(lageId); else anAlle(lageId, 'anwesend', { namen: anwesende(lageId) });
}
setInterval(() => { for (const s of live.values()) for (const c of s) c.res.write(': ping\n\n'); }, 25000).unref();

// ---------- Rechte ----------
function rechtVon(user, lage) {
  if (!user || !lage) return null;
  if (user.rolle === 'admin' || lage.ersteller === user.id) return 'verwalten';
  const r = q('SELECT recht FROM lage_rechte WHERE lage_id = ? AND benutzer_id = ?').get(lage.id, user.id);
  const a = r ? r.recht : null, b = lage.alle_recht || null;
  return rang(a) >= rang(b) ? a : b;
}

// ---------- HTTP-Hilfen ----------
class Fehler extends Error { constructor(status, text, code) { super(text); this.status = status; this.code = code; } }
function cors(req, res) {
  const o = req.headers.origin;
  if (CONF.urspruenge.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (o && CONF.urspruenge.includes(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '600');
  // Server im internen Netz, App aus dem Internet (Chrome «Private Network Access»)
  if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
}
function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function lesen(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const teile = [];
    req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { reject(new Fehler(413, 'Zu gross.')); req.destroy(); } else teile.push(c); });
    req.on('end', () => {
      if (!n) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(teile).toString('utf8'))); } catch (e) { reject(new Fehler(400, 'Ungültige Daten.')); }
    });
    req.on('error', reject);
  });
}
const ipVon = (req) => (CONF.hinterProxy && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) || '';
function angemeldet(req, erlaubeWechsel) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(req.headers.authorization || '');
  if (!m) throw new Fehler(401, 'Nicht angemeldet.', 'anmelden');
  const tok = sha(m[1]);
  const s = q('SELECT s.token, s.ablauf, b.* FROM sitzungen s JOIN benutzer b ON b.id = s.benutzer_id WHERE s.token = ?').get(tok);
  if (!s || s.ablauf < now() || !s.aktiv) throw new Fehler(401, 'Bitte neu anmelden.', 'anmelden');
  // gleitende Gültigkeit: wer die App nutzt, bleibt angemeldet
  const neu = now() + CONF.sitzungStunden * 3600000;
  if (neu - s.ablauf > 3600000) q('UPDATE sitzungen SET ablauf = ? WHERE token = ?').run(neu, tok);
  if (s.pw_wechseln && !erlaubeWechsel) throw new Fehler(403, 'Bitte zuerst ein eigenes Passwort setzen.', 'pw_wechseln');
  return s;
}
const nurAdmin = (u) => { if (u.rolle !== 'admin') throw new Fehler(403, 'Nur für Administratoren.'); };
const text = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

// Anmelde-Bremse: nach 8 Fehlversuchen 15 Minuten gesperrt (pro Gerät/IP und pro Benutzername)
const versuche = new Map();
function bremse(key) { const v = versuche.get(key); return v && v.n >= 8 && v.bis > now(); }
function fehlversuch(key) { const v = versuche.get(key); const t = now(); if (!v || v.bis < t) versuche.set(key, { n: 1, bis: t + 900000 }); else v.n++; }
setInterval(() => { const t = now(); for (const [k, v] of versuche) if (v.bis < t) versuche.delete(k); }, 600000).unref();

// ---------- Lagen ----------
function lageLaden(id) { return q('SELECT * FROM lagen WHERE id = ?').get(String(id)); }
function lageFuer(user, id, mind) {
  const l = lageLaden(id);
  const r = rechtVon(user, l);
  if (!l || !r) throw new Fehler(404, 'Lage nicht gefunden oder keine Berechtigung.');
  if (mind && rang(r) < rang(mind)) throw new Fehler(403, mind === 'bearbeiten' ? 'Nur ansehen: keine Berechtigung zum Bearbeiten.' : 'Keine Berechtigung.');
  return { l, r };
}
const KEY_RE = /^(?:[slc]:[A-Za-z0-9_-]{1,64}|pin)$/;
function pruefeOps(ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) throw new Fehler(400, 'Ungültige Änderung.');
  return ops.map((o) => {
    if (!o || typeof o.k !== 'string' || !KEY_RE.test(o.k)) throw new Fehler(400, 'Ungültige Änderung.');
    if (o.v === null || o.v === undefined) return { k: o.k, v: null };
    if (typeof o.v !== 'object' || Array.isArray(o.v) || JSON.stringify(o.v).length > MAX_WERT) throw new Fehler(400, 'Ungültige Änderung.');
    return { k: o.k, v: o.v };
  });
}
function zustandPruefen(z) {
  if (z == null) return {};
  if (typeof z !== 'object' || Array.isArray(z)) throw new Fehler(400, 'Ungültige Lage.');
  const ops = Object.keys(z).map((k) => ({ k, v: z[k] }));
  const out = {};
  if (ops.length) for (const o of pruefeOps(ops)) if (o.v) out[o.k] = o.v;
  if (JSON.stringify(out).length > MAX_ZUSTAND) throw new Fehler(413, 'Lage zu gross.');
  return out;
}
const ansichtPruefen = (a) => (Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number' && isFinite(x)) ? JSON.stringify(a) : null);
function lageInfo(l, user) {
  const e = l.ersteller ? q('SELECT anzeige FROM benutzer WHERE id = ?').get(l.ersteller) : null;
  return { id: l.id, titel: l.titel, erstellt: l.erstellt, geaendert: l.geaendert, rev: l.rev, ersteller: e ? e.anzeige : '',
    alle_recht: l.alle_recht, archiviert: !!l.archiviert, recht: rechtVon(user, l), online: anwesende(l.id).length,
    ansicht: l.ansicht ? JSON.parse(l.ansicht) : null };
}

// ---------- Routen ----------
const routen = [];
const route = (method, muster, fn) => routen.push({ method, re: new RegExp('^' + muster.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

route('GET', '/api/status', () => ({ ok: true, app: 'Polizei Lagekarte Live', version: VERSION }));

route('POST', '/api/anmelden', async (req) => {
  const b = await lesen(req);
  const name = text(b.name, 60), ip = ipVon(req);
  if (bremse('ip:' + ip) || bremse('n:' + name.toLowerCase())) throw new Fehler(429, 'Zu viele Fehlversuche. Bitte 15 Minuten warten.');
  const u = q('SELECT * FROM benutzer WHERE name = ?').get(name);
  const ok = checkPw(String(b.passwort || ''), u ? u.pw : DUMMY_HASH) && u && u.aktiv;
  if (!ok) {
    fehlversuch('ip:' + ip); fehlversuch('n:' + name.toLowerCase());
    protokoll(u ? u.id : null, 'anmelden_fehler', name + ' · ' + ip);
    throw new Fehler(401, 'Benutzername oder Passwort falsch.');
  }
  versuche.delete('n:' + name.toLowerCase());
  const token = crypto.randomBytes(32).toString('base64url');
  q('INSERT INTO sitzungen (token, benutzer_id, erstellt, ablauf, geraet) VALUES (?, ?, ?, ?, ?)')
    .run(sha(token), u.id, now(), now() + CONF.sitzungStunden * 3600000, text(b.geraet || req.headers['user-agent'], 200));
  protokoll(u.id, 'anmelden', ip);
  return { token, benutzer: oeffentlich(u) };
});

route('POST', '/api/abmelden', (req) => {
  const u = angemeldet(req, true);
  q('DELETE FROM sitzungen WHERE token = ?').run(u.token);
  protokoll(u.id, 'abmelden');
  return { ok: true };
});

route('GET', '/api/ich', (req) => ({ benutzer: oeffentlich(angemeldet(req, true)) }));

route('POST', '/api/passwort', async (req) => {
  const u = angemeldet(req, true);
  const b = await lesen(req);
  if (!checkPw(String(b.alt || ''), u.pw)) throw new Fehler(400, 'Das bisherige Passwort stimmt nicht.');
  const f = pwRegel(b.neu); if (f) throw new Fehler(400, f);
  if (b.neu === b.alt) throw new Fehler(400, 'Bitte ein neues Passwort wählen.');
  q('UPDATE benutzer SET pw = ?, pw_wechseln = 0 WHERE id = ?').run(hashPw(b.neu), u.id);
  q('DELETE FROM sitzungen WHERE benutzer_id = ? AND token != ?').run(u.id, u.token); // andere Geräte abmelden
  protokoll(u.id, 'passwort_geaendert');
  return { benutzer: oeffentlich(q('SELECT * FROM benutzer WHERE id = ?').get(u.id)) };
});

// Benutzer: alle Angemeldeten sehen Namen (für die Auswahl, wer eine Lage sieht), Admins verwalten
route('GET', '/api/benutzer', (req) => {
  const u = angemeldet(req);
  if (u.rolle === 'admin') return { benutzer: q('SELECT * FROM benutzer ORDER BY anzeige COLLATE NOCASE').all().map(oeffentlich) };
  return { benutzer: q('SELECT id, anzeige FROM benutzer WHERE aktiv = 1 ORDER BY anzeige COLLATE NOCASE').all() };
});
route('POST', '/api/benutzer', async (req) => {
  const u = angemeldet(req); nurAdmin(u);
  const b = await lesen(req);
  const name = text(b.name, 60), anzeige = text(b.anzeige, 80) || name;
  if (!/^[A-Za-z0-9._@-]{2,60}$/.test(name)) throw new Fehler(400, 'Benutzername: 2–60 Zeichen, nur Buchstaben, Ziffern und . _ @ -');
  if (q('SELECT id FROM benutzer WHERE name = ?').get(name)) throw new Fehler(409, 'Diesen Benutzernamen gibt es schon.');
  const pw = b.passwort ? String(b.passwort) : zufallsPw();
  const f = pwRegel(pw); if (f) throw new Fehler(400, f);
  const rolle = b.rolle === 'admin' ? 'admin' : 'benutzer';
  const r = q('INSERT INTO benutzer (name, anzeige, pw, rolle, pw_wechseln, erstellt) VALUES (?, ?, ?, ?, 1, ?)').run(name, anzeige, hashPw(pw), rolle, now());
  protokoll(u.id, 'benutzer_angelegt', name + ' (' + rolle + ')');
  return { benutzer: oeffentlich(q('SELECT * FROM benutzer WHERE id = ?').get(r.lastInsertRowid)), einmalPasswort: b.passwort ? undefined : pw };
});
route('PATCH', '/api/benutzer/:id', async (req, p) => {
  const u = angemeldet(req); nurAdmin(u);
  const b = await lesen(req);
  const z = q('SELECT * FROM benutzer WHERE id = ?').get(+p.id);
  if (!z) throw new Fehler(404, 'Benutzer nicht gefunden.');
  const adminsUebrig = () => q("SELECT COUNT(*) AS n FROM benutzer WHERE rolle = 'admin' AND aktiv = 1 AND id != ?").get(z.id).n;
  let einmalPasswort;
  if (b.anzeige !== undefined) q('UPDATE benutzer SET anzeige = ? WHERE id = ?').run(text(b.anzeige, 80) || z.name, z.id);
  if (b.rolle !== undefined && b.rolle !== z.rolle) {
    if (z.rolle === 'admin' && !adminsUebrig()) throw new Fehler(400, 'Es braucht mindestens einen Administrator.');
    q('UPDATE benutzer SET rolle = ? WHERE id = ?').run(b.rolle === 'admin' ? 'admin' : 'benutzer', z.id);
  }
  if (b.aktiv !== undefined) {
    if (!b.aktiv && z.rolle === 'admin' && !adminsUebrig()) throw new Fehler(400, 'Es braucht mindestens einen Administrator.');
    q('UPDATE benutzer SET aktiv = ? WHERE id = ?').run(b.aktiv ? 1 : 0, z.id);
    if (!b.aktiv) { q('DELETE FROM sitzungen WHERE benutzer_id = ?').run(z.id); for (const id of live.keys()) schliesseLive(id, 'zugriff', z.id); }
  }
  if (b.passwortZuruecksetzen) {
    einmalPasswort = zufallsPw();
    q('UPDATE benutzer SET pw = ?, pw_wechseln = 1 WHERE id = ?').run(hashPw(einmalPasswort), z.id);
    q('DELETE FROM sitzungen WHERE benutzer_id = ?').run(z.id);
  }
  protokoll(u.id, 'benutzer_geaendert', z.name + ' ' + JSON.stringify({ ...b, passwortZuruecksetzen: b.passwortZuruecksetzen ? 1 : undefined }));
  return { benutzer: oeffentlich(q('SELECT * FROM benutzer WHERE id = ?').get(z.id)), einmalPasswort };
});
route('DELETE', '/api/benutzer/:id', (req, p) => {
  const u = angemeldet(req); nurAdmin(u);
  const z = q('SELECT * FROM benutzer WHERE id = ?').get(+p.id);
  if (!z) throw new Fehler(404, 'Benutzer nicht gefunden.');
  if (z.id === u.id) throw new Fehler(400, 'Das eigene Konto kann nicht gelöscht werden.');
  if (z.rolle === 'admin' && !q("SELECT COUNT(*) AS n FROM benutzer WHERE rolle = 'admin' AND aktiv = 1 AND id != ?").get(z.id).n)
    throw new Fehler(400, 'Es braucht mindestens einen Administrator.');
  for (const id of live.keys()) schliesseLive(id, 'zugriff', z.id);
  q('DELETE FROM benutzer WHERE id = ?').run(z.id);
  protokoll(u.id, 'benutzer_geloescht', z.name);
  return { ok: true };
});
route('GET', '/api/protokoll', (req) => {
  const u = angemeldet(req); nurAdmin(u);
  return { eintraege: q('SELECT p.zeit, p.aktion, p.detail, b.anzeige AS wer FROM protokoll p LEFT JOIN benutzer b ON b.id = p.benutzer_id ORDER BY p.id DESC LIMIT 500').all() };
});

route('GET', '/api/lagen', (req) => {
  const u = angemeldet(req);
  const alle = q('SELECT * FROM lagen ORDER BY archiviert, geaendert DESC').all();
  return { lagen: alle.filter((l) => rechtVon(u, l)).map((l) => lageInfo(l, u)) };
});
route('POST', '/api/lagen', async (req) => {
  const u = angemeldet(req);
  const b = await lesen(req);
  const titel = text(b.titel, 100) || 'Lage vom ' + new Date().toLocaleString('de-CH');
  const zustand = zustandPruefen(b.zustand);
  const id = crypto.randomBytes(9).toString('base64url');
  const t = now();
  const alleRecht = ['', 'lesen', 'bearbeiten'].includes(b.alle_recht) ? b.alle_recht : 'bearbeiten';
  q('INSERT INTO lagen (id, titel, ersteller, erstellt, geaendert, rev, zustand, ansicht, alle_recht) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)')
    .run(id, titel, u.id, t, t, JSON.stringify(zustand), ansichtPruefen(b.ansicht), alleRecht);
  protokoll(u.id, 'lage_angelegt', titel);
  return { lage: { ...lageInfo(lageLaden(id), u), zustand } };
});
route('GET', '/api/lagen/:id', (req, p) => {
  const u = angemeldet(req);
  const { l, r } = lageFuer(u, p.id);
  const info = { ...lageInfo(l, u), zustand: JSON.parse(l.zustand) };
  if (r === 'verwalten') info.rechte = q('SELECT r.benutzer_id, r.recht, b.anzeige FROM lage_rechte r JOIN benutzer b ON b.id = r.benutzer_id WHERE r.lage_id = ?').all(l.id);
  return { lage: info };
});
route('PATCH', '/api/lagen/:id', async (req, p) => {
  const u = angemeldet(req);
  const { l } = lageFuer(u, p.id, 'verwalten');
  const b = await lesen(req);
  tx(() => {
    if (b.titel !== undefined) q('UPDATE lagen SET titel = ? WHERE id = ?').run(text(b.titel, 100) || l.titel, l.id);
    if (b.alle_recht !== undefined && ['', 'lesen', 'bearbeiten'].includes(b.alle_recht)) q('UPDATE lagen SET alle_recht = ? WHERE id = ?').run(b.alle_recht, l.id);
    if (b.archiviert !== undefined) q('UPDATE lagen SET archiviert = ? WHERE id = ?').run(b.archiviert ? 1 : 0, l.id);
    if (Array.isArray(b.rechte)) {
      q('DELETE FROM lage_rechte WHERE lage_id = ?').run(l.id);
      for (const x of b.rechte.slice(0, 500)) {
        if (!x || !['lesen', 'bearbeiten', 'verwalten'].includes(x.recht)) continue;
        if (q('SELECT id FROM benutzer WHERE id = ?').get(+x.benutzer_id)) q('INSERT OR REPLACE INTO lage_rechte (lage_id, benutzer_id, recht) VALUES (?, ?, ?)').run(l.id, +x.benutzer_id, x.recht);
      }
    }
  });
  protokoll(u.id, 'lage_geaendert', l.titel);
  const neu = lageLaden(l.id);
  // wer keinen Zugriff mehr hat, fliegt aus der Live-Verbindung; die anderen bekommen Titel und Recht neu
  const s = live.get(l.id);
  if (s) for (const c of [...s]) {
    const r = rechtVon(c.user, neu);
    if (!r) schliesseLive(l.id, 'zugriff', c.user.id);
    else sende(c.res, 'info', { titel: neu.titel, recht: r, archiviert: !!neu.archiviert });
  }
  return { lage: lageInfo(neu, u) };
});
route('DELETE', '/api/lagen/:id', (req, p) => {
  const u = angemeldet(req);
  const { l } = lageFuer(u, p.id, 'verwalten');
  q('DELETE FROM lagen WHERE id = ?').run(l.id);
  protokoll(u.id, 'lage_geloescht', l.titel);
  schliesseLive(l.id, 'geloescht');
  return { ok: true };
});
route('POST', '/api/lagen/:id/aenderungen', async (req, p) => {
  const u = angemeldet(req);
  const b = await lesen(req);
  const ops = pruefeOps(b.ops);
  const client = text(b.client, 40);
  const res = tx(() => {
    const { l } = lageFuer(u, p.id, 'bearbeiten');
    if (l.archiviert) throw new Fehler(409, 'Diese Lage ist abgeschlossen und kann nicht mehr verändert werden.');
    const z = JSON.parse(l.zustand);
    for (const o of ops) { if (o.v === null) delete z[o.k]; else z[o.k] = o.v; }
    const s = JSON.stringify(z);
    if (s.length > MAX_ZUSTAND) throw new Fehler(413, 'Lage zu gross.');
    const rev = l.rev + 1, t = now();
    q('UPDATE lagen SET zustand = ?, rev = ?, geaendert = ? WHERE id = ?').run(s, rev, t, l.id);
    q('INSERT INTO aenderungen (lage_id, rev, benutzer_id, zeit, ops) VALUES (?, ?, ?, ?, ?)').run(l.id, rev, u.id, t, JSON.stringify(ops));
    return { rev, t, id: l.id };
  });
  anAlle(res.id, 'ops', { rev: res.rev, ops, von: u.anzeige, client, zeit: res.t });
  return { rev: res.rev };
});
route('GET', '/api/lagen/:id/verlauf', (req, p) => {
  const u = angemeldet(req);
  const { l } = lageFuer(u, p.id);
  const rows = q('SELECT a.rev, a.zeit, a.ops, b.anzeige AS wer FROM aenderungen a LEFT JOIN benutzer b ON b.id = a.benutzer_id WHERE a.lage_id = ? ORDER BY a.rev DESC LIMIT 200').all(l.id);
  return { verlauf: rows.map((r) => { const ops = JSON.parse(r.ops); return { rev: r.rev, zeit: r.zeit, wer: r.wer || 'gelöschter Benutzer', neu: ops.filter((o) => o.v).length, weg: ops.filter((o) => !o.v).length }; }) };
});
// Live-Verbindung: zuerst verpasste Änderungen (oder die ganze Lage), danach jede neue Änderung sofort
route('GET', '/api/lagen/:id/live', (req, p, res, url) => {
  const u = angemeldet(req);
  const { l, r } = lageFuer(u, p.id);
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
  res.write('retry: 3000\n\n');
  const seit = parseInt(url.searchParams.get('seit'), 10);
  let verpasst = null;
  if (seit > 0 && seit <= l.rev) {
    verpasst = q('SELECT rev, ops, zeit FROM aenderungen WHERE lage_id = ? AND rev > ? ORDER BY rev LIMIT 501').all(l.id, seit);
    if (verpasst.length > 500 || (verpasst.length && verpasst[0].rev !== seit + 1)) verpasst = null;
  }
  sende(res, 'info', { titel: l.titel, recht: r, archiviert: !!l.archiviert });
  if (verpasst) for (const v of verpasst) sende(res, 'ops', { rev: v.rev, ops: JSON.parse(v.ops), zeit: v.zeit });
  else sende(res, 'voll', { rev: l.rev, zustand: JSON.parse(l.zustand) });
  const c = { res, user: { id: u.id, anzeige: u.anzeige }, client: text(url.searchParams.get('client'), 40) };
  if (!live.has(l.id)) live.set(l.id, new Set());
  live.get(l.id).add(c);
  anAlle(l.id, 'anwesend', { namen: anwesende(l.id) });
  req.on('close', () => {
    const s = live.get(l.id); if (!s) return;
    s.delete(c);
    if (!s.size) live.delete(l.id); else anAlle(l.id, 'anwesend', { namen: anwesende(l.id) });
  });
  return undefined; // Antwort bleibt offen
});

// ---------- App-Dateien (optional: der Server liefert die App gleich mit) ----------
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.pbf': 'application/x-protobuf' };
function datei(req, res, url) {
  if (!CONF.appOrdner || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') { res.writeHead(302, { Location: '/privat/' }); res.end(); return true; }
  if (rel.endsWith('/')) rel += 'index.html';
  const basis = path.resolve(CONF.appOrdner);
  const p = path.resolve(basis, '.' + rel);
  if (!p.startsWith(basis + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) return false;
  let inhalt = fs.readFileSync(p);
  // App vom gleichen Server: Live-Zusammenarbeit automatisch mit diesem Server verbinden
  if (rel === '/privat/index.html') inhalt = Buffer.from(inhalt.toString('utf8').replace('window.LAGE_CFG = { ', 'window.LAGE_CFG = { live: location.origin, '), 'utf8');
  res.writeHead(200, { 'Content-Type': TYPEN[path.extname(p).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': path.extname(p) === '.html' ? 'no-cache' : 'max-age=600', 'Referrer-Policy': 'no-referrer' });
  res.end(req.method === 'HEAD' ? undefined : inhalt);
  return true;
}

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { json(res, 400, { fehler: 'Ungültige Adresse.' }); return; }
  const r = routen.find((x) => x.method === req.method && x.re.test(url.pathname));
  if (!r) {
    try { if (datei(req, res, url)) return; } catch (e) { /* weiter zu 404 */ }
    json(res, 404, { fehler: 'Nicht gefunden.' }); return;
  }
  try {
    const out = await r.fn(req, r.re.exec(url.pathname).groups || {}, res, url);
    if (out !== undefined) json(res, 200, out);
  } catch (e) {
    if (e instanceof Fehler) json(res, e.status, { fehler: e.message, code: e.code });
    else { console.error(e); if (!res.headersSent) json(res, 500, { fehler: 'Serverfehler.' }); else res.end(); }
  }
});
server.requestTimeout = 0; // Live-Verbindungen bleiben offen
server.headersTimeout = 30000;
server.keepAliveTimeout = 65000;

aufraeumen();
setInterval(aufraeumen, 3600000).unref();
server.listen(CONF.port, () => console.log('Polizei Lagekarte Live ' + VERSION + ' läuft auf Port ' + CONF.port + ' · Daten: ' + CONF.daten));
const ende = () => { server.close(); for (const s of live.values()) for (const c of s) c.res.end(); try { db.close(); } catch (e) {} process.exit(0); };
process.on('SIGTERM', ende);
process.on('SIGINT', ende);
module.exports = { server };
