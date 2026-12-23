/* Diktat (Spracheingabe) für alle Journal-Felder – gemeinsam für alle Feuerwehr-Apps.
   Bastian 2026-12-23: «überall, wo ich ein Journal führen kann, ein Mikrofonsymbol» + Stufe 1 «Wortliste ausbauen».

   Was die Korrektur kennt (nichts davon steht hier im Code ausser den allgemeinen Fachbegriffen):
   1. Wortliste «Fachbegriffe» (Journal › Einstellungen, Firestore config/journal.words, gilt für alle Geräte).
      Format pro Zeile:  falsch | auch falsch = Richtig
   2. Personen, Fahrzeuge, Geräte, Partner aus Einstellungen › Grunddaten (FWStamm.read(), lokal zwischengespeichert).
   3. Strassen und Orte rund um den Startort der Plattform (swisstopo, amtliches Strassenverzeichnis, 30 Tage zwischengespeichert).
   4. Funk- und Feuerwehrbegriffe (FACH unten).
   Ähnlich klingende Wörter (Kölner Phonetik + höchstens 1–2 Buchstaben anders) werden zum bekannten Wort korrigiert.
   Zahlen werden NIE verändert: Wörter mit Ziffern sind von jeder Korrektur ausgenommen.
   Wer ein diktiertes Wort von Hand verbessert, wird nach dem Eintragen gefragt, ob es sich das merken soll
   (→ neue Zeile in der Wortliste, für alle Geräte).

   Einbinden:  <script src="../shared/fwdiktat.js?v=1"></script>
   FWDiktat.attach(input, { before: prioKnopf, submit: [eintragenKnopf | form] })  → Mikrofon-Knopf vor «!»
   FWDiktat.connect(F, fs)   → Wortliste live aus Firestore (config/journal) und dort lernen
   FWDiktat.correct(text)    → Text korrigieren (Wortliste, Grunddaten, Strassen, Satzzeichen)
   FWDiktat.learn(diktiert, final) → fragt nach dem Eintragen, ob Korrekturen gemerkt werden sollen */
(function () {
  const DEF_WORDS = [
    'te el ef | t l f | tee el eff | tlf = TLF',
    'ha el ef | h l f | hlf = HLF',
    'em te ef | m t f | mtf = MTF',
    'a de el | a d l | adl = ADL',
    'e el we | e l w | elw = ELW',
    'er we | r w = RW',
    'a de ef | a d f | adf | ah de ef = AdF',
    'a s ü | asü | a es ü = Atemschutzüberwachung',
    'ka po | kapo | kappo = KAPO',
    'reco | recco | rekko | reko = Reko',
    'ka pe | k p = KP',
    'be em a | b m a | bma = BMA',
    'san hist | sanhist | san hilfsstelle | sanitäts hilfsstelle = San Hist',
    'poly com | polikom | polycom | poli com = Polycom',
    'mayday | mäi däi | may day | mey dey = Mayday',
    'rega | reega = Rega',
    'atemschutz trupp = Atemschutztrupp',
    'atemschutz geräte träger | atemschutz geräteträger = Atemschutzgeräteträger',
    'einsatz leiter = Einsatzleiter',
    'rettungs achse = Rettungsachse',
    'pionier fahrzeug = Pionierfahrzeug',
    'tank lösch fahrzeug = Tanklöschfahrzeug',
    'strahl rohr = Strahlrohr',
    'schlauch leitung = Schlauchleitung',
    'öl wehr = Ölwehr',
    'chemie wehr = Chemiewehr',
    'verkehrs dienst = Verkehrsdienst',
    'ab sperrung = Absperrung'
  ].join('\n');
  // Funk- und Feuerwehrbegriffe: getrennt erkannte Wortteile werden zusammengefügt, ähnlich klingende korrigiert
  const FACH = ['Lagemeldung', 'Rückmeldung', 'Zwischenmeldung', 'Schlussmeldung', 'Einsatzbereit', 'Nachalarmierung', 'Alarmstufe', 'Alarmstufenerhöhung', 'Nachaufgebot',
    'Wasserbezug', 'Hydrant', 'Hydrantenleitung', 'Transportleitung', 'Zubringerleitung', 'Löschwasser', 'Atemschutzeinsatz', 'Atemschutzgerät', 'Rückzug', 'Personenrettung', 'Menschenrettung',
    'Brandbekämpfung', 'Brandherd', 'Brandausbruch', 'Brandwache', 'Nachlöscharbeiten', 'Rauchentwicklung', 'Rauchgase', 'Belüftung', 'Überdruckbelüftung', 'Wärmebildkamera',
    'Sammelplatz', 'Warteraum', 'Patientensammelstelle', 'Sammelstelle', 'Einsatzleitung', 'Kommandoposten', 'Führungsunterstützung', 'Atemschutzüberwachung',
    'Notarzt', 'Rettungsdienst', 'Kantonspolizei', 'Ambulanz', 'Sanität', 'Verkehrsdienst', 'Absperrung', 'Umleitung', 'Strassenrettung', 'Verkehrsunfall',
    'Elementarereignis', 'Wasserwehr', 'Ölwehr', 'Chemiewehr', 'Gefahrgut', 'Ölsperre', 'Bindemittel', 'Motorspritze', 'Tauchpumpe', 'Wassersauger', 'Notstromaggregat',
    'Drehleiter', 'Autodrehleiter', 'Hubrettungsfahrzeug', 'Rüstwagen', 'Tanklöschfahrzeug', 'Hilfeleistungslöschfahrzeug', 'Mannschaftstransporter', 'Pionierfahrzeug', 'Kommandofahrzeug',
    'Brandmeldeanlage', 'Sprinkleranlage', 'Feuerwehrschlüsseldepot', 'Brandfallsteuerung', 'Treppenhaus', 'Dachgeschoss', 'Obergeschoss', 'Untergeschoss', 'Erdgeschoss', 'Tiefgarage',
    'Einsatzende', 'Retablierung', 'Übergabe', 'Auftrag', 'erledigt', 'verstanden'];
  const PUNCT = [
    ['neue zeile|neuer absatz|nächste zeile', '\n'],
    ['doppelpunkt', ':'], ['fragezeichen', '?'], ['ausrufezeichen', '!'],
    ['bindestrich', '-'], ['komma', ','], ['punkt', '.']
  ];
  const KW = 'fw-diktat-words', KS = 'fw-diktat-strassen', KL = 'fw-diktat-lang';
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  /* ---------- Wortliste (falsch = Richtig) ---------- */
  const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const L_ = '\\p{L}\\p{N}';
  const wordRe = alt => new RegExp(`(^|[^${L_}])(${alt})(?=$|[^${L_}])`, 'giu');
  let WORDS = ls.get(KW) || DEF_WORDS, DICT = [];
  function buildDict(txt) {
    DICT = [];
    for (const line of String(txt || '').split('\n')) {
      const i = line.lastIndexOf('='); if (i < 1) continue;
      const to = line.slice(i + 1).trim(); if (!to) continue;
      const alts = line.slice(0, i).split('|').map(a => a.trim()).filter(Boolean)
        .map(a => a.split(/\s+/).map(reEsc).join('[\\s.\\-]*'));
      if (alts.length) try { DICT.push([wordRe(alts.join('|')), to]); } catch (e) {}
    }
  }
  buildDict(WORDS);
  const PUNCT_RE = PUNCT.map(([a, to]) => [wordRe(a.split('|').map(x => x.split(' ').map(reEsc).join('\\s+')).join('|')), to]);
  function setWords(w) { WORDS = String(w || ''); ls.set(KW, WORDS); buildDict(WORDS); try { dispatchEvent(new CustomEvent('fwdiktat')); } catch (e) {} }
  /* Wortliste als Liste für Einstellungen: [{ richtig, oft: [...] }] – gleiche «richtig» zusammengefasst */
  function parseList(txt) {
    const out = [], by = new Map();
    for (const line of String(txt || '').split('\n')) {
      const i = line.lastIndexOf('='); if (i < 1) continue;
      const richtig = line.slice(i + 1).trim(); if (!richtig) continue;
      const oft = line.slice(0, i).split('|').map(a => a.trim()).filter(Boolean); if (!oft.length) continue;
      let e = by.get(richtig); if (!e) { e = { richtig, oft: [] }; by.set(richtig, e); out.push(e); }
      for (const o of oft) if (!e.oft.some(x => x.toLowerCase() === o.toLowerCase())) e.oft.push(o);
    }
    return out;
  }
  const clean1 = s => String(s || '').replace(/[|=\n\r]/g, ' ').replace(/\s+/g, ' ').trim();
  const toText = list => list.map(e => ({ r: clean1(e.richtig), o: (e.oft || []).map(clean1).filter(Boolean) })).filter(e => e.r && e.o.length).map(e => e.o.join(' | ') + ' = ' + e.r).join('\n');
  /* Wortliste speichern (Einstellungen): lokal + config/journal */
  function saveWords(w) {
    setWords(w);
    if (!store) return Promise.reject(new Error('nicht verbunden'));
    return store.F.setDoc(store.F.doc(store.fs, 'config', 'journal'), { words: WORDS, t: Date.now(), by: 'Einstellungen' }, { merge: true });
  }

  /* ---------- Kölner Phonetik (deutsche Aussprache) ---------- */
  function koeln(w) {
    const s = String(w).toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 's').replace(/ph/g, 'f').replace(/[^a-z]/g, '');
    let out = '', last = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i], p = s[i - 1] || '', n = s[i + 1] || '';
      let d;
      if ('aeijouy'.includes(c)) d = '0';
      else if (c === 'h') d = '';
      else if (c === 'b') d = '1';
      else if (c === 'p') d = n === 'h' ? '3' : '1';
      else if (c === 'd' || c === 't') d = 'csz'.includes(n) ? '8' : '2';
      else if ('fvw'.includes(c)) d = '3';
      else if ('gkq'.includes(c)) d = '4';
      else if (c === 'c') d = i === 0 ? ('ahkloqrux'.includes(n) ? '4' : '8') : ('sz'.includes(p) ? '8' : 'ahkoqux'.includes(n) ? '4' : '8');
      else if (c === 'x') d = 'ckq'.includes(p) ? '8' : '48';
      else if (c === 'l') d = '5';
      else if (c === 'm' || c === 'n') d = '6';
      else if (c === 'r') d = '7';
      else if (c === 's' || c === 'z') d = '8';
      else d = '';
      if (d && d !== last) out += d;
      if (d) last = d;
    }
    return out[0] + out.slice(1).replace(/0/g, '');
  }
  function dist(a, b) {  // Levenshtein mit Vertauschung (Damerau)
    const m = a.length, n = b.length; if (Math.abs(m - n) > 3) return 9;
    const d = []; for (let i = 0; i <= m; i++) { d[i] = [i]; } for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  const norm = s => String(s).toLowerCase().replace(/ß/g, 'ss').replace(/[\s\-.]/g, '');
  const hasDigit = s => /\d/.test(s);

  /* ---------- Bekannte Wörter: Grunddaten, Strassen/Orte, Fachbegriffe ---------- */
  let LEX = null, LEXsig = '';
  function strassen() { try { const o = JSON.parse(ls.get(KS) || 'null'); return o && Array.isArray(o.n) ? o.n : []; } catch (e) { return []; } }
  function lexicon() {
    const st = window.FWStamm && FWStamm.read ? FWStamm.read() : null;
    const sig = (st && (st.upd || '') + ':' + JSON.stringify(st).length) + '|' + (ls.get(KS) || '').length;
    if (LEX && sig === LEXsig) return LEX;
    const terms = new Map();
    const add = (t, kind) => {
      t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t || t.length < 3 || hasDigit(t)) return;
      const k = norm(t); if (!terms.has(k)) terms.set(k, { t, k, n: t.split(' ').length, ph: koeln(t.replace(/\s/g, '')), kind });
    };
    if (st) {
      for (const p of (st.personen || [])) {
        add(p.name, 'p'); add(p.vorname, 'p');
        if (p.vorname && p.name) add(p.vorname + ' ' + p.name, 'p');
      }
      for (const m of [...(st.fahrzeuge || []), ...(st.geraete || []), ...(st.partner || [])]) {
        const nm = String(m.name || '').replace(/\s*\d+$/, ''); add(nm, 'm'); if (m.info) add(m.info, 'm');
      }
    }
    for (const s of strassen()) add(s, 's');
    for (const f of FACH) add(f, 'f');
    LEX = { list: [...terms.values()], map: terms }; LEXsig = sig;
    return LEX;
  }

  /* Strassen und Orte im Umkreis von ca. 4 km um den Startort (swisstopo), 30 Tage zwischengespeichert */
  let stLoading = false;
  async function loadStrassen() {
    if (stLoading || !navigator.onLine) return; stLoading = true;
    try {
      const home = window.FWPlattform && FWPlattform.home ? FWPlattform.home() : [47.4655, 9.5905];
      const lat = +home[0], lng = +home[1]; if (!isFinite(lat) || !isFinite(lng)) return;
      const key = lat.toFixed(2) + ',' + lng.toFixed(2);
      let old = null; try { old = JSON.parse(ls.get(KS) || 'null'); } catch (e) {}
      if (old && old.key === key && Date.now() - old.t < 30 * 864e5) return;
      const bb = [lng - 0.055, lat - 0.035, lng + 0.055, lat + 0.035].map(v => v.toFixed(4)).join(',');
      const names = new Set();
      for (let off = 0; off < 3000; off += 200) {
        const u = 'https://api3.geo.admin.ch/rest/services/all/MapServer/identify?geometryType=esriGeometryEnvelope&geometry=' + bb +
          '&sr=4326&layers=all:ch.swisstopo.amtliches-strassenverzeichnis&tolerance=0&limit=200&offset=' + off + '&returnGeometry=false&lang=de';
        const r = await fetch(u); if (!r.ok) break;
        const res = ((await r.json()) || {}).results || [];
        for (const x of res) { const a = x.attributes || {}; if (a.label) names.add(String(a.label)); if (a.com_name) names.add(String(a.com_name).replace(/\s*\(.*\)$/, '')); }
        if (res.length < 200) break;
      }
      if (names.size) { ls.set(KS, JSON.stringify({ key, t: Date.now(), n: [...names].slice(0, 4000) })); LEX = null; }
    } catch (e) {} finally { stLoading = false; }
  }

  /* Wörter des Texts mit bekannten Begriffen vergleichen (1–3 Wörter zusammen, z. B. «Töber Strasse» → «Töberstrasse») */
  function fuzzy(text) {
    const L = lexicon(); if (!L.list.length) return text;
    const parts = text.split(/([\p{L}\p{N}'’\-]+)/u);  // ungerade Indizes = Wörter
    const W = []; for (let i = 1; i < parts.length; i += 2) W.push(i);
    const out = parts.slice();
    for (let wi = 0; wi < W.length; wi++) {
      let done = false;
      for (let n = 3; n >= 1 && !done; n--) {
        if (wi + n > W.length) continue;
        const idx = W.slice(wi, wi + n);
        // nur Leerzeichen dazwischen; keine Ziffern (Zahlen nie verändern)
        if (idx.some((p, j) => j && !/^[ \t]+$/.test(parts[p - 1]))) continue;
        const toks = idx.map(p => parts[p]); if (toks.some(hasDigit)) continue;
        const raw = toks.join(' '), k = norm(raw);
        let hit = L.map.get(k);
        if (hit) {
          // genau gleiches Wort: nur bei mehreren Wortteilen oder Grossschreibung anfassen (z. B. «frei» bleibt klein, auch wenn jemand Frei heisst)
          if (n === 1 && (hit.t === raw || (hit.kind !== 'f' && raw[0] !== raw[0].toUpperCase()))) hit = null;
        } else if (k.length >= 5 && (n > 1 || raw[0] === raw[0].toUpperCase() || hit === undefined)) {
          const ph = koeln(raw.replace(/\s/g, '')), max = k.length >= 9 ? 2 : 1;
          let best = null, bd = 9;
          for (const t of L.list) {
            if (t.ph !== ph || Math.abs(t.k.length - k.length) > max || t.k[0] !== k[0]) continue;
            const d = dist(t.k, k); if (d <= max && d < bd) { best = t; bd = d; }
          }
          // einzelne kleingeschriebene Wörter nur zu Fachbegriffen korrigieren, nicht zu Namen
          if (best && n === 1 && raw[0] !== raw[0].toUpperCase() && best.kind !== 'f') best = null;
          hit = best;
        } else hit = null;
        if (hit) {
          out[idx[0]] = hit.t; for (let j = 1; j < n; j++) { out[idx[j]] = ''; out[idx[j] - 1] = ''; }
          wi += n - 1; done = true;
        }
      }
    }
    return out.join('');
  }

  function applyDict(t) {
    for (const [re, to] of DICT) t = t.replace(re, (m, pre, w) => hasDigit(w) ? m : pre + to);
    for (const [re, to] of PUNCT_RE) t = t.replace(re, (m, pre) => pre + to);
    return t;
  }
  function tidy(t) {
    return t.replace(/ß/g, 'ss')
      .replace(/[ \t]+([.,:;?!])/g, '$1')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/([.,:;?!])(?=[^\s.,:;?!\d])/g, '$1 ')
      .replace(/(^|[.?!]\s+|\n)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase())
      .replace(/[ \t]{2,}/g, ' ');
  }
  const correct = t => fuzzy(applyDict(String(t || '')));

  /* ---------- Lernen: von Hand verbesserte Wörter merken ---------- */
  let store = null;  // { F, fs }
  function connect(F, fs) {
    if (!F || !fs || store) return; store = { F, fs };
    try { F.onSnapshot(F.doc(fs, 'config', 'journal'), d => { const o = d.exists() ? d.data() : null; if (o && typeof o.words === 'string') setWords(o.words); }, () => {}); } catch (e) {}
  }
  const toks = s => String(s || '').split(/\s+/).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
  function changes(a, b) {  // ersetzte Wortgruppen (je 1–3 Wörter) zwischen diktiert (a) und eingetragen (b)
    const A = toks(a), B = toks(b), m = A.length, n = B.length; if (!m || !n || m > 80 || n > 80) return [];
    const c = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) c[i][j] = A[i].toLowerCase() === B[j].toLowerCase() ? c[i + 1][j + 1] + 1 : Math.max(c[i + 1][j], c[i][j + 1]);
    const res = []; let i = 0, j = 0, da = [], db = [];
    const flush = () => { if (da.length && db.length && da.length <= 3 && db.length <= 3) res.push([da.join(' '), db.join(' ')]); da = []; db = []; };
    while (i < m || j < n) {
      if (i < m && j < n && A[i].toLowerCase() === B[j].toLowerCase()) { flush(); i++; j++; }
      else if (j < n && (i === m || c[i][j + 1] >= c[i + 1][j])) db.push(B[j++]);
      else da.push(A[i++]);
    }
    flush();
    // nie Zahlen lernen; nur echte Verbesserungen (ähnlich lang, nicht ganz anderer Inhalt)
    return res.filter(([f, t]) => !hasDigit(f) && !hasDigit(t) && f.toLowerCase() !== t.toLowerCase() && f.length >= 2 && dist(norm(f), norm(t)) <= Math.max(3, Math.ceil(norm(t).length / 2)));
  }
  function save(pairs) {
    let w = WORDS.replace(/\s+$/, '');
    for (const [f, t] of pairs) w += '\n' + f.toLowerCase() + ' = ' + t;
    setWords(w.trim());
    if (!store && window.FWDiktat.onLearn) try { window.FWDiktat.onLearn(WORDS); } catch (e) {}
    if (store) try { store.F.setDoc(store.F.doc(store.fs, 'config', 'journal'), { words: WORDS, t: Date.now(), by: 'Diktat' }, { merge: true }).catch(() => {}); } catch (e) {}
  }
  function toast(html, btns) {
    css(); let el = document.getElementById('fwdkToast');
    if (!el) { el = document.createElement('div'); el.id = 'fwdkToast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = '<div class="tx"></div><div class="bt"></div>'; el.querySelector('.tx').innerHTML = html;
    for (const [lbl, fn, pri] of btns) { const b = document.createElement('button'); b.type = 'button'; b.textContent = lbl; if (pri) b.className = 'pri'; b.onclick = () => { el.hidden = true; fn && fn(); }; el.querySelector('.bt').appendChild(b); }
    el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 12000);
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function learn(dictated, final) {
    const ch = changes(dictated, final).slice(0, 3); if (!ch.length) return;
    toast('Künftig so schreiben?<br>' + ch.map(([f, t]) => '«' + esc(f) + '» → <b>«' + esc(t) + '»</b>').join('<br>'),
      [['Merken', () => save(ch), true], ['Nein', null]]);
  }

  /* ---------- Spracherkennung ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const lang = () => ls.get(KL) || 'de-CH';
  const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  let cur = null;  // laufendes Diktat { stop }
  function css() {
    if (document.getElementById('fwdkCss')) return;
    const s = document.createElement('style'); s.id = 'fwdkCss';
    s.textContent = '.fwmic{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:46px;padding:0 10px;margin:0;cursor:pointer}' +
      '.fwmic svg{display:block}.fwmic.rec{background:#c8102e!important;border-color:#c8102e!important;color:#fff!important;animation:fwdkp 1.4s infinite}' +
      '@keyframes fwdkp{0%,100%{box-shadow:0 0 0 0 rgba(200,16,46,.55)}50%{box-shadow:0 0 0 7px rgba(200,16,46,0)}}' +
      '#fwdkToast{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:99999;max-width:min(440px,calc(100vw - 24px));' +
      'background:#1d2228;color:#fff;border:2px solid #ffe600;border-radius:12px;padding:12px 14px;box-shadow:0 8px 28px rgba(0,0,0,.35);font:15px/1.35 system-ui,-apple-system,sans-serif}' +
      '#fwdkToast[hidden]{display:none}#fwdkToast .bt{display:flex;gap:8px;margin-top:10px;justify-content:flex-end}' +
      '#fwdkToast button{min-height:40px;padding:0 16px;border-radius:8px;border:1px solid #6b7480;background:#2c333b;color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer}' +
      '#fwdkToast button.pri{background:#ffe600;border-color:#ffe600;color:#16181a}';
    document.head.appendChild(s);
  }
  function attach(input, opts) {
    if (!input || input.dataset.fwdk) return; input.dataset.fwdk = '1'; opts = opts || {}; css();
    setTimeout(loadStrassen, 5000);  // Strassenliste früh holen (einmal pro 30 Tage)
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fwmic'; b.innerHTML = MIC;
    b.title = 'Sprechen (Diktat)'; b.setAttribute('aria-label', 'Diktieren'); b.setAttribute('aria-pressed', 'false');
    const ref = opts.before || input.nextSibling; input.parentNode.insertBefore(b, ref);
    let rec = null, on = false, base = '', interim = '', dictated = '';
    const ui = () => { b.classList.toggle('rec', on); b.setAttribute('aria-pressed', String(on)); b.title = on ? 'Diktat stoppen' : 'Sprechen (Diktat)'; };
    const show = () => { input.value = (base + (interim ? ' ' + interim : '')).trim(); };
    const addFinal = t => { base = tidy((base + ' ' + correct(t.trim())).trim()); base = base.charAt(0).toUpperCase() + base.slice(1); dictated = base; };
    // Stopp: Zwischentext übernehmen und die Erkennung ABBRECHEN (abort). Späte Ergebnisse dieser Erkennung werden verworfen,
    // sonst schreibt Chrome/Edge den Text nach dem Eintragen wieder ins (schon geleerte) Feld (Bastian 2026-12-23).
    function stop() { if (!on) return; on = false; const r = rec; rec = null; if (interim) { addFinal(interim); interim = ''; show(); } try { r.abort(); } catch (e) { try { r.stop(); } catch (x) {} } ui(); cur = null; }
    function start() {
      if (!SR) { toast('Die Spracherkennung geht in diesem Browser nicht.<br>Tipp ins Feld und benutze das <b>Mikrofon auf der Tastatur</b>.', [['OK', null, true]]); input.focus(); return; }
      if (cur) cur.stop();
      if (!navigator.onLine) toast('Offline: Die Spracherkennung braucht je nach Gerät Internet. Sonst das Mikrofon der Tastatur benutzen.', [['OK', null, true]]);
      loadStrassen();
      on = true; base = input.value.trim(); interim = ''; cur = { stop }; ui();
      const me = rec = new SR(); rec.lang = lang(); rec.continuous = true; rec.interimResults = true;
      rec.onresult = ev => {
        if (rec !== me || !on) return;   // Ergebnis einer schon gestoppten Erkennung
        let intr = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) addFinal(r[0].transcript); else intr += r[0].transcript; }
        interim = intr.trim(); show();
      };
      rec.onerror = ev => {
        if (rec !== me) return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { on = false; toast('Mikrofon nicht erlaubt. Bitte in den Einstellungen des Geräts den Mikrofon-Zugriff für den Browser erlauben.', [['OK', null, true]]); }
        else if (ev.error === 'network') { on = false; toast('Keine Verbindung zur Spracherkennung. Mikrofon der Tastatur benutzen.', [['OK', null, true]]); }
        else if (ev.error === 'language-not-supported') rec.lang = 'de-DE';
      };
      rec.onend = () => {
        if (rec !== me) return;
        if (interim) { addFinal(interim); interim = ''; show(); }
        if (on) { try { me.start(); return; } catch (e) {} }
        on = false; rec = null; ui(); if (cur && cur.stop === stop) cur = null;
      };
      try { rec.start(); } catch (e) { on = false; ui(); }
    }
    b.addEventListener('click', () => on ? stop() : start());
    // Von Hand tippen beendet das Diktat (der Text bleibt)
    input.addEventListener('keydown', e => { if (on && e.key !== 'Enter') stop(); });
    // Beim Eintragen: Diktat beenden, letzten Teil übernehmen, danach evtl. «Merken?» fragen
    const before = () => {
      if (on) stop();
      if (!dictated) return;
      const d = dictated, f = input.value; dictated = '';
      setTimeout(() => { if (input.value !== f || !f.trim()) learn(d, f); }, 300);
    };
    for (const s of [].concat(opts.submit || [])) {
      if (!s) continue;
      if (s.tagName === 'FORM') s.addEventListener('submit', before, true);
      else s.addEventListener('click', before, true);
    }
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) before(); }, true);
    return { stop, button: b };
  }

  window.FWDiktat = { DEF_WORDS, attach, connect, correct, tidy, applyDict, setWords, words: () => WORDS, learn, loadStrassen, koeln, parseList, toText, saveWords, _fuzzy: fuzzy, _changes: changes,
    setLang: l => ls.set(KL, l), lang, stopAll: () => cur && cur.stop() };
})();
