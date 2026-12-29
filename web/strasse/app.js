/* Strassenrettung – Feuerwehr RTL.
   Teil «Vorgehen Fahrzeug»: Flussdiagramm nach dem SFV-Behelf «Herangehensweise und Löschen von Fahrzeugen»
   (Inhalte in vorgehen-daten.js, fest in der App → geht auch ohne Internet).
   Fahrzeug › Lage › Antrieb → Gefahren + Schritte zum Abhaken (mit Uhrzeit), Skizze bei Brand.
   Originalseiten des Hefts nur für angemeldete Konten (Firestore «sr_heft»), Euro Rescue als eingebettete Webseite. */
const VERSION = '2.1.1';
const H = window.SR_HEFT;
const CFG = window.SR_CONFIG || {};
const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
const EURO = 'https://rescue.euroncap.com/';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Text aus den Daten: **fett**, Zeilenumbruch, ⚠ als rotes Warnzeichen */
const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>').replace(/⚠/g, '<span class="tri" aria-label="Achtung">⚠</span>');
const plain = s => String(s).replace(/\*\*/g, '').replace(/\n/g, ' ');
const key = s => plain(s).toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
function msg(t) { const m = $('#msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => m.textContent = '', 4000); }
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const tickClock = () => $('#clock').textContent = hm(Date.now()); tickClock(); setInterval(tickClock, 10000);

/* Teile der App. Weitere Teile hier eintragen → Reiterleiste erscheint automatisch ab 2 Teilen. */
const TEILE = [{ id: 'vorgehen', name: 'Vorgehen Fahrzeug', render: () => renderVorgehen() }];
function renderTabs() {
  const nav = $('#tabs'); nav.hidden = TEILE.length < 2;
  nav.innerHTML = TEILE.map((t, i) => `<button type="button" data-t="${t.id}" class="${i ? '' : 'on'}">${esc(t.name)}</button>`).join('');
}
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  TEILE.forEach(t => { const s = $('#t-' + t.id); if (s) s.hidden = t.id !== b.dataset.t; });
});

/* ---------- Zustand (pro Gerät) ----------
   weg: gewählter Weg; haken: { schlüssel: { t, text, weg } } – bleibt beim Wechsel des Antriebs erhalten;
   log: Wegwechsel mit Uhrzeit (fürs Protokoll). */
const SKEY = 'sr-vorgehen';
let st = load(SKEY, null) || { weg: {}, haken: {}, log: [] };
/* REGEL «Checklisten sind immer gespiegelt» (Bastian 2026-12-26): angemeldet und mit offenem Einsatz im Einsatzleiter
   liegen Weg, Häkchen und Wegwechsel in el_einsaetze/{id}.sr = { weg, haken, log } – gleich auf allen Geräten,
   jede Änderung auch als Eintrag im Einsatzjournal. Sonst wie bisher nur auf diesem Gerät (sr-vorgehen). */
const LIVE = { id: null, E: null };
const live = () => !!(LIVE.id && LIVE.E && !LIVE.E.closed && fs);
const leer = () => ({ weg: {}, haken: {}, log: [] });
const persist = () => { if (!live()) save(SKEY, st); };
const srRef = () => F.doc(fs, 'el_einsaetze', LIVE.id);
const srJ = text => FWEinsatz.journal(F, fs, LIVE.id, 'Strassenrettung: ' + text, 'Strassenrettung', user);
function liveSet(E) {
  LIVE.E = E;
  if (live()) { const r = (E && E.sr) || {}; st = { weg: r.weg || {}, haken: r.haken || {}, log: Array.isArray(r.log) ? r.log : [] }; }
  else st = load(SKEY, null) || leer();
  liveHinweis();
}
const liveText = () => !fbOk ? '' : live() ? `<span class="srlive on">● Gleich auf allen Geräten</span>` : `<span class="srlive">${user ? 'Kein offener Einsatz im Einsatzleiter: nur auf diesem Gerät' : 'Nicht angemeldet: nur auf diesem Gerät'}</span>`;
let fbOk = false;
function liveHinweis() { fbOk = true; renderVorgehen(); }
const fw = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz')); return e && e.bez ? e : null; } catch (e) { return null; } };
const byId = (list, id) => list.find(x => x.id === id);
const wegName = w => [w.f && byId(H.fahrzeug, w.f).name, w.l && byId(H.lage, w.l).name, w.a && byId(H.antrieb, w.a).name].filter(Boolean).join(' › ');
function setWeg(w) {
  st.weg = w; let neu = null;
  if (w.f && w.l && w.a) { const n = wegName(w); const last = st.log[st.log.length - 1]; if (!last || last.weg !== n) { neu = { t: Date.now(), weg: n }; st.log.push(neu); } }
  if (live()) {
    F.updateDoc(srRef(), new F.FieldPath('sr', 'weg'), w, ...(neu ? [new F.FieldPath('sr', 'log'), F.arrayUnion(neu)] : []), 'upd', Date.now()).catch(() => msg('Nicht gespeichert – Verbindung prüfen'));
    if (neu) srJ('Weg ' + neu.weg);
  }
  persist(); renderVorgehen(); scrollTo({ top: 0 });
}

/* ---------- Symbole ---------- */
const ICON = {
  auto: '<svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path d="M10 22l4-9c.6-1.3 1.9-2 3.3-2h13.4c1.4 0 2.7.7 3.3 2l4 9h1c1.7 0 3 1.3 3 3v8c0 1.1-.9 2-2 2h-2a5 5 0 0 1-10 0H19a5 5 0 0 1-10 0H7c-1.1 0-2-.9-2-2v-8c0-1.7 1.3-3 3-3zm4.4 0h19.2l-3-6.8c-.2-.5-.7-.8-1.2-.8H18.6c-.5 0-1 .3-1.2.8zM14 37.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm20 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/></svg>',
  lkw: '<svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path d="M3 12c0-1.1.9-2 2-2h22c1.1 0 2 .9 2 2v4h7.5c.9 0 1.7.4 2.2 1.1l5.6 7.2c.5.6.7 1.3.7 2V34c0 1.1-.9 2-2 2h-2a5 5 0 0 1-10 0H17a5 5 0 0 1-10 0H5c-1.1 0-2-.9-2-2zm26 8v6h11.3l-4.6-6zM12 38.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm24 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/></svg>',
  unfall: '<svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path d="M24 4l3 9 8-5-3 9 9 1-8 5 6 7-9-2 1 9-7-6-6 7v-9l-9 3 5-8-8-4 9-2-4-8 9 4z"/></svg>',
  brand: '<svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path d="M25 3c1 6 9 10 9 21a10 10 0 0 1-20 0c0-4 2-7 4-9 0 3 1 5 3 6-1-7 2-13 4-18zm-1 41a14 14 0 0 1-14-14c0-2 .4-4 1-5.7C11 34 17 40 24 40s13-6 13-15.7c.6 1.7 1 3.7 1 5.7a14 14 0 0 1-14 14z"/></svg>'
};
const AICON = { konv: 'B/D', elektro: '⚡', gas: 'G', h2: 'H₂', unbekannt: '?' };
const antriebFarbe = id => (byId(H.antrieb, id) || {}).farbe || '#5b6166';

/* ---------- Ansicht ---------- */
function wegLeiste(w) {
  if (!w.f) return "";
  const parts = [`<button type="button" data-zur="0">Start</button>`];
  if (w.f) parts.push(`<span class="sep">›</span><button type="button" data-zur="1">${esc(byId(H.fahrzeug, w.f).name)}</button>`);
  if (w.l) parts.push(`<span class="sep">›</span><button type="button" data-zur="2">${esc(byId(H.lage, w.l).name)}</button>`);
  if (w.a) parts.push(`<span class="sep">›</span><button type="button" class="cur" data-zur="3">${esc(byId(H.antrieb, w.a).name)}</button>`);
  return `<nav class="weg" aria-label="Dein Weg">${parts.join('')}</nav>`;
}
function einsatzInfo() {
  const F = fw(); const n = Object.keys(st.haken).length;
  return `<p class="info">${F ? esc(F.bez) + (F.adr ? ' · ' + esc(F.adr) : '') : 'Kein aktiver Einsatz auf der Startseite'}${n ? ` · ${n} Schritt${n > 1 ? 'e' : ''} abgehakt` : ''}${liveText()}</p>`;
}
function frage(titel, opts, hinweis = '') {
  return `<div class="card frage"><h2>${esc(titel)}</h2><div class="wahl">${opts.map(o =>
    `<button type="button" data-w="${o.v}" style="--c:${o.c || 'var(--line)'}"><span class="ic${o.c ? '' : ' neutral'}">${o.ic}</span><span>${esc(o.name)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></button>`).join('')}</div>${hinweis}</div>`;
}
function regelnKarte(open) {
  const A = H.allgemein;
  return `<details class="card regeln"${open ? ' open' : ''}><summary>Allgemeine Regeln · «Auto-Regel»</summary>
    <div class="ar">${A.autoRegel.map(([b, r]) => `<b>${esc(b)}</b><span>${esc(r)}</span>`).join('')}</div>
    <ul style="margin:0 0 10px;padding-left:22px">${A.punkte.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
    <div class="notiz"><span class="tri">⚠</span> ${esc(A.achtung)}</div>
    <p class="small mute" style="margin:8px 0 0">Heft Seite ${A.s}</p></details>`;
}
function unten() {
  return `<div class="btns" style="margin-top:4px"><button type="button" id="bEuro">Rettungsdatenblatt (Euro Rescue)</button><button type="button" id="bCopy">Protokoll kopieren</button><button type="button" id="bReset">Neu beginnen</button></div>
    <p class="quelle">Quelle: ${esc(H.titel)} – ${esc(H.quelle)}.</p>`;
}

function renderVorgehen() {
  const w = st.weg || {}, el = $('#t-vorgehen');
  document.documentElement.style.setProperty('--dc', w.a ? antriebFarbe(w.a) : '#5b6166');
  let h = einsatzInfo() + wegLeiste(w);
  if (!w.f) {
    h += frage('Welches Fahrzeug?', H.fahrzeug.map(f => ({ v: 'f:' + f.id, name: f.name, ic: ICON[f.id] })));
    h += regelnKarte(false);
  } else if (!w.l) {
    h += frage('Was liegt vor?', H.lage.map(l => ({ v: 'l:' + l.id, name: l.name, ic: ICON[l.id] })));
    h += skizzeKarte(H.skizze.s[w.f].lage, false);
  } else if (!w.a) {
    h += frage('Welcher Antrieb?', H.antrieb.map(a => ({ v: 'a:' + a.id, name: a.name, sub: a.sub, c: a.farbe, ic: AICON[a.id] })),
      '<p class="small mute" style="margin:12px 0 0">Nicht sicher? «unbekannt» wählen – die App hilft zuerst, den Antrieb herauszufinden. Den Antrieb kannst du später jederzeit ändern, Abgehaktes bleibt.</p>');
    h += skizzeKarte(H.skizze.s[w.f][w.l], w.l === 'brand');
  } else {
    h += ergebnis(w);
  }
  el.innerHTML = h + unten();
}

function skizze() {
  /* Schema nach der Skizze im Heft: Kreise 50 m und 100 m, Angriff von vorne im ≈45°-Winkel, 2 Leitungen. */
  const cx = 250, cy = 150, R = 130, r = 65, rad = d => d * Math.PI / 180;
  const pt = (d, rr) => [cx + rr * Math.cos(rad(d)), cy - rr * Math.sin(rad(d))];
  const sector = (a1, a2, rr) => { const [x1, y1] = pt(a1, rr), [x2, y2] = pt(a2, rr); return `M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${rr},${rr} 0 0 0 ${x2.toFixed(1)},${y2.toFixed(1)} Z`; };
  const [l1x, l1y] = pt(135, R), [l2x, l2y] = pt(225, R), [h1x, h1y] = pt(135, 58), [h2x, h2y] = pt(225, 58);
  return `<svg viewBox="0 0 400 300" role="img" aria-label="Skizze: Abstände 50 m und 100 m, Löschangriff mit zwei Leitungen je im 45° Winkel von vorne">
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="#fff6b0" stroke="#e0a400" stroke-width="1.5"/>
    <path d="${sector(135, 225, R)}" fill="#a8dd8a" stroke="#2f9e44" stroke-width="1.5"/>
    <path d="${sector(-38, 38, R)}" fill="#f7b0c8" stroke="#d6336c" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e0a400" stroke-width="1.5"/>
    <line x1="${cx}" y1="${cy}" x2="${l1x}" y2="${l1y}" stroke="#2f9e44" stroke-width="1.5"/>
    <line x1="${cx}" y1="${cy}" x2="${l2x}" y2="${l2y}" stroke="#2f9e44" stroke-width="1.5"/>
    <rect x="22" y="136" width="70" height="28" rx="4" fill="#c8102e"/><rect x="24" y="139" width="16" height="22" rx="2" fill="#8c0b20"/><text x="60" y="155" font-size="10" fill="#fff" text-anchor="middle" font-family="Barlow,sans-serif" font-weight="700">TLF</text>
    <path d="M92,146 C120,120 ${h1x - 20},${h1y - 10} ${h1x},${h1y}" fill="none" stroke="#c8102e" stroke-width="3"/>
    <path d="M92,154 C120,180 ${h2x - 20},${h2y + 10} ${h2x},${h2y}" fill="none" stroke="#c8102e" stroke-width="3"/>
    <circle cx="${h1x}" cy="${h1y}" r="5" fill="#c8102e"/><circle cx="${h2x}" cy="${h2y}" r="5" fill="#c8102e"/>
    <rect x="${cx - 20}" y="${cy - 11}" width="40" height="22" rx="7" fill="#555" stroke="#222"/>
    <path d="M${cx - 4},${cy - 3} c4,-14 10,-6 8,-22 c8,10 10,18 6,26 z" fill="#ff8a00"/>
    <text x="${pt(135, R + 10)[0]}" y="${pt(135, R + 10)[1]}" font-size="13" font-weight="700" fill="#2f6b1f" text-anchor="middle" font-family="Barlow,sans-serif">≈45°</text>
    <text x="${pt(225, R + 12)[0]}" y="${pt(225, R + 12)[1] + 6}" font-size="13" font-weight="700" fill="#2f6b1f" text-anchor="middle" font-family="Barlow,sans-serif">≈45°</text>
    <text x="${cx + 8}" y="${cy + r + 14}" font-size="13" font-weight="700" fill="#333" font-family="Barlow,sans-serif">50 m</text>
    <text x="${cx + 8}" y="${cy + R - 6}" font-size="13" font-weight="700" fill="#333" font-family="Barlow,sans-serif">100 m</text>
  </svg>`;
}

/* Skizze wie im Heft neben den Auswahlseiten (Lage, Antrieb). Auf Brand-Ergebnissen nur ein Knopf dahin (für jeden Antrieb gleich). */
function skizzeInhalt(seite) {
  return `${skizze()}<div class="auftrag">${H.skizze.auftrag.map(([t, d]) => `<div>${esc(t)}<br>${esc(d)}</div>`).join('')}</div><p class="small mute" style="margin:8px 0 0">Heft Seite ${seite}.</p>`;
}
function skizzeKarte(seite, open) {
  return `<details class="card skizze"${open ? ' open' : ''}><summary><h3 style="margin:0">Skizze Brand</h3></summary>${skizzeInhalt(seite)}</details>`;
}

function ergebnis(w) {
  const id = `${w.f}/${w.l}/${w.a}`, E = H.wege[id];
  if (!E) return '<div class="card">Für diesen Weg fehlen die Daten.</div>';
  const a = byId(H.antrieb, w.a);
  let h = `<div class="card kopf"><div class="tit"><b>${esc(wegName(w))}</b><span>Heft Seiten ${E.s[0]} und ${E.s[1]}</span></div>
    <div class="btns"><button type="button" data-zur="3">Antrieb ändern</button><button type="button" id="bHeft" data-s="${E.s.join(',')}">Originalseiten</button>${w.l === 'brand' ? '<button type="button" id="bSkizze">Skizze Brand</button>' : ''}</div></div>`;
  if (w.a === 'unbekannt') h += `<div class="card" style="border:3px solid ${a.farbe}"><h3>Antrieb herausfinden</h3><p style="margin:0 0 10px">Die Schritte unten helfen, den Antrieb zu klären. Sobald er klar ist: <b>«Antrieb ändern»</b> antippen – Abgehaktes bleibt.</p><div class="btns"><button type="button" class="pri" id="bEuro2">Rettungsdatenblatt (Euro Rescue)</button><button type="button" data-zur="3">Antrieb ändern</button></div></div>`;
  h += `<div class="card gefahr"><h3><span aria-hidden="true">⚠</span> Gefahren</h3><ul>${E.gefahren.map(([t, d]) => `<li><span><b class="gt">${fmt(t)}</b>${d ? fmt(d) : ''}</span></li>`).join('')}</ul>${(E.notizen || []).map(n => `<div class="notiz">${fmt(n)}</div>`).join('')}</div>`;
  h += `<div class="card schritte"><h3>Schritte</h3><p class="small mute" style="margin:-4px 0 10px">Antippen = erledigt mit Uhrzeit. Nochmals antippen = zurücksetzen.</p><ul class="steps">${E.schritte.map(s => {
    if (typeof s === 'object') return `<li class="h">${esc(s.h)}</li>`;
    const k = key(s), d = st.haken[k];
    return `<li><button type="button" data-k="${esc(k)}" class="${d ? 'done' : ''}"><span class="ck">${d ? '✓' : ''}</span><span class="tx">${fmt(s)}</span><span class="tm">${d ? hm(d.t) : ''}</span></button></li>`;
  }).join('')}</ul></div>`;
  return h;
}

/* ---------- Bedienung ---------- */
$('#t-vorgehen').addEventListener('click', e => {
  const t = e.target;
  const wv = t.closest('[data-w]');
  if (wv) { const [k, v] = wv.dataset.w.split(':'); const w = { ...st.weg }; w[k] = v; return setWeg(w); }
  const z = t.closest('[data-zur]');
  if (z) { const n = +z.dataset.zur, w = st.weg; return setWeg(n <= 1 ? {} : n === 2 ? { f: w.f } : { f: w.f, l: w.l }); }   // Antippen = diese Frage nochmals
  const s = t.closest('[data-k]');
  if (s) {
    const k = s.dataset.k;
    if (st.haken[k]) {
      if (!confirm('Schritt zurücksetzen?')) return;
      const was = st.haken[k]; delete st.haken[k];
      if (live()) { F.updateDoc(srRef(), new F.FieldPath('sr', 'haken', k), F.deleteField(), 'upd', Date.now()).catch(() => {}); srJ('«' + was.text + '» zurückgesetzt'); }
    } else {
      const E = H.wege[`${st.weg.f}/${st.weg.l}/${st.weg.a}`]; const txt = E.schritte.find(x => typeof x === 'string' && key(x) === k);
      const v = { t: Date.now(), text: plain(txt || k), weg: wegName(st.weg), by: FWEinsatz.wer(user) };
      st.haken[k] = v;
      if (live()) { F.updateDoc(srRef(), new F.FieldPath('sr', 'haken', k), v, 'upd', Date.now()).catch(() => msg('Nicht gespeichert – Verbindung prüfen')); srJ('☑ ' + v.text); }
    }
    persist(); renderVorgehen(); return;
  }
  if (t.closest('#bEuro') || t.closest('#bEuro2')) return openEuro();
  if (t.closest('#bSkizze')) { const n = H.skizze.s[st.weg.f].brand; $('#skizzeBody').innerHTML = `<div class="card skizze" style="max-width:640px;margin:0 auto">${skizzeInhalt(n)}</div>`; return openVoll('vSkizze'); }
  if (t.closest('#bHeft')) return openHeft(t.closest('#bHeft').dataset.s.split(',').map(Number));
  if (t.closest('#bReset')) {
    if (!confirm(live() ? 'Neu beginnen? Weg und alle Häkchen werden auf allen Geräten gelöscht.' : 'Neu beginnen? Weg und alle Häkchen werden gelöscht.')) return;
    st = leer();
    if (live()) { F.updateDoc(srRef(), 'sr', leer(), 'upd', Date.now()).catch(() => {}); srJ('neu begonnen'); }
    persist(); renderVorgehen(); return;
  }
  if (t.closest('#bCopy')) return copyProtokoll();
});
async function copyProtokoll() {
  const F = fw();
  const ev = [...st.log.map(l => ({ t: l.t, s: 'Weg: ' + l.weg })), ...Object.values(st.haken).map(h => ({ t: h.t, s: h.text }))].sort((a, b) => a.t - b.t);
  const lines = [`Strassenrettung – Vorgehen Fahrzeug${F ? ' – ' + F.bez + (F.adr ? ', ' + F.adr : '') : ''}`, ...ev.map(x => `${hm(x.t)}  ${x.s}`)];
  if (!ev.length) return msg('Noch nichts erfasst');
  try { await navigator.clipboard.writeText(lines.join('\n')); msg('Protokoll kopiert – z. B. ins Einsatzjournal einfügen'); } catch (e) { msg('Kopieren nicht möglich'); }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-zu]'); if (b) { $('#' + b.dataset.zu).hidden = true; document.body.style.overflow = ''; } });
const openVoll = id => { $('#' + id).hidden = false; document.body.style.overflow = 'hidden'; };

/* ---------- Euro Rescue (Webseite von Euro NCAP, nur angezeigt – nichts wird gespeichert) ---------- */
function openEuro() {
  openVoll('vEuro');
  const off = navigator.onLine === false; $('#euroOff').hidden = !off;
  const fr = $('#vEuro iframe');
  if (off) { if (fr) fr.hidden = true; return; }
  if (fr) { fr.hidden = false; return; }   // bleibt geladen → Suche bleibt erhalten
  const f = document.createElement('iframe');
  f.src = EURO; f.title = 'Euro Rescue – Rettungsdatenblätter'; f.referrerPolicy = 'no-referrer';
  f.allow = 'fullscreen';
  $('#vEuro').appendChild(f);
}

/* ---------- Originalseiten des Hefts (nur Konten) ----------
   Firestore sr_heft/pNN = { d: Bild (data:image/jpeg), n: Seitenzahl }, sr_heft/info = { seiten, upd, by }.
   Hochladen: Admin wählt das PDF des SFV, die App macht daraus Seitenbilder (pdf.js) und speichert sie. */
let F, fs, A, auth, user = null, fbReady = null, heftSeiten = [];
function fb() {
  if (fbReady) return fbReady;
  fbReady = (async () => {
    const [appM, Au, Fm] = await (window.FWDemo && FWDemo.mods ? FWDemo.modules() : Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js'), import(FBV + 'firebase-firestore.js')]));
    F = Fm; A = Au;
    const app = appM.getApps().find(x => x.name === '[DEFAULT]') || appM.initializeApp(CFG.firebase);
    auth = Au.getAuth(app); await Au.setPersistence(auth, Au.indexedDBLocalPersistence).catch(() => {});
    try { fs = (window.FWFs ? FWFs.init(F, app) : F.initializeFirestore(app, { localCache: (window.FWFs ? FWFs.cache(F) : F.persistentLocalCache({ tabManager: navigator.onLine !== false && F.persistentSingleTabManager ? F.persistentSingleTabManager({}) : F.persistentMultipleTabManager() })) })); } catch (e) { fs = F.getFirestore(app); }
    await new Promise(res => { const un = A.onAuthStateChanged(auth, u => { user = u && !u.isAnonymous ? u : null; un(); res(); }); });
    A.onAuthStateChanged(auth, u => { user = u && !u.isAnonymous ? u : null; if (!$('#vHeft').hidden) showHeft(); });
    if (window.FWSyncKopf) FWSyncKopf.verbinde({ F, fs, Au: A, auth });   // Sync-Status oben rechts
  })();
  fbReady.catch(() => { fbReady = null; });
  return fbReady;
}
const pid = n => 'p' + pad(n);
async function openHeft(seiten) {
  heftSeiten = seiten; openVoll('vHeft');
  $('#heftTit').textContent = `Originalseiten ${seiten.join(' und ')}`;
  $('#heftBody').innerHTML = '<p class="hinweis mute">Wird geladen …</p>';
  try { await fb(); } catch (e) { $('#heftBody').innerHTML = '<div class="card hinweis"><h2>Keine Verbindung</h2><p>Die Originalseiten brauchen beim ersten Öffnen Internet. Die Texte in der App gelten unverändert.</p></div>'; return; }
  showHeft();
}
async function showHeft() {
  const body = $('#heftBody');
  if (!user) {
    body.innerHTML = `<form id="fLogin" class="card hinweis"><h2>Anmelden</h2><p class="mute small" style="margin:0 0 12px">Die Originalseiten des SFV-Hefts sind nur für Konten der Feuerwehr. Gleiches Konto wie ASÜ und Journal.</p>
      <label>E-Mail<input name="email" type="email" autocomplete="username" required></label><label>Passwort<input name="pw" type="password" autocomplete="current-password" required></label>
      <p class="err" id="lErr"></p><button class="pri" style="width:100%">Anmelden</button></form>`;
    return;
  }
  body.innerHTML = '<p class="hinweis mute">Wird geladen …</p>';
  try {
    const docs = await Promise.all(heftSeiten.map(n => F.getDoc(F.doc(fs, 'sr_heft', pid(n)))));
    if (docs.some(d => !d.exists())) { body.innerHTML = heftFehlt(); return; }
    body.innerHTML = `<div class="seiten">${docs.map((d, i) => `<figure><img alt="Heft Seite ${heftSeiten[i]}" src="${/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(d.data().d) ? d.data().d : ''}"><figcaption>Seite ${heftSeiten[i]}</figcaption></figure>`).join('')}</div>
      <p class="quelle">${esc(H.titel)} – ${esc(H.quelle)}.</p>
      <div class="btns" style="justify-content:center;margin-top:12px"><button type="button" id="bOffline">Alle Seiten auf diesem Gerät speichern</button><button type="button" id="bUp">Heft ersetzen</button></div>`;
  } catch (e) {
    body.innerHTML = `<div class="card hinweis"><h2>Nicht verfügbar</h2><p>${e && e.code === 'permission-denied' ? 'Kein Zugriff. Die Firestore-Regel «Strassenrettung» ist vielleicht noch nicht veröffentlicht.' : navigator.onLine === false ? 'Kein Internet, und diese Seiten sind noch nicht auf dem Gerät gespeichert.' : 'Fehler: ' + esc(e && (e.code || e.message))}</p></div>`;
  }
}
const heftFehlt = () => `<div class="card hinweis"><h2>Heft noch nicht hochgeladen</h2><p>Ein Administrator wählt hier einmal das PDF «${esc(H.titel)}» des SFV. Die App macht daraus Seitenbilder und speichert sie nur für angemeldete Konten.</p><button type="button" class="pri" id="bUp">PDF wählen und hochladen</button><p class="err" id="upErr"></p></div>`;
document.addEventListener('submit', async e => {
  if (e.target.id !== 'fLogin') return; e.preventDefault(); const f = e.target; $('#lErr').textContent = '';
  try { await A.signInWithEmailAndPassword(auth, f.email.value.trim(), f.pw.value); }
  catch (err) { $('#lErr').textContent = navigator.onLine === false ? 'Keine Internetverbindung.' : 'E-Mail oder Passwort falsch.'; }
});
document.addEventListener('click', async e => {
  if (e.target.closest('#bOffline')) {
    const b = e.target.closest('#bOffline'); b.disabled = true; b.textContent = 'Wird gespeichert …';
    try { const q = await F.getDocs(F.collection(fs, 'sr_heft')); b.textContent = `${q.size - 1} Seiten auf diesem Gerät gespeichert ✓`; } catch (err) { b.disabled = false; b.textContent = 'Speichern fehlgeschlagen – nochmals versuchen'; }
  }
  if (e.target.closest('#bUp')) pickPdf();
});
function pickPdf() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/pdf,.pdf';
  inp.onchange = () => inp.files[0] && upload(inp.files[0]); inp.click();
}
function loadPdfJs() {
  return new Promise((res, rej) => {
    if (window.pdfjsLib) return res();
    const s = document.createElement('script'); s.src = '../vendor/pdfjs/pdf.min.js';
    s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = '../vendor/pdfjs/pdf.worker.min.js'; res(); };
    s.onerror = () => rej(new Error('PDF-Leser konnte nicht geladen werden')); document.head.appendChild(s);
  });
}
async function upload(file) {
  const body = $('#heftBody'); const say = t => body.innerHTML = `<div class="card hinweis"><h2>Heft hochladen</h2><p>${t}</p></div>`;
  try {
    say('PDF wird gelesen …'); await loadPdfJs();
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
    if (pdf.numPages !== H.seiten) { say(`Dieses PDF hat ${pdf.numPages} Seiten, das Heft des SFV hat ${H.seiten}. Bitte das richtige PDF wählen.`); return; }
    for (let n = 1; n <= pdf.numPages; n++) {
      say(`Seite ${n} von ${pdf.numPages} wird gespeichert …`);
      const p = await pdf.getPage(n), vp = p.getViewport({ scale: 3 });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: g, viewport: vp }).promise;
      let q = 0.82, d = c.toDataURL('image/jpeg', q);
      while (d.length > 900000 && q > 0.4) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
      await F.setDoc(F.doc(fs, 'sr_heft', pid(n)), { d, n });
    }
    await F.setDoc(F.doc(fs, 'sr_heft', 'info'), { seiten: pdf.numPages, upd: Date.now(), by: user.email, name: file.name });
    msg('Heft gespeichert'); showHeft();
  } catch (err) {
    say(err && err.code === 'permission-denied' ? 'Hochladen dürfen nur Administratoren (Rolle mit «Einstellungen»). Oder die Firestore-Regel «Strassenrettung» ist noch nicht veröffentlicht.' : 'Fehler: ' + esc(err && (err.code || err.message)));
  }
}

renderTabs();
renderVorgehen();
// Spiegelung: angemeldet → dem Einsatz des Einsatzleiters folgen
fb().then(() => {
  liveHinweis();
  let stop = null;
  const go = () => { if (user && !stop) stop = FWEinsatz.folge(F, fs, (id, E) => { LIVE.id = id; liveSet(E); }); };
  go(); A.onAuthStateChanged(auth, () => { go(); liveHinweis(); });
}).catch(() => { if (window.FWSyncKopf) FWSyncKopf.kaputt(); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.SR_VERSION = VERSION;
