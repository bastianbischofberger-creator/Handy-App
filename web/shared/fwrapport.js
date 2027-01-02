/* Rapporte präsentieren – Feuerwehr RTL (Bastian 2026-12-23: «Absprache- und Lagerapport … Rapporte vorbereiten …
   auf dem Bildschirm rechts neben der Karte … durch den Rapport begleiten wie eine PowerPoint»;
   16:15 «durch manuellen Klick startet die Übertragung auf den ELW, statt automatisch»).

   Gleiche Rapporte wie im Feld «Rapporte» (el_einsaetze.rap). Dazu im selben Einsatz-Dokument:
   - rpf.<Rapport-ID> = { folien: [{ id, typ, titel, text }], upd, by }   – die vorbereiteten Folien
   - rplive = { id: <Rapport-ID>, idx, start, by, upd }                   – läuft gerade auf dem ELW-Bildschirm (nur von Hand)
   Der Sender (shared/fwelw.js) baut daraus das Objekt «rp» für den Bildschirm, mit den aktuellen Einsatzdaten.
   Dieses Skript zeichnet eine Folie (gleich auf dem Bildschirm und in der Vorschau der App). Alle Grössen in em:
   die Seite bestimmt mit font-size, wie gross es wird. */
(function () {
  'use strict';
  const TYPEN = [
    { id: 'titel', name: 'Titelfolie', info: 'Rapport, Uhrzeit, Ort und Ablauf (Liste der Folien)' },
    { id: 'lage', name: 'Lage', info: 'Einsatz, Adresse, Alarmzeit, Dauer, Einsatzleiter, Wind und Wetter' },
    { id: 'ap', name: 'Absprachepunkte', info: 'Die 6 FKS-Punkte mit Adresse' },
    { id: 'asue', name: 'Atemschutz', info: 'Haus mit Stockwerken: Trupps mit Druck, Funkkanal und Auftrag (ohne Namen)' },
    { id: 'mittel', name: 'Mittel', info: 'Fahrzeuge, AdF, Partner & Externe' },
    { id: 'pend', name: 'Pendenzen', info: 'Offene Aufgaben, überfällige rot' },
    { id: 'prio', name: 'Prio-Meldungen', info: 'Prio-Meldungen («!») aus dem Journal' },
    { id: 'naechster', name: 'Nächster Rapport', info: 'Art, Uhrzeit und Ort des folgenden Rapports' },
    { id: 'karte', name: 'Karte Einsatzort', info: 'Landeskarte mit dem Einsatzort (Nadel), ohne Zeichnung der Lagekarte' },
    { id: 'luftbild', name: 'Luftbild Einsatzort', info: 'Luftbild mit dem Einsatzort (Nadel), ohne Zeichnung der Lagekarte' },
    { id: 'fuehrung', name: 'Führungsstruktur', info: 'Wer führt: Gesamteinsatzleiter, Bereichsleiter, Abschnitte (App «Führungsstruktur»)' },
    { id: 'bilder', name: 'Bilder', info: 'Bis zu 4 ausgewählte Einsatzbilder (beim Vorbereiten auswählen)' },
    { id: 'plan', name: 'Einsatzplan', info: 'Eine ausgewählte Seite aus einem Einsatzplan (beim Vorbereiten auswählen)' },
    { id: 'text', name: 'Eigene Folie', info: 'Titel und Stichworte, frei geschrieben' }
  ];
  const TYP = Object.fromEntries(TYPEN.map(t => [t.id, t]));
  /* Bausteine: auf jeder Folie zusätzlich anwählbar, zeigen den aktuellen Wert aus dem Einsatz (Bastian 2026-12-23) */
  const BAU = ['lage', 'karte', 'luftbild', 'fuehrung', 'mittel', 'asue', 'ap', 'pend', 'prio', 'bilder', 'plan', 'naechster'];
  const BAU_MAX = 3;
  /* Bilder und Einsatzplan brauchen ein vorbereitetes Bild: pro Folie höchstens eines davon (Bastian 2026-12-23: «Bilder (Auswahl), Einsatzplan (Auswahl)»).
     Folie.img = { art: 'foto', ids: [Foto-IDs], upd } oder { art: 'plan', id, d, page, name, upd };
     das fertige Bild liegt in journale/<Einsatz>/rpbild/<Folien-ID> { img: data-URL JPEG, art, upd, by }. */
  const BILD = ['bilder', 'plan'];
  const bildArt = f => f ? (BILD.includes(f.typ) ? f.typ : (f.bau || []).find(b => BILD.includes(b)) || null) : null;

  /* Vorschlag beim ersten Öffnen eines Rapports (danach frei änderbar) */
  const T = (typ, titel, text, bau) => ({ typ, titel: titel || '', text: text || '', ...(bau ? { bau } : {}) });
  const VORLAGEN = {
    absprache: { name: 'Abspracherapport', folien: () => [T('titel'), T('lage'), T('text', 'Lage der Partner', 'Polizei:\nSanität:\nWeitere:'), T('ap'), T('text', 'Absichten und Aufträge', 'Feuerwehr:\nPolizei:\nSanität:'), T('mittel'), T('text', 'Verbindungen', 'Funkkanal:\nTelefon:'), T('naechster')] },
    lage: { name: 'Lagerapport', folien: () => [T('titel'), T('lage'), T('text', 'Beurteilung', ''), T('asue'), T('mittel'), T('pend'), T('prio'), T('text', 'Entschluss und Aufträge', ''), T('naechster')] },
    schluss: { name: 'Schlussrapport', folien: () => [T('titel'), T('lage'), T('mittel'), T('text', 'Rückblick', 'Was lief gut:\nWas verbessern:'), T('text', 'Retablierung', ''), T('pend')] }
  };
  /* Eigene Standard-Folien aus Einstellungen › Apps › Rapporte (config/rapport { vorlagen: { absprache|lage|schluss: { folien } } }).
     Bastian 2026-12-23: «Standardpositionen und deren Titel als Grundeinstellung». Auf dem Gerät gemerkt (fw-rp-vorlagen). */
  const STD = Object.fromEntries(Object.entries(VORLAGEN).map(([k, v]) => [k, v.folien]));
  const VKEY = 'fw-rp-vorlagen';
  function setVorlagen(cfg, merken) {
    const v = cfg && cfg.vorlagen && typeof cfg.vorlagen === 'object' ? cfg.vorlagen : {};
    for (const k of Object.keys(VORLAGEN)) {
      const L = v[k] && Array.isArray(v[k].folien) ? clean(v[k].folien).map(f => ({ typ: f.typ, titel: f.titel, text: f.text, ...(f.bau ? { bau: f.bau } : {}) })) : null;
      VORLAGEN[k].folien = L && L.length ? () => L.map(f => ({ ...f })) : STD[k];
      VORLAGEN[k].eigen = !!(L && L.length);
    }
    if (merken !== false) try { localStorage.setItem(VKEY, JSON.stringify({ vorlagen: v })); } catch (e) {}
  }
  const watch = (F, fs, cb) => F.onSnapshot(F.doc(fs, 'config', 'rapport'), d => { if (!d.exists() && d.metadata.fromCache) return; setVorlagen(d.exists() ? d.data() : null); cb && cb(); }, () => {});
  const vorlageFuer = art => /absprache/i.test(art || '') ? 'absprache' : /schluss/i.test(art || '') ? 'schluss' : 'lage';

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  /* Folien aufräumen: nur bekannte Typen, Texte begrenzt (gilt beim Speichern und beim Senden) */
  function clean(l) {
    return (Array.isArray(l) ? l : []).filter(f => f && TYP[f.typ]).slice(0, 30).map(f => ({ id: String(f.id || uid()).slice(0, 20), typ: f.typ, titel: String(f.titel || '').slice(0, 80), text: String(f.text || '').slice(0, 1200), ...(f.aus ? { aus: true } : {}),
      ...(Array.isArray(f.bau) && f.bau.some(b => BAU.includes(b) && b !== f.typ) ? { bau: einBild(f.typ, [...new Set(f.bau)].filter(b => BAU.includes(b) && b !== f.typ)).slice(0, BAU_MAX) } : {}),
      ...(cleanImg(f.img) ? { img: cleanImg(f.img) } : {}) }));
  }
  const einBild = (typ, l) => { let hat = BILD.includes(typ); return l.filter(b => !BILD.includes(b) || (hat ? false : (hat = true))); };
  function cleanImg(m) {
    if (!m || typeof m !== 'object') return null; const upd = +m.upd || 0;
    if (m.art === 'foto' && Array.isArray(m.ids) && m.ids.length) return { art: 'foto', ids: m.ids.map(x => String(x).slice(0, 40)).slice(0, 4), upd };
    if (m.art === 'plan' && m.id) return { art: 'plan', id: String(m.id).slice(0, 40), d: Math.max(0, +m.d || 0), page: Math.max(1, +m.page || 1), name: String(m.name || '').slice(0, 120), upd };
    return null;
  }
  const titel = (f, rp) => f.titel || (f.typ === 'titel' ? (rp && rp.art) || 'Rapport' : TYP[f.typ] ? TYP[f.typ].name : 'Folie');
  const sichtbar = l => clean(l).filter(f => !f.aus);

  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dauer = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 60 ? m + ' Min' : Math.floor(m / 60) + ' h ' + pad(m % 60); };
  const RICHT = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  const richt = d => RICHT[Math.round(((+d % 360) + 360) % 360 / 45) % 8];
  const leer = t => `<p class="rpm">${esc(t)}</p>`;
  /* Feuerwehrlogo (Bastian 2026-12-23: «beim Rapport fehlt das Logo»): eigenes aus Einstellungen › Plattform, sonst logo.png der Seite */
  const logo = o => { let l = o && o.logo; try { l = l || (window.FWPlattform && FWPlattform.logo()); } catch (e) {} return esc(l || 'logo.png'); };

  /* Stichworte: eine Zeile = ein Punkt. «Polizei: sperrt …» → Wort vor dem Doppelpunkt fett. Leere Zeilen = Abstand. */
  function punkte(text) {
    const L = String(text || '').split('\n').map(s => s.replace(/^\s*[-•*]\s*/, '').trimEnd());
    if (!L.some(s => s.trim())) return '';
    return '<ul class="rpu">' + L.map(s => {
      if (!s.trim()) return '<li class="sp"></li>';
      const m = /^([^:]{1,32}):\s*(.*)$/.exec(s);
      return m ? `<li><b>${esc(m[1])}:</b> ${m[2] ? esc(m[2]) : '<span class="rpm">…</span>'}</li>` : `<li>${esc(s)}</li>`;
    }).join('') + '</ul>';
  }

  /* Karte ohne Zeichnung: Kacheln von swisstopo um den Einsatzort, Nadel in der Mitte (reines HTML, kein Kartenprogramm nötig) */
  const LAYER = { karte: 'ch.swisstopo.pixelkarte-farbe', luftbild: 'ch.swisstopo.swissimage' };
  function kartenbild(rp, art, klein) {
    const E = rp.e || {}; if (E.lat == null) return leer('Kein Einsatzort mit Koordinaten.');
    const z = art === 'luftbild' ? 18 : 16, n = 2 ** z, la = E.lat * Math.PI / 180;
    const x = (E.lng + 180) / 360 * n, y = (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n;
    const T = 9, x0 = Math.floor(x), y0 = Math.floor(y); let tiles = '';
    for (let dx = -3; dx <= 3; dx++) for (let dy = -2; dy <= 2; dy++) {
      const tx = x0 + dx, ty = y0 + dy;
      tiles += `<img src="https://wmts.geo.admin.ch/1.0.0/${LAYER[art]}/default/current/3857/${z}/${tx}/${ty}.jpeg" alt="" style="left:calc(50% + ${((tx - x) * T).toFixed(3)}em);top:calc(50% + ${((ty - y) * T).toFixed(3)}em)">`;
    }
    return `<div class="rpmap${klein ? ' klein' : ''}">${tiles}<span class="rppin"></span><span class="rpatt">© swisstopo</span>${E.adr ? `<span class="rpadr">${esc(E.adr)}</span>` : ''}</div>`;
  }
  const INHALT = {
    karte(f, rp, o) { return kartenbild(rp, 'karte', o.klein) + punkte(f.text); },
    luftbild(f, rp, o) { return kartenbild(rp, 'luftbild', o.klein) + punkte(f.text); },
    titel(f, rp, o) {
      const L = (rp.folien || []).map((x, i) => ({ x, i })).filter(z => z.x.typ !== 'titel');
      const E = rp.e || {};
      return `<div class="rpt"><img class="rplg" src="${logo(o)}" alt=""><div class="rpt1">${esc(rp.art || 'Rapport')}</div><div class="rpt2">${rp.t ? hm(rp.t) : ''}${rp.ort ? ' · ' + esc(rp.ort) : ''}</div>
        ${E.bez ? `<div class="rpt3">${esc(E.bez)}${E.adr ? `<small>${esc(E.adr)}</small>` : ''}</div>` : ''}</div>
        ${L.length ? `<div class="rps">Ablauf</div><ol class="rpo">${L.map(z => `<li class="${z.i === o.idx ? 'on' : ''}">${esc(titel(z.x, rp))}</li>`).join('')}</ol>` : ''}${punkte(f.text)}`;
    },
    lage(f, rp) {
      const E = rp.e || {}, W = rp.wx, now = Date.now();
      const kv = [['Einsatz', esc(E.bez || '–')], ['Adresse', esc(E.adr || '–')], ['Alarm', E.t ? `${hm(E.t)} <span class="rpm">· seit ${dauer(now - E.t)}</span>` : '–']];
      if (E.stufe) kv.push(['Stichwort', esc(E.stufe)]);
      if (E.el) kv.push(['Einsatzleiter', esc(E.el)]);
      if (W && (W.wind != null || W.temp != null)) kv.push(['Wetter', [W.wind != null ? `Wind ${Math.round(W.wind)} km/h${W.dir != null ? ' aus ' + richt(W.dir) : ''}` : '', W.boe != null ? 'Böen ' + Math.round(W.boe) + ' km/h' : '', W.temp != null ? Math.round(W.temp) + ' °C' : '', W.regen ? 'Niederschlag ' + W.regen + ' mm' : ''].filter(Boolean).map(esc).join(' · ')]);
      return `<dl class="rpkv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${punkte(f.text)}`;
    },
    ap(f, rp, o) {
      const A = rp.ap, LT = window.LAGE_TYPEN; if (!A || !LT) return leer('Keine Absprachepunkte.') + punkte(f.text);
      const adr = o.adr || ((ll, k) => k || ll[0].toFixed(5) + ', ' + ll[1].toFixed(5));
      let n = 0;
      const rows = LT.SYMBOL_TYPES.map(t => {
        const r = A.find(x => x && x.id === t.id) || {}; const pts = r.pts || (r.p0 && r.p1 ? [r.p0, r.p1] : null);
        let sub; if (pts && pts.length > 1) sub = esc(adr(pts[0], r.von)) + ' → ' + esc(adr(pts[pts.length - 1], r.bis)); else if (r.ll) sub = esc(adr(r.ll, r.adr)); else return '';
        n++; return `<div class="rpr"><span class="rpi">${LT.svgDoc(t, 30)}</span><span class="rpx">${t.nr} ${esc(t.name)}<small>${sub}</small></span></div>`;
      }).join('');
      return (n ? rows : leer('Noch keine Absprachepunkte gesetzt.')) + punkte(f.text);
    },
    asue(f, rp) {
      const A = rp.asue; if (!A) return leer('Keine Atemschutz-Überwachung zu diesem Einsatz.') + punkte(f.text);
      const now = Date.now();
      return `<div class="rpz"><span><b>${A.innen}</b> Trupps im Einsatz</span><span><b>${A.total}</b> total</span>${A.notfall ? '<span class="rot"><b>NOTFALL</b></span>' : ''}</div>
        ${bau(A) || (A.trupps || []).slice(0, 10).map(t => `<div class="rpr${t.not ? ' nf' : t.rz ? ' rz' : ''}"><b>Trupp ${esc(t.nr)}</b><span class="rpx">${esc(t.auftrag || '')}</span><span class="rpv2">${t.not ? 'NOTFALL' : (t.rz ? 'Rückzug · ' : '') + (t.tIn ? dauer(now - t.tIn) : '')}</span></div>`).join('')}${punkte(f.text)}`;
    },
    mittel(f, rp) {
      const M = rp.mittel; if (!M) return leer('Keine Mittel erfasst.') + punkte(f.text);
      const fz = M.fz || [], ex = M.ex || [];
      const gr = {}; ex.forEach(x => { (gr[x.gruppe || 'Partner'] = gr[x.gruppe || 'Partner'] || []).push(x.name); });
      return `<div class="rpz"><span><b>${fz.length}</b> Fahrzeuge</span><span><b>${M.adf == null ? '–' : M.adf}</b> AdF</span><span><b>${ex.length}</b> Partner &amp; Externe</span></div>
        ${fz.length ? `<div class="rps">Fahrzeuge</div><div class="rpc">${fz.map(n => `<span>${esc(n)}</span>`).join('')}</div>` : ''}
        ${Object.entries(gr).map(([g, l]) => `<div class="rps">${esc(g)}</div><div class="rpc ex">${l.map(n => `<span>${esc(n)}</span>`).join('')}</div>`).join('')}${punkte(f.text)}`;
    },
    pend(f, rp) {
      const P = rp.pend || [], now = Date.now();
      return (P.length ? P.slice(0, 12).map(p => { const rot = p.bis && p.bis + 30 * 60000 < now, gelb = !rot && p.bis && p.bis <= now; return `<div class="rpr${rot ? ' rotl' : gelb ? ' gelbl' : ''}"><span class="rpx">${esc(p.txt)}${p.wer ? ` <span class="rpm">(${esc(p.wer)})</span>` : ''}</span>${p.bis ? `<span class="rpv2">${rot ? 'überfällig ' : gelb ? 'fällig ' : 'bis '}${hm(p.bis)}</span>` : ''}</div>`; }).join('') + (P.length > 12 ? leer('… und ' + (P.length - 12) + ' weitere') : '')
        : leer('Keine offenen Pendenzen.')) + punkte(f.text);
    },
    prio(f, rp) {
      const P = rp.prio || [];
      return (P.length ? `<div class="rpl">${P.slice(0, 10).map(e => `<div class="rpr"><time>${hm(e.t)}</time><span class="rpx">${esc(e.text)}</span></div>`).join('')}</div>` : leer('Keine Prio-Meldungen.')) + punkte(f.text);
    },
    naechster(f, rp) {
      const N = rp.next, now = Date.now();
      if (!N) return leer('Noch kein nächster Rapport geplant.') + punkte(f.text);
      const m = Math.ceil((N.t - now) / 60000);
      return `<div class="rpt"><div class="rpt1">${esc(N.art)}</div><div class="rpt2 gross">${hm(N.t)}</div><div class="rpt3">${N.ort ? esc(N.ort) : ''}${m > 0 ? `<small>in ${m < 60 ? m + ' Min' : Math.floor(m / 60) + ' h ' + pad(m % 60)}</small>` : ''}</div></div>${punkte(f.text)}`;
    },
    fuehrung(f, rp, o) {
      const U = rp.fu, E = rp.e || {};
      if (!U || !U.aktiv) return `<dl class="rpkv"><dt>Einsatzleiter</dt><dd>${esc(E.el || '–')}</dd></dl>${o.klein ? '' : leer('Kein Führungswechsel erfasst (App «Führungsstruktur»).')}` + punkte(f.text);
      const kv = [];
      if (U.gel) kv.push(['Gesamteinsatzleiter', esc(U.gel) + (U.gelOrg ? ` <span class="rpm">(${esc(U.gelOrg)})</span>` : '')]);
      if (U.bl) kv.push(['BL Feuerwehr', esc(U.bl) + (U.blStv ? ` <span class="rpm">· Stv ${esc(U.blStv)}</span>` : '')]);
      if (U.blPol) kv.push(['BL Polizei', esc(U.blPol)]);
      if (U.blSan) kv.push(['BL Sanität', esc(U.blSan)]);
      const ab = (U.ab || []).filter(a => a && (a.name || a.ao));
      return `<dl class="rpkv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${ab.length ? `<div class="rps">Abschnitte</div>${ab.slice(0, 10).map(a => `<div class="rpr rpab"><b>${esc(a.name || 'Abschnitt')}</b><span class="rpx">${esc(a.ao || '–')}${a.stv && a.stv.length ? `<small>Stv ${a.stv.map(esc).join(', ')}</small>` : ''}</span></div>`).join('')}` : ''}` + punkte(f.text);
    },
    bilder(f, rp, o) { return bildHtml(f, o, 'Noch keine Bilder ausgewählt.') + punkte(f.text); },
    plan(f, rp, o) { return bildHtml(f, o, 'Noch kein Einsatzplan ausgewählt.') + punkte(f.text); },
    text(f) { return punkte(f.text) || leer('(noch kein Text)'); }
  };
  /* o.bild = fertiges Bild (data-URL) dieser Folie; o.bildLaedt = noch unterwegs */
  function bildHtml(f, o, nichts) {
    const m = o.img || f.img;
    if (!m) return leer(nichts);
    if (!o.bild) return `<div class="rpimg${o.klein ? ' klein' : ''} leer">${leer(o.bildFehlt || 'Bild wird geladen …')}</div>`;
    return `<div class="rpimg${o.klein ? ' klein' : ''}"><img alt="" src="${esc(o.bild)}">${m.art === 'plan' && m.name ? `<span class="rpadr">${esc(m.name)}${m.page > 1 ? ' · Seite ' + m.page : ''}</span>` : ''}</div>`;
  }

  /* Eine Folie als HTML. rp = Objekt vom Sender (folien = nur sichtbare), idx = Nummer der Folie (ab 0).
     o.adr(ll, bekannt) liefert Adressen für Absprachepunkte; o.live = läuft auf dem ELW-Bildschirm (roter Punkt) */
  function folie(rp, idx, o) {
    o = o || {}; const L = rp && rp.folien || [], n = L.length;
    if (!n) return `<div class="rpv"><div class="rpk"><span>${esc(rp && rp.art || 'Rapport')}</span></div><div class="rpb">${leer('Keine Folien vorbereitet.')}</div></div>`;
    const i = Math.max(0, Math.min(n - 1, +idx || 0)), f = L[i];
    let body = ''; try { body = (INHALT[f.typ] || INHALT.text)(f, rp, Object.assign({}, o, { idx: i })); } catch (e) { body = leer('Folie kann nicht angezeigt werden.'); }
    // Angewählte Bausteine unter dem Inhalt, je mit kleinem Titel
    for (const b of f.bau || []) { if (!INHALT[b] || b === f.typ) continue; let h = ''; try { h = INHALT[b]({ text: '', img: f.img }, rp, Object.assign({}, o, { idx: i, klein: true })); } catch (e) { h = ''; }
      body += `<div class="rps">${esc(TYP[b].name)}</div>${h}`; }
    return `<div class="rpv${f.typ === 'titel' || f.typ === 'naechster' ? ' mitte' : ''}">
      <div class="rpk"><span>${f.typ === 'titel' ? '' : `<img class="rplk" src="${logo(o)}" alt="">`}${o.live ? '<i class="rpd"></i>' : ''}${esc(rp.art || 'Rapport')}${rp.t ? ' · ' + hm(rp.t) : ''}</span><span>${i + 1} / ${n}</span></div>
      ${f.typ === 'titel' ? '' : `<h3>${esc(titel(f, rp))}</h3>`}
      <div class="rpb">${body}</div>
      <div class="rpp">${L.map((_, k) => `<i class="${k < i ? 'rpdone' : k === i ? 'rpcur' : ''}"></i>`).join('')}</div></div>`;
  }

  const CSS = `
.rpv{height:100%;display:flex;flex-direction:column;background:#121922;color:#e8edf2;border:.14em solid #c8102e;border-radius:.6em;padding:.7em .9em .6em;overflow:hidden;font-family:Barlow,system-ui,sans-serif;line-height:1.3}
.rpv .rpk{flex:none;display:flex;justify-content:space-between;gap:1em;font-weight:700;font-size:.8em;letter-spacing:.06em;text-transform:uppercase;color:#9aa7b4}
.rpv .rpd{display:inline-block;width:.75em;height:.75em;border-radius:50%;background:#ff3b3b;margin-right:.45em;vertical-align:-.05em;box-shadow:0 0 0 .18em rgba(255,59,59,.3)}
.rpv h3{flex:none;margin:.25em 0 .45em;font:700 2.1em/1.05 "Barlow Condensed",sans-serif;color:#fff}
.rpv .rpb{flex:1;min-height:0;overflow:hidden;-webkit-mask-image:linear-gradient(#000 88%,transparent);mask-image:linear-gradient(#000 88%,transparent)}
.rpv.mitte .rpb{display:flex;flex-direction:column;justify-content:center}
.rpv .rpp{flex:none;display:flex;gap:.25em;margin-top:.5em}.rpv .rpp i{flex:1;height:.28em;border-radius:.2em;background:#26313d}.rpv .rpp i.rpdone{background:#6b7885}.rpv .rpp i.rpcur{background:#c8102e}
.rpv .rpm{color:#8794a1;margin:.3em 0}
.rpv .rpu{margin:.2em 0 0;padding:0 0 0 1.1em;font-size:1.15em}.rpv .rpu li{margin:.18em 0}.rpv .rpu li.sp{list-style:none;height:.4em}.rpv .rpu b{color:#fff}
.rpv .rpt{text-align:center;margin-bottom:.6em}.rpv .rplg{display:block;height:5.2em;margin:0 auto .5em;filter:drop-shadow(0 .15em .4em rgba(0,0,0,.5))}
.rpv .rpk span{display:inline-flex;align-items:center}.rpv .rplk{height:1.9em;margin-right:.5em;filter:drop-shadow(0 .1em .25em rgba(0,0,0,.5))}
.rpv .rpt1{font:700 2.6em/1 "Barlow Condensed",sans-serif;color:#fff}
.rpv .rpt2{font:700 1.7em/1.1 "Barlow Condensed",sans-serif;color:#f2b705;margin-top:.15em}.rpv .rpt2.gross{font-size:4.2em;color:#fff}
.rpv .rpt3{font-size:1.15em;font-weight:600;margin-top:.4em}.rpv .rpt3 small{display:block;font-size:.85em;color:#9aa7b4;font-weight:500}
.rpv .rps{font-size:.8em;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9aa7b4;margin:.6em 0 .25em}
.rpv .rpo{margin:0;padding-left:1.4em;font-size:1.1em;columns:2;column-gap:1.4em}.rpv .rpo li{margin:.12em 0;break-inside:avoid}.rpv .rpo li.on{color:#f2b705;font-weight:700}
.rpv .rpkv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.35em 1em;margin:0 0 .5em;font-size:1.15em}.rpv .rpkv dt{color:#9aa7b4;font-weight:600}.rpv .rpkv dd{margin:0;font-weight:600}
.rpv .rpr{display:flex;align-items:center;gap:.6em;padding:.38em 0;border-top:.06em solid #26313d;font-size:1.08em}.rpv .rpr:first-child{border-top:0}
.rpv .rpr b{flex:none}.rpv .rpr time{flex:none;font-weight:700;color:#9aa7b4;font-variant-numeric:tabular-nums}
.rpv .rpx{flex:1;min-width:0}.rpv .rpx small{display:block;color:#9aa7b4;font-size:.85em}
.rpv .rpv2{flex:none;font-weight:700;font-variant-numeric:tabular-nums}
.rpv .rpr.nf{background:#16181a;color:#ffe600;border-radius:.3em;padding-inline:.4em}.rpv .rpr.rz{background:#f2b705;color:#111;border-radius:.3em;padding-inline:.4em}
.rpv .rpr.rotl{box-shadow:inset 0 0 0 .12em #ff3b3b;padding-left:.4em}.rpv .rpr.rotl .rpv2{color:#ff6b6b}.rpv .rpr.gelbl{box-shadow:inset 0 0 0 .12em #f2b705;padding-left:.4em}.rpv .rpr.gelbl .rpv2{color:#f2b705}
.rpv .rpi{flex:none;width:1.9em;height:1.9em;background:#fff;border-radius:.25em;display:grid;place-items:center}.rpv .rpi svg{width:1.6em;height:1.6em;display:block}
.rpv .rpz{display:flex;flex-wrap:wrap;gap:.3em 1.2em;font-size:1.1em;color:#c5ced8;margin-bottom:.3em}.rpv .rpz b{font:700 1.7em/1 "Barlow Condensed",sans-serif;color:#fff;margin-right:.2em}.rpv .rpz .rot b{color:#ff5a5a}
.rpv .rpmap{position:relative;height:14em;border-radius:.4em;overflow:hidden;background:#1b222b;margin:.3em 0;border:.08em solid #26313d}.rpv .rpmap.klein{height:9em}
.rpv .rpb>.rpmap:first-child:not(.klein){height:calc(100% - .6em);min-height:12em}
.rpv .rpmap img{position:absolute;width:9em;height:9em;max-width:none}
.rpv .rppin{position:absolute;left:50%;top:50%;width:1.5em;height:1.5em;margin:-1.5em 0 0 -.75em;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#c8102e;border:.2em solid #fff;box-shadow:0 .1em .4em rgba(0,0,0,.6)}
.rpv .rpatt{position:absolute;right:.3em;bottom:.2em;font-size:.55em;color:#fff;background:rgba(0,0,0,.45);padding:0 .3em;border-radius:.2em}
.rpv .rpadr{position:absolute;left:.4em;top:.4em;font-size:.8em;font-weight:700;color:#fff;background:rgba(11,15,20,.78);padding:.15em .5em;border-radius:.3em}
.rpv .rpimg{position:relative;height:16em;border-radius:.4em;overflow:hidden;background:#0b0f14;margin:.3em 0;border:.08em solid #26313d;display:grid;place-items:center}.rpv .rpimg.klein{height:11em}
.rpv .rpb>.rpimg:first-child:not(.klein){height:calc(100% - .6em);min-height:12em}.rpv .rpimg img{max-width:100%;max-height:100%;object-fit:contain;display:block}.rpv .rpimg.leer{border-style:dashed}
.rpv .rpab b{width:9em;overflow:hidden;text-overflow:ellipsis}
.fwbau{display:flex;flex-direction:column;gap:.15em;margin:.2em 0 .3em}
.fwbau .ro{height:1.4em;margin:0 .1em;background:#3a4654;clip-path:polygon(50% 0,100% 100%,0 100%)}
.fwbau .da{position:relative;min-height:2.6em;margin:0 -.3em;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:1.3em 8% .25em;gap:.15em}
.fwbau .da::before{content:"";position:absolute;inset:0;background:#3a4654;clip-path:polygon(50% 0,100% 100%,0 100%)}.fwbau .da>*{position:relative}
.fwbau .da .fn{font-size:.75em;font-weight:700;color:#c5ced8}.fwbau .da .tm{display:flex;flex-wrap:wrap;justify-content:center;gap:.25em}
.fwbau .fl{display:grid;grid-template-columns:3.6em minmax(0,1fr);border:.08em solid #3a4654;border-radius:.3em;min-height:1.9em;background:#0b0f14}
.fwbau .fl.ug{background:#161d26}.fwbau .fl .fn{display:grid;place-items:center;font-size:.78em;font-weight:700;color:#9aa7b4;border-right:.08em solid #3a4654;text-align:center;line-height:1.05}
.fwbau .fl .tm{display:flex;flex-wrap:wrap;gap:.25em;padding:.2em;min-width:0}
.fwbau .gr{height:.25em;background:#6b4f2a;border-radius:.1em;margin:.05em -.2em}
.fwbau.aus{border:2px dashed #6b7885;border-radius:.4em;padding:.2em .4em;margin-top:.35em}.fwbau.aus .zo{margin-top:0}.fwbau .zo{font-size:.78em;font-weight:700;color:#9aa7b4;margin-top:.35em;text-transform:uppercase;letter-spacing:.05em}.fwbau .zo+.tm{display:flex;flex-wrap:wrap;gap:.25em;margin-top:.15em}
.fwt{display:inline-flex;flex-direction:column;align-items:flex-start;max-width:100%;min-width:0;border-radius:.3em;padding:.12em .4em;background:#2c5f8f;color:#fff;font-weight:700;line-height:1.15}
.fwt .l1{display:inline-flex;align-items:baseline;gap:.35em;white-space:nowrap}.fwt .l1 b{font-size:1.05em}.fwt small{font-size:.8em;font-weight:600;opacity:.92}.fwt small.k{border-left:.08em solid rgba(255,255,255,.55);padding-left:.35em}
.fwt .au{font-size:.72em;font-weight:500;opacity:.95;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fwt.vb{background:#1557c0}.fwt.rett{background:#7a2bb8}.fwt.bereit{background:#26313d}.fwt.bereit.vb{background:#1557c0}.fwt.bereit.rett{background:#7a2bb8}.fwt .vbi{font-style:normal;font-weight:800;font-size:.7em;padding:.1em .25em;border-radius:.2em;background:#fff;color:#1557c0;align-self:center}.fwt.low{background:#b45309}.fwt.rz{background:#f2b705;color:#111;animation:fwtB 1s steps(2) infinite}.fwt.rz small.k{border-color:rgba(0,0,0,.4)}
.fwt.nf{background:#16181a;color:#ffe600;outline:.18em solid #ffe600}.fwt.may{background:#16181a;color:#ffe600;outline:.18em solid #ffe600}
.fwt .lab{font-size:.8em;font-weight:800;letter-spacing:.04em}
@keyframes fwtB{50%{opacity:.55}}
.rpv .rpc{display:flex;flex-wrap:wrap;gap:.3em}.rpv .rpc span{background:#26313d;border-radius:.35em;padding:.15em .5em;font-weight:700}.rpv .rpc.ex span{background:#1d2a38;color:#c5ced8}`;
  /* Atemschutz als Haus wie im Einsatzleiter (Bastian 2026-12-25): pro Trupp Nummer, tiefster Druck, Funkkanal, Auftrag – keine Minuten, keine Namen.
     A = Daten aus FWElw (floors, trupps mit stock/kanal/p, bereitL). Ohne floors (alter Sender) → null, dann die alte Liste. */
  function bau(A) {
    if (!A || !Array.isArray(A.floors)) return null;
    const e = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const nr = (a, b) => String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true });
    const chip = (t, ber) => { const lab = t.may ? 'MAYDAY' : t.not ? 'NOTFALL' : t.rz ? 'RÜCKZUG' : '';
      const c = (t.may ? ' may' : t.not ? ' nf' : t.rz ? ' rz' : ber ? ' bereit' : t.p != null && t.p < 100 ? ' low' : '') + (t.vb ? ' vb' : '') + (t.rett ? ' rett' : '');
      return `<span class="fwt${c}"><span class="l1">${t.vb ? '<i class="vbi">VB</i>' : ''}<b>${t.rett ? '🪓 ' : ''}${e(t.nr)}</b>${t.p != null ? `<small>${e(t.p)} bar</small>` : ''}${t.kanal ? `<small class="k">${e(t.kanal)}</small>` : ''}${lab ? `<span class="lab">${lab}</span>` : ''}</span>${t.auftrag ? `<span class="au">${e(t.auftrag)}</span>` : ''}</span>`; };
    const fl = A.floors.map(String), T = (A.trupps || []).slice().sort(nr), egI = fl.findIndex(f => /^(eg|erdgeschoss|parterre)$/i.test(f.replace(/\s+/g, '')));
    const hasDach = /^dach/i.test(fl[fl.length - 1] || '');
    let h = '<div class="fwbau">' + (hasDach ? '' : '<div class="ro"></div>');
    for (let i = fl.length - 1; i >= 0; i--) {
      const ts = T.filter(t => t.stock === fl[i]).map(t => chip(t)).join('');
      if (i === fl.length - 1 && hasDach) { h += `<div class="da"><div class="fn">${e(fl[i])}</div><div class="tm">${ts}</div></div>`; continue; }
      h += `<div class="fl${egI >= 0 && i < egI ? ' ug' : ''}"><div class="fn">${e(fl[i])}</div><div class="tm">${ts}</div></div>`;
      if (i === egI) h += '<div class="gr"></div>';
    }
    h += '</div>';
    // Aussenbereich (Bastian 2026-12-30): eigene Zone zwischen Haus und «Bereit», sobald ein Trupp dort ist
    // Aussenbereich und anderer Ort in einer Zone (Bastian 2027-01-01)
    const aus = T.filter(t => t.stock && !fl.includes(t.stock)), none = T.filter(t => !t.stock), ber = (A.bereitL || []).slice().sort(nr);
    if (aus.length) h += `<div class="fwbau aus"><div class="zo">Aussenbereich / anderer Ort</div><div class="tm">${aus.map(t => chip(t)).join('')}</div></div>`;
    if (none.length) h += `<div class="fwbau"><div class="zo">Ohne Stockwerk</div><div class="tm">${none.map(t => chip(t)).join('')}</div></div>`;
    if (ber.length) h += `<div class="fwbau"><div class="zo">Bereit</div><div class="tm">${ber.map(t => chip(t, true)).join('')}</div></div>`;
    return h;
  }
  try { const c = JSON.parse(localStorage.getItem(VKEY) || 'null'); if (c) setVorlagen(c, false); } catch (e) {}
  function css() { if (document.getElementById('fwrp-css')) return; const s = document.createElement('style'); s.id = 'fwrp-css'; s.textContent = CSS; document.head.appendChild(s); }

  window.FWRapport = { bau, TYPEN, TYP, BAU, BAU_MAX, BILD, bildArt, cleanImg, VORLAGEN, STD, setVorlagen, watch, vorlageFuer, clean, sichtbar, titel, folie, css, uid,
    neu: (art) => VORLAGEN[vorlageFuer(art)].folien().map(f => ({ id: uid(), ...f })) };
})();
