/* Handy-Alarm – gemeinsamer Kern (Zentrale, Handy-Seite und später die native App mit Capacitor).
   Alles, was mit Daten zu tun hat, steht hier, damit die native App denselben Code nutzen kann.

   Firestore (Projekt asue-e0f21):
     al_einladungen/{CODE}       { pid, name, aktiv, t, by }           Einladung pro Person (CODE = 8 Zeichen)
     al_geraete/{uid}            { inv, pid, name, t, ua, seen, push }  angemeldetes Handy (uid = anonyme Kennung)
     al_alarme/{aid}             { aktiv, test, t, stw, adr, bem, lat, lng, by, ende }
     al_alarme/{aid}/antw/{pid}  { st: 'komme'|'nicht', eta, pid, name, t }   eine Rückmeldung pro Person
   push = { typ: 'fcm', tok, t } sobald Push eingerichtet ist (Cloud Function verschickt dann die Meldung). */
(function () {
'use strict';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // ohne 0/O, 1/I
const A = {
  STW: ['Brand', 'Brand Wohnhaus', 'BMA', 'Verkehrsunfall', 'Elementar', 'Öl / Chemie', 'Technische Hilfe', 'Tierrettung', 'Personenrettung'],
  ETA: [5, 10, 15, 20],
  AKTIV_MS: 3 * 3600 * 1000,                       // ein Alarm gilt höchstens 3 Std. als «laufend»
  code() { const r = new Uint32Array(8); crypto.getRandomValues(r); return Array.from(r, x => ABC[x % ABC.length]).join(''); },
  fmtCode: c => String(c || '').replace(/^(.{4})(.{4})$/, '$1-$2'),
  cleanCode: c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8),
  laeuft: a => !!(a && a.aktiv && Date.now() - (a.t || 0) < A.AKTIV_MS),

  /* ---------- Zentrale (Konto) ---------- */
  async einladen(F, fs, person, by) {
    const code = A.code();
    await F.setDoc(F.doc(fs, 'al_einladungen', code), { pid: person.id, name: A.name(person), aktiv: true, t: Date.now(), by: by || '' });
    return code;
  },
  async ausloesen(F, fs, a) {
    const ref = F.doc(F.collection(fs, 'al_alarme'));
    const d = { aktiv: true, test: !!a.test, t: Date.now(), stw: a.stw || '', adr: a.adr || '', bem: a.bem || '', lat: a.lat ?? null, lng: a.lng ?? null, by: a.by || '' };
    await F.setDoc(ref, d);
    return ref.id;
  },
  beenden: (F, fs, aid) => F.updateDoc(F.doc(fs, 'al_alarme', aid), { aktiv: false, ende: Date.now() }),

  /* ---------- Handy (anonym) ---------- */
  async anmelden(F, fs, uid, code) {
    const inv = await F.getDoc(F.doc(fs, 'al_einladungen', code));
    if (!inv.exists() || !inv.data().aktiv) throw Object.assign(new Error('Code unbekannt'), { code: 'not-found' });
    const v = inv.data(), d = { inv: code, pid: v.pid, name: v.name, t: Date.now(), ua: A.ua(), seen: Date.now() };
    await F.setDoc(F.doc(fs, 'al_geraete', uid), d);
    return d;
  },
  antworten: (F, fs, aid, dev, st, eta) => F.setDoc(F.doc(fs, 'al_alarme', aid, 'antw', dev.pid), { st, eta: st === 'komme' && eta ? eta : null, pid: dev.pid, name: dev.name, t: Date.now() }),
  /* Neuster Alarm live. cb(alarm | null) */
  watchAlarm(F, fs, cb, err) {
    return F.onSnapshot(F.query(F.collection(fs, 'al_alarme'), F.orderBy('t', 'desc'), F.limit(1)), s => { const d = s.docs[0]; cb(d ? { id: d.id, ...d.data() } : null); }, err || (() => {}));
  },
  watchAntw: (F, fs, aid, cb, err) => F.onSnapshot(F.collection(fs, 'al_alarme', aid, 'antw'), s => cb(s.docs.map(d => d.data())), err || (() => {})),

  /* ---------- Auswertung ---------- */
  name: p => [p.grad, p.vorname, p.name].filter(Boolean).join(' '),
  /* personen = Stammdaten, antw = Rückmeldungen, geraete = angemeldete Handys */
  zaehlen(personen, antw, geraete) {
    const by = new Map(antw.map(a => [a.pid, a])), mitHandy = new Set(geraete.map(g => g.pid));
    const komme = antw.filter(a => a.st === 'komme').sort((a, b) => (a.eta || 99) - (b.eta || 99) || a.t - b.t);
    const nicht = antw.filter(a => a.st === 'nicht');
    const offen = personen.filter(p => mitHandy.has(p.id) && !by.has(p.id));
    return { komme, nicht, offen, ohneHandy: personen.filter(p => !mitHandy.has(p.id)) };
  },
  ua() { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Gerät'; },

  /* ---------- Alarmton (Sirene über WebAudio) ----------
     iPhone/Safari spielt Ton nur, wenn vorher einmal auf die Seite getippt wurde → A.ton.freigeben() beim ersten Tipp. */
  ton: (function () {
    let ctx = null, timer = null, nodes = [];
    const get = () => { if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctx = new C(); } return ctx; };
    function ton(t0, f1, f2, dur) {
      const c = get(), o = c.createOscillator(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f1, t0); o.frequency.linearRampToValueAtTime(f2, t0 + dur / 2); o.frequency.linearRampToValueAtTime(f1, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.05); g.gain.setValueAtTime(0.35, t0 + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02); nodes.push(o);
    }
    return {
      freigeben() { const c = get(); if (c && c.state !== 'running') c.resume().catch(() => {}); if (c) { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } },
      bereit: () => !!(ctx && ctx.state === 'running'),
      start(sek) {
        const c = get(); if (!c) return false; if (c.state !== 'running') c.resume().catch(() => {});
        this.stop(); const end = Date.now() + (sek || 60) * 1000;
        const loop = () => { if (Date.now() > end) return this.stop(); ton(c.currentTime + 0.02, 650, 1250, 1.6); };
        loop(); timer = setInterval(loop, 1700);
        if (navigator.vibrate) navigator.vibrate([600, 300, 600, 300, 600, 300, 600]);
        return c.state === 'running';
      },
      stop() { clearInterval(timer); timer = null; nodes.forEach(o => { try { o.stop(); } catch (e) {} }); nodes = []; if (navigator.vibrate) navigator.vibrate(0); },
      laeuft: () => !!timer
    };
  })()
};
window.FWAlarm = A;
})();
