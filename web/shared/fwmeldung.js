/* Knopf «Meldung» im roten Kopf jeder App (Bastian 2026-12-29, Thread «Meldungen von Testern sammeln»).
   Wer: alle mit Demozugang (FWDemo.tester), der Administrator und Rollen mit dem Recht «Meldungen › Knopf Meldung».
   In der App «Meldungen» lässt er sich pro Gerät ausblenden (localStorage fw-meldung-knopf = '0').
   Ablauf: Knopf antippen → Seite wird leicht grau → mit dem Finger ein Feld über die Stelle ziehen → Text schreiben → Senden.
   Dabei entsteht ein Bild der Seite (vendor/html2canvas, ohne den grauen Schleier), das Feld ist rot eingezeichnet.
   Daten (Firestore, REST – geht am Demozugang vorbei, damit die Meldung wirklich beim Administrator ankommt):
     meldungen/{id} { t, email, name, rolle, app, appName, seite, url, titel, art, text, feld{x,y,w,h,vw,vh}, geraet, status:'neu', mini }
     meldungen/{id}/bild/b { bild }   (grosses Bild, JPEG als data-URL)
   Klappt das Senden nicht (offline), bleibt die Meldung im Gerät (fw-meldung-warte) und geht beim nächsten Öffnen mit Netz raus.
   Eingebunden automatisch von shared/fwzugriff.js – keine Änderung in den Apps nötig. */
(function () {
  'use strict';
  if (window.FWMeldung) return;
  const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const PROJECT = 'asue-e0f21';
  const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/`;
  const KNOPF = 'fw-meldung-knopf', WARTE = 'fw-meldung-warte';
  const me = document.currentScript;
  const base = me && me.src ? me.src.replace(/shared\/[^/]*$/, '') : new URL('../', location.href).href;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ART = [['fehler', 'Fehler'], ['wunsch', 'Wunsch'], ['frage', 'Frage'], ['lob', 'Lob']];

  const CSS = `
.fwMeldBtn{flex:none;order:0;display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:3px 11px 3px 8px;border-radius:999px;border:2px solid rgba(255,255,255,.85);background:rgba(255,255,255,.14);color:#fff;font:700 13.5px/1 Barlow,system-ui,sans-serif;cursor:pointer;white-space:nowrap;pointer-events:auto;-webkit-tap-highlight-color:transparent}
.fwMeldBtn:hover{background:rgba(255,255,255,.26)}.fwMeldBtn svg{width:18px;height:18px;flex:none}
#topRow .fwMeldBtn{background:#c8102e;border-color:#fff;box-shadow:0 2px 6px rgba(0,0,0,.35);margin-left:8px;align-self:center}
@media(max-width:600px){.fwMeldBtn span{display:none}.fwMeldBtn{padding:3px 7px}}
#fwMeldZ{position:fixed;inset:0;z-index:2147483640;background:rgba(60,62,64,.38);touch-action:none;cursor:crosshair;-webkit-user-select:none;user-select:none}
#fwMeldZ.dr{background:transparent}
#fwMeldZ .rk{position:fixed;border:3px solid #c8102e;border-radius:4px;box-shadow:0 0 0 200vmax rgba(60,62,64,.38);pointer-events:none}
#fwMeldZ .hw{position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top));transform:translateX(-50%);display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;max-width:94vw;background:#16181a;color:#fff;border-radius:12px;padding:8px 8px 8px 14px;font:600 15px/1.3 Barlow,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35);cursor:default}
#fwMeldZ .hw button,#fwMeldD button{font:700 15px Barlow,system-ui,sans-serif;min-height:38px;padding:6px 12px;border-radius:8px;border:1px solid #555;background:#2a2e32;color:#fff;cursor:pointer}
#fwMeldD{position:fixed;inset:0;z-index:2147483641;display:grid;place-items:center;padding:14px;background:rgba(20,22,24,.45);font:16px/1.4 Barlow,system-ui,sans-serif}
#fwMeldD .b{width:min(520px,100%);max-height:calc(100dvh - 28px);overflow:auto;background:#fff;color:#16181a;border:2px solid #c8102e;border-radius:12px;padding:12px 14px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
#fwMeldD h2{font:700 22px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 4px}
#fwMeldD p{margin:0 0 8px;font-size:14px;color:#5b6166}
#fwMeldD .pv{display:block;width:100%;max-height:34vh;object-fit:contain;background:#efedea;border:1px solid #d8d4ce;border-radius:8px;margin:4px 0 8px}
#fwMeldD .pvw{font-size:13px;color:#5b6166;margin:2px 0 8px}
#fwMeldD .arten{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}
#fwMeldD .arten button{background:#f4f4f3;color:#16181a;border-color:#d8d4ce;min-height:34px;font-size:14px}
#fwMeldD .arten button.on{background:#16181a;color:#fff;border-color:#16181a}
#fwMeldD textarea{width:100%;box-sizing:border-box;min-height:110px;font:16px/1.4 Barlow,system-ui,sans-serif;border:1px solid #c9c4bd;border-radius:8px;padding:8px 10px;background:#f7f6f4;color:#16181a;resize:vertical}
#fwMeldD textarea:focus{outline:3px solid #f2b705;outline-offset:1px}
#fwMeldD .bt{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:10px}
#fwMeldD .bt button{background:#f4f4f3;color:#16181a;border-color:#d8d4ce}
#fwMeldD .bt button.pri{background:#c8102e;border-color:#c8102e;color:#fff}
#fwMeldD .bt button:disabled{opacity:.5;cursor:default}
#fwMeldD .err{color:#c8102e;font-weight:600;font-size:14px;margin-top:6px}
#fwMeldT{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483642;background:#16181a;color:#fff;font:600 15px/1.3 Barlow,system-ui,sans-serif;padding:10px 16px;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.35);max-width:92vw;text-align:center}`;
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M12 8v4"/><path d="M12 14.2v.1"/></svg>';

  /* ---------- Wer sieht den Knopf ---------- */
  const tester = () => !!(window.FWDemo && window.FWDemo.tester);
  const zugriff = () => { try { return window.FWZugriff ? FWZugriff.read() : null; } catch (e) { return null; } };
  function sichtbar() {
    if (tester()) return true;
    let aus = false; try { aus = localStorage.getItem(KNOPF) === '0'; } catch (e) {}
    const z = zugriff();
    if (!z || z.test || aus) return false;   // aus = in der App «Meldungen» für dieses Gerät ausgeschaltet
    if (z.admin || z.adminAls) return true;   // Administrator (Bastian 2026-12-29: «admin soll dies auch sehen»)
    try { return FWZugriff.allows(z, 'meldungen') && FWZugriff.darf('meldungen', 'melden', z); } catch (e) { return false; }
  }
  function css() { if (document.getElementById('fwMeldCss')) return; const s = document.createElement('style'); s.id = 'fwMeldCss'; s.textContent = CSS; document.head.appendChild(s); }
  function orte() {
    const l = [];
    document.querySelectorAll('header.top, div.top, header.dTop, #topRow').forEach(k => {
      if (k.closest('#fwMeldD, #fwzBlock, #fwzWahl')) return;
      let logo = k.querySelector(':scope > .logo, :scope > img, :scope > #logo');
      if (!logo) logo = [...k.children].find(x => x.tagName === 'A' && x.querySelector(':scope > img')) || null;
      l.push({ k, logo });
    });
    return l;
  }
  function knopf() {
    const an = sichtbar();
    for (const { k, logo } of orte()) {
      let b = k.querySelector(':scope > .fwMeldBtn');
      if (!an) { if (b) b.remove(); continue; }
      if (b) continue;
      css();
      b = document.createElement('button'); b.type = 'button'; b.className = 'fwMeldBtn';
      b.title = 'Meldung erfassen: Stelle auf der Seite einzeichnen und beschreiben';
      b.innerHTML = ICON + '<span>Meldung</span>';
      b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); starten(); });
      if (logo) logo.after(b); else k.prepend(b);
    }
  }

  /* ---------- Bild der Seite ---------- */
  let h2cP = null;
  function h2c() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (!h2cP) h2cP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = base + 'vendor/html2canvas/html2canvas-pro.min.js'; s.onload = () => res(window.html2canvas); s.onerror = rej; document.head.appendChild(s); });
    return h2cP;
  }
  const nichtImBild = el => el && (el.id === 'fwMeldZ' || el.id === 'fwMeldD' || el.id === 'fwMeldT' || (el.classList && el.classList.contains('fwMeldBtn')));
  async function bildMachen() {
    const H = await h2c();
    const w = innerWidth, h = innerHeight, sc = Math.min(1.5, Math.max(0.5, 1400 / w), devicePixelRatio || 1);
    const c = await Promise.race([
      H(document.body, { x: scrollX, y: scrollY, width: w, height: h, windowWidth: document.documentElement.clientWidth, windowHeight: h, scale: sc, useCORS: true, logging: false, backgroundColor: getComputedStyle(document.body).backgroundColor || '#fff', ignoreElements: nichtImBild }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Zeit abgelaufen')), 20000))
    ]);
    return { c, sc };
  }
  // Feld rot einzeichnen, verkleinern, als JPEG
  function fertig(roh, feld, maxW, q) {
    const f = Math.min(1, maxW / roh.c.width), cv = document.createElement('canvas');
    cv.width = Math.round(roh.c.width * f); cv.height = Math.round(roh.c.height * f);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(roh.c, 0, 0, cv.width, cv.height);
    if (feld) { const k = roh.sc * f; g.strokeStyle = '#c8102e'; g.lineWidth = Math.max(2, 4 * f * roh.sc); g.strokeRect(feld.x * k, feld.y * k, feld.w * k, feld.h * k); }
    try { return cv.toDataURL('image/jpeg', q); } catch (e) { return ''; }   // Bild mit fremden Kacheln, die nichts erlauben: ohne Bild
  }

  /* ---------- Ablauf ---------- */
  let lauf = null;
  function starten() {
    if (document.getElementById('fwMeldZ') || document.getElementById('fwMeldD')) return;
    css();
    const bildP = bildMachen().catch(e => ({ fehler: e }));
    lauf = { bildP, feld: null };
    zeichnen();
  }
  function zeichnen() {
    const z = document.createElement('div'); z.id = 'fwMeldZ';
    z.innerHTML = '<div class="hw"><span>Mit dem Finger ein Feld über die Stelle ziehen</span><button type="button" data-ohne>Ohne Feld</button><button type="button" data-ab>Abbrechen</button></div>';
    document.body.appendChild(z);
    const hw = z.querySelector('.hw');
    hw.addEventListener('pointerdown', e => e.stopPropagation());
    z.querySelector('[data-ab]').onclick = () => { z.remove(); lauf = null; };
    z.querySelector('[data-ohne]').onclick = () => { z.remove(); lauf.feld = null; dialog(); };
    let p0 = null, rk = null;
    const box = e => { const x = Math.max(0, Math.min(p0.x, e.clientX)), y = Math.max(0, Math.min(p0.y, e.clientY)); return { x, y, w: Math.min(innerWidth, Math.max(p0.x, e.clientX)) - x, h: Math.min(innerHeight, Math.max(p0.y, e.clientY)) - y }; };
    const setz = b => Object.assign(rk.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
    z.addEventListener('pointerdown', e => {
      if (e.target.closest('.hw')) return;
      e.preventDefault(); p0 = { x: e.clientX, y: e.clientY }; try { z.setPointerCapture(e.pointerId); } catch (x) {}
      if (!rk) { rk = document.createElement('div'); rk.className = 'rk'; z.appendChild(rk); }
      z.classList.add('dr'); hw.style.display = 'none'; setz({ x: p0.x, y: p0.y, w: 0, h: 0 });
    });
    z.addEventListener('pointermove', e => { if (p0) { e.preventDefault(); setz(box(e)); } });
    const ende = e => {
      if (!p0) return; const b = box(e); p0 = null;
      if (b.w < 14 || b.h < 14) { if (rk) rk.remove(); rk = null; z.classList.remove('dr'); hw.style.display = ''; return; }   // nur angetippt: nochmals
      lauf.feld = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), vw: innerWidth, vh: innerHeight };
      setTimeout(() => { z.remove(); dialog(); }, 150);
    };
    z.addEventListener('pointerup', ende); z.addEventListener('pointercancel', ende);
  }
  function dialog() {
    const d = document.createElement('div'); d.id = 'fwMeldD';
    d.innerHTML = `<div class="b" role="dialog" aria-label="Meldung"><h2>Meldung</h2><p>${esc(appName())} · ${lauf.feld ? 'Feld eingezeichnet' : 'ohne Feld'}</p>
      <img class="pv" alt="Bild der Seite" hidden><div class="pvw">Bild der Seite wird erstellt …</div>
      <div class="arten">${ART.map(([k, n], i) => `<button type="button" data-a="${k}"${i === 0 ? ' class="on"' : ''}>${n}</button>`).join('')}</div>
      <textarea placeholder="Was ist dir aufgefallen? Was hast du erwartet?" maxlength="4000"></textarea>
      <div class="err" hidden></div>
      <div class="bt"><button type="button" data-neu>Neu einzeichnen</button><button type="button" data-ab>Abbrechen</button><button type="button" class="pri" data-ok>Senden</button></div></div>`;
    document.body.appendChild(d);
    const ta = d.querySelector('textarea'), pv = d.querySelector('.pv'), pvw = d.querySelector('.pvw'), err = d.querySelector('.err'), ok = d.querySelector('[data-ok]');
    let art = 'fehler';
    setTimeout(() => ta.focus(), 50);
    lauf.bildP.then(r => {
      if (!d.isConnected) return;
      if (r && r.c) { const u = fertig(r, lauf.feld, 900, 0.7); if (u) { pv.src = u; pv.hidden = false; pvw.hidden = true; return; } }
      pvw.textContent = 'Kein Bild möglich – die Meldung geht ohne Bild, mit Angabe der Seite.';
    });
    d.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a) { art = b.dataset.a; d.querySelectorAll('.arten button').forEach(x => x.classList.toggle('on', x === b)); return; }
      if ('ab' in b.dataset) { d.remove(); lauf = null; return; }
      if ('neu' in b.dataset) { d.remove(); zeichnen(); return; }
      if ('ok' in b.dataset) {
        const text = ta.value.trim(); if (!text) { ta.focus(); ta.placeholder = 'Bitte kurz beschreiben, was du meldest'; return; }
        ok.disabled = true; ok.textContent = 'Wird gesendet …'; err.hidden = true;
        const m = await sammeln(text, art);
        try { await senden(m); d.remove(); lauf = null; toast('Danke! Die Meldung ist gesendet.'); }
        catch (x) {
          if (x && x.code === 'konto') { err.textContent = 'Bitte zuerst auf der Startseite anmelden, dann nochmals senden.'; err.hidden = false; ok.disabled = false; ok.textContent = 'Senden'; return; }
          warten(m); d.remove(); lauf = null; toast('Gerade keine Verbindung. Die Meldung ist im Gerät gespeichert und geht automatisch raus, sobald wieder Netz da ist.');
        }
      }
    });
  }
  function toast(t) {
    const a = document.getElementById('fwMeldT'); if (a) a.remove();
    const d = document.createElement('div'); d.id = 'fwMeldT'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4500);
  }
  function appName() {
    const id = window.FWZugriff && FWZugriff.app;
    const a = id && FWZugriff.APPS ? FWZugriff.APPS.find(x => x.id === id) : null;
    return (a && a.name) || (document.title || 'Seite').trim();
  }
  function geraetText() {
    const u = navigator.userAgent;
    const g = /iPad|Macintosh.*Mobile|Macintosh(?=.*Safari)(?!.*Chrome)/.test(u) && navigator.maxTouchPoints > 1 ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows-PC' : /Mac/.test(u) ? 'Mac' : 'Gerät';
    const b = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /FxiOS|Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
    const hs = (navigator.standalone || matchMedia('(display-mode: standalone)').matches) ? ' · Home-Bildschirm' : '';
    return `${g}${b ? ' · ' + b : ''}${hs} · ${innerWidth}×${innerHeight}`;
  }
  async function sammeln(text, art) {
    const z = zugriff() || {};
    let bild = '', mini = '';
    const r = await Promise.race([lauf.bildP, new Promise(res => setTimeout(() => res(null), 15000))]);
    if (r && r.c) {
      bild = fertig(r, lauf.feld, 1400, 0.72);
      if (bild.length > 700000) bild = fertig(r, lauf.feld, 1100, 0.6);
      if (bild.length > 900000) bild = '';
      mini = fertig(r, lauf.feld, 320, 0.6); if (mini.length > 60000) mini = fertig(r, lauf.feld, 220, 0.5); if (mini.length > 60000) mini = '';
    }
    return {
      t: Date.now(), name: String(z.funktion ? z.funktion.kurz : z.admin ? (z.person || 'Administrator') : z.name || '').slice(0, 80),
      rolle: String(z.admin ? 'Administrator' : z.rolleName || z.rolle || (tester() ? 'Demozugang' : '')).slice(0, 80),
      app: String((window.FWZugriff && FWZugriff.app) || '').slice(0, 40), appName: String(appName()).slice(0, 80),
      seite: location.pathname.replace(/^.*?\/web\//, '/').slice(-200), url: (location.pathname + location.search + location.hash).slice(0, 500),
      titel: String(document.title || '').slice(0, 120), art, text: text.slice(0, 4000), feld: lauf.feld, geraet: geraetText().slice(0, 120),
      demo: tester(), mini, bild
    };
  }

  /* ---------- Senden (Firestore REST) ---------- */
  async function konto() {
    const [appM, A] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js')]);
    for (const app of appM.getApps()) {
      if (app.name === 'fw-konto-neu') continue;
      let a; try { a = A.getAuth(app); } catch (e) { continue; }
      try { if (a.authStateReady) await Promise.race([a.authStateReady(), new Promise(r => setTimeout(r, 3000))]); } catch (e) {}
      const u = a.currentUser; if (u && !u.isAnonymous && u.email) return u;
    }
    const e = new Error('Nicht angemeldet'); e.code = 'konto'; throw e;
  }
  const fv = v => v == null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
    : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fv(x)])) } } : { stringValue: String(v) };
  async function rest(token, path, body, ms) {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), ms || 20000);
    try {
      const r = await fetch(DOCS + path, { method: 'POST', signal: c.signal, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(body).map(([k, v]) => [k, fv(v)])) }) });
      if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return r.json();
    } finally { clearTimeout(tm); }
  }
  async function senden(m) {
    const u = await konto(), token = await u.getIdToken();
    const { bild, ...haupt } = m;
    const doc = await rest(token, 'meldungen', { ...haupt, email: u.email.toLowerCase(), status: 'neu' });
    const id = doc.name.split('/').pop();
    if (bild) { try { await rest(token, 'meldungen/' + id + '/bild?documentId=b', { bild }, 30000); } catch (e) {} }
    return id;
  }
  function warten(m) {
    try { const l = JSON.parse(localStorage.getItem(WARTE) || '[]'); l.push(m); while (l.length > 5) l.shift(); localStorage.setItem(WARTE, JSON.stringify(l)); }
    catch (e) { try { const { bild, ...k } = m; const l = JSON.parse(localStorage.getItem(WARTE) || '[]'); l.push(k); localStorage.setItem(WARTE, JSON.stringify(l.slice(-5))); } catch (x) {} }
  }
  let nachP = null;
  function nachsenden() {
    if (nachP || !navigator.onLine) return;
    let l; try { l = JSON.parse(localStorage.getItem(WARTE) || '[]'); } catch (e) { l = []; }
    if (!l.length) return;
    nachP = (async () => {
      const rest = [];
      for (const m of l) { try { await senden(m); } catch (e) { rest.push(m); } }
      try { if (rest.length) localStorage.setItem(WARTE, JSON.stringify(rest)); else localStorage.removeItem(WARTE); } catch (e) {}
      if (rest.length < l.length) toast(l.length - rest.length === 1 ? 'Gespeicherte Meldung ist jetzt gesendet.' : 'Gespeicherte Meldungen sind jetzt gesendet.');
    })().finally(() => { nachP = null; });
  }

  /* ---------- Start ---------- */
  function los() {
    knopf();
    // Rolle / Demozugang werden teils erst nach dem Laden bekannt
    let n = 0; const iv = setInterval(() => { knopf(); if (++n > 20) clearInterval(iv); }, 1500);
    addEventListener('fw-zugriff', knopf);
    addEventListener('storage', e => { if (e.key === KNOPF || e.key === 'fw-zugriff') knopf(); });
    setTimeout(nachsenden, 6000); addEventListener('online', () => setTimeout(nachsenden, 3000));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los); else los();
  window.FWMeldung = { starten, knopf, sichtbar, KNOPF };
})();
