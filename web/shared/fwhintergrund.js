/* Hintergrund der Startseite und der Apps: nur eigene Bilder der Feuerwehr (Bastian 29.12.2026: «Ich will nur meine eigenen. Keine Musterbilder»).
   Die früheren gezeichneten Motive (Feuerwerk, Kürbisse, Winterlandschaft …) sind entfernt; wer sie sucht: git-Verlauf vor dem 30.12.2026.
   Geblieben sind ihre Titel mit Datum als «Vorlagen» (VORLAGEN_STD). Sie lassen sich in den Einstellungen ändern, löschen und ergänzen.
   Gepflegt in Einstellungen › 1 · Plattform › Hintergründe (Feld «hg» in config/plattform, Aufbau siehe einstellungen()).
   In allen Feuerwehr-Apps, nicht auf der Lagekarte, den TV-Anzeigen und den QR-Seiten.
   Vorschau auf der echten Seite: ?hg=bild:<id>. Abschalten nur auf diesem Gerät: localStorage «fw-hintergrund» = 'aus'.
   Einbinden am Ende von <body>:  <script src="../shared/fwhintergrund.js?v=12"></script> */
(function () {
  'use strict';

  function ostersonntag(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  }
  const mmtt = s => { const m = /^(\d\d)-(\d\d)$/.exec(s || ''); return m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31 ? +m[1] * 100 + +m[2] : 0; };
  function tagInfo(dt) {
    const y = dt.getFullYear(), mo = dt.getMonth() + 1, t = dt.getDate(), tag = new Date(y, mo - 1, t);
    const advent4 = new Date(y, 11, 24 - new Date(y, 11, 24).getDay());   // 4. Advent = letzter Sonntag bis 24.12.
    return { y, mo, t, tag, advent1: new Date(y, 11, advent4.getDate() - 21), o: Math.round((tag - ostersonntag(y)) / 864e5) };
  }
  /* ---------- Tag oder Nacht? (Bastian 28.12.: Sonnenaufgang bis Sonnenuntergang = Tag ist sein Favorit) ----------
     tn: 'sonne' (Standard; Sonnenzeiten aus Datum und Startort der Plattform, ohne Internet), 'block' (wie die Begrüssung der Startseite:
     Nacht = «Guten Abend» 17–4 Uhr), 'tag' (immer Tag), 'nacht' (immer Nacht). */
  function ort() { try { const h = window.FWPlattform && FWPlattform.home(); if (h && isFinite(h[0]) && isFinite(h[1])) return h; } catch (e) {} return [47.4655, 9.5905]; }
  function sonnenzeiten(dt, lat, lng) {   // NOAA-Näherung, genau auf wenige Minuten; gibt { auf, unter } als Date (lokale Zeit des Geräts)
    if (lat == null) [lat, lng] = ort();
    const rad = Math.PI / 180, t0 = Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()), n = Math.floor((t0 - Date.UTC(2000, 0, 1, 12)) / 864e5) + 1;
    const J = n - lng / 360, M = (357.5291 + .98560028 * J) % 360, C = 1.9148 * Math.sin(M * rad) + .02 * Math.sin(2 * M * rad) + .0003 * Math.sin(3 * M * rad);
    const L = (M + C + 180 + 102.9372) % 360, Jt = J + .0053 * Math.sin(M * rad) - .0069 * Math.sin(2 * L * rad);
    const dek = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad)), cw = (Math.sin(-.833 * rad) - Math.sin(lat * rad) * Math.sin(dek)) / (Math.cos(lat * rad) * Math.cos(dek));
    const mitte = Date.UTC(2000, 0, 1, 12) + Jt * 864e5;
    if (cw >= 1) return { auf: new Date(mitte), unter: new Date(mitte) };   // Polarnacht (nicht in der Schweiz)
    if (cw <= -1) return { auf: new Date(t0), unter: new Date(t0 + 864e5 - 1) };
    const w = Math.acos(cw) / rad / 360 * 864e5;
    return { auf: new Date(mitte - w), unter: new Date(mitte + w) };
  }
  function istNacht(tn, dt) {
    dt = dt || new Date();
    if (tn === 'tag') return false;
    if (tn === 'nacht') return true;
    if (tn === 'block') { const h = dt.getHours(); return h >= 17 || h < 4; }
    const s = sonnenzeiten(dt); return dt < s.auf || dt >= s.unter;
  }
  const TN = [['sonne', 'Tag von Sonnenaufgang bis Sonnenuntergang'], ['block', 'Nach Tageszeit wie die Begrüssung (Nacht 17 – 4 Uhr)'], ['tag', 'Immer Tag'], ['nacht', 'Immer Nacht']];

  /* ---------- Titel mit Datum (Vorlagen) ----------
     { id, n (Titel), von: 'MM-TT', bis: 'MM-TT' } gilt jedes Jahr; oder statt von/bis { a: 'ostern' | 'advent' }: Datum wird jedes Jahr berechnet.
     Solange in den Einstellungen nichts an den Vorlagen geändert wurde (cfg.v fehlt), gelten diese hier. */
  const VORLAGEN_STD = [
    { id: 'silvester', n: 'Silvester / Neujahr', von: '12-31', bis: '01-01' },
    { id: 'weihnachten', n: 'Weihnachten', von: '12-24', bis: '12-26' },
    { id: 'advent', n: 'Advent', a: 'advent' },
    { id: 'dreikoenig', n: 'Dreikönig', von: '01-06', bis: '01-06' },
    { id: 'halloween', n: 'Halloween', von: '10-31', bis: '10-31' },
    { id: 'ostern', n: 'Ostern', a: 'ostern' },
    { id: 'sommer', n: 'Sommer', von: '06-01', bis: '08-31' },
    { id: 'winter', n: 'Winter', von: '12-01', bis: '02-28' }
  ];
  const AUTO = { ostern: 'Karfreitag bis Ostermontag', advent: '1. Advent bis 23. Dezember' };
  function vorlagen(cfg) {
    const c = cfg || {}; if (Array.isArray(c.v)) return c.v.filter(v => v && v.id);
    // Eigene Zeiträume aus der Zeit der gezeichneten Motive (Feld «m») bleiben erhalten
    return VORLAGEN_STD.map(v => { const o = (c.m || {})[v.id]; return o && mmtt(o.von) && mmtt(o.bis) ? { id: v.id, n: v.n, von: o.von, bis: o.bis } : { ...v }; });
  }
  /* Datum eines Bildes: das seiner Vorlage (b.t), sonst sein eigenes */
  const quelle = (b, cfg) => (b.t && vorlagen(cfg).find(v => v.id === b.t)) || b;
  const titel = (b, cfg) => (b.t && quelle(b, cfg) !== b ? quelle(b, cfg).n : b.n) || '';
  /* von/bis «MM-TT», jedes Jahr; von > bis = über Neujahr (z. B. 12-27 bis 02-28) */
  function imZeitraum(d, von, bis) {
    const a = mmtt(von), b = bis === '02-28' ? 229 : mmtt(bis), x = d.mo * 100 + d.t; if (!a || !b) return false;   // Ende Februar: im Schaltjahr auch der 29.
    return a <= b ? x >= a && x <= b : x >= a || x <= b;
  }
  function gilt(d, z) {
    if (z.a === 'ostern') return d.o >= -2 && d.o <= 1;
    if (z.a === 'advent') return d.tag >= d.advent1 && (d.mo === 11 || d.mo === 12 && d.t <= 23);
    return imZeitraum(d, z.von, z.bis);
  }
  /* Länge in Tagen (gelten zwei Bilder am selben Tag, gewinnt das kürzere: Silvester vor Winter) */
  function dauer(z) {
    if (z.a === 'ostern') return 4; if (z.a === 'advent') return 24;
    const a = mmtt(z.von), b = mmtt(z.bis); if (!a || !b) return 999;
    const t = v => Date.UTC(2025, Math.floor(v / 100) - 1, v % 100) / 864e5; return ((t(b) - t(a) + 365) % 365) + 1;
  }
  /* Berechnetes Datum einer Vorlage in einem Jahr: { von: Date, bis: Date } (nur für a) */
  function autoDatum(a, y) {
    if (a === 'ostern') { const o = ostersonntag(y); return { von: new Date(y, o.getMonth(), o.getDate() - 2), bis: new Date(y, o.getMonth(), o.getDate() + 1) }; }
    return { von: tagInfo(new Date(y, 11, 1)).advent1, bis: new Date(y, 11, 23) };
  }

  /* Einstellungen der Feuerwehr, Feld «hg» in config/plattform (JSON-Text):
     { apps: false = nur Startseite, v: [Vorlagen, siehe oben],
       b: [ eigene Bilder { id, t (Vorlage) oder n + von + bis (eigener Titel/Zeitraum), an, s (1 blass, 2 mittel, 3 kräftig), u, idN (Nachtbild), uN, tn } ] } */
  function einstellungen() {
    let s = '';
    try { s = window.FWPlattform ? FWPlattform.get().hg || '' : (JSON.parse(localStorage.getItem('fw-plattform') || '{}').hg || ''); } catch (e) {}
    try { const o = JSON.parse(s || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  /* heute(dt, cfg): 'bild:<id>' für diesen Moment, sonst '' */
  function heute(dt, cfg) {
    dt = dt || new Date();
    const d = tagInfo(dt), c = cfg || {}; let best = null, n = 1e9;
    for (const b of Array.isArray(c.b) ? c.b : []) {
      if (!b || b.an === false || !b.id) continue;
      const z = quelle(b, c); if (!gilt(d, z)) continue;
      const l = dauer(z); if (l < n) { n = l; best = b; }
    }
    return best ? 'bild:' + (best.idN && istNacht(best.tn, dt) ? best.idN : best.id) : '';
  }

  /* ---------- Eigene Bilder (Firestore config/hgbild-<id> { d: data:-URL, u }) ----------
     Geholt wird ein Bild nur, wenn es heute läuft und auf dem Gerät nicht schon in diesem Stand liegt («fw-hgbild» { id, u, d }).
     Die Seite wartet nie darauf: zuerst ohne Bild, nachher eingeblendet. */
  const BKEY = 'fw-hgbild', PROJECT = 'asue-e0f21';
  const okBild = d => typeof d === 'string' && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(d);
  // Auf dem Gerät höchstens 2 Bilder (Tag- und Nachtbild), das zuletzt gebrauchte zuerst
  const cacheListe = () => { try { const o = JSON.parse(localStorage.getItem(BKEY) || 'null'); return (Array.isArray(o) ? o : o ? [o] : []).filter(x => x && x.id && okBild(x.d)); } catch (e) { return []; } };
  function bildCache(id) { return cacheListe().find(o => o.id === id) || null; }
  function bildMerken(id, u, d) {
    const l = cacheListe().filter(o => o.id !== id); if (okBild(d)) l.unshift({ id, u, d });
    for (let n = Math.min(2, l.length); n >= 0; n--) { try { if (n) localStorage.setItem(BKEY, JSON.stringify(l.slice(0, n))); else localStorage.removeItem(BKEY); return; } catch (e) {} }
  }
  let holt = '';
  function bildHolen(id, u) {
    if (holt === id || navigator.onLine === false || !/^[a-z0-9]{4,24}$/.test(id)) return;   // auch im Demo: das Bild ist öffentlich, es wird nur gelesen
    holt = id;
    fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/config/hgbild-${id}`)
      .then(r => r.ok ? r.json() : null).then(j => {
        const f = j && j.fields || {}, d = f.d && f.d.stringValue, uu = f.u && (Number(f.u.integerValue) || f.u.doubleValue);
        if (okBild(d)) { bildMerken(id, uu || u || 0, d); zeichnen(); }
      }).catch(() => {}).finally(() => { holt = ''; });
  }

  /* ---------- Zeichnen ---------- */
  const q = new URLSearchParams(location.search).get('hg') || '', vorschau = /^bild:[a-z0-9]{4,24}$/.test(q) ? q : '';
  const START = /\/start\/(index\.html)?$/.test(location.pathname);
  const STAERKE = { 1: .3, 2: .5, 3: .8 };
  const deckung = (s, start) => (STAERKE[s] || STAERKE[1]) * (start ? 1 : .6);   // in den Apps blasser: Text steht dort oft direkt auf dem Hintergrund
  let box, zuletzt = '';
  function zeichnen() {
    let aus = false; try { aus = localStorage.getItem('fw-hintergrund') === 'aus'; } catch (e) {}
    const cfg = einstellungen(); if (!START && cfg.apps === false) aus = true;
    const m = vorschau || (aus ? '' : heute(new Date(), cfg)); zuletzt = m;
    let c = null, e = {};
    if (m) {
      const id = m.slice(5); e = (cfg.b || []).find(x => x.id === id || x.idN === id) || {}; const u = id === e.idN ? e.uN : e.u;
      c = bildCache(id);
      if (!c || (u && c.u !== u)) setTimeout(() => bildHolen(id, u), 300);
      if (!c && id === e.idN) c = bildCache(e.id);   // Nachtbild noch nicht da: solange das Tagbild
    }
    document.documentElement.classList.toggle('fwhg', !!c);
    if (!c) { if (box) { box.remove(); box = null; } return; }
    if (!box) { box = document.createElement('div'); box.id = 'fwhg'; box.setAttribute('aria-hidden', 'true'); document.body.prepend(box); }
    box.style.cssText = `background:url("${c.d}") center/cover no-repeat;opacity:${deckung(e.s, START)}`;
  }
  function start() {
    const css = document.createElement('style');
    css.textContent = '#fwhg{position:fixed;inset:0;z-index:-1;pointer-events:none}' +
      'html.fwhg{background:var(--bg,var(--fwhg-bg,#efedea))}html.fwhg body{background:transparent}html.fwhg{--tile:light-dark(rgba(244,244,243,.86),rgba(27,30,33,.86))}';
    document.head.appendChild(css);
    // Seiten ohne --bg (z. B. QR-Seiten mit farbigem Grund): bisherige Farbe des body bleibt unter dem Bild
    try { const bg = getComputedStyle(document.body).backgroundColor; if (bg) document.documentElement.style.setProperty('--fwhg-bg', bg); } catch (e) {}
    zeichnen();
    addEventListener('fwplattform', () => zeichnen());   // neue Einstellungen der Feuerwehr angekommen
    document.addEventListener('visibilitychange', () => { if (!document.hidden) zeichnen(); });   // neuer Tag → neues Bild
    // Wechsel Tag ↔ Nacht auch bei offener Seite (z. B. Bildschirm im Magazin): alle 5 Minuten nachsehen, gezeichnet wird nur bei einem Wechsel
    setInterval(() => { if (document.hidden || vorschau) return; let aus = false; try { aus = localStorage.getItem('fw-hintergrund') === 'aus'; } catch (e) {}
      const c = einstellungen(); if (!aus && !(!START && c.apps === false) && heute(new Date(), c) !== zuletzt) zeichnen(); }, 300000);
  }
  window.FWHintergrund = { heute, sonnenzeiten, istNacht, TN, ort, zeichnen, VORLAGEN_STD, AUTO, vorlagen, quelle, titel, autoDatum, imZeitraum, tagInfo, einstellungen, deckung, okBild, bildMerken, bildCache };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
