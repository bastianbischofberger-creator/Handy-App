/* Felder (Widgets) im Einsatzleiter – Bastian 2026-12-22: «wie Widgets auf dem iPad».
   Jedes Feld ist ein <section class="card" data-feld="id"> in #wg. Im Modus «Felder anordnen» (Menü «Einsatz»):
   ziehen = verschieben, Breite und Höhe in Stufen, ausblenden / wieder einblenden, «Standard wiederherstellen», «Fertig».
   Ausserhalb des Modus bewegt sich nichts.
   Ein Feld erscheint nur, wenn die Rolle die App dahinter öffnen darf (wie die Schnellwahl).
   Gespeichert: auf dem Gerät (localStorage «el-felder») und pro Konto in Firestore config/el_felder_<E-Mail>,
   damit die Anordnung auf ein anderes iPad mitkommt.
   Neues Feld: <section class="card" data-feld="neu"> ins HTML und eine Zeile in FELDER (Standardgrösse, App). */
(function () {
  'use strict';
  // w = Breite in Sechsteln der Seite (1 = sehr schmal, 2 = schmal, 3 = halb, 4 = breit, 6 = ganze Breite), h = Höhe in Zeilen (1–4)
  const FELDER = [
    { id: 'checklisten', name: 'Checklisten', app: 'checkliste', w: 2, h: 3 },
    { id: 'vermisst', name: 'Vermisste Personen', app: null, w: 2, h: 1 },
    { id: 'bau', name: 'Gebäude · Atemschutz', app: 'asue', w: 2, h: 5 },   // hoch wie ein Gebäudeschnitt (Bastian 2026-12-23); Drittel, damit es auf dem iPad Platz hat
    { id: 'bilder', name: 'Bilder', app: 'bilder', w: 2, h: 2 },
    { id: 'docs', name: 'Einsatzdokumente', app: 'plaene', w: 2, h: 2 },
    { id: 'mittel', name: 'Mittel', app: null, w: 2, h: 2 },
    { id: 'alarm', name: 'Alarmstufe', app: 'alarmstufe', w: 2, h: 1 },
    { id: 'lage', name: 'Lage', app: 'lagekarte', w: 2, h: 2 },
    { id: 'ap', name: 'Absprachepunkte', app: 'lagekarte', w: 2, h: 3 },
    { id: 'rapporte', name: 'Rapporte', app: null, w: 2, h: 2 },
    { id: 'elwz', name: 'ELW-Bildschirm', app: 'elw', w: 2, h: 3 },   // zentrale Steuerung des Bildschirms im ELW (Bastian 2026-12-23)
    { id: 'fkt', name: 'Namen zu Funktionen', app: null, w: 2, h: 2 },   // Standardlogin: FU gibt den Funktionen (FU 1 …) die Namen (Bastian 2026-12-26)
    { id: 'pendenzen', name: 'Pendenzen', app: null, w: 2, h: 2 },
    { id: 'notizen', name: 'Notizen', app: null, w: 2, h: 2 },
    { id: 'journal', name: 'Journal', app: 'journal', w: 2, h: 2 },
    { id: 'wache', name: 'Brandwache', app: 'schicht', w: 2, h: 3 },   // Schichtplan, von Anfang an zugeklappt (Bastian 2026-12-29)
    // Dashboard Atemschutzoffizier (Bastian 2026-12-30): alle Trupps klein, Trupp antippen = Details + neuer Auftrag; Funkkanäle der Feuerwehr.
    // Im Einsatzleiter und in der FU ausgeblendet, lassen sich aber einblenden.
    { id: 'trupps', name: 'Atemschutztrupps', app: 'asue', w: 4, h: 4 },
    { id: 'funk', name: 'Funkkanäle', app: 'funk', w: 2, h: 3 }
    // «Journal Checklisten» entfernt (Bastian 2026-12-27): jedes Häkchen steht mit Zeit im Journal und in der Checkliste selbst
  ];
  const BASIS = FELDER.map(f => ({ ...f }));   // eingebaute Grössen (für Einstellungen › Einsatzleiter › Felder)
  /* Dashboard «Führungsunterstützung» (web/fu, gleiches Programm): eigene Anordnung. Standard (Bastian 2026-12-23):
     Journal, Lage, Pendenzen, Mittel, Alarmstufe sichtbar; die anderen Felder sind ausgeblendet und lassen sich unter «Felder anordnen» einblenden. */
  const FU = document.documentElement.dataset.modus === 'fu';
  /* Dashboard «Chemiewehr» (web/chemiewehr, Bastian 2026-12-26 «wie Einsatzleiter / FU, als Widget»): eigene, kurze Feldliste */
  const CW = document.documentElement.dataset.modus === 'chemiewehr';
  /* Dashboard «Atemschutzoffizier» (web/aso, gleiches Programm wie Einsatzleiter/FU, Bastian 2026-12-30): oben alle Trupps klein, daneben das Gebäude,
     darunter Journal, Vermisste Personen, Funkkanäle, Pendenzen, Lage. Druck erfassen bleibt beim Atemschutzüberwacher. */
  const ASO = document.documentElement.dataset.modus === 'aso';
  // Standard: drei Felder nebeneinander (je ein Drittel) auf PC und iPad quer, hochkant zwei (Bastian 2026-12-26)
  const CW_FELDER = [
    { id: 'gams', name: 'GAMS-Checkliste', app: null, w: 2, h: 6 },
    { id: 'gefahrgut', name: 'Gefahrgut', app: 'gefahrgut', w: 2, h: 3 },
    { id: 'absperr', name: 'Absperrung', app: 'gefahrgut', w: 2, h: 6 },   // Zonen gespiegelt auf die Lagekarte
    { id: 'journal', name: 'Journal', app: 'journal', w: 2, h: 4 },        // gleiches Journal wie im Einsatzleiter
    { id: 'merk', name: 'Merkblätter', app: 'gefahrgut', w: 2, h: 3 }];
  if (CW) FELDER.splice(0, FELDER.length, ...CW_FELDER.map(f => ({ ...f })));
  // Journal ganz oben über die ganze Breite, Höhe 2 = die letzten drei Einträge (Bastian 2026-12-27)
  const FU_STD = { journal: [6, 2], lage: [3, 3], rapporte: [2, 2], elwz: [2, 3], vermisst: [2, 1], fkt: [2, 2], pendenzen: [2, 3], mittel: [2, 2], alarm: [2, 1], wache: [2, 3] };
  const ASO_STD = { trupps: [4, 4], bau: [2, 4], journal: [6, 2], vermisst: [2, 2], funk: [2, 3], pendenzen: [2, 3], lage: [2, 3], notizen: [2, 2] };
  const M_STD = FU ? FU_STD : ASO ? ASO_STD : null;
  if (M_STD) FELDER.forEach(f => { const d = M_STD[f.id]; if (d) { f.w = d[0]; f.h = d[1]; } });
  const STD_ORDER = M_STD ? [...Object.keys(M_STD), ...FELDER.map(f => f.id).filter(x => !M_STD[x])] : FELDER.map(f => f.id);
  // Rapporte (Bastian 2026-12-23): Feld für die Führungsunterstützung; im Einsatzleiter steht der nächste Rapport im Kopf, das Feld ist dort ausgeblendet (einblendbar)
  const STD_HIDE = CW ? [] : M_STD ? FELDER.map(f => f.id).filter(x => !M_STD[x]) : ['rapporte', 'elwz', 'fkt', 'trupps', 'funk'], ZU0 = CW ? [] : ['wache'], STD_ZU = [...ZU0];   // ZU0: von Anfang an zugeklappt
  const WS = [1, 2, 3, 4, 6], WN = { 1: 'Sehr schmal', 2: 'Schmal', 3: 'Halb', 4: 'Breit', 6: 'Ganz' }, HMAX = 6;
  /* Eingebaute Anordnung, auch für Einstellungen › Apps › Einsatzleiter › «Felder: Standard der Feuerwehr» (Bastian 2026-12-27).
     Dort lädt die Seite dieses Skript mit data-def="1": nur diese Angaben, keine Felder, kein Knopf. */
  const EL_HIDE = ['rapporte', 'elwz', 'fkt', 'trupps', 'funk'];
  window.FWFelderDef = { WS, WN, HMAX, felder: [...BASIS, ...CW_FELDER.filter(f => f.id !== 'journal')].map(f => ({ id: f.id, name: f.name })),
    grund(m) { if (m === 'cw') return { order: CW_FELDER.map(f => f.id), w: Object.fromEntries(CW_FELDER.map(f => [f.id, f.w])), h: Object.fromEntries(CW_FELDER.map(f => [f.id, f.h])), hide: [], zu: [] };
      const MS = m === 'fu' ? FU_STD : m === 'aso' ? ASO_STD : null, order = MS ? [...Object.keys(MS), ...BASIS.map(f => f.id).filter(x => !MS[x])] : BASIS.map(f => f.id), w = {}, h = {};
      BASIS.forEach(f => { const d = MS && MS[f.id]; w[f.id] = d ? d[0] : f.w; h[f.id] = d ? d[1] : f.h; });
      return { order, w, h, hide: MS ? order.filter(x => !MS[x]) : [...EL_HIDE], zu: ['wache'] }; } };
  if (document.currentScript && document.currentScript.dataset.def) return;
  const KEY = CW ? 'cw-felder' : FU ? 'fu-felder' : ASO ? 'aso-felder' : 'el-felder';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const std = () => ({ order: [...STD_ORDER], w: {}, h: {}, hide: [...STD_HIDE], zu: [...STD_ZU], pin: [], t: 0 });
  // col = feste Spalten pro Rasterbreite { 6: ['id:1', …], 2: […] } in Reihenfolge von oben nach unten
  function sauber(c, ids) { const o = {}; for (const n of [6, 2]) if (c && Array.isArray(c[n])) o[n] = c[n].filter((x, i, a) => typeof x === 'string' && /^[a-z]+:[1-6]$/.test(x) && ids.includes(x.split(':')[0]) && a.findIndex(y => String(y).split(':')[0] === x.split(':')[0]) === i); return Object.keys(o).length ? { col: o } : {}; }
  function clean(L) {
    const d = std(); if (!L || typeof L !== 'object') return d;
    const ids = STD_ORDER, order = (Array.isArray(L.order) ? L.order : []).filter(x => ids.includes(x));
    const neu = ids.filter(x => !order.includes(x));
    neu.forEach(x => order.splice(Math.min(ids.indexOf(x), order.length), 0, x));   // neue Felder an ihrem Standardplatz
    const w = {}, h = {};
    for (const x of ids) { if (L.w && WS.includes(L.w[x])) w[x] = L.w[x]; if (L.h && L.h[x] >= 1 && L.h[x] <= HMAX) h[x] = Math.round(L.h[x]); }
    const hide = (Array.isArray(L.hide) ? L.hide : []).filter(x => ids.includes(x));
    if (Array.isArray(L.order) && L.order.length) neu.forEach(x => { if (STD_HIDE.includes(x) && !hide.includes(x)) hide.push(x); });   // neues Feld, das im Standard ausgeblendet ist
    const zu = (Array.isArray(L.zu) ? L.zu : []).filter(x => ids.includes(x)); neu.forEach(x => { if (STD_ZU.includes(x) && !zu.includes(x)) zu.push(x); });   // neues Feld, das im Standard zugeklappt ist
    return { order, w, h, hide, zu, pin: (Array.isArray(L.pin) ? L.pin : []).filter(x => ids.includes(x)), t: +L.t || 0, ...(sauber(L.col, ids)) };
  }
  let LAY = (() => { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return std(); } })();
  let edit = false, cloud = null, bereit = false;   // cloud = { save(L) } vom app.js
  /* Standard der Feuerwehr (Einstellungen › Apps › Einsatzleiter, Firestore config/einsatzleiter «felder» / «felderFu», Bastian 2026-12-27):
     ersetzt die eingebaute Anordnung. Wer selbst nie umgeordnet hat, sieht ihn sofort; eigene Anordnungen bleiben,
     ausser die Einstellungen sagen «auch auf Geräten, die schon umgeordnet haben» (reset = Zeit, ältere Anordnungen gehen zurück). */
  const ORG0 = { order: [...STD_ORDER], hide: [...STD_HIDE], w: Object.fromEntries(FELDER.map(f => [f.id, f.w])), h: Object.fromEntries(FELDER.map(f => [f.id, f.h])) };
  function orgSet(o, merk) {
    const ids = ORG0.order, ok = o && typeof o === 'object' && Array.isArray(o.order);
    const order = ok ? o.order.filter((x, i, a) => ids.includes(x) && a.indexOf(x) === i) : [...ORG0.order];
    ids.forEach(x => { if (!order.includes(x)) order.push(x); });
    FELDER.forEach(f => { f.w = ok && o.w && WS.includes(o.w[f.id]) ? o.w[f.id] : ORG0.w[f.id]; f.h = ok && o.h && o.h[f.id] >= 1 && o.h[f.id] <= HMAX ? Math.round(o.h[f.id]) : ORG0.h[f.id]; });
    STD_ORDER.splice(0, STD_ORDER.length, ...order);
    // Felder, die es beim Speichern des Standards noch nicht gab (z. B. «Atemschutztrupps»), bleiben so, wie sie eingebaut sind (meist ausgeblendet)
    STD_HIDE.splice(0, STD_HIDE.length, ...(ok && Array.isArray(o.hide) ? [...o.hide.filter(x => ids.includes(x)), ...ORG0.hide.filter(x => !o.order.includes(x))] : ORG0.hide));
    STD_ZU.splice(0, STD_ZU.length, ...(ok && Array.isArray(o.zu) ? [...o.zu.filter(x => ids.includes(x)), ...ZU0.filter(x => !o.order.includes(x))] : ZU0));
    if (merk) try { if (ok) localStorage.setItem(KEY + '-std', JSON.stringify(o)); else localStorage.removeItem(KEY + '-std'); } catch (e) {}
    const reset = ok && +o.reset > LAY.t ? +o.reset : 0;
    if (!LAY.t || reset) { LAY = std(); LAY.t = reset; try { localStorage.setItem(KEY, JSON.stringify(LAY)); } catch (e) {} }
    else LAY = clean(LAY);
    if (bereit) apply();
  }
  try { const c = JSON.parse(localStorage.getItem(KEY + '-std')); if (c) orgSet(c); } catch (e) {}
  const fd = id => FELDER.find(f => f.id === id);
  const W = id => LAY.w[id] || fd(id).w, H = id => LAY.h[id] || fd(id).h;
  function darf(app) { const Z = window.FWZugriff; if (!Z || !app) return true; try { return Z.allows(Z.read(), app); } catch (e) { return true; } }
  const el = id => document.querySelector(`#wg [data-feld="${id}"]`);

  /* Feste Plätze (Bastian 2026-12-29: «Klappe ich ein Widget auf, verschiebt es sich in eine freie Lücke»): früher verteilte der Browser die Felder
     bei jeder Änderung neu (dense). Jetzt hat jedes Feld seine Spalte; auf- und zuklappen oder die Höhe ändern schiebt nur, was darunter steht.
     Beim ersten Mal entsteht die Verteilung wie bisher (Reihenfolge, Lücken füllen), danach gilt sie, bis man Felder verschiebt. */
  let HTMP = null;   // Höhe während des Ziehens am Griff { id, n }
  const NK = () => matchMedia('(max-width:600px)').matches ? 1 : matchMedia('(max-width:1000px)').matches ? 2 : 6;
  const breit = (id, n) => n === 6 ? W(id) : n === 2 ? (W(id) >= 4 ? 2 : 1) : 1;
  const hoch = id => !edit && LAY.zu.includes(id) ? 1 : 2 * (HTMP && HTMP.id === id ? HTMP.n : H(id));
  const spalten = n => n === 1 ? LAY.order.map(id => [id, 1]) : ((LAY.col || {})[n] || []).map(x => { const [id, c] = x.split(':'); return [id, Math.max(1, Math.min(+c, n - breit(id, n) + 1))]; });
  const merke = (n, L) => { if (n > 1) LAY.col = { ...(LAY.col || {}), [n]: L.map(([id, c]) => id + ':' + c) }; };
  const sicht = id => { const s = el(id); return !!s && !s.hidden; };
  function verteilen(n) {   // wie grid-auto-flow: row dense
    const voll = [], out = []; const frei = (r, c, b, h) => { for (let y = r; y < r + h; y++) for (let x = c; x < c + b; x++) if (voll[y] && voll[y][x]) return false; return true; };
    for (const id of LAY.order.filter(sicht)) { const b = breit(id, n), h = hoch(id); let r = 0, c = 0; for (;; c++) { if (c + b > n) { c = 0; r++; } if (frei(r, c, b, h)) break; }
      for (let y = r; y < r + h; y++) { voll[y] = voll[y] || []; for (let x = c; x < c + b; x++) voll[y][x] = 1; } out.push([id, c + 1, r]); }
    return out.sort((a, b) => a[2] - b[2] || a[1] - b[1]).map(([id, c]) => [id, c]);
  }
  function platz() {
    const wg = $('#wg'); if (!wg) return; const n = NK(); let L = spalten(n); if (!L.length) { L = verteilen(n); merke(n, L); }
    const tief = Array(n + 1).fill(1), setz = (id, c) => { const b = breit(id, n), h = hoch(id), s = el(id); let r = 1; for (let x = c; x < c + b; x++) r = Math.max(r, tief[x]); for (let x = c; x < c + b; x++) tief[x] = r + h;
      s.style.setProperty('grid-column', `${c} / span ${b}`, 'important'); s.style.setProperty('grid-row', `${r} / span ${h}`, 'important'); };
    const da = new Set(L.map(x => x[0])); L.forEach(([id, c]) => { if (sicht(id)) setz(id, c); });
    // Neu sichtbare Felder: unter die kürzeste Spalte
    const neu = LAY.order.filter(id => sicht(id) && !da.has(id)); neu.forEach(id => { const b = breit(id, n); let c = 1, best = Infinity; for (let x = 1; x + b - 1 <= n; x++) { let r = 0; for (let y = x; y < x + b; y++) r = Math.max(r, tief[y]); if (r < best) { best = r; c = x; } } setz(id, c); L.push([id, c]); });
    if (neu.length) merke(n, L);
  }
  /* Ziehen: Feld an den Platz unter dem Finger (Spalte des Ziels, darüber oder darunter) oder in die Lücke unten an einer Spalte. true = etwas hat sich bewegt */
  function hin(id, t, x, y) {
    const n = NK(), wg = $('#wg'), L = spalten(n), von = L.findIndex(a => a[0] === id); if (von < 0) return false; const alt = JSON.stringify(L), tg = t && t.closest('#wg [data-feld]'); let c, zu;
    const max = n - breit(id, n) + 1; const [ich] = L.splice(von, 1);
    if (tg) { const z = tg.dataset.feld; if (z === id) return false; const i = L.findIndex(a => a[0] === z); if (i < 0) return false; const r = tg.getBoundingClientRect(); c = L[i][1]; zu = i + (y > r.top + r.height / 2 ? 1 : 0); }
    else { if (!t || !t.closest('#wg')) return false; const r = wg.getBoundingClientRect(); c = Math.min(n, Math.max(1, Math.floor((x - r.left) / (r.width / n)) + 1)); if (n === 6) c -= (c - 1) % Math.min(3, breit(id, n)) ; zu = 0; L.forEach(([z, zc], i) => { const s = el(z); if (sicht(z) && zc <= c && c < zc + breit(z, n) && s.getBoundingClientRect().top < y) zu = i + 1; }); }
    c = Math.max(1, Math.min(c, max)); L.splice(zu, 0, [ich[0], c]); if (JSON.stringify(L) === alt) return false;
    // Reihenfolge nachführen: gilt fürs Handy und für die andere Rasterbreite, die danach neu verteilt wird
    const rest = LAY.order.filter(z => !L.some(a => a[0] === z)); LAY.order = [...L.map(a => a[0]), ...rest]; LAY.col = {}; merke(n, L); return true;
  }
  addEventListener('resize', () => { const n = NK(); if (n !== platz.n) { platz.n = n; platz(); } });

  function apply() {
    const wg = $('#wg'); if (!wg) return;
    LAY.order.forEach((id, i) => {
      const s = el(id); if (!s) return;
      s.style.order = i; s.dataset.w = W(id); s.dataset.h = H(id);
      s.hidden = !darf(fd(id).app) || (!edit && LAY.hide.includes(id));
      s.classList.toggle('aus', LAY.hide.includes(id));
      // Zuklappen (Titel antippen): nur die Titelzeile bleibt, die anderen Felder rücken nach
      const zu = !edit && LAY.zu.includes(id), h2 = s.querySelector(':scope > h2');
      s.classList.toggle('zu', zu);
      if (h2 && !h2.querySelector('.zuI')) { const i = document.createElement('span'); i.className = 'zuI'; i.setAttribute('aria-hidden', 'true'); h2.prepend(i); h2.classList.add('zuH'); h2.title = 'Antippen: Feld zu- oder aufklappen'; }
      if (h2) h2.setAttribute('aria-expanded', String(!zu));
      // Ein Knopf unten rechts (Bastian 2026-12-23: «ändern einschalten und ausschalten»): normal ist das Feld fest
      // (nur auf-/zuklappen und bedienen). Antippen = Ändern ein: am Knopf ziehen = Höhe, am Titel ziehen = verschieben.
      const an = AEND.has(id) && !zu && !edit; s.classList.toggle('aend', an);
      const alt = h2 && h2.querySelector(':scope > .pinB'); if (alt) alt.remove();
      let gz = s.querySelector(':scope > .wgz');
      if (!gz) { gz = document.createElement('button'); gz.type = 'button'; gz.className = 'wgz'; s.appendChild(gz); }
      if (gz.dataset.an !== String(an)) { gz.dataset.an = String(an); gz.innerHTML = an ? GRIP_SVG : EDIT_SVG; }
      gz.title = an ? 'Ändern ist ein: hier ziehen = Höhe, Titel ziehen = verschieben. Antippen = fertig' : 'Antippen: Grösse und Platz ändern';
      gz.setAttribute('aria-label', gz.title); gz.setAttribute('aria-pressed', String(an));
      gz.hidden = edit || zu;
      // Stecknadel (Bastian 2026-12-25 «beim Bewegen gehört eine Stecknadel hin»): solange Ändern ein ist, antippen = fixieren
      let pn = s.querySelector(':scope > .wgp');
      if (an && !pn) { pn = document.createElement('button'); pn.type = 'button'; pn.className = 'wgp'; pn.innerHTML = PIN_SVG + '<span>Fixieren</span>'; pn.title = 'Feld fixieren: Grösse und Platz bleiben so'; pn.setAttribute('aria-label', pn.title); s.appendChild(pn); }
      if (!an && pn) pn.remove();
      if (h2) h2.title = an ? 'Ziehen: Feld verschieben' : 'Antippen: Feld zu- oder aufklappen';
      paint(id);
      let o = s.querySelector(':scope > .wgo');
      if (edit && !o) { o = document.createElement('div'); o.className = 'wgo'; s.appendChild(o); }
      if (!edit && o) o.remove();
      if (o) {
        const aus = LAY.hide.includes(id), wi = WS.indexOf(W(id));
        o.innerHTML = `<div class="wgt"><span class="grip" aria-hidden="true">⠿</span><b>${esc(fd(id).name)}</b></div>
          ${aus ? `<p class="wgaus">Ausgeblendet</p><div class="wgr"><button type="button" data-a="show" class="pri">Einblenden</button></div>` : `
          <div class="wgr"><span>Breite</span><button type="button" data-a="w-" ${wi <= 0 ? 'disabled' : ''} aria-label="schmaler">−</button><em>${WN[W(id)]}</em><button type="button" data-a="w+" ${wi >= WS.length - 1 ? 'disabled' : ''} aria-label="breiter">+</button></div>
          <div class="wgr"><span>Höhe</span><button type="button" data-a="h-" ${H(id) <= 1 ? 'disabled' : ''} aria-label="niedriger">−</button><em>${H(id)}</em><button type="button" data-a="h+" ${H(id) >= HMAX ? 'disabled' : ''} aria-label="höher">+</button></div>
          <div class="wgr"><button type="button" data-a="hide">Ausblenden</button></div>`}`;
      }
    });
    platz();
    wg.classList.toggle('edit', edit); document.body.classList.toggle('wg-edit', edit);
    const bar = $('#wgBar'); if (bar) bar.hidden = !edit;
    window.dispatchEvent(new Event('el-felder'));   // z. B. Karte neu einpassen
  }
  /* Neues in einem zugeklappten Feld: Titel blinkt leicht (alarm = rot, z. B. Rückzug im Atemschutz) bis man es öffnet */
  const SEEN = {}, CUR = {}, ALARM = {};
  function paint(id) {
    const s = el(id); if (!s) return; const zu = !edit && LAY.zu.includes(id);
    s.classList.toggle('neu', zu && CUR[id] !== undefined && SEEN[id] !== CUR[id]);
    s.classList.toggle('alarm', !!ALARM[id]);
    const h2 = s.querySelector(':scope > h2'); if (!h2) return;
    let a = h2.querySelector('.zuA'); if (ALARM[id] && zu) { if (!a) { a = document.createElement('span'); a.className = 'zuA'; const nx = [...h2.children].find(c => c !== h2.querySelector('.zuI')); if (nx) h2.insertBefore(a, nx); else h2.appendChild(a); } a.textContent = ALARM[id]; } else if (a) a.remove();
  }
  function mark(id, sig, alarm) {
    sig = String(sig ?? ''); CUR[id] = sig; const al = alarm || ''; if (ALARM[id] !== al) { ALARM[id] = al; if (KURZ[id] !== undefined) { const h = KURZ[id].replace(/^<div class="wgkA">[\s\S]*?<\/div>/, ''); KURZ[id] = null; kurz(id, h); } }
    if (SEEN[id] === undefined || !LAY.zu.includes(id)) SEEN[id] = sig;   // beim Laden und offen: nichts Neues
    paint(id);
  }
  function toggle(id) {
    if (LAY.zu.includes(id)) LAY.zu = LAY.zu.filter(x => x !== id); else LAY.zu = [...LAY.zu, id];
    SEEN[id] = CUR[id]; save(); apply();
  }
  /* Kleines Feld (Höhe 1): nur das Wichtigste (Bastian 2026-12-23). app.js liefert pro Feld eine Kurzfassung;
     ein Alarm des Felds (z. B. Rückzug) steht immer zuoberst. Ohne Kurzfassung bleibt der normale Inhalt. */
  const KURZ = {};
  function kurz(id, html) {
    const s = el(id); if (!s) return; html = html || '';
    const k = (ALARM[id] ? `<div class="wgkA">${esc(ALARM[id])}</div>` : '') + html;
    if (KURZ[id] === k) return; KURZ[id] = k;
    let d = s.querySelector(':scope > .wgk');
    if (!d) { d = document.createElement('div'); d.className = 'wgk'; const h2 = s.querySelector(':scope > h2'); if (h2) h2.after(d); else s.prepend(d); }
    d.innerHTML = k; s.classList.toggle('hasK', !!k);
  }
  const AEND = new Set();   // Felder, bei denen «Ändern» gerade eingeschaltet ist (nur auf diesem Gerät, nicht gespeichert)
  function aendT(id) { if (AEND.has(id)) AEND.delete(id); else AEND.add(id); apply(); }
  /* Höhe mit dem Griff: in den gleichen Stufen wie unter «Felder anordnen» (1–6), schnappt beim Ziehen ein */
  let rz = null;
  function stepPx(n) { const cs = getComputedStyle($('#wg')), r = parseFloat(cs.gridAutoRows) || 66, g = parseFloat(cs.rowGap) || 12; return 2 * n * r + (2 * n - 1) * g; }
  const bzz = n => { if (navigator.vibrate) try { navigator.vibrate(n); } catch (x) {} };
  let nachZug = false;   // nach dem Verschieben am Titel kein Zuklappen auslösen
  function rzDown(e) {
    if (edit || e.button > 0) return;
    const gz = e.target.closest('#wg > .card > .wgz'), h2 = !gz && e.target.closest('#wg > .card.aend > h2');
    if (!gz && !h2) return; if (h2 && e.target.closest('a,button,select,input,textarea,label')) return;
    const s = (gz || h2).parentElement, id = s.dataset.feld;
    e.preventDefault(); try { (gz || h2).setPointerCapture(e.pointerId); } catch (x) {}
    rz = { id, x: e.clientX, y: e.clientY, h0: s.getBoundingClientRect().height, n: H(id), pid: e.pointerId, mode: null, knopf: !!gz, an: AEND.has(id) };
  }
  function rzMove(e) {
    if (!rz || e.pointerId !== rz.pid) return; e.preventDefault();
    if (!rz.an) { if (Math.hypot(e.clientX - rz.x, e.clientY - rz.y) >= 8) rz.weg = true; return; }
    if (!rz.mode) { if (Math.hypot(e.clientX - rz.x, e.clientY - rz.y) < 8) return; rz.mode = rz.knopf ? 'size' : 'move'; el(rz.id).classList.add(rz.knopf ? 'rz' : 'heb'); }
    if (rz.mode === 'size') {
      const want = rz.h0 + (e.clientY - rz.y); let n = 1, best = Infinity;
      for (let k = 1; k <= HMAX; k++) { const d = Math.abs(stepPx(k) - want); if (d < best) { best = d; n = k; } }
      if (n !== rz.n) { rz.n = n; el(rz.id).dataset.h = n; HTMP = { id: rz.id, n }; platz(); bzz(6); window.dispatchEvent(new Event('el-felder')); }
      return;
    }
    // verschieben: an den Platz des Felds unter dem Finger
    const s = el(rz.id); s.style.pointerEvents = 'none';
    const t = document.elementFromPoint(e.clientX, e.clientY); s.style.pointerEvents = '';
    if (!hin(rz.id, t, e.clientX, e.clientY)) return; rz.moved = true; apply(); bzz(8);
  }
  function rzUp(e) {
    if (!rz || e.pointerId !== rz.pid) return;
    const s = el(rz.id); if (s) s.classList.remove('rz', 'heb');
    const r = rz; rz = null; HTMP = null;
    if (e.type === 'pointercancel') { apply(); return; }
    if (!r.mode) { if (r.knopf && !r.weg) { aendT(r.id); bzz(10); } return; }   // Knopf antippen = Ändern ein/aus; Titel antippen = normales Zuklappen
    nachZug = true; setTimeout(() => { nachZug = false; }, 0);
    if (r.mode === 'size' && r.n !== H(r.id)) { LAY.h[r.id] = r.n; save(); apply(); }
    else if (r.mode === 'move' && r.moved) save();
  }
  function save() {
    LAY.t = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(LAY)); } catch (e) {}
    if (cloud) try { cloud.save(LAY); } catch (e) {}
  }
  function set(id, a) {
    const wi = WS.indexOf(W(id));
    if (a === 'w-' && wi > 0) LAY.w[id] = WS[wi - 1];
    else if (a === 'w+' && wi < WS.length - 1) LAY.w[id] = WS[wi + 1];
    else if (a === 'h-' && H(id) > 1) LAY.h[id] = H(id) - 1;
    else if (a === 'h+' && H(id) < HMAX) LAY.h[id] = H(id) + 1;
    else if (a === 'hide') LAY.hide = [...new Set([...LAY.hide, id])];
    else if (a === 'show') LAY.hide = LAY.hide.filter(x => x !== id);
    else return;
    save(); apply();
  }

  /* Ziehen mit dem Finger (oder der Maus): das Feld wandert an den Platz des Felds unter dem Finger */
  let drag = null;
  function down(e) {
    if (!edit || e.button > 0) return; const o = e.target.closest('.wgo'); if (!o || e.target.closest('button')) return;
    const s = o.parentElement; drag = { id: s.dataset.feld, x: e.clientX, y: e.clientY, on: false, pid: e.pointerId };
    try { o.setPointerCapture(e.pointerId); } catch (x) {}
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (!drag.on) { drag.on = true; el(drag.id).classList.add('zieh'); }
    e.preventDefault();
    const s = el(drag.id); s.style.pointerEvents = 'none';
    const t = document.elementFromPoint(e.clientX, e.clientY); s.style.pointerEvents = '';
    if (!hin(drag.id, t, e.clientX, e.clientY)) return; apply();
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (x) {}
  }
  function up(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const s = el(drag.id); if (s) s.classList.remove('zieh');
    if (drag.on) save(); drag = null;
  }

  function init() {
    const wg = $('#wg'); if (!wg) return; bereit = true;
    wg.addEventListener('click', e => { const b = e.target.closest('#wg > .card > .wgp'); if (!b) return; e.stopPropagation(); const id = b.parentElement.dataset.feld; if (AEND.has(id)) aendT(id); });
    wg.addEventListener('contextmenu', e => { if (e.target.closest('.wgz')) e.preventDefault(); });
    wg.addEventListener('pointerdown', rzDown); addEventListener('pointermove', rzMove, { passive: false }); addEventListener('pointerup', rzUp); addEventListener('pointercancel', rzUp);
    wg.addEventListener('click', e => {
      if (edit || nachZug) return; const h = e.target.closest('#wg > .card > h2'); if (!h || e.target.closest('a,button,select,input,textarea,label')) return;
      toggle(h.parentElement.dataset.feld); });
    wg.addEventListener('click', e => { const b = e.target.closest('.wgo button[data-a]'); if (b) set(b.closest('[data-feld]').dataset.feld, b.dataset.a); });
    wg.addEventListener('pointerdown', down); addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    // Inhalt im Anordnen-Modus nicht antippbar (keine Links / Häkchen aus Versehen)
    wg.addEventListener('click', e => { if (edit && !e.target.closest('.wgo')) { e.preventDefault(); e.stopPropagation(); } }, true);
    const bar = $('#wgBar');
    if (bar) bar.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'fertig') FWFelder.edit(false);
      if (b.dataset.a === 'std' && confirm('Alle Felder wieder in die Standard-Anordnung bringen?')) { LAY = std(); save(); apply(); }
    });
    // Kleines Symbol direkt auf der Seite (Bastian 2026-12-26): öffnet «Felder anordnen» ohne Umweg über das Menü.
    // Leicht farbig (Bastian 20:37), im roten Kopf ganz rechts in der Zeile der Schnellwahl (Bastian 20:59: keine Lücke über den Feldern);
    // die Schnellwahl lässt rechts Platz, damit der Knopf auch bei voller Leiste (iPad hoch/quer) sichtbar bleibt. Im Anordnen-Modus ausgeblendet.
    let anB = $('#wgAnord'); if (!anB) { const b = anB = document.createElement('button'); b.type = 'button'; b.id = 'wgAnord'; b.className = 'wgAnord';
      b.title = 'Felder anordnen'; b.setAttribute('aria-label', 'Felder anordnen'); b.innerHTML = ANORD_SVG;
      b.addEventListener('click', () => FWFelder.edit(true)); }
    const zeig = () => { const b = anB, w = $('#wg');
      const kopf = $('.top') || document.querySelector('header'), q = kopf && kopf.querySelector(':scope > .fwq.zeile');
      if (kopf && b.parentElement !== kopf) kopf.appendChild(b);
      b.classList.toggle('inq', !!q); document.body.classList.toggle('wg-anq', !!q);
      b.hidden = edit || !w || !w.offsetParent; };
    zeig();
    setInterval(zeig, 1000); addEventListener('el-felder', zeig);
    addEventListener('fw-zugriff', apply);
    apply();
  }

  const PIN_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M15.5 2.5 21.5 8.5 19.8 9.4 16.6 12.6 17 17.5 15.5 19 11 14.5 4.5 21 3 21 3 19.5 9.5 13 5 8.5 6.5 7 11.4 7.4 14.6 4.2z"/></svg>';
  const ANORD_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 13.5v8M13.5 17.5h8" stroke-linecap="round"/></svg>';
  const EDIT_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>';
  const GRIP_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 9 9 20M20 15l-5 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  /* Stift unten rechts überall am gleichen Platz; Tippfläche (28px) liegt ganz im Abstand unten (32px), überdeckt keine Knöpfe im Feld (Meldung Tester 2026-12-30) */
  /* Aussehen von Griff und Nadel (hier statt in jeder index.html, gilt für Einsatzleiter und Führungsunterstützung) */
  const css = document.createElement('style');
  css.textContent = `.wg>.card[data-h="5"]{grid-row:span 10}.wg>.card[data-h="6"]{grid-row:span 12}
.wg>.card:not(.zu):has(> .wgz:not([hidden])){padding-bottom:32px}
.wgz{position:absolute;right:2px;bottom:2px;width:40px;height:28px;padding:0;margin:0;border:0;background:transparent;display:grid;place-items:end;padding:0 6px 4px 0;color:var(--mute);touch-action:none;z-index:6;border-radius:10px;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.wgz{cursor:pointer;opacity:.6}.wgz:hover{opacity:1;color:var(--ink)}
.wg>.card.aend .wgz{opacity:1;color:var(--c);background:transparent;cursor:ns-resize}.wg>.card.aend .wgz svg{background:color-mix(in srgb,var(--c) 16%,var(--card,#fff));border-radius:6px;padding:2px}
.wgAnord{flex:none;width:38px;height:38px;min-height:38px !important;padding:0 !important;display:grid;place-items:center;border-radius:50%;border:2px solid #1557c0 !important;background:#e3edfb !important;color:#1557c0 !important;-webkit-tap-highlight-color:transparent;box-shadow:0 1px 4px rgba(0,0,0,.25)}
/* Journal ganz breit (Bastian 2026-12-27): Name rechts auf der gleichen Zeile, so passen bei Höhe 2 die letzten drei Einträge */
.wg>.card[data-feld="journal"][data-w="6"] .log li{padding-top:5px;padding-bottom:5px}
.wg>.card[data-feld="journal"][data-w="6"] .log li>span{display:flex;gap:12px;align-items:baseline}
.wg>.card[data-feld="journal"][data-w="6"] .log li>span>small{display:inline;margin:0 0 0 auto;white-space:nowrap;flex:none}
/* Journal klein (Bastian 2026-12-27 «wirklich nur die letzten drei Meldungen … noch kleiner: nur noch Einträge erstellen»):
   Höhe 2 = genau drei Einträge sichtbar, je eine Zeile, ältere mit Rollen (Rollbalken darf sein); Höhe 1 = nur die Eingabe */
.wg>.card[data-feld="journal"][data-h="2"] .log{flex:none;height:96px;overflow-y:auto}
.wg>.card[data-feld="journal"][data-h="2"] .log li{grid-template-columns:auto minmax(0,1fr);height:32px;box-sizing:border-box;padding-top:0;padding-bottom:0;align-items:center;overflow:hidden}
.wg>.card[data-feld="journal"][data-h="2"][data-w="6"] .log li>span{white-space:nowrap;overflow:hidden}
.wg>.card[data-feld="journal"][data-h="2"] .log li time small.d{display:inline;margin-left:4px}
.wg>.card[data-feld="journal"][data-h="2"]:not([data-w="6"]) .log li>span{display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.wg>.card[data-feld="journal"][data-h="2"]:not([data-w="6"]) .log li>span>small{display:inline;margin-left:8px}
.wg>.card[data-feld="journal"][data-h="1"]:not(.zu)>.wgk,.wg>.card[data-feld="journal"][data-h="1"]:not(.zu)>.log{display:none !important}
.wg>.card[data-feld="journal"][data-h="1"]:not(.zu)>.qj,.wg>.card[data-feld="journal"][data-h="1"].hasK:not(.zu)>.qj:not(.wgk):not(.wgo):not(.wgz){display:flex !important;margin:0;padding:0;border:0}
.wgAnord:hover{background:#cfdff7 !important}.wgAnord[hidden]{display:none !important}
.wgAnord.inq{position:absolute;right:var(--fwq-p,14px);bottom:7px;margin:0}
body.wg-anq:has(#wgAnord:not([hidden])) .fwq.zeile{flex:0 1 calc(100% - 46px + var(--fwq-p)) !important;margin-right:46px !important;padding-right:max(0px,calc(100% - 1156px)) !important}
@media print{.wgAnord{display:none !important}}
.wgp{position:absolute;right:42px;bottom:2px;z-index:7;display:inline-flex;align-items:center;gap:3px;height:20px;min-height:20px !important;padding:0 7px 0 5px !important;border-radius:999px;border:0 !important;background:var(--c) !important;color:#fff !important;font:700 11px/1 Barlow,sans-serif !important;animation:none !important}
.wgp svg{width:12px;height:12px}
.wg>.card.aend{border-color:var(--c);box-shadow:0 0 0 2px var(--c)}
/* Wackeln wie beim iPhone (Bastian 2026-12-23): was man gerade verschieben kann, wackelt leicht; beim Ziehen ruhig */
@keyframes fwWackel{0%{transform:rotate(-.45deg)}100%{transform:rotate(.45deg)}}
.wg>.card.aend:not(.rz):not(.heb),.wg.edit>.card:not(.zieh){animation:fwWackel .16s ease-in-out infinite alternate;transform-origin:50% 50%}
.wg>.card:nth-child(2n).aend,.wg.edit>.card:nth-child(2n){animation-delay:-.08s;animation-direction:alternate-reverse}
.wg>.card:nth-child(3n).aend,.wg.edit>.card:nth-child(3n){animation-duration:.18s}
@media(prefers-reduced-motion:reduce){.wg>.card.aend,.wg.edit>.card{animation:none !important}}
.wg>.card.aend>h2{cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
.wg>.card.aend>h2::after{content:"Titel ziehen = verschieben";flex:1 0 100%;font:600 11px/1 system-ui,sans-serif;color:var(--c)}
.wg>.card.rz{border-color:var(--c);box-shadow:0 0 0 2px var(--c);user-select:none;-webkit-user-select:none}
.wg>.card.heb{border-color:var(--c);box-shadow:0 12px 30px rgba(0,0,0,.28),0 0 0 2px var(--c);transform:scale(1.015);z-index:5;user-select:none;-webkit-user-select:none;transition:transform .15s}
/* Kompakter (Bastian 2026-12-23 «übersichtlicher und kleiner»): flachere Zeilen, kleinere Titel, Zahlen in einer Zeile */
.wg{--wgr:52px;gap:10px}
.wg>.card{padding:10px 12px;border-radius:10px}
.wg>.card[data-w="1"]{grid-column:span 1}
.wg>.card>h2{font-size:18px;margin-bottom:6px;gap:6px}
.wg>.card>h2 a,.wg>.card>h2 button:not(.wgz){font-size:13px;min-height:34px;padding:3px 10px}
.wg .sums{display:flex;flex-wrap:wrap;gap:2px 14px;margin:0 0 6px}
.wg .sums div{border:0;padding:0;display:flex;flex-direction:row-reverse;justify-content:flex-end;align-items:baseline;gap:5px;min-width:0}
.wg .sums span{font-size:13px}.wg .sums span.sr{display:none}
.wg .sums b{display:inline;font-size:20px}.wg .sums b.nast{font-size:20px !important}
.wg .naGo{margin-top:4px;font-size:13.5px}
.wg .mtl{gap:4px}.wg .mtl span{font-size:12.5px;padding:2px 8px}
.wg>.card :is(input,select):not([type=checkbox]):not([type=radio]){min-height:38px;padding:6px 10px;font-size:15px}
.wg>.card textarea{padding:6px 10px;font-size:15px}
.wg>.card :is(.qj,.fwpz-q,.fwvm-in,.fwvm-q) button,.wg>.card button.pri{min-height:38px;padding:4px 12px;font-size:14px}
.wg .fwpz-q .fwpz-a{font-size:22px;padding:0;width:44px}
.wg .qj{margin-bottom:4px;padding-bottom:6px}
.wg .log li{padding:4px 2px;font-size:14px;gap:6px;grid-template-columns:44px minmax(0,1fr)}
.wg .doc{padding:5px 8px;margin-bottom:4px;gap:8px;border-radius:8px}.wg .doc .pdf{width:30px;height:36px}.wg .doc small{font-size:12.5px}
.wg .apL{gap:4px}.wg .apR{min-height:44px;padding:5px 8px;gap:8px}.wg .apI{width:30px;height:30px}
.wg .fwvm{gap:6px}.wg .fwvm-s{padding:2px 10px;gap:8px;border-width:1px;border-radius:8px}.wg .fwvm-s b{font-size:28px}.wg .fwvm-s span{font-size:15px}.wg .fwvm-s small{font-size:12px}
.wg .fwvm-r .pm button{min-height:38px}.wg .fwvm-r .o{min-height:38px}
.wg>.card[data-feld="bau"]{container-type:inline-size}
.wg .bau{gap:0}
.wg .bau .fl{border:2px solid var(--mute);border-top-width:0;border-radius:0}
.wg .bau .roof+.fl,.wg .bau .dach+.fl{border-top-width:2px}
.wg .wgb.leaflet-container{overflow:hidden}
.wg .bau:has(> .dach),.wg .bau:has(> .ground){padding-left:6px;padding-right:6px}
.wg .bau .ground{margin:0 -4px;height:5px;border-radius:2px}
.wg .bau .roof{height:26px;margin:0 2px;background:var(--mute);opacity:.55;clip-path:polygon(50% 0,100% 100%,0 100%)}
.wg .bau .dach{position:relative;min-height:56px;margin:0 -6px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:24px 6% 5px;gap:2px}
.wg .bau .dach::before{content:"";position:absolute;inset:0;background:color-mix(in srgb,var(--mute) 38%,var(--field));clip-path:polygon(50% 0,100% 100%,0 100%)}
.wg .bau .dach>*{position:relative}.wg .bau .dach.on{padding-top:30px}
.wg .bau .dach .fn{font:700 12px Barlow,sans-serif;color:var(--ink);opacity:.75}
.wg .bau .dach .tm{display:flex;flex-wrap:wrap;justify-content:center;gap:3px}
.wg .fl{min-height:30px;grid-template-columns:56px minmax(0,1fr)}.wg .fl .fn{font-size:12.5px}.wg .fl .tm{padding:3px;gap:3px}
.wg .tb{font-size:13.5px;padding:2px 7px;gap:5px}
@container (max-width:300px){
  .wg .fl{grid-template-columns:38px minmax(0,1fr)}.wg .fl .fn{font-size:11.5px}
  .wg .tb{font-size:13px;padding:2px 5px;gap:3px}.wg .tb small{font-size:11px}
  .wg .sums{gap:0 10px}.wg .sums b{font-size:17px}.wg .sums span{font-size:12px}
  .wg>.card>h2{font-size:16px}
}
.wgk{display:none}
.wg>.card[data-h="1"].hasK:not(.zu)>.wgk{display:flex;flex-direction:column;gap:5px;flex:1 1 auto;min-height:0;overflow:hidden}
.wg>.card[data-h="1"].hasK:not(.zu)>:not(h2):not(.wgk):not(.wgo):not(.wgz){display:none !important}
.wg>.card[data-h="1"].hasK:not(.zu)>h2{flex-wrap:nowrap;white-space:nowrap;min-width:0;margin-bottom:6px}
.wg>.card[data-h="1"].hasK:not(.zu)>h2>.addcl,.wg>.card[data-h="1"].hasK:not(.zu)>h2>:is(a,.btn,button)~:is(a,.btn,button){display:none !important}
.wg>.card[data-h="1"].hasK:not(.zu)>h2 .lg{display:none}.wg>.card[data-h="1"].hasK:not(.zu)>h2 .sm{display:inline}
.wg>.card[data-h="1"].hasK:not(.zu)>h2>#apN,.wg>.card[data-h="1"].hasK:not(.zu)>h2>#biN{display:none}
.wgk .mtl{flex-wrap:wrap;overflow:hidden;gap:2px 4px;flex:none;padding-top:1px}.wgk .mtl span{white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis;padding:0 6px !important;font-size:12px !important;line-height:1.28}
.wgk .sums{margin:0;gap:6px}.wgk .sums div{padding:2px 8px}.wgk .sums b{font-size:20px}
.wgk .kz{display:flex;align-items:baseline;gap:8px;min-width:0;font-size:14.5px;line-height:1.3}
.wgk .kz>b{flex:none;font:700 22px/1 "Barlow Condensed",sans-serif;font-variant-numeric:tabular-nums}
.wgk .kz>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wgk .kz.r>b,.wgk .kz.r>span{color:var(--red)}
.wgk .kt{font-size:14px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.wgk .kt time{font-weight:700;margin-right:6px;font-variant-numeric:tabular-nums}.wgk .kt small{color:var(--mute)}
.wgk .kt.prio{background:color-mix(in srgb,var(--warn) 40%,transparent);font-weight:700;border-radius:4px;padding:0 4px}
.wgk .kc{display:flex;flex-wrap:wrap;gap:4px}.wgk .kc span{font-size:13px;font-weight:700;padding:2px 8px;border-radius:999px;border:1px solid var(--line)}.wgk .kc span.r{border-color:var(--red);color:var(--red)}
.wgk .ki{display:flex;gap:10px;align-items:center;min-height:0;flex:1}.wgk .ki img{height:100%;max-height:72px;aspect-ratio:4/3;object-fit:cover;border-radius:6px;background:#16181a}
.wgkA{background:var(--red);color:#fff;font-weight:700;font-size:14.5px;border-radius:8px;padding:4px 10px;animation:zuAl 1s steps(2) infinite}
.wg>.card.nudge{animation:fwNudge .5s}
@keyframes fwNudge{20%,60%{transform:translateX(-4px)}40%,80%{transform:translateX(4px)}}
@media(prefers-reduced-motion:reduce){.wg>.card.nudge{animation:none}}`;
  document.head.appendChild(css);

  window.FWFelder = {
    FELDER,
    edit(on) { edit = !!on; apply(); if (edit) { const b = $('#wgBar'); if (b) b.scrollIntoView({ block: 'nearest' }); } },
    get editing() { return edit; },
    layout: () => LAY,
    // Anordnung aus Firestore (anderes Gerät): übernehmen, wenn neuer als die auf diesem Gerät
    remote(L) { const c = clean(L); if (c.t > LAY.t && !drag && !rz) { LAY = c; try { localStorage.setItem(KEY, JSON.stringify(LAY)); } catch (e) {} apply(); } },
    cloud(c) { cloud = c; },
    org(o) { if (!drag && !rz) orgSet(o, true); },
    mark, toggle, kurz, gesehen(id, sig) { SEEN[id] = String(sig ?? ''); paint(id); }, zu: id => LAY.zu.includes(id),
    // Feld sichtbar machen, aufklappen und hinscrollen (z. B. Schnellwahl «ELW» → fu/#elw)
    zeige(id) { if (!fd(id)) return; let ch = false; if (LAY.hide.includes(id)) { LAY.hide = LAY.hide.filter(x => x !== id); ch = true; } if (LAY.zu.includes(id)) { LAY.zu = LAY.zu.filter(x => x !== id); ch = true; }
      if (ch) { save(); apply(); } const s = document.querySelector(`[data-feld="${id}"]`); if (!s || s.hidden) return;
      setTimeout(() => { s.scrollIntoView({ block: 'center', behavior: 'smooth' }); s.classList.remove('nudge'); void s.offsetWidth; s.classList.add('nudge'); }, 300); },
    apply, init
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
