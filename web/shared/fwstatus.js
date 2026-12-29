/* Zustand eines Einsatzes – eine Regel für die ganze Plattform (Bastian 2026-12-27):
     Offen       → alle arbeiten daran.
     Geschlossen → in allen Apps auf allen Geräten zu, nur noch ansehen. Wieder eröffnen während der Frist
                   (Einstellungen › Plattform, Standard 24 Std.) mit dem Recht «Einsatz schliessen und wieder eröffnen»,
                   danach nur noch mit dem Recht «Einsatz archivieren».
     Archiviert  → endgültig abgelegt, nichts mehr änderbar, nicht mehr wieder eröffnen.
   Übungen (Startseite «Einsatz auslösen › Übung», el_einsaetze.uebung === true) werden geschlossen, nie archiviert,
   und 24 Std. nach dem Schliessen automatisch gelöscht (nur mit eindeutiger Markierung, nie nach dem Namen).
   Rechte: Einstellungen › Rollen › Einsatzarchiv («abschliessen», «archivieren»).

   Daten: config/fw_abschluss (wie bisher «k<Zeit>» = geschlossen um), neu:
     a<id> archiviert um · av<id> von · kv<id> geschlossen von · w<id> zuletzt wieder eröffnet um · wv<id> von
     u<id> true = Übung (beim Schliessen gesetzt, falls el_einsaetze.uebung) · d<id> Übung gelöscht um
   <id> = Zeit des Einsatzes («fw-<Zeit>»), bei Einsätzen ohne Startseite der Schlüssel selbst («x-…»).
   Apps ohne eigenen Zugriff auf diese Liste lesen die Kopie auf dem Gerät (localStorage «fw-abschluss»),
   die Startseite, Einsatzleiter und Einsatzarchiv laufend nachführen. */
(function () {
  'use strict';
  const CACHE = 'fw-abschluss';
  const UEB_STD = 24;            // Übungen: so viele Stunden nach dem Schliessen gelöscht (Bastian 2026-12-27)
  const id = key => /^fw-\d+$/.test(key || '') ? key.slice(3) : String(key || '');
  const darf = (r) => !window.FWZugriff || window.FWZugriff.darf('archiv', r);
  // Schliessen (und innerhalb der Frist wieder eröffnen) darf, wer eines dieser Rechte hat – unabhängig davon, ob die Rolle das Einsatzarchiv hat:
  // Einsatzarchiv «abschliessen»/«archivieren», Einsatzleiter «schliessen», Führungsunterstützung «schliessen»
  const darfIn = (app, r) => !window.FWZugriff || window.FWZugriff.darf(app, r);
  const darfSchliessen = () => darf('abschliessen') || darf('archivieren') || darfIn('einsatzleiter', 'schliessen') || darfIn('fu', 'schliessen');
  const fristStd = () => { try { const p = window.FWPlattform && FWPlattform.get(); const n = p && +p.wiederStd; return n >= 1 && n <= 720 ? n : 24; } catch (e) { return 24; } };

  function merke(abs) { try { localStorage.setItem(CACHE, JSON.stringify(abs || {})); } catch (e) {} }
  function cache() { try { return JSON.parse(localStorage.getItem(CACHE) || '{}') || {}; } catch (e) { return {}; } }

  /* Zustand aus der Liste lesen: { z: 'offen'|'zu'|'arch', zu, zuVon, arch, archVon, ueb, frist (Ende der Frist) } */
  function info(abs, key, fallbackZu) {
    abs = abs || {}; const i = id(key), zu = abs['k' + i] || fallbackZu || 0, arch = abs['a' + i] || 0;
    const z = arch ? 'arch' : zu ? 'zu' : 'offen';
    return { z, zu, zuVon: abs['kv' + i] || '', arch, archVon: abs['av' + i] || '', w: abs['w' + i] || 0, wVon: abs['wv' + i] || '',
      ueb: abs['u' + i] === true, frist: zu ? zu + fristStd() * 3600e3 : 0 };
  }
  // Darf diese Rolle den geschlossenen Einsatz wieder eröffnen? → { ok, warum }
  function kannWieder(I) {
    if (I.z === 'arch') return { ok: false, warum: 'Der Einsatz ist archiviert und kann nicht mehr wieder eröffnet werden.' };
    if (I.z !== 'zu') return { ok: false, warum: '' };
    const inFrist = Date.now() < I.frist;
    if (inFrist && darfSchliessen()) return { ok: true, inFrist };
    if (!inFrist && darf('archivieren')) return { ok: true, inFrist };
    return { ok: false, inFrist, warum: inFrist ? 'Deine Rolle darf keine Einsätze wieder eröffnen (Recht «Einsatz schliessen und wieder eröffnen»).'
      : `Die Frist von ${fristStd()} Std. ist abgelaufen. Wieder eröffnen kann jetzt nur noch, wer Einsätze archivieren darf (z. B. der Kommandant).` };
  }
  // Schnelle Prüfung für die Apps (Journal, Mehrfachereignisse, Atemschutz) vor «Wieder öffnen»: null = frei, sonst Text
  function sperre(key) {
    if (!/^fw-\d+$/.test(key || '')) return null;
    const I = info(cache(), key);
    if (I.z === 'arch') return 'Dieser Einsatz ist archiviert. Er kann nicht mehr geändert oder wieder eröffnet werden.';
    if (I.z === 'zu') return 'Dieser Einsatz ist zentral geschlossen. Wieder eröffnen geht nur für den ganzen Einsatz im Einsatzarchiv (mit dem Recht dazu).';
    return null;
  }

  // Archivierte Einsätze in den Listen der Apps ausblenden, wenn die Rolle sie nicht sehen darf (Recht Einsatzarchiv «archiv_sehen»
  // oder «archivieren», Bastian 2026-12-27). Nur archivierte, nie offene oder geschlossene. Liest die Kopie auf dem Gerät.
  const siehtArch = () => darf('archiv_sehen') || darf('archivieren');
  function verborgen(key) { if (!/^fw-\d+$/.test(key || '') || siehtArch()) return false; return info(cache(), key).z === 'arch'; }
  // Liste filtern: fwOf(x) liefert den Schlüssel «fw-<Zeit>» eines Eintrags
  const sichtbar = (list, fwOf) => (list || []).filter(x => !verborgen(fwOf ? fwOf(x) : x && x.fw));
  // Autor wie im Journal: Rolle (Name)
  function wer(user) {
    let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
    if (z) { const rolle = z.admin ? 'Administrator' : (z.rolle || ''), name = (z.name || '').trim(), r = name && name !== rolle ? (rolle ? rolle + ' (' + name + ')' : name) : rolle; if (r) return r; }
    return user && user.email ? user.email.split('@')[0] : '';
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const jEintrag = (F, fs, jid, text, who) => { const now = Date.now(), x = 'status-' + uid(); return F.setDoc(F.doc(fs, 'journale', jid, 'eintraege', x), { id: x, t: now, text, src: 'auto', who, created: now }); };

  /* Wieder eröffnen: alle Teile (Journale, Mehrfachereignisse, Atemschutz, Einsatzleiter, Bilder) wieder offen, Merker weg.
     g = { key, journale:[], mf:[], asue:[], bilder:[], el } (wie im Einsatzarchiv). → Anzahl Fehler */
  async function wiederEroeffnen(F, fs, user, g, src) {
    const now = Date.now(), who = wer(user), i = id(g.key), ops = [], txt = `Einsatz wieder eröffnet (${who || 'unbekannt'}, ${src || 'Einsatzarchiv'})`;
    (g.journale || []).forEach(j => { if (j.closed) ops.push(F.setDoc(F.doc(fs, 'journale', j.id), { closed: false, end: null }, { merge: true })); ops.push(jEintrag(F, fs, j.id, txt, who)); });
    (g.mf || []).filter(e => e.closed).forEach(e => { ops.push(F.setDoc(F.doc(fs, 'mf_ereignisse', e.id), { closed: false, end: null }, { merge: true }));
      ops.push(F.setDoc(F.doc(fs, 'mf_ereignisse', e.id, 'log', 'wieder-' + uid()), { t: now, text: txt, dev: src || 'Einsatzarchiv' })); });
    (g.asue || []).filter(e => e.closed).forEach(e => { ops.push(F.setDoc(F.doc(fs, 'einsaetze', e.id), { closed: false, end: null }, { merge: true }));
      ops.push(F.setDoc(F.doc(fs, 'einsaetze', e.id, 'log', 'wieder-' + uid()), { t: now, text: txt, dev: src || 'Einsatzarchiv' })); });
    (g.bilder || []).filter(e => e.closed).forEach(e => ops.push(F.setDoc(F.doc(fs, 'bi_einsaetze', e.id), { closed: false, end: null }, { merge: true })));
    if (g.el) ops.push(F.setDoc(F.doc(fs, 'el_einsaetze', g.el.id), { closed: false, end: null, upd: now }, { merge: true }));
    ops.push(F.setDoc(F.doc(fs, 'config', 'fw_abschluss'), { ['k' + i]: F.deleteField(), ['w' + i]: now, ['wv' + i]: who, t: now }, { merge: true }));
    const r = await Promise.allSettled(ops); r.filter(x => x.status === 'rejected').forEach(x => console.warn('Wieder eröffnen', x.reason));
    return r.filter(x => x.status === 'rejected').length;
  }
  /* Archivieren: endgültig ablegen (nur geschlossene, nie Übungen). → Anzahl Fehler */
  async function archivieren(F, fs, user, g) {
    const now = Date.now(), who = wer(user), i = id(g.key), ops = [];
    (g.journale || []).forEach(j => ops.push(jEintrag(F, fs, j.id, `Einsatz archiviert (${who || 'unbekannt'}). Er ist damit endgültig abgelegt.`, who)));
    if (g.el) ops.push(F.setDoc(F.doc(fs, 'el_einsaetze', g.el.id), { arch: now }, { merge: true }));
    ops.push(F.setDoc(F.doc(fs, 'config', 'fw_abschluss'), { ['a' + i]: now, ['av' + i]: who, ...(g.closedAt > 1 && !g.markZu ? { ['k' + i]: g.closedAt } : {}), t: now }, { merge: true }));
    const r = await Promise.allSettled(ops); r.filter(x => x.status === 'rejected').forEach(x => console.warn('Archivieren', x.reason));
    return r.filter(x => x.status === 'rejected').length;
  }

  /* Übungen 24 Std. nach dem Schliessen löschen. Läuft, wenn ein angemeldetes Gerät die Startseite oder das Einsatzarchiv öffnet
     (es gibt keinen Server, der es selbst tut) – höchstens alle 30 Min. pro Gerät. Gelöscht wird nur, was eindeutig als Übung
     markiert ist (el_einsaetze.uebung === true bzw. Merker u<Zeit>), nie nach dem Namen. Das Einsatzleiter-Dokument
     (die Markierung) wird zuletzt gelöscht, damit ein halb gelöschter Rest nie wie ein echter Einsatz aussieht. */
  const SUB = { journale: ['eintraege', 'lage', 'notizen', 'pendenzen', 'rpbild', 'vermisste'], einsaetze: ['teams', 'log'],
    mf_ereignisse: ['auftraege', 'res', 'log', 'checkin', 'files', 'inbox'], bi_einsaetze: ['fotos'], sp_plaene: ['eintraege', 'kontakte'] };
  const CHUNKS = { files: 1, fotos: 1 };
  async function loescheDoc(F, fs, coll, did) {
    for (const s of SUB[coll] || []) {
      const q = await F.getDocs(F.collection(fs, coll, did, s));
      for (const d of q.docs) {
        if (CHUNKS[s]) { const c = await F.getDocs(F.collection(fs, coll, did, s, d.id, 'chunks')).catch(() => null); if (c) for (const x of c.docs) await F.deleteDoc(x.ref); }
        await F.deleteDoc(d.ref);
      }
    }
    await F.deleteDoc(F.doc(fs, coll, did));
  }
  async function uebungLoeschen(F, fs, t) {
    const key = 'fw-' + t; let err = 0;
    const del = async (c, did) => { try { await loescheDoc(F, fs, c, did); } catch (e) { err++; console.warn('Übung löschen', c, did, e); } };
    for (const c of ['journale', 'einsaetze', 'mf_ereignisse', 'bi_einsaetze', 'sh_freigaben']) {
      let docs = []; try { docs = (await F.getDocs(F.query(F.collection(fs, c), F.where('fw', '==', key)))).docs.map(d => d.id); } catch (e) { err++; continue; }
      if (c === 'journale' && !docs.includes('fw' + t)) { try { if ((await F.getDoc(F.doc(fs, 'journale', 'fw' + t))).exists()) docs.push('fw' + t); } catch (e) {} }
      for (const did of docs) await del(c, did);
    }
    try { for (const d of (await F.getDocs(F.query(F.collection(fs, 'sp_plaene'), F.where('eid', '==', 'fw' + t)))).docs) await del('sp_plaene', d.id); } catch (e) { err++; }   // Brandwache-Pläne der Übung
    try { await F.deleteDoc(F.doc(fs, 'lk_skizzen', 'fw' + t)); } catch (e) { err++; }
    if (err) return err;   // Rest beim nächsten Mal; die Markierung bleibt bis alles weg ist
    try { await F.deleteDoc(F.doc(fs, 'el_einsaetze', 'fw' + t)); await F.setDoc(F.doc(fs, 'config', 'fw_abschluss'), { ['d' + t]: Date.now() }, { merge: true }); } catch (e) { return 1; }
    return 0;
  }
  async function aufraeumen(F, fs, opt) {
    opt = opt || {};
    if (window.FWDemo && FWDemo.on) return { n: 0 };
    let last = 0; try { last = +localStorage.getItem('fw-uebung-aufr') || 0; } catch (e) {}
    if (!opt.jetzt && Date.now() - last < 30 * 60000) return { n: 0 };
    try { localStorage.setItem('fw-uebung-aufr', String(Date.now())); } catch (e) {}
    let abs = {}; try { const d = await F.getDoc(F.doc(fs, 'config', 'fw_abschluss')); abs = d.exists() ? d.data() : {}; } catch (e) { return { n: 0, err: 1 }; }
    const ts = new Set();
    try { (await F.getDocs(F.query(F.collection(fs, 'el_einsaetze'), F.where('uebung', '==', true)))).docs.forEach(d => { const x = d.data(); if (/^fw\d+$/.test(d.id) && x.uebung === true) ts.add(d.id.slice(2)); }); } catch (e) {}
    Object.keys(abs).forEach(k => { const m = k.match(/^u(\d+)$/); if (m && abs[k] === true) ts.add(m[1]); });
    let n = 0, err = 0;
    for (const t of ts) {
      const zu = abs['k' + t]; if (!zu || abs['d' + t] || Date.now() - zu < UEB_STD * 3600e3) continue;
      const e = await uebungLoeschen(F, fs, t); if (e) err += e; else n++;
    }
    return { n, err };
  }

  window.FWStatus = { info, kannWieder, sperre, merke, cache, wer, wiederEroeffnen, archivieren, aufraeumen, fristStd, UEB_STD, id,
    darfSchliessen, siehtArch, verborgen, sichtbar, darfArchivieren: () => darf('archivieren') };
})();
