// Polizei Lagekarte · Zusatzmodul «Live-Zusammenarbeit» (App-Teil)
//
// Nur in der Polizei Lagekarte geladen (tools/build-privat.sh fügt das Skript ein), nie in der Feuerwehr-Lagekarte.
// Ohne Server-Adresse bleibt das Modul unsichtbar und die App arbeitet wie bisher nur lokal.
// Mit Server und Anmeldung: Lage auf dem Server des Kunden, alle Geräte in derselben Lage sehen Änderungen sofort.
//
// Ablauf: Jede lokale Änderung (save() in index.html) wird mit dem zuletzt bekannten Server-Stand verglichen.
// Geänderte Einträge (Symbole s:, Zonen/Linien l:, Kreise c:, Nadel pin) gehen als kleine Änderungen an den Server,
// der sie nummeriert speichert und an alle Geräte der Lage weitergibt (Server-Sent Events über fetch).
(function () {
  'use strict';
  const PFX = 'privatkarte.live.';
  const K = { server: PFX + 'server', token: PFX + 'token', user: PFX + 'benutzer', lage: PFX + 'lage' };
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} },
  };
  const clientId = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  let A = null; // Schnittstelle zur Lagekarte (index.html)
  let token = ls.get(K.token);
  let user = (() => { try { return JSON.parse(ls.get(K.user)); } catch (e) { return null; } })();

  const L = window.LageLive = {
    active: false, // gerade in einer Live-Lage
    lage: null, // { id, titel, recht, archiviert }
  };

  // ---------- Server ----------
  function server() {
    const fest = A && A.CFG.live;
    return String(fest || ls.get(K.server) || '').trim().replace(/\/+$/, '');
  }
  L.on = () => !!server();
  function normUrl(s) {
    s = String(s || '').trim().replace(/\/+$/, '');
    if (s && !/^https?:\/\//i.test(s)) s = 'https://' + s;
    return s;
  }
  class ApiFehler extends Error { constructor(m, status, code) { super(m); this.status = status; this.code = code; } }
  async function api(method, p, body) {
    let r;
    try {
      r = await fetch(server() + p, {
        method, cache: 'no-store',
        headers: Object.assign(token ? { Authorization: 'Bearer ' + token } : {}, body ? { 'Content-Type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) { throw new ApiFehler('Der Live-Server ist nicht erreichbar. Netz prüfen oder später nochmals versuchen.', 0); }
    let data = {};
    try { data = await r.json(); } catch (e) {}
    if (!r.ok) {
      const e = new ApiFehler(data.fehler || 'Fehler ' + r.status, r.status, data.code);
      if (r.status === 401 && p !== '/api/anmelden') abgemeldet();
      throw e;
    }
    return data;
  }
  function setUser(u) { user = u; ls.set(K.user, u ? JSON.stringify(u) : null); }
  function abgemeldet() {
    const war = L.active;
    token = null; ls.set(K.token, null); setUser(null);
    if (war) { leave(true); msg('Abgemeldet', 'Die Anmeldung ist abgelaufen. Du arbeitest wieder auf deiner eigenen Karte. Melde dich neu an, um weiter live mitzuarbeiten.'); }
  }

  // ---------- Umrechnung Zeichnung <-> Server-Stand ----------
  // Server-Stand: { 's:<id>': Symbol, 'l:<id>': Zone/Linie, 'c:<id>': Kreis, pin: Nadel }
  const ok = (n) => typeof n === 'number' && isFinite(n);
  const okPt = (p) => p && ok(p.latitude) && ok(p.longitude);
  function gueltig(art, v) {
    if (!v || typeof v !== 'object') return false;
    if (art === 's') return okPt(v.coordinate) && A.ITEM_TYPES.some((t) => t.id === v.typeId) && (v.typeId !== 'text' || typeof v.text === 'string');
    if (art === 'l') return Array.isArray(v.points) && v.points.every(okPt) && A.LINE_TYPES.some((t) => t.id === v.typeId);
    if (art === 'c') return okPt(v.coordinate) && Array.isArray(v.radii) && v.radii.every(ok);
    if (art === 'p') return okPt(v);
    return false;
  }
  function zuStand(d) {
    const z = {};
    const fix = (x) => { if (!x.id || !/^[A-Za-z0-9_-]{1,64}$/.test(x.id)) x.id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); return x.id; };
    (d.symbols || []).forEach((x) => { z['s:' + fix(x)] = x; });
    (d.lines || []).forEach((x) => { z['l:' + fix(x)] = x; });
    (d.circles || []).forEach((x) => { z['c:' + fix(x)] = x; });
    if (d.pin) z.pin = d.pin;
    return z;
  }
  function ausStand(z) {
    const d = { symbols: [], lines: [], circles: [] };
    Object.keys(z || {}).forEach((k) => {
      const v = z[k];
      if (k === 'pin') { if (gueltig('p', v)) d.pin = v; return; }
      const art = k[0], id = k.slice(2);
      if (!gueltig(art, v)) return;
      const it = Object.assign({}, v, { id });
      (art === 's' ? d.symbols : art === 'l' ? d.lines : d.circles).push(it);
    });
    return d;
  }
  const kopie = (v) => JSON.parse(JSON.stringify(v));

  // ---------- Abgleich ----------
  let synced = new Map(); // Schlüssel -> JSON des letzten bekannten Stands (Server + eigene gesendete Änderungen)
  let pending = new Map(); // Schlüssel -> Anzahl gesendeter, vom Server noch nicht bestätigter eigener Änderungen
  let outbox = []; // noch nicht angenommene Pakete [{ ops }]
  let rev = 0;
  let sending = false, dirtyTimer = null;
  function snapshot() {
    const m = new Map();
    const z = zuStand(A.drawing);
    Object.keys(z).forEach((k) => m.set(k, JSON.stringify(z[k])));
    return m;
  }
  // nach jeder lokalen Änderung (save) aufgerufen
  L.changed = function () {
    if (!L.active || readOnly()) return;
    clearTimeout(dirtyTimer);
    dirtyTimer = setTimeout(flush, 120);
  };
  function flush() {
    clearTimeout(dirtyTimer); dirtyTimer = null;
    if (!L.active || readOnly()) return;
    const cur = snapshot();
    const ops = [];
    cur.forEach((json, k) => { if (synced.get(k) !== json) ops.push({ k, v: JSON.parse(json) }); });
    synced.forEach((json, k) => { if (!cur.has(k)) ops.push({ k, v: null }); });
    if (!ops.length) return;
    ops.forEach((o) => {
      if (o.v) synced.set(o.k, JSON.stringify(o.v)); else synced.delete(o.k);
      pending.set(o.k, (pending.get(o.k) || 0) + 1);
    });
    for (let i = 0; i < ops.length; i += 1000) outbox.push({ ops: ops.slice(i, i + 1000) });
    senden();
  }
  async function senden() {
    if (sending || !outbox.length || !L.active) return;
    sending = true;
    const lageId = L.lage.id;
    try {
      while (outbox.length && L.active && L.lage.id === lageId) {
        await api('POST', '/api/lagen/' + encodeURIComponent(lageId) + '/aenderungen', { ops: outbox[0].ops, client: clientId });
        outbox.shift();
      }
      zeigeStatus();
    } catch (e) {
      if (e.status === 0) { setStatus('offline'); setTimeout(senden, 4000); } // kein Netz: später nochmals
      else if (e.status && e.status !== 401) {
        // Server lehnt ab (z. B. nur ansehen, abgeschlossen): eigene Änderungen verwerfen, Server-Stand neu laden
        outbox = []; pending.clear();
        msg('Änderung nicht übernommen', e.message);
        neuVerbinden(true);
      }
    } finally { sending = false; }
  }

  // Änderungen vom Server in die Zeichnung übernehmen (an Ort und Stelle, damit offene Auswahl/Bearbeitung gültig bleibt)
  let zeigerUnten = false, warteschlange = [];
  document.addEventListener('pointerdown', () => { zeigerUnten = true; }, true);
  const zeigerHoch = () => { zeigerUnten = false; if (warteschlange.length) setTimeout(abarbeiten, 50); };
  document.addEventListener('pointerup', zeigerHoch, true);
  document.addEventListener('pointercancel', zeigerHoch, true);
  function abarbeiten() {
    if (zeigerUnten || !L.active) return; // während Ziehen/Zeichnen nichts unter dem Finger austauschen
    const q = warteschlange; warteschlange = [];
    if (!q.length) return;
    if (dirtyTimer) flush(); // eigene ungesendete Änderungen zuerst in den Versand
    let neu = false;
    q.forEach((ev) => { if (anwenden(ev)) neu = true; });
    if (neu) A.renderDrawing();
  }
  function anwenden(ev) {
    if (ev.typ === 'voll') {
      rev = ev.rev;
      synced = new Map();
      Object.keys(ev.zustand).forEach((k) => synced.set(k, JSON.stringify(ev.zustand[k])));
      const d = ausStand(ev.zustand);
      // eigene, noch nicht angenommene Änderungen (z. B. offline gemacht) obendrauf
      outbox.forEach((b) => b.ops.forEach((o) => setzeIn(d, o.k, o.v)));
      outbox.forEach((b) => b.ops.forEach((o) => { if (o.v) synced.set(o.k, JSON.stringify(o.v)); else synced.delete(o.k); }));
      pending = new Map();
      outbox.forEach((b) => b.ops.forEach((o) => pending.set(o.k, (pending.get(o.k) || 0) + 1)));
      A.drawing = d;
      return true;
    }
    if (ev.rev <= rev) return false; // schon bekannt
    rev = ev.rev;
    const eigene = ev.client === clientId;
    let geaendert = false;
    ev.ops.forEach((o) => {
      if (eigene) { const n = (pending.get(o.k) || 0) - 1; if (n > 0) pending.set(o.k, n); else pending.delete(o.k); return; }
      if (pending.get(o.k)) return; // eigene neuere Änderung unterwegs: die gewinnt auf dem Server ohnehin
      if (o.v) synced.set(o.k, JSON.stringify(o.v)); else synced.delete(o.k);
      if (setzeIn(A.drawing, o.k, o.v)) geaendert = true;
    });
    return geaendert;
  }
  function setzeIn(d, k, v) {
    if (k === 'pin') {
      if (v && gueltig('p', v)) d.pin = kopie(v); else delete d.pin;
      return true;
    }
    const art = k[0], id = k.slice(2);
    const arr = art === 's' ? d.symbols : art === 'l' ? d.lines : art === 'c' ? (d.circles || (d.circles = [])) : null;
    if (!arr) return false;
    const i = arr.findIndex((x) => x.id === id);
    if (!v) { if (i >= 0) { arr.splice(i, 1); return true; } return false; }
    if (!gueltig(art, v)) return false;
    const it = Object.assign(kopie(v), { id });
    if (i >= 0) { const o = arr[i]; Object.keys(o).forEach((x) => delete o[x]); Object.assign(o, it); } else arr.push(it);
    return true;
  }

  // ---------- Live-Verbindung ----------
  let stream = null, backoff = 1000, retryTimer = null, status = 'aus', namen = [];
  function verbinden() {
    if (!L.active) return;
    clearTimeout(retryTimer);
    if (stream) stream.abort();
    const ctrl = new AbortController();
    stream = ctrl;
    const lageId = L.lage.id;
    setStatus(status === 'live' ? 'live' : 'verbinde');
    fetch(server() + '/api/lagen/' + encodeURIComponent(lageId) + '/live?seit=' + rev + '&client=' + clientId, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'text/event-stream' }, cache: 'no-store', signal: ctrl.signal,
    }).then(async (r) => {
      if (r.status === 401) { abgemeldet(); return; }
      if (r.status === 404 || r.status === 403) { leave(true); msg('Lage nicht mehr verfügbar', 'Diese Live-Lage gibt es nicht mehr oder du hast keinen Zugriff mehr. Du arbeitest wieder auf deiner eigenen Karte.'); return; }
      if (!r.ok || !r.body) throw new Error('http ' + r.status);
      backoff = 1000;
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          let ev = 'message', data = '';
          block.split('\n').forEach((z) => {
            if (z.startsWith('event:')) ev = z.slice(6).trim();
            else if (z.startsWith('data:')) data += z.slice(5).trim();
          });
          if (data && stream === ctrl) ereignis(ev, JSON.parse(data));
        }
      }
      throw new Error('ende');
    }).catch(() => {
      if (stream !== ctrl || !L.active) return;
      setStatus('offline');
      retryTimer = setTimeout(verbinden, backoff);
      backoff = Math.min(backoff * 2, 15000);
    });
  }
  function neuVerbinden(voll) { if (voll) rev = 0; verbinden(); }
  function ereignis(ev, d) {
    if (ev === 'voll') { warteschlange.push({ typ: 'voll', rev: d.rev, zustand: d.zustand }); abarbeiten(); setStatus('live'); senden(); }
    else if (ev === 'ops') { warteschlange.push({ rev: d.rev, ops: d.ops, client: d.client }); abarbeiten(); setStatus('live'); }
    else if (ev === 'info') {
      const vorher = readOnly();
      Object.assign(L.lage, { titel: d.titel, recht: d.recht, archiviert: d.archiviert });
      if (readOnly() !== vorher) A.setReadOnly(readOnly());
      setStatus('live');
    } else if (ev === 'anwesend') { namen = d.namen || []; zeigeStatus(); }
    else if (ev === 'geloescht') { leave(true); msg('Live-Lage beendet', 'Diese Live-Lage wurde gelöscht. Du arbeitest wieder auf deiner eigenen Karte.'); }
    else if (ev === 'zugriff') { leave(true); msg('Kein Zugriff mehr', 'Du hast keinen Zugriff mehr auf diese Live-Lage. Du arbeitest wieder auf deiner eigenen Karte.'); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !L.active) return;
    if (status !== 'live') { backoff = 1000; verbinden(); }
    senden();
  });
  window.addEventListener('online', () => { if (L.active) { backoff = 1000; verbinden(); senden(); } });

  const readOnly = () => !!(L.lage && (L.lage.recht === 'lesen' || L.lage.archiviert));

  async function join(id, ansicht) {
    if (L.active) leave(true, true);
    L.active = true;
    L.lage = { id, titel: '', recht: null, archiviert: false };
    synced = new Map(); pending = new Map(); outbox = []; rev = 0; namen = [];
    ls.set(K.lage, id);
    A.drawing = { symbols: [], lines: [], circles: [] };
    A.setReadOnly(false);
    A.renderDrawing();
    if (ansicht) A.map.setView([ansicht[0], ansicht[1]], ansicht[2], { animate: false });
    setStatus('verbinde');
    verbinden();
  }
  function leave(still, ohneLaden) {
    if (dirtyTimer) flush();
    clearTimeout(retryTimer);
    if (stream) { stream.abort(); stream = null; }
    L.active = false; L.lage = null; outbox = []; pending.clear(); warteschlange = [];
    ls.set(K.lage, null);
    setStatus('aus');
    if (ohneLaden) return;
    A.setReadOnly(false);
    A.drawing = A.load();
    A.renderDrawing();
    if (!still) msg('Live verlassen', 'Du arbeitest wieder auf deiner eigenen Karte (nur auf diesem Gerät).');
  }
  L.leave = () => leave(false);

  // ---------- Anzeige oben auf der Karte ----------
  let pill = null;
  function setStatus(s) { status = s; zeigeStatus(); }
  function zeigeStatus() {
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'livePill';
      pill.onclick = () => L.menu();
      const row = document.getElementById('topRow');
      row.insertBefore(pill, document.getElementById('addrToast'));
    }
    if (!L.active) { pill.style.display = 'none'; return; }
    pill.style.display = '';
    const st = status === 'live' && !outbox.length ? 'live' : status === 'live' ? 'sende' : status;
    pill.className = 'live-' + st;
    const t = L.lage.titel || 'Live-Lage';
    const info = st === 'live' ? (namen.length > 1 ? namen.length + ' online' : 'live') : st === 'sende' ? 'sendet …' : st === 'offline' ? 'offline, versuche …' : 'verbinde …';
    pill.innerHTML = '<i></i><b></b><span></span>';
    pill.querySelector('b').textContent = (readOnly() ? '👁 ' : '') + t;
    pill.querySelector('span').textContent = info;
  }

  // ---------- Dialoge ----------
  const close = () => document.getElementById('dialog').classList.remove('open');
  function msg(title, text, weiter) { A.dialog(title, text, [{ label: 'OK', primary: true, onClick: weiter }]); }
  function feld(extra, labelText, type, value, attrs) {
    if (labelText) { const l = document.createElement('div'); l.className = 'optLabel'; l.textContent = labelText; extra.appendChild(l); }
    const i = document.createElement('input');
    i.className = 'searchInput liveInput'; i.type = type || 'text'; i.value = value || '';
    Object.assign(i, attrs || {});
    extra.appendChild(i);
    return i;
  }
  function liste(extra) { const d = document.createElement('div'); d.className = 'results liveList'; extra.appendChild(d); return d; }
  function eintrag(list, title, sub, onClick) {
    const b = document.createElement('button');
    b.innerHTML = '<b></b><small></small>';
    b.querySelector('b').textContent = title;
    b.querySelector('small').textContent = sub || '';
    b.onclick = () => { close(); onClick(); };
    list.appendChild(b);
    return b;
  }
  function fehlerText(extra, t) { if (!t) return; const d = document.createElement('div'); d.className = 'liveErr'; d.textContent = t; extra.insertBefore(d, extra.firstChild); }
  const fmt = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  const warte = (t) => A.dialog(t || 'Bitte warten …', '', []);

  // Knopf unter ☰ Optionen
  L.label = () => (L.active ? '🔴  Live: ' + (L.lage.titel || 'Lage') : '👥  Live-Zusammenarbeit');
  L.menu = function () {
    if (!server()) return;
    if (!token) return login();
    if (user && user.pw_wechseln) return pwSetzen(true);
    if (L.active) return aktivMenu();
    return lagenListe();
  };

  function login(fehler, name) {
    A.dialog('👥 Live-Zusammenarbeit', 'Mit Anmeldung arbeiten mehrere Geräte gleichzeitig an derselben Lage. Ohne Anmeldung bleibt alles wie bisher auf diesem Gerät.', [
      { label: 'Anmelden', primary: true, onClick: () => go() },
    ], true);
    const extra = document.getElementById('dialogExtra');
    fehlerText(extra, fehler);
    const n = feld(extra, 'Benutzername', 'text', name || '', { autocomplete: 'username', autocapitalize: 'none', spellcheck: false });
    const p = feld(extra, 'Passwort', 'password', '', { autocomplete: 'current-password' });
    p.onkeydown = (e) => { if (e.key === 'Enter') { close(); go(); } };
    n.onkeydown = (e) => { if (e.key === 'Enter') p.focus(); };
    setTimeout(() => (name ? p : n).focus(), 50);
    async function go() {
      const name = n.value.trim(), pw = p.value;
      if (!name || !pw) return login('Bitte Benutzername und Passwort eingeben.', name);
      warte('Anmelden …');
      try {
        const r = await api('POST', '/api/anmelden', { name, passwort: pw, geraet: navigator.userAgent.slice(0, 150) });
        token = r.token; ls.set(K.token, token); setUser(r.benutzer);
        close();
        if (r.benutzer.pw_wechseln) pwSetzen(true, null, pw); else lagenListe();
      } catch (e) { login(e.message, name); }
    }
  }
  function pwSetzen(pflicht, fehler, altBekannt) {
    A.dialog(pflicht ? 'Eigenes Passwort setzen' : 'Passwort ändern', pflicht ? 'Bitte jetzt ein eigenes Passwort wählen (mindestens 10 Zeichen).' : 'Mindestens 10 Zeichen. Andere Geräte werden danach abgemeldet.', [
      { label: 'Speichern', primary: true, onClick: () => go() },
    ], true);
    const extra = document.getElementById('dialogExtra');
    fehlerText(extra, fehler);
    const a = altBekannt ? null : feld(extra, pflicht ? 'Einmal-Passwort' : 'Bisheriges Passwort', 'password', '', { autocomplete: 'current-password' });
    const n1 = feld(extra, 'Neues Passwort', 'password', '', { autocomplete: 'new-password' });
    const n2 = feld(extra, 'Neues Passwort wiederholen', 'password', '', { autocomplete: 'new-password' });
    setTimeout(() => (a || n1).focus(), 50);
    async function go() {
      if (n1.value !== n2.value) return pwSetzen(pflicht, 'Die beiden neuen Passwörter sind nicht gleich.', altBekannt);
      warte();
      try {
        const r = await api('POST', '/api/passwort', { alt: altBekannt || (a && a.value), neu: n1.value });
        setUser(r.benutzer);
        close();
        msg('Passwort gespeichert', 'Dein neues Passwort gilt ab sofort.', () => setTimeout(() => (L.active ? aktivMenu() : lagenListe())));
      } catch (e) { if (e.status !== 401) pwSetzen(pflicht, e.message, altBekannt); else login(); }
    }
  }

  async function lagenListe() {
    warte('Live-Lagen laden …');
    let lagen;
    try { lagen = (await api('GET', '/api/lagen')).lagen; } catch (e) {
      if (e.code === 'pw_wechseln') return pwSetzen(true);
      if (e.status === 401) return login('Bitte neu anmelden.');
      return msg('Live-Zusammenarbeit', e.message);
    }
    A.dialog('👥 Live-Lagen', 'Angemeldet als ' + (user ? user.anzeige : '') + '. Wähle eine Lage, in der du mitarbeiten willst, oder eröffne eine neue.', [
      { label: '＋  Neue Live-Lage', primary: true, onClick: () => setTimeout(neueLage) },
    ], true);
    const extra = document.getElementById('dialogExtra');
    const list = liste(extra);
    if (!lagen.length) list.innerHTML = '<div class="msg">Noch keine Live-Lage. Eröffne eine neue.</div>';
    lagen.forEach((l) => {
      const flags = (l.archiviert ? '🔒 abgeschlossen · ' : '') + (l.recht === 'lesen' ? '👁 nur ansehen · ' : '');
      eintrag(list, (l.online ? '🟢 ' : '') + l.titel, flags + 'geändert ' + fmt(l.geaendert) + (l.ersteller ? ' · von ' + l.ersteller : '') + (l.online ? ' · ' + l.online + ' online' : ''),
        () => join(l.id, l.ansicht));
    });
    kontoKnoepfe(extra);
  }
  function kontoKnoepfe(extra) {
    const row = document.createElement('div');
    row.className = 'liveLinks';
    const link = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { close(); setTimeout(f); }; row.appendChild(b); };
    if (user && user.rolle === 'admin') link('Benutzer verwalten', benutzerListe);
    link('Passwort ändern', () => pwSetzen(false));
    link('Abmelden', abmelden);
    // unter die Knöpfe (im Knopf-Bereich, damit der nächste Dialog die Zeile wieder entfernt)
    document.getElementById('dialogButtons').appendChild(row);
  }
  async function abmelden() {
    try { await api('POST', '/api/abmelden'); } catch (e) {}
    const war = L.active;
    token = null; ls.set(K.token, null); setUser(null);
    if (war) leave(true);
    msg('Abgemeldet', 'Du arbeitest wieder nur auf diesem Gerät, wie ohne Zusatzmodul.');
  }

  function neueLage(fehler) {
    const lokal = A.drawing;
    const hatSkizze = !L.active && ((lokal.symbols || []).length + (lokal.lines || []).length + (lokal.circles || []).length + (lokal.pin ? 1 : 0)) > 0;
    A.dialog('＋ Neue Live-Lage', '', [{ label: 'Eröffnen', primary: true, onClick: () => go() }], true);
    const extra = document.getElementById('dialogExtra');
    fehlerText(extra, fehler);
    const t = feld(extra, 'Name der Lage', 'text', '', { placeholder: 'z. B. Demo Marktplatz, Einsatz 4711', maxLength: 100 });
    const l2 = document.createElement('div'); l2.className = 'optLabel'; l2.textContent = 'Wer darf mitmachen?'; extra.appendChild(l2);
    const seg = document.createElement('div'); seg.className = 'segment liveSeg';
    let wer = 'bearbeiten';
    [['bearbeiten', 'Alle bearbeiten'], ['lesen', 'Alle ansehen'], ['', 'Nur ausgewählte']].forEach(([v, txt]) => {
      const b = document.createElement('button'); b.textContent = txt; if (v === wer) b.className = 'active';
      b.onclick = () => { wer = v; seg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b)); };
      seg.appendChild(b);
    });
    extra.appendChild(seg);
    let mit = null;
    if (hatSkizze) {
      const lab = document.createElement('label'); lab.className = 'liveCheck';
      lab.innerHTML = '<input type="checkbox" checked> Meine aktuelle Skizze übernehmen';
      mit = lab.querySelector('input'); extra.appendChild(lab);
    }
    setTimeout(() => t.focus(), 50);
    async function go() {
      warte();
      try {
        const c = A.map.getCenter();
        const r = await api('POST', '/api/lagen', { titel: t.value.trim(), alle_recht: wer, zustand: mit && mit.checked ? kopie(zuStand(lokal)) : {}, ansicht: [c.lat, c.lng, A.map.getZoom()] });
        close();
        await join(r.lage.id);
        if (wer === '') setTimeout(() => rechteDialog(r.lage.id), 400);
      } catch (e) { neueLage(e.message); }
    }
  }

  function aktivMenu() {
    const lg = L.lage;
    const st = status === 'live' ? 'Verbunden' : status === 'offline' ? 'Keine Verbindung, Änderungen werden nachgesendet' : 'Verbinde …';
    const wer = namen.length ? '\nJetzt dabei: ' + namen.join(', ') : '';
    const recht = lg.archiviert ? '\n🔒 Abgeschlossen: nur noch ansehen.' : lg.recht === 'lesen' ? '\n👁 Du kannst diese Lage nur ansehen.' : '';
    A.dialog('🔴 ' + (lg.titel || 'Live-Lage'), st + wer + recht, [
      { label: '📜  Verlauf', primary: true, onClick: () => setTimeout(verlauf) },
      ...(lg.recht === 'verwalten' ? [{ label: '⚙️  Lage verwalten', primary: true, onClick: () => setTimeout(verwalten) }] : []),
      { label: '🔁  Andere Live-Lage', primary: true, onClick: () => setTimeout(lagenListe) },
      { label: '↩︎  Live verlassen', onClick: () => leave(false) },
    ], true);
    document.getElementById('dialogButtons').classList.add('stack');
    kontoKnoepfe(document.getElementById('dialogExtra'));
  }

  async function verlauf() {
    warte();
    let v;
    try { v = (await api('GET', '/api/lagen/' + encodeURIComponent(L.lage.id) + '/verlauf')).verlauf; } catch (e) { return msg('Verlauf', e.message); }
    A.dialog('📜 Verlauf', 'Wer hat wann etwas geändert (neueste zuerst).', [{ label: 'Schliessen', primary: true }]);
    const list = liste(document.getElementById('dialogExtra'));
    list.classList.add('static');
    if (!v.length) list.innerHTML = '<div class="msg">Noch keine Änderungen.</div>';
    v.forEach((x) => {
      const d = document.createElement('div'); d.className = 'msg';
      d.textContent = fmt(x.zeit) + ' · ' + x.wer + ' · ' + (x.neu ? x.neu + ' geändert/neu' : '') + (x.neu && x.weg ? ', ' : '') + (x.weg ? x.weg + ' gelöscht' : '');
      list.appendChild(d);
    });
  }

  function verwalten() {
    const lg = L.lage;
    A.dialog('⚙️ Lage verwalten', lg.titel, [
      { label: '✏️  Umbenennen', primary: true, onClick: () => setTimeout(umbenennen) },
      { label: '👥  Wer darf mitmachen?', primary: true, onClick: () => setTimeout(() => rechteDialog(lg.id)) },
      { label: lg.archiviert ? '🔓  Wieder öffnen' : '🔒  Abschliessen (nur noch ansehen)', primary: true, onClick: async () => {
        try { await api('PATCH', '/api/lagen/' + encodeURIComponent(lg.id), { archiviert: !lg.archiviert }); } catch (e) { msg('Fehler', e.message); }
      } },
      { label: 'Lage löschen', danger: true, onClick: () => setTimeout(() => A.dialog('Lage löschen?', 'Die Lage wird für alle gelöscht und kann nicht wiederhergestellt werden.', [
        { label: 'Abbrechen' },
        { label: 'Löschen', danger: true, onClick: async () => { try { await api('DELETE', '/api/lagen/' + encodeURIComponent(lg.id)); } catch (e) { msg('Fehler', e.message); } } },
      ])) },
    ], true);
    document.getElementById('dialogButtons').classList.add('stack');
  }
  function umbenennen() {
    A.dialog('✏️ Umbenennen', '', [{ label: 'Speichern', primary: true, onClick: async () => {
      try { await api('PATCH', '/api/lagen/' + encodeURIComponent(L.lage.id), { titel: i.value.trim() }); } catch (e) { msg('Fehler', e.message); }
    } }], true);
    const i = feld(document.getElementById('dialogExtra'), 'Name der Lage', 'text', L.lage.titel, { maxLength: 100 });
    setTimeout(() => i.focus(), 50);
  }
  async function rechteDialog(lageId) {
    warte();
    let lage, alle;
    try {
      lage = (await api('GET', '/api/lagen/' + encodeURIComponent(lageId))).lage;
      alle = (await api('GET', '/api/benutzer')).benutzer.filter((b) => b.aktiv !== false);
    } catch (e) { return msg('Fehler', e.message); }
    A.dialog('👥 Wer darf mitmachen?', 'Administratoren und wer die Lage eröffnet hat, dürfen sie immer verwalten.', [
      { label: 'Speichern', primary: true, onClick: async () => {
        const rechte = [...list.querySelectorAll('select')].filter((s) => s.value).map((s) => ({ benutzer_id: +s.dataset.id, recht: s.value }));
        try { await api('PATCH', '/api/lagen/' + encodeURIComponent(lageId), { alle_recht: wer, rechte }); } catch (e) { msg('Fehler', e.message); }
      } },
    ], true);
    const extra = document.getElementById('dialogExtra');
    const l1 = document.createElement('div'); l1.className = 'optLabel'; l1.textContent = 'Alle Benutzer'; extra.appendChild(l1);
    const seg = document.createElement('div'); seg.className = 'segment liveSeg';
    let wer = lage.alle_recht;
    [['bearbeiten', 'Bearbeiten'], ['lesen', 'Ansehen'], ['', 'Kein Zugriff']].forEach(([v, txt]) => {
      const b = document.createElement('button'); b.textContent = txt; if (v === wer) b.className = 'active';
      b.onclick = () => { wer = v; seg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b)); };
      seg.appendChild(b);
    });
    extra.appendChild(seg);
    const l2 = document.createElement('div'); l2.className = 'optLabel'; l2.textContent = 'Einzelne Personen (zusätzlich)'; extra.appendChild(l2);
    const list = liste(extra); list.classList.add('static');
    const hat = new Map((lage.rechte || []).map((r) => [r.benutzer_id, r.recht]));
    alle.filter((b) => !user || b.id !== user.id).forEach((b) => {
      const row = document.createElement('div'); row.className = 'liveRow';
      row.innerHTML = '<span></span><select><option value="">–</option><option value="lesen">Ansehen</option><option value="bearbeiten">Bearbeiten</option><option value="verwalten">Verwalten</option></select>';
      row.querySelector('span').textContent = b.anzeige;
      const s = row.querySelector('select'); s.dataset.id = b.id; s.value = hat.get(b.id) || '';
      list.appendChild(row);
    });
    if (!list.children.length) list.innerHTML = '<div class="msg">Noch keine weiteren Benutzer.</div>';
  }

  // ---------- Benutzer verwalten (nur Administratoren) ----------
  async function benutzerListe() {
    warte();
    let alle;
    try { alle = (await api('GET', '/api/benutzer')).benutzer; } catch (e) { return msg('Fehler', e.message); }
    A.dialog('👤 Benutzer', 'Nur Administratoren sehen diese Liste. Neue Benutzer bekommen ein Einmal-Passwort und setzen beim ersten Anmelden ein eigenes.', [
      { label: '＋  Neuer Benutzer', primary: true, onClick: () => setTimeout(neuerBenutzer) },
    ], true);
    const list = liste(document.getElementById('dialogExtra'));
    alle.forEach((b) => eintrag(list, b.anzeige + (b.aktiv ? '' : ' (gesperrt)'), b.name + (b.rolle === 'admin' ? ' · Administrator' : '') + (b.pw_wechseln ? ' · noch nie angemeldet' : ''), () => benutzerDialog(b)));
  }
  function neuerBenutzer(fehler, w) {
    w = w || {};
    A.dialog('＋ Neuer Benutzer', '', [{ label: 'Anlegen', primary: true, onClick: () => go() }], true);
    const extra = document.getElementById('dialogExtra');
    fehlerText(extra, fehler);
    const n = feld(extra, 'Benutzername (zum Anmelden)', 'text', w.name, { autocapitalize: 'none', spellcheck: false, placeholder: 'z. B. m.muster' });
    const a = feld(extra, 'Name (wird anderen angezeigt)', 'text', w.anzeige, { placeholder: 'z. B. Max Muster' });
    const lab = document.createElement('label'); lab.className = 'liveCheck';
    lab.innerHTML = '<input type="checkbox"> Administrator (darf Benutzer verwalten)';
    const adm = lab.querySelector('input'); adm.checked = !!w.admin; extra.appendChild(lab);
    setTimeout(() => n.focus(), 50);
    async function go() {
      const v = { name: n.value.trim(), anzeige: a.value.trim(), admin: adm.checked };
      warte();
      try {
        const r = await api('POST', '/api/benutzer', { name: v.name, anzeige: v.anzeige, rolle: v.admin ? 'admin' : 'benutzer' });
        close();
        zeigePasswort(r.benutzer, r.einmalPasswort);
      } catch (e) { neuerBenutzer(e.message, v); }
    }
  }
  function zeigePasswort(b, pw) {
    A.dialog('Einmal-Passwort', 'Gib dieses Passwort ' + b.anzeige + ' persönlich weiter. Es wird nur jetzt angezeigt. Beim ersten Anmelden muss ein eigenes Passwort gesetzt werden.\n\nBenutzername: ' + b.name, [
      { label: 'Fertig', primary: true, onClick: () => setTimeout(benutzerListe) },
    ]);
    const d = document.createElement('div'); d.className = 'livePw'; d.textContent = pw;
    document.getElementById('dialogExtra').appendChild(d);
  }
  function benutzerDialog(b) {
    const patch = async (body, nachher) => {
      try { const r = await api('PATCH', '/api/benutzer/' + b.id, body); if (nachher) nachher(r); else setTimeout(benutzerListe); } catch (e) { msg('Fehler', e.message); }
    };
    A.dialog(b.anzeige, b.name + (b.rolle === 'admin' ? ' · Administrator' : '') + (b.aktiv ? '' : ' · gesperrt'), [
      { label: '🔑  Passwort zurücksetzen', primary: true, onClick: () => patch({ passwortZuruecksetzen: true }, (r) => zeigePasswort(r.benutzer, r.einmalPasswort)) },
      { label: b.rolle === 'admin' ? 'Kein Administrator mehr' : 'Zum Administrator machen', primary: true, onClick: () => patch({ rolle: b.rolle === 'admin' ? 'benutzer' : 'admin' }) },
      { label: b.aktiv ? '⛔  Sperren' : '✅  Entsperren', primary: true, onClick: () => patch({ aktiv: !b.aktiv }) },
      ...(user && b.id === user.id ? [] : [{ label: 'Benutzer löschen', danger: true, onClick: () => setTimeout(() => A.dialog('Benutzer löschen?', b.anzeige + ' wird gelöscht. In Verläufen steht danach «gelöschter Benutzer».', [
        { label: 'Abbrechen' },
        { label: 'Löschen', danger: true, onClick: async () => { try { await api('DELETE', '/api/benutzer/' + b.id); setTimeout(benutzerListe); } catch (e) { msg('Fehler', e.message); } } },
      ])) }]),
    ], true);
    document.getElementById('dialogButtons').classList.add('stack');
  }

  // ---------- Einstellungen ----------
  L.settings = function (extra) {
    const l = document.createElement('div'); l.className = 'optLabel'; l.style.marginTop = '16px'; l.textContent = 'Live-Zusammenarbeit (Zusatzmodul)';
    extra.appendChild(l);
    const fest = A.CFG.live;
    const note = document.createElement('div'); note.className = 'optLabel'; note.style.fontWeight = 'normal';
    if (fest) {
      note.textContent = 'Verbunden mit dem Server deiner Organisation' + (user ? ', angemeldet als ' + user.anzeige : '') + '. Ohne Anmeldung arbeitet die App nur auf diesem Gerät.';
      extra.appendChild(note);
      return;
    }
    const i = feld(extra, '', 'url', ls.get(K.server) || '', { placeholder: 'Server-Adresse, z. B. https://lage.beispiel.ch', autocapitalize: 'none', spellcheck: false });
    i.style.fontSize = '15px';
    note.textContent = 'Nur mit eigenem Server. Leer lassen = die App arbeitet wie bisher nur auf diesem Gerät.' + (user && server() ? ' Angemeldet als ' + user.anzeige + '.' : '');
    extra.appendChild(note);
    const speichern = () => {
      const neu = normUrl(i.value);
      if (neu === server()) return;
      if (L.active) leave(true);
      if (token) { token = null; ls.set(K.token, null); setUser(null); }
      ls.set(K.server, neu || null);
      i.value = neu;
      note.textContent = neu ? 'Gespeichert. Unter ☰ Optionen erscheint «Live-Zusammenarbeit».' : 'Ausgeschaltet. Die App arbeitet nur auf diesem Gerät.';
    };
    i.onchange = speichern;
    i.onkeydown = (e) => { if (e.key === 'Enter') { speichern(); i.blur(); } };
  };

  // ---------- Start (von index.html aufgerufen) ----------
  L.init = function (api_, opts) {
    A = api_;
    const css = document.createElement('style');
    css.textContent = [
      '#livePill { pointer-events: auto; margin-left: 8px; display: flex; align-items: center; gap: 6px; max-width: calc(100vw - 96px); border: 0; border-radius: 18px; padding: 7px 12px;',
      '  background: #1f2a44; color: #fff; font: 600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.35); align-self: center; }',
      '#livePill i { flex: 0 0 auto; width: 10px; height: 10px; border-radius: 5px; background: #4CAF50; box-shadow: 0 0 0 3px rgba(76,175,80,.35); }',
      '#livePill b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }',
      '#livePill span { flex: 0 0 auto; font-weight: 400; opacity: .85; font-size: 12px; }',
      '#livePill.live-offline i, #livePill.live-verbinde i, #livePill.live-sende i { background: #FFA000; box-shadow: 0 0 0 3px rgba(255,160,0,.35); }',
      '#livePill.live-offline { background: #6d4c00; }',
      '.liveInput { margin-bottom: 8px; margin-top: 4px; }',
      '.liveList { margin-top: 4px; max-height: 40vh; }',
      '.liveList button b { display: block; font-size: 16px; }',
      '.liveList button small { display: block; font-size: 12px; color: #666; margin-top: 2px; }',
      '.liveList.static .msg { border-top: 1px solid #eee; }',
      '.liveList.static .msg:first-child { border-top: 0; }',
      '.liveLinks { flex: 0 0 auto; width: 100%; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 14px; margin-top: 4px; }',
      '.liveLinks button { border: 0; background: none; color: #1565C0; font-size: 14px; padding: 6px 2px; text-decoration: underline; }',
      '.liveErr { background: #FFEBEE; color: #B71C1C; border-radius: 8px; padding: 8px 10px; font-size: 14px; margin-bottom: 10px; }',
      '.liveSeg { margin: 4px 0 10px; } .liveSeg button { font-size: 13px; }',
      '.liveCheck { display: flex; align-items: center; gap: 8px; font-size: 15px; margin: 8px 0 4px; } .liveCheck input { width: 20px; height: 20px; }',
      '.liveRow { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-top: 1px solid #eee; font-size: 15px; }',
      '.liveRow:first-child { border-top: 0; } .liveRow select { font-size: 14px; padding: 4px; }',
      '.livePw { font: 700 22px ui-monospace, Menlo, Consolas, monospace; text-align: center; background: #f1f4f9; border-radius: 10px; padding: 12px; user-select: all; letter-spacing: 1px; }',
    ].join('\n');
    document.head.appendChild(css);
    zeigeStatus();
    // zuletzt offene Live-Lage beim Start wieder öffnen
    const letzte = ls.get(K.lage);
    if (server() && token && letzte && (!opts || opts.autoJoin !== false)) join(letzte);
    else ls.set(K.lage, null);
  };
})();
