#!/usr/bin/env node
/* Alarmeingang – Server-Programm (Bastian 2027-01-01: «das Programm läuft zukünftig eher auf eigenem Server»).

   Was es tut:
   1. Verbindet sich mit dem Alarm-Postfach (IMAP, verschlüsselt) und wartet dort auf neue Mails (IDLE, meist innert Sekunden).
   2. Liest jede neue Mail mit web/shared/fwalarmmail.js – GENAU dasselbe Modul wie das Testfeld der Kachel «Alarmeingang».
   3. Schreibt das Ergebnis nach Firebase: config/alarmeingang_log (letzte 30 Mails) und jede Minute ein Lebenszeichen
      nach config/alarmeingang_status. Die Kachel zeigt damit «Verbunden» (grün) oder «Meldet sich nicht mehr» (rot).
   Einstellungen (Betrieb, erlaubte Absender, Stichwörter ohne Einsatz, Folgealarm) kommen aus config/alarmeingang (Kachel › Zahnrad).

   WICHTIG: Es eröffnet noch KEINEN Einsatz. Der Ablauf der Alarmmeldung ist noch nicht geklärt (Stand 2027-01-01).
   Der Betrieb «Probebetrieb» zeigt nur an. Die Stelle für später ist einsatzEroeffnen() unten.

   Nur Verbindungen nach aussen (Postfach Port 993, Firebase Port 443). Am Server muss nichts von aussen geöffnet werden.

   Start:   node index.js                  (liest .env im gleichen Ordner)
   Test:    node index.js --test datei.txt (liest nur die Datei, ohne Postfach und ohne Firebase)
   Anleitung: README.md */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const AM = require('../../web/shared/fwalarmmail.js');

const VERSION = '1.0.0';
const DIR = __dirname;

/* ---------- .env lesen (ohne Zusatzpaket) ---------- */
function envLaden() {
  const f = path.join(DIR, '.env');
  if (!fs.existsSync(f)) return;
  for (const z of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = z.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (!m || z.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const log = (...a) => console.log(new Date().toISOString(), ...a);

/* ---------- Testmodus: eine Textdatei lesen und zeigen, was erkannt wird ---------- */
const ti = process.argv.indexOf('--test');
if (ti > 0) {
  const datei = process.argv[ti + 1];
  if (!datei || !fs.existsSync(datei)) { console.error('Bitte eine Textdatei angeben: node index.js --test datei.txt'); process.exit(2); }
  const r = AM.pruefen({ von: '', betreff: '', text: fs.readFileSync(datei, 'utf8'), t: Date.now() }, { stichwortAus: ['Probealarm', 'Testalarm', 'Testmeldung'] }, []);
  console.log(JSON.stringify({ art: r.art, grund: r.grund, felder: r.felder, koord: r.koord, koords: r.koords }, null, 2));
  process.exit(0);
}

envLaden();
const E = process.env;
const fehlt = ['IMAP_HOST', 'IMAP_USER', 'IMAP_PASS'].filter(k => !E[k]);
if (fehlt.length) { console.error('Fehlt in .env: ' + fehlt.join(', ') + ' (Vorlage: beispiel.env)'); process.exit(2); }
if (!E.GOOGLE_APPLICATION_CREDENTIALS) { console.error('Fehlt in .env: GOOGLE_APPLICATION_CREDENTIALS (Datei des Firebase-Dienstkontos, siehe README.md)'); process.exit(2); }
if (!path.isAbsolute(E.GOOGLE_APPLICATION_CREDENTIALS)) E.GOOGLE_APPLICATION_CREDENTIALS = path.join(DIR, E.GOOGLE_APPLICATION_CREDENTIALS);

if (!fs.existsSync(E.GOOGLE_APPLICATION_CREDENTIALS)) { console.error('Dienstkonto-Datei nicht gefunden: ' + E.GOOGLE_APPLICATION_CREDENTIALS); process.exit(2); }
process.on('unhandledRejection', e => log('Fehler:', e && e.message ? e.message : e));
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ credential: applicationDefault(), projectId: E.FIREBASE_PROJECT || 'asue-e0f21' });
const db = getFirestore();
const D_CFG = db.doc('config/alarmeingang'), D_ST = db.doc('config/alarmeingang_status'), D_LOG = db.doc('config/alarmeingang_log');

const START = Date.now();
const S = { cfg: { betrieb: 'aus' }, verbunden: false, fehler: '', letzteMail: null, client: null };
const postfach = () => { const [u, d] = String(E.IMAP_USER).split('@'); return d ? u.slice(0, 2) + '…@' + d : u.slice(0, 2) + '…'; };

/* Stand (letzte gelesene Mail) im Ordner, damit nach einem Neustart keine Mail doppelt kommt */
const STAND = path.join(DIR, 'stand.json');
const stand = (() => { try { return JSON.parse(fs.readFileSync(STAND, 'utf8')); } catch (e) { return {}; } })();
const standSpeichern = () => { try { fs.writeFileSync(STAND, JSON.stringify(stand)); } catch (e) { log('Stand nicht gespeichert:', e.message); } };

/* ---------- Lebenszeichen ---------- */
async function lebenszeichen() {
  try {
    await D_ST.set({ t: Date.now(), start: START, version: VERSION, host: os.hostname().slice(0, 40), postfach: postfach(),
      verbunden: S.verbunden, fehler: String(S.fehler || '').slice(0, 300), betrieb: S.cfg.betrieb || 'aus', letzteMail: S.letzteMail });
  } catch (e) { log('Lebenszeichen nicht gesendet:', e.message); }
}
setInterval(lebenszeichen, 60000);

/* ---------- Einstellungen aus der Kachel ---------- */
D_CFG.onSnapshot(d => {
  const alt = S.cfg.betrieb;
  S.cfg = d.exists ? d.data() : { betrieb: 'aus' };
  log('Einstellungen: Betrieb', S.cfg.betrieb);
  if (alt !== S.cfg.betrieb) { if (S.cfg.betrieb === 'aus') trennen(); else verbinden(); }
  lebenszeichen();
}, e => { S.fehler = 'Einstellungen: ' + e.message; log(S.fehler); });

/* ---------- Eine Mail verarbeiten ---------- */
async function verarbeiten(quelle, uid) {
  const m = await simpleParser(quelle);
  const text = (m.text && m.text.trim()) || AM.ohneHtml(m.html || '');
  const mail = { von: (m.from && m.from.text) || '', betreff: m.subject || '', text, t: (m.date && m.date.getTime()) || Date.now() };
  const id = String(m.messageId || `uid-${uid}`).slice(0, 200);
  let neu = null;
  await db.runTransaction(async tx => {
    neu = null;
    const doc = await tx.get(D_LOG);
    const mails = doc.exists && Array.isArray(doc.data().mails) ? doc.data().mails : [];
    if (mails.some(x => x.id === id)) return;                       // schon da (z. B. nach Neustart)
    const r = AM.pruefen(mail, S.cfg, mails);
    const eintrag = { id, t: Date.now(), gesendet: mail.t, von: mail.von.slice(0, 200), betreff: mail.betreff.slice(0, 300), text: text.slice(0, 8000),
      art: r.art, grund: r.grund, erg: { felder: r.felder }, koord: r.koord || null, zeitT: r.zeitT || null, betrieb: S.cfg.betrieb || 'aus' };
    if (r.zu) eintrag.zu = r.zu;
    tx.set(D_LOG, { mails: [eintrag, ...mails].slice(0, 30), t: Date.now() });
    neu = eintrag;
  });
  if (neu) {
    log(`Mail ${id}: ${neu.art} – ${neu.grund}`);
    if (S.cfg.betrieb === 'einsatz' && (neu.art === 'einsatz' || neu.art === 'unklar')) einsatzEroeffnen(neu);
  }
  S.letzteMail = Date.now();
}

/* Kommt, sobald der Ablauf der Alarmmeldung geklärt ist (Bastian). Bis dahin absichtlich leer:
   kein automatischer Einsatz. Die Kachel lässt den Betrieb «einsatz» auch noch nicht wählen. */
function einsatzEroeffnen(eintrag) { log('Einsatz eröffnen ist noch nicht eingebaut – nur angezeigt:', eintrag.id); }

/* ---------- Postfach ---------- */
let warte = 5000, timer = null, laeuft = false;
async function verbinden() {
  if (laeuft || S.cfg.betrieb === 'aus') return;
  laeuft = true; clearTimeout(timer);
  const c = new ImapFlow({ host: E.IMAP_HOST, port: +(E.IMAP_PORT || 993), secure: true, auth: { user: E.IMAP_USER, pass: E.IMAP_PASS }, logger: false });
  S.client = c;
  c.on('error', e => { S.fehler = e.message; log('Postfach-Fehler:', e.message); });
  c.on('close', () => { S.verbunden = false; laeuft = false; S.client = null; lebenszeichen(); if (S.cfg.betrieb !== 'aus') neuVersuch(); });
  try {
    await c.connect();
    const box = await c.mailboxOpen(E.IMAP_ORDNER || 'INBOX');
    // Beim allerersten Start nur neue Mails, nicht das ganze Postfach
    if (!stand.uid || stand.validity !== String(box.uidValidity)) { stand.uid = box.uidNext - 1; stand.validity = String(box.uidValidity); standSpeichern(); }
    S.verbunden = true; S.fehler = ''; warte = 5000; lebenszeichen();
    log('Verbunden mit', postfach(), 'Ordner', box.path);
    await abholen(c);
    c.on('exists', () => abholen(c).catch(e => log('Abholen:', e.message)));
  } catch (e) {
    S.verbunden = false; S.fehler = e.responseText || e.message; log('Verbinden fehlgeschlagen:', S.fehler);
    laeuft = false; S.client = null; try { c.close(); } catch (x) {} lebenszeichen(); neuVersuch();
  }
}
let holt = false;
async function abholen(c) {
  if (holt) return; holt = true;
  try {
    const neu = [];
    for await (const msg of c.fetch(`${stand.uid + 1}:*`, { uid: true, source: true }, { uid: true })) if (msg.uid > stand.uid) neu.push(msg);
    for (const msg of neu.sort((a, b) => a.uid - b.uid)) {
      try { await verarbeiten(msg.source, msg.uid); } catch (e) { log('Mail nicht verarbeitet:', msg.uid, e.message); }
      stand.uid = msg.uid; standSpeichern();
    }
  } finally { holt = false; }
}
function neuVersuch() { clearTimeout(timer); timer = setTimeout(verbinden, warte); warte = Math.min(warte * 2, 300000); }
function trennen() { clearTimeout(timer); if (S.client) S.client.logout().catch(() => {}); S.verbunden = false; }

process.on('SIGINT', () => { trennen(); S.verbunden = false; lebenszeichen().finally(() => process.exit(0)); });
process.on('SIGTERM', () => { trennen(); S.verbunden = false; lebenszeichen().finally(() => process.exit(0)); });
log('Alarmeingang', VERSION, 'startet');
lebenszeichen();
