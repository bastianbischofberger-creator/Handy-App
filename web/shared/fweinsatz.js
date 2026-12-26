/* Welcher Einsatz im Einsatzleiter gehört zu diesem Gerät? – gemeinsames Bauteil (Bastian 2026-12-26: «Checklisten sind immer gespiegelt»).
   Apps ausserhalb des Einsatzleiters (Chemiewehr GAMS, Strassenrettung) schreiben ihre Häkchen in denselben Einsatz wie der Einsatzleiter.
   Wahl: aktiver Einsatz der Startseite (fw-einsatz: el_id, sonst gleiche Zeit t / fw-Schlüssel), sonst (auch wenn jener beendet ist) der neuste offene der letzten 3 Tage.
     const stop = FWEinsatz.folge(F, fs, (id, E) => { … });   // E = Daten von el_einsaetze/{id} oder null; id null = kein offener Einsatz
     FWEinsatz.journal(F, fs, id, text, dev)                   // Eintrag ins Einsatzjournal (journale/{id}/eintraege)
     FWEinsatz.wer()                                           // Autor = Rolle (Name), wie im Einsatzleiter */
(function () {
  'use strict';
  const AKTIV_MAX = 3 * 86400000;
  const fw = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } };
  function waehle(list) {
    const e = fw(), offen = list.filter(x => !x.closed && x.t && Date.now() - x.t < AKTIV_MAX && (Date.now() - x.t < 12 * 3600e3 || (x.upd && Date.now() - x.upd < 3 * 3600e3)));   // wie Einsatzleiter: nur frische offene von selbst
    // beendeter Einsatz auf dem Gerät gemerkt → der neuste laufende (Bastian 2026-12-26: «sollte doch der neuste aufleuchten»)
    if (e && e.el_id) { const m = list.find(x => x.id === e.el_id); if (m && !m.closed) return m.id; }
    if (e && e.t) { const m = list.find(x => x.t === e.t || x.fw === 'fw-' + e.t); if (m && !m.closed) return m.id; }
    return offen[0] ? offen[0].id : null;
  }
  function folge(F, fs, cb) {
    let list = [], id, unE = null;
    const neu = () => {
      const n = waehle(list); if (n === id) return;
      if (unE) { unE(); unE = null; }
      id = n; cb(id, null);
      if (id) unE = F.onSnapshot(F.doc(fs, 'el_einsaetze', id), d => cb(id, d.exists() ? { id: d.id, ...d.data() } : null), () => {});
    };
    const unL = F.onSnapshot(F.query(F.collection(fs, 'el_einsaetze'), F.orderBy('t', 'desc'), F.limit(15)), q => { list = q.docs.map(d => ({ id: d.id, ...d.data() })); neu(); }, () => {});
    const onFw = () => neu(), onSt = ev => { if (ev.key === 'fw-einsatz') neu(); };
    addEventListener('fw-einsatz', onFw); addEventListener('storage', onSt);
    return () => { unL(); if (unE) unE(); removeEventListener('fw-einsatz', onFw); removeEventListener('storage', onSt); };
  }
  function wer(user) {
    let z = null; try { z = window.FWZugriff && FWZugriff.read(); } catch (e) {}
    if (z) { const rolle = z.admin ? 'Administrator' : (z.rolle || ''), name = (z.name || '').trim(), r = (name && name !== rolle ? (rolle ? rolle + ' (' + name + ')' : name) : rolle); if (r) return r; }
    return user && user.email ? user.email.split('@')[0] : '';
  }
  function journal(F, fs, id, text, dev, user) {
    const now = Date.now(), jid = now.toString(36) + Math.random().toString(36).slice(2, 8);
    return F.setDoc(F.doc(fs, 'journale', id, 'eintraege', jid), { id: jid, t: now, text, src: 'checkliste', who: wer(user) || dev, dev, created: now }).catch(() => {});
  }
  window.FWEinsatz = { folge, journal, wer, fw };
})();
